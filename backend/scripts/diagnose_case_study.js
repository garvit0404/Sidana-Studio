import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import dotenv from 'dotenv';
import faceService from '../src/services/faceService.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/**
 * Development-Only Read-Only Diagnostic CLI for Sidana Studios AI Case Study Analysis.
 *
 * SAFETY GUARANTEES:
 * - Strictly read-only (never modifies MongoDB or deletes any photo/descriptor).
 * - Prints NO raw embeddings, NO private filenames, NO user PII, and NO phone numbers.
 * - Gated to non-production unless ALLOW_DEV_DIAGNOSTIC=true is explicitly passed.
 *
 * Usage:
 *   node scripts/diagnose_case_study.js [--event <eventId>] [--probe-zero-faces]
 */

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_DIAGNOSTIC !== 'true') {
  console.error('Refusing to run development diagnostic script in production mode.');
  process.exit(1);
}

const args = process.argv.slice(2);
const eventArgIdx = args.indexOf('--event');
const requestedEventId = eventArgIdx !== -1 ? args[eventArgIdx + 1] : null;
const probeZeroFaces = args.includes('--probe-zero-faces');

const vecNorm = (vec) => {
  if (!Array.isArray(vec) || vec.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += vec[i] * vec[i];
  return Math.sqrt(sum);
};

const cosine = (a, b) => {
  if (!a || !b || a.length !== b.length) return 0;
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    d += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? d / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
};

const chordDist = (a, b) => {
  const c = Math.max(-1, Math.min(1, cosine(a, b)));
  return Math.sqrt(2 * (1 - c));
};

const rawEuclid = (a, b) => {
  if (!a || !b || a.length !== b.length) return Infinity;
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    s += diff * diff;
  }
  return Math.sqrt(s);
};

