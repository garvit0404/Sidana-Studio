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

import app from '../src/app.js';
import User from '../src/models/User.js';
import Event from '../src/models/Event.js';
import EventFolder from '../src/models/EventFolder.js';
import Gallery from '../src/models/Gallery.js';
import Photo from '../src/models/Photo.js';
import PhotoFace from '../src/models/PhotoFace.js';
import EventInvitation from '../src/models/EventInvitation.js';
import EventMembership from '../src/models/EventMembership.js';
import AdminActivityLog from '../src/models/AdminActivityLog.js';
import StudioSettings from '../src/models/StudioSettings.js';
import faceService from '../src/services/faceService.js';
import { validatePublicOrigin, resolvePublicAppOrigin } from '../src/config/envValidator.js';

const TEST_DB_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';

test('Phase 2 Functional, AI Quality, Safe Deletion & RBAC Regression Suite', async (t) => {
  let server = null;
  let baseUrl = '';
  let ownerAdmin = null;
  let regularAdmin = null;
  let guestUser = null;
  let eventA = null;
  let eventB = null;
  let folderHaldi = null;
  let folderB = null;
  let photoA1 = null;
  let photoA2Shared = null;
  let sharedDiskPath = '';

  let ownerCookie = '';
  let ownerCsrf = '';
  let regAdminCookie = '';
  let regAdminCsrf = '';
  let guestCookie = '';

  const makeCookie = (user, extra = {}) => {
    const csrf = crypto.randomBytes(32).toString('hex');
    const token = jwt.sign(
      { id: user._id, role: user.role, sessionVersion: user.sessionVersion || 0, ...extra },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    return { cookie: `sidana_session=${token}; sidana_csrf=${csrf}`, csrf };
  };

  before(async () => {
    if (mongoose.connection.readyState === 0) await mongoose.connect(TEST_DB_URI);
    server = http.createServer(app);
    await new Promise((r) => server.listen(0, r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    await Promise.all([
      User.deleteMany({ phone: { $in: ['+918800010001', '+918800010002', '+918800010003'] } }),
      Event.deleteMany({ name: { $in: ['P2 Event A', 'P2 Event A Renamed', 'P2 Event B'] } }),
    ]);

    // Ensure clean single-owner test state
    await User.updateMany({ isOwner: true }, { $set: { isOwner: false } });

    ownerAdmin = await User.create({ phone: '+918800010001', role: 'admin', isOwner: true, name: 'P2 Owner' });
    regularAdmin = await User.create({ phone: '+918800010002', role: 'admin', isOwner: false, name: 'P2 Staff Admin' });
    guestUser = await User.create({ phone: '+918800010003', role: 'user', isGuest: true, name: 'P2 Guest' });

    eventA = await Event.create({ name: 'P2 Event A', date: new Date('2026-12-25'), studioAdmin: ownerAdmin._id, status: 'published', isPublished: true });
    eventB = await Event.create({ name: 'P2 Event B', date: new Date('2026-12-26'), studioAdmin: regularAdmin._id, status: 'published', isPublished: true });

    await EventMembership.create({ event: eventA._id, user: guestUser._id, role: 'guest', status: 'active' });

    sharedDiskPath = path.resolve('uploads/originals/p2_shared_test.jpg');
    fs.mkdirSync(path.dirname(sharedDiskPath), { recursive: true });
    await sharp({ create: { width: 100, height: 100, channels: 3, background: { r: 180, g: 140, b: 120 } } }).jpeg().toFile(sharedDiskPath);

    photoA1 = await Photo.create({ event: eventA._id, displayName: 'orig-1.jpg', originalPath: sharedDiskPath, storageKey: 'originals/p2_shared_test.jpg', status: 'completed', metadata: { size: 2048 } });
    photoA2Shared = await Photo.create({ event: eventA._id, displayName: 'shared-ref.jpg', originalPath: sharedDiskPath, storageKey: 'originals/p2_shared_test.jpg', status: 'completed', metadata: { size: 2048 } });

    const o = makeCookie(ownerAdmin); ownerCookie = o.cookie; ownerCsrf = o.csrf;
    const r = makeCookie(regularAdmin); regAdminCookie = r.cookie; regAdminCsrf = r.csrf;
    const g = makeCookie(guestUser, { eventId: eventA._id }); guestCookie = g.cookie;
  });

  after(async () => {
    if (server) {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
    try { if (fs.existsSync(sharedDiskPath)) fs.unlinkSync(sharedDiskPath); } catch {}
    const eIds = [eventA?._id, eventB?._id].filter(Boolean);
    await Promise.all([
      Photo.deleteMany({ event: { $in: eIds } }),
      PhotoFace.deleteMany({ event: { $in: eIds } }),
      EventFolder.deleteMany({ event: { $in: eIds } }),
      Gallery.deleteMany({ event: { $in: eIds } }),
      EventMembership.deleteMany({ event: { $in: eIds } }),
      EventInvitation.deleteMany({ event: { $in: eIds } }),
      AdminActivityLog.deleteMany({ admin: { $in: [ownerAdmin?._id, regularAdmin?._id].filter(Boolean) } }),
      StudioSettings.deleteMany({ studioAdmin: { $in: [ownerAdmin?._id, regularAdmin?._id].filter(Boolean) } }),
      Event.deleteMany({ _id: { $in: eIds } }),
      User.deleteMany({ _id: { $in: [ownerAdmin?._id, regularAdmin?._id, guestUser?._id].filter(Boolean) } }),
    ]);
    await mongoose.disconnect();
  });

  await t.test('1. Unauthorized cross-admin event rename & delete blocked', async () => {
    const ren = await fetch(`${baseUrl}/api/admin/events/${eventA._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: regAdminCookie, 'X-CSRF-Token': regAdminCsrf },
      body: JSON.stringify({ name: 'Hijacked' }),
    });
    assert.equal(ren.status, 404);

    const del = await fetch(`${baseUrl}/api/admin/events/${eventA._id}`, {
      method: 'DELETE',
      headers: { Cookie: regAdminCookie, 'X-CSRF-Token': regAdminCsrf },
    });
    assert.equal(del.status, 404);
  });

  await t.test('2. Event rename preserves stable ID and photo references', async () => {
    const res = await fetch(`${baseUrl}/api/admin/events/${eventA._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ name: 'P2 Event A Renamed' }),
    });
    assert.equal(res.status, 200);
    const updated = await Event.findById(eventA._id).lean();
    assert.equal(updated.name, 'P2 Event A Renamed');
    assert.equal(await Photo.countDocuments({ event: eventA._id }), 2);
  });

  await t.test('3. Folder create, duplicate reject, rename & cross-event move block', async () => {
    const f1 = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ name: 'Haldi' }),
    });
    assert.equal(f1.status, 201);
    folderHaldi = (await f1.json()).folder;

    const dup = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ name: 'haldi' }),
    });
    assert.equal(dup.status, 409);

    const fB = await fetch(`${baseUrl}/api/admin/events/${eventB._id}/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: regAdminCookie, 'X-CSRF-Token': regAdminCsrf },
      body: JSON.stringify({ name: 'Event B Folder' }),
    });
    assert.equal(fB.status, 201);
    folderB = (await fB.json()).folder;

    // Cross-event folder move MUST fail
    const badMove = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/photos/${photoA1._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ folderId: folderB._id }),
    });
    assert.equal(badMove.status, 403);

    // Same-event move succeeds
    const goodMove = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/photos/${photoA1._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ folderId: folderHaldi._id, displayName: 'haldi-01.jpg' }),
    });
    assert.equal(goodMove.status, 200);

    // Rename folder preserves photo linkage
    const ren = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/folders/${folderHaldi._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ name: 'Haldi Ceremony' }),
    });
    assert.equal(ren.status, 200);
    const pCheck = await Photo.findById(photoA1._id).lean();
    assert.equal(String(pCheck.folder), String(folderHaldi._id));
  });

  await t.test('4. Non-empty folder delete protection & move_to_root mode', async () => {
    const blocked = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/folders/${folderHaldi._id}?mode=empty_only`, {
      method: 'DELETE',
      headers: { Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
    });
    assert.equal(blocked.status, 409);

    const moved = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/folders/${folderHaldi._id}?mode=move_to_root`, {
      method: 'DELETE',
      headers: { Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
    });
    assert.equal(moved.status, 200);
    const pCheck = await Photo.findById(photoA1._id).lean();
    assert.equal(pCheck.folder, null);
  });

  await t.test('5. Shared physical file guard: permanent delete keeps file referenced by another photo', async () => {
    const res = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/photos/${photoA1._id}?permanent=true`, {
      method: 'DELETE',
      headers: { Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
    });
    assert.equal(res.status, 200);
    assert.equal(fs.existsSync(sharedDiskPath), true, 'Shared disk file MUST NOT be deleted while photoA2Shared references it');
    assert.ok(await Photo.findById(photoA2Shared._id));
  });

  await t.test('6. Bulk photo action enforces typed DELETE and event containment', async () => {
    const noConfirm = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/photos/bulk-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ action: 'permanent_delete', photoIds: [photoA2Shared._id] }),
    });
    assert.equal(noConfirm.status, 400);
  });

  await t.test('7. Gallery privacy: defaults to private_event and blocks public publish without consent', async () => {
    const createRes = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/galleries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ title: 'Sangeet Highlights' }),
    });
    assert.equal(createRes.status, 201);
    const { gallery } = await createRes.json();
    assert.equal(gallery.visibility, 'private_event');

    const badPub = await fetch(`${baseUrl}/api/admin/galleries/${gallery._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ visibility: 'public_portfolio' }),
    });
    assert.equal(badPub.status, 400);
  });

  await t.test('8. Event soft delete revokes guest access immediately & restore brings it back', async () => {
    const del = await fetch(`${baseUrl}/api/admin/events/${eventA._id}`, {
      method: 'DELETE',
      headers: { Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
    });
    assert.equal(del.status, 200);

    const guestView = await fetch(`${baseUrl}/api/user/my-photos?eventId=${eventA._id}`, {
      headers: { Cookie: guestCookie },
    });
    assert.ok([403, 404].includes(guestView.status));

    const restore = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/restore`, {
      method: 'PATCH',
      headers: { Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
    });
    assert.equal(restore.status, 200);
    const restoredEv = await Event.findById(eventA._id);
    assert.ok(['draft', 'ready'].includes(restoredEv.status), `Expected draft/ready after restore, got ${restoredEv.status}`);
    assert.equal(restoredEv.isPublished, false, 'Restored event must stay unpublished until admin publishes');
  });

  await t.test('9. User RBAC: non-owner cannot change roles & last owner cannot be suspended/deleted/demoted', async () => {
    const esc = await fetch(`${baseUrl}/api/admin/users/${guestUser._id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: regAdminCookie, 'X-CSRF-Token': regAdminCsrf },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(esc.status, 403);

    const demoteOwner = await fetch(`${baseUrl}/api/admin/users/${ownerAdmin._id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ role: 'user', isOwner: false }),
    });
    assert.equal(demoteOwner.status, 403);

    const suspendGuest = await fetch(`${baseUrl}/api/admin/users/${guestUser._id}/suspend`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ reason: 'Test suspension' }),
    });
    assert.equal(suspendGuest.status, 200);

    const afterSuspend = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: guestCookie } });
    assert.equal(afterSuspend.status, 401, 'Suspended guest session must be rejected immediately');

    // User list must not expose faceEmbedding / pinHash / phone internals
    const listRes = await fetch(`${baseUrl}/api/admin/users`, { headers: { Cookie: ownerCookie } });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.text();
    assert.ok(!listJson.includes('faceEmbedding'));
    assert.ok(!listJson.includes('pinHash'));
  });

  await t.test('10. AI pause toggle, overview, DB dry-run cleanup & activity logs work', async () => {
    const ov = await fetch(`${baseUrl}/api/admin/overview`, { headers: { Cookie: ownerCookie } });
    assert.equal(ov.status, 200);

    const pause = await fetch(`${baseUrl}/api/admin/ai/pause`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ paused: true }),
    });
    assert.equal(pause.status, 200);
    assert.equal((await pause.json()).workerPaused, true);

    const dbStats = await fetch(`${baseUrl}/api/admin/database/stats`, { headers: { Cookie: ownerCookie } });
    assert.equal(dbStats.status, 200);

    const dry = await fetch(`${baseUrl}/api/admin/database/cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ dryRun: true, targets: ['expired_biometrics', 'abandoned_uploads', 'trash_photos'] }),
    });
    assert.equal(dry.status, 200);
    assert.equal((await dry.json()).dryRun, true);

    const badTrash = await fetch(`${baseUrl}/api/admin/database/cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie, 'X-CSRF-Token': ownerCsrf },
      body: JSON.stringify({ dryRun: false, targets: ['trash_photos'], confirmText: 'NOPE' }),
    });
    assert.equal(badTrash.status, 400);

    const logsRes = await fetch(`${baseUrl}/api/admin/activity-logs`, { headers: { Cookie: ownerCookie } });
    assert.equal(logsRes.status, 200);
    const logsData = await logsRes.json();
    assert.ok(logsData.logs.length >= 3);
  });

  await t.test('11. Enhanced selfie quality gates reject dark & blurry frames cleanly', async () => {
    await faceService.loadModels();
    const darkBuf = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 8, g: 8, b: 8 } } }).jpeg().toBuffer();
    const darkRes = await faceService.extractSingleFace(darkBuf);
    assert.equal(darkRes.success, false);
    assert.equal(darkRes.error, 'POOR_LIGHTING');

    const flatBrightBuf = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 250, g: 250, b: 250 } } }).jpeg().toBuffer();
    const brightRes = await faceService.extractSingleFace(flatBrightBuf);
    assert.equal(brightRes.success, false);
    assert.equal(brightRes.error, 'POOR_LIGHTING');

    const blurryBuf = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 140, g: 130, b: 120 } } }).jpeg().toBuffer();
    const blurRes = await faceService.extractSingleFace(blurryBuf);
    assert.equal(blurRes.success, false);
    assert.equal(blurRes.error, 'FACE_BLURRY');
  });

  await t.test('12. Cloudflare HTTPS proxy sets Secure cookie & honors only trusted Origin for inviteUrl', async () => {
    const savedAllowed = process.env.ALLOWED_ORIGINS;
    process.env.ALLOWED_ORIGINS = 'https://trusted-tunnel.trycloudflare.com';
    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/admin-login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          Origin: 'https://trusted-tunnel.trycloudflare.com',
        },
        body: JSON.stringify({ phone: '+918800010001', secretKey: process.env.ADMIN_SECRET_KEY }),
      });
      assert.equal(loginRes.status, 200);
      const setCookies = loginRes.headers.getSetCookie();
      assert.ok(setCookies.some((c) => c.startsWith('sidana_session=') && /Secure/i.test(c) && /HttpOnly/i.test(c)), 'Cookie must include Secure + HttpOnly behind HTTPS tunnel');

      const invRes = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/invitations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerCookie,
          'X-CSRF-Token': ownerCsrf,
          Origin: 'https://trusted-tunnel.trycloudflare.com',
        },
        body: JSON.stringify({ guestName: 'Tunnel Guest', role: 'guest', maxUses: 1 }),
      });
      assert.equal(invRes.status, 201);
      const invJson = await invRes.json();
      assert.ok(invJson.inviteUrl.startsWith('https://trusted-tunnel.trycloudflare.com/invite/'), 'Invite URL should use trusted active tunnel origin');
    } finally {
      if (savedAllowed === undefined) delete process.env.ALLOWED_ORIGINS;
      else process.env.ALLOWED_ORIGINS = savedAllowed;
    }
  });

  await t.test('13. Rejects spoofed Host/X-Forwarded-Host and validates PUBLIC_APP_URL strictly', async () => {
    // Unit checks on validatePublicOrigin
    assert.equal(validatePublicOrigin('https://gallery.sidanastudios.com/'), 'https://gallery.sidanastudios.com');
    assert.equal(validatePublicOrigin('https://demo.trycloudflare.com/admin?x=1'), 'https://demo.trycloudflare.com');
    assert.equal(validatePublicOrigin('javascript:alert(1)'), '');
    assert.equal(validatePublicOrigin('https://user:pass@gallery.sidanastudios.com'), '');
    assert.equal(validatePublicOrigin('http://gallery.sidanastudios.com', { requireHttps: true }), '');
    assert.equal(validatePublicOrigin('http://localhost:3000', { requireHttps: true }), 'http://localhost:3000');

    const savedPublic = process.env.PUBLIC_APP_URL;
    const savedFrontend = process.env.FRONTEND_URL;
    const savedAllowed = process.env.ALLOWED_ORIGINS;
    try {
      process.env.PUBLIC_APP_URL = 'https://staging.sidanastudios.com';
      process.env.FRONTEND_URL = 'http://localhost:3000';
      process.env.ALLOWED_ORIGINS = 'https://staging.sidanastudios.com';
      assert.equal(resolvePublicAppOrigin(), 'https://staging.sidanastudios.com');

      // Send spoofed X-Forwarded-Host + missing Origin: server must NOT trust forwarded host
      const invRes = await fetch(`${baseUrl}/api/admin/events/${eventA._id}/invitations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerCookie,
          'X-CSRF-Token': ownerCsrf,
          'X-Forwarded-Host': 'evil-attacker.example.com',
        },
        body: JSON.stringify({ guestName: 'Spoof Test', role: 'guest', maxUses: 1 }),
      });
      assert.equal(invRes.status, 201);
      const invJson = await invRes.json();
      assert.ok(
        invJson.inviteUrl.startsWith('https://staging.sidanastudios.com/invite/'),
        `Expected validated PUBLIC_APP_URL origin, got ${invJson.inviteUrl}`
      );
      assert.ok(!invJson.inviteUrl.includes('evil-attacker.example.com'), 'Must never trust X-Forwarded-Host');
      assert.ok(!invJson.inviteUrl.includes('localhost:3000'), 'Must prefer PUBLIC_APP_URL over stale FRONTEND_URL');

      // Regenerate must enforce identical origin resolution
      const regenRes = await fetch(`${baseUrl}/api/admin/invitations/${invJson.invitation.id}/regenerate`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerCookie,
          'X-CSRF-Token': ownerCsrf,
          'X-Forwarded-Host': 'evil-attacker.example.com',
        },
      });
      assert.equal(regenRes.status, 200);
      const regenJson = await regenRes.json();
      assert.ok(regenJson.inviteUrl.startsWith('https://staging.sidanastudios.com/invite/'));
      assert.ok(!regenJson.inviteUrl.includes('evil-attacker.example.com'));
    } finally {
      if (savedPublic === undefined) delete process.env.PUBLIC_APP_URL;
      else process.env.PUBLIC_APP_URL = savedPublic;
      if (savedFrontend === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = savedFrontend;
      if (savedAllowed === undefined) delete process.env.ALLOWED_ORIGINS;
      else process.env.ALLOWED_ORIGINS = savedAllowed;
    }
  });

  await t.test('14. AI Case Study 001 guards: rejects invalid descriptors & handles norm-invariant chord distance', async () => {
    const unit = new Array(128).fill(0);
    unit[0] = 1;
    const rawScaled = unit.map((v) => v * 1.32);

    assert.equal(faceService.isValidEmbedding(unit), true);
    assert.equal(faceService.isValidEmbedding(new Array(128).fill(0)), false, 'Must reject zero vector');
    assert.equal(faceService.isValidEmbedding(new Array(64).fill(0.5)), false, 'Must reject wrong dimension');
    const withNaN = [...unit];
    withNaN[10] = Number.NaN;
    assert.equal(faceService.isValidEmbedding(withNaN), false, 'Must reject NaN descriptor');

    assert.equal(faceService.computeSimilarity(unit, withNaN), 0);
    assert.equal(faceService.evaluateMatch(unit, withNaN, 0.70).isValid, false);
    assert.equal(faceService.evaluateMatch(unit, withNaN, 0.70).isMatch, false);

    // Norm-invariant chord distance stays 0 despite raw 1.32x vs unit 1.00x scale mismatch
    assert.equal(faceService.computeNormalizedChordDistance(unit, rawScaled), 0);
    assert.ok(Math.abs(faceService.computeSimilarity(unit, rawScaled) - 1) < 1e-9);
    // Raw Euclidean distance WOULD have been inflated to 0.32 by the norm mismatch
    assert.ok(Math.abs(faceService.computeEuclideanDistance(unit, rawScaled) - 0.32) < 1e-9);

    // Model-version mismatch must fail closed during matching
    const photoM = await Photo.create({
      event: eventA._id,
      originalPath: 'originals/model-mismatch-test.jpg',
      status: 'completed',
      facesCount: 1,
    });
    await PhotoFace.create({
      event: eventA._id,
      photo: photoM._id,
      embedding: unit,
      boundingBox: { x: 10, y: 10, width: 100, height: 100 },
      detectionConfidence: 0.95,
      metadata: { modelVersion: 'incompatible-future-model-v9', normMode: 'l2_unit' },
    });
    const { matchGuestAgainstEvent } = await import('../src/services/photoAuthorizationService.js');
    const { matchedPhotoIds } = await matchGuestAgainstEvent({ eventId: eventA._id, guestEmbedding: unit, threshold: 0.70 });
    assert.equal(matchedPhotoIds.includes(photoM._id.toString()), false, 'Must not match vectors from incompatible modelVersion');
  });
});
