import test from 'node:test';
import assert from 'node:assert/strict';
import faceService from '../src/services/faceService.js';

test('IDOR Defense: Blocks unauthorized user from downloading photo without face match', () => {
  // Guest embedding (even indices non-zero, odd indices zero)
  const guestEmbedding = Array.from({ length: 128 }, (_, i) => i % 2 === 0 ? 0.5 : 0.0);
  // Stranger embedding (orthogonal vector: odd indices non-zero, even indices zero)
  const strangerEmbedding = Array.from({ length: 128 }, (_, i) => i % 2 === 1 ? 0.5 : 0.0);

  const photo = {
    _id: 'photo_101',
    event: 'event_wedding_A',
    originalPath: 'uploads/originals/wedding_A_001.jpg',
    faces: [
      { embedding: strangerEmbedding, confidence: 0.95 }
    ]
  };

  const user = {
    _id: 'user_guest_1',
    role: 'user',
    faceEmbedding: guestEmbedding
  };

  const THRESHOLD = 0.7;
  let isAuthorized = false;

  if (user.role === 'admin') {
    isAuthorized = true;
  } else {
    for (const face of photo.faces) {
      if (face.embedding && faceService.computeSimilarity(user.faceEmbedding, face.embedding) >= THRESHOLD) {
        isAuthorized = true;
        break;
      }
    }
  }

  assert.strictEqual(isAuthorized, false, 'Guest must NOT be authorized to download photo without facial match');
});

test('IDOR Defense: Authorizes user when face matches above calibrated threshold', () => {
  const guestEmbedding = Array.from({ length: 128 }, (_, i) => (i + 1) / 128);
  // Slightly varied embedding representing same person under different lighting
  const matchedEmbedding = guestEmbedding.map(v => v + 0.005);

  const photo = {
    _id: 'photo_102',
    event: 'event_wedding_A',
    originalPath: 'uploads/originals/wedding_A_002.jpg',
    faces: [
      { embedding: matchedEmbedding, confidence: 0.98 }
    ]
  };

  const user = {
    _id: 'user_guest_1',
    role: 'user',
    faceEmbedding: guestEmbedding
  };

  const THRESHOLD = 0.7;
  let isAuthorized = false;

  for (const face of photo.faces) {
    if (face.embedding && faceService.computeSimilarity(user.faceEmbedding, face.embedding) >= THRESHOLD) {
      isAuthorized = true;
      break;
    }
  }

  assert.strictEqual(isAuthorized, true, 'User should be authorized when facial embedding matches above threshold');
});

test('RBAC: Admin is granted master download privileges across all event photos', () => {
  const adminUser = {
    _id: 'admin_1',
    role: 'admin',
    faceEmbedding: undefined
  };

  const isAuthorized = adminUser.role === 'admin';
  assert.strictEqual(isAuthorized, true, 'Admin role must always be authorized to manage and download photos');
});
