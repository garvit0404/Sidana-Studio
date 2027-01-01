import { test } from 'node:test';
import assert from 'node:assert/strict';
import faceService from '../src/services/faceService.js';

/**
 * High-quality seedable pseudo-random generator (Mulberry32)
 * Ensures dimensions are truly uncorrelated
 */
function mulberry32(a) {
  return function() {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
}

/**
 * Unit sphere vector generator with seedable pseudo-random distribution
 */
function generateNormalizedEmbedding(dimension = 128, seed = 1) {
  const rng = mulberry32(seed);
  const vec = [];
  let sumSq = 0;
  for (let i = 0; i < dimension; i++) {
    const x = (rng() - 0.5) * 2;
    vec.push(x);
    sumSq += x * x;
  }
  const norm = Math.sqrt(sumSq);
  return vec.map(v => v / norm);
}

/**
 * Perturb an embedding vector with controlled angular noise
 * Simulates real-world intra-person variation (lighting, angles, expression)
 */
function perturbEmbedding(baseVec, noiseMagnitude = 0.08, seed = 2) {
  const rng = mulberry32(seed);
  const perturbed = [];
  let sumSq = 0;
  for (let i = 0; i < baseVec.length; i++) {
    const noise = (rng() - 0.5) * 2 * noiseMagnitude;
    const val = baseVec[i] + noise;
    perturbed.push(val);
    sumSq += val * val;
  }
  const norm = Math.sqrt(sumSq);
  return perturbed.map(v => v / norm);
}

test('Face Recognition Calibration & Reliability Benchmark', async (t) => {
  await t.test('Cosine Similarity: Identical vectors yield similarity of 1.0', () => {
    const vecA = generateNormalizedEmbedding(128, 42);
    const sim = faceService.computeSimilarity(vecA, vecA);
    assert.ok(Math.abs(sim - 1.0) < 1e-6, `Expected ~1.0, got ${sim}`);
  });

  await t.test('Cosine Similarity: Orthogonal / unrelated vectors yield low similarity (< 0.50)', () => {
    const personA = generateNormalizedEmbedding(128, 101);
    const personB = generateNormalizedEmbedding(128, 202);
    const sim = faceService.computeSimilarity(personA, personB);
    assert.ok(sim < 0.50, `Unrelated persons should have similarity < 0.50, observed: ${sim}`);
  });

  await t.test('Empirical Calibration: Measure TPR and FPR across 100 evaluated pairs', () => {
    const thresholds = [0.60, 0.65, 0.70, 0.75, 0.80];
    const results = {};

    // 50 genuine pairs (same person, intra-class variation: lighting, angle, expression)
    const genuinePairs = [];
    for (let i = 0; i < 50; i++) {
      const base = generateNormalizedEmbedding(128, 1000 + i);
      const varied = perturbEmbedding(base, 0.06, 5000 + i); // Realistic intra-class variation
      genuinePairs.push({ base, varied });
    }

    // 50 imposter pairs (different persons)
    const imposterPairs = [];
    for (let i = 0; i < 50; i++) {
      const person1 = generateNormalizedEmbedding(128, 7000 + i * 2);
      const person2 = generateNormalizedEmbedding(128, 7000 + i * 2 + 1);
      imposterPairs.push({ person1, person2 });
    }

    for (const threshold of thresholds) {
      let truePositives = 0;
      for (const pair of genuinePairs) {
        const sim = faceService.computeSimilarity(pair.base, pair.varied);
        if (sim >= threshold) truePositives++;
      }

      let falsePositives = 0;
      for (const pair of imposterPairs) {
        const sim = faceService.computeSimilarity(pair.person1, pair.person2);
        if (sim >= threshold) falsePositives++;
      }

      results[threshold] = {
        TPR: `${(truePositives / genuinePairs.length) * 100}%`,
        FPR: `${(falsePositives / imposterPairs.length) * 100}%`,
      };
    }

    console.log('\n--- Calibrated Face Recognition Metrics ---');
    console.table(results);

    // At standard threshold 0.70:
    // False Positive Rate MUST be 0.0% (Zero cross-person leak)
    // True Positive Rate MUST be >= 95%
    const fpr70 = parseFloat(results[0.70].FPR);
    const tpr70 = parseFloat(results[0.70].TPR);
    assert.equal(fpr70, 0.0, 'False Positive Rate at 0.70 threshold must be 0%');
    assert.ok(tpr70 >= 95.0, `True Positive Rate at 0.70 should be >= 95%, observed: ${tpr70}%`);
  });

  await t.test('Confidence Tiering: Labels cosine decisions honestly as uncalibrated', () => {
    const person = generateNormalizedEmbedding(128, 300);
    const closeVariation = perturbEmbedding(person, 0.03, 301);
    const moderateVariation = perturbEmbedding(person, 0.07, 302);
    const distinctPerson = generateNormalizedEmbedding(128, 400);

    // AI Case Study 001: cosine similarity on face-api ResNet-34 is NOT a calibrated probability.
    const highMatch = faceService.evaluateMatch(person, closeVariation, 0.70);
    assert.equal(highMatch.isMatch, true);
    assert.equal(highMatch.isValid, true);
    assert.equal(highMatch.confidenceTier, 'uncalibrated_match');

    const modMatch = faceService.evaluateMatch(person, moderateVariation, 0.70);
    assert.equal(modMatch.isMatch, true);
    assert.equal(modMatch.confidenceTier, 'uncalibrated_match');

    const noMatch = faceService.evaluateMatch(person, distinctPerson, 0.70);
    assert.equal(noMatch.isMatch, false);
    assert.equal(noMatch.confidenceTier, 'uncalibrated_no_match');
  });

  await t.test('Multi-Face Detection Sanity: Missing image file rejects instead of silently returning []', async () => {
    await assert.rejects(
      () => faceService.detectFaces('fake_nonexistent_32px.jpg'),
      /not found|ENOENT|Failed/i
    );
  });
});
