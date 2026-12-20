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

    return detections
      .map((det) => ({
        embedding: Array.from(det.descriptor),
        box: {
          x: Math.round(det.detection.box.x * scaleX),
          y: Math.round(det.detection.box.y * scaleY),
          width: Math.round(det.detection.box.width * scaleX),
          height: Math.round(det.detection.box.height * scaleY),
        },
        confidence: Math.round(det.detection.score * 1000) / 1000,
      }))
      .filter((f) => f.box.width >= MIN_EVENT_FACE_PX && f.box.height >= MIN_EVENT_FACE_PX);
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
  if (!embedding1 || !embedding2 || embedding1.length !== embedding2.length) {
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

const computeEuclideanDistance = (embedding1, embedding2) => {
  if (!embedding1 || !embedding2 || embedding1.length !== embedding2.length) {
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
 * Strict Single-Face Extraction for Guest Selfies
 * Enforces single face, high confidence (>= 0.78), and bounding box >= 60x60 px
 */
const extractSingleFace = async (imagePath, minConfidence = 0.78) => {
  const faces = await detectFaces(imagePath, { minConfidence: Math.min(0.5, minConfidence) });

  if (faces.length === 0) {
    return {
      success: false,
      error: 'NO_FACE_DETECTED',
      message: 'No face detected in the portrait. Please ensure your face is well-lit and clearly visible.',
    };
  }

  if (faces.length > 1) {
    return {
      success: false,
      error: 'MULTIPLE_FACES_DETECTED',
      message: 'Multiple faces detected. Please upload a portrait with only yourself in the frame.',
      faceCount: faces.length,
    };
  }

  const face = faces[0];
  if (face.confidence < minConfidence) {
    return {
      success: false,
      error: 'LOW_CONFIDENCE',
      message: 'Face clarity is too low. Please avoid heavy blur, extreme angles, or dark lighting.',
      confidence: face.confidence,
    };
  }

  if (face.box.width < 60 || face.box.height < 60) {
    return {
      success: false,
      error: 'FACE_TOO_SMALL',
      message: 'Face is too far from the camera. Please hold the phone closer.',
      dimensions: face.box,
    };
  }

  return {
    success: true,
    face,
    embedding: face.embedding,
    confidence: face.confidence,
  };
};

const evaluateMatch = (guestEmbedding, photoFaceEmbedding, threshold = 0.70) => {
  const similarity = computeSimilarity(guestEmbedding, photoFaceEmbedding);
  const distance = computeEuclideanDistance(guestEmbedding, photoFaceEmbedding);
  const isMatch = similarity >= threshold;

  let confidenceTier = 'none';
  if (similarity >= 0.82) confidenceTier = 'high';
  else if (similarity >= 0.70) confidenceTier = 'moderate';
  else if (similarity >= 0.60) confidenceTier = 'borderline';

  return {
    isMatch,
    similarity: Math.round(similarity * 10000) / 10000,
    euclideanDistance: Math.round(distance * 10000) / 10000,
    confidenceTier,
  };
};

export default {
  detectFaces,
  computeSimilarity,
  computeEuclideanDistance,
  extractSingleFace,
  evaluateMatch,
  loadModels,
  isLoaded,
  getLoadError,
};
