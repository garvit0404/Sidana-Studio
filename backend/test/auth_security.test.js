import './_testEnv.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import EventInvitation from '../src/models/EventInvitation.js';

test('Invitation PIN & Token Security: High-entropy tokens and hashed storage', () => {
  const token1 = EventInvitation.generateToken();
  const token2 = EventInvitation.generateToken();
  assert.ok(token1.length >= 32, 'Invitation token must be high-entropy (>= 32 chars)');
  assert.notEqual(token1, token2, 'Generated tokens must be unique');

  const hash1 = EventInvitation.hashToken(token1);
  assert.notEqual(hash1, token1, 'Token hash must not equal plaintext token');
  assert.equal(hash1.length, 64, 'Token hash should be SHA-256 hex');
});

test('PIN Generation & Keyed HMAC Verification: Never accepts mismatched PIN', () => {
  for (let i = 0; i < 50; i++) {
    const pin = EventInvitation.generatePin(6, false);
    assert.match(pin, /^\d{6}$/, 'Numeric PIN must be exactly 6 digits');
  }

  const alphaPin = EventInvitation.generatePin(8, true);
  assert.equal(alphaPin.length, 8, 'Alphanumeric PIN must have requested length');

  const rawPin = EventInvitation.generatePin(6, false);
  const hash = EventInvitation.hashPin(rawPin);
  assert.notEqual(hash, rawPin, 'PIN hash must not equal plaintext PIN');
  const doc = new EventInvitation({ pinHash: hash });
  assert.equal(doc.verifyPin(rawPin), true, 'Correct PIN must verify');
  assert.equal(doc.verifyPin('000000' === rawPin ? '111111' : '000000'), false, 'Wrong PIN must fail verification');
});

test('PIN Schema Default: Model does not assign a hardcoded default PIN hash', () => {
  const schema = EventInvitation.schema.path('pinHash');
  assert.equal(schema.defaultValue, undefined, 'pinHash must NOT have a hardcoded default value');
  assert.equal(schema.isRequired, true, 'pinHash must be required');
});

test('Constant-time secret comparison sanity', () => {
  const a = crypto.createHash('sha256').update('correct-secret').digest();
  const b = crypto.createHash('sha256').update('correct-secret').digest();
  const c = crypto.createHash('sha256').update('wrong-secret').digest();
  assert.equal(crypto.timingSafeEqual(a, b), true);
  assert.equal(crypto.timingSafeEqual(a, c), false);
});
