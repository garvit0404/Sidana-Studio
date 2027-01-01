import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  getRecognitionProvider,
  getActiveThreshold,
  getActiveEngineInfo,
} from '../src/services/recognition/index.js';
import { isValidEmbedding, cosineSimilarity } from '../src/services/recognition/types.js';

describe('Phase 3.3 Python AI Provider Integration & Fail-Closed Safety', () => {
  const prevEngine = process.env.RECOGNITION_ENGINE;
  const prevPyUrl = process.env.PYTHON_AI_URL;
  const prevPyKey = process.env.PYTHON_AI_API_KEY;
  const prevPyThresh = process.env.PYTHON_MATCH_THRESHOLD;

  afterEach(() => {
    if (prevEngine === undefined) delete process.env.RECOGNITION_ENGINE;
    else process.env.RECOGNITION_ENGINE = prevEngine;
    if (prevPyUrl === undefined) delete process.env.PYTHON_AI_URL;
    else process.env.PYTHON_AI_URL = prevPyUrl;
    if (prevPyKey === undefined) delete process.env.PYTHON_AI_API_KEY;
    else process.env.PYTHON_AI_API_KEY = prevPyKey;
    if (prevPyThresh === undefined) delete process.env.PYTHON_MATCH_THRESHOLD;
    else process.env.PYTHON_MATCH_THRESHOLD = prevPyThresh;
  });

  it('registers python provider and reads PYTHON_MATCH_THRESHOLD independently', () => {
    process.env.RECOGNITION_ENGINE = 'python';
    process.env.PYTHON_AI_API_KEY = 'unit-test-key-0123456789abcdef';
    process.env.PYTHON_MATCH_THRESHOLD = '0.47';
    process.env.MATCH_THRESHOLD = '0.70';
    process.env.ONNX_MATCH_THRESHOLD = '0.50';

    const prov = getRecognitionProvider();
    assert.equal(prov.id, 'python');
    assert.equal(prov.embeddingDim, 512);
    assert.equal(getActiveThreshold('python'), 0.47);
    const info = getActiveEngineInfo('python');
    assert.equal(info.engine, 'python');
    assert.equal(info.embeddingDim, 512);
  });

  it('rejects incompatible 512-d AuraFace vs 128-d SFace vectors cleanly', () => {
    const v512 = new Array(512).fill(0).map((_, i) => Math.sin(i + 1));
    const v128 = new Array(128).fill(0).map((_, i) => Math.sin(i + 1));
    assert.equal(isValidEmbedding(v512, 512), true);
    assert.equal(isValidEmbedding(v128, 512), false);
    assert.equal(cosineSimilarity(v512, v128), 0);
  });

  it('fails closed when Python AI service key is missing or endpoint is unreachable (never falls back)', async () => {
    process.env.RECOGNITION_ENGINE = 'python';
    delete process.env.PYTHON_AI_API_KEY;
    delete process.env.AI_INTERNAL_API_KEY;
    const prov = getRecognitionProvider('python');
    assert.equal(prov.isAvailable(), false);
    await assert.rejects(() => prov.loadModels());

    process.env.PYTHON_AI_API_KEY = 'unit-test-key-0123456789abcdef';
    process.env.PYTHON_AI_URL = 'http://127.0.0.1:19999';
    process.env.PYTHON_AI_TIMEOUT_MS = '2000';
    await assert.rejects(() => prov.loadModels());
  });
});
