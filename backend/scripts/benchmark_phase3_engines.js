import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import dotenv from 'dotenv';
import { onnxProvider } from '../src/services/recognition/index.js';
import { cosineSimilarity, euclideanDistance, normalizedChordDistance, l2Norm } from '../src/services/recognition/types.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/**
 * Phase 3 Controlled Head-to-Head Engine Evaluation CLI (Read-Only!)
 * Compares existing face-api DB baseline (Event E2) against commercially-licensed
 * OpenCV Zoo YuNet (MIT) + SFace (Apache-2.0) via onnxruntime-node (MIT).
 *
 * SAFETY: Strictly read-only. Never modifies DB or deletes any photo/embedding.
 *         Prints NO raw embeddings, NO private filenames, NO PII.
 */

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_DIAGNOSTIC !== 'true') {
  console.error('Refusing to run evaluation benchmark in production mode.');
  process.exit(1);
}

const args = process.argv.slice(2);
const threadsIdx = args.indexOf('--threads');
const threads = threadsIdx !== -1 ? parseInt(args[threadsIdx + 1], 10) : 2;
const eventArgIdx = args.indexOf('--event');
const requestedEventId = eventArgIdx !== -1 ? args[eventArgIdx + 1] : null;
const scoreThresholdIdx = args.indexOf('--det-thresh');
const scoreThreshold = scoreThresholdIdx !== -1 ? Number(args[scoreThresholdIdx + 1]) : 0.6;

