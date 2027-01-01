import faceService from '../faceService.js';
import { cosineSimilarity, euclideanDistance, normalizedChordDistance, isValidEmbedding } from './types.js';

/**
 * Default baseline provider wrapping @vladmandic/face-api (128-d ResNet-34).
 * Kept intact for controlled Phase 3 head-to-head evaluation and zero-risk rollback.
 */
export const faceApiProvider = {
  id: 'face-api',
  modelVersion: faceService.MODEL_VERSION,
  embeddingDim: 128,
  defaultMetric: 'cosine',
  license: 'MIT (code) / @vladmandic/face-api bundled weights (review upstream dlib lineage)',
  isAvailable: () => true,
  isLoaded: () => faceService.isLoaded(),
  loadModels: () => faceService.loadModels(),
  extractSingleFace: (imageInput, minConfidence) => faceService.extractSingleFace(imageInput, minConfidence),
  detectFaces: (imageInput, opts = {}) => faceService.detectFaces(imageInput, opts),
  detectAndEmbed: async (imageInput, opts = {}) => {
    const t0 = Date.now();
    const faces = await faceService.detectFaces(imageInput, opts);
    return {
      modelVersion: faceService.MODEL_VERSION,
      embeddingDim: 128,
      timings: { totalMs: Date.now() - t0, detectMs: null, alignMs: null, embedMs: null },
      faces: faces.map((f) => ({
        box: f.box,
        confidence: f.confidence,
        landmarks: null,
        embedding: f.embedding,
        normMode: 'l2_unit',
        framing: f.framing,
      })),
    };
  },
  isValidEmbedding: (vec) => isValidEmbedding(vec, 128),
  compare: (a, b, meta = {}) => ({
    cosine: cosineSimilarity(a, b, meta),
    euclidean: euclideanDistance(a, b, meta),
    chord: normalizedChordDistance(a, b, meta),
  }),
};

export default faceApiProvider;
