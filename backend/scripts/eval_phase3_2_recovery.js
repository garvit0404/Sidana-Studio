import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import sharp from 'sharp';
import Event from '../src/models/Event.js';
import Photo from '../src/models/Photo.js';
import GuestMatchSession from '../src/models/GuestMatchSession.js';
import onnxProvider, { computeTileOffsets, mergeTileDetections } from '../src/services/recognition/onnxProvider.js';
import { cosineSimilarity, normalizeEmbedding } from '../src/services/recognition/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const TARGET_MODEL = 'opencv-zoo-yunet2023mar-sface2021dec-v1';
// Provisional grouping from Phase 3.2 forensic audit (pending owner CSV confirmation)
const PROVISIONAL_B_ALIASES = new Set(['P01', 'P02', 'P03']);

function qualityScore(det, imgW, imgH) {
  const area = Math.max(1, det.box.width * det.box.height);
  const edgeMargin = Math.min(
    det.box.x,
    det.box.y,
    imgW - (det.box.x + det.box.width),
    imgH - (det.box.y + det.box.height)
  );
  const clipPenalty = edgeMargin < 2 ? 0.65 : 1.0;
  // Favor high confidence, larger unclipped crops, and global source slightly when tied
  const sourceBonus = det._source === 'global' ? 1.05 : 1.0;
  return det.confidence * Math.log(area + 10) * clipPenalty * sourceBonus;
}

function qualityAwareMerge(detections, imgW, imgH, iouThresh = 0.35) {
  const scored = detections.map((d) => ({ ...d, _q: qualityScore(d, imgW, imgH) }));
  scored.sort((a, b) => b._q - a._q);
  const kept = [];
  for (const det of scored) {
    const overlaps = kept.some((k) => {
      const x1 = Math.max(k.box.x, det.box.x);
      const y1 = Math.max(k.box.y, det.box.y);
      const x2 = Math.min(k.box.x + k.box.width, det.box.x + det.box.width);
      const y2 = Math.min(k.box.y + k.box.height, det.box.y + det.box.height);
      const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
      if (inter === 0) return false;
      const u = k.box.width * k.box.height + det.box.width * det.box.height - inter;
      return inter / u >= iouThresh;
    });
    if (!overlaps) kept.push(det);
  }
  return kept;
}

function aggregateEmbeddings(vecs) {
  const dim = vecs[0].length;
  const sum = new Array(dim).fill(0);
  for (const v of vecs) {
    const n = normalizeEmbedding(v, dim);
    for (let i = 0; i < dim; i++) sum[i] += n[i];
  }
  return normalizeEmbedding(sum, dim);
}

