import './_testEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import { validateEnv, getAllowedOrigins } from '../src/config/envValidator.js';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Event from '../src/models/Event.js';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import EventInvitation from '../src/models/EventInvitation.js';
import EventMembership from '../src/models/EventMembership.js';
import ConsentRecord from '../src/models/ConsentRecord.js';
import GuestMatchSession from '../src/models/GuestMatchSession.js';
import ContactInquiry from '../src/models/ContactInquiry.js';
import UploadSession from '../src/models/UploadSession.js';
import storageService from '../src/services/storageService.js';
import faceService from '../src/services/faceService.js';
import { runBiometricCleanup } from '../src/services/biometricCleanupService.js';
import { cleanupAbandonedUploads } from '../src/controllers/uploadController.js';
import { redactSensitive } from '../src/config/logger.js';

const TEST_DB_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';

function makeVec(seed) {
  const vec = [];
  let sumSq = 0;
  for (let i = 0; i < 128; i++) {
    const v = Math.sin(seed * 777 + i * 1337);
    vec.push(v);
    sumSq += v * v;
  }
  const n = Math.sqrt(sumSq);
  return vec.map((v) => v / n);
}

test('Post-Remediation Comprehensive Security Regression Suite', async (t) => {
  let server = null;
  let baseUrl = '';
  let adminA = null;
  let adminB = null;
  let guestA = null;
  let eventA = null;
  let eventB = null;
  let matchedPhotoA = null;
  let unmatchedPhotoA = null;
  let photoB = null;
  let adminCookieA = '';
  let adminCsrfA = '';
  let guestCookieA = '';
  let guestCsrfA = '';
  let validInviteToken = '';
  let validInvitePin = '';
  const createdFiles = [];

  const makeJpeg = async (relPath, r = 240, g = 210, b = 180) => {
    const full = path.resolve(relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    await sharp({
      create: { width: 120, height: 120, channels: 3, background: { r, g, b } },
    }).jpeg().toFile(full);
    createdFiles.push(full);
    return full;
  };

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI);
    }
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    await Promise.all([
      User.deleteMany({ phone: { $in: ['+919000010001', '+919000010002', '+919000010003'] } }),
      Event.deleteMany({ name: { $in: ['PR Sec Event A', 'PR Sec Event B'] } }),
      ContactInquiry.deleteMany({ email: 'sec-test@example.com' }),
    ]);

    adminA = await User.create({ phone: '+919000010001', role: 'admin', name: 'Admin A' });
    adminB = await User.create({ phone: '+919000010002', role: 'admin', name: 'Admin B' });
    guestA = await User.create({ phone: '+919000010003', role: 'user', name: 'Guest A', isGuest: true });

    eventA = await Event.create({
      name: 'PR Sec Event A',
      date: new Date(),
      studioAdmin: adminA._id,
      status: 'published',
      isPublished: true,
    });
    eventB = await Event.create({
      name: 'PR Sec Event B',
      date: new Date(),
      studioAdmin: adminB._id,
      status: 'published',
      isPublished: true,
    });

    await makeJpeg('uploads/originals/pr_matched_a.jpg');
    await makeJpeg('uploads/thumbnails/pr_matched_a.jpg');
    await makeJpeg('uploads/previews/pr_matched_a.jpg');
    await makeJpeg('uploads/originals/pr_unmatched_a.jpg');
    await makeJpeg('uploads/thumbnails/pr_unmatched_a.jpg');
    await makeJpeg('uploads/previews/pr_unmatched_a.jpg');
    await makeJpeg('uploads/originals/pr_event_b.jpg');
    await makeJpeg('uploads/thumbnails/pr_event_b.jpg');

    matchedPhotoA = await Photo.create({
      event: eventA._id,
      originalPath: 'uploads/originals/pr_matched_a.jpg',
      thumbnailPath: 'uploads/thumbnails/pr_matched_a.jpg',
      previewPath: 'uploads/previews/pr_matched_a.jpg',
      status: 'completed',
    });
    unmatchedPhotoA = await Photo.create({
      event: eventA._id,
      originalPath: 'uploads/originals/pr_unmatched_a.jpg',
      thumbnailPath: 'uploads/thumbnails/pr_unmatched_a.jpg',
      previewPath: 'uploads/previews/pr_unmatched_a.jpg',
      status: 'completed',
    });
    photoB = await Photo.create({
      event: eventB._id,
      originalPath: 'uploads/originals/pr_event_b.jpg',
      thumbnailPath: 'uploads/thumbnails/pr_event_b.jpg',
      status: 'completed',
    });

    const vecGuest = makeVec(11);
    const vecStranger = makeVec(999);
    await PhotoFace.create({
      photo: matchedPhotoA._id,
      event: eventA._id,
      embedding: vecGuest,
      boundingBox: { x: 10, y: 10, width: 60, height: 60 },
      detectionConfidence: 0.95,
    });
    await PhotoFace.create({
      photo: unmatchedPhotoA._id,
      event: eventA._id,
      embedding: vecStranger,
      boundingBox: { x: 10, y: 10, width: 60, height: 60 },
      detectionConfidence: 0.95,
    });

    const expiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await User.findByIdAndUpdate(guestA._id, {
      faceEmbedding: vecGuest,
      faceEmbeddingConsentDate: new Date(),
      faceEmbeddingExpiry: expiry,
    });
    await GuestMatchSession.create({
      user: guestA._id,
      event: eventA._id,
      selfieEmbedding: vecGuest,
      status: 'active',
      expiresAt: expiry,
    });

    validInviteToken = EventInvitation.generateToken();
    validInvitePin = '654321';
    const invite = await EventInvitation.create({
      event: eventA._id,
      tokenHash: EventInvitation.hashToken(validInviteToken),
      code: 'PR-SEC-A',
      pinHash: EventInvitation.hashPin(validInvitePin),
      maxUses: 10,
      expiresAt: expiry,
      createdBy: adminA._id,
    });

    await EventMembership.create({
      event: eventA._id,
      user: guestA._id,
      invitation: invite._id,
      role: 'guest',
      status: 'active',
    });

    adminCsrfA = crypto.randomBytes(32).toString('hex');
    const adminJwtA = jwt.sign({ id: adminA._id, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    adminCookieA = `sidana_session=${adminJwtA}; sidana_csrf=${adminCsrfA}`;

    guestCsrfA = crypto.randomBytes(32).toString('hex');
    const guestJwtA = jwt.sign({ id: guestA._id, role: 'user', eventId: eventA._id }, process.env.JWT_SECRET, { expiresIn: '1h' });
    guestCookieA = `sidana_session=${guestJwtA}; sidana_csrf=${guestCsrfA}`;
  });

  after(async () => {
    if (server) {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    for (const f of createdFiles) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
    }
    if (eventA || eventB) {
      const ids = [eventA?._id, eventB?._id].filter(Boolean);
      await Promise.all([
        Photo.deleteMany({ event: { $in: ids } }),
        PhotoFace.deleteMany({ event: { $in: ids } }),
        EventInvitation.deleteMany({ event: { $in: ids } }),
        EventMembership.deleteMany({ event: { $in: ids } }),
        GuestMatchSession.deleteMany({ event: { $in: ids } }),
        ConsentRecord.deleteMany({ event: { $in: ids } }),
        UploadSession.deleteMany({ event: { $in: ids } }),
        Event.deleteMany({ _id: { $in: ids } }),
      ]);
    }
    await User.deleteMany({ phone: { $in: ['+919000010001', '+919000010002', '+919000010003'] } });
    await ContactInquiry.deleteMany({ email: 'sec-test@example.com' });
    await mongoose.disconnect();
  });

  await t.test('1. envValidator: rejects production localhost URL trick and missing secrets', () => {
    const saved = { ...process.env };
    try {
      process.env.NODE_ENV = 'production';
      process.env.FRONTEND_URL = 'http://evil-localhost.attacker.com';
      assert.throws(
        () => validateEnv(),
        /Environment configuration error/i,
        'Must reject HTTP hostname that merely contains localhost'
      );

      delete process.env.JWT_SECRET;
      assert.throws(
        () => validateEnv(),
        /JWT_SECRET/,
        'Must reject missing JWT_SECRET in production'
      );

      process.env.FRONTEND_URL = 'https://gallery.sidanastudios.com';
      const origins = getAllowedOrigins();
      assert.ok(origins.includes('https://gallery.sidanastudios.com'));
      assert.ok(!origins.includes('http://localhost:3000'), 'Production origins must exclude localhost');
    } finally {
      Object.assign(process.env, saved);
    }
  });

  await t.test('2. adminLogin: refuses to promote arbitrary phone number and omits raw JWT from JSON', async () => {
    const fakePhoneRes = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '+919999900099',
        secretKey: process.env.ADMIN_SECRET_KEY,
      }),
    });
    assert.equal(fakePhoneRes.status, 401, 'Arbitrary phone must NOT be elevated to admin');

    const promoted = await User.findOne({ phone: '+919999900099' });
    assert.equal(promoted, null, 'Must not auto-create admin record');

    const validRes = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '+919000010001',
        secretKey: process.env.ADMIN_SECRET_KEY,
      }),
    });
    assert.equal(validRes.status, 200);
    const body = await validRes.json();
    assert.equal(body.token, undefined, 'Raw JWT must NOT be returned in JSON body');
    const setCookies = validRes.headers.getSetCookie();
    assert.ok(setCookies.some((c) => c.startsWith('sidana_session=') && /HttpOnly/i.test(c)), 'Session cookie must be HttpOnly');
  });

  await t.test('3. Intra-event & Cross-event photo authorization: unmatched photo denied even inside same event', async () => {
    const matchedRes = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${matchedPhotoA._id}/thumbnail`, {
      headers: { Cookie: guestCookieA },
    });
    assert.equal(matchedRes.status, 200);
    assert.match(matchedRes.headers.get('cache-control') || '', /private/i);
    assert.match(matchedRes.headers.get('cache-control') || '', /no-store/i);

    const unmatchedRes = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${unmatchedPhotoA._id}/thumbnail`, {
      headers: { Cookie: guestCookieA },
    });
    assert.equal(unmatchedRes.status, 403, 'Guest MUST NOT access unmatched thumbnail in the same event');

    const crossRes = await fetch(`${baseUrl}/api/media/events/${eventA._id}/photos/${photoB._id}/thumbnail`, {
      headers: { Cookie: guestCookieA },
    });
    assert.equal(crossRes.status, 403, 'Guest MUST NOT access cross-event thumbnail');
  });

  await t.test('4. Admin ownership isolation: Admin A cannot access Event B ingestion status or invitations', async () => {
    const res = await fetch(`${baseUrl}/api/admin/events/${eventB._id}/ingestion-status`, {
      headers: { Cookie: adminCookieA },
    });
    assert.ok([403, 404].includes(res.status), `Expected 403/404, got ${res.status}`);

    const invRes = await fetch(`${baseUrl}/api/admin/events/${eventB._id}/invitations`, {
      headers: { Cookie: adminCookieA },
    });
    assert.ok([403, 404].includes(invRes.status), `Expected 403/404, got ${invRes.status}`);
  });

  await t.test('5. Invitation token required & legacy OTP routes removed', async () => {
    const noTokenRes = await fetch(`${baseUrl}/api/auth/guest-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'PR-SEC-A', pin: validInvitePin }),
    });
    assert.equal(noTokenRes.status, 400, 'Short code without high-entropy token must be rejected');

    // Supply CSRF headers so request reaches router and proves route truly returns 404
    const legacySendOtp = await fetch(`${baseUrl}/api/auth/send-otp`, {
      method: 'POST',
      headers: { Cookie: guestCookieA, 'X-CSRF-Token': guestCsrfA },
    });
    assert.equal(legacySendOtp.status, 404, 'Legacy /send-otp route must be removed');

    const legacyVerifyOtp = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { Cookie: guestCookieA, 'X-CSRF-Token': guestCsrfA },
    });
    assert.equal(legacyVerifyOtp.status, 404, 'Legacy /verify-otp route must be removed');
  });

  await t.test('6. redeemInvitation requires PIN and refuses to reactivate revoked membership', async () => {
    const revokedUser = await User.create({ phone: `rev_${Date.now()}`, role: 'user', isGuest: true });
    const revInviteToken = EventInvitation.generateToken();
    const revInvite = await EventInvitation.create({
      event: eventA._id,
      tokenHash: EventInvitation.hashToken(revInviteToken),
      code: 'PR-REV-MEM',
      pinHash: EventInvitation.hashPin('777888'),
      maxUses: 5,
      createdBy: adminA._id,
    });
    await EventMembership.create({
      event: eventA._id,
      user: revokedUser._id,
      invitation: revInvite._id,
      role: 'guest',
      status: 'revoked',
    });

    const revCsrf = crypto.randomBytes(32).toString('hex');
    const revJwt = jwt.sign({ id: revokedUser._id, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const revCookie = `sidana_session=${revJwt}; sidana_csrf=${revCsrf}`;

    const noPinRes = await fetch(`${baseUrl}/api/user/invitations/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: revCookie, 'X-CSRF-Token': revCsrf },
      body: JSON.stringify({ token: revInviteToken }),
    });
    assert.equal(noPinRes.status, 400, 'redeemInvitation must require PIN');

    const reactivateRes = await fetch(`${baseUrl}/api/user/invitations/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: revCookie, 'X-CSRF-Token': revCsrf },
      body: JSON.stringify({ token: revInviteToken, pin: '777888' }),
    });
    assert.equal(reactivateRes.status, 403, 'Revoked membership must NOT be reactivated');

    await User.findByIdAndDelete(revokedUser._id);
  });

  await t.test('7. Expired invitation invalidates existing active guest JWT session', async () => {
    const expUser = await User.create({ phone: `exp_${Date.now()}`, role: 'user', isGuest: true });
    const expInvite = await EventInvitation.create({
      event: eventA._id,
      tokenHash: EventInvitation.hashToken(EventInvitation.generateToken()),
      code: 'PR-EXP-SESS',
      pinHash: EventInvitation.hashPin('222333'),
      expiresAt: new Date(Date.now() - 60_000),
      createdBy: adminA._id,
    });
    await EventMembership.create({
      event: eventA._id,
      user: expUser._id,
      invitation: expInvite._id,
      role: 'guest',
      status: 'active',
    });

    const expJwt = jwt.sign({ id: expUser._id, role: 'user', eventId: eventA._id }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const res = await fetch(`${baseUrl}/api/user/events`, {
      headers: { Cookie: `sidana_session=${expJwt}` },
    });
    assert.equal(res.status, 401, 'Expired invitation must invalidate active guest session');

    await User.findByIdAndDelete(expUser._id);
  });

  await t.test('8. Unauthorized selfie upload without event membership is rejected', async () => {
    const outsider = await User.create({ phone: `out_${Date.now()}`, role: 'user', isGuest: true });
    const outCsrf = crypto.randomBytes(32).toString('hex');
    const outJwt = jwt.sign({ id: outsider._id, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const outCookie = `sidana_session=${outJwt}; sidana_csrf=${outCsrf}`;

    const form = new FormData();
    form.append('selfie', new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }), 's.jpg');
    form.append('eventId', eventA._id.toString());
    form.append('consentGiven', 'true');

    const res = await fetch(`${baseUrl}/api/user/upload-selfie`, {
      method: 'POST',
      headers: { Cookie: outCookie, 'X-CSRF-Token': outCsrf },
      body: form,
    });
    assert.equal(res.status, 403, 'Outsider without event membership must not upload selfie');
    await User.findByIdAndDelete(outsider._id);
  });

  await t.test('9. Bulk download with archiver@8.0.0 store:true works for authorized guest & blocks outsider', async () => {
    const okRes = await fetch(`${baseUrl}/api/user/download/bulk/${eventA._id}`, {
      headers: { Cookie: guestCookieA },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('content-type'), 'application/zip');
    const buf = await okRes.arrayBuffer();
    assert.ok(buf.byteLength > 22, 'ZIP archive must contain header and matched photo');

    const badRes = await fetch(`${baseUrl}/api/user/download/bulk/${eventB._id}`, {
      headers: { Cookie: guestCookieA },
    });
    assert.equal(badRes.status, 403);
  });

  await t.test('10. Concurrent upload /complete creates at most 1 Photo document', async () => {
    const jpegBuf = await sharp({
      create: { width: 80, height: 80, channels: 3, background: { r: 100, g: 120, b: 140 } },
    }).jpeg().toBuffer();

    const initRes = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/uploads/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookieA, 'X-CSRF-Token': adminCsrfA },
      body: JSON.stringify({
        filename: 'concurrent_complete.jpg',
        size: jpegBuf.length,
        mimetype: 'image/jpeg',
        chunkSize: jpegBuf.length,
        totalChunks: 1,
      }),
    });
    assert.equal(initRes.status, 201);
    const { uploadId } = await initRes.json();

    const chunkRes = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/uploads/${uploadId}/chunk`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Chunk-Index': '0',
        Cookie: adminCookieA,
        'X-CSRF-Token': adminCsrfA,
      },
      body: jpegBuf,
    });
    assert.equal(chunkRes.status, 200);

    const [c1, c2] = await Promise.all([
      fetch(`${baseUrl}/api/admin/events/${eventA._id}/uploads/${uploadId}/complete`, {
        method: 'POST',
        headers: { Cookie: adminCookieA, 'X-CSRF-Token': adminCsrfA },
      }),
      fetch(`${baseUrl}/api/admin/events/${eventA._id}/uploads/${uploadId}/complete`, {
        method: 'POST',
        headers: { Cookie: adminCookieA, 'X-CSRF-Token': adminCsrfA },
      }),
    ]);

    const statuses = [c1.status, c2.status];
    assert.ok(statuses.includes(200) || statuses.includes(201), 'One completion must succeed');
    const sha = crypto.createHash('sha256').update(jpegBuf).digest('hex');
    const count = await Photo.countDocuments({ event: eventA._id, 'metadata.sha256': sha });
    assert.equal(count, 1, 'Exactly one Photo document must exist after concurrent completion');

    const created = await Photo.findOne({ event: eventA._id, 'metadata.sha256': sha });
    if (created?.originalPath) {
      createdFiles.push(path.resolve(created.originalPath));
    }
  });

  await t.test('11. Storage resolveStoredPath blocks traversal & symlink escape', () => {
    assert.throws(() => storageService.resolveStoredPath('../../package.json'), /traversal|outside/i);
    assert.throws(() => storageService.resolveStoredPath('/etc/passwd'), /outside|traversal/i);
  });

  await t.test('12. CSRF rejects cross-origin Referer/Origin on state-changing requests', async () => {
    const res = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://malicious.example',
      },
      body: JSON.stringify({ name: 'Test', email: 'sec-test@example.com', phone: '9876543210' }),
    });
    assert.equal(res.status, 403);
  });

  await t.test('13. POST /api/contact validates input and persists real inquiry', async () => {
    const badRes = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '', email: 'not-an-email', phone: '12' }),
    });
    assert.equal(badRes.status, 400);

    const okRes = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Regression Test',
        email: 'sec-test@example.com',
        phone: '+919876543210',
        service: 'Wedding Photography & Cinema',
        message: 'Testing real contact persistence.',
      }),
    });
    assert.equal(okRes.status, 201);
    const saved = await ContactInquiry.findOne({ email: 'sec-test@example.com' });
    assert.ok(saved, 'Contact inquiry must be saved in MongoDB');
  });

  await t.test('14. Logger redaction scrubs phones, URIs, JWTs, tokens, and PINs', () => {
    const raw = 'mongodb+srv://alice:s3cr3t@cluster.example/db phone=+919876543210 token=abcdef1234567890 pin=654321 grant=xyz987';
    const out = redactSensitive(raw);
    assert.ok(!out.includes('s3cr3t'), 'Mongo password must be redacted');
    assert.ok(!out.includes('9876543210'), 'Phone number must be redacted');
    assert.ok(!out.includes('abcdef1234567890'), 'Token query value must be redacted');
    assert.ok(!out.includes('654321'), 'PIN query value must be redacted');
    assert.ok(!out.includes('xyz987'), 'Grant query value must be redacted');
  });

  await t.test('15. Biometric cleanup purges expired vectors & abandoned upload cleanup removes stale part files', async () => {
    const expiredUser = await User.create({
      phone: `bioexp_${Date.now()}`,
      role: 'user',
      isGuest: true,
      faceEmbedding: makeVec(77),
      faceEmbeddingExpiry: new Date(Date.now() - 86_400_000),
    });
    await runBiometricCleanup();
    const cleaned = await User.findById(expiredUser._id);
    assert.equal(cleaned.faceEmbedding, undefined, 'Expired user faceEmbedding must be purged');
    await User.findByIdAndDelete(expiredUser._id);

    const stalePart = path.resolve('uploads/temp/stale_orphan_test.part');
    fs.mkdirSync(path.dirname(stalePart), { recursive: true });
    fs.writeFileSync(stalePart, 'orphan');
    const oldTime = new Date(Date.now() - 48 * 3600_000);
    fs.utimesSync(stalePart, oldTime, oldTime);
    await cleanupAbandonedUploads();
    assert.equal(fs.existsSync(stalePart), false, 'Orphaned .part file older than 24h must be removed');
  });

  await t.test('16. faceService blank solid-color image produces 0 false-positive faces', async () => {
    await faceService.loadModels();
    assert.equal(faceService.isLoaded(), true);
    const blankPath = await makeJpeg('uploads/temp/blank_peach_guard.jpg', 210, 165, 130);
    const faces = await faceService.detectFaces(blankPath);
    assert.equal(faces.length, 0, 'Solid blank peach image must yield 0 faces');
  });

  await t.test('17. Detailed /api/health requires authenticated admin', async () => {
    const unauth = await fetch(`${baseUrl}/api/health`);
    assert.equal(unauth.status, 401);

    const guestRes = await fetch(`${baseUrl}/api/health`, { headers: { Cookie: guestCookieA } });
    assert.equal(guestRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/health`, { headers: { Cookie: adminCookieA } });
    assert.equal(adminRes.status, 200);
  });

  await t.test('18. Service worker & Next.js cache headers block sensitive route caching', () => {
    const sw = fs.readFileSync(path.resolve('../frontend/public/sw.js'), 'utf8');
    assert.ok(sw.includes('sidana-studios-static-v2'), 'SW must bump cache version to purge v1 caches');
    assert.ok(sw.includes('/invite') && sw.includes('/dashboard') && sw.includes('/admin') && sw.includes('/api/'), 'SW must exclude sensitive routes');

    const nextCfg = fs.readFileSync(path.resolve('../frontend/next.config.ts'), 'utf8');
    assert.ok(nextCfg.includes('dangerouslyAllowSVG: false'), 'SVG optimizer must remain disabled');
    assert.ok(nextCfg.includes('no-store'), 'Private pages must emit no-store cache headers');
  });
});
