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
import EventInvitation from '../src/models/EventInvitation.js';
import EventMembership from '../src/models/EventMembership.js';
import ConsentRecord from '../src/models/ConsentRecord.js';
import GuestMatchSession from '../src/models/GuestMatchSession.js';
import photoService from '../src/services/photoService.js';
import imageValidator from '../src/utils/imageValidator.js';

let server;
let baseUrl;

// Test fixtures
let adminUser;
let guestA;
let guestB;
let eventA;
let eventB;
let photoA1; // Contains Guest A's face
let photoA2; // Contains stranger's face (unmatched for Guest A)
let tokenAdmin;
let tokenGuestA;
let tokenGuestB;

// Sample 128-d face embeddings
const guestAEmbedding = Array.from({ length: 128 }, (_, i) => i % 2 === 0 ? 0.8 : 0.0);
const strangerEmbedding = Array.from({ length: 128 }, (_, i) => i % 2 === 1 ? 0.8 : 0.0);

before(async () => {
  // Connect to isolated test MongoDB (respects TEST_MONGO_URI in CI)
  await mongoose.connect(process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test');

  // Clear test database collections
  await Promise.all([
    User.deleteMany({}),
    Event.deleteMany({}),
    Photo.deleteMany({}),
    PhotoFace.deleteMany({}),
    EventInvitation.deleteMany({}),
    EventMembership.deleteMany({}),
    ConsentRecord.deleteMany({}),
    GuestMatchSession.deleteMany({}),
  ]);

  // Ensure test asset directories exist
  const dirs = ['uploads/originals', 'uploads/thumbnails', 'uploads/previews', 'uploads/faces'];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  // Create real test dummy image files
  const testImgPath = path.resolve('uploads/originals/test_photo_1.jpg');
  // 1x1 valid JPEG binary buffer
  const jpegBuffer = Buffer.from([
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
  fs.writeFileSync(testImgPath, jpegBuffer);
  fs.writeFileSync(path.resolve('uploads/thumbnails/test_photo_1.jpg'), jpegBuffer);
  fs.writeFileSync(path.resolve('uploads/previews/test_photo_1.jpg'), jpegBuffer);

  // Start Express on ephemeral port
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;

  // Seed Users
  adminUser = await User.create({ phone: '+919999999999', role: 'admin', name: 'Admin' });
  guestA = await User.create({
    phone: '+919876500001',
    role: 'user',
    name: 'Guest A',
    faceEmbedding: guestAEmbedding,
    faceEmbeddingConsentDate: new Date(),
    faceEmbeddingExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30-day retention
  });
  guestB = await User.create({
    phone: '+919876500002',
    role: 'user',
    name: 'Guest B',
    faceEmbedding: strangerEmbedding,
    faceEmbeddingConsentDate: new Date(),
    faceEmbeddingExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });

  // Seed Events
  eventA = await Event.create({
    name: 'Event Royal Jaipur',
    date: new Date(),
    studioAdmin: adminUser._id,
    status: 'ready',
    isPublished: true,
  });
  eventB = await Event.create({
    name: 'Event Udaipur Palace',
    date: new Date(),
    studioAdmin: adminUser._id,
    status: 'ready',
    isPublished: true,
  });

  // Seed Photos for Event A
  photoA1 = await Photo.create({
    event: eventA._id,
    originalPath: 'uploads/originals/test_photo_1.jpg',
    thumbnailPath: 'uploads/thumbnails/test_photo_1.jpg',
    previewPath: 'uploads/previews/test_photo_1.jpg',
  });
  photoA2 = await Photo.create({
    event: eventA._id,
    originalPath: 'uploads/originals/test_photo_1.jpg',
    thumbnailPath: 'uploads/thumbnails/test_photo_1.jpg',
    previewPath: 'uploads/previews/test_photo_1.jpg',
  });

  // Seed normalized PhotoFace records
  await PhotoFace.create({
    event: eventA._id,
    photo: photoA1._id,
    embedding: guestAEmbedding, // Matches Guest A
    boundingBox: { x: 10, y: 10, width: 50, height: 50 },
    detectionConfidence: 0.98,
  });

  await PhotoFace.create({
    event: eventA._id,
    photo: photoA2._id,
    embedding: strangerEmbedding, // Unmatched for Guest A
    boundingBox: { x: 10, y: 10, width: 50, height: 50 },
    detectionConfidence: 0.95,
  });

  // Assign Event A membership to Guest A
  await EventMembership.create({
    event: eventA._id,
    user: guestA._id,
    role: 'guest',
    status: 'active',
  });

  // Assign Event B membership to Guest B
  await EventMembership.create({
    event: eventB._id,
    user: guestB._id,
    role: 'guest',
    status: 'active',
  });

  // Generate JWTs
  tokenAdmin = jwt.sign({ id: adminUser._id, phone: adminUser.phone, role: 'admin' }, process.env.JWT_SECRET);
  tokenGuestA = jwt.sign({ id: guestA._id, phone: guestA.phone, role: 'user' }, process.env.JWT_SECRET);
  tokenGuestB = jwt.sign({ id: guestB._id, phone: guestB.phone, role: 'user' }, process.env.JWT_SECRET);
});

after(async () => {
  if (server) {
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    await new Promise(resolve => server.close(resolve));
  }
  await mongoose.disconnect();

  // Clean up ephemeral test fixtures
  const testFiles = [
    'uploads/originals/test_photo_1.jpg',
    'uploads/thumbnails/test_photo_1.jpg',
    'uploads/previews/test_photo_1.jpg',
  ];
  for (const f of testFiles) {
    if (fs.existsSync(f)) {
      try { fs.unlinkSync(f); } catch {}
    }
  }
});

// SCENARIO 1: Unauthenticated guest cannot view thumbnails
test('Scenario 1: Unauthenticated request cannot view thumbnails', async () => {
  // Attempting direct static fetch
  const resStatic = await fetch(`${baseUrl}/uploads/thumbnails/test_photo_1.jpg`);
  assert.strictEqual(resStatic.status, 403, 'Direct static access must be 403');

  // Attempting private media endpoint without auth
  const resMedia = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${photoA1._id}/thumbnail`);
  assert.strictEqual(resMedia.status, 401, 'Unauthenticated media endpoint access must be 401');
});

// SCENARIO 2: Unauthenticated guest cannot view previews
test('Scenario 2: Unauthenticated request cannot view previews', async () => {
  const resStatic = await fetch(`${baseUrl}/uploads/previews/test_photo_1.jpg`);
  assert.strictEqual(resStatic.status, 403, 'Direct static preview access must be 403');

  const resMedia = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${photoA1._id}/preview`);
  assert.strictEqual(resMedia.status, 401, 'Unauthenticated media preview access must be 401');
});

// SCENARIO 3: Unauthenticated guest cannot download originals
test('Scenario 3: Unauthenticated request cannot download originals', async () => {
  const resStatic = await fetch(`${baseUrl}/uploads/originals/test_photo_1.jpg`);
  assert.strictEqual(resStatic.status, 403, 'Direct static original access must be 403');

  const resDownload = await fetch(`${baseUrl}/api/user/download/${photoA1._id}`);
  assert.strictEqual(resDownload.status, 401, 'Unauthenticated download must be 401');
});

// SCENARIO 4: Guest A cannot access Guest B's event
test("Scenario 4: Guest A cannot access Guest B's event (Cross-Event Access Blocked)", async () => {
  const res = await fetch(`${baseUrl}/api/user/my-photos?eventId=${eventB._id}`, {
    headers: { Authorization: `Bearer ${tokenGuestA}` },
  });
  assert.strictEqual(res.status, 403, 'Guest A must be forbidden from accessing Event B');
  const data = await res.json();
  assert.match(data.message, /active invitation or membership/i);
});

// SCENARIO 5: Valid OTP without invitation cannot access event photos
test('Scenario 5: Valid OTP user without invitation cannot access event photos', async () => {
  const randomUser = await User.create({
    phone: '+919999912345',
    role: 'user',
    faceEmbedding: guestAEmbedding,
    faceEmbeddingExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
  const randomToken = jwt.sign({ id: randomUser._id, phone: randomUser.phone, role: 'user' }, process.env.JWT_SECRET);

  const res = await fetch(`${baseUrl}/api/user/my-photos?eventId=${eventA._id}`, {
    headers: { Authorization: `Bearer ${randomToken}` },
  });
  assert.strictEqual(res.status, 403, 'User without membership must be blocked from event photos');
});

// SCENARIO 6: Revoked invitation cannot be redeemed
test('Scenario 6: Revoked invitation cannot be redeemed', async () => {
  const rawToken = crypto.randomBytes(16).toString('hex');
  await EventInvitation.create({
    event: eventA._id,
    tokenHash: EventInvitation.hashToken(rawToken),
    code: 'REVOKED-01',
    pinHash: EventInvitation.hashPin('123456'),
    maxUses: 1,
    revoked: true,
    revokedAt: new Date(),
  });

  const res = await fetch(`${baseUrl}/api/user/invitations/redeem`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenGuestB}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ token: rawToken, pin: '123456' }),
  });
  assert.strictEqual(res.status, 403, 'Revoked invitation must return 403');
  const data = await res.json();
  assert.match(data.message, /revoked|invalid/i);
});

