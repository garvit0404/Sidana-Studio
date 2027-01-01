/**
 * Shared recognition provider utilities & strict cross-model compatibility guards.
 * NEVER compares embeddings of different dimensions or different model versions.
 */

export function isValidEmbedding(vec, expectedDim = null) {
  if (!Array.isArray(vec) || vec.length === 0) return false;
  if (expectedDim !== null && vec.length !== expectedDim) return false;
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) return false;
    sumSq += v * v;
  }
  return sumSq > 1e-12;
}

export function l2Norm(vec) {
  if (!Array.isArray(vec) || vec.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
  return Math.sqrt(sumSq);
}

export function normalizeEmbedding(vec, expectedDim = null) {
  if (!isValidEmbedding(vec, expectedDim)) return [];
  const norm = l2Norm(vec);
  return vec.map((v) => v / norm);
}

export function assertCompatibleEmbeddings(a, b, { modelVersionA, modelVersionB } = {}) {
  if (modelVersionA && modelVersionB && modelVersionA !== modelVersionB) {
    return { ok: false, reason: `MODEL_VERSION_MISMATCH:${modelVersionA}!=${modelVersionB}` };
  }
  if (!isValidEmbedding(a) || !isValidEmbedding(b)) {
    return { ok: false, reason: 'INVALID_DESCRIPTOR' };
  }
  if (a.length !== b.length) {
    return { ok: false, reason: `DIMENSION_MISMATCH:${a.length}!=${b.length}` };
  }
  return { ok: true };
}

export function cosineSimilarity(a, b, meta = {}) {
  if (!assertCompatibleEmbeddings(a, b, meta).ok) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export function euclideanDistance(a, b, meta = {}) {
  if (!assertCompatibleEmbeddings(a, b, meta).ok) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function normalizedChordDistance(a, b, meta = {}) {
  if (!assertCompatibleEmbeddings(a, b, meta).ok) return Infinity;
  const c = Math.max(-1, Math.min(1, cosineSimilarity(a, b, meta)));
  return Math.sqrt(Math.max(0, 2 * (1 - c)));
}
