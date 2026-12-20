import test from 'node:test';
import assert from 'node:assert/strict';

// Test invitation validation logic according to mandatory requirement 1
const validateInvitation = (invitation, requestingPhone) => {
  if (!invitation) {
    return { valid: false, error: 'Invitation not found' };
  }
  if (invitation.revoked) {
    return { valid: false, error: 'Invitation has been revoked' };
  }
  if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
    return { valid: false, error: 'Invitation has expired' };
  }
  if (invitation.maxUses && invitation.usedCount >= invitation.maxUses) {
    return { valid: false, error: 'Invitation usage limit reached' };
  }
  if (invitation.phone && invitation.phone !== requestingPhone) {
    return { valid: false, error: 'Invitation is assigned to a different phone number' };
  }
  return { valid: true };
};

test('Event Invitation: Accepts valid, unexpired, unrevoked invitation', () => {
  const invite = {
    code: 'ROYAL-2026-X1',
    event: 'event_001',
    maxUses: 1,
    usedCount: 0,
    revoked: false,
    expiresAt: new Date(Date.now() + 86400000), // Tomorrow
  };

  const result = validateInvitation(invite, '+919876543210');
  assert.strictEqual(result.valid, true);
});

test('Event Invitation: Rejects revoked invitation', () => {
  const invite = {
    code: 'ROYAL-2026-X2',
    revoked: true,
    revokedAt: new Date(),
  };

  const result = validateInvitation(invite, '+919876543210');
  assert.strictEqual(result.valid, false);
  assert.match(result.error, /revoked/i);
});

test('Event Invitation: Rejects expired invitation', () => {
  const invite = {
    code: 'ROYAL-2026-X3',
    revoked: false,
    expiresAt: new Date(Date.now() - 3600000), // 1 hour ago
  };

  const result = validateInvitation(invite, '+919876543210');
  assert.strictEqual(result.valid, false);
  assert.match(result.error, /expired/i);
});

test('Event Invitation: Rejects invitation when usage limit exceeded', () => {
  const invite = {
    code: 'ROYAL-2026-X4',
    maxUses: 2,
    usedCount: 2,
    revoked: false,
  };

  const result = validateInvitation(invite, '+919876543210');
  assert.strictEqual(result.valid, false);
  assert.match(result.error, /usage limit reached/i);
});

test('Event Invitation: Rejects phone-specific invitation when requested by different phone', () => {
  const invite = {
    code: 'ROYAL-2026-X5',
    phone: '+919999911111',
    maxUses: 1,
    usedCount: 0,
    revoked: false,
  };

  const result = validateInvitation(invite, '+919888822222');
  assert.strictEqual(result.valid, false);
  assert.match(result.error, /different phone number/i);
});
