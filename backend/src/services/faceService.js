import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { Canvas, Image, ImageData, createCanvas, loadImage } from 'canvas';
import logger from '../config/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

// Resolve @tensorflow/tfjs-node fallback cleanly if native bindings aren't installed
try {
  require.resolve('@tensorflow/tfjs-node');
} catch {
  const Module = require('module');
  const origRequire = Module.prototype.require;
  Module.prototype.require = function (modulePath) {
    if (modulePath === '@tensorflow/tfjs-node') {
      return require('@tensorflow/tfjs');
    }
    return origRequire.apply(this, arguments);
  };
}

const faceapi = require('@vladmandic/face-api/dist/face-api.node.js');
const tf = faceapi.tf || require('@tensorflow/tfjs');

// Patch face-api environment for Node.js headless Canvas
faceapi.env.monkeyPatch({ Canvas, Image, ImageData });

let isModelLoaded = false;
let modelLoadError = null;
let loadPromise = null;

const getModelsDir = () => {
  if (process.env.MODELS_PATH) {
    return path.resolve(process.env.MODELS_PATH);
  }
  return path.resolve(__dirname, '../models/face-api');
};

const isLoaded = () => isModelLoaded;
const getLoadError = () => modelLoadError;

const loadModels = async () => {
  if (isModelLoaded) return true;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const modelPath = getModelsDir();
    try {
      logger.info(`Loading face-api models from: ${modelPath}`);
      if (!fs.existsSync(modelPath)) {
        throw new Error(`Face recognition models directory not found: ${modelPath}`);
      }

      const requiredFiles = [
        'ssd_mobilenetv1_model-weights_manifest.json',
        'face_landmark_68_model-weights_manifest.json',
        'face_recognition_model-weights_manifest.json',
      ];
      for (const f of requiredFiles) {
        if (!fs.existsSync(path.join(modelPath, f))) {
          throw new Error(`Required face-api model manifest missing: ${f}`);
        }
      }

      await faceapi.nets.ssdMobilenetv1.loadFromDisk(modelPath);
      await faceapi.nets.faceLandmark68Net.loadFromDisk(modelPath);
      await faceapi.nets.faceRecognitionNet.loadFromDisk(modelPath);

      isModelLoaded = true;
      modelLoadError = null;
      logger.info('Face recognition models loaded successfully');
      return true;
    } catch (error) {
      modelLoadError = error.message;
      isModelLoaded = false;
      logger.error(`CRITICAL: Error loading face-api models: ${error.message}`);
      throw error;
    } finally {
      loadPromise = null;
    }
  })();

  return loadPromise;
};

const MAX_DETECTION_DIM = parseInt(process.env.FACE_DETECTION_MAX_DIM || '1024', 10);
const DEFAULT_MIN_DETECTION_CONF = (() => {
  const v = Number(process.env.FACE_DETECTION_MIN_CONFIDENCE);
  return Number.isFinite(v) && v >= 0.5 && v <= 0.99 ? v : 0.78;
})();
const MIN_EVENT_FACE_PX = parseInt(process.env.MIN_EVENT_FACE_PX || '36', 10);

/**
 * Checks whether an image is nearly uniform / flat solid color (eliminates phantom CNN detections
 * on blank solid-color test images or solid backgrounds).
 */
const isUniformImage = async (buffer) => {
  const stats = await sharp(buffer).stats();
  if (!stats.channels || stats.channels.length === 0) return true;
  const maxStdev = Math.max(...stats.channels.slice(0, 3).map((c) => c.stdev || 0));
  return maxStdev < 4.0;
};

const MODEL_VERSION = 'face-api-1.7.15-resnet34-v1';
const EMBEDDING_DIM = 128;

/**
 * Validate that a descriptor is a 128-d finite numeric vector with non-zero L2 norm.
 * Rejects empty, malformed, NaN, Infinity, or all-zero vectors.
 */
const isValidEmbedding = (vec) => {
  if (!Array.isArray(vec) || vec.length !== EMBEDDING_DIM) return false;
  let sumSq = 0;
  for (let i = 0; i < EMBEDDING_DIM; i++) {
    const v = vec[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) return false;
    sumSq += v * v;
  }
  return sumSq > 1e-12;
};

/**
 * Normalize a 128-d face descriptor to unit L2 length.
 */
const normalizeEmbedding = (vec) => {
  if (!isValidEmbedding(vec)) return [];
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  return vec.map((v) => v / norm);
};

