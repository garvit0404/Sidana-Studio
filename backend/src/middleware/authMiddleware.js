import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import User from '../models/User.js';
import Event from '../models/Event.js';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import EventMembership from '../models/EventMembership.js';
import EventInvitation from '../models/EventInvitation.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import faceService from '../services/faceService.js';
import { authorizePhotoAccess, AuthorizationError } from '../services/photoAuthorizationService.js';
import logger from '../config/logger.js';

/**
 * 1. requireAuthentication
 * Validates HttpOnly session cookies or fallback Bearer tokens
 */
export const requireAuthentication = async (req, res, next) => {
  let token;

  // Check HttpOnly session cookie first, then Bearer header
  if (req.cookies && req.cookies.sidana_session) {
    token = req.cookies.sidana_session;
  } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ message: 'Authentication required. No session or token provided.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-faceEmbedding');

    if (!user) {
      return res.status(401).json({ message: 'User session invalid. Account not found.' });
    }

    // Verify invitation validity if session is bound to an event invitation
    if (decoded.invitationId) {
      const invitation = await EventInvitation.findById(decoded.invitationId);
      if (!invitation || invitation.revoked) {
        return res.status(401).json({ message: 'This invitation has been revoked. Access terminated.' });
      }
    }

    req.user = user;
    req.invitationId = decoded.invitationId;
    next();
  } catch (error) {
    logger.warn(`Authentication failure: ${error.message}`);
    return res.status(401).json({ message: 'Session expired or token invalid.' });
  }
};

// Backwards-compatible alias for existing routes
export const protect = requireAuthentication;

/**
 * Legacy admin check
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
  const eventId = req.params.eventId || req.query.eventId || req.body.eventId;

  if (!eventId) {
    return res.status(400).json({ message: 'Event ID is mandatory for event-scoped operations.' });
  }

  try {
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found.' });
    }

    req.event = event;

    // Studio admin bypass
    if (req.user && req.user.role === 'admin') {
      req.membership = { role: 'admin', status: 'active', event: event._id };
      return next();
    }

    // Publication Gate: Non-admin guests can only access published events
    if (!event.isPublished) {
      return res.status(403).json({
        message: 'This event gallery is currently being curated and has not yet been published.',
        status: event.status,
      });
    }

    // Verify active EventMembership
    const membership = await EventMembership.findOne({
      event: eventId,
      user: req.user._id,
      status: 'active',
    });

    if (!membership) {
      return res.status(403).json({ 
        message: 'Access denied. You do not have an active invitation or membership for this event.' 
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
 * Enforces role-based permissions within an event
 */
export const requireEventRole = (allowedRoles = []) => {
  return (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
      return next();
    }

    if (!req.membership || !allowedRoles.includes(req.membership.role)) {
      return res.status(403).json({ 
        message: `Insufficient event privileges. Required role: ${allowedRoles.join(' or ')}.` 
      });
    }

    next();
  };
};

/**
 * 4. requireAuthorizedPhotoAccess
 * Delegates to centralized photoAuthorizationService
 * Verifies that the requested photo belongs to the event and the user is authorized to view/download it
 */
export const requireAuthorizedPhotoAccess = async (req, res, next) => {
  const photoId = req.params.photoId;
  const eventId = req.params.eventId || req.query.eventId || req.body.eventId;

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

// Exact unauthenticated entrypoint endpoints
const EXACT_AUTH_ENDPOINTS = new Set([
  'POST:/api/auth/guest-login',
  'POST:/api/auth/admin-login',
  'POST:/api/auth/send-otp',
  'POST:/api/auth/verify-otp',
  'POST:/api/user/invitations/verify-pin',
]);

/**
 * 5. CSRF Protection Middleware
 * Defends state-changing mutations (POST, PUT, DELETE, PATCH) against cross-site request forgery
 */
export const verifyCSRF = (req, res, next) => {
  // Safe HTTP methods do not mutate state
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Exempt non-browser Bearer token requests if no session cookie was used
  if (req.headers.authorization && !req.cookies?.sidana_session) {
    return next();
  }

  // Exact matching for initial unauthenticated login/verification entrypoints
  const normalizedPath = (req.baseUrl || '') + (req.path || '');
  const exactKey = `${req.method.toUpperCase()}:${normalizedPath}`;

  if (!req.cookies?.sidana_session && EXACT_AUTH_ENDPOINTS.has(exactKey)) {
    return next();
  }

  // Origin / Referer Validation for browser mutations
  const isProduction = process.env.NODE_ENV === 'production';
  const extraOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const allowedOrigins = isProduction
    ? [process.env.FRONTEND_URL, ...extraOrigins].filter(Boolean)
    : [process.env.FRONTEND_URL || 'http://localhost:3000', 'http://localhost:3000', 'http://127.0.0.1:3000', ...extraOrigins].filter(Boolean);

  const requestOrigin = req.headers.origin;
  if (requestOrigin && !allowedOrigins.includes(requestOrigin)) {
    logger.warn(`CSRF blocked cross-origin mutation: Origin ${requestOrigin} is not in allowed origins`);
    return res.status(403).json({ message: 'CSRF validation rejected cross-origin mutation.' });
  }

  const cookieToken = req.cookies?.sidana_csrf;
  const headerToken = req.headers['x-csrf-token'];

  if (!cookieToken || !headerToken) {
    return res.status(403).json({ message: 'CSRF token missing. Mutation request blocked.' });
  }

  // Timing-safe comparison of CSRF tokens
  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);

  if (cookieBuffer.length !== headerBuffer.length || !crypto.timingSafeEqual(cookieBuffer, headerBuffer)) {
    return res.status(403).json({ message: 'Invalid CSRF token. Mutation request blocked.' });
  }

  next();
};
