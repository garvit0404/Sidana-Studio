import faceApiProvider from './faceApiProvider.js';
import onnxProvider from './onnxProvider.js';
import pythonProvider from './pythonProvider.js';

/**
 * Recognition provider registry behind feature flag `RECOGNITION_ENGINE`.
 * - Default: 'face-api' (legacy baseline when RECOGNITION_ENGINE is unset).
 * - Pilot:   'onnx' (Node.js OpenCV Zoo YuNet + SFace via onnxruntime-node).
 * - Target:  'python' (Dedicated FastAPI AI Engine — fal/AuraFace-v1 512-d Apache-2.0 or SFace 128-d).
 *
 * CRITICAL SAFETY: NEVER silently falls back to another engine/model if the active engine fails.
 */
export function getEngineName(engineName = process.env.RECOGNITION_ENGINE || 'face-api') {
  const key = String(engineName).trim().toLowerCase();
  if (key === 'onnx' || key === 'face-api' || key === 'python') return key;
  throw new Error(`Unsupported RECOGNITION_ENGINE "${engineName}". Valid values: "face-api", "onnx", "python".`);
}

export function getRecognitionProvider(engineName = process.env.RECOGNITION_ENGINE || 'face-api') {
  const key = getEngineName(engineName);
  if (key === 'python') return pythonProvider;
  if (key === 'onnx') return onnxProvider;
  return faceApiProvider;
}

/**
 * Returns the engine-specific similarity threshold:
 * - When RECOGNITION_ENGINE=python -> reads PYTHON_MATCH_THRESHOLD (default 0.45 for AuraFace-v1 512-d).
 * - When RECOGNITION_ENGINE=onnx   -> reads ONNX_MATCH_THRESHOLD (provisional default 0.50).
 * - When RECOGNITION_ENGINE=face-api -> reads legacy MATCH_THRESHOLD (default 0.70).
 */
export function getActiveThreshold(engineName = process.env.RECOGNITION_ENGINE || 'face-api') {
  const key = getEngineName(engineName);
  if (key === 'python') {
    const raw = process.env.PYTHON_MATCH_THRESHOLD;
    if (raw === undefined || raw === '') return 0.45;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0.20 || parsed > 0.99) {
      throw new Error(`Invalid PYTHON_MATCH_THRESHOLD "${raw}". Must be between 0.20 and 0.99.`);
    }
    return parsed;
  }
  if (key === 'onnx') {
    const raw = process.env.ONNX_MATCH_THRESHOLD;
    if (raw === undefined || raw === '') return 0.50;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0.20 || parsed > 0.99) {
      throw new Error(`Invalid ONNX_MATCH_THRESHOLD "${raw}". Must be between 0.20 and 0.99.`);
    }
    return parsed;
  }

  const raw = process.env.MATCH_THRESHOLD;
  if (raw === undefined || raw === '') return 0.70;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0.50 || parsed > 0.99) return 0.70;
  return parsed;
}

export function getActiveEngineInfo(engineName = process.env.RECOGNITION_ENGINE || 'face-api') {
  const provider = getRecognitionProvider(engineName);
  return {
    engine: provider.id,
    modelVersion: provider.modelVersion,
    embeddingDim: provider.embeddingDim,
    metric: provider.defaultMetric,
    threshold: getActiveThreshold(provider.id),
    adaptiveTiling:
      provider.id === 'onnx'
        ? process.env.ONNX_ADAPTIVE_TILING === 'true'
        : provider.id === 'python',
    multiFrameSelfie: process.env.ENABLE_MULTIFRAME_SELFIE === 'true',
    modelsLoaded: provider.isLoaded(),
    available: provider.isAvailable(),
  };
}

export { faceApiProvider, onnxProvider, pythonProvider };
export default {
  getEngineName,
  getRecognitionProvider,
  getActiveThreshold,
  getActiveEngineInfo,
  faceApiProvider,
  onnxProvider,
  pythonProvider,
};
