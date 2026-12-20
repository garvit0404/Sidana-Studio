import { createRequire } from 'module';
import path from 'path';
import logger from '../config/logger.js';
import fs from 'fs';
import sharp from 'sharp';
import { Canvas, Image, ImageData } from 'canvas';

const require = createRequire(import.meta.url);

// Polyfill @tensorflow/tfjs-node resolution if running without native compiled bindings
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

const loadModels = async () => {
  if (isModelLoaded) return;
  
  const defaultPath = fs.existsSync(path.resolve('backend/src/models/face-api'))
    ? path.resolve('backend/src/models/face-api')
    : path.resolve('src/models/face-api');
  const modelPath = path.resolve(process.env.MODELS_PATH || defaultPath);
  
  try {
    logger.info(`Loading face-api models from: ${modelPath}`);
    
    if (!fs.existsSync(modelPath)) {
      fs.mkdirSync(modelPath, { recursive: true });
      logger.warn(`Models directory created at ${modelPath}. Please ensure models are present.`);
    }

    await faceapi.nets.ssdMobilenetv1.loadFromDisk(modelPath);
    await faceapi.nets.faceLandmark68Net.loadFromDisk(modelPath);
    await faceapi.nets.faceRecognitionNet.loadFromDisk(modelPath);
    
    isModelLoaded = true;
    logger.info('Face recognition models loaded successfully');
  } catch (error) {
    logger.error(`Error loading face-api models: ${error.message}`);
  }
};

const MAX_DETECTION_DIM = parseInt(process.env.FACE_DETECTION_MAX_DIM || '1024', 10);

const detectFaces = async (imageInput) => {
  await loadModels();
  let tensor = null;
  
  try {
    let rawBuffer;
    if (Buffer.isBuffer(imageInput)) {
      rawBuffer = imageInput;
    } else if (typeof imageInput === 'string') {
      if (!fs.existsSync(imageInput)) {
        logger.error(`Image file not found: ${imageInput}`);
        return [];
      }
      rawBuffer = fs.readFileSync(imageInput);
    } else {
      logger.error('Invalid image input provided to detectFaces');
      return [];
    }

    if (rawBuffer.length < 12) {
      return [];
    }

    // Step 1: Extract original dimensions using Sharp
    let metadata;
    try {
      metadata = await sharp(rawBuffer).metadata();
    } catch {
      return [];
    }

    const origWidth = metadata.width || 0;
    const origHeight = metadata.height || 0;

    // Physical sanity guard: a detectable face requires at least 32x32 pixels
    if (origWidth < 32 || origHeight < 32) {
      return [];
    }

    // Step 2: Downscale large photographs to MAX_DETECTION_DIM (e.g. 1024px)
    // Never run heavy neural networks on full 24-50MP originals unnecessarily
    let detectionBuffer = rawBuffer;
    let scaleX = 1;
    let scaleY = 1;

    if (origWidth > MAX_DETECTION_DIM || origHeight > MAX_DETECTION_DIM) {
      const resized = await sharp(rawBuffer)
        .rotate() // auto-orient based on EXIF
        .resize(MAX_DETECTION_DIM, MAX_DETECTION_DIM, {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .toBuffer({ resolveWithObject: true });

      detectionBuffer = resized.data;
      scaleX = origWidth / resized.info.width;
      scaleY = origHeight / resized.info.height;
    }

    // Step 3: Draw downscaled image onto Canvas for @vladmandic/face-api
    const { createCanvas, loadImage } = await import('canvas');
    const img = await loadImage(detectionBuffer);

    const canvas = createCanvas(img.width, img.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    tensor = tf.browser.fromPixels(canvas);
    
    // Step 4: SSD Mobilenet v1 Face Detection + 68 Landmark + 128-d Descriptors
    const detections = await faceapi.detectAllFaces(tensor)
      .withFaceLandmarks()
      .withFaceDescriptors();
    
    // Step 5: Map bounding boxes back to original coordinate space
    return detections.map(det => ({
      embedding: Array.from(det.descriptor),
      box: {
        x: Math.round(det.detection.box.x * scaleX),
        y: Math.round(det.detection.box.y * scaleY),
        width: Math.round(det.detection.box.width * scaleX),
        height: Math.round(det.detection.box.height * scaleY),
      },
      confidence: Math.round(det.detection.score * 1000) / 1000,
    }));
  } catch (error) {
    logger.error(`Error detecting faces: ${error.message}`);
    return [];
  } finally {
    // Step 6: Explicitly release TensorFlow tensor resources
    if (tensor) {
      try { tf.dispose(tensor); } catch {}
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
  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  return similarity;
};

/**
 * Compute Euclidean (L2) distance between two embeddings
 */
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
 * Enforces single face, confidence >= 0.65, and bounding box >= 50x50 px
 */
const extractSingleFace = async (imagePath, minConfidence = 0.65) => {
  const faces = await detectFaces(imagePath);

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

  if (face.box.width < 50 || face.box.height < 50) {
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

/**
 * Calibrated match evaluator
 * Computes both cosine similarity and Euclidean distance with confidence tiering
 */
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
};
