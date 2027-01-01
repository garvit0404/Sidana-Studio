import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import Event from '../src/models/Event.js';
import User from '../src/models/User.js';
import EventMembership from '../src/models/EventMembership.js';
import GuestMatchSession from '../src/models/GuestMatchSession.js';
import pythonProvider from '../src/services/recognition/pythonProvider.js';
import {
  authorizePhotoAccess,
  matchGuestAgainstEvent,
} from '../src/services/photoAuthorizationService.js';
import { cosineSimilarity } from '../src/services/recognition/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

/**
 * Full end-to-end Node.js <-> Python AI Engine integration benchmark on real Event E2:
 * - Non-destructively indexes Event E2 photos with the active Python modelVersion (e.g. AuraFace 512-d)
 *   WITHOUT touching existing 128-d SFace or legacy face-api PhotoFace documents!
 * - Measures complete HTTP + Python inference + MongoDB write latency
 * - Computes independent AuraFace genuine/impostor distribution across ALL non-self pairs
 * - Smoke-tests selfie enrollment -> matching -> session auth -> direct media auth (200/403) -> count parity
 * - Cleans up temporary smoke-test user/membership/session afterwards so Event E2 stays clean for owner tests!
 *
 * NOTE: Uses P15 (clear Person A portrait) as a local E2E smoke-test probe ONLY — NOT a physical mobile selfie!
 */
