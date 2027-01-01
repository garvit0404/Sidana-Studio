import './_testEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTileOffsets, mergeTileDetections } from '../src/services/recognition/onnxProvider.js';
import { cosineSimilarity, normalizeEmbedding } from '../src/services/recognition/types.js';

test('Phase 3.2 Adaptive Tiling, Deduplication & Threshold Boundary Suite', async (t) => {
  await t.test('1. computeTileOffsets covers entire image with guaranteed overlap & valid bounds', () => {
    const tiles = computeTileOffsets(1600, 1066, 0.25);
    assert.equal(tiles.length, 4);
    for (const tile of tiles) {
      assert.ok(tile.left >= 0 && tile.top >= 0);
      assert.ok(tile.left + tile.width <= 1600);
      assert.ok(tile.top + tile.height <= 1066);
    }
    // Horizontal overlap between left and right tiles
    assert.ok(tiles[0].left + tiles[0].width > tiles[1].left, 'Horizontal tiles must overlap');
    // Vertical overlap between top and bottom tiles
    assert.ok(tiles[0].top + tiles[0].height > tiles[2].top, 'Vertical tiles must overlap');
  });

  await t.test('2. mergeTileDetections suppresses duplicate boundary detections while keeping distinct faces', () => {
    const dets = [
      { confidence: 0.92, box: { x: 750, y: 200, width: 100, height: 120 }, landmarks: [[770, 230]] },
      { confidence: 0.85, box: { x: 754, y: 203, width: 98, height: 118 }, landmarks: [[773, 232]] }, // dup
      { confidence: 0.89, box: { x: 920, y: 210, width: 95, height: 115 }, landmarks: [[940, 240]] }, // distinct
    ];
    const merged = mergeTileDetections(dets, 0.35);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].confidence, 0.92);
    assert.equal(merged[1].confidence, 0.89);
  });

  await t.test('3. Threshold boundary precision check (0.4400 vs 0.4399)', () => {
    const base = new Array(128).fill(0);
    base[0] = 1;
    // Construct vector with exact cosine = 0.44 and another with 0.4399
    const makeWithCos = (c) => {
      const v = new Array(128).fill(0);
      v[0] = c;
      v[1] = Math.sqrt(1 - c * c);
      return normalizeEmbedding(v);
    };
    const exact = makeWithCos(0.44);
    const justBelow = makeWithCos(0.4399);
    assert.ok(cosineSimilarity(base, exact) >= 0.44 - 1e-12);
    assert.ok(cosineSimilarity(base, justBelow) < 0.44);
  });
});
