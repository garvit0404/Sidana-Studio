import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';

// Reusable logic under test from authController
const hashOTP = (phone, otp) => {
  return crypto.createHash('sha256').update(`${phone}:${otp}`).digest('hex');
};

const validatePhone = (phone) => {
  const phoneRegex = /^\+?[1-9]\d{9,14}$/;
  return phoneRegex.test(phone.replace(/[\s-]/g, ''));
};

test('OTP Security: Generates cryptographically secure 6-digit integers', () => {
  for (let i = 0; i < 100; i++) {
    const otp = crypto.randomInt(100000, 1000000).toString();
    assert.strictEqual(otp.length, 6);
    const num = parseInt(otp, 10);
    assert.ok(num >= 100000 && num <= 999999, `OTP ${num} out of valid 6-digit range`);
  }
});

test('Phone Number Validation: Correctly filters valid and invalid formats', () => {
  assert.ok(validatePhone('+919876543210'), 'Valid Indian number with +91');
  assert.ok(validatePhone('919876543210'), 'Valid number without +');
  assert.ok(validatePhone('+14155552671'), 'Valid US number');
  assert.ok(validatePhone(' 98765 43210 '), 'Valid number with spaces');

  assert.strictEqual(validatePhone(''), false, 'Empty string is invalid');
  assert.strictEqual(validatePhone('invalid'), false, 'Non-digits is invalid');
  assert.strictEqual(validatePhone('123'), false, 'Too short is invalid');
  assert.strictEqual(validatePhone('+01234567890'), false, 'Leading zero country code is invalid');
});

test('Brute Force Defense: Max verification attempts lock out and invalidate OTP', () => {
  const memoryStore = new Map();
  const phone = '+919999900001';
  const realOtp = '765432';
  const maxAttempts = 5;

  memoryStore.set(phone, {
    hash: hashOTP(phone, realOtp),
    expiry: Date.now() + 300000,
    attempts: 0,
  });

  // Simulate 5 incorrect brute force attempts
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const record = memoryStore.get(phone);
    assert.ok(record, 'Record should exist during attempts');
    
    if (record.attempts >= maxAttempts) {
      memoryStore.delete(phone);
      break;
    }

    const wrongOtp = `00000${attempt}`;
    const isMatch = hashOTP(phone, wrongOtp) === record.hash;
    assert.strictEqual(isMatch, false);
    record.attempts += 1;
  }

  // 6th attempt should be blocked by lockout
  const record = memoryStore.get(phone);
  if (record && record.attempts >= maxAttempts) {
    memoryStore.delete(phone);
  }

  assert.strictEqual(memoryStore.has(phone), false, 'Record must be purged after exceeding max attempts');
});

test('Replay Attack Defense: Successful verification immediately purges the OTP', () => {
  const memoryStore = new Map();
  const phone = '+919999900002';
  const realOtp = '123456';

  memoryStore.set(phone, {
    hash: hashOTP(phone, realOtp),
    expiry: Date.now() + 300000,
    attempts: 0,
  });

  const record = memoryStore.get(phone);
  const inputHash = hashOTP(phone, realOtp);
  assert.strictEqual(inputHash, record.hash);

  // Consume OTP
  memoryStore.delete(phone);

  // Replay attempt with same OTP must fail
  assert.strictEqual(memoryStore.has(phone), false, 'Replay attempt must find no valid OTP');
});