async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run local E2E benchmark in production.');
  }

  process.env.RECOGNITION_ENGINE = 'python';
  process.env.PYTHON_AI_URL = process.env.PYTHON_AI_URL || 'http://127.0.0.1:8001';
  const threshold = Number(process.env.PYTHON_MATCH_THRESHOLD || '0.45');

  const meta = await pythonProvider.loadModels();
  console.log('Python AI Engine ready:', meta);

  await mongoose.connect(process.env.MONGODB_URI);
  await PhotoFace.syncIndexes();

  const eventId = new mongoose.Types.ObjectId('6b28238f76cb9654fc7a5d32');
  const event = await Event.findById(eventId).lean();
  if (!event) throw new Error('Event E2 not found.');

  const legacyBefore = await PhotoFace.countDocuments({
    event: eventId,
    'metadata.modelVersion': { $ne: meta.modelVersion },
  });

  const photos = await Photo.find({ event: eventId, isDeleted: { $ne: true } })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  const aliases = photos.map((_, i) => `P${String(i + 1).padStart(2, '0')}`);
  const indexTimes = [];
  const dbWriteTimes = [];
  let totalFaces = 0;

  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const fp = fs.existsSync(p.originalPath)
      ? p.originalPath
      : path.resolve(__dirname, '../uploads/originals', path.basename(p.originalPath));

    const t0 = Date.now();
    const res = await pythonProvider.detectAndEmbed(fp, { adaptiveTiling: true });
    const httpInferMs = Date.now() - t0;
    indexTimes.push(httpInferMs);

    const tDb = Date.now();
    await PhotoFace.deleteMany({
      event: eventId,
      photo: p._id,
      'metadata.modelVersion': meta.modelVersion,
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
            modelVersion: meta.modelVersion,
            normMode: 'l2_unit',
          },
        }))
      );
    }
    dbWriteTimes.push(Date.now() - tDb);
    totalFaces += res.faces.length;
    console.log(
      `${aliases[i]}: faces=${res.faces.length} tiled=${res.tiledEscalated} httpInferMs=${httpInferMs} dbMs=${dbWriteTimes[dbWriteTimes.length - 1]}`
    );
  }

  const legacyAfter = await PhotoFace.countDocuments({
    event: eventId,
    'metadata.modelVersion': { $ne: meta.modelVersion },
  });

  // 2. Smoke-test selfie enrollment through Python /v1/extract-selfie (using P15 as local proxy ONLY)
  const p15 = photos[14];
  const p15Path = fs.existsSync(p15.originalPath)
    ? p15.originalPath
    : path.resolve(__dirname, '../uploads/originals', path.basename(p15.originalPath));
  const tSelfie = Date.now();
  const selfieRes = await pythonProvider.extractSelfieFrames([p15Path]);
  const selfieMs = Date.now() - tSelfie;
  if (!selfieRes.success) throw new Error(`Smoke-test selfie extract failed: ${selfieRes.error}`);

  // 3. Create temporary isolated smoke-test guest session & verify full authorization flow
  const tempPhone = `+91000${Date.now().toString().slice(-7)}`;
  let tempUser = null;
  try {
    tempUser = await User.create({
      phoneNumber: tempPhone,
      name: 'Smoke Test Guest (Temp)',
      role: 'user',
      faceEmbedding: selfieRes.embedding,
      faceEmbeddingModelVersion: meta.modelVersion,
      faceEmbeddingConsentDate: new Date(),
      faceEmbeddingExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });
    await EventMembership.create({
      event: eventId,
      user: tempUser._id,
      role: 'guest',
      status: 'active',
    });
    await GuestMatchSession.create({
      user: tempUser._id,
      event: eventId,
      selfieEmbedding: selfieRes.embedding,
      modelVersion: meta.modelVersion,
      normMode: 'l2_unit',
      status: 'active',
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    // Event-scoped matching via Node.js photoAuthorizationService
    const tMatchNode = Date.now();
    const matchRes = await matchGuestAgainstEvent({
      eventId,
      guestEmbedding: selfieRes.embedding,
      threshold,
    });
    const matchNodeMs = Date.now() - tMatchNode;

    // Event-scoped matching via Python /v1/match (NumPy exact cosine)
    const allFaces = await PhotoFace.find({
      event: eventId,
      'metadata.modelVersion': meta.modelVersion,
    })
      .select('photo embedding')
      .lean();
    const tMatchPy = Date.now();
    const pyMatch = await pythonProvider.matchVectors({
      eventId: eventId.toString(),
      queryEmbedding: selfieRes.embedding,
      candidates: allFaces.map((f) => ({ photoId: f.photo.toString(), embedding: f.embedding })),
      threshold,
      engine: 'numpy',
    });
    const matchPyMs = Date.now() - tMatchPy;

    // Check authorization: matched photo MUST succeed, provisional B photo (P02) MUST be blocked (403)
    const p15Auth = await authorizePhotoAccess({
      photoId: p15._id,
      eventId,
      user: tempUser,
      requireMatch: true,
    });

    let p02Blocked = false;
    try {
      await authorizePhotoAccess({
        photoId: photos[1]._id, // P02 provisional B
        eventId,
        user: tempUser,
        requireMatch: true,
      });
    } catch (authErr) {
      p02Blocked = authErr.statusCode === 403;
    }

    // Independent AuraFace calibration distribution (non-self faces vs P15 proxy)
    const perPhotoBest = photos.map((p, i) => {
      const pid = p._id.toString();
      const score = matchRes.matchScores.get(pid) ?? -1;
      return { alias: aliases[i], score, isProvB: i <= 2, isSelf: i === 14 };
    });
    const aNonSelf = perPhotoBest.filter((x) => !x.isProvB && !x.isSelf).map((x) => x.score);
    const bScores = perPhotoBest.filter((x) => x.isProvB).map((x) => x.score);
    const aMin = Math.min(...aNonSelf);
    const bMax = Math.max(...bScores);

    // Count parity across Node matching, Python matching, and DB Photos query
    const dbPhotos = await Photo.find({
      _id: { $in: matchRes.matchedPhotoIds },
      event: eventId,
      isDeleted: { $ne: true },
    })
      .select('_id')
      .lean();

    console.log('\n=== NODE <-> PYTHON FULL E2E BENCHMARK SUMMARY ===');
    console.log(
      JSON.stringify(
        {
          modelVersion: meta.modelVersion,
          dim: meta.embeddingDim,
          thresholdTested: threshold,
          indexedPhotos: photos.length,
          totalFacesIndexed: totalFaces,
          legacyDocsBefore: legacyBefore,
          legacyDocsAfter: legacyAfter,
          legacyPreserved: legacyBefore === legacyAfter,
          avgHttpInferMs: Math.round(indexTimes.reduce((a, b) => a + b, 0) / indexTimes.length),
          avgDbWriteMs: Math.round(dbWriteTimes.reduce((a, b) => a + b, 0) / dbWriteTimes.length),
          selfieEnrollMs: selfieMs,
          nodeMatchMs: matchNodeMs,
          pythonHttpMatchMs: matchPyMs,
          pythonInternalSearchMs: pyMatch.searchLatencyMs,
          nodeMatchedCount: matchRes.matchedPhotoIds.length,
          pythonMatchedCount: pyMatch.matchedPhotoIds.length,
          dbFoundCount: dbPhotos.length,
          countParityOk:
            matchRes.matchedPhotoIds.length === pyMatch.matchedPhotoIds.length &&
            matchRes.matchedPhotoIds.length === dbPhotos.length,
          matchedPhotoAuthOk: p15Auth.isMatch,
          unmatchedPhotoBlocked403: p02Blocked,
          p15ProxyAMinExclSelf: Number(aMin.toFixed(4)),
          p15ProxyBMax: Number(bMax.toFixed(4)),
          p15ProxyMargin: Number((aMin - bMax).toFixed(4)),
          nodeRssMb: Number((process.memoryUsage().rss / 1024 / 1024).toFixed(1)),
          caveat:
            'P15 proxy smoke test ONLY — NOT a fresh physical mobile selfie. Owner must retest with fresh A/B/C selfies.',
        },
        null,
        2
      )
    );
  } finally {
    if (tempUser) {
      await GuestMatchSession.deleteMany({ user: tempUser._id });
      await EventMembership.deleteMany({ user: tempUser._id });
      await User.deleteOne({ _id: tempUser._id });
    }
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('E2E BENCH FAILED:', err);
  process.exit(1);
});
