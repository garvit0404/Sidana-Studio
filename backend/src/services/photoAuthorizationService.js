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

/**
 * Centralized Photo Access & Biometric Match Authorization Service
 * Enforces:
 * 1. Authenticated session validity
 * 2. Event existence & publication gate (non-admins cannot access unpublished events)
 * 3. Strict event containment (photo must belong to the exact requested event)
 * 4. Active event membership
 * 5. Biometric consent & 30-day retention bounds
 * 6. Facial match verification above calibrated threshold (0.70)
 */
export const authorizePhotoAccess = async ({ photoId, eventId, user, requireMatch = false }) => {
  if (!photoId) {
    throw new AuthorizationError('Photo ID is mandatory.', 400);
  }

  // 1. Fetch Photo
  const photo = await Photo.findById(photoId);
  if (!photo) {
    throw new AuthorizationError('Photograph not found.', 404);
  }

  const targetEventId = photo.event;

  // 2. Strict Cross-Event IDOR Defense: Photo must belong to the requested event
  if (eventId && targetEventId.toString() !== eventId.toString()) {
    logger.warn(`Cross-event access attempt blocked: user ${user._id} attempted to access photo ${photoId} (event ${targetEventId}) via event ${eventId}`);
    throw new AuthorizationError('Photo does not belong to the requested event.', 403);
  }

  // 3. Event Existence & Publication Gate
  const event = await Event.findById(targetEventId);
  if (!event) {
    throw new AuthorizationError('Event not found.', 404);
  }

  const isAdmin = user && user.role === 'admin';

  if (!isAdmin && !event.isPublished) {
    throw new AuthorizationError('This event gallery is currently being curated and has not yet been published.', 403);
  }

  // 4. Admin Master Privileges Bypass
  if (isAdmin) {
    return { photo, event, isMatch: true, role: 'admin' };
  }

  // 5. Active Event Membership Verification
  const membership = await EventMembership.findOne({
    event: targetEventId,
    user: user._id,
    status: 'active',
  });

  if (!membership) {
    throw new AuthorizationError('Access denied. You do not have an active membership for this event.', 403);
  }

  // If user has photographer or admin role in this event, grant master photo access
  if (['admin', 'photographer'].includes(membership.role)) {
    return { photo, event, membership, isMatch: true, role: membership.role };
  }

  // For thumbnail requests where match is not strictly required, membership + event containment is sufficient
  if (!requireMatch) {
    return { photo, event, membership, isMatch: false, role: membership.role };
  }

  // 6. Biometric Verification & 30-Day Retention Enforcement
  const session = await GuestMatchSession.findOne({
    user: user._id,
    event: targetEventId,
    status: 'active',
  });

  let guestEmbedding = session?.selfieEmbedding;

  if (!guestEmbedding || guestEmbedding.length === 0) {
    const fullUser = await User.findById(user._id);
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

  // 7. Check if already recorded in matchedPhotoIds
  if (session?.matchedPhotoIds && session.matchedPhotoIds.some(id => id.toString() === photoId.toString())) {
    return { photo, event, membership, session, isMatch: true, role: membership.role };
  }

  // 8. Dynamic Facial Match Verification
  const faces = await PhotoFace.find({ photo: photo._id }).select('embedding');
  const THRESHOLD = parseFloat(process.env.MATCH_THRESHOLD) || 0.70;
  let isMatch = false;

  for (const face of faces) {
    if (face.embedding && faceService.computeSimilarity(guestEmbedding, face.embedding) >= THRESHOLD) {
      isMatch = true;
      break;
    }
  }

  // Check legacy photo.faces fallback if not migrated
  if (!isMatch && photo.faces && photo.faces.length > 0) {
    for (const face of photo.faces) {
      if (face.embedding && faceService.computeSimilarity(guestEmbedding, face.embedding) >= THRESHOLD) {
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
};
