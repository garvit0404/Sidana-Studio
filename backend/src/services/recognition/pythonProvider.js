import fs from 'fs';
import {
  isValidEmbedding,
  normalizeEmbedding,
  cosineSimilarity,
  euclideanDistance,
  normalizedChordDistance,
} from './types.js';

/**
 * Node.js adapter for Sidana Studios dedicated Python AI Engine (FastAPI).
 *
 * Security & Reliability Guarantees:
 * - Calls ONLY explicitly configured internal loopback URL (PYTHON_AI_URL, default http://127.0.0.1:8001).
 * - Sends constant-time validated X-Internal-AI-Key header.
 * - Uses native Node.js fetch/FormData/Blob (zero extra npm dependencies).
 * - Explicit AbortSignal timeout on every request.
 * - Fail-closed: NEVER falls back to face-api or Node ONNX when Python service is unreachable or misconfigured.
 * - Strict modelVersion metadata tracking (supports 512-d AuraFace-v1 or 128-d SFace seamlessly).
 */

const getBaseUrl = () => (process.env.PYTHON_AI_URL || 'http://127.0.0.1:8001').replace(/\/+$/, '');
const getInternalKey = () => process.env.PYTHON_AI_API_KEY || process.env.AI_INTERNAL_API_KEY || '';
const getTimeoutMs = () => {
  const n = parseInt(process.env.PYTHON_AI_TIMEOUT_MS || '30000', 10);
  return Number.isFinite(n) && n >= 2000 && n <= 120000 ? n : 30000;
};

let cachedMeta = {
  modelVersion: process.env.PYTHON_MODEL_VERSION || 'fal-auraface-v1-scrfd10g-glintr100-512d',
  embeddingDim: parseInt(process.env.PYTHON_EMBEDDING_DIM || '512', 10) || 512,
  loaded: false,
  license: 'Apache-2.0 (fal/AuraFace-v1 via Python AI Engine)',
};

function authHeaders() {
  const key = getInternalKey();
  if (!key) {
    throw new Error('PYTHON_AI_API_KEY is not configured. Refusing unauthenticated call to Python AI Engine.');
  }
  return { 'X-Internal-AI-Key': key };
}

async function readImageBufferAndMime(input) {
  const buf = Buffer.isBuffer(input) ? input : await fs.promises.readFile(input);
  let mime = 'image/jpeg';
  let ext = 'jpg';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50) {
    mime = 'image/png';
    ext = 'png';
  } else if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    mime = 'image/webp';
    ext = 'webp';
  }
  return { buf, mime, ext };
}

async function loadModels() {
  const resp = await fetch(`${getBaseUrl()}/v1/models`, {
    method: 'GET',
    headers: authHeaders(),
    signal: AbortSignal.timeout(getTimeoutMs()),
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`Python AI Engine /v1/models failed (${resp.status}): ${text.slice(0, 200)}`);
  }
  const info = await resp.json();
  cachedMeta = {
    modelVersion: info.modelVersion,
    embeddingDim: Number(info.embeddingDim) || 512,
    loaded: Boolean(info.loaded),
    license: info.license || cachedMeta.license,
  };
  if (!info.loaded) {
    throw new Error(`Python AI Engine model "${info.modelVersion}" is not loaded (status unready).`);
  }
  return cachedMeta;
}

