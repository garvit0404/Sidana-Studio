import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import dotenv from 'dotenv';
import { onnxProvider } from '../src/services/recognition/index.js';
import { cosineSimilarity, normalizedChordDistance, l2Norm } from '../src/services/recognition/types.js';
import faceService from '../src/services/faceService.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const eventIdStr = '6b28238f76cb9654fc7a5d32';
const onnxVersion = onnxProvider.modelVersion;

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;

  // 1. Check ALL events and ALL photos across entire DB to reconcile 18 vs 19
  const allEvents = await db.collection('events').find({}).toArray();
  console.log('=== ALL EVENTS IN DB ===');
  for (let i = 0; i < allEvents.length; i++) {
    const e = allEvents[i];
    const pCount = await db.collection('photos').countDocuments({ event: e._id });
    const delCount = await db.collection('photos').countDocuments({ event: e._id, isDeleted: true });
    const failCount = await db.collection('photos').countDocuments({ event: e._id, status: 'failed' });
    const upCount = await db.collection('uploadsessions').countDocuments({ event: e._id });
    const upIncomplete = await db.collection('uploadsessions').countDocuments({ event: e._id, status: { $ne: 'completed' } });
    console.log({
      alias: `E${i + 1}`,
      id: e._id.toString(),
      status: e.status,
      isPublished: e.isPublished,
      photosTotal: pCount,
      photosDeleted: delCount,
      photosFailed: failCount,
      uploadSessionsTotal: upCount,
      uploadSessionsNotCompleted: upIncomplete,
    });
  }

  // 2. Check ALL GuestMatchSessions (ONNX vs legacy)
  const eventId = new mongoose.Types.ObjectId(eventIdStr);
  const sessions = await db.collection('guestmatchsessions').find({ event: eventId }).sort({ updatedAt: -1 }).toArray();
  console.log('\n=== ALL GUEST MATCH SESSIONS IN E2 ===');
  sessions.forEach((s, i) => {
    console.log({
      alias: `S${i + 1}`,
      modelVersion: s.modelVersion || '(unset)',
      normMode: s.normMode || '(unset)',
      embDim: s.selfieEmbedding?.length || 0,
      embNorm: Number(l2Norm(s.selfieEmbedding).toFixed(4)),
      matchedCount: s.matchedPhotoIds?.length || 0,
      status: s.status,
      updatedAt: s.updatedAt,
    });
  });

  // Identify ONNX sessions (Case Study 002!)
  const onnxSessions = sessions.filter((s) => s.modelVersion === onnxVersion && s.selfieEmbedding?.length === 128);
  console.log(`\nONNX_SESSIONS_COUNT=${onnxSessions.length}`);

  // Pairwise similarity among ONNX sessions to distinguish Person A vs Person C!
  if (onnxSessions.length >= 2) {
    console.log('=== ONNX SESSION PAIRWISE SIMILARITY ===');
    for (let i = 0; i < onnxSessions.length; i++) {
      for (let j = i + 1; j < onnxSessions.length; j++) {
        console.log(`S${i + 1}_vs_S${j + 1}:`, {
          cos: Number(cosineSimilarity(onnxSessions[i].selfieEmbedding, onnxSessions[j].selfieEmbedding).toFixed(4)),
          l2: Number(normalizedChordDistance(onnxSessions[i].selfieEmbedding, onnxSessions[j].selfieEmbedding).toFixed(4)),
        });
      }
    }
  }

  // 3. Load all 18 photos + both ONNX and legacy face-api PhotoFace docs
  const photos = await db.collection('photos').find({ event: eventId }).sort({ createdAt: 1 }).toArray();
  const onnxFaces = await db.collection('photofaces').find({ event: eventId, 'metadata.modelVersion': onnxVersion }).toArray();
  const legacyFaces = await db.collection('photofaces').find({ event: eventId, 'metadata.modelVersion': { $ne: onnxVersion } }).toArray();
  console.log(`\nE2 COUNTS: photos=${photos.length}, onnxFaces=${onnxFaces.length}, legacyFaces=${legacyFaces.length}`);

  const onnxByPhoto = new Map();
  for (const f of onnxFaces) {
    const k = f.photo.toString();
    if (!onnxByPhoto.has(k)) onnxByPhoto.set(k, []);
    onnxByPhoto.get(k).push(f);
  }
  const legacyByPhoto = new Map();
  for (const f of legacyFaces) {
    const k = f.photo.toString();
    if (!legacyByPhoto.has(k)) legacyByPhoto.set(k, []);
    legacyByPhoto.get(k).push(f);
  }

  // Check quality & metadata + scores against EACH ONNX session!
  const rows = [];
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const alias = `P${String(i + 1).padStart(2, '0')}`;
    const oFaces = onnxByPhoto.get(p._id.toString()) || [];
    const lFaces = legacyByPhoto.get(p._id.toString()) || [];
    const origExists = p.originalPath && fs.existsSync(p.originalPath);
    let origMeta = null;
    let fileKb = null;
    let qual = null;
    if (origExists) {
      origMeta = await sharp(p.originalPath).metadata();
      fileKb = Math.round(fs.statSync(p.originalPath).size / 1024);
      const buf = await sharp(p.originalPath).rotate().toBuffer();
      qual = await faceService.assessImageQuality(buf);
    }

    const sessionScores = {};
    onnxSessions.forEach((s, si) => {
      const sKey = `S${si + 1}_cos`;
      if (oFaces.length === 0) {
        sessionScores[sKey] = null;
      } else {
        sessionScores[sKey] = Number(
          Math.max(...oFaces.map((f) => cosineSimilarity(s.selfieEmbedding, f.embedding))).toFixed(4)
        );
      }
    });

    const maxConf = oFaces.length ? Number(Math.max(...oFaces.map((f) => f.detectionConfidence)).toFixed(3)) : null;
    const minBox = oFaces.length
      ? `${Math.min(...oFaces.map((f) => f.boundingBox.width))}x${Math.min(...oFaces.map((f) => f.boundingBox.height))}`
      : '-';
    const maxBox = oFaces.length
      ? `${Math.max(...oFaces.map((f) => f.boundingBox.width))}x${Math.max(...oFaces.map((f) => f.boundingBox.height))}`
      : '-';

    rows.push({
      alias,
      w: origMeta?.width,
      h: origMeta?.height,
      exif: origMeta?.orientation || 1,
      fileKb,
      bright: qual?.meanBrightness,
      blur: qual?.blurScore,
      faFaces: lFaces.length,
      onnxFaces: oFaces.length,
      maxConf,
      minBox,
      maxBox,
      ...sessionScores,
    });
  }

  // Sort by S1_cos if present, else onnxFaces
  const sortKey = onnxSessions.length > 0 ? 'S1_cos' : 'onnxFaces';
  rows.sort((a, b) => (b[sortKey] ?? -9) - (a[sortKey] ?? -9));
  console.log('\n=== CASE STUDY 002 PER-PHOTO TABLE ===');
  console.table(rows);

  // Per-face scores for multi-face photos against each ONNX session
  if (onnxSessions.length > 0) {
    console.log('\n=== MULTI-FACE PER-FACE ONNX SCORES ===');
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      const oFaces = onnxByPhoto.get(p._id.toString()) || [];
      if (oFaces.length <= 1) continue;
      const alias = `P${String(i + 1).padStart(2, '0')}`;
      const info = { faces: oFaces.length };
      onnxSessions.forEach((s, si) => {
        info[`S${si + 1}`] = oFaces.map((f) => ({
          box: `${f.boundingBox.width}x${f.boundingBox.height}`,
          conf: f.detectionConfidence,
          cos: Number(cosineSimilarity(s.selfieEmbedding, f.embedding).toFixed(4)),
        }));
      });
      console.log(alias, JSON.stringify(info));
    }

    // Threshold sweep for EVERY ONNX session!
    const sweep = [0.363, 0.400, 0.420, 0.430, 0.440, 0.450, 0.460, 0.470, 0.480, 0.490, 0.500, 0.520, 0.550, 0.600];
    console.log('\n=== ONNX THRESHOLD SWEEP (MATCHED COUNT PER SESSION) ===');
    console.table(sweep.map((t) => {
      const row = { threshold: t };
      onnxSessions.forEach((_, si) => {
        const key = `S${si + 1}_cos`;
        row[`S${si + 1}_matched`] = rows.filter((r) => r[key] !== null && r[key] >= t).length;
      });
      return row;
    }));
  }

  // Check if any file in uploads/originals is NOT referenced in photos collection (reconcile 18 vs 19!)
  const origDir = path.resolve(process.cwd(), 'uploads/originals');
  if (fs.existsSync(origDir)) {
    const diskFiles = fs.readdirSync(origDir).filter((f) => !f.startsWith('.'));
    const allDbOrigs = await db.collection('photos').find({}).project({ originalPath: 1, event: 1 }).toArray();
    const dbSet = new Set(allDbOrigs.map((p) => path.basename(p.originalPath || '')));
    const unreferenced = diskFiles.filter((f) => !dbSet.has(f));
    console.log(`\nUPLOADS_ORIGINALS: disk=${diskFiles.length}, dbTotal=${allDbOrigs.length}, unreferencedOnDisk=${unreferenced.length}`);
  }

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
