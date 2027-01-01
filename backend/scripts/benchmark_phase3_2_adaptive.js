import path from 'path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import dotenv from 'dotenv';
import { onnxProvider } from '../src/services/recognition/index.js';
import { cosineSimilarity } from '../src/services/recognition/types.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const eventIdStr = '6b28238f76cb9654fc7a5d32';

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter === 0) return 0;
  return inter / (a.width * a.height + b.width * b.height - inter);
}

function dedupFaces(faces, iouThresh = 0.35) {
  const sorted = [...faces].sort((a, b) => b.confidence - a.confidence);
  const kept = [];
  for (const f of sorted) {
    if (kept.every((k) => iou(k.box, f.box) < iouThresh)) kept.push(f);
  }
  return kept;
}

async function detectGlobalPlusTiles(filePath, { overlap = 0.25 } = {}) {
  const t0 = Date.now();
  const base = await onnxProvider.detectAndEmbed(filePath, { detInputSize: 640, scoreThreshold: 0.6 });
  const oriented = await sharp(filePath, { failOnError: true, limitInputPixels: 50_000_000 })
    .rotate()
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = oriented.info.width;
  const H = oriented.info.height;
  const tileW = Math.round(W * (0.5 + overlap / 2));
  const tileH = Math.round(H * (0.5 + overlap / 2));
  const offsets = [
    [0, 0],
    [W - tileW, 0],
    [0, H - tileH],
    [W - tileW, H - tileH],
  ];

  const all = [...base.faces];
  for (const [ox, oy] of offsets) {
    const tilePng = await sharp(oriented.data, { raw: { width: W, height: H, channels: 3 } })
      .extract({ left: ox, top: oy, width: Math.min(tileW, W - ox), height: Math.min(tileH, H - oy) })
      .png()
      .toBuffer();
    const r = await onnxProvider.detectAndEmbed(tilePng, { detInputSize: 640, scoreThreshold: 0.6 });
    for (const f of r.faces) {
      all.push({
        ...f,
        box: { x: f.box.x + ox, y: f.box.y + oy, width: f.box.width, height: f.box.height },
        landmarks: f.landmarks?.map(([lx, ly]) => [lx + ox, ly + oy]) || null,
      });
    }
  }
  return { faces: dedupFaces(all, 0.35), totalMs: Date.now() - t0 };
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const eventId = new mongoose.Types.ObjectId(eventIdStr);
  const photos = await db.collection('photos').find({ event: eventId }).sort({ createdAt: 1 }).toArray();
  const onnxFaces = await db.collection('photofaces').find({
    event: eventId,
    'metadata.modelVersion': onnxProvider.modelVersion,
  }).toArray();
  const sessions = await db.collection('guestmatchsessions').find({
    event: eventId,
    modelVersion: onnxProvider.modelVersion,
  }).sort({ updatedAt: -1 }).toArray();

  const personA = sessions[0]?.selfieEmbedding;
  const personC = sessions[1]?.selfieEmbedding;

  await onnxProvider.loadModels({ intraOpNumThreads: 1 });

  // Measure adaptive global + tiled on E2
  let totalFaces = 0;
  let totalMs = 0;
  let escalatedCount = 0;
  let p04Faces = 0, p06Faces = 0, p06BestA = 0, p04BestA = 0;
  let matchesA_044 = 0, matchesC_044 = 0;

  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const alias = `P${String(i + 1).padStart(2, '0')}`;
    const meta = await sharp(p.originalPath).metadata();
    const maxDim = Math.max(meta.width || 0, meta.height || 0);
    const t0 = Date.now();
    const base = await onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 640, scoreThreshold: 0.6 });
    const hasSmall = base.faces.some((f) => Math.min(f.box.width, f.box.height) < 65);
    let resFaces = base.faces;
    let ms = Date.now() - t0;
    if (maxDim >= 1400 && (hasSmall || base.faces.length >= 3 || base.faces.length === 0)) {
      escalatedCount++;
      const merged = await detectGlobalPlusTiles(p.originalPath, { overlap: 0.25 });
      resFaces = merged.faces;
      ms = Date.now() - t0;
    }
    totalFaces += resFaces.length;
    totalMs += ms;
    const bestA = Math.max(...resFaces.map((f) => cosineSimilarity(personA, f.embedding)), -1);
    const bestC = Math.max(...resFaces.map((f) => cosineSimilarity(personC, f.embedding)), -1);
    if (bestA >= 0.44) matchesA_044++;
    if (bestC >= 0.44) matchesC_044++;
    if (alias === 'P04') { p04Faces = resFaces.length; p04BestA = Number(bestA.toFixed(4)); }
    if (alias === 'P06') { p06Faces = resFaces.length; p06BestA = Number(bestA.toFixed(4)); }
  }

  console.log('E_ADAPTIVE_GLOBAL_PLUS_TILED:', {
    photos: photos.length,
    escalatedCount,
    totalFaces,
    avgMs: Math.round(totalMs / photos.length),
    totalMs,
    p04Faces,
    p04BestA,
    p06Faces,
    p06BestA,
    A_at_044: matchesA_044,
    C_at_044: matchesC_044,
    peakRssMb: Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10,
  });

  // Compute full threshold metrics assuming the observed cluster (15 A photos >=0.4497, 3 B photos <=0.2985)
  // CLEARLY LABELED as provisional pending explicit owner label CSV confirmation!
  const byPhoto = new Map();
  for (const f of onnxFaces) {
    const k = f.photo.toString();
    if (!byPhoto.has(k)) byPhoto.set(k, []);
    byPhoto.get(k).push(f);
  }
  const photoRows = photos.map((p, i) => {
    const pf = byPhoto.get(p._id.toString()) || [];
    const sA = pf.length ? Math.max(...pf.map((f) => cosineSimilarity(personA, f.embedding))) : -1;
    const sC = pf.length ? Math.max(...pf.map((f) => cosineSimilarity(personC, f.embedding))) : -1;
    const alias = `P${String(i + 1).padStart(2, '0')}`;
    const isA = !['P01', 'P02', 'P03'].includes(alias); // provisional from clear 0.1512 gap; pending owner CSV!
    return { alias, isA, sA, sC };
  });

  const thresholds = [0.363, 0.400, 0.420, 0.430, 0.440, 0.450, 0.460, 0.470, 0.480, 0.490, 0.500, 0.520, 0.550, 0.600];
  console.log('\n=== FULL THRESHOLD CALIBRATION METRICS (PROVISIONAL 15A/3B + ABSENT PERSON C) ===');
  const metrics = thresholds.map((t) => {
    const tp = photoRows.filter((r) => r.isA && r.sA >= t).length;
    const fn = photoRows.filter((r) => r.isA && r.sA < t).length;
    const fpB = photoRows.filter((r) => !r.isA && r.sA >= t).length;
    const tnB = photoRows.filter((r) => !r.isA && r.sA < t).length;
    const fpC = photoRows.filter((r) => r.sC >= t).length;
    const prec = tp + fpB > 0 ? tp / (tp + fpB) : 1;
    const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
    const spec = tnB + fpB > 0 ? tnB / (tnB + fpB) : 1;
    const fpr = fpB / (fpB + tnB);
    const fnr = fn / (tp + fn);
    const acc = (tp + tnB) / photoRows.length;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    return {
      t, tp, fpB, fn, tnB, fpC,
      acc: (acc * 100).toFixed(2) + '%',
      prec: (prec * 100).toFixed(2) + '%',
      rec: (rec * 100).toFixed(2) + '%',
      spec: (spec * 100).toFixed(2) + '%',
      fpr: (fpr * 100).toFixed(2) + '%',
      fnr: (fnr * 100).toFixed(2) + '%',
      f1: (f1 * 100).toFixed(2) + '%',
    };
  });
  console.table(metrics);

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
