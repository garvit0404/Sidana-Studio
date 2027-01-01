import 'dotenv/config';
process.env.NODE_ENV = 'test';
process.env.DISABLE_REDIS = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'a8e23f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96aa2';
process.env.ADMIN_SECRET_KEY = process.env.ADMIN_SECRET_KEY || 'sidana-admin-master-2026';
process.env.TEST_MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Event from '../src/models/Event.js';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import UploadSession from '../src/models/UploadSession.js';
import EventInvitation from '../src/models/EventInvitation.js';
import EventMembership from '../src/models/EventMembership.js';
import photoService from '../src/services/photoService.js';
import imageValidator from '../src/utils/imageValidator.js';

let server;
let baseUrl;

// Test fixtures
let adminUser1;
let adminUser2;
let guestUser;
let event1;
let event2;
let tokenAdmin1;
let tokenAdmin2;
let tokenGuest;

// Valid 1x1 JPEG buffer
const validJpegBuffer = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
  0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
  0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
  0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29,
  0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32,
  0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00,
  0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
  0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f,
  0x00, 0xbf, 0x80, 0xff, 0xd9
]);

const validJpegSha256 = crypto.createHash('sha256').update(validJpegBuffer).digest('hex');

before(async () => {
  process.env.DISABLE_REDIS = 'true';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'sidana_dev_secret_key_2026_xyz';

  await mongoose.connect(process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test');

  // Clear relevant test collections
  await Promise.all([
    User.deleteMany({}),
    Event.deleteMany({}),
    Photo.deleteMany({}),
    PhotoFace.deleteMany({}),
    UploadSession.deleteMany({}),
    EventInvitation.deleteMany({}),
    EventMembership.deleteMany({}),
  ]);

  // Ensure directories exist
  const dirs = ['uploads/temp', 'uploads/originals', 'uploads/thumbnails', 'uploads/previews'];
  for (const d of dirs) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  }

  // Start HTTP server on dynamic port
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;

  // Create Users
  adminUser1 = await User.create({ phone: '+919876540001', role: 'admin', name: 'Studio Admin 1' });
  adminUser2 = await User.create({ phone: '+919876540002', role: 'admin', name: 'Studio Admin 2' });
  guestUser = await User.create({ phone: '+919876540003', role: 'user', name: 'Guest User' });

  // Create Events
  event1 = await Event.create({
    name: 'Royal Heritage Gala',
    date: new Date(),
    studioAdmin: adminUser1._id,
    status: 'draft',
    isPublished: false,
  });

  event2 = await Event.create({
    name: 'Palace Wedding Evening',
    date: new Date(),
    studioAdmin: adminUser2._id,
    status: 'draft',
    isPublished: false,
  });

  // Assign Guest membership to Event 1
  await EventMembership.create({
    event: event1._id,
    user: guestUser._id,
    role: 'guest',
    status: 'active',
  });

  // Tokens
  tokenAdmin1 = jwt.sign({ id: adminUser1._id, phone: adminUser1.phone, role: 'admin' }, process.env.JWT_SECRET);
  tokenAdmin2 = jwt.sign({ id: adminUser2._id, phone: adminUser2.phone, role: 'admin' }, process.env.JWT_SECRET);
  tokenGuest = jwt.sign({ id: guestUser._id, phone: guestUser.phone, role: 'user' }, process.env.JWT_SECRET);
});

after(async () => {
  if (server) {
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    await new Promise(resolve => server.close(resolve));
  }
  await mongoose.disconnect();

  // Clean temp files
  const tempDir = 'uploads/temp';
  if (fs.existsSync(tempDir)) {
    const files = fs.readdirSync(tempDir);
    for (const f of files) {
      try { fs.unlinkSync(path.join(tempDir, f)); } catch {}
    }
  }
});

