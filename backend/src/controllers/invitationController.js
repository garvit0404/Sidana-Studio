import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import EventInvitation from '../models/EventInvitation.js';
import EventMembership from '../models/EventMembership.js';
import Event from '../models/Event.js';
import User from '../models/User.js';
import logger from '../config/logger.js';
import { getAllowedOrigins, resolvePublicAppOrigin, validatePublicOrigin } from '../config/envValidator.js';

/**
 * Resolve trusted frontend origin for server-generated invitation URLs.
 * - Prefers an exact Origin header ONLY when explicitly listed in ALLOWED_ORIGINS / configured origins.
 * - Otherwise uses strictly validated PUBLIC_APP_URL / FRONTEND_URL.
 * - NEVER trusts incoming Host or X-Forwarded-Host headers.
 * - NEVER hardcodes temporary Cloudflare Tunnel domains.
 */
const resolveTrustedFrontendBase = (req) => {
  const allowed = getAllowedOrigins();
  const isProduction = process.env.NODE_ENV === 'production';
  const origin = req?.headers?.origin
    ? validatePublicOrigin(req.headers.origin, { requireHttps: isProduction })
    : '';
  if (origin && allowed.includes(origin)) {
    return origin;
  }
  return resolvePublicAppOrigin();
};

const hashIp = (req) => {
  const ip = req.ip || req.socket?.remoteAddress || '127.0.0.1';
  return crypto.createHash('sha256').update(String(ip)).digest('hex').substring(0, 16);
};

const getCookieOptions = (httpOnly = true, req = null) => {
  const isProduction = process.env.NODE_ENV === 'production';
  const isHttps = isProduction || req?.headers?.['x-forwarded-proto'] === 'https';
  return {
    httpOnly,
    secure: isHttps,
    sameSite: isProduction ? 'strict' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  };
};

const normalizeMaxUses = (raw) => {
  if (raw === null || raw === '' || raw === undefined) return 1;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
    return null;
  }
  return parsed;
};

/**
 * Helper: verify admin owns the event linked to an invitation or membership
 */
const assertAdminOwnsEvent = async (eventId, adminUserId) => {
  if (!eventId || !mongoose.Types.ObjectId.isValid(eventId)) return null;
  return Event.findOne({ _id: eventId, studioAdmin: adminUserId });
};

/**
 * Generate a new private, cryptographically secure invitation (Admin only, owner-scoped)
 */
export const createInvitation = async (req, res) => {
  const { eventId } = req.params;
  const { code, pin, alphanumericPin, phone, guestName, role, maxUses, expiresInDays } = req.body || {};

  try {
    const event = await assertAdminOwnsEvent(eventId, req.user._id);
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized.' });
    }

    const rawToken = EventInvitation.generateToken();
    const tokenHash = EventInvitation.hashToken(rawToken);

    let rawPin;
    if (pin !== undefined && pin !== null && String(pin).trim() !== '') {
      const candidate = String(pin).trim();
      if (candidate.length < 6 || candidate.length > 16) {
        return res.status(400).json({ message: 'Custom PIN/access code must be between 6 and 16 characters.' });
      }
      rawPin = candidate;
    } else {
      rawPin = EventInvitation.generatePin(alphanumericPin ? 8 : 6, !!alphanumericPin);
    }
    const pinHash = EventInvitation.hashPin(rawPin);

    const inviteCode = (
      typeof code === 'string' && code.trim()
        ? code.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
        : `SIDANA-${crypto.randomBytes(4).toString('hex')}`
    ).toUpperCase();

    const allowedRoles = new Set(['guest', 'vip', 'family', 'photographer']);
    const safeRole = allowedRoles.has(role) ? role : 'guest';

    const parsedMaxUses = maxUses === null ? null : normalizeMaxUses(maxUses);
    if (maxUses !== null && parsedMaxUses === null) {
      return res.status(400).json({ message: 'maxUses must be an integer between 1 and 1000 (or null for unlimited).' });
    }

    const parsedDays = expiresInDays ? Math.min(365, Math.max(1, parseInt(expiresInDays, 10) || 60)) : 60;
    const expiresAt = new Date(Date.now() + parsedDays * 24 * 60 * 60 * 1000);

    const invitation = await EventInvitation.create({
      event: event._id,
      tokenHash,
      code: inviteCode,
      pinHash,
      pinType: alphanumericPin ? 'alphanumeric' : 'numeric',
      phone: typeof phone === 'string' && phone.trim() ? phone.trim().replace(/[\s-]/g, '') : undefined,
      guestName: typeof guestName === 'string' && guestName.trim() ? guestName.trim().slice(0, 120) : undefined,
      role: safeRole,
      maxUses: parsedMaxUses,
      expiresAt,
      createdBy: req.user._id,
    });

    const frontendBase = resolveTrustedFrontendBase(req);
    const inviteUrl = `${frontendBase}/invite/${encodeURIComponent(invitation.code)}?token=${encodeURIComponent(rawToken)}`;

    logger.info(`Invitation ${inviteCode} created for event ${eventId} by admin ${req.user._id}`);

    res.status(201).json({
      message: 'Invitation generated successfully',
      rawToken,
      rawPin,
      inviteUrl,
      invitation: {
        id: invitation._id,
        code: invitation.code,
        token: rawToken,
        pin: rawPin,
        inviteUrl,
        pinType: invitation.pinType,
        role: invitation.role,
        guestName: invitation.guestName,
        maxUses: invitation.maxUses,
        expiresAt: invitation.expiresAt,
        status: 'active',
      },
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An invitation with this code already exists for this event.' });
    }
    logger.error(`Error creating invitation: ${err.message}`);
    res.status(500).json({ message: 'Error generating invitation.' });
  }
};

