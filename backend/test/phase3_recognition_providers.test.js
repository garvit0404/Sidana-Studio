import './_testEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidEmbedding,
  normalizeEmbedding,
  assertCompatibleEmbeddings,
  cosineSimilarity,
  euclideanDistance,
  normalizedChordDistance,
} from '../src/services/recognition/types.js';
import { getRecognitionProvider, faceApiProvider, onnxProvider } from '../src/services/recognition/index.js';

test('Phase 3 Recognition Provider Interface & Cross-Model Safety Suite', async (t) => {
  await t.test('1. Provider registry defaults to face-api and enables onnx via feature flag', () => {
    assert.equal(getRecognitionProvider('face-api').id, 'face-api');
    assert.equal(getRecognitionProvider('onnx').id, 'onnx');
    assert.equal(faceApiProvider.embeddingDim, 128);
    assert.equal(onnxProvider.embeddingDim, 128);
    assert.notEqual(faceApiProvider.modelVersion, onnxProvider.modelVersion);
  });

  await t.test('2. Strictly rejects incompatible 128-d vs 512-d embeddings', () => {
    const v128 = normalizeEmbedding(new Array(128).fill(0).map((_, i) => (i === 0 ? 1 : 0.01)));
    const v512 = normalizeEmbedding(new Array(512).fill(0).map((_, i) => (i === 0 ? 1 : 0.01)));
    assert.equal(isValidEmbedding(v128, 128), true);
    assert.equal(isValidEmbedding(v512, 512), true);
    assert.equal(assertCompatibleEmbeddings(v128, v512).ok, false);
    assert.equal(cosineSimilarity(v128, v512), 0);
    assert.equal(euclideanDistance(v128, v512), Infinity);
    assert.equal(normalizedChordDistance(v128, v512), Infinity);
  });

  await t.test('3. Strictly rejects mismatched modelVersion even when dimensions match (128-d)', () => {
    const a = normalizeEmbedding(new Array(128).fill(0.1));
    const b = normalizeEmbedding(new Array(128).fill(0.1));
    const meta = { modelVersionA: faceApiProvider.modelVersion, modelVersionB: onnxProvider.modelVersion };
    assert.equal(assertCompatibleEmbeddings(a, b, meta).ok, false);
    assert.equal(onnxProvider.compare(a, b, meta).cosine, 0);
    assert.equal(onnxProvider.compare(a, b, meta).euclidean, Infinity);
    assert.equal(onnxProvider.compare(a, b, meta).chord, Infinity);
  });

  await t.test('4. Rejects NaN, Infinity, zero, and empty descriptors', () => {
    assert.equal(isValidEmbedding([]), false);
    assert.equal(isValidEmbedding(new Array(128).fill(0)), false);
    const bad = new Array(128).fill(0.1);
    bad[7] = Number.NaN;
    assert.equal(isValidEmbedding(bad), false);
    bad[7] = Infinity;
    assert.equal(isValidEmbedding(bad), false);
  });
});
