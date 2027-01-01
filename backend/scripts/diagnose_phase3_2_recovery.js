import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import sharp from 'sharp';
import Event from '../src/models/Event.js';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import GuestMatchSession from '../src/models/GuestMatchSession.js';
import ConsentRecord from '../src/models/ConsentRecord.js';
import User from '../src/models/User.js';
import { cosineSimilarity, euclideanDistance, normalizeEmbedding } from '../src/services/recognition/types.js';
import { getActiveEngineInfo, getActiveThreshold } from '../src/services/recognition/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const TARGET_MODEL = 'opencv-zoo-yunet2023mar-sface2021dec-v1';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI missing');
  await mongoose.connect(uri);

  console.log('=== ACTIVE ENV CONFIG ===');
  console.log({
    RECOGNITION_ENGINE: process.env.RECOGNITION_ENGINE,
    ONNX_MATCH_THRESHOLD: process.env.ONNX_MATCH_THRESHOLD,
    MATCH_THRESHOLD: process.env.MATCH_THRESHOLD,
    ONNX_INTRA_OP_THREADS: process.env.ONNX_INTRA_OP_THREADS,
    ONNX_ADAPTIVE_TILING: process.env.ONNX_ADAPTIVE_TILING,
    WORKER_MODE: process.env.WORKER_MODE,
    activeEngineInfo: getActiveEngineInfo(),
    effectiveOnnxThreshold: getActiveThreshold('onnx'),
  });

  const events = await Event.find({ status: { $ne: 'deleted' } }).sort({ createdAt: -1 }).lean();
  console.log('\n=== ACTIVE EVENTS ===');
  for (const ev of events) {
    console.log({
      id: ev._id.toString(),
      name: ev.name,
      status: ev.status,
      isPublished: ev.isPublished,
      photoCount: ev.photoCount,
      createdAt: ev.createdAt,
      updatedAt: ev.updatedAt,
    });
  }

  const targetEvent = events.find((e) => e._id.toString() === '6b28238f76cb9654fc7a5d32') || events[0];
  if (!targetEvent) throw new Error('No active event found');
  const eventId = targetEvent._id;

  const photos = await Photo.find({ event: eventId, isDeleted: { $ne: true } }).sort({ createdAt: 1, _id: 1 }).lean();
  const photoAlias = new Map();
  photos.forEach((p, idx) => photoAlias.set(p._id.toString(), `P${String(idx + 1).padStart(2, '0')}`));

  console.log(`\n=== EVENT ${eventId} PHOTOS: ${photos.length} ===`);
  const allFaces = await PhotoFace.find({ event: eventId }).lean();
  const byModel = {};
  for (const f of allFaces) {
    const mv = f.metadata?.modelVersion || 'legacy-unversioned';
    byModel[mv] = (byModel[mv] || 0) + 1;
  }
  console.log('PhotoFace counts by modelVersion:', byModel);

  const onnxFacesByPhoto = new Map();
  for (const f of allFaces) {
    if (f.metadata?.modelVersion !== TARGET_MODEL) continue;
    const pid = f.photo.toString();
    if (!onnxFacesByPhoto.has(pid)) onnxFacesByPhoto.set(pid, []);
    onnxFacesByPhoto.get(pid).push(f);
  }

  const sessions = await GuestMatchSession.find({ event: eventId }).sort({ updatedAt: 1 }).lean();
  console.log(`\n=== GUEST MATCH SESSIONS IN EVENT (${sessions.length}) ===`);
  const sessionList = [];
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    const alias = `S${i + 1}`;
    const emb = Array.isArray(s.selfieEmbedding) ? normalizeEmbedding(s.selfieEmbedding, 128) : [];
    const u = await User.findById(s.user).select('role faceEmbedding faceEmbeddingModelVersion faceEmbeddingConsentDate faceEmbeddingExpiry updatedAt').lean();
    let userVsSessionCos = null;
    if (u?.faceEmbedding?.length === 128 && emb.length === 128) {
      userVsSessionCos = Number(cosineSimilarity(emb, normalizeEmbedding(u.faceEmbedding, 128)).toFixed(4));
    }
    sessionList.push({ alias, session: s, emb });
    console.log({
      alias,
      sessionId: s._id.toString().slice(-6),
      userSuffix: s.user.toString().slice(-6),
      role: u?.role,
      status: s.status,
      modelVersion: s.modelVersion,
      normMode: s.normMode,
      embLen: emb.length,
      storedMatchedCount: s.matchedPhotoIds?.length || 0,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      expiresAt: s.expiresAt,
      userModelVersion: u?.faceEmbeddingModelVersion,
      userConsentDate: u?.faceEmbeddingConsentDate,
      userVsSessionCos,
    });
  }

  // Pairwise session selfie cosine matrix
  console.log('\n=== PAIRWISE SESSION SELFIE SIMILARITY ===');
  for (let i = 0; i < sessionList.length; i++) {
    for (let j = i + 1; j < sessionList.length; j++) {
      if (sessionList[i].emb.length === 128 && sessionList[j].emb.length === 128) {
        const cos = cosineSimilarity(sessionList[i].emb, sessionList[j].emb);
        const l2 = euclideanDistance(sessionList[i].emb, sessionList[j].emb);
        console.log(`${sessionList[i].alias} vs ${sessionList[j].alias}: cos=${cos.toFixed(4)}, L2=${l2.toFixed(4)}`);
      }
    }
  }

  // Also check recent ConsentRecords
  const consents = await ConsentRecord.find({ event: eventId }).sort({ consentDate: -1 }).limit(15).lean();
  console.log('\n=== RECENT CONSENT RECORDS ===');
  for (const c of consents) {
    console.log({
      userSuffix: c.user.toString().slice(-6),
      consentGiven: c.consentGiven,
      revoked: c.revoked,
      consentDate: c.consentDate,
      revokedAt: c.revokedAt || null,
    });
  }

  // Also check Users with faceEmbedding even if GuestMatchSession was deleted!
  const usersWithEmb = await User.find({ 'faceEmbedding.0': { $exists: true } })
    .select('_id role faceEmbedding faceEmbeddingModelVersion faceEmbeddingConsentDate faceEmbeddingExpiry updatedAt')
    .sort({ updatedAt: -1 })
    .lean();
  console.log(`\n=== USERS WITH ACTIVE faceEmbedding (${usersWithEmb.length}) ===`);
  const activeUserEmbs = [];
  for (let i = 0; i < usersWithEmb.length; i++) {
    const u = usersWithEmb[i];
    const inSessions = sessionList.find((x) => x.session.user.toString() === u._id.toString());
    const uAlias = inSessions ? `${inSessions.alias}_user` : `U${i + 1}`;
    const emb = normalizeEmbedding(u.faceEmbedding, 128);
    activeUserEmbs.push({ alias: uAlias, u, emb });
    console.log({
      alias: uAlias,
      userSuffix: u._id.toString().slice(-6),
      role: u.role,
      modelVersion: u.faceEmbeddingModelVersion,
      embLen: emb.length,
      consentDate: u.faceEmbeddingConsentDate,
      updatedAt: u.updatedAt,
    });
  }

  // Check per-photo scores against every session + user embedding
  const probeList = sessionList.length > 0 ? sessionList : activeUserEmbs;
  console.log('\n=== PER-PHOTO ONNX DETAILS & SIMILARITIES ===');
  for (const p of photos) {
    const pid = p._id.toString();
    const alias = photoAlias.get(pid);
    const faces = onnxFacesByPhoto.get(pid) || [];

    // Check file dimensions/EXIF
    let metaStr = 'missing-file';
    const candidates = [
      p.originalPath,
      p.path,
      p.storageKey ? path.resolve(__dirname, '../uploads/originals', p.storageKey) : null,
      p.filename ? path.resolve(__dirname, '../uploads/originals', p.filename) : null,
    ].filter(Boolean);
    for (const fp of candidates) {
      if (fs.existsSync(fp)) {
        try {
          const m = await sharp(fp).metadata();
          const st = fs.statSync(fp);
          metaStr = `${m.width}x${m.height} ori=${m.orientation || 1} ${Math.round(st.size / 1024)}KB`;
        } catch (e) {
          metaStr = `err:${e.message}`;
        }
        break;
      }
    }

    const perProbe = {};
    for (const pr of probeList) {
      if (pr.emb.length !== 128) continue;
      let maxSim = -1;
      let bestFace = null;
      const allSims = [];
      for (const f of faces) {
        const sim = cosineSimilarity(pr.emb, normalizeEmbedding(f.embedding, 128));
        allSims.push(Number(sim.toFixed(4)));
        if (sim > maxSim) {
          maxSim = sim;
          bestFace = {
            box: f.boundingBox || f.box || f.metadata?.box || null,
            conf: f.confidence ?? f.metadata?.confidence ?? null,
          };
        }
      }
      perProbe[pr.alias] = {
        maxSim: Number(maxSim.toFixed(4)),
        m50: maxSim >= 0.50,
        m44: maxSim >= 0.44,
        bestConf: bestFace?.conf,
        bestBox: bestFace?.box,
        allSims: allSims.length > 1 ? allSims.sort((a, b) => b - a).slice(0, 5) : undefined,
      };
    }

    console.log(JSON.stringify({
      alias,
      idSuffix: pid.slice(-6),
      status: p.processingStatus || p.status,
      img: metaStr,
      onnxFaces: faces.length,
      scores: perProbe,
    }));
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('DIAG FAILED:', err);
  process.exit(1);
});