/**
 * Change / Reset PIN for an invitation (Admin owner only)
 */
export const changePin = async (req, res) => {
  const { invitationId } = req.params;
  const { pin, alphanumericPin } = req.body || {};

  if (!mongoose.Types.ObjectId.isValid(invitationId)) {
    return res.status(400).json({ message: 'Invalid Invitation ID format.' });
  }

  try {
    const existing = await EventInvitation.findById(invitationId);
    if (!existing) {
      return res.status(404).json({ message: 'Invitation not found.' });
    }

    const ownedEvent = await assertAdminOwnsEvent(existing.event, req.user._id);
    if (!ownedEvent) {
      return res.status(403).json({ message: 'Access denied. You do not own this event.' });
    }

    let rawPin;
    if (pin !== undefined && pin !== null && String(pin).trim() !== '') {
      const candidate = String(pin).trim();
      if (candidate.length < 6 || candidate.length > 16) {
        return res.status(400).json({ message: 'PIN/access code must be between 6 and 16 characters.' });
      }
      rawPin = candidate;
    } else {
      rawPin = EventInvitation.generatePin(alphanumericPin ? 8 : 6, !!alphanumericPin);
    }

    const pinHash = EventInvitation.hashPin(rawPin);
    existing.pinHash = pinHash;
    existing.pinType = alphanumericPin ? 'alphanumeric' : 'numeric';
    existing.failedAttempts = 0;
    existing.lockoutUntil = null;
    await existing.save();

    logger.info(`PIN updated for invitation ${existing.code} by admin ${req.user._id}`);

    res.status(200).json({
      message: 'PIN updated successfully.',
      pin: rawPin,
      code: existing.code,
    });
  } catch (err) {
    logger.error(`Error updating PIN: ${err.message}`);
    res.status(500).json({ message: 'Error updating invitation PIN.' });
  }
};

/**
 * Regenerate Invitation Token (Admin owner only)
 * Invalidates old link AND revokes existing memberships tied to the old token.
 */
