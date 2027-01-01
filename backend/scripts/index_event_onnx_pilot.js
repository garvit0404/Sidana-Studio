import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import { onnxProvider } from '../src/services/recognition/index.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/**
 * Non-Destructive, Resumable, Idempotent Versioned ONNX Indexing CLI (Pilot Only)
 *
 * SAFETY:
 * - Inserts PhotoFace docs tagged with `metadata.modelVersion = opencv-zoo-yunet2023mar-sface2021dec-v1`
 * - NEVER deletes or overwrites legacy face-api PhotoFace descriptors!
 * - Skips photos already indexed for this exact modelVersion unless `--force` is passed.
 * - Prints NO raw embeddings, NO private filenames, and NO user PII.
 *
 * Usage:
 *   node scripts/index_event_onnx_pilot.js --event <eventId> [--threads 1] [--force]
 */

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run local pilot indexer in production mode.');
  process.exit(1);
}

const args = process.argv.slice(2);
const evIdx = args.indexOf('--event');
const eventIdStr = evIdx !== -1 ? args[evIdx + 1] : null;
const threadsIdx = args.indexOf('--threads');
const threads = threadsIdx !== -1 ? parseInt(args[threadsIdx + 1], 10) : 1;
const force = args.includes('--force');
const adaptiveFlag = args.includes('--adaptive');
const adaptiveTiling = adaptiveFlag || process.env.ONNX_ADAPTIVE_TILING === 'true';

async function main() {
  if (!eventIdStr || !mongoose.Types.ObjectId.isValid(eventIdStr)) {
    throw new Error('Pass a valid --event <ObjectId>');
  }
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI missing');

  await mongoose.connect(process.env.MONGODB_URI);
  await PhotoFace.syncIndexes();
  const loadInfo = await onnxProvider.loadModels({ intraOpNumThreads: threads });
  const eventId = new mongoose.Types.ObjectId(eventIdStr);
  const modelVersion = onnxProvider.modelVersion;

  const photos = await Photo.find({ event: eventId, isDeleted: { $ne: true } }).sort({ createdAt: 1 }).lean();
  const legacyCountBefore = await PhotoFace.countDocuments({
    event: eventId,
    'metadata.modelVersion': { $ne: modelVersion },
  });

  let indexed = 0;
  let skipped = 0;
  let failed = 0;
  let totalFaces = 0;
  let sumInferMs = 0;
  let sumDbMs = 0;
  let peakRssMb = 0;

  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const alias = `P${String(i + 1).padStart(2, '0')}`;

    const existingOnnx = await PhotoFace.countDocuments({
      event: eventId,
      photo: p._id,
      'metadata.modelVersion': modelVersion,
    });
    if (existingOnnx > 0 && !force) {
      skipped++;
      totalFaces += existingOnnx;
      continue;
    }

    if (!p.originalPath || !fs.existsSync(p.originalPath)) {
      failed++;
      console.log(`${alias}: SKIP (missing file)`);
      continue;
    }

    try {
      const res = await onnxProvider.detectAndEmbed(p.originalPath, {
        scoreThreshold: 0.6,
        detInputSize: 640,
        adaptiveTiling,
      });
      sumInferMs += res.timings.totalMs;

      const tDb0 = Date.now();
      await PhotoFace.deleteMany({
        event: eventId,
        photo: p._id,
        'metadata.modelVersion': modelVersion,
      });
      if (res.faces.length > 0) {
        await PhotoFace.insertMany(
          res.faces.map((f) => ({
            event: eventId,
            photo: p._id,
            embedding: f.embedding,
            boundingBox: f.box,
            detectionConfidence: f.confidence,
            metadata: {
              qualityScore: f.confidence,
              modelVersion,
              normMode: 'l2_unit',
            },
          }))
        );
      }
      const dbMs = Date.now() - tDb0;
      sumDbMs += dbMs;
      indexed++;
      totalFaces += res.faces.length;

      const rssMb = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
      if (rssMb > peakRssMb) peakRssMb = rssMb;
      console.log(`${alias}: faces=${res.faces.length}, tiled=${Boolean(res.tiledEscalated)}, inferMs=${res.timings.totalMs}, dbMs=${dbMs}`);
    } catch (err) {
      failed++;
      console.error(`${alias}: ERROR ${err.message}`);
    }
  }

  const legacyCountAfter = await PhotoFace.countDocuments({
    event: eventId,
    'metadata.modelVersion': { $ne: modelVersion },
  });

  console.log('\n=== VERSIONED ONNX PILOT INDEX SUMMARY ===', {
    eventId: eventIdStr,
    modelVersion,
    threads,
    adaptiveTiling,
    loadMs: loadInfo.loadMs,
    photosTotal: photos.length,
    indexed,
    skipped,
    failed,
    totalOnnxFaces: totalFaces,
    avgInferMs: indexed ? Math.round(sumInferMs / indexed) : 0,
    avgDbWriteMs: indexed ? Math.round(sumDbMs / indexed) : 0,
    legacyFaceApiDocsBefore: legacyCountBefore,
    legacyFaceApiDocsAfter: legacyCountAfter,
    legacyPreserved: legacyCountBefore === legacyCountAfter,
    peakRssMb,
  });

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