// SCENARIO 7: Expired invitation cannot be redeemed
test('Scenario 7: Expired invitation cannot be redeemed', async () => {
  const rawToken = crypto.randomBytes(16).toString('hex');
  await EventInvitation.create({
    event: eventA._id,
    tokenHash: EventInvitation.hashToken(rawToken),
    code: 'EXPIRED-01',
    pinHash: EventInvitation.hashPin('123456'),
    maxUses: 1,
    expiresAt: new Date(Date.now() - 3600000), // 1 hour ago
    revoked: false,
  });

  const res = await fetch(`${baseUrl}/api/user/invitations/redeem`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenGuestB}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ token: rawToken, pin: '123456' }),
  });
  assert.strictEqual(res.status, 403, 'Expired invitation must return 403');
  const data = await res.json();
  assert.match(data.message, /expired/i);
});

// SCENARIO 8: Concurrent invitation redemption respects usage limits
test('Scenario 8: Concurrent invitation redemption respects usage limits', async () => {
  const rawToken = crypto.randomBytes(16).toString('hex');
  await EventInvitation.create({
    event: eventA._id,
    tokenHash: EventInvitation.hashToken(rawToken),
    code: 'SINGLE-USE-01',
    pinHash: EventInvitation.hashPin('123456'),
    maxUses: 1,
    usedCount: 0,
    revoked: false,
  });

  // Create 3 users attempting simultaneous redemption
  const users = await Promise.all([
    User.create({ phone: '+919999900011', role: 'user' }),
    User.create({ phone: '+919999900012', role: 'user' }),
    User.create({ phone: '+919999900013', role: 'user' }),
  ]);
  const tokens = users.map(u => jwt.sign({ id: u._id, phone: u.phone, role: 'user' }, process.env.JWT_SECRET));

  const responses = await Promise.all(
    tokens.map(token =>
      fetch(`${baseUrl}/api/user/invitations/redeem`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token: rawToken, pin: '123456' }),
      })
    )
  );

  const statuses = responses.map(r => r.status);
  const successCount = statuses.filter(s => s === 200).length;
  const conflictCount = statuses.filter(s => s === 409).length;

  assert.strictEqual(successCount, 1, 'Exactly one concurrent redemption should succeed for maxUses=1');
  assert.strictEqual(conflictCount, 2, 'Remaining 2 concurrent requests must be rejected with 409 Conflict');
});

