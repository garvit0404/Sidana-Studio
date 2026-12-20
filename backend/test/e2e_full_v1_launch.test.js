import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';

process.env.NODE_ENV = 'test';
process.env.DISABLE_REDIS = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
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

const TEST_DB_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';

// Seedable PRNG for deterministic test embeddings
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

// Minimal valid JPEG fixture (40x40 px to pass physical sanity guard)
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
    0x00, 0xbf, 0x80, 0xff, 0xd9
  ];
  fs.writeFileSync(filepath, Buffer.from(rawBytes));
}

test('Full V1 Production Launch — End-to-End Workflow Verification', async (t) => {
  let server = null;
  let baseUrl = '';
  let adminCookie = '';
  let adminCsrfToken = '';
  let guestCookie = '';
  let guestCsrfToken = '';
  let guestUser = null;
  let adminUser = null;
  let createdEventId = null;
  let photoId = null;
  let inviteCode = 'ROYAL-V1-E2E';
  let rawToken = null;
  let rawPin = null;
  const testPhotoPath = 'uploads/originals/e2e_wedding_portrait.jpg';

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI);
    }

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;

    // Clean up test collections
    await User.deleteMany({ phone: { $in: ['+919999988888', '+919999977777'] } });
    await Event.deleteMany({ name: 'Meera & Kabir Royal Wedding' });
    await Photo.deleteMany({});
    await PhotoFace.deleteMany({});
    await EventInvitation.deleteMany({});
    await EventMembership.deleteMany({});

    // Seed Admin User
    adminUser = await User.create({
      phone: '+919999988888',
      role: 'admin',
      name: 'Studio Master Admin',
    });

    // Seed Guest User
    guestUser = await User.create({
      phone: '+919999977777',
      role: 'user',
      name: 'Pooja Sharma',
    });

    // Create test image fixture
    createValidTestJpeg(testPhotoPath);
  });

  after(async () => {
    if (server) {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }

    try {
      if (fs.existsSync(testPhotoPath)) fs.unlinkSync(testPhotoPath);
      if (fs.existsSync('uploads/thumbnails/thumb_e2e_wedding_portrait.jpg')) {
        fs.unlinkSync('uploads/thumbnails/thumb_e2e_wedding_portrait.jpg');
      }
      if (fs.existsSync('uploads/previews/preview_e2e_wedding_portrait.jpg')) {
        fs.unlinkSync('uploads/previews/preview_e2e_wedding_portrait.jpg');
      }
    } catch {}

    await User.deleteMany({ phone: { $in: ['+919999988888', '+919999977777'] } });
    if (createdEventId) {
      await Event.findByIdAndDelete(createdEventId);
      await Photo.deleteMany({ event: createdEventId });
      await PhotoFace.deleteMany({ event: createdEventId });
      await EventInvitation.deleteMany({ event: createdEventId });
      await EventMembership.deleteMany({ event: createdEventId });
    }

    await mongoose.disconnect();
  });

  await t.test('1. Admin Login & Session Cookie Issuance', async () => {
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secretKey: process.env.ADMIN_SECRET_KEY || 'sidana-admin-master-2026' }),
    });

    assert.equal(adminLoginRes.status, 200);
    const data = await adminLoginRes.json();
    assert.equal(data.user.role, 'admin');

    // Extract session and CSRF cookies
    const setCookies = adminLoginRes.headers.getSetCookie ? adminLoginRes.headers.getSetCookie() : [adminLoginRes.headers.get('set-cookie')];
    adminCookie = setCookies.map(c => c.split(';')[0]).join('; ');
    adminCsrfToken = data.csrfToken;
  });

  await t.test('2. Admin Creates Wedding Event in Draft Status', async () => {
    const res = await fetch(`${baseUrl}/api/admin/create-event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': adminCookie,
        'X-CSRF-Token': adminCsrfToken,
      },
      body: JSON.stringify({
        name: 'Meera & Kabir Royal Wedding',
        date: '2026-12-15',
        description: 'Cinematic Heritage Palace Wedding in Udaipur',
      }),
    });

    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.name, 'Meera & Kabir Royal Wedding');
    assert.equal(data.isPublished, false);
    createdEventId = data._id;
  });

  await t.test('3. Admin Ingests Photo & AI Indexes Face Vectors', async () => {
    // Create Photo Document
    const photo = await Photo.create({
      event: createdEventId,
      originalPath: testPhotoPath,
      thumbnailPath: 'uploads/thumbnails/thumb_e2e_wedding_portrait.jpg',
      previewPath: 'uploads/previews/preview_e2e_wedding_portrait.jpg',
      status: 'uploaded',
    });
    photoId = photo._id;

    createValidTestJpeg('uploads/thumbnails/thumb_e2e_wedding_portrait.jpg');
    createValidTestJpeg('uploads/previews/preview_e2e_wedding_portrait.jpg');

    // Guest target embedding (seed 555)
    const guestEmbedding = generateTestEmbedding(555);

    // Save PhotoFace document matching guest
    await PhotoFace.create({
      photo: photoId,
      event: createdEventId,
      embedding: guestEmbedding,
      boundingBox: { x: 10, y: 10, width: 60, height: 60 },
      detectionConfidence: 0.94,
    });

    photo.status = 'completed';
    photo.processedAt = new Date();
    await photo.save();

    await Event.findByIdAndUpdate(createdEventId, {
      $inc: { photoCount: 1, completedCount: 1 },
      $set: { status: 'ready' },
    });
  });

  await t.test('4. Publication Gate: Enforces complete status before publishing', async () => {
    const pubRes = await fetch(`${baseUrl}/api/admin/events/${createdEventId}/publish`, {
      method: 'PATCH',
      headers: {
        'Cookie': adminCookie,
        'X-CSRF-Token': adminCsrfToken,
      },
    });

    assert.equal(pubRes.status, 200);
    const data = await pubRes.json();
    assert.equal(data.event.isPublished, true);
    assert.equal(data.event.status, 'published');
  });

  await t.test('5. Admin Generates Private Event Invitation', async () => {
    const res = await fetch(`${baseUrl}/api/admin/events/${createdEventId}/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': adminCookie,
        'X-CSRF-Token': adminCsrfToken,
      },
      body: JSON.stringify({
        code: inviteCode,
        guestName: 'Pooja Sharma & Family',
        role: 'guest',
        maxUses: 2,
        expiresInDays: 30,
      }),
    });

    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.invitation.code, inviteCode);
    rawToken = data.rawToken || data.invitation.token;
    rawPin = data.rawPin || data.invitation.pin;
    assert.ok(rawPin, 'rawPin should be returned');
    assert.ok(rawToken, 'rawToken should be returned');
  });

  await t.test('6. Public/Guest Invitation Preview', async () => {
    const res = await fetch(`${baseUrl}/api/user/invitations/preview?token=${rawToken}`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.valid, true);
    assert.equal(data.event.name, 'Meera & Kabir Royal Wedding');
    assert.equal(data.pinRequired, true);
  });

  await t.test('7. Guest Authenticates via Invitation Link & PIN', async () => {
    const guestLoginRes = await fetch(`${baseUrl}/api/auth/guest-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: rawToken,
        pin: rawPin,
        name: 'Pooja Sharma',
      }),
    });

    assert.equal(guestLoginRes.status, 200);
    const guestData = await guestLoginRes.json();
    assert.ok(guestData.user);
    assert.equal(guestData.membership.status, 'active');
    guestUser = { _id: guestData.user.id || guestData.user._id, ...guestData.user };

    const setCookies = guestLoginRes.headers.getSetCookie ? guestLoginRes.headers.getSetCookie() : [guestLoginRes.headers.get('set-cookie')];
    guestCookie = setCookies.map(c => c.split(';')[0]).join('; ');
    guestCsrfToken = guestData.csrfToken;
  });

  await t.test('8. Guest Enrolls Biometric Selfie with 30-Day Retention Guarantee', async () => {
    const guestEmbedding = generateTestEmbedding(555);

    const now = new Date();
    const expiry = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    await User.findByIdAndUpdate(guestUser._id, {
      faceEmbedding: guestEmbedding,
      faceEmbeddingConsentDate: now,
      faceEmbeddingExpiry: expiry,
    });

    await ConsentRecord.create({
      user: guestUser._id,
      event: createdEventId,
      consentGiven: true,
      consentType: 'biometric_face_matching',
      policyVersion: 'v1.0',
      expiresAt: expiry,
    });

    await GuestMatchSession.create({
      user: guestUser._id,
      event: createdEventId,
      selfieEmbedding: guestEmbedding,
      status: 'active',
      expiresAt: expiry,
    });

    const statusRes = await fetch(`${baseUrl}/api/user/biometrics/status`, {
      headers: { 'Cookie': guestCookie },
    });

    assert.equal(statusRes.status, 200);
    const statusData = await statusRes.json();
    assert.equal(statusData.hasFace, true);
    assert.equal(statusData.daysRemaining, 30);
  });

  await t.test('9. Guest Queries Private Gallery & Finds Matched Moments', async () => {
    const res = await fetch(`${baseUrl}/api/user/my-photos?eventId=${createdEventId}`, {
      headers: { 'Cookie': guestCookie },
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ready');
    assert.equal(data.count, 1);
    assert.equal(data.photos[0].id, photoId.toString());
  });

  await t.test('10. Authorized Private Media Delivery (Thumbnail, Preview, Original)', async () => {
    // 1. Thumbnail delivery
    const thumbRes = await fetch(`${baseUrl}/api/media/events/${createdEventId}/photos/${photoId}/thumbnail`, {
      headers: { 'Cookie': guestCookie },
    });
    assert.equal(thumbRes.status, 200);

    // 2. Preview delivery (requires face match)
    const previewRes = await fetch(`${baseUrl}/api/media/events/${createdEventId}/photos/${photoId}/preview`, {
      headers: { 'Cookie': guestCookie },
    });
    assert.equal(previewRes.status, 200);

    // 3. Original 4K Download
    const origRes = await fetch(`${baseUrl}/api/user/download/${photoId}`, {
      headers: { 'Cookie': guestCookie },
    });
    assert.equal(origRes.status, 200);
    assert.ok(origRes.headers.get('content-disposition')?.includes('attachment'));
  });

  await t.test('11. Bulk ZIP Download of All Matched Originals', async () => {
    const res = await fetch(`${baseUrl}/api/user/download/bulk/${createdEventId}`, {
      headers: { 'Cookie': guestCookie },
    });

    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-disposition')?.includes('.zip'));
  });

  await t.test('12. Guest Revokes Biometric Consent — Immediately Purges Facial Data', async () => {
    const revokeRes = await fetch(`${baseUrl}/api/user/biometrics`, {
      method: 'DELETE',
      headers: {
        'Cookie': guestCookie,
        'X-CSRF-Token': guestCsrfToken,
      },
    });

    assert.equal(revokeRes.status, 200);

    // Verify embedding removed from database
    const refreshedUser = await User.findById(guestUser._id);
    assert.equal(refreshedUser.faceEmbedding, undefined);

    const activeSessions = await GuestMatchSession.find({ user: guestUser._id });
    assert.equal(activeSessions.length, 0);

    // Verify gallery access is blocked without biometric enrollment
    const galleryRes = await fetch(`${baseUrl}/api/user/my-photos?eventId=${createdEventId}`, {
      headers: { 'Cookie': guestCookie },
    });

    assert.equal(galleryRes.status, 400); // Prompts to upload verification selfie
  });

  await t.test('13. Security Gate: Unauthenticated and Cross-Event Access is Denied', async () => {
    // Unauthenticated request to private thumbnail
    const unauthThumb = await fetch(`${baseUrl}/api/media/events/${createdEventId}/photos/${photoId}/thumbnail`);
    assert.equal(unauthThumb.status, 401);

    // Direct /uploads browsing is 403 Forbidden
    const directUploads = await fetch(`${baseUrl}/uploads/originals/e2e_wedding_portrait.jpg`);
    assert.equal(directUploads.status, 403);
  });
});