export const regenerateInvitation = async (req, res) => {
  const { invitationId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(invitationId)) {
    return res.status(400).json({ message: 'Invalid Invitation ID format.' });
  }

  try {
    const existing = await EventInvitation.findById(invitationId);
    if (!existing) {
      return res.status(404).json({ message: 'Invitation not found.' });
    }

    const ownedEvent = await assertAdminOwnsEvent(existing.event, req.user._id);
    if (!ownedEvent) {
      return res.status(403).json({ message: 'Access denied. You do not own this event.' });
    }

    const rawToken = EventInvitation.generateToken();
    const tokenHash = EventInvitation.hashToken(rawToken);

    existing.tokenHash = tokenHash;
    existing.failedAttempts = 0;
    existing.lockoutUntil = null;
    await existing.save();

    // Immediately terminate prior memberships issued under the compromised/old token
    await EventMembership.updateMany(
      { invitation: existing._id, status: 'active' },
      { $set: { status: 'revoked' } }
    );

    const frontendBase = resolveTrustedFrontendBase(req);
    const inviteUrl = `${frontendBase}/invite/${encodeURIComponent(existing.code)}?token=${encodeURIComponent(rawToken)}`;

    logger.info(`Invitation ${existing.code} token regenerated and prior sessions revoked by admin ${req.user._id}`);

    res.status(200).json({
      message: 'Invitation link regenerated successfully. Previous guest sessions have been revoked.',
      token: rawToken,
      inviteUrl,
      code: existing.code,
    });
  } catch (err) {
    logger.error(`Error regenerating invitation: ${err.message}`);
    res.status(500).json({ message: 'Error regenerating invitation.' });
  }
};

/**
 * Revoke an invitation (Admin owner only)
 */
export const revokeInvitation = async (req, res) => {
  const { invitationId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(invitationId)) {
    return res.status(400).json({ message: 'Invalid Invitation ID format.' });
  }

  try {
    const existing = await EventInvitation.findById(invitationId);
    if (!existing) {
      return res.status(404).json({ message: 'Invitation not found.' });
    }

    const ownedEvent = await assertAdminOwnsEvent(existing.event, req.user._id);
    if (!ownedEvent) {
      return res.status(403).json({ message: 'Access denied. You do not own this event.' });
    }

    existing.revoked = true;
    existing.revokedAt = new Date();
    await existing.save();

    await EventMembership.updateMany(
      { invitation: existing._id },
      { $set: { status: 'revoked' } }
    );

    logger.info(`Invitation ${existing.code} and associated memberships revoked by admin ${req.user._id}`);

    res.status(200).json({ message: 'Invitation revoked successfully.' });
  } catch (err) {
    logger.error(`Error revoking invitation: ${err.message}`);
    res.status(500).json({ message: 'Error revoking invitation.' });
  }
};

/**
 * Revoke an individual guest's event membership (Admin owner only)
 */
export const revokeMembership = async (req, res) => {
  const { membershipId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(membershipId)) {
    return res.status(400).json({ message: 'Invalid Membership ID format.' });
  }

  try {
    const membership = await EventMembership.findById(membershipId);
    if (!membership) {
      return res.status(404).json({ message: 'Membership not found.' });
    }

    const ownedEvent = await assertAdminOwnsEvent(membership.event, req.user._id);
    if (!ownedEvent) {
      return res.status(403).json({ message: 'Access denied. You do not own this event.' });
    }

    membership.status = 'revoked';
    await membership.save();

    res.status(200).json({ message: 'Event membership revoked.', membership });
  } catch (err) {
    logger.error(`Error revoking membership: ${err.message}`);
    res.status(500).json({ message: 'Error revoking event membership.' });
  }
};

export const getEventInvitations = async (req, res) => {
  const { eventId } = req.params;
  try {
    const ownedEvent = await assertAdminOwnsEvent(eventId, req.user._id);
    if (!ownedEvent) {
      return res.status(404).json({ message: 'Event not found or unauthorized.' });
    }

    const invitations = await EventInvitation.find({ event: eventId })
      .select('-tokenHash -pinHash')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ invitations });
  } catch (err) {
    logger.error(`Error fetching invitations: ${err.message}`);
    res.status(500).json({ message: 'Error fetching invitations.' });
  }
};

export const getEventMemberships = async (req, res) => {
  const { eventId } = req.params;
  try {
    const ownedEvent = await assertAdminOwnsEvent(eventId, req.user._id);
    if (!ownedEvent) {
      return res.status(404).json({ message: 'Event not found or unauthorized.' });
    }

    const memberships = await EventMembership.find({ event: eventId })
      .populate('user', 'name isGuest') // Never expose internal synthetic identifiers/phone unnecessarily
      .populate('invitation', 'code role')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ memberships });
  } catch (err) {
    logger.error(`Error fetching memberships: ${err.message}`);
    res.status(500).json({ message: 'Error fetching memberships.' });
  }
};