// SCENARIO 9: Guest cannot download an unmatched photo
test('Scenario 9: Guest cannot download an unmatched photo', async () => {
  // photoA2 has strangerEmbedding, does NOT match Guest A
  const res = await fetch(`${baseUrl}/api/user/download/${photoA2._id}`, {
    headers: { Authorization: `Bearer ${tokenGuestA}` },
  });
  assert.strictEqual(res.status, 403, 'Guest must be forbidden from downloading unmatched photo');
  const data = await res.json();
  assert.match(data.message, /not authorized/i);
});

// SCENARIO 10: Guest cannot bypass matching by changing threshold
test('Scenario 10: Guest cannot bypass matching by changing threshold', async () => {
  // Passing ?threshold=0.01 should NOT loosen server threshold
  const res = await fetch(`${baseUrl}/api/user/my-photos?eventId=${eventA._id}&threshold=0.01`, {
    headers: { Authorization: `Bearer ${tokenGuestA}` },
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  // Guest A should match ONLY photoA1, NEVER photoA2
  assert.strictEqual(data.count, 1, 'Should strictly match only photoA1');
  assert.strictEqual(data.photos[0].id, photoA1._id.toString());
});

// SCENARIO 11: Expired biometric data cannot authorize downloads
test('Scenario 11: Expired biometric data (>30 days) cannot authorize downloads', async () => {
  const expiredGuest = await User.create({
    phone: '+919999900021',
    role: 'user',
    faceEmbedding: guestAEmbedding,
    faceEmbeddingConsentDate: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
    faceEmbeddingExpiry: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000), // Expired 1 day ago
  });
  await EventMembership.create({
    event: eventA._id,
    user: expiredGuest._id,
    status: 'active',
  });
  const expiredToken = jwt.sign({ id: expiredGuest._id, phone: expiredGuest.phone, role: 'user' }, process.env.JWT_SECRET);

  const res = await fetch(`${baseUrl}/api/user/download/${photoA1._id}`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  assert.strictEqual(res.status, 403, 'Expired biometric data must block download');
  const data = await res.json();
  assert.match(data.message, /expired/i);
});

// SCENARIO 12: Consent withdrawal invalidates matching and download grants
test('Scenario 12: Consent withdrawal immediately invalidates matching and download grants', async () => {
  // 1. Guest A revokes biometric consent
  const revokeRes = await fetch(`${baseUrl}/api/user/biometrics`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenGuestA}` },
  });
  assert.strictEqual(revokeRes.status, 200);

  // 2. Immediate attempt to match photos should fail
  const matchRes = await fetch(`${baseUrl}/api/user/my-photos?eventId=${eventA._id}`, {
    headers: { Authorization: `Bearer ${tokenGuestA}` },
  });
  assert.strictEqual(matchRes.status, 400, 'Matching after consent withdrawal must require fresh selfie');

  // 3. Immediate attempt to download should fail
  const downloadRes = await fetch(`${baseUrl}/api/user/download/${photoA1._id}`, {
    headers: { Authorization: `Bearer ${tokenGuestA}` },
  });
  assert.strictEqual(downloadRes.status, 403, 'Download after consent withdrawal must be 403');
});

// SCENARIO 13: Admin privileges are correctly scoped
test('Scenario 13: Admin privileges permit global management and master downloads', async () => {
  // Admin can download photo without having a personal face match
  const res = await fetch(`${baseUrl}/api/user/download/${photoA1._id}`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  assert.strictEqual(res.status, 200, 'Admin must be authorized for master downloads');
});

// SCENARIO 14: Invalid image payloads are rejected
test('Scenario 14: Invalid image payloads (bad magic bytes / spoofed text file) are rejected', async () => {
  const fakeImagePath = path.resolve('uploads/originals/fake_exploit.jpg');
  fs.writeFileSync(fakeImagePath, 'MALICIOUS_SHELL_PAYLOAD_NOT_AN_IMAGE');

  const validation = await imageValidator.validateImagePayload(fakeImagePath);
  assert.strictEqual(validation.valid, false, 'Fake image payload must fail validation');
  assert.match(validation.error, /magic bytes|signature/i);

  if (fs.existsSync(fakeImagePath)) fs.unlinkSync(fakeImagePath);
});

// SCENARIO 15: Session logout invalidates access cookies
test('Scenario 15: Session logout clears cookies', async () => {
  const res = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenGuestB}` },
  });
  assert.strictEqual(res.status, 200);

  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, 'Must return Set-Cookie headers clearing session');
  assert.match(setCookie, /sidana_session=;/);
});

