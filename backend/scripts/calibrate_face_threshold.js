import fs from 'fs';
import path from 'path';
import faceService from '../src/services/faceService.js';

/**
 * Real-Photo Face Matching Threshold Calibration CLI (Consented Datasets Only)
 *
 * Expected directory structure:
 *   <datasetDir>/
 *     calibration/
 *       person_A/ img1.jpg, img2.jpg
 *       person_B/ img1.jpg, img2.jpg
 *     validation/   (optional held-out split)
 *       person_A/ img3.jpg
 *       person_C/ img1.jpg
 *
 * Usage:
 *   node scripts/calibrate_face_threshold.js <path-to-consented-dataset>
 *
 * NOTE: Prints NO image contents, NO filenames with PII, and NO raw embeddings.
 */

const IMAGE_RE = /\.(jpe?g|png|webp)$/i;
const THRESHOLDS = [0.60, 0.65, 0.70, 0.75, 0.80, 0.85];

async function extractSplitEmbeddings(splitDir) {
  const people = [];
  if (!fs.existsSync(splitDir)) return people;

  const entries = fs.readdirSync(splitDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const dir of entries) {
    const personDir = path.join(splitDir, dir.name);
    const files = fs.readdirSync(personDir).filter((f) => IMAGE_RE.test(f));
    const embeddings = [];
    let rejected = 0;

    for (const file of files) {
      try {
        const res = await faceService.extractSingleFace(path.join(personDir, file), 0.70);
        if (res.success && res.embedding.length === 128) {
          embeddings.push(res.embedding);
        } else {
          rejected++;
        }
      } catch {
        rejected++;
      }
    }

    if (embeddings.length > 0) {
      people.push({ id: dir.name, embeddings, rejected });
    }
  }
  return people;
}

function evaluateSplit(people, label) {
  const genuineSims = [];
  const imposterSims = [];

  for (let i = 0; i < people.length; i++) {
    const a = people[i].embeddings;
    for (let x = 0; x < a.length; x++) {
      for (let y = x + 1; y < a.length; y++) {
        genuineSims.push(faceService.computeSimilarity(a[x], a[y]));
      }
    }
    for (let j = i + 1; j < people.length; j++) {
      const b = people[j].embeddings;
      for (const va of a) {
        for (const vb of b) {
          imposterSims.push(faceService.computeSimilarity(va, vb));
        }
      }
    }
  }

  console.log(`\n=== ${label} (identities=${people.length}, genuinePairs=${genuineSims.length}, imposterPairs=${imposterSims.length}) ===`);
  if (genuineSims.length === 0 || imposterSims.length === 0) {
    console.log('Insufficient genuine or imposter pairs to compute reliable precision/recall.');
    return;
  }

  const rows = THRESHOLDS.map((t) => {
    const tp = genuineSims.filter((s) => s >= t).length;
    const fn = genuineSims.length - tp;
    const fp = imposterSims.filter((s) => s >= t).length;
    const tn = imposterSims.length - fp;
    const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      threshold: t.toFixed(2),
      TP: tp,
      FP: fp,
      TN: tn,
      FN: fn,
      precision: `${(precision * 100).toFixed(1)}%`,
      recall: `${(recall * 100).toFixed(1)}%`,
      FPR: `${(fpr * 100).toFixed(1)}%`,
      F1: f1.toFixed(3),
    };
  });
  console.table(rows);
}

async function main() {
  const datasetDir = process.argv[2];
  if (!datasetDir) {
    console.error('Usage: node scripts/calibrate_face_threshold.js <path-to-consented-labeled-dataset>');
    console.error('Structure: <dir>/calibration/<personId>/*.jpg and optional <dir>/validation/<personId>/*.jpg');
    process.exit(1);
  }

  const calDir = path.join(path.resolve(datasetDir), 'calibration');
  const valDir = path.join(path.resolve(datasetDir), 'validation');

  if (!fs.existsSync(calDir)) {
    console.error(`BLOCKED: Calibration directory not found at ${calDir}`);
    process.exit(2);
  }

  await faceService.loadModels();
  const calPeople = await extractSplitEmbeddings(calDir);
  evaluateSplit(calPeople, 'CALIBRATION SET');

  if (fs.existsSync(valDir)) {
    const valPeople = await extractSplitEmbeddings(valDir);
    evaluateSplit(valPeople, 'HELD-OUT VALIDATION SET');
  } else {
    console.log('\nNo validation/ directory provided — add a held-out split before finalizing MATCH_THRESHOLD.');
  }
}

main().catch((err) => {
  console.error('Calibration failed:', err.message);
  process.exit(1);
});
