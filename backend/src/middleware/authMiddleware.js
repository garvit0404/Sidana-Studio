import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Event from '../models/Event.js';
import EventMembership from '../models/EventMembership.js';
import EventInvitation from '../models/EventInvitation.js';
import { getAllowedOrigins, normalizeOrigin } from '../config/envValidator.js';
import { authorizePhotoAccess, AuthorizationError } from '../services/photoAuthorizationService.js';
import logger from '../config/logger.js';

/**
 * 1. requireAuthentication
 * Validates HttpOnly session cookies (or explicit Bearer token for non-browser API clients)
 * Enforces invitation revocation, invitation expiration, and membership revocation on every request.
 */
export const requireAuthentication = async (req, res, next) => {
  let token;

  if (req.cookies && req.cookies.sidana_session) {
    token = req.cookies.sidana_session;
  } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim();
  }

  if (!token) {
    return res.status(401).json({ message: 'Authentication required. No session or token provided.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded || !decoded.id || !mongoose.Types.ObjectId.isValid(decoded.id)) {
      return res.status(401).json({ message: 'Session token invalid.' });
    }

    const user = await User.findById(decoded.id).select('-faceEmbedding');
    if (!user) {
      return res.status(401).json({ message: 'User session invalid. Account not found.' });
    }
    if (user.status === 'suspended' || user.status === 'deleted') {
      return res.status(401).json({ message: 'This account has been suspended or deactivated.' });
    }
    if (
      decoded.sessionVersion !== undefined &&
      decoded.sessionVersion !== (user.sessionVersion || 0)
    ) {
      return res.status(401).json({ message: 'Your session has been revoked. Please sign in again.' });
    }

    // Verify invitation validity if session is bound to an event invitation
    if (decoded.invitationId) {
      const invitation = await EventInvitation.findById(decoded.invitationId);
      if (!invitation || invitation.revoked) {
        return res.status(401).json({ message: 'This invitation has been revoked. Access terminated.' });
      }
      if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
        return res.status(401).json({ message: 'This invitation has expired. Access terminated.' });
      }
    }

    // If session is scoped to an event for a non-admin guest, verify active membership AND linked invitation
    if (decoded.eventId && user.role !== 'admin') {
      const membership = await EventMembership.findOne({
        event: decoded.eventId,
        user: user._id,
        status: 'active',
      }).populate('invitation', 'revoked expiresAt');
      if (!membership) {
        return res.status(401).json({ message: 'Your event access has been revoked or expired.' });
      }
      if (membership.invitation) {
        if (membership.invitation.revoked) {
          return res.status(401).json({ message: 'This invitation has been revoked. Access terminated.' });
        }
        if (membership.invitation.expiresAt && membership.invitation.expiresAt.getTime() <= Date.now()) {
          return res.status(401).json({ message: 'This invitation has expired. Access terminated.' });
        }
      }
    }

    req.user = user;
    req.invitationId = decoded.invitationId;
    req.sessionEventId = decoded.eventId;
    next();
  } catch (error) {
    logger.warn(`Authentication failure: ${error.message}`);
    return res.status(401).json({ message: 'Session expired or token invalid.' });
  }
};

export const protect = requireAuthentication;

/**
 * Admin RBAC guard
 */
export const admin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(403).json({ message: 'Access denied. Administrator privileges required.' });
  }
};

/**
 * 2. requireEventMembership
 * Strictly validates that the authenticated user has an active membership for the requested event
 */
export const requireEventMembership = async (req, res, next) => {
  const eventId = req.params.eventId || req.query.eventId || req.body?.eventId;

  if (!eventId) {
    return res.status(400).json({ message: 'Event ID is mandatory for event-scoped operations.' });
  }

  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  try {
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found.' });
    }

    req.event = event;

    if (req.user && req.user.role === 'admin') {
      if (event.studioAdmin && event.studioAdmin.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Access denied. You do not own this event.' });
      }
      req.membership = { role: 'admin', status: 'active', event: event._id };
      return next();
    }

    if (!event.isPublished) {
      return res.status(403).json({
        message: 'This event gallery is currently being curated and has not yet been published.',
        status: event.status,
      });
    }

    const membership = await EventMembership.findOne({
      event: eventId,
      user: req.user._id,
      status: 'active',
    });

    if (!membership) {
      return res.status(403).json({
        message: 'Access denied. You do not have an active invitation or membership for this event.',
      });
    }

    req.membership = membership;
    next();
  } catch (err) {
    logger.error(`Error verifying event membership: ${err.message}`);
    res.status(500).json({ message: 'Error verifying event membership.' });
  }
};