async function main() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required.');
  }
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;

  const events = await db.collection('events').find({ status: { $ne: 'deleted' } }).sort({ createdAt: -1 }).toArray();
  const targetEvent = requestedEventId
    ? events.find((e) => e._id.toString() === requestedEventId)
    : events[0];

  if (!targetEvent) {
    console.error('No matching active event found.');
    await mongoose.disconnect();
    process.exit(1);
  }

  const eventId = targetEvent._id;
  const allPhotos = await db.collection('photos').find({ event: eventId }).sort({ createdAt: 1 }).toArray();
  const faces = await db.collection('photofaces').find({ event: eventId }).toArray();
  const sessions = await db.collection('guestmatchsessions').find({ event: eventId, status: 'active' }).sort({ updatedAt: 1 }).toArray();

  const facesByPhoto = new Map();
  for (const f of faces) {
    const k = f.photo.toString();
    if (!facesByPhoto.has(k)) facesByPhoto.set(k, []);
    facesByPhoto.get(k).push(f);
  }

  console.log('=== DIAGNOSTIC CONTEXT ===');
  console.log({
    eventAlias: 'TARGET_EVENT',
    eventStatus: targetEvent.status,
    isPublished: targetEvent.isPublished,
    totalPhotos: allPhotos.length,
    deletedPhotos: allPhotos.filter((p) => p.isDeleted).length,
    totalPhotoFaceDocs: faces.length,
    activeMatchSessions: sessions.length,
    configuredMatchThreshold: process.env.MATCH_THRESHOLD || '0.70 (default)',
  });

  if (sessions.length >= 2) {
    console.log('SESSION_PAIR_COMPARISON (S1 vs S2):', {
      s1Updated: sessions[0].updatedAt,
      s2Updated: sessions[1].updatedAt,
      s1Norm: Number(vecNorm(sessions[0].selfieEmbedding).toFixed(4)),
      s2Norm: Number(vecNorm(sessions[1].selfieEmbedding).toFixed(4)),
      cosSim: Number(cosine(sessions[0].selfieEmbedding, sessions[1].selfieEmbedding).toFixed(4)),
      chordDist: Number(chordDist(sessions[0].selfieEmbedding, sessions[1].selfieEmbedding).toFixed(4)),
      s1Matches: sessions[0].matchedPhotoIds?.length || 0,
      s2Matches: sessions[1].matchedPhotoIds?.length || 0,
    });
  }

  const primarySession = sessions[sessions.length - 1] || null;
  const guestEmb = primarySession?.selfieEmbedding || null;
  const matchedSet = new Set((primarySession?.matchedPhotoIds || []).map((id) => id.toString()));

  // Compute BOTH stored-descriptor metrics AND fresh live re-inference (in-memory only, NO DB writes!)
  await faceService.loadModels();

  const rows = [];
  let totalInferMs = 0;
  let inferCount = 0;
  let maxRssMb = 0;

  for (let i = 0; i < allPhotos.length; i++) {
    const p = allPhotos[i];
    const alias = `P${String(i + 1).padStart(2, '0')}`;
    const pf = facesByPhoto.get(p._id.toString()) || [];
    const origExists = p.originalPath && fs.existsSync(p.originalPath);
    let origMeta = null;
    let procMs = null;
    let liveBestCos = null;
    let liveBestRawDist = null;
    let liveFacesCount = null;
    let liveBestNorm = null;

    if (origExists) {
      origMeta = await sharp(p.originalPath).metadata();
      // Read-only live re-extraction in memory to compare raw unnormalized embeddings vs stored
      const t0 = Date.now();
      const liveDets = await faceService.detectFaces(p.originalPath);
      procMs = Date.now() - t0;
      totalInferMs += procMs;
      inferCount++;
      liveFacesCount = liveDets.length;
      const rssMb = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
      if (rssMb > maxRssMb) maxRssMb = rssMb;

      if (guestEmb && liveDets.length > 0) {
        liveBestCos = Math.max(...liveDets.map((d) => cosine(guestEmb, d.embedding)));
        liveBestRawDist = Math.min(...liveDets.map((d) => rawEuclid(guestEmb, d.embedding)));
        liveBestNorm = vecNorm(liveDets[0].embedding);
      }
    }

    const storedScores = pf.map((f) => ({
      dim: f.embedding?.length || 0,
      norm: Number(vecNorm(f.embedding).toFixed(4)),
      detConf: f.detectionConfidence,
      boxW: f.boundingBox?.width || 0,
      boxH: f.boundingBox?.height || 0,
      cos: guestEmb ? Number(cosine(guestEmb, f.embedding).toFixed(4)) : null,
      chord: guestEmb ? Number(chordDist(guestEmb, f.embedding).toFixed(4)) : null,
      mixedEuclid: guestEmb ? Number(rawEuclid(guestEmb, f.embedding).toFixed(4)) : null,
    }));

    const bestStored = storedScores.length
      ? storedScores.reduce((best, cur) => ((cur.cos ?? -1) > (best.cos ?? -1) ? cur : best))
      : null;

    rows.push({
      alias,
      isDeleted: !!p.isDeleted,
      origW: origMeta?.width || null,
      origH: origMeta?.height || null,
      exifOrient: origMeta?.orientation || 1,
      storedFaces: pf.length,
      liveFaces: liveFacesCount,
      bestConf: bestStored?.detConf ?? null,
      box: bestStored ? `${bestStored.boxW}x${bestStored.boxH}` : '-',
      storedNorm: bestStored?.norm ?? null,
      liveNorm: liveBestNorm !== null ? Number(liveBestNorm.toFixed(4)) : null,
      storedCos: bestStored?.cos ?? null,
      storedChord: bestStored?.chord ?? null,
      mixedEuclid: bestStored?.mixedEuclid ?? null,
      liveCos: liveBestCos !== null ? Number(liveBestCos.toFixed(4)) : null,
      inSession: matchedSet.has(p._id.toString()),
      inferMs: procMs,
      perFaceCos: storedScores.map((s) => s.cos).filter((x) => x !== null),
      perFaceChord: storedScores.map((s) => s.chord).filter((x) => x !== null),
    });

    if (probeZeroFaces && origExists && pf.length === 0) {
      const q = await faceService.assessImageQuality(await sharp(p.originalPath).rotate().toBuffer());
      const det50 = await faceService.detectFaces(p.originalPath, { minConfidence: 0.50 });
      const det30 = await faceService.detectFaces(p.originalPath, { minConfidence: 0.30 });
      console.log(`ZERO_FACE_PROBE ${alias}:`, {
        origW: origMeta?.width,
        origH: origMeta?.height,
        exifOrient: origMeta?.orientation || 1,
        quality: q,
        det050: det50.map((d) => ({ conf: d.confidence, box: d.box, yaw: d.framing?.yawRatio, clipped: d.framing?.isClipped })),
        det030: det30.map((d) => ({ conf: d.confidence, box: d.box, yaw: d.framing?.yawRatio, clipped: d.framing?.isClipped })),
      });
    }
  }

  rows.sort((a, b) => (b.storedCos ?? -1) - (a.storedCos ?? -1));
  console.log('\n=== SORTED PER-PHOTO DIAGNOSTICS (HIGHEST COSINE FIRST) ===');
  console.table(rows.map(({ perFaceCos, perFaceChord, ...rest }) => rest));

  console.log('\n=== MULTI-FACE PER-FACE SCORES ===');
  for (const r of rows) {
    if (r.storedFaces > 1) {
      console.log(r.alias, {
        faces: r.storedFaces,
        perFaceCos: r.perFaceCos,
        perFaceChord: r.perFaceChord,
      });
    }
  }

  console.log('\n=== INFERENCE BENCHMARK (REAL PHOTOS, IN-MEMORY ONLY) ===');
  console.log({
    photosBenchmarked: inferCount,
    avgInferMs: inferCount ? Math.round(totalInferMs / inferCount) : 0,
    totalInferMs,
    peakRssMb: maxRssMb,
  });

  // Also test raw (unnormalized) face-api Euclidean distance between stored PhotoFace descriptors themselves!
  // This tells us the TRUE intra-photo / cross-photo separation inside dlib/face-api's raw ~1.30-norm space
  // (completely immune to the Phase 2 norm-mismatch bug!).
  const allSingleFaceDocs = rows
    .filter((r) => r.storedFaces >= 1 && r.storedCos !== null)
    .map((r) => r.alias);

  const cosThresholds = [0.65, 0.70, 0.72, 0.75, 0.78, 0.80, 0.82, 0.85, 0.88, 0.90, 0.91, 0.92, 0.93, 0.94, 0.95];
  console.log('\n=== COSINE THRESHOLD SWEEP (MATCHED PHOTO COUNT, NO GROUND-TRUTH LABELS ASSIGNED) ===');
  console.table(cosThresholds.map((t) => ({
    cosThreshold: t,
    equivChordDist: Number(Math.sqrt(2 * (1 - t)).toFixed(4)),
    matchedCount: rows.filter((r) => r.storedCos !== null && r.storedCos >= t).length,
    rejectedCount: rows.filter((r) => r.storedCos === null || r.storedCos < t).length,
  })));

  // Check pairwise distances among ALL 27 stored PhotoFace embeddings (raw dlib space vs unit cosine)
  const rawDists = [];
  const cosSims = [];
  for (let i = 0; i < faces.length; i++) {
    for (let j = i + 1; j < faces.length; j++) {
      if (faces[i].photo.toString() === faces[j].photo.toString()) continue;
      rawDists.push(rawEuclid(faces[i].embedding, faces[j].embedding));
      cosSims.push(cosine(faces[i].embedding, faces[j].embedding));
    }
  }
  rawDists.sort((a, b) => a - b);
  cosSims.sort((a, b) => a - b);
  const pct = (arr, p) => Number(arr[Math.min(arr.length - 1, Math.floor(arr.length * p))].toFixed(4));
  console.log('\n=== ALL CROSS-PHOTO FACE PAIR DISTRIBUTIONS (N=' + rawDists.length + ') ===');
  console.log('RAW_EUCLID_DIST (dlib native ~1.30 norm):', {
    min: pct(rawDists, 0), p10: pct(rawDists, 0.1), p25: pct(rawDists, 0.25),
    median: pct(rawDists, 0.5), p75: pct(rawDists, 0.75), p90: pct(rawDists, 0.9), max: pct(rawDists, 1),
  });
  console.log('COSINE_SIMILARITY (unit sphere):', {
    min: pct(cosSims, 0), p10: pct(cosSims, 0.1), p25: pct(cosSims, 0.25),
    median: pct(cosSims, 0.5), p75: pct(cosSims, 0.75), p90: pct(cosSims, 0.9), max: pct(cosSims, 1),
  });

  // Check same-photo different-person pairs (guaranteed impostors! Since no photo contains two copies of same person)
  const samePhotoDists = [];
  const samePhotoCos = [];
  for (let i = 0; i < faces.length; i++) {
    for (let j = i + 1; j < faces.length; j++) {
      if (faces[i].photo.toString() !== faces[j].photo.toString()) continue;
      samePhotoDists.push(rawEuclid(faces[i].embedding, faces[j].embedding));
      samePhotoCos.push(cosine(faces[i].embedding, faces[j].embedding));
    }
  }
  samePhotoDists.sort((a, b) => a - b);
  samePhotoCos.sort((a, b) => a - b);
  if (samePhotoDists.length > 0) {
    console.log('\n=== GUARANTEED DIFFERENT-PERSON PAIRS (SAME PHOTO, N=' + samePhotoDists.length + ') ===');
    console.log('RAW_EUCLID_DIST:', {
      min: pct(samePhotoDists, 0), p25: pct(samePhotoDists, 0.25), median: pct(samePhotoDists, 0.5),
      p75: pct(samePhotoDists, 0.75), max: pct(samePhotoDists, 1),
    });
    console.log('COSINE_SIMILARITY:', {
      min: pct(samePhotoCos, 0), p25: pct(samePhotoCos, 0.25), median: pct(samePhotoCos, 0.5),
      p75: pct(samePhotoCos, 0.75), max: pct(samePhotoCos, 1),
    });
  }

  console.log('\nSINGLE_OR_MULTI_FACE_COUNT:', allSingleFaceDocs.length);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