/**
 * Lightweight Sharp-based image lighting & sharpness assessment.
 * Returns mean brightness (0-255) and Laplacian-like edge variance proxy.
 */
const assessImageQuality = async (buffer) => {
  const gray = await sharp(buffer)
    .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
    .grayscale()
    .toBuffer();

  const brightnessStats = await sharp(gray).stats();
  const meanBrightness = brightnessStats.channels?.[0]?.mean ?? 128;

  // Approximate 3x3 Laplacian high-pass edge response for blur screening
  const edgeBuf = await sharp(gray)
    .convolve({
      width: 3,
      height: 3,
      kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0],
    })
    .toBuffer();

  const edgeStats = await sharp(edgeBuf).stats();
  const blurScore = edgeStats.channels?.[0]?.stdev ?? 0;

  return {
    meanBrightness: Math.round(meanBrightness * 10) / 10,
    blurScore: Math.round(blurScore * 10) / 10,
    isTooDark: meanBrightness < 32,
    isOverexposed: meanBrightness > 238,
    isBlurry: blurScore < 6.5,
  };
};

/**
 * Evaluate 68-point facial landmark geometry for extreme side pose and frame clipping.
 */
const assessFacePoseAndFraming = (det, imgWidth, imgHeight) => {
  const box = det.detection.box;
  const marginX = Math.max(4, imgWidth * 0.015);
  const marginY = Math.max(4, imgHeight * 0.015);

  const isClipped =
    box.x < -marginX ||
    box.y < -marginY ||
    box.x + box.width > imgWidth + marginX ||
    box.y + box.height > imgHeight + marginY;

  let yawRatio = 1.0;
  let isExtremePose = false;

  try {
    const pts = det.landmarks?.positions;
    if (Array.isArray(pts) && pts.length >= 31) {
      const leftJaw = pts[0];
      const rightJaw = pts[16];
      const noseTip = pts[30];
      if (leftJaw && rightJaw && noseTip) {
        const dLeft = Math.abs(noseTip.x - leftJaw.x);
        const dRight = Math.abs(rightJaw.x - noseTip.x);
        const minSide = Math.min(dLeft, dRight);
        const maxSide = Math.max(dLeft, dRight);
        yawRatio = maxSide > 0 ? minSide / maxSide : 1.0;
        isExtremePose = yawRatio < 0.28;
      }
    }
  } catch {
    // Non-fatal; rely on detection confidence & box checks
  }

  return {
    isClipped,
    isExtremePose,
    yawRatio: Math.round(yawRatio * 100) / 100,
  };
};

/**
 * Remove near-duplicate face descriptors inside the same photograph.
 */
const deduplicateFaces = (faces, dupSimilarityThreshold = 0.985) => {
  const kept = [];
  for (const candidate of faces) {
    const isDup = kept.some(
      (existing) => computeSimilarity(existing.embedding, candidate.embedding) >= dupSimilarityThreshold
    );
    if (!isDup) kept.push(candidate);
  }
  return kept;
};

/**
 * Detect all faces and extract 128-d embeddings.
 * Distinguishes genuine "no faces found" ([]) from operational errors (throws!).
 */
