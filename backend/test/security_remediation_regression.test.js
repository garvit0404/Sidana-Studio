import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.DISABLE_REDIS = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
process.env.COOKIE_SECRET = process.env.COOKIE_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
process.env.CSRF_SECRET = process.env.CSRF_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
process.env.DOWNLOAD_SECRET = process.env.DOWNLOAD_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'a8e23f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96aa2';
process.env.ADMIN_SECRET_KEY = process.env.ADMIN_SECRET_KEY || 'sidana-admin-master-2026';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Event from '../src/models/Event.js';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import EventInvitation from '../src/models/EventInvitation.js';
import EventMembership from '../src/models/EventMembership.js';
import ConsentRecord from '../src/models/ConsentRecord.js';
import GuestMatchSession from '../src/models/GuestMatchSession.js';
import storageService from '../src/services/storageService.js';

const TEST_DB_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';

// Seedable embedding generator
function generateTestEmbedding(seed = 1) {
  const vec = [];
  let sumSq = 0;
  for (let i = 0; i < 128; i++) {
    const x = Math.sin(seed * 777 + i * 1337);
    vec.push(x);
    sumSq += x * x;
  }
  const norm = Math.sqrt(sumSq);
  return vec.map(v => v / norm);
}

function createValidTestJpeg(filepath) {
  const dir = path.dirname(filepath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const rawBytes = [
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
    0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
    0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
    0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
    0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27,
    0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x28,
    0x00, 0x28, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01,
    0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04,
    0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f,
    0x00, 0xbf, 0x80, 0xff, 0xd9,
  ];
  fs.writeFileSync(filepath, Buffer.from(rawBytes));
}

test('Security Remediation & IDOR Defense Regression Suite', async (t) => {
  let server = null;
  let baseUrl = '';

  let userA = null;
  let userB = null;
  let eventA = null;
  let eventB = null;
  let photoA = null;
  let photoB = null;

  let cookieUserA = '';
  let cookieUserB = '';
  let csrfTokenA = '';
  let csrfTokenB = '';

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI);
    }

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;

    // Clean up
    await Event.deleteMany({ name: { $in: ['Remediation Event A', 'Remediation Event B'] } });

    // Create Admin User
    const adminUser = await User.create({
      phone: `admin_${Date.now()}`,
      name: 'Studio Master Admin',
      role: 'admin',
    });

    // Create Events
    eventA = await Event.create({
      name: 'Remediation Event A',
      date: new Date(),
      isPublished: true,
      status: 'published',
      studioAdmin: adminUser._id,
    });

    eventB = await Event.create({
      name: 'Remediation Event B',
      date: new Date(),
      isPublished: true,
      status: 'published',
      studioAdmin: adminUser._id,
    });

    // Create Users
    userA = await User.create({
      phone: `guest_a_${Date.now()}`,
      name: 'Guest A',
      role: 'user',
      isGuest: true,
    });

    userB = await User.create({
      phone: `guest_b_${Date.now()}`,
      name: 'Guest B',
      role: 'user',
      isGuest: true,
    });

    // Create Memberships: User A is member of Event A ONLY. User B is member of Event B ONLY.
    await EventMembership.create({
      event: eventA._id,
      user: userA._id,
      role: 'guest',
      status: 'active',
    });

    await EventMembership.create({
      event: eventB._id,
      user: userB._id,
      role: 'guest',
      status: 'active',
    });

    // Create Photo Fixtures
    createValidTestJpeg('uploads/thumbnails/thumb_test_a.jpg');
    createValidTestJpeg('uploads/previews/preview_test_a.jpg');
    createValidTestJpeg('uploads/originals/orig_test_a.jpg');

    createValidTestJpeg('uploads/thumbnails/thumb_test_b.jpg');
    createValidTestJpeg('uploads/previews/preview_test_b.jpg');
    createValidTestJpeg('uploads/originals/orig_test_b.jpg');

    photoA = await Photo.create({
      event: eventA._id,
      originalPath: 'uploads/originals/orig_test_a.jpg',
      thumbnailPath: 'uploads/thumbnails/thumb_test_a.jpg',
      previewPath: 'uploads/previews/preview_test_a.jpg',
      status: 'completed',
    });

    photoB = await Photo.create({
      event: eventB._id,
      originalPath: 'uploads/originals/orig_test_b.jpg',
      thumbnailPath: 'uploads/thumbnails/thumb_test_b.jpg',
      previewPath: 'uploads/previews/preview_test_b.jpg',
      status: 'completed',
    });

    // Index face vectors for User A on Photo A
    const embA = generateTestEmbedding(101);
    await PhotoFace.create({
      photo: photoA._id,
      event: eventA._id,
      embedding: embA,
      boundingBox: { x: 0, y: 0, width: 50, height: 50 },
      detectionConfidence: 0.98,
    });

    // Enroll User A with embA
    const expiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await User.findByIdAndUpdate(userA._id, {
      faceEmbedding: embA,
      faceEmbeddingExpiry: expiry,
    });
    await GuestMatchSession.create({
      user: userA._id,
      event: eventA._id,
      selfieEmbedding: embA,
      status: 'active',
      expiresAt: expiry,
    });

    // Generate Session Tokens
    csrfTokenA = crypto.randomBytes(32).toString('hex');
    const tokenA = jwt.sign(
      { id: userA._id, role: 'user', eventId: eventA._id },
      process.env.JWT_SECRET
    );
    cookieUserA = `sidana_session=${tokenA}; sidana_csrf=${csrfTokenA}`;

    csrfTokenB = crypto.randomBytes(32).toString('hex');
    const tokenB = jwt.sign(
      { id: userB._id, role: 'user', eventId: eventB._id },
      process.env.JWT_SECRET
    );
    cookieUserB = `sidana_session=${tokenB}; sidana_csrf=${csrfTokenB}`;
  });

  after(async () => {
    if (server) {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    try {
      if (fs.existsSync('uploads/thumbnails/thumb_test_a.jpg')) fs.unlinkSync('uploads/thumbnails/thumb_test_a.jpg');
      if (fs.existsSync('uploads/previews/preview_test_a.jpg')) fs.unlinkSync('uploads/previews/preview_test_a.jpg');
      if (fs.existsSync('uploads/originals/orig_test_a.jpg')) fs.unlinkSync('uploads/originals/orig_test_a.jpg');
      if (fs.existsSync('uploads/thumbnails/thumb_test_b.jpg')) fs.unlinkSync('uploads/thumbnails/thumb_test_b.jpg');
      if (fs.existsSync('uploads/previews/preview_test_b.jpg')) fs.unlinkSync('uploads/previews/preview_test_b.jpg');
      if (fs.existsSync('uploads/originals/orig_test_b.jpg')) fs.unlinkSync('uploads/originals/orig_test_b.jpg');
    } catch {}

    if (eventA) await Event.findByIdAndDelete(eventA._id);
    if (eventB) await Event.findByIdAndDelete(eventB._id);
    await Photo.deleteMany({ event: { $in: [eventA?._id, eventB?._id] } });
    await PhotoFace.deleteMany({ event: { $in: [eventA?._id, eventB?._id] } });
    await EventMembership.deleteMany({ event: { $in: [eventA?._id, eventB?._id] } });
    await User.deleteMany({ _id: { $in: [userA?._id, userB?._id] } });
    await mongoose.disconnect();
  });

  await t.test('1. CORS: Whitelisted Origin is approved with Allow-Credentials', async () => {
    const res = await fetch(`${baseUrl}/api/health/live`, {
      headers: {
        Origin: 'http://localhost:3000',
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
  });

  await t.test('2. CORS: Unapproved Origin is strictly rejected with 403', async () => {
    const res = await fetch(`${baseUrl}/api/health/live`, {
      headers: {
        Origin: 'https://evil-hacker-site.com',
      },
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.ok(data.message.includes('security policy'));
  });

  await t.test('3. CORS: Missing Origin header (Server-to-Server / Same-Origin) is allowed', async () => {
    const res = await fetch(`${baseUrl}/api/health/live`);
    assert.equal(res.status, 200);
  });

  await t.test('4. Cross-Event IDOR: Member of Event A cannot access Event B thumbnail', async () => {
    // User A attempts to request Event B's photo thumbnail by querying under Event A's route
    const res = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${photoB._id}/thumbnail`, {
      headers: { Cookie: cookieUserA },
    });

    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.message, 'Photo does not belong to the requested event.');
  });

  await t.test('5. Cross-Event IDOR: Member of Event A querying Event B preview is blocked', async () => {
    const res = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${photoB._id}/preview`, {
      headers: { Cookie: cookieUserA },
    });

    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.message, 'Photo does not belong to the requested event.');
  });

  await t.test('6. Cross-Event IDOR: Member of Event A requesting download grant for Event B photo is blocked', async () => {
    const res = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${photoB._id}/grant`, {
      method: 'POST',
      headers: { Cookie: cookieUserA, 'x-csrf-token': csrfTokenA },
    });

    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.message, 'Photo does not belong to the requested event.');
  });

  await t.test('7. Authorized Access: Member of Event A accessing Event A matched photo succeeds', async () => {
    const thumbRes = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${photoA._id}/thumbnail`, {
      headers: { Cookie: cookieUserA },
    });
    assert.equal(thumbRes.status, 200);

    const previewRes = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${photoA._id}/preview`, {
      headers: { Cookie: cookieUserA },
    });
    assert.equal(previewRes.status, 200);
  });

  await t.test('8. Biometric Consent Bypass Defense: Selfie rejected without affirmative consent', async () => {
    // Upload selfie with consentGiven absent / false
    const formData = new FormData();
    const fakeBlob = new Blob(['fake_non_face'], { type: 'image/jpeg' });
    formData.append('selfie', fakeBlob, 'selfie.jpg');
    formData.append('eventId', eventA._id.toString());
    formData.append('consentGiven', 'false');

    const res = await fetch(`${baseUrl}/api/user/upload-selfie`, {
      method: 'POST',
      headers: {
        Cookie: cookieUserA,
        'x-csrf-token': csrfTokenA,
      },
      body: formData,
    });

    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.message.includes('Explicit affirmative biometric consent is required'));
  });

  await t.test('9. Storage Traversal Defense: storageService.getFilePath rejects directory traversal and absolute paths', async () => {
    assert.throws(
      () => storageService.getFilePath('../../../etc/passwd'),
      /Path traversal escape detected|control characters/
    );

    assert.throws(
      () => storageService.getFilePath('/etc/shadow'),
      /absolute path|Path traversal/
    );

    assert.throws(
      () => storageService.getFilePath('photos/\0malicious.jpg'),
      /control characters/
    );

    // Symlink / Junction Traversal Defense
    const linkPath = path.resolve('uploads/symlink_escape_test');
    try {
      if (fs.existsSync(linkPath)) fs.unlinkSync(linkPath);
      fs.symlinkSync(path.resolve('.'), linkPath, 'junction');
      assert.throws(
        () => storageService.getFilePath('symlink_escape_test/package.json'),
        /Symlink traversal escape detected/
      );
    } finally {
      try { if (fs.existsSync(linkPath)) fs.unlinkSync(linkPath); } catch {}
    }
  });

  await t.test('10. Atomic Usage Limit: Concurrent redemptions on single-use invitation allow exactly 1 success', async () => {
    const rawToken = EventInvitation.generateToken();
    const rawPin = '123456';
    const invite = await EventInvitation.create({
      event: eventA._id,
      tokenHash: EventInvitation.hashToken(rawToken),
      code: 'RACE-TEST-01',
      pinHash: EventInvitation.hashPin(rawPin),
      maxUses: 1,
      usedCount: 0,
    });

    // Fire 5 simultaneous PIN verification requests
    const attempts = Array.from({ length: 5 }, (_, i) =>
      fetch(`${baseUrl}/api/auth/guest-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken, pin: rawPin, name: `Concurrent Guest ${i}` }),
      })
    );

    const responses = await Promise.all(attempts);
    const statuses = responses.map((r) => r.status);

    const successCount = statuses.filter((s) => s === 200).length;
    const rejectedCount = statuses.filter((s) => s === 409).length;

    assert.equal(successCount, 1, 'Exactly one concurrent request must succeed on a 1-use invite');
    assert.equal(rejectedCount, 4, 'Remaining concurrent requests must receive 409 Conflict');

    // Confirm database record has usedCount = 1
    const refreshed = await EventInvitation.findById(invite._id);
    assert.equal(refreshed.usedCount, 1);
  });

  await t.test('11. Health Probes: Liveness and Readiness probes operate accurately', async () => {
    const liveRes = await fetch(`${baseUrl}/api/health/live`);
    assert.equal(liveRes.status, 200);
    const liveData = await liveRes.json();
    assert.equal(liveData.status, 'live');

    const readyRes = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(readyRes.status, 200);
    const readyData = await readyRes.json();
    assert.equal(readyData.status, 'ready');
    assert.equal(readyData.database, 'connected');
  });
});