/**
 * Public/Guest Invitation Preview
 * Strictly REQUIRES the high-entropy invitation token (prevents short-code enumeration & bypass).
 * Returns generic error responses to prevent leaking invitation state.
 */
export const previewInvitation = async (req, res) => {
  const { token } = req.query;

  if (!token || typeof token !== 'string' || token.trim().length < 16) {
    return res.status(400).json({ valid: false, message: 'A valid private invitation link token is required.' });
  }

  try {
    const invitation = await EventInvitation.findOne({
      tokenHash: EventInvitation.hashToken(token),
    }).populate('event', 'name date description coverImage isPublished status');

    if (
      !invitation ||
      invitation.revoked ||
      (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) ||
      (invitation.maxUses !== null && invitation.maxUses !== undefined && invitation.usedCount >= invitation.maxUses) ||
      (invitation.lockoutUntil && invitation.lockoutUntil.getTime() > Date.now()) ||
      !invitation.event
    ) {
      return res.status(404).json({ valid: false, message: 'This invitation link is invalid, expired, or unavailable.' });
    }

    res.status(200).json({
      valid: true,
      code: invitation.code,
      guestName: invitation.guestName,
      pinRequired: true,
      pinType: invitation.pinType || 'numeric',
      event: {
        id: invitation.event._id,
        name: invitation.event.name,
        date: invitation.event.date,
        description: invitation.event.description,
        coverImage: invitation.event.coverImage,
        isPublished: invitation.event.isPublished,
      },
    });
  } catch (err) {
    logger.error(`Error previewing invitation: ${err.message}`);
    res.status(500).json({ message: 'Error inspecting invitation.' });
  }
};

/**
 * Atomic helper: increment failed PIN attempts and trigger 15-minute lockout at 5 failures
 */
const recordFailedPinAttempt = async (invitationId, ipHashed, userAgent, reason = 'Invalid PIN attempt') => {
  const failedDoc = await EventInvitation.findByIdAndUpdate(
    invitationId,
    {
      $inc: { failedAttempts: 1 },
      $push: {
        accessLogs: {
          $each: [{
            timestamp: new Date(),
            ipHash: ipHashed,
            userAgent: String(userAgent || 'Unknown').substring(0, 100),
            success: false,
            reason,
          }],
          $slice: -20,
        },
      },
    },
    { returnDocument: 'after' }
  );

  const currentFailures = failedDoc?.failedAttempts || 1;
  if (currentFailures >= 5) {
    await EventInvitation.findByIdAndUpdate(invitationId, {
      $set: {
        lockoutUntil: new Date(Date.now() + 15 * 60 * 1000),
        failedAttempts: 0,
      },
    });
    return { locked: true, attemptsRemaining: 0 };
  }

  return { locked: false, attemptsRemaining: Math.max(0, 5 - currentFailures) };
};

/**
 * Guest PIN Verification & Session Issuance (Primary Guest Auth Flow)
 * Strictly requires high-entropy invitation token AND valid keyed PIN.
 */