function metricsFor(rows, key, threshold) {
  let tp = 0, fn = 0, fpB = 0, tnB = 0, fpC = 0;
  for (const r of rows) {
    const isB = PROVISIONAL_B_ALIASES.has(r.alias);
    const hitA = r[key] >= threshold;
    if (!isB) {
      if (hitA) tp++; else fn++;
    } else {
      if (hitA) fpB++; else tnB++;
    }
    if (r[`${key}_C`] >= threshold) fpC++;
  }
  return { tp, fn, fpB, tnB, fpC };
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  await onnxProvider.loadModels({ intraOpNumThreads: 1 });

  const eventId = '6b28238f76cb9654fc7a5d32';
  const photos = await Photo.find({ event: eventId, isDeleted: { $ne: true } })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  const sessions = await GuestMatchSession.find({
    event: eventId,
    modelVersion: TARGET_MODEL,
  })
    .sort({ updatedAt: 1 })
    .lean();

  if (sessions.length < 4) {
    console.log(`Found ${sessions.length} ONNX sessions.`);
  }
  // Map S4=C1, S5=A1, S6=C2, S7=A2 based on timestamps / match counts verified in forensic audit
  const S4 = sessions.find((s) => s._id.toString().endsWith('d44518'));
  const S5 = sessions.find((s) => s._id.toString().endsWith('d44632'));
  const S6 = sessions.find((s) => s._id.toString().endsWith('934106'));
  const S7 = sessions.find((s) => s._id.toString().endsWith('9341b0'));

  const embC1 = normalizeEmbedding(S4.selfieEmbedding, 128);
  const embA1 = normalizeEmbedding(S5.selfieEmbedding, 128);
  const embC2 = normalizeEmbedding(S6.selfieEmbedding, 128);
  const embA2 = normalizeEmbedding(S7.selfieEmbedding, 128);
  const embAMulti = aggregateEmbeddings([embA1, embA2]);
  const embCMulti = aggregateEmbeddings([embC1, embC2]);

  console.log('Loaded real physical ONNX selfies:', {
    A_pair_cos: Number(cosineSimilarity(embA1, embA2).toFixed(4)),
    C_pair_cos: Number(cosineSimilarity(embC1, embC2).toFixed(4)),
    A_multi_vs_C_multi: Number(cosineSimilarity(embAMulti, embCMulti).toFixed(4)),
  });

  const rows = [];
  let totBaseMs = 0, totAdpMs = 0;

  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const alias = `P${String(i + 1).padStart(2, '0')}`;
    const fp = fs.existsSync(p.originalPath)
      ? p.originalPath
      : path.resolve(__dirname, '../uploads/originals', path.basename(p.originalPath));

    const meta = await sharp(fp).rotate().metadata();
    const resBase = await onnxProvider.detectAndEmbed(fp, { adaptiveTiling: false });
    totBaseMs += resBase.timings.totalMs;

    const resAdp = await onnxProvider.detectAndEmbed(fp, { adaptiveTiling: true });
    totAdpMs += resAdp.timings.totalMs;

    // Also compute normal vs horizontally flipped comparison on baseline for P06/all photos (sanity check!)
    const maxFor = (faces, probe) => {
      if (!faces.length) return -1;
      let best = -1;
      for (const f of faces) {
        const s = cosineSimilarity(probe, f.embedding);
        if (s > best) best = s;
      }
      return Number(best.toFixed(4));
    };

    const bestBoxFor = (faces, probe) => {
      let best = -1, box = null, conf = null, yaw = null;
      for (const f of faces) {
        const s = cosineSimilarity(probe, f.embedding);
        if (s > best) {
          best = s;
          box = `${f.box.width}x${f.box.height}`;
          conf = f.confidence;
          yaw = f.framing?.yawRatio ?? null;
        }
      }
      return { sim: Number(best.toFixed(4)), box, conf, yaw };
    };

    const bA1 = bestBoxFor(resBase.faces, embA1);
    const bA2 = bestBoxFor(resBase.faces, embA2);
    const bAM = bestBoxFor(resBase.faces, embAMulti);
    const aA1 = bestBoxFor(resAdp.faces, embA1);
    const aA2 = bestBoxFor(resAdp.faces, embA2);
    const aAM = bestBoxFor(resAdp.faces, embAMulti);

    const bC1 = maxFor(resBase.faces, embC1);
    const bC2 = maxFor(resBase.faces, embC2);
    const bCM = maxFor(resBase.faces, embCMulti);
    const aC1 = maxFor(resAdp.faces, embC1);
    const aC2 = maxFor(resAdp.faces, embC2);
    const aCM = maxFor(resAdp.faces, embCMulti);

    rows.push({
      alias,
      gt: PROVISIONAL_B_ALIASES.has(alias) ? 'B_provisional' : 'A_provisional',
      res: `${meta.width}x${meta.height}`,
      ori: meta.orientation || 1,
      baseFaces: resBase.faces.length,
      adpFaces: resAdp.faces.length,
      escalated: resAdp.tiledEscalated,
      baseBox: bA2.box,
      baseConf: bA2.conf,
      baseYaw: bA2.yaw,
      base_A1: bA1.sim,
      base_A2: bA2.sim,
      base_AM: bAM.sim,
      base_C1: bC1,
      base_C2: bC2,
      base_CM: bCM,
      adp_A1: aA1.sim,
      adp_A2: aA2.sim,
      adp_AM: aAM.sim,
      adp_C1: aC1,
      adp_C2: aC2,
      adp_CM: aCM,
      adpBox: aA2.box,
      adpConf: aA2.conf,
      baseMs: resBase.timings.totalMs,
      adpMs: resAdp.timings.totalMs,
      // helper fields for summary
      base_A1_C: bC1, base_A2_C: bC2, base_AM_C: bCM,
      adp_A1_C: aC1, adp_A2_C: aC2, adp_AM_C: aCM,
    });
  }

  const peakRssMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);

  console.log('\n=== SUMMARY BY STRATEGY & SELFIE ===');
  for (const strat of ['base_A1', 'base_A2', 'base_AM', 'adp_A1', 'adp_A2', 'adp_AM']) {
    const aVals = rows.filter((r) => !PROVISIONAL_B_ALIASES.has(r.alias)).map((r) => r[strat]);
    const bVals = rows.filter((r) => PROVISIONAL_B_ALIASES.has(r.alias)).map((r) => r[strat]);
    const cVals = rows.map((r) => r[`${strat}_C`]);
    const aMin = Math.min(...aVals);
    const bMax = Math.max(...bVals);
    const cMax = Math.max(...cVals);
    const negMax = Math.max(bMax, cMax);
    console.log({
      strat,
      A_min: Number(aMin.toFixed(4)),
      P06: rows.find((r) => r.alias === 'P06')[strat],
      B_max: Number(bMax.toFixed(4)),
      C_max: Number(cMax.toFixed(4)),
      margin_A_vs_neg: Number((aMin - negMax).toFixed(4)),
      m50: metricsFor(rows, strat, 0.50),
      m44: metricsFor(rows, strat, 0.44),
      m42: metricsFor(rows, strat, 0.42),
    });
  }

  console.log({
    avgBaseMs: Math.round(totBaseMs / photos.length),
    avgAdpMs: Math.round(totAdpMs / photos.length),
    peakRssMb,
  });

  // Also write CSV to PHASE_3_2_RECOVERY
  const outDir = path.resolve(__dirname, '../../PHASE_3_2_RECOVERY');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const header = [
    'alias', 'gt_provisional', 'resolution', 'exif_ori',
    'base_faces', 'adp_faces', 'tiled_escalated',
    'base_box_A2', 'base_conf_A2', 'base_yaw_A2',
    'base_A1_S5', 'base_A2_S7', 'base_AM_multi', 'base_C1_S4', 'base_C2_S6', 'base_CM_multi',
    'adp_A1_S5', 'adp_A2_S7', 'adp_AM_multi', 'adp_C1_S4', 'adp_C2_S6', 'adp_CM_multi',
    'adp_box_A2', 'adp_conf_A2',
    'rejection_reason_A2_at_0.50', 'base_ms', 'adp_ms',
  ].join(',');

  const csvLines = [header];
  for (const r of rows) {
    let reason = 'MATCHED_AT_0.50';
    if (PROVISIONAL_B_ALIASES.has(r.alias)) {
      reason = r.base_A2 >= 0.50 ? 'FALSE_POSITIVE' : 'TRUE_NEGATIVE_PROVISIONAL_B';
    } else if (r.base_A2 < 0.50) {
      reason = `BELOW_0.50_THRESHOLD (base=${r.base_A2}, adp=${r.adp_A2}, multi=${r.adp_AM})`;
    }
    csvLines.push([
      r.alias, r.gt, r.res, r.ori,
      r.baseFaces, r.adpFaces, r.escalated,
      r.baseBox, r.baseConf, r.baseYaw,
      r.base_A1, r.base_A2, r.base_AM, r.base_C1, r.base_C2, r.base_CM,
      r.adp_A1, r.adp_A2, r.adp_AM, r.adp_C1, r.adp_C2, r.adp_CM,
      r.adpBox, r.adpConf,
      `"${reason}"`, r.baseMs, r.adpMs,
    ].join(','));
  }
  fs.writeFileSync(path.join(outDir, 'RECOGNITION_COMPARISON.csv'), csvLines.join('\n') + '\n', 'utf8');
  console.log('Wrote PHASE_3_2_RECOVERY/RECOGNITION_COMPARISON.csv');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('EVAL FAILED:', err);
  process.exit(1);
});