function pct(arr, p) {
  if (arr.length === 0) return null;
  const idx = Math.min(arr.length - 1, Math.floor(arr.length * p));
  return Number(arr[idx].toFixed(4));
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI missing');
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;

  const events = await db.collection('events').find({ status: { $ne: 'deleted' } }).sort({ createdAt: -1 }).toArray();
  const targetEvent = requestedEventId
    ? events.find((e) => e._id.toString() === requestedEventId)
    : events[0];
  if (!targetEvent) throw new Error('Target event not found');

  const photos = await db.collection('photos').find({ event: targetEvent._id }).sort({ createdAt: 1 }).toArray();
  const faceApiDocs = await db.collection('photofaces').find({ event: targetEvent._id }).toArray();
  const faceApiByPhoto = new Map();
  for (const f of faceApiDocs) {
    const k = f.photo.toString();
    if (!faceApiByPhoto.has(k)) faceApiByPhoto.set(k, []);
    faceApiByPhoto.get(k).push(f);
  }

  console.log('=== EXISTING FACE-API RAW-vs-RAW EUCLIDEAN BASELINE (NO NORM MIXING) ===');
  const rawSamePhotoDists = [];
  const rawSamePhotoCos = [];
  const rawCrossPhotoDists = [];
  const rawCrossPhotoCos = [];
  for (let i = 0; i < faceApiDocs.length; i++) {
    for (let j = i + 1; j < faceApiDocs.length; j++) {
      const a = faceApiDocs[i].embedding;
      const b = faceApiDocs[j].embedding;
      const d = euclideanDistance(a, b);
      const c = cosineSimilarity(a, b);
      if (faceApiDocs[i].photo.toString() === faceApiDocs[j].photo.toString()) {
        rawSamePhotoDists.push(d);
        rawSamePhotoCos.push(c);
      } else {
        rawCrossPhotoDists.push(d);
        rawCrossPhotoCos.push(c);
      }
    }
  }
  rawSamePhotoDists.sort((a, b) => a - b);
  rawSamePhotoCos.sort((a, b) => a - b);
  rawCrossPhotoDists.sort((a, b) => a - b);
  rawCrossPhotoCos.sort((a, b) => a - b);
  console.log('FACE_API_GUARANTEED_DIFFERENT_SAME_PHOTO (N=' + rawSamePhotoDists.length + '):', {
    rawEuclid: { min: pct(rawSamePhotoDists, 0), p25: pct(rawSamePhotoDists, 0.25), median: pct(rawSamePhotoDists, 0.5), p75: pct(rawSamePhotoDists, 0.75), max: pct(rawSamePhotoDists, 1) },
    cosine: { min: pct(rawSamePhotoCos, 0), p25: pct(rawSamePhotoCos, 0.25), median: pct(rawSamePhotoCos, 0.5), p75: pct(rawSamePhotoCos, 0.75), max: pct(rawSamePhotoCos, 1) },
  });
  console.log('FACE_API_CROSS_PHOTO_ALL (N=' + rawCrossPhotoDists.length + '):', {
    rawEuclid: { min: pct(rawCrossPhotoDists, 0), p10: pct(rawCrossPhotoDists, 0.1), median: pct(rawCrossPhotoDists, 0.5), p90: pct(rawCrossPhotoDists, 0.9), max: pct(rawCrossPhotoDists, 1) },
    cosine: { min: pct(rawCrossPhotoCos, 0), p10: pct(rawCrossPhotoCos, 0.1), median: pct(rawCrossPhotoCos, 0.5), p90: pct(rawCrossPhotoCos, 0.9), max: pct(rawCrossPhotoCos, 1) },
  });

  // Load ONNX engine
  onnxProvider.resetSessions();
  const loadInfo = await onnxProvider.loadModels({ intraOpNumThreads: threads });
  console.log('\n=== ONNX ENGINE LOADED ===', loadInfo);

  const perPhoto = [];
  const allOnnxFaces = [];
  let sumTotalMs = 0;
  let sumDetMs = 0;
  let sumAlignMs = 0;
  let sumEmbMs = 0;
  let peakRssMb = 0;

  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const alias = `P${String(i + 1).padStart(2, '0')}`;
    const faFaces = faceApiByPhoto.get(p._id.toString()) || [];
    if (!p.originalPath || !fs.existsSync(p.originalPath)) {
      perPhoto.push({ alias, faFaces: faFaces.length, onnxFaces: -1, note: 'missing_file' });
      continue;
    }

    const res = await onnxProvider.detectAndEmbed(p.originalPath, { scoreThreshold, detInputSize: 640 });
    sumTotalMs += res.timings.totalMs;
    sumDetMs += res.timings.detectMs;
    sumAlignMs += res.timings.alignMs;
    sumEmbMs += res.timings.embedMs;
    const rssMb = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
    if (rssMb > peakRssMb) peakRssMb = rssMb;

    for (const f of res.faces) {
      allOnnxFaces.push({ alias, embedding: f.embedding, box: f.box, conf: f.confidence, yaw: f.framing.yawRatio });
    }

    perPhoto.push({
      alias,
      faFaces: faFaces.length,
      onnxFaces: res.faces.length,
      bestConf: res.faces.length ? Math.max(...res.faces.map((f) => f.confidence)) : null,
      totalMs: res.timings.totalMs,
      detMs: res.timings.detectMs,
      alignMs: res.timings.alignMs,
      embMs: res.timings.embedMs,
      embNorm: res.faces.length ? Number(l2Norm(res.faces[0].embedding).toFixed(4)) : null,
    });
  }

  console.log('\n=== PER-PHOTO DETECTION & SPEED COMPARISON (threads=' + threads + ', detThresh=' + scoreThreshold + ') ===');
  console.table(perPhoto);

  const n = perPhoto.length;
  console.log('\n=== ONNX PERFORMANCE SUMMARY ===', {
    threads,
    photosBenchmarked: n,
    totalFacesDetected: allOnnxFaces.length,
    faceApiTotalFaces: faceApiDocs.length,
    avgTotalMs: Math.round(sumTotalMs / n),
    avgDetMs: Math.round(sumDetMs / n),
    avgAlignMs: Math.round(sumAlignMs / n),
    avgEmbMs: Math.round(sumEmbMs / n),
    totalBatchMs: sumTotalMs,
    throughputPerMin: Number(((n / (sumTotalMs / 1000)) * 60).toFixed(1)),
    peakRssMb,
  });

  // SFace guaranteed different-person (same-photo) & cross-photo distributions
  const sfSameCos = [];
  const sfSameL2 = [];
  const sfCrossCos = [];
  const sfCrossL2 = [];
  for (let i = 0; i < allOnnxFaces.length; i++) {
    for (let j = i + 1; j < allOnnxFaces.length; j++) {
      const a = allOnnxFaces[i].embedding;
      const b = allOnnxFaces[j].embedding;
      const c = cosineSimilarity(a, b);
      const d = normalizedChordDistance(a, b);
      if (allOnnxFaces[i].alias === allOnnxFaces[j].alias) {
        sfSameCos.push(c);
        sfSameL2.push(d);
      } else {
        sfCrossCos.push(c);
        sfCrossL2.push(d);
      }
    }
  }
  sfSameCos.sort((a, b) => a - b);
  sfSameL2.sort((a, b) => a - b);
  sfCrossCos.sort((a, b) => a - b);
  sfCrossL2.sort((a, b) => a - b);

  console.log('\n=== ONNX SFACE GUARANTEED DIFFERENT-PERSON PAIRS (SAME PHOTO, N=' + sfSameCos.length + ') ===');
  console.log({
    cosine: { min: pct(sfSameCos, 0), p25: pct(sfSameCos, 0.25), median: pct(sfSameCos, 0.5), p75: pct(sfSameCos, 0.75), max: pct(sfSameCos, 1) },
    l2Unit: { min: pct(sfSameL2, 0), p25: pct(sfSameL2, 0.25), median: pct(sfSameL2, 0.5), p75: pct(sfSameL2, 0.75), max: pct(sfSameL2, 1) },
  });

  console.log('\n=== ONNX SFACE CROSS-PHOTO ALL PAIRS (N=' + sfCrossCos.length + ') ===');
  console.log({
    cosine: { min: pct(sfCrossCos, 0), p10: pct(sfCrossCos, 0.1), p25: pct(sfCrossCos, 0.25), median: pct(sfCrossCos, 0.5), p75: pct(sfCrossCos, 0.75), p90: pct(sfCrossCos, 0.9), max: pct(sfCrossCos, 1) },
    l2Unit: { min: pct(sfCrossL2, 0), p10: pct(sfCrossL2, 0.1), p25: pct(sfCrossL2, 0.25), median: pct(sfCrossL2, 0.5), p75: pct(sfCrossL2, 0.75), p90: pct(sfCrossL2, 0.9), max: pct(sfCrossL2, 1) },
  });

  // Use the largest clear single-face portrait (P12) as a proxy reference query vs all 18 photos
  // (NOT a substitute for live mobile selfie ground truth — clearly labeled!)
  const refFace = allOnnxFaces.find((f) => f.alias === 'P12') || allOnnxFaces[0];
  if (refFace) {
    const queryRows = perPhoto.map((r) => {
      const pFaces = allOnnxFaces.filter((f) => f.alias === r.alias);
      if (!pFaces.length) return { alias: r.alias, faces: 0, bestCos: null, bestL2: null, allCos: [] };
      const sims = pFaces.map((f) => Number(cosineSimilarity(refFace.embedding, f.embedding).toFixed(4)));
      const l2s = pFaces.map((f) => Number(normalizedChordDistance(refFace.embedding, f.embedding).toFixed(4)));
      return { alias: r.alias, faces: pFaces.length, bestCos: Math.max(...sims), bestL2: Math.min(...l2s), allCos: sims };
    });
    queryRows.sort((a, b) => (b.bestCos ?? -9) - (a.bestCos ?? -9));
    console.log(`\n=== ONNX PROXY QUERY (${refFace.alias} vs ALL 18 PHOTOS — NO LIVE SELFIE) ===`);
    console.table(queryRows.map(({ allCos, ...r }) => r));
    console.log('MULTI-FACE PER-FACE SCORES (SFace vs ' + refFace.alias + '):');
    for (const r of queryRows) if (r.faces > 1) console.log(r.alias, r.allCos);

    // SFace official cosine threshold is 0.363 (L2 <= 1.128)
    const sweep = [0.25, 0.30, 0.363, 0.40, 0.45, 0.50, 0.55, 0.60, 0.65, 0.70];
    console.log('\n=== ONNX SFACE COSINE SWEEP (vs ' + refFace.alias + ') ===');
    console.table(sweep.map((t) => ({
      sfaceCosThresh: t,
      matchedPhotos: queryRows.filter((r) => r.bestCos !== null && r.bestCos >= t).length,
      rejectedPhotos: queryRows.filter((r) => r.bestCos === null || r.bestCos < t).length,
    })));
  }

  // Horizontal flip invariance check on P03, P12, P15
  console.log('\n=== ONNX HORIZONTAL FLIP INVARIANCE (P03, P12, P15) ===');
  for (const idx of [2, 11, 14]) {
    const p = photos[idx];
    if (!p?.originalPath || !fs.existsSync(p.originalPath)) continue;
    const orig = await onnxProvider.detectAndEmbed(p.originalPath, { scoreThreshold, detInputSize: 640 });
    const flippedBuf = await sharp(p.originalPath).rotate().flop().jpeg({ quality: 95 }).toBuffer();
    const flip = await onnxProvider.detectAndEmbed(flippedBuf, { scoreThreshold, detInputSize: 640 });
    if (orig.faces[0] && flip.faces[0]) {
      console.log(`P${String(idx + 1).padStart(2, '0')}:`, {
        cosSim: Number(cosineSimilarity(orig.faces[0].embedding, flip.faces[0].embedding).toFixed(4)),
        l2Unit: Number(normalizedChordDistance(orig.faces[0].embedding, flip.faces[0].embedding).toFixed(4)),
      });
    } else {
      console.log(`P${String(idx + 1).padStart(2, '0')}: count mismatch`, orig.faces.length, flip.faces.length);
    }
  }

  // Side-by-side compatibility guard test: SFace + face-api check (even same 128-d dim, modelVersion blocks mixing!)
  console.log('\n=== MODEL VERSION COMPATIBILITY GUARD ===');
  console.log('Cross-model cosine with modelVersion mismatch:', onnxProvider.compare(
    allOnnxFaces[0].embedding,
    faceApiDocs[0].embedding,
    { modelVersionA: onnxProvider.modelVersion, modelVersionB: 'face-api-1.7.15-resnet34-v1' }
  ));

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
