import mongoose from 'mongoose';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import EventMembership from '../models/EventMembership.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import User from '../models/User.js';
import faceService from './faceService.js';
import logger from '../config/logger.js';

export class AuthorizationError extends Error {
  constructor(message, statusCode = 403) {
    super(message);
    this.name = 'AuthorizationError';
    this.statusCode = statusCode;
  }
}

export const getMatchThreshold = () => {
  const raw = process.env.MATCH_THRESHOLD;
  if (raw === undefined || raw === '') return 0.70;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0.5 || parsed > 0.99) return 0.70;
  return parsed;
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
  if (!photo) {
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
  if (!event) {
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

  // Always verify live facial similarity against calibrated threshold (prevents stale cache bypass)
  const threshold = getMatchThreshold();
  let isMatch = false;

  const faces = await PhotoFace.find({ event: targetEventId, photo: photo._id }).select('embedding').lean();
  for (const face of faces) {
    if (face.embedding && faceService.computeSimilarity(guestEmbedding, face.embedding) >= threshold) {
      isMatch = true;
      break;
    }
  }

  // Legacy embedded fallback only if PhotoFace has zero records for this photo
  if (!isMatch && faces.length === 0 && photo.faces && photo.faces.length > 0) {
    for (const face of photo.faces) {
      if (face.embedding && faceService.computeSimilarity(guestEmbedding, face.embedding) >= threshold) {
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

export default {
  authorizePhotoAccess,
  AuthorizationError,
  getMatchThreshold,
};
