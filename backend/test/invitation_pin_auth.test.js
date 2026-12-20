import './_testEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Event from '../src/models/Event.js';
import EventInvitation from '../src/models/EventInvitation.js';
import EventMembership from '../src/models/EventMembership.js';

const TEST_DB_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';

test('Invitation Link + Keyed PIN Authentication System', async (t) => {
  let server = null;
  let baseUrl = '';
  let adminUser = null;
  let adminCookie = '';
  let adminCsrfToken = '';
  let createdEventId = null;
  let invitationId = null;
  let rawToken = '';
  let rawPin = '';
  let inviteCode = 'JAIPUR-ROYAL-PIN';

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI);
    }

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;

    // Clean up and seed pre-provisioned admin account
    await User.deleteMany({ phone: '+919999988888' });
    await Event.deleteMany({ name: 'Jaipur Royal Gala' });
    await EventInvitation.deleteMany({});
    await EventMembership.deleteMany({});

    await User.create({
      phone: '+919999988888',
      role: 'admin',
      name: 'Pre-provisioned Admin',
    });

    // Admin direct login (requires pre-provisioned admin)
    const adminRes = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '+919999988888',
        secretKey: process.env.ADMIN_SECRET_KEY,
      }),
    });
    assert.equal(adminRes.status, 200);
    const adminData = await adminRes.json();
    const setCookies = adminRes.headers.getSetCookie ? adminRes.headers.getSetCookie() : [adminRes.headers.get('set-cookie')];
    adminCookie = setCookies.map(c => c.split(';')[0]).join('; ');
    adminCsrfToken = adminData.csrfToken;
    adminUser = adminData.user;

    // Create test event
    const eventRes = await fetch(`${baseUrl}/api/admin/create-event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': adminCookie,
        'X-CSRF-Token': adminCsrfToken,
      },
      body: JSON.stringify({
        name: 'Jaipur Royal Gala',
        date: '2026-12-20',
        description: 'Heritage wedding at City Palace Jaipur',
      }),
    });
    assert.equal(eventRes.status, 201);
    const eventData = await eventRes.json();
    createdEventId = eventData._id;
  });

  after(async () => {
    if (server) {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    await User.deleteMany({ phone: '+919999988888' });
    if (createdEventId) {
      await Event.findByIdAndDelete(createdEventId);
      await EventInvitation.deleteMany({ event: createdEventId });
      await EventMembership.deleteMany({ event: createdEventId });
    }
    await mongoose.disconnect();
  });

  await t.test('1. Admin generates invitation with high-entropy token and secure 6-digit PIN', async () => {
    const res = await fetch(`${baseUrl}/api/admin/events/${createdEventId}/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': adminCookie,
        'X-CSRF-Token': adminCsrfToken,
      },
      body: JSON.stringify({
        code: inviteCode,
        guestName: 'Kapoor Family & Friends',
        role: 'guest',
        maxUses: 5,
        expiresInDays: 30,
      }),
    });

    assert.equal(res.status, 201);
    const data = await res.json();
    assert.ok(data.invitation.token);
    assert.ok(data.invitation.pin);
    assert.equal(data.invitation.pin.length, 6);
    assert.ok(data.invitation.inviteUrl.includes(data.invitation.token));

    invitationId = data.invitation.id;
    rawToken = data.invitation.token;
    rawPin = data.invitation.pin;

    // Verify DB stores only cryptographic hashes, never plaintext token or PIN
    const inDb = await EventInvitation.findById(invitationId);
    assert.notEqual(inDb.tokenHash, rawToken);
    assert.notEqual(inDb.pinHash, rawPin);
    assert.equal(inDb.tokenHash, EventInvitation.hashToken(rawToken));
    assert.equal(inDb.pinHash, EventInvitation.hashPin(rawPin));
  });

  await t.test('2. Guest public invitation preview validates without leaking sensitive hashes', async () => {
    const res = await fetch(`${baseUrl}/api/user/invitations/preview?token=${rawToken}`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.valid, true);
    assert.equal(data.code, inviteCode);
    assert.equal(data.event.name, 'Jaipur Royal Gala');
    assert.equal(data.pinRequired, true);
    assert.equal(data.pin, undefined);
    assert.equal(data.token, undefined);
  });

  await t.test('3. Guest enters incorrect PIN: returns 401 with remaining attempts', async () => {
    const res = await fetch(`${baseUrl}/api/auth/guest-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: rawToken,
        pin: '000000', // Incorrect PIN
      }),
    });

    assert.equal(res.status, 401);
    const data = await res.json();
    assert.match(data.message, /invalid.*pin/i);
    assert.equal(data.attemptsRemaining, 4);

    const inDb = await EventInvitation.findById(invitationId);
    assert.equal(inDb.failedAttempts, 1);
    assert.equal(inDb.accessLogs.length, 1);
    assert.equal(inDb.accessLogs[0].success, false);
  });

  await t.test('4. Brute-force defense: 5 failed attempts trigger 15-minute temporary lockout', async () => {
    // Perform 4 more failed attempts to reach 5
    for (let i = 0; i < 4; i++) {
      await fetch(`${baseUrl}/api/auth/guest-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken, pin: '111111' }),
      });
    }

    // 6th attempt should be blocked by lockout (429 Too Many Requests)
    const lockedRes = await fetch(`${baseUrl}/api/auth/guest-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken, pin: rawPin }), // Even correct PIN is blocked during lockout
    });

    assert.equal(lockedRes.status, 429);
    const lockedData = await lockedRes.json();
    assert.match(lockedData.message, /locked/i);
  });

  await t.test('5. Admin changes PIN: unlocks invitation and updates access credential', async () => {
    const newPinRes = await fetch(`${baseUrl}/api/admin/invitations/${invitationId}/pin`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': adminCookie,
        'X-CSRF-Token': adminCsrfToken,
      },
      body: JSON.stringify({ pin: '654321' }),
    });

    assert.equal(newPinRes.status, 200);
    const data = await newPinRes.json();
    assert.equal(data.pin, '654321');
    rawPin = '654321';

    // Verify lockout cleared
    const inDb = await EventInvitation.findById(invitationId);
    assert.equal(inDb.failedAttempts, 0);
    assert.equal(inDb.lockoutUntil, null);
  });

  let guest1Cookie = '';
  let guest2Cookie = '';

  await t.test('6. Guest 1 successfully logs in with new PIN, receives HttpOnly session cookie', async () => {
    const res = await fetch(`${baseUrl}/api/auth/guest-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: rawToken,
        pin: rawPin,
        guestName: 'Ananya Kapoor',
      }),
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.user.role, 'user');
    assert.equal(data.user.isGuest, true);
    assert.equal(data.user.name, 'Ananya Kapoor');

    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
    guest1Cookie = setCookies.map(c => c.split(';')[0]).join('; ');
    assert.ok(guest1Cookie.includes('sidana_session'));
  });

  await t.test('7. Guest 2 logs in on shared invitation, receives independent session and user identity', async () => {
    const res = await fetch(`${baseUrl}/api/auth/guest-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: rawToken,
        pin: rawPin,
        guestName: 'Vikram Kapoor',
      }),
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.user.name, 'Vikram Kapoor');

    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
    guest2Cookie = setCookies.map(c => c.split(';')[0]).join('; ');

    // Verify both memberships exist independently in DB
    const memberships = await EventMembership.find({ invitation: invitationId });
    assert.equal(memberships.length, 2);
    assert.notEqual(memberships[0].user.toString(), memberships[1].user.toString());
  });

  await t.test('8. Admin revokes invitation: immediately terminates access for all guest sessions', async () => {
    const revokeRes = await fetch(`${baseUrl}/api/admin/invitations/${invitationId}/revoke`, {
      method: 'PATCH',
      headers: {
        'Cookie': adminCookie,
        'X-CSRF-Token': adminCsrfToken,
      },
    });

    assert.equal(revokeRes.status, 200);

    // Guest 1 access should now be rejected immediately
    const guest1Access = await fetch(`${baseUrl}/api/user/events`, {
      headers: { 'Cookie': guest1Cookie },
    });
    assert.equal(guest1Access.status, 401); // Session invalidated

    // Guest 2 access should also be rejected
    const guest2Access = await fetch(`${baseUrl}/api/user/events`, {
      headers: { 'Cookie': guest2Cookie },
    });
    assert.equal(guest2Access.status, 401);
  });
});
