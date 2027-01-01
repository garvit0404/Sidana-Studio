import './_testEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Event from '../src/models/Event.js';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import EventMembership from '../src/models/EventMembership.js';
import GuestMatchSession from '../src/models/GuestMatchSession.js';
import { getRecognitionProvider, getActiveThreshold, onnxProvider } from '../src/services/recognition/index.js';
import { matchGuestAgainstEvent, authorizePhotoAccess, getMatchPolicy } from '../src/services/photoAuthorizationService.js';

const TEST_DB_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';

test('Phase 3.1 ONNX Pilot Integration, Version Isolation & Fail-Closed Suite', async (t) => {
  let server;
  let baseUrl;
  let admin;
  let guestA;
  let guestC;
  let event1;
  let photo1;
  let origEngine;
  let origOnnxThresh;
  let origLegacyThresh;
  let origModelsPath;
  const onnxModelVersion = onnxProvider.modelVersion;

  before(async () => {
    origEngine = process.env.RECOGNITION_ENGINE;
    origOnnxThresh = process.env.ONNX_MATCH_THRESHOLD;
    origLegacyThresh = process.env.MATCH_THRESHOLD;
    origModelsPath = process.env.ONNX_MODELS_PATH;

    await mongoose.connect(TEST_DB_URI);
    await PhotoFace.syncIndexes();

    server = http.createServer(app);
    await new Promise((res) => server.listen(0, '127.0.0.1', res));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    admin = await User.create({ name: 'P3.1 Admin', phone: '+917700010001', role: 'admin', isOwner: true, status: 'active' });
    guestA = await User.create({ name: 'Guest A', phone: '+917700010002', role: 'user', isGuest: true, status: 'active' });
    guestC = await User.create({ name: 'Guest C (Absent)', phone: '+917700010003', role: 'user', isGuest: true, status: 'active' });

    event1 = await Event.create({
      name: 'P3.1 ONNX Pilot Test',
      date: new Date('2026-12-25'),
      studioAdmin: admin._id,
      status: 'published',
      isPublished: true,
    });

    await EventMembership.create({ event: event1._id, user: guestA._id, role: 'guest', status: 'active' });
    await EventMembership.create({ event: event1._id, user: guestC._id, role: 'guest', status: 'active' });

    photo1 = await Photo.create({
      event: event1._id,
      originalPath: 'originals/p31-pilot-dummy.jpg',
      storageKey: 'originals/p31-pilot-dummy.jpg',
      thumbnailKey: 'thumbnails/p31-pilot-dummy.jpg',
      previewKey: 'previews/p31-pilot-dummy.jpg',
      status: 'completed',
      facesCount: 1,
    });

    // Seed BOTH a legacy face-api descriptor AND a distinct ONNX descriptor on the SAME photo
    const legacyVec = new Array(128).fill(0);
    legacyVec[0] = 1;
    const onnxVec = new Array(128).fill(0);
    onnxVec[1] = 1;

    await PhotoFace.insertMany([
      {
        event: event1._id,
        photo: photo1._id,
        embedding: legacyVec,
        boundingBox: { x: 10, y: 10, width: 100, height: 100 },
        detectionConfidence: 0.95,
        metadata: { qualityScore: 0.95, modelVersion: 'face-api-1.7.15-resnet34-v1', normMode: 'l2_unit' },
      },
      {
        event: event1._id,
        photo: photo1._id,
        embedding: onnxVec,
        boundingBox: { x: 12, y: 12, width: 102, height: 102 },
        detectionConfidence: 0.93,
        metadata: { qualityScore: 0.93, modelVersion: onnxModelVersion, normMode: 'l2_unit' },
      },
    ]);
  });

  after(async () => {
    if (origEngine === undefined) delete process.env.RECOGNITION_ENGINE;
    else process.env.RECOGNITION_ENGINE = origEngine;
    if (origOnnxThresh === undefined) delete process.env.ONNX_MATCH_THRESHOLD;
    else process.env.ONNX_MATCH_THRESHOLD = origOnnxThresh;
    if (origLegacyThresh === undefined) delete process.env.MATCH_THRESHOLD;
    else process.env.MATCH_THRESHOLD = origLegacyThresh;
    if (origModelsPath === undefined) delete process.env.ONNX_MODELS_PATH;
    else process.env.ONNX_MODELS_PATH = origModelsPath;
    onnxProvider.resetSessions();

    await PhotoFace.deleteMany({ event: event1._id });
    await GuestMatchSession.deleteMany({ event: event1._id });
    await EventMembership.deleteMany({ event: event1._id });
    await Photo.deleteMany({ event: event1._id });
    await Event.deleteOne({ _id: event1._id });
    await User.deleteMany({ _id: { $in: [admin._id, guestA._id, guestC._id] } });
    await new Promise((res) => server.close(res));
    await mongoose.disconnect();
  });

  await t.test('1. Uses ONNX_MATCH_THRESHOLD instead of legacy MATCH_THRESHOLD', () => {
    process.env.RECOGNITION_ENGINE = 'onnx';
    process.env.MATCH_THRESHOLD = '0.70';
    process.env.ONNX_MATCH_THRESHOLD = '0.52';
    assert.equal(getActiveThreshold(), 0.52);
    assert.equal(getMatchPolicy().engine, 'onnx');
    assert.equal(getMatchPolicy().threshold, 0.52);
    assert.equal(getMatchPolicy().modelVersion, onnxModelVersion);
  });

  await t.test('2. Strictly isolates ONNX descriptors from legacy face-api descriptors (both 128-d)', async () => {
    process.env.RECOGNITION_ENGINE = 'onnx';
    process.env.ONNX_MATCH_THRESHOLD = '0.50';

    const legacyQuery = new Array(128).fill(0);
    legacyQuery[0] = 1; // exact match to legacy face-api vector ONLY
    const onnxQuery = new Array(128).fill(0);
    onnxQuery[1] = 1; // exact match to ONNX vector ONLY

    // Under ONNX engine, legacy vector MUST return ZERO matches!
    const resLegacy = await matchGuestAgainstEvent({
      eventId: event1._id,
      guestEmbedding: legacyQuery,
      returnDiagnostics: true,
    });
    assert.equal(resLegacy.matchedPhotoIds.length, 0, 'ONNX must never match legacy face-api vector');

    // Under ONNX engine, matching ONNX vector succeeds cleanly!
    const resOnnx = await matchGuestAgainstEvent({
      eventId: event1._id,
      guestEmbedding: onnxQuery,
      returnDiagnostics: true,
    });
    assert.equal(resOnnx.matchedPhotoIds.length, 1);
    assert.equal(resOnnx.decisions[0].matched, true);
  });

  await t.test('3. Absent Person C receives 0 photos & is blocked from direct media/download authorization', async () => {
    process.env.RECOGNITION_ENGINE = 'onnx';
    process.env.ONNX_MATCH_THRESHOLD = '0.50';

    const absentVec = new Array(128).fill(0);
    absentVec[2] = 1; // orthogonal to both legacy and ONNX stored faces

    guestC.faceEmbedding = absentVec;
    guestC.faceEmbeddingModelVersion = onnxModelVersion;
    guestC.faceEmbeddingExpiry = new Date(Date.now() + 86400000);
    await guestC.save();

    await GuestMatchSession.create({
      user: guestC._id,
      event: event1._id,
      selfieEmbedding: absentVec,
      modelVersion: onnxModelVersion,
      normMode: 'l2_unit',
      status: 'active',
      matchedPhotoIds: [],
      expiresAt: new Date(Date.now() + 86400000),
    });

    const tokenC = jwt.sign({ id: guestC._id, role: 'user', sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const myPhotosRes = await fetch(`${baseUrl}/api/user/my-photos?eventId=${event1._id}`, {
      headers: { Cookie: `sidana_session=${tokenC}` },
    });
    assert.equal(myPhotosRes.status, 200);
    const body = await myPhotosRes.json();
    assert.equal(body.status, 'ready');
    assert.equal(body.count, 0);
    assert.deepEqual(body.photos, []);
    assert.equal(body.diagnostics.engine, 'onnx');
    assert.equal(body.diagnostics.threshold, 0.5);
    assert.equal(JSON.stringify(body.diagnostics).includes('embedding'), false, 'Must never leak raw embeddings');

    // Direct authorization check must reject unmatched Person C
    await assert.rejects(
      () => authorizePhotoAccess({ photoId: photo1._id, eventId: event1._id, user: guestC }),
      /not authorized/i
    );
  });

  await t.test('4. Switching model requires fresh selfie (stale legacy session rejected with 403)', async () => {
    process.env.RECOGNITION_ENGINE = 'onnx';
    const legacyVec = new Array(128).fill(0);
    legacyVec[0] = 1;
    guestA.faceEmbedding = legacyVec;
    guestA.faceEmbeddingModelVersion = 'face-api-1.7.15-resnet34-v1';
    guestA.faceEmbeddingExpiry = new Date(Date.now() + 86400000);
    await guestA.save();

    await GuestMatchSession.findOneAndUpdate(
      { user: guestA._id, event: event1._id },
      {
        $set: {
          selfieEmbedding: legacyVec,
          modelVersion: 'face-api-1.7.15-resnet34-v1',
          normMode: 'l2_unit',
          status: 'active',
          matchedPhotoIds: [photo1._id],
          expiresAt: new Date(Date.now() + 86400000),
        },
      },
      { upsert: true }
    );

    const tokenA = jwt.sign({ id: guestA._id, role: 'user', sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const bioRes = await fetch(`${baseUrl}/api/user/biometrics/status`, {
      headers: { Cookie: `sidana_session=${tokenA}` },
    });
    assert.equal(bioRes.status, 200);
    const bioJson = await bioRes.json();
    assert.equal(bioJson.hasFace, false);
    assert.equal(bioJson.modelMismatch, true);

    const photosRes = await fetch(`${baseUrl}/api/user/my-photos?eventId=${event1._id}`, {
      headers: { Cookie: `sidana_session=${tokenA}` },
    });
    assert.equal(photosRes.status, 403);
  });

  await t.test('5. Fail-closed: unknown engine throws & missing ONNX weights never fall back to face-api', async (st) => {
    assert.throws(() => getRecognitionProvider('invalid-engine'), /Unsupported RECOGNITION_ENGINE/);

    process.env.RECOGNITION_ENGINE = 'onnx';
    process.env.ONNX_MODELS_PATH = path.resolve(process.cwd(), 'nonexistent-onnx-models-dir');
    onnxProvider.resetSessions();
    assert.equal(onnxProvider.isAvailable(), false);
    await assert.rejects(() => onnxProvider.loadModels(), /ONNX evaluation models missing/);

    // Restore valid model path & confirm health/ready reports onnx cleanly when local weights exist
    if (origModelsPath === undefined) delete process.env.ONNX_MODELS_PATH;
    else process.env.ONNX_MODELS_PATH = origModelsPath;
    if (!onnxProvider.isAvailable()) {
      st.skip('ONNX evaluation model weights are not tracked in Git / unavailable in CI.');
      return;
    }
    await onnxProvider.loadModels({ intraOpNumThreads: 1 });
    const readyRes = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(readyRes.status, 200);
    const readyJson = await readyRes.json();
    assert.equal(readyJson.engine, 'onnx');
    assert.equal(readyJson.modelVersion, onnxModelVersion);
    assert.equal(readyJson.models, 'loaded');
  });

  await t.test(
    '6. Real ONNX provider loads & rejects dark/blurry selfie frames with structured errors',
    { skip: !onnxProvider.isAvailable() ? 'ONNX evaluation model weights are not tracked in Git / unavailable in CI.' : false },
    async () => {
      const darkBuf = await sharp({ create: { width: 240, height: 240, channels: 3, background: { r: 6, g: 6, b: 6 } } }).jpeg().toBuffer();
      const darkRes = await onnxProvider.extractSingleFace(darkBuf);
      assert.equal(darkRes.success, false);
      assert.equal(darkRes.error, 'POOR_LIGHTING');

      const flatBuf = await sharp({ create: { width: 240, height: 240, channels: 3, background: { r: 120, g: 120, b: 120 } } }).jpeg().toBuffer();
      const blurRes = await onnxProvider.extractSingleFace(flatBuf);
      assert.equal(blurRes.success, false);
      assert.equal(blurRes.error, 'FACE_BLURRY');
    }
  );
});
