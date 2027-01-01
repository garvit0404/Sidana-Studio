import mongoose from 'mongoose';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import EventMembership from '../models/EventMembership.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import User from '../models/User.js';
import logger from '../config/logger.js';
import { getRecognitionProvider, getActiveThreshold } from './recognition/index.js';
import { isValidEmbedding, normalizeEmbedding, cosineSimilarity } from './recognition/types.js';

export class AuthorizationError extends Error {
  constructor(message, statusCode = 403) {
    super(message);
    this.name = 'AuthorizationError';
    this.statusCode = statusCode;
  }
}

let warnedLowFaceApiThreshold = false;

export const getMatchThreshold = () => {
  const provider = getRecognitionProvider();
  const threshold = getActiveThreshold(provider.id);
  if (provider.id === 'face-api' && threshold < 0.90 && !warnedLowFaceApiThreshold) {
    warnedLowFaceApiThreshold = true;
    logger.warn(
      `AI PRIVACY WARNING: MATCH_THRESHOLD=${threshold} (cosine) is empirically below safe separation for face-api ResNet-34 (Case Study 001: different-person pairs in the same photo scored 0.819-0.929). Do NOT deploy to production without real-photo calibration.`
    );
  }
  return threshold;
};

export const getMatchPolicy = () => {
  const provider = getRecognitionProvider();
  return {
    engine: provider.id,
    metric: provider.defaultMetric,
    threshold: getMatchThreshold(),
    modelVersion: provider.modelVersion,
    embeddingDim: provider.embeddingDim,
    normInvariant: true,
  };
};

/**
 * Centralized Photo Access & Biometric Match Authorization Service
 * Enforces:
 * 1. Valid ObjectIds
 * 2. Strict event containment (cross-event IDOR defense)
 * 3. Event existence, ownership (admin), and publication gate (guests)
 * 4. Active event membership
 * 5. Active biometric consent & 30-day retention bounds
 * 6. Live facial match verification against calibrated threshold (never bypassed by stale cache)
 */
export const authorizePhotoAccess = async ({ photoId, eventId, user, requireMatch = true }) => {
  if (!photoId) {
    throw new AuthorizationError('Photo ID is mandatory.', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(photoId)) {
    throw new AuthorizationError('Invalid Photo ID format.', 400);
  }
  if (eventId && !mongoose.Types.ObjectId.isValid(eventId)) {
    throw new AuthorizationError('Invalid Event ID format.', 400);
  }

  const photo = await Photo.findById(photoId);
  if (!photo || photo.isDeleted) {
    throw new AuthorizationError('Photograph not found.', 404);
  }

  const targetEventId = photo.event;

  if (eventId && targetEventId.toString() !== eventId.toString()) {
    logger.warn(
      `Cross-event access attempt blocked: user ${user._id} attempted to access photo ${photoId} (event ${targetEventId}) via event ${eventId}`
    );
    throw new AuthorizationError('Photo does not belong to the requested event.', 403);
  }

  const event = await Event.findById(targetEventId);
  if (!event || event.status === 'deleted') {
    throw new AuthorizationError('Event not found.', 404);
  }

  const isAdmin = user && user.role === 'admin';

  if (isAdmin) {
    if (event.studioAdmin && event.studioAdmin.toString() !== user._id.toString()) {
      throw new AuthorizationError('Access denied. You do not own this event.', 403);
    }
    return { photo, event, isMatch: true, role: 'admin' };
  }

  if (!event.isPublished) {
    throw new AuthorizationError(
      'This event gallery is currently being curated and has not yet been published.',
      403
    );
  }

  const membership = await EventMembership.findOne({
    event: targetEventId,
    user: user._id,
    status: 'active',
  });

  if (!membership) {
    throw new AuthorizationError('Access denied. You do not have an active membership for this event.', 403);
  }

  if (membership.role === 'photographer') {
    return { photo, event, membership, isMatch: true, role: membership.role };
  }

  if (!requireMatch) {
    // Strictly discouraged for guest photo access; kept only for explicit internal callers.
    throw new AuthorizationError('Matched-photo authorization is required for guest media access.', 403);
  }

  // Biometric Verification & 30-Day Retention Enforcement
  const session = await GuestMatchSession.findOne({
    user: user._id,
    event: targetEventId,
    status: 'active',
  });

  let guestEmbedding = session?.selfieEmbedding;

  if (!guestEmbedding || guestEmbedding.length === 0) {
    const fullUser = await User.findById(user._id).select('faceEmbedding faceEmbeddingExpiry');
    if (!fullUser || !fullUser.faceEmbedding || fullUser.faceEmbedding.length === 0) {
      throw new AuthorizationError('Biometric verification required before viewing or downloading photographs.', 403);
    }
    if (fullUser.faceEmbeddingExpiry && fullUser.faceEmbeddingExpiry.getTime() <= Date.now()) {
      throw new AuthorizationError('Biometric verification has expired (30-day retention). Please provide fresh verification.', 403);
    }
    guestEmbedding = fullUser.faceEmbedding;
  } else if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
    throw new AuthorizationError('Biometric verification has expired (30-day retention). Please provide fresh verification.', 403);
  }

  // Always verify live facial similarity against active modelVersion & threshold (never bypassed by stale cache)
  const { engine, threshold, modelVersion, embeddingDim } = getMatchPolicy();
  if (!isValidEmbedding(guestEmbedding, embeddingDim)) {
    throw new AuthorizationError('Stored biometric descriptor is invalid or incompatible. Please re-verify with a fresh selfie.', 403);
  }
  if (session?.modelVersion && session.modelVersion !== modelVersion) {
    throw new AuthorizationError('Recognition model has changed. Please capture a fresh selfie to continue.', 403);
  }
  if (engine === 'onnx' || engine === 'python') {
    if (session?.modelVersion !== modelVersion) {
      throw new AuthorizationError('A fresh selfie scan is required for the active recognition engine.', 403);
    }
  }
  let isMatch = false;

  const faceQuery = engine === 'onnx' || engine === 'python'
    ? { event: targetEventId, photo: photo._id, 'metadata.modelVersion': modelVersion }
    : { event: targetEventId, photo: photo._id };

  const faces = await PhotoFace.find(faceQuery)
    .select('embedding metadata.modelVersion')
    .lean();
  for (const face of faces) {
    if (engine === 'onnx' || engine === 'python') {
      if (face.metadata?.modelVersion !== modelVersion) continue;
    } else if (face.metadata?.modelVersion && face.metadata.modelVersion !== modelVersion) {
      continue;
    }
    if (
      isValidEmbedding(face.embedding, embeddingDim) &&
      cosineSimilarity(guestEmbedding, face.embedding) >= threshold
    ) {
      isMatch = true;
      break;
    }
  }

  // Legacy embedded fallback allowed ONLY when active engine is legacy face-api (NEVER under onnx!)
  if (engine === 'face-api' && !isMatch && faces.length === 0 && photo.faces && photo.faces.length > 0) {
    for (const face of photo.faces) {
      if (isValidEmbedding(face.embedding, embeddingDim) && cosineSimilarity(guestEmbedding, face.embedding) >= threshold) {
        isMatch = true;
        break;
      }
    }
  }

  if (!isMatch) {
    logger.warn(`Unauthorized photo view/download attempt by user ${user._id} for unmatched photo ${photoId}`);
    throw new AuthorizationError('You are not authorized to view or download this photograph.', 403);
  }

  return { photo, event, membership, session, isMatch: true, role: membership.role };
};