const detectFaces = async (imageInput, options = {}) => {
  await loadModels();
  let tensor = null;
  let canvas = null;

  const minConfidence = typeof options.minConfidence === 'number'
    ? options.minConfidence
    : DEFAULT_MIN_DETECTION_CONF;

  let rawBuffer;
  if (Buffer.isBuffer(imageInput)) {
    rawBuffer = imageInput;
  } else if (typeof imageInput === 'string') {
    if (!fs.existsSync(imageInput)) {
      throw new Error(`Image file not found: ${imageInput}`);
    }
    rawBuffer = await fs.promises.readFile(imageInput);
  } else {
    throw new Error('Invalid image input provided to detectFaces');
  }

  if (rawBuffer.length < 12) {
    return [];
  }

  // Always auto-orient via EXIF .rotate() BEFORE measuring dimensions and resizing!
  // This fixes both sideways mobile selfies (<=1024px) and swapped bounding boxes on 90/270 deg EXIF photos.
  const orientedInfo = await sharp(rawBuffer, { failOnError: true, limitInputPixels: 50_000_000 })
    .rotate()
    .toBuffer({ resolveWithObject: true });

  const orientedWidth = orientedInfo.info.width || 0;
  const orientedHeight = orientedInfo.info.height || 0;

  if (orientedWidth < 32 || orientedHeight < 32) {
    return [];
  }

  // Flat solid-color guard: prevents SSD MobileNet v1 phantom detections (e.g. 0.749 on solid peach)
  if (await isUniformImage(orientedInfo.data)) {
    return [];
  }

  let detectionBuffer = orientedInfo.data;
  let scaleX = 1;
  let scaleY = 1;

  if (orientedWidth > MAX_DETECTION_DIM || orientedHeight > MAX_DETECTION_DIM) {
    const resized = await sharp(orientedInfo.data)
      .resize(MAX_DETECTION_DIM, MAX_DETECTION_DIM, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .toBuffer({ resolveWithObject: true });

    detectionBuffer = resized.data;
    scaleX = orientedWidth / resized.info.width;
    scaleY = orientedHeight / resized.info.height;
  }

  try {
    const img = await loadImage(detectionBuffer);
    canvas = createCanvas(img.width, img.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    tensor = tf.browser.fromPixels(canvas);

    const detectorOpts = new faceapi.SsdMobilenetv1Options({
      minConfidence,
      maxResults: 50,
    });

    const detections = await faceapi
      .detectAllFaces(tensor, detectorOpts)
      .withFaceLandmarks()
      .withFaceDescriptors();

    const rawFaces = detections
      .map((det) => {
        const normalized = normalizeEmbedding(Array.from(det.descriptor));
        if (normalized.length !== 128) return null;
        const framing = assessFacePoseAndFraming(det, img.width, img.height);
        return {
          embedding: normalized,
          box: {
            x: Math.round(det.detection.box.x * scaleX),
            y: Math.round(det.detection.box.y * scaleY),
            width: Math.round(det.detection.box.width * scaleX),
            height: Math.round(det.detection.box.height * scaleY),
          },
          confidence: Math.round(det.detection.score * 1000) / 1000,
          framing,
          imageSize: { width: orientedWidth, height: orientedHeight },
        };
      })
      .filter((f) => f && f.box.width >= MIN_EVENT_FACE_PX && f.box.height >= MIN_EVENT_FACE_PX);

    return deduplicateFaces(rawFaces);
  } finally {
    if (tensor) {
      try { tf.dispose(tensor); } catch {}
    }
    if (canvas) {
      try {
        canvas.width = 0;
        canvas.height = 0;
      } catch {}
    }
  }
};

const computeSimilarity = (embedding1, embedding2) => {
  if (!isValidEmbedding(embedding1) || !isValidEmbedding(embedding2)) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < embedding1.length; i++) {
    dotProduct += embedding1[i] * embedding2[i];
    normA += embedding1[i] * embedding1[i];
    normB += embedding2[i] * embedding2[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
};

/**
 * Norm-invariant unit-sphere chord distance: sqrt(2 * (1 - cos(a, b))).
 * Safely handles comparing legacy unnormalized (~1.30 norm) PhotoFace embeddings
 * against L2-normalized (1.00 norm) selfie embeddings without magnitude distortion.
 */
const computeNormalizedChordDistance = (embedding1, embedding2) => {
  if (!isValidEmbedding(embedding1) || !isValidEmbedding(embedding2)) {
    return Infinity;
  }
  const cos = Math.max(-1, Math.min(1, computeSimilarity(embedding1, embedding2)));
  return Math.sqrt(Math.max(0, 2 * (1 - cos)));
};

const computeEuclideanDistance = (embedding1, embedding2) => {
  if (!isValidEmbedding(embedding1) || !isValidEmbedding(embedding2)) {
    return Infinity;
  }
  let sum = 0;
  for (let i = 0; i < embedding1.length; i++) {
    const diff = embedding1[i] - embedding2[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
};

/**
 * Strict Single-Face Extraction & Quality Gate for Guest Selfies
 * Validates: single face, lighting, blur, pose, clipping, confidence (>= 0.78), min box >= 60x60 px.
 */
const extractSingleFace = async (imagePath, minConfidence = 0.78) => {
  if (typeof imagePath === 'string' && !fs.existsSync(imagePath)) {
    throw new Error(`Image file not found: ${imagePath}`);
  }

  const rawBuffer = Buffer.isBuffer(imagePath)
    ? imagePath
    : await fs.promises.readFile(imagePath);

  const orientedBuffer = await sharp(rawBuffer, { failOnError: true, limitInputPixels: 50_000_000 })
    .rotate()
    .toBuffer();

  const quality = await assessImageQuality(orientedBuffer);

  if (quality.isTooDark) {
    return {
      success: false,
      error: 'POOR_LIGHTING',
      message: 'Image is too dark. Please move into brighter, even lighting and try again.',
      quality,
    };
  }

  if (quality.isOverexposed) {
    return {
      success: false,
      error: 'POOR_LIGHTING',
      message: 'Image is overexposed or washed out. Avoid standing directly against bright light.',
      quality,
    };
  }

  if (quality.isBlurry) {
    return {
      success: false,
      error: 'FACE_BLURRY',
      message: 'Image appears blurry. Hold your phone steady and retake your selfie.',
      quality,
    };
  }

  const faces = await detectFaces(orientedBuffer, { minConfidence: Math.min(0.5, minConfidence) });

  if (faces.length === 0) {
    return {
      success: false,
      error: 'NO_FACE_DETECTED',
      message: 'No usable face detected. Look straight into the camera with your face inside the oval guide.',
      quality,
    };
  }

  if (faces.length > 1) {
    return {
      success: false,
      error: 'MULTIPLE_FACES_DETECTED',
      message: `Detected ${faces.length} faces. Please capture a selfie with only yourself in the frame.`,
      faceCount: faces.length,
      quality,
    };
  }

  const face = faces[0];
  if (face.confidence < minConfidence) {
    return {
      success: false,
      error: 'LOW_CONFIDENCE',
      message: 'Face clarity is too low. Remove sunglasses/obstructions and ensure even front lighting.',
      confidence: face.confidence,
      quality,
    };
  }

  if (face.box.width < 60 || face.box.height < 60) {
    return {
      success: false,
      error: 'FACE_TOO_SMALL',
      message: 'Your face is too far from the camera. Move closer so your face fills the guide oval.',
      dimensions: face.box,
      quality,
    };
  }

  if (face.framing?.isClipped) {
    return {
      success: false,
      error: 'FACE_CLIPPED',
      message: 'Part of your face is cropped at the edge. Center your entire face inside the oval guide.',
      quality,
    };
  }

  if (face.framing?.isExtremePose) {
    return {
      success: false,
      error: 'EXTREME_POSE',
      message: 'Please look straight toward the camera instead of turning sharply to the side.',
      yawRatio: face.framing.yawRatio,
      quality,
    };
  }

  return {
    success: true,
    face,
    embedding: face.embedding,
    confidence: face.confidence,
    quality,
  };
};

const evaluateMatch = (guestEmbedding, photoFaceEmbedding, threshold = 0.70) => {
  const valid = isValidEmbedding(guestEmbedding) && isValidEmbedding(photoFaceEmbedding);
  if (!valid) {
    return {
      isMatch: false,
      isValid: false,
      metric: 'cosine',
      modelVersion: MODEL_VERSION,
      similarity: 0,
      chordDistance: Infinity,
      euclideanDistance: Infinity,
      confidenceTier: 'invalid',
    };
  }
  const similarity = computeSimilarity(guestEmbedding, photoFaceEmbedding);
  const chordDistance = computeNormalizedChordDistance(guestEmbedding, photoFaceEmbedding);
  const distance = computeEuclideanDistance(guestEmbedding, photoFaceEmbedding);
  const isMatch = similarity >= threshold;

  // NOTE (AI Case Study 001): cosine similarity on face-api ResNet-34 is NOT a calibrated
  // probability. Guaranteed different-person pairs in real wedding photos scored 0.819-0.929.
  let confidenceTier = 'uncalibrated_no_match';
  if (isMatch) confidenceTier = 'uncalibrated_match';

  return {
    isMatch,
    isValid: true,
    metric: 'cosine',
    modelVersion: MODEL_VERSION,
    similarity: Math.round(similarity * 10000) / 10000,
    chordDistance: Math.round(chordDistance * 10000) / 10000,
    euclideanDistance: Math.round(distance * 10000) / 10000,
    confidenceTier,
  };
};

export default {
  MODEL_VERSION,
  EMBEDDING_DIM,
  isValidEmbedding,
  detectFaces,
  computeSimilarity,
  computeNormalizedChordDistance,
  computeEuclideanDistance,
  normalizeEmbedding,
  assessImageQuality,
  assessFacePoseAndFraming,
  deduplicateFaces,
  extractSingleFace,
  evaluateMatch,
  loadModels,
  isLoaded,
  getLoadError,
};
