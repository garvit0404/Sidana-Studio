import fs from 'fs';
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

/**
 * Overlapping 2x2 tiled detection strategy on oriented full-resolution buffer.
 * Restores exact global coordinates and deduplicates boundary overlaps via NMS.
 */
async function detectTiled(filePath, { overlap = 0.20, detInputSize = 640, scoreThreshold = 0.6 } = {}) {
  const t0 = Date.now();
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

  const allFaces = [];
  for (const [ox, oy] of offsets) {
    const tilePng = await sharp(oriented.data, { raw: { width: W, height: H, channels: 3 } })
      .extract({ left: Math.max(0, ox), top: Math.max(0, oy), width: Math.min(tileW, W - ox), height: Math.min(tileH, H - oy) })
      .png()
      .toBuffer();

    const r = await onnxProvider.detectAndEmbed(tilePng, { detInputSize, scoreThreshold });
    for (const f of r.faces) {
      allFaces.push({
        ...f,
        box: {
          x: f.box.x + ox,
          y: f.box.y + oy,
          width: f.box.width,
          height: f.box.height,
        },
        landmarks: f.landmarks?.map(([lx, ly]) => [lx + ox, ly + oy]) || null,
      });
    }
  }

  return {
    faces: dedupFaces(allFaces, 0.35),
    rawDetections: allFaces.length,
    totalMs: Date.now() - t0,
  };
}

async function main() {
  const mongodReady = Boolean(process.env.MONGODB_URI);
  if (!mongodReady) throw new Error('MONGODB_URI missing');
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const eventId = new mongoose.Types.ObjectId(eventIdStr);
  const photos = await db.collection('photos').find({ event: eventId }).sort({ createdAt: 1 }).toArray();
  const sessions = await db.collection('guestmatchsessions').find({
    event: eventId,
    modelVersion: onnxProvider.modelVersion,
  }).sort({ updatedAt: -1 }).toArray();
  const personASelfie = sessions[0]?.selfieEmbedding || null;
  const personCSelfie = sessions[1]?.selfieEmbedding || null;

  await onnxProvider.loadModels({ intraOpNumThreads: 1 });

  const strategies = [
    { id: 'A_baseline_640', run: (p) => onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 640, scoreThreshold: 0.6 }) },
    { id: 'B1_hires_960', run: (p) => onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 960, scoreThreshold: 0.6 }) },
    { id: 'B2_hires_1280', run: (p) => onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 1280, scoreThreshold: 0.6 }) },
    {
      id: 'C_multiscale_640_1280',
      run: async (p) => {
        const t0 = Date.now();
        const r1 = await onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 640, scoreThreshold: 0.6 });
        const r2 = await onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 1280, scoreThreshold: 0.6 });
        const merged = dedupFaces([...r1.faces, ...r2.faces], 0.35);
        return { faces: merged, rawDetections: r1.faces.length + r2.faces.length, totalMs: Date.now() - t0 };
      },
    },
    {
      id: 'D_tiled_2x2_overlap20',
      run: async (p) => {
        const meta = await sharp(p.originalPath).metadata();
        if (Math.max(meta.width || 0, meta.height || 0) < 1000) {
          return onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 640, scoreThreshold: 0.6 });
        }
        return detectTiled(p.originalPath, { overlap: 0.20, detInputSize: 640, scoreThreshold: 0.6 });
      },
    },
    {
      id: 'E_adaptive_640_then_960',
      run: async (p) => {
        const t0 = Date.now();
        const r1 = await onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 640, scoreThreshold: 0.6 });
        const meta = await sharp(p.originalPath).metadata();
        const maxDim = Math.max(meta.width || 0, meta.height || 0);
        const hasSmall = r1.faces.some((f) => Math.min(f.box.width, f.box.height) < 65);
        if (maxDim >= 1400 && (hasSmall || r1.faces.length >= 3 || r1.faces.length === 0)) {
          const r2 = await onnxProvider.detectAndEmbed(p.originalPath, { detInputSize: 960, scoreThreshold: 0.6 });
          return { faces: dedupFaces([...r1.faces, ...r2.faces], 0.35), escalated: true, totalMs: Date.now() - t0 };
        }
        return { faces: r1.faces, escalated: false, totalMs: Date.now() - t0 };
      },
    },
  ];

  const summary = [];
  for (const strat of strategies) {
    let totalFaces = 0;
    let totalMs = 0;
    let maxRssMb = 0;
    let p06Faces = 0;
    let p06BestA = 0;
    let p04Faces = 0;
    let p04BestA = 0;
    let p07BestA = 0;
    let p16BestA = 0;
    let matchesA_050 = 0;
    let matchesA_044 = 0;
    let matchesC_044 = 0;
    let matchesC_050 = 0;
    let errors = 0;

    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      const alias = `P${String(i + 1).padStart(2, '0')}`;
      try {
        const r = await strat.run(p);
        const ms = r.totalMs ?? r.timings?.totalMs ?? 0;
        totalMs += ms;
        totalFaces += r.faces.length;
        const rss = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
        if (rss > maxRssMb) maxRssMb = rss;

        const bestA = personASelfie && r.faces.length
          ? Math.max(...r.faces.map((f) => cosineSimilarity(personASelfie, f.embedding)))
          : -1;
        const bestC = personCSelfie && r.faces.length
          ? Math.max(...r.faces.map((f) => cosineSimilarity(personCSelfie, f.embedding)))
          : -1;

        if (bestA >= 0.50) matchesA_050++;
        if (bestA >= 0.44) matchesA_044++;
        if (bestC >= 0.44) matchesC_044++;
        if (bestC >= 0.50) matchesC_050++;

        if (alias === 'P06') { p06Faces = r.faces.length; p06BestA = Number(bestA.toFixed(4)); }
        if (alias === 'P04') { p04Faces = r.faces.length; p04BestA = Number(bestA.toFixed(4)); }
        if (alias === 'P07') { p07BestA = Number(bestA.toFixed(4)); }
        if (alias === 'P16') { p16BestA = Number(bestA.toFixed(4)); }
      } catch (err) {
        errors++;
        console.error(`${strat.id} ${alias} ERROR:`, err.message);
      }
    }

    summary.push({
      strategy: strat.id,
      errors,
      totalFaces,
      avgMs: Math.round(totalMs / photos.length),
      totalMs,
      peakRssMb: maxRssMb,
      p04Faces,
      p04BestA,
      p06Faces,
      p06BestA,
      p07BestA,
      p16BestA,
      A_at_050: matchesA_050,
      A_at_044: matchesA_044,
      C_at_044: matchesC_044,
      C_at_050: matchesC_050,
    });
  }

  console.log('\n=== DETECTION STRATEGY BENCHMARK (E2, 18 REAL PHOTOS, threads=1) ===');
  console.table(summary);

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
