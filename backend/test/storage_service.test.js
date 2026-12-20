import test from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';

process.env.DOWNLOAD_SECRET = process.env.DOWNLOAD_SECRET || 'test_download_secret_32chars_long_12345';

import storageService from '../src/services/storageService.js';

test('Storage Service: Generates cryptographic, short-lived download grants', async () => {
  const photoId = 'photo_501';
  const userId = 'user_901';
  const eventId = 'event_701';

  const grant = await storageService.generateDownloadGrant(photoId, userId, eventId, 300);
  assert.ok(grant.token, 'Must return a token');
  assert.strictEqual(grant.expiresInSeconds, 300);

  const verification = storageService.verifyDownloadGrant(grant.token);
  assert.ok(verification, 'Verification must succeed for fresh token');
  assert.strictEqual(verification.photoId, photoId);
  assert.strictEqual(verification.userId, userId);
  assert.strictEqual(verification.eventId, eventId);
  assert.strictEqual(verification.valid, true);
});

test('Storage Service: Rejects tampered download grants', async () => {
  const photoId = 'photo_501';
  const userId = 'user_901';
  const eventId = 'event_701';

  const grant = await storageService.generateDownloadGrant(photoId, userId, eventId, 300);
  
  // Tamper with the token (change photoId in payload)
  const decoded = Buffer.from(grant.token, 'base64url').toString('utf8');
  const tamperedPayload = decoded.replace('photo_501', 'photo_999');
  const tamperedToken = Buffer.from(tamperedPayload).toString('base64url');

  const verification = storageService.verifyDownloadGrant(tamperedToken);
  assert.strictEqual(verification, null, 'Tampered token signature verification must fail');
});

test('Storage Service: Rejects expired download grants', async () => {
  const photoId = 'photo_501';
  const userId = 'user_901';
  const eventId = 'event_701';

  // Expired 10 seconds ago
  const grant = await storageService.generateDownloadGrant(photoId, userId, eventId, -10);
  const verification = storageService.verifyDownloadGrant(grant.token);
  assert.strictEqual(verification, null, 'Expired token must be rejected');
});