/**
 * Centralized event-scoped face matching helper (used by getMyPhotos & downloadBulk).
 * Streams PhotoFace records in bounded batches + safely checks legacy embedded arrays.
 */
export const matchGuestAgainstEvent = async ({ eventId, guestEmbedding, threshold = getMatchThreshold(), returnDiagnostics = false }) => {
  const { engine, modelVersion, embeddingDim } = getMatchPolicy();
  if (!isValidEmbedding(guestEmbedding, embeddingDim)) {
    return { matchedPhotoIds: [], matchScores: new Map(), evaluatedPhotos: 0, decisions: [] };
  }
  const normalizedGuest = normalizeEmbedding(guestEmbedding, embeddingDim);
  if (normalizedGuest.length !== embeddingDim) {
    return { matchedPhotoIds: [], matchScores: new Map(), evaluatedPhotos: 0, decisions: [] };
  }

  const matchedPhotoIdsSet = new Set();
  const indexedPhotoIdsSet = new Set();
  const matchScores = new Map();

  // Strictly isolate ONNX & Python queries by exact metadata.modelVersion so embeddings NEVER mix!
  const faceQuery = engine === 'onnx' || engine === 'python'
    ? { event: eventId, 'metadata.modelVersion': modelVersion }
    : { event: eventId };

  const faceCursor = PhotoFace.find(faceQuery)
    .select('photo embedding metadata.modelVersion')
    .lean()
    .cursor({ batchSize: 500 });

  for await (const face of faceCursor) {
    const pid = face.photo.toString();
    indexedPhotoIdsSet.add(pid);
    if (engine === 'onnx' || engine === 'python') {
      if (face.metadata?.modelVersion !== modelVersion) continue;
    } else if (face.metadata?.modelVersion && face.metadata.modelVersion !== modelVersion) {
      continue;
    }
    if (!isValidEmbedding(face.embedding, embeddingDim)) continue;
    const sim = cosineSimilarity(normalizedGuest, face.embedding);
    const prev = matchScores.get(pid);
    if (prev === undefined || sim > prev) {
      matchScores.set(pid, Math.round(sim * 10000) / 10000);
    }
    if (sim >= threshold) {
      matchedPhotoIdsSet.add(pid);
    }
  }

  // Legacy fallback ONLY under legacy face-api engine (NEVER under onnx!)
  if (engine === 'face-api') {
    const legacyCursor = Photo.find({ event: eventId, isDeleted: { $ne: true }, 'faces.0': { $exists: true } })
      .select('_id faces')
      .lean()
      .cursor({ batchSize: 200 });

    for await (const photo of legacyCursor) {
      const pid = photo._id.toString();
      if (indexedPhotoIdsSet.has(pid)) continue;
      for (const face of photo.faces || []) {
        if (!isValidEmbedding(face.embedding, embeddingDim)) continue;
        const sim = cosineSimilarity(normalizedGuest, face.embedding);
        const prev = matchScores.get(pid);
        if (prev === undefined || sim > prev) {
          matchScores.set(pid, Math.round(sim * 10000) / 10000);
        }
        if (sim >= threshold) {
          matchedPhotoIdsSet.add(pid);
        }
      }
    }
  }

  let decisions = [];
  if (returnDiagnostics) {
    const entries = Array.from(matchScores.entries()).sort((a, b) => b[1] - a[1]);
    decisions = entries.map(([pid, score], idx) => ({
      alias: `R${String(idx + 1).padStart(2, '0')}`,
      score,
      threshold,
      matched: matchedPhotoIdsSet.has(pid),
    }));
  }

  return {
    matchedPhotoIds: Array.from(matchedPhotoIdsSet),
    matchScores,
    evaluatedPhotos: indexedPhotoIdsSet.size,
    decisions,
  };
};

export default {
  authorizePhotoAccess,
  AuthorizationError,
  getMatchThreshold,
  getMatchPolicy,
  matchGuestAgainstEvent,
};
