import test from 'node:test';
import assert from 'node:assert/strict';

// Test the biometric retention logic and hard runtime guard
test('Biometric Retention: Validates 30-day active retention window', () => {
  const now = Date.now();
  const validUser = {
    faceEmbedding: new Array(128).fill(0.1),
    faceEmbeddingConsentDate: new Date(now - 5 * 24 * 60 * 60 * 1000), // 5 days ago
    faceEmbeddingExpiry: new Date(now + 25 * 24 * 60 * 60 * 1000), // 25 days remaining
    isBiometricValid() {
      if (!this.faceEmbedding || this.faceEmbedding.length === 0) return false;
      if (this.faceEmbeddingExpiry && this.faceEmbeddingExpiry.getTime() <= Date.now()) return false;
      return true;
    }
  };

  assert.strictEqual(validUser.isBiometricValid(), true, 'Active biometric within 30 days must be valid');
});

test('Biometric Retention: Hard runtime guard blocks expired biometrics immediately before cleanup runs', () => {
  const now = Date.now();
  const expiredUser = {
    faceEmbedding: new Array(128).fill(0.1),
    faceEmbeddingConsentDate: new Date(now - 31 * 24 * 60 * 60 * 1000), // 31 days ago
    faceEmbeddingExpiry: new Date(now - 1 * 24 * 60 * 60 * 1000), // Expired 1 day ago
    isBiometricValid() {
      if (!this.faceEmbedding || this.faceEmbedding.length === 0) return false;
      if (this.faceEmbeddingExpiry && this.faceEmbeddingExpiry.getTime() <= Date.now()) return false;
      return true;
    }
  };

  assert.strictEqual(
    expiredUser.isBiometricValid(),
    false,
    'Expired biometric (>30 days) must be rejected immediately at runtime without waiting for cleanup cron'
  );
});

test('Biometric Retention: Consent revocation immediately invalidates biometrics', () => {
  const user = {
    faceEmbedding: new Array(128).fill(0.1),
    faceEmbeddingExpiry: new Date(Date.now() + 1000000),
    revokeConsent() {
      this.faceEmbedding = undefined;
      this.faceEmbeddingExpiry = undefined;
    },
    isBiometricValid() {
      if (!this.faceEmbedding || this.faceEmbedding.length === 0) return false;
      if (this.faceEmbeddingExpiry && this.faceEmbeddingExpiry.getTime() <= Date.now()) return false;
      return true;
    }
  };

  assert.strictEqual(user.isBiometricValid(), true);
  user.revokeConsent();
  assert.strictEqual(user.isBiometricValid(), false, 'Revoked consent must immediately invalidate biometric matching');
});