// SCENARIO 16: CSRF attacks against protected mutations are rejected
test('Scenario 16: CSRF attacks against protected mutations are rejected', async () => {
  // When sidana_session cookie is present without matching X-CSRF-Token header
  const res = await fetch(`${baseUrl}/api/admin/create-event`, {
    method: 'POST',
    headers: {
      Cookie: `sidana_session=${tokenAdmin}; sidana_csrf=valid_secret_csrf_token;`,
      'Content-Type': 'application/json',
      // Deliberately omit or mismatch X-CSRF-Token
      'X-CSRF-Token': 'attacker_forged_token',
    },
    body: JSON.stringify({ name: 'Forged Event', date: new Date() }),
  });
  assert.strictEqual(res.status, 403, 'Mismatched CSRF token must return 403 Forbidden');
});

// SCENARIO 17: Existing face embeddings remain associated with their original events after migration
test('Scenario 17: Face data migration correctly creates PhotoFace records preserving event associations', async () => {
  // Create an unmigrated photo with legacy embedded faces
  const legacyPhoto = await Photo.create({
    event: eventB._id,
    originalPath: 'uploads/originals/test_photo_1.jpg',
    faces: [
      {
        embedding: strangerEmbedding,
        box: { x: 5, y: 5, width: 40, height: 40 },
        confidence: 0.99,
      },
    ],
  });

  // Run the migration utility
  const result = await photoService.migrateLegacyFaces();
  assert.ok(result.migratedCount >= 1, 'Should migrate at least one face record');

  // Verify PhotoFace record was created and correctly event-scoped
  const migratedFace = await PhotoFace.findOne({ photo: legacyPhoto._id });
  assert.ok(migratedFace, 'PhotoFace record must exist after migration');
  assert.strictEqual(migratedFace.event.toString(), eventB._id.toString(), 'Event association must be preserved');
  assert.strictEqual(migratedFace.embedding.length, 128);
  assert.strictEqual(migratedFace.detectionConfidence, 0.99);
});

after(async () => {
  if (server) {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  await mongoose.disconnect();
});
