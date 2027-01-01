import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeTileDetections,
  aggregateEmbeddings,
} from '../src/services/recognition/onnxProvider.js';
import { cosineSimilarity } from '../src/services/recognition/types.js';

function makeUnitVec(seed, noise = 0) {
  const vec = new Array(128).fill(0);
  for (let i = 0; i < 128; i++) {
    vec[i] = Math.sin((i + 1) * seed) + noise * Math.cos((i + 3) * (seed + 0.7));
  }
  const norm = Math.hypot(...vec);
  return vec.map((v) => v / norm);
}

describe('Phase 3.2 Recovery: Quality-Aware Tiling & Multi-Frame Aggregation', () => {
  it('preserves well-resolved unclipped global face over slightly higher-conf tile crop (P04 fix)', () => {
    const globalDet = {
      source: 'global',
      confidence: 0.917,
      box: { x: 1160, y: 232, width: 106, height: 128 },
    };
    const tileDet = {
      source: 'tile',
      confidence: 0.941,
      box: { x: 1161, y: 225, width: 107, height: 128 },
    };
    const kept = mergeTileDetections([globalDet, tileDet], 0.35, {
      imgW: 1600,
      imgH: 1066,
      globalScale: 640 / 1600, // 0.40 -> minSide * scale = 42.4 px >= 40 px
    });
    assert.equal(kept.length, 1);
    assert.equal(kept[0].source, 'global');
  });

  it('upgrades small global face (< 40 px at global scale) to sharper tile crop (P06 fix)', () => {
    const globalSmall = {
      source: 'global',
      confidence: 0.899,
      box: { x: 863, y: 307, width: 56, height: 69 },
    };
    const tileSmall = {
      source: 'tile',
      confidence: 0.906,
      box: { x: 863, y: 310, width: 56, height: 65 },
    };
    const kept = mergeTileDetections([globalSmall, tileSmall], 0.35, {
      imgW: 1600,
      imgH: 1066,
      globalScale: 640 / 1600, // 0.40 -> minSide * scale = 22.4 px < 40 px
    });
    assert.equal(kept.length, 1);
    assert.equal(kept[0].source, 'tile');
  });

  it('keeps genuinely new unique tile faces without dropping unclipped global faces', () => {
    const globalFace = {
      source: 'global',
      confidence: 0.92,
      box: { x: 300, y: 200, width: 120, height: 150 },
    };
    const newTileFace = {
      source: 'tile',
      confidence: 0.74,
      box: { x: 1500, y: 390, width: 56, height: 60 },
    };
    const kept = mergeTileDetections([globalFace, newTileFace], 0.35, {
      imgW: 1600,
      imgH: 1066,
      globalScale: 0.4,
    });
    assert.equal(kept.length, 2);
  });

  it('penalizes edge-clipped tile crop so clean global detection wins', () => {
    const globalFace = {
      source: 'global',
      confidence: 0.88,
      box: { x: 10, y: 200, width: 50, height: 60 },
    };
    const clippedTile = {
      source: 'tile',
      confidence: 0.95,
      box: { x: 0, y: 200, width: 50, height: 60 },
    };
    const kept = mergeTileDetections([globalFace, clippedTile], 0.35, {
      imgW: 1600,
      imgH: 1066,
      globalScale: 0.4,
    });
    assert.equal(kept.length, 1);
    assert.equal(kept[0].source, 'global');
  });

  it('aggregates consistent multi-frame embeddings into an L2-unit vector', () => {
    const f1 = makeUnitVec(1.1, 0.05);
    const f2 = makeUnitVec(1.1, 0.12);
    const f3 = makeUnitVec(1.1, 0.08);
    const res = aggregateEmbeddings([f1, f2, f3], [0.95, 0.82, 0.9], { minPairwiseCosine: 0.45 });
    assert.equal(res.acceptedIndices.length, 3);
    assert.equal(res.rejectedIndices.length, 0);
    assert.ok(res.embedding && res.embedding.length === 128);
    const norm = Math.hypot(...res.embedding);
    assert.ok(Math.abs(norm - 1) < 1e-4, `Expected L2 norm ~1, got ${norm}`);
    assert.ok(cosineSimilarity(res.embedding, f1) > 0.99);
  });

  it('rejects outlier different-person frame from burst aggregation (anti-poisoning guard)', () => {
    const personA1 = makeUnitVec(1.1, 0.02);
    const personA2 = makeUnitVec(1.1, 0.06);
    const personB = makeUnitVec(7.3, 0.01);
    const res = aggregateEmbeddings([personA1, personA2, personB], [0.95, 0.9, 0.85], {
      minPairwiseCosine: 0.45,
    });
    assert.equal(res.acceptedIndices.length, 2);
    assert.deepEqual(res.rejectedIndices, [2]);
    assert.ok(cosineSimilarity(res.embedding, personA1) > 0.99);
    assert.ok(cosineSimilarity(res.embedding, personB) < 0.25);
  });

  it('handles empty and invalid embeddings safely', () => {
    const empty = aggregateEmbeddings([], []);
    assert.equal(empty.embedding, null);
    assert.equal(empty.acceptedIndices.length, 0);
  });
});