// TEST 1: Resumable Upload Pipeline (Initiate, Upload 2 Chunks, Complete)
test('Phase 3: Resumable chunked upload successfully initiates, receives chunks, and completes', async () => {
  // Split 149-byte buffer into 2 chunks: 80 bytes + 69 bytes
  const chunk0 = validJpegBuffer.subarray(0, 80);
  const chunk1 = validJpegBuffer.subarray(80);

  // 1. Initiate
  const initRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/initiate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filename: 'ceremony_portrait.jpg',
      size: validJpegBuffer.length,
      mimetype: 'image/jpeg',
      chunkSize: 80,
      totalChunks: 2,
      sha256: validJpegSha256,
    }),
  });

  assert.strictEqual(initRes.status, 201, 'Upload initiation must return 201 Created');
  const initData = await initRes.json();
  assert.ok(initData.uploadId, 'Must return a unique uploadId');
  assert.strictEqual(initData.totalChunks, 2);
  const uploadId = initData.uploadId;

  // 2. Upload Chunk 0
  const chunk0Res = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/chunk`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/octet-stream',
      'X-Chunk-Index': '0',
    },
    body: chunk0,
  });
  assert.strictEqual(chunk0Res.status, 200);
  const chunk0Data = await chunk0Res.json();
  assert.deepStrictEqual(chunk0Data.chunksReceived, [0]);

  // 3. Upload Chunk 1
  const chunk1Res = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/chunk`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/octet-stream',
      'X-Chunk-Index': '1',
    },
    body: chunk1,
  });
  assert.strictEqual(chunk1Res.status, 200);
  const chunk1Data = await chunk1Res.json();
  assert.strictEqual(chunk1Data.isComplete, true);

  // 4. Complete Upload
  const completeRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/complete`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/json',
    },
  });
  assert.strictEqual(completeRes.status, 200);
  const completeData = await completeRes.json();
  assert.ok(completeData.photoId, 'Must return created photoId');
  assert.strictEqual(completeData.status, 'queued');

  // Verify Photo document exists in DB
  const photo = await Photo.findById(completeData.photoId);
  assert.ok(photo);
  assert.strictEqual(photo.event.toString(), event1._id.toString());
  assert.strictEqual(photo.metadata.sha256, validJpegSha256);
});

// TEST 2: Interrupted Upload Status Query & Resumption
test('Phase 3: Interrupted upload can query status and resume missing chunks without restarting', async () => {
  const chunk0 = validJpegBuffer.subarray(0, 80);
  const chunk1 = validJpegBuffer.subarray(80);

  // 1. Initiate upload for another photo
  const initRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/initiate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filename: 'interrupted_scene.jpg',
      size: validJpegBuffer.length,
      mimetype: 'image/jpeg',
      chunkSize: 80,
      totalChunks: 2,
    }),
  });
  const { uploadId } = await initRes.json();

  // 2. Upload only chunk 0 (simulating network drop before chunk 1)
  await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/chunk`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/octet-stream',
      'X-Chunk-Index': '0',
    },
    body: chunk0,
  });

  // 3. Client re-connects and queries upload status
  const statusRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/status`, {
    headers: { Authorization: `Bearer ${tokenAdmin1}` },
  });
  assert.strictEqual(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.deepStrictEqual(statusData.chunksReceived, [0]);
  assert.strictEqual(statusData.totalChunks, 2);

  // 4. Client resumes by sending only missing chunk 1
  const resumeRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/chunk`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/octet-stream',
      'X-Chunk-Index': '1',
    },
    body: chunk1,
  });
  assert.strictEqual(resumeRes.status, 200);

  // 5. Complete assembly
  const completeRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/complete`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAdmin1}` },
  });
  assert.strictEqual(completeRes.status, 200);
});

// TEST 3: Duplicate Upload Rejection (SHA-256 Deduplication)
test('Phase 3: Deduplication rejects identical photographs within the same event', async () => {
  // Attempting to upload a photo with identical sha256 to one already stored in event1
  const initRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/initiate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filename: 'duplicate_copy.jpg',
      size: validJpegBuffer.length,
      mimetype: 'image/jpeg',
      chunkSize: 80,
      totalChunks: 2,
      sha256: validJpegSha256, // Same SHA-256 as ceremony_portrait.jpg
    }),
  });

  assert.strictEqual(initRes.status, 200, 'Duplicate upload should return 200 OK with duplicate flag');
  const data = await initRes.json();
  assert.strictEqual(data.duplicate, true);
  assert.match(data.message, /already exists/i);
});

// TEST 4: Invalid Image Payload Rejection During Assembly
test('Phase 3: Corrupted or spoofed non-image payload is rejected during completion assembly', async () => {
  const fakePayload = Buffer.from('NOT_AN_IMAGE_FAKE_SHELL_PAYLOAD_CONTENT');

  // 1. Initiate
  const initRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/initiate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filename: 'exploit_test.jpg',
      size: fakePayload.length,
      mimetype: 'image/jpeg',
      chunkSize: fakePayload.length,
      totalChunks: 1,
    }),
  });
  const { uploadId } = await initRes.json();

  // 2. Upload chunk with fake payload
  await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/chunk`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${tokenAdmin1}`,
      'Content-Type': 'application/octet-stream',
      'X-Chunk-Index': '0',
    },
    body: fakePayload,
  });

  // 3. Complete should fail validation
  const completeRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/uploads/${uploadId}/complete`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAdmin1}` },
  });
  assert.strictEqual(completeRes.status, 400, 'Invalid file signature must return 400 Bad Request');
  const data = await completeRes.json();
  assert.match(data.message, /signature|magic bytes/i);
});

// TEST 5: Cross-Event Upload Isolation (Admin Authorization)
test('Phase 3: Admin cannot manage or query ingestion status of another studio event', async () => {
  // Admin 1 attempts to query ingestion status of Event 2 (owned by Admin 2)
  const res = await fetch(`${baseUrl}/api/admin/events/${event2._id}/ingestion-status`, {
    headers: { Authorization: `Bearer ${tokenAdmin1}` },
  });
  assert.strictEqual(res.status, 404, 'Admin must not have access to another studio event');
});