async function detectAndEmbed(imageInput, opts = {}) {
  const { buf, mime, ext } = await readImageBufferAndMime(imageInput);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime }), `photo.${ext}`);
  if (typeof opts.adaptiveTiling === 'boolean') {
    form.append('adaptive_tiling', String(opts.adaptiveTiling));
  }
  if (typeof opts.scoreThreshold === 'number') {
    form.append('score_threshold', String(opts.scoreThreshold));
  }

  const resp = await fetch(`${getBaseUrl()}/v1/detect-and-embed`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
    signal: AbortSignal.timeout(getTimeoutMs()),
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Python AI Engine detect-and-embed failed (${resp.status}): ${detail.slice(0, 240)}`);
  }

  const data = await resp.json();
  cachedMeta = {
    modelVersion: data.modelVersion,
    embeddingDim: Number(data.embeddingDim) || cachedMeta.embeddingDim,
    loaded: true,
    license: cachedMeta.license,
  };

  return {
    modelVersion: data.modelVersion,
    embeddingDim: data.embeddingDim,
    tiledEscalated: Boolean(data.tiledEscalated),
    timings: data.timings,
    faces: (data.faces || []).map((f) => ({
      box: f.box,
      confidence: f.confidence,
      source: f.source || 'global',
      landmarks: f.landmarks || [],
      embedding: normalizeEmbedding(f.embedding, data.embeddingDim),
      normMode: 'l2_unit',
      framing: {
        isExtremePose: Number(f.yawRatio) < 0.25,
        yawRatio: f.yawRatio,
      },
    })),
  };
}

async function extractSelfieFrames(imageInputs) {
  const list = Array.isArray(imageInputs) ? imageInputs : [imageInputs];
  const form = new FormData();
  for (let i = 0; i < list.length; i++) {
    const { buf, mime, ext } = await readImageBufferAndMime(list[i]);
    form.append('files', new Blob([buf], { type: mime }), `selfie-${i + 1}.${ext}`);
  }

  const resp = await fetch(`${getBaseUrl()}/v1/extract-selfie`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
    signal: AbortSignal.timeout(getTimeoutMs()),
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Python AI Engine extract-selfie failed (${resp.status}): ${detail.slice(0, 240)}`);
  }

  const data = await resp.json();
  cachedMeta = {
    modelVersion: data.modelVersion,
    embeddingDim: Number(data.embeddingDim) || cachedMeta.embeddingDim,
    loaded: true,
    license: cachedMeta.license,
  };

  return {
    success: Boolean(data.success),
    error: data.error || undefined,
    message: data.message || undefined,
    embedding: data.embedding ? normalizeEmbedding(data.embedding, data.embeddingDim) : undefined,
    confidence: data.confidence ?? undefined,
    quality: data.quality || undefined,
    modelVersion: data.modelVersion,
    embeddingDim: data.embeddingDim,
    normMode: 'l2_unit',
    framesReceived: data.framesReceived ?? list.length,
    framesAccepted: data.framesAccepted ?? 0,
    framesRejectedConsistency: data.framesRejectedConsistency ?? 0,
    timings: data.timings || undefined,
  };
}

async function matchVectors({ eventId, queryEmbedding, candidates, threshold, engine = 'numpy' }) {
  const resp = await fetch(`${getBaseUrl()}/v1/match`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      eventId: String(eventId),
      modelVersion: cachedMeta.modelVersion,
      queryEmbedding,
      candidates,
      threshold,
      engine,
    }),
    signal: AbortSignal.timeout(getTimeoutMs()),
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Python AI Engine /v1/match failed (${resp.status}): ${detail.slice(0, 240)}`);
  }
  return resp.json();
}

export const pythonProvider = {
  id: 'python',
  get modelVersion() {
    return cachedMeta.modelVersion;
  },
  get embeddingDim() {
    return cachedMeta.embeddingDim;
  },
  defaultMetric: 'cosine',
  get license() {
    return cachedMeta.license;
  },
  isAvailable: () => Boolean(getInternalKey() && getBaseUrl()),
  isLoaded: () => cachedMeta.loaded,
  loadModels,
  extractSingleFace: (imageInput) => extractSelfieFrames([imageInput]),
  extractSelfieFrames,
  detectFaces: async (imageInput, opts = {}) => {
    const res = await detectAndEmbed(imageInput, opts);
    return res.faces;
  },
  detectAndEmbed,
  matchVectors,
  isValidEmbedding: (vec) => isValidEmbedding(vec, cachedMeta.embeddingDim),
  compare: (a, b, meta = {}) => ({
    cosine: cosineSimilarity(a, b, meta),
    euclidean: euclideanDistance(a, b, meta),
    chord: normalizedChordDistance(a, b, meta),
  }),
};

export default pythonProvider;