export const verifyPinAndLogin = async (req, res) => {
  const { token, pin, guestName } = req.body || {};
  const ipHashed = hashIp(req);
  const userAgent = req.headers['user-agent'] || 'Unknown';

  if (!token || typeof token !== 'string' || token.trim().length < 16 || !pin || typeof pin !== 'string') {
    await new Promise((r) => setTimeout(r, 50));
    return res.status(400).json({ message: 'Valid invitation link token and security PIN are required.' });
  }

  try {
    const invitation = await EventInvitation.findOne({
      tokenHash: EventInvitation.hashToken(token),
    });

    if (!invitation) {
      await new Promise((r) => setTimeout(r, 50));
      return res.status(401).json({ message: 'Invalid invitation link or security PIN.' });
    }

    if (invitation.revoked) {
      return res.status(403).json({ message: 'Invalid invitation link or security PIN.' });
    }

    if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
      return res.status(403).json({ message: 'This invitation has expired.' });
    }

    if (invitation.lockoutUntil && invitation.lockoutUntil.getTime() > Date.now()) {
      const minutesRemaining = Math.ceil((invitation.lockoutUntil.getTime() - Date.now()) / 60000);
      return res.status(429).json({
        message: `Too many failed verification attempts. This invitation is temporarily locked. Please try again in ${minutesRemaining} minutes.`,
      });
    }

    if (invitation.maxUses !== null && invitation.maxUses !== undefined && invitation.usedCount >= invitation.maxUses) {
      return res.status(409).json({ message: 'This invitation has reached its maximum permitted uses.' });
    }

    const isPinValid = invitation.verifyPin(pin);

    if (!isPinValid) {
      const outcome = await recordFailedPinAttempt(invitation._id, ipHashed, userAgent);
      if (outcome.locked) {
        return res.status(429).json({
          message: 'Too many failed verification attempts. Invitation is now locked for 15 minutes.',
          attemptsRemaining: 0,
        });
      }
      return res.status(401).json({
        message: `Invalid security PIN. ${outcome.attemptsRemaining} attempts remaining before temporary lockout.`,
        attemptsRemaining: outcome.attemptsRemaining,
      });
    }

    const now = new Date();
    const atomicRedeemQuery = {
      _id: invitation._id,
      revoked: false,
      $and: [
        {
          $or: [
            { expiresAt: null },
            { expiresAt: { $exists: false } },
            { expiresAt: { $gt: now } },
          ],
        },
        {
          $or: [
            { lockoutUntil: null },
            { lockoutUntil: { $exists: false } },
            { lockoutUntil: { $lte: now } },
          ],
        },
        {
          $or: [
            { maxUses: null },
            { maxUses: { $exists: false } },
            { $expr: { $lt: ['$usedCount', '$maxUses'] } },
          ],
        },
      ],
    };

    const updatedInvitation = await EventInvitation.findOneAndUpdate(
      atomicRedeemQuery,
      {
        $set: { failedAttempts: 0, lockoutUntil: null },
        $inc: { usedCount: 1 },
        $push: {
          accessLogs: {
            $each: [{
              timestamp: now,
              ipHash: ipHashed,
              userAgent: String(userAgent).substring(0, 100),
              success: true,
            }],
            $slice: -20,
          },
        },
      },
      { returnDocument: 'after' }
    );

    if (!updatedInvitation) {
      return res.status(409).json({ message: 'This invitation has reached its maximum permitted uses or is no longer valid.' });
    }

    const uniqueGuestIdentifier = `guest_${invitation._id}_${crypto.randomBytes(8).toString('hex')}`;
    const safeName =
      typeof guestName === 'string' && guestName.trim()
        ? guestName.trim().slice(0, 80)
        : invitation.guestName || 'Wedding Guest';

    const guestUser = await User.create({
      phone: uniqueGuestIdentifier,
      name: safeName,
      role: 'user',
      isGuest: true,
      invitation: invitation._id,
      lastLogin: now,
    });

    const membership = await EventMembership.create({
      event: invitation.event,
      user: guestUser._id,
      invitation: invitation._id,
      role: invitation.role || 'guest',
      status: 'active',
      verifiedAt: now,
    });

    const sessionToken = jwt.sign(
      {
        id: guestUser._id,
        role: guestUser.role,
        eventId: invitation.event,
        invitationId: invitation._id,
        sessionVersion: guestUser.sessionVersion || 0,
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const csrfToken = crypto.randomBytes(32).toString('hex');

    res.cookie('sidana_session', sessionToken, getCookieOptions(true, req));
    res.cookie('sidana_csrf', csrfToken, getCookieOptions(false, req));

    logger.info(`Guest authenticated successfully via invitation ${invitation.code} for event ${invitation.event}`);

    // Do NOT return raw JWT token in JSON body — browser uses HttpOnly cookie exclusively
    res.status(200).json({
      message: 'Access granted. Welcome to the event gallery.',
      csrfToken,
      eventId: invitation.event,
      membership: {
        id: membership._id,
        role: membership.role,
        status: membership.status,
      },
      user: {
        id: guestUser._id,
        name: guestUser.name,
        role: guestUser.role,
        isGuest: true,
        hasFace: false,
      },
    });
  } catch (err) {
    logger.error(`Error verifying invitation PIN: ${err.message}`);
    res.status(500).json({ message: 'Error processing invitation access.' });
  }
};

/**
 * Atomic Invitation Redemption for already-authenticated guests adding another event.
 * Strictly requires high-entropy token AND valid PIN, enforces lockout, and never reactivates revoked memberships.
 */
export const redeemInvitation = async (req, res) => {
  const { token, pin } = req.body || {};
  const user = req.user;
  const ipHashed = hashIp(req);
  const userAgent = req.headers['user-agent'] || 'Unknown';

  if (!token || typeof token !== 'string' || token.trim().length < 16 || !pin || typeof pin !== 'string') {
    return res.status(400).json({ message: 'Valid invitation link token and security PIN are required.' });
  }

  try {
    const invitation = await EventInvitation.findOne({
      tokenHash: EventInvitation.hashToken(token),
    });

    if (!invitation) {
      await new Promise((r) => setTimeout(r, 50));
      return res.status(401).json({ message: 'Invalid invitation link or security PIN.' });
    }

    if (invitation.revoked) {
      return res.status(403).json({ message: 'Invalid invitation link or security PIN.' });
    }

    if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
      return res.status(403).json({ message: 'This invitation has expired.' });
    }

    if (invitation.lockoutUntil && invitation.lockoutUntil.getTime() > Date.now()) {
      return res.status(429).json({ message: 'Too many failed attempts. This invitation is temporarily locked.' });
    }

    // Refuse to reactivate a membership previously revoked by admin
    const existingMembership = await EventMembership.findOne({
      event: invitation.event,
      user: user._id,
    });
    if (existingMembership && existingMembership.status === 'revoked') {
      return res.status(403).json({ message: 'Your access to this event has been revoked by the studio administrator.' });
    }
    if (existingMembership && existingMembership.status === 'active') {
      return res.status(200).json({
        message: 'You already have active access to this event.',
        membership: {
          eventId: existingMembership.event,
          role: existingMembership.role,
          status: existingMembership.status,
          verifiedAt: existingMembership.verifiedAt,
        },
      });
    }

    if (invitation.phone && invitation.phone !== user.phone) {
      return res.status(403).json({ message: 'This invitation is reserved for a different account.' });
    }

    if (!invitation.verifyPin(pin)) {
      const outcome = await recordFailedPinAttempt(invitation._id, ipHashed, userAgent, 'Invalid PIN on redeem');
      if (outcome.locked) {
        return res.status(429).json({ message: 'Too many failed attempts. Invitation is now locked for 15 minutes.' });
      }
      return res.status(401).json({
        message: `Invalid security PIN. ${outcome.attemptsRemaining} attempts remaining.`,
        attemptsRemaining: outcome.attemptsRemaining,
      });
    }

    const now = new Date();
    const updatedInvitation = await EventInvitation.findOneAndUpdate(
      {
        _id: invitation._id,
        revoked: false,
        $and: [
          { $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }] },
          { $or: [{ lockoutUntil: null }, { lockoutUntil: { $exists: false } }, { lockoutUntil: { $lte: now } }] },
          { $or: [{ maxUses: null }, { maxUses: { $exists: false } }, { $expr: { $lt: ['$usedCount', '$maxUses'] } }] },
        ],
      },
      { $set: { failedAttempts: 0, lockoutUntil: null }, $inc: { usedCount: 1 } },
      { returnDocument: 'after' }
    );

    if (!updatedInvitation) {
      return res.status(409).json({ message: 'This invitation has reached its maximum usage limit or is no longer valid.' });
    }

    const membership = await EventMembership.create({
      event: invitation.event,
      user: user._id,
      invitation: invitation._id,
      role: invitation.role,
      status: 'active',
      verifiedAt: now,
    });

    logger.info(`User ${user._id} successfully redeemed invitation for event ${invitation.event}`);

    res.status(200).json({
      message: 'Invitation successfully verified. Welcome to the event gallery.',
      membership: {
        eventId: membership.event,
        role: membership.role,
        status: membership.status,
        verifiedAt: membership.verifiedAt,
      },
    });
  } catch (err) {
    logger.error(`Error redeeming invitation: ${err.message}`);
    res.status(500).json({ message: 'Error verifying invitation.' });
  }
};

export default {
  createInvitation,
  changePin,
  regenerateInvitation,
  revokeInvitation,
  revokeMembership,
  getEventInvitations,
  getEventMemberships,
  previewInvitation,
  verifyPinAndLogin,
  redeemInvitation,
};