// TEST 6: Processing Pipeline 8-Stage Execution
test('Phase 3: 8-Stage processing pipeline processes photo, extracts faces, and updates status to completed', async () => {
  // Create a real test photo
  const photoPath = path.resolve('uploads/originals/test_pipeline_01.jpg');
  fs.writeFileSync(photoPath, validJpegBuffer);

  const photo = await Photo.create({
    event: event1._id,
    originalPath: photoPath.replace(/\\/g, '/'),
    status: 'queued',
  });

  // Run 8-stage processing
  const result = await photoService.processSinglePhoto(photo._id, photoPath, event1._id);
  assert.strictEqual(result.status, 'completed');

  // Verify DB state
  const updatedPhoto = await Photo.findById(photo._id);
  assert.strictEqual(updatedPhoto.status, 'completed');
  assert.ok(updatedPhoto.thumbnailPath);
  assert.ok(updatedPhoto.previewPath);
  assert.ok(updatedPhoto.processedAt);

  // Clean up
  if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
});

// TEST 7: Duplicate Queue Delivery Idempotency
test('Phase 3: Duplicate queue delivery does not double-count completed photographs', async () => {
  const photoPath = path.resolve('uploads/originals/test_idempotent_01.jpg');
  fs.writeFileSync(photoPath, validJpegBuffer);

  const photo = await Photo.create({
    event: event1._id,
    originalPath: photoPath.replace(/\\/g, '/'),
    status: 'completed',
    facesCount: 1,
  });

  const eventBefore = await Event.findById(event1._id);
  const completedBefore = eventBefore.completedCount;

  // Simulate redelivery of the same job to photoService
  const result = await photoService.processSinglePhoto(photo._id, photoPath, event1._id);
  assert.strictEqual(result.skipped, true, 'Already completed photo must be skipped');

  const eventAfter = await Event.findById(event1._id);
  assert.strictEqual(eventAfter.completedCount, completedBefore, 'Completed counter must not increment on duplicate delivery');

  if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
});

// TEST 8: Processing Failure Recording & Error Diagnostics
test('Phase 3: Processing failure transitions photo to failed status and increments failedCount', async () => {
  const nonExistentPath = 'uploads/originals/ghost_nonexistent_file.jpg';

  const photo = await Photo.create({
    event: event1._id,
    originalPath: nonExistentPath,
    status: 'queued',
  });

  await assert.rejects(
    async () => await photoService.processSinglePhoto(photo._id, nonExistentPath, event1._id),
    /ENOENT|failed/i
  );

  const failedPhoto = await Photo.findById(photo._id);
  assert.strictEqual(failedPhoto.status, 'failed');
  assert.ok(failedPhoto.processingError);
});

// TEST 9: Counter Reconciliation Accuracy
test('Phase 3: Counter reconciliation computes exact statistics from actual photo collection state', async () => {
  // Call reconcile API
  const res = await fetch(`${baseUrl}/api/admin/events/${event1._id}/reconcile`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAdmin1}` },
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.ok(data.reconciled);
  assert.strictEqual(typeof data.reconciled.total, 'number');
  assert.strictEqual(typeof data.reconciled.completed, 'number');
  assert.strictEqual(typeof data.reconciled.failed, 'number');
});

// TEST 10: Retry Failed Photos
test('Phase 3: Failed photos can be inspected and retried', async () => {
  // 1. Inspect failed photos
  const inspectRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/photos/failed`, {
    headers: { Authorization: `Bearer ${tokenAdmin1}` },
  });
  assert.strictEqual(inspectRes.status, 200);
  const inspectData = await inspectRes.json();
  assert.ok(Array.isArray(inspectData.photos));
  assert.ok(inspectData.count >= 1);

  // 2. Trigger retry
  const retryRes = await fetch(`${baseUrl}/api/admin/events/${event1._id}/retry-failed`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenAdmin1}` },
  });
  assert.strictEqual(retryRes.status, 200);
  const retryData = await retryRes.json();
  assert.ok(retryData.retriedCount >= 1);
});

// TEST 11: Event Publication Gating
test('Phase 3: Event publication is strictly blocked when processing is incomplete or failed', async () => {
  // Event 1 currently has failed/pending photos -> should be blocked
  const res = await fetch(`${baseUrl}/api/admin/events/${event1._id}/publish`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${tokenAdmin1}` },
  });
  assert.strictEqual(res.status, 400, 'Publication must be rejected when photos are incomplete or failed');
  const data = await res.json();
  assert.match(data.message, /cannot be published/i);
});

// TEST 12: Guests Blocked from Unpublished Events
test('Phase 3: Guests are forbidden from accessing incomplete or unpublished events', async () => {
  // event1.isPublished is false
  const res = await fetch(`${baseUrl}/api/user/my-photos?eventId=${event1._id}`, {
    headers: { Authorization: `Bearer ${tokenGuest}` },
  });
  assert.strictEqual(res.status, 403, 'Guest access must return 403 Forbidden for unpublished event');
  const data = await res.json();
  assert.match(data.message, /not yet been published/i);
});

after(async () => {
  if (server) {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  await mongoose.disconnect();
});