/**
 * 3. requireEventRole
 */
export const requireEventRole = (allowedRoles = []) => {
  return (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
      return next();
    }
    if (!req.membership || !allowedRoles.includes(req.membership.role)) {
      return res.status(403).json({
        message: `Insufficient event privileges. Required role: ${allowedRoles.join(' or ')}.`,
      });
    }
    next();
  };
};

/**
 * 4. requireAuthorizedPhotoAccess
 * Delegates to centralized photoAuthorizationService with requireMatch: true
 */
export const requireAuthorizedPhotoAccess = async (req, res, next) => {
  const photoId = req.params.photoId;
  const eventId = req.params.eventId || req.query.eventId || req.body?.eventId;

  try {
    const { photo } = await authorizePhotoAccess({
      photoId,
      eventId,
      user: req.user,
      requireMatch: true,
    });
    req.photo = photo;
    next();
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error(`Error in requireAuthorizedPhotoAccess: ${err.message}`);
    res.status(500).json({ message: 'Error verifying photograph access authorization.' });
  }
};

// Exact unauthenticated entrypoint endpoints exempted from CSRF
const EXACT_AUTH_ENDPOINTS = new Set([
  'POST:/api/auth/guest-login',
  'POST:/api/auth/admin-login',
  'POST:/api/user/invitations/verify-pin',
  'POST:/api/contact',
]);

/**
 * 5. CSRF Protection Middleware
 * Double-submit cookie (timing-safe) + Origin/Referer validation for browser mutations.
 */
export const verifyCSRF = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Exempt non-browser Bearer token requests ONLY when no session cookie is attached
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') && !req.cookies?.sidana_session) {
    return next();
  }

  const normalizedPath = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+$/, '');
  const exactKey = `${req.method.toUpperCase()}:${normalizedPath}`;

  if (!req.cookies?.sidana_session && EXACT_AUTH_ENDPOINTS.has(exactKey)) {
    return next();
  }

  const allowedOrigins = getAllowedOrigins();
  const requestOrigin = req.headers.origin;
  const requestReferer = req.headers.referer;

  if (requestOrigin) {
    if (!allowedOrigins.includes(normalizeOrigin(requestOrigin))) {
      logger.warn(`CSRF blocked cross-origin mutation: Origin ${requestOrigin} not allowed`);
      return res.status(403).json({ message: 'CSRF validation rejected cross-origin mutation.' });
    }
  } else if (requestReferer) {
    try {
      const refOrigin = normalizeOrigin(new URL(requestReferer).origin);
      if (!allowedOrigins.includes(refOrigin)) {
        logger.warn(`CSRF blocked cross-origin mutation: Referer ${refOrigin} not allowed`);
        return res.status(403).json({ message: 'CSRF validation rejected cross-origin mutation.' });
      }
    } catch {
      return res.status(403).json({ message: 'CSRF validation rejected malformed Referer.' });
    }
  }

  const cookieToken = req.cookies?.sidana_csrf;
  const headerToken = req.headers['x-csrf-token'];

  if (!cookieToken || !headerToken || typeof headerToken !== 'string') {
    return res.status(403).json({ message: 'CSRF token missing. Mutation request blocked.' });
  }

  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);

  if (cookieBuffer.length !== headerBuffer.length || !crypto.timingSafeEqual(cookieBuffer, headerBuffer)) {
    return res.status(403).json({ message: 'Invalid CSRF token. Mutation request blocked.' });
  }

  next();
};
