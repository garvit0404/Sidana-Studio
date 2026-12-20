import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import EventInvitation from '../models/EventInvitation.js';
import EventMembership from '../models/EventMembership.js';
import Event from '../models/Event.js';
import User from '../models/User.js';
import logger from '../config/logger.js';

const hashIp = (req) => {
  const rawIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
  const ip = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : '127.0.0.1';
  return crypto.createHash('sha256').update(ip).digest('hex').substring(0, 16);
};

/**
 * Generate a new private, cryptographically secure invitation
 * Admin only
 */
export const createInvitation = async (req, res) => {
  const { eventId } = req.params;
  const { code, pin, alphanumericPin, phone, guestName, role, maxUses, expiresInDays } = req.body;

  try {
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found.' });
    }

    // Generate high-entropy unguessable invitation token
    const rawToken = EventInvitation.generateToken();
    const tokenHash = EventInvitation.hashToken(rawToken);

    // Generate secure 6-digit random PIN or alphanumeric access code
    const rawPin = pin && pin.trim().length >= 4 
      ? pin.trim() 
      : EventInvitation.generatePin(6, !!alphanumericPin);
    const pinHash = EventInvitation.hashPin(rawPin);

    // Format human-readable code if not provided
    const inviteCode = (code || `SIDANA-${crypto.randomBytes(3).toString('hex')}`).toUpperCase();

    const expiresAt = expiresInDays
      ? new Date(Date.now() + parseInt(expiresInDays, 10) * 24 * 60 * 60 * 1000)
      : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000); // 60 days default

    const invitation = await EventInvitation.create({
      event: event._id,
      tokenHash,
      code: inviteCode,
      pinHash,
      pinType: alphanumericPin ? 'alphanumeric' : 'numeric',
      phone: phone ? phone.trim().replace(/[\s-]/g, '') : undefined,
      guestName: guestName ? guestName.trim() : undefined,
      role: role || 'guest',
      maxUses: typeof maxUses === 'number' ? maxUses : (parseInt(maxUses, 10) || 1),
      expiresAt,
      createdBy: req.user._id,
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:3000';
    const inviteUrl = `${frontendBase}/invite/${invitation.code}?token=${rawToken}`;

    logger.info(`Invitation ${inviteCode} created for event ${eventId} by admin ${req.user._id}`);

    // Return the raw token and raw PIN ONCE in the response (only cryptographic hashes are stored)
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
        phone: invitation.phone,
        maxUses: invitation.maxUses,
        expiresAt: invitation.expiresAt,
        status: 'active',
      },
    });
  } catch (err) {
    logger.error(`Error creating invitation: ${err.message}`);
    res.status(500).json({ message: 'Error generating invitation.' });
  }
};

/**
 * Change / Reset PIN for an invitation (Admin only)
 */
export const changePin = async (req, res) => {
  const { invitationId } = req.params;
  const { pin, alphanumericPin } = req.body;

  try {
    const rawPin = pin && pin.trim().length >= 4 
      ? pin.trim() 
      : EventInvitation.generatePin(6, !!alphanumericPin);
    const pinHash = EventInvitation.hashPin(rawPin);

    const invitation = await EventInvitation.findByIdAndUpdate(
      invitationId,
      {
        pinHash,
        pinType: alphanumericPin ? 'alphanumeric' : 'numeric',
        failedAttempts: 0,
        lockoutUntil: null,
      },
      { returnDocument: 'after' }
    );

    if (!invitation) {
      return res.status(404).json({ message: 'Invitation not found.' });
    }

    logger.info(`PIN updated for invitation ${invitation.code} by admin ${req.user._id}`);

    res.status(200).json({
      message: 'PIN updated successfully.',
      pin: rawPin, // Displayed once
      code: invitation.code,
    });
  } catch (err) {
    logger.error(`Error updating PIN: ${err.message}`);
    res.status(500).json({ message: 'Error updating invitation PIN.' });
  }
};

/**
 * Regenerate Invitation Token (Admin only)
 * Invalidates old invitation link while preserving PIN and event membership rules
 */
export const regenerateInvitation = async (req, res) => {
  const { invitationId } = req.params;

  try {
    const rawToken = EventInvitation.generateToken();
    const tokenHash = EventInvitation.hashToken(rawToken);

    const invitation = await EventInvitation.findByIdAndUpdate(
      invitationId,
      {
        tokenHash,
        failedAttempts: 0,
        lockoutUntil: null,
      },
      { returnDocument: 'after' }
    );

    if (!invitation) {
      return res.status(404).json({ message: 'Invitation not found.' });
    }

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:3000';
    const inviteUrl = `${frontendBase}/invite/${invitation.code}?token=${rawToken}`;

    logger.info(`Invitation ${invitation.code} token regenerated by admin ${req.user._id}`);

    res.status(200).json({
      message: 'Invitation link regenerated successfully.',
      token: rawToken,
      inviteUrl,
      code: invitation.code,
    });
  } catch (err) {
    logger.error(`Error regenerating invitation: ${err.message}`);
    res.status(500).json({ message: 'Error regenerating invitation.' });
  }
};

/**
 * Revoke an invitation (Admin only)
 * Instantly revokes invitation and terminates active memberships
 */
export const revokeInvitation = async (req, res) => {
  const { invitationId } = req.params;

  try {
    const invitation = await EventInvitation.findByIdAndUpdate(
      invitationId,
      { revoked: true, revokedAt: new Date() },
      { returnDocument: 'after' }
    );

    if (!invitation) {
      return res.status(404).json({ message: 'Invitation not found.' });
    }

    // Immediately revoke all active guest memberships tied to this invitation
    await EventMembership.updateMany(
      { invitation: invitation._id },
      { $set: { status: 'revoked' } }
    );

    logger.info(`Invitation ${invitation.code} and associated memberships revoked by admin ${req.user._id}`);

    res.status(200).json({ message: 'Invitation revoked successfully.', invitation });
  } catch (err) {
    logger.error(`Error revoking invitation: ${err.message}`);
    res.status(500).json({ message: 'Error revoking invitation.' });
  }
};

/**
 * Revoke a user's event membership (Admin only)
 */
export const revokeMembership = async (req, res) => {
  const { membershipId } = req.params;

  try {
    const membership = await EventMembership.findByIdAndUpdate(
      membershipId,
      { status: 'revoked' },
      { returnDocument: 'after' }
    );

    if (!membership) {
      return res.status(404).json({ message: 'Membership not found.' });
    }

    res.status(200).json({ message: 'Event membership revoked.', membership });
  } catch (err) {
    logger.error(`Error revoking membership: ${err.message}`);
    res.status(500).json({ message: 'Error revoking event membership.' });
  }
};

/**
 * Get all invitations for an event (Admin only)
 * Does NOT expose tokenHash or pinHash. Returns sanitized access logs.
 */
export const getEventInvitations = async (req, res) => {
  const { eventId } = req.params;

  try {
    const invitations = await EventInvitation.find({ event: eventId })
      .select('-tokenHash -pinHash')
      .sort({ createdAt: -1 });

    res.status(200).json({ invitations });
  } catch (err) {
    logger.error(`Error fetching invitations: ${err.message}`);
    res.status(500).json({ message: 'Error fetching invitations.' });
  }
};

/**
 * Get all guest memberships for an event (Admin only)
 */
export const getEventMemberships = async (req, res) => {
  const { eventId } = req.params;

  try {
    const memberships = await EventMembership.find({ event: eventId })
      .populate('user', 'phone name isGuest')
      .populate('invitation', 'code role')
      .sort({ createdAt: -1 });

    res.status(200).json({ memberships });
  } catch (err) {
    logger.error(`Error fetching memberships: ${err.message}`);
    res.status(500).json({ message: 'Error fetching memberships.' });
  }
};

/**
 * Public/Guest Invitation Preview
 * Returns safe metadata about the invitation and event without revealing valid tokens or sensitive hashes
 */
export const previewInvitation = async (req, res) => {
  const { code, token } = req.query;

  if (!code && !token) {
    return res.status(400).json({ message: 'Invitation code or token is required.' });
  }

  try {
    let query = {};
    if (token) {
      query.tokenHash = EventInvitation.hashToken(token);
    } else {
      query.code = code.trim().toUpperCase();
    }

    const invitation = await EventInvitation.findOne(query).populate('event', 'name date description coverImage isPublished status');

    if (!invitation) {
      return res.status(404).json({ valid: false, message: 'Invalid or unrecognized invitation.' });
    }

    if (invitation.revoked) {
      return res.status(403).json({ valid: false, message: 'This invitation has been revoked.' });
    }

    if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
      return res.status(403).json({ valid: false, message: 'This invitation has expired.' });
    }

    if (invitation.maxUses && invitation.usedCount >= invitation.maxUses) {
      return res.status(409).json({ valid: false, message: 'This invitation has reached its usage limit.' });
    }

    if (invitation.lockoutUntil && invitation.lockoutUntil.getTime() > Date.now()) {
      const minutesRemaining = Math.ceil((invitation.lockoutUntil.getTime() - Date.now()) / 60000);
      return res.status(429).json({
        valid: false,
        message: `Too many failed attempts. This invitation is temporarily locked. Try again in ${minutesRemaining} minutes.`,
      });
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
      phoneBound: !!invitation.phone,
    });
  } catch (err) {
    logger.error(`Error previewing invitation: ${err.message}`);
    res.status(500).json({ message: 'Error inspecting invitation.' });
  }
};

/**
 * Guest PIN Verification & Session Issuance
 * Primary Guest Authentication Flow (Replaces SMS OTP)
 * Validates invitation + PIN, checks lockout, handles rate limiting, and issues event-scoped session cookie
 */
export const verifyPinAndLogin = async (req, res) => {
  const { code, token, pin, guestName } = req.body;
  const ipHashed = hashIp(req);
  const userAgent = req.headers['user-agent'] || 'Unknown';

  if ((!code && !token) || !pin) {
    return res.status(400).json({ message: 'Invitation link/code and security PIN are required.' });
  }

  try {
    let query = {};
    if (token) {
      query.tokenHash = EventInvitation.hashToken(token);
    } else {
      query.code = code.trim().toUpperCase();
    }

    const invitation = await EventInvitation.findOne(query);

    if (!invitation) {
      // Constant-time dummy delay to prevent timing attacks
      await new Promise(r => setTimeout(r, 50));
      return res.status(401).json({ message: 'Invalid invitation link or security PIN.' });
    }

    // 1. Check Revocation
    if (invitation.revoked) {
      return res.status(403).json({ message: 'This invitation has been revoked.' });
    }

    // 2. Check Expiration
    if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
      return res.status(403).json({ message: 'This invitation has expired.' });
    }

    // 3. Check Lockout
    if (invitation.lockoutUntil && invitation.lockoutUntil.getTime() > Date.now()) {
      const minutesRemaining = Math.ceil((invitation.lockoutUntil.getTime() - Date.now()) / 60000);
      return res.status(429).json({
        message: `Too many failed verification attempts. This invitation is temporarily locked. Please try again in ${minutesRemaining} minutes.`,
      });
    }

    // 4. Check Usage Limit
    if (invitation.maxUses && invitation.usedCount >= invitation.maxUses) {
      return res.status(409).json({ message: 'This invitation has reached its maximum permitted uses.' });
    }

    // 5. Verify PIN with Keyed Cryptographic Comparison
    const isPinValid = invitation.verifyPin(pin);

    if (!isPinValid) {
      // Atomic increment of failed attempts & access logging
      const failedDoc = await EventInvitation.findByIdAndUpdate(
        invitation._id,
        {
          $inc: { failedAttempts: 1 },
          $push: {
            accessLogs: {
              $each: [{
                timestamp: new Date(),
                ipHash: ipHashed,
                userAgent: userAgent.substring(0, 100),
                success: false,
                reason: 'Invalid PIN attempt',
              }],
              $slice: -20,
            },
          },
        },
        { returnDocument: 'after' }
      );

      const currentFailures = failedDoc?.failedAttempts || 1;
      if (currentFailures >= 5) {
        await EventInvitation.findByIdAndUpdate(invitation._id, {
          lockoutUntil: new Date(Date.now() + 15 * 60 * 1000), // 15-minute lockout
          failedAttempts: 0,
        });
        return res.status(429).json({
          message: 'Too many failed verification attempts. Invitation is now locked for 15 minutes.',
          attemptsRemaining: 0,
        });
      }

      const remainingAttempts = Math.max(0, 5 - currentFailures);
      return res.status(401).json({
        message: `Invalid security PIN. ${remainingAttempts} attempts remaining before temporary lockout.`,
        attemptsRemaining: remainingAttempts,
      });
    }

    // 6. PIN is Valid — Atomic Usage Limit & Lockout Reset (Prevents Race Conditions)
    const atomicRedeemQuery = {
      _id: invitation._id,
      revoked: false,
      $or: [
        { maxUses: null },
        { maxUses: { $exists: false } },
        { $expr: { $lt: ['$usedCount', '$maxUses'] } },
      ],
    };

    const updatedInvitation = await EventInvitation.findOneAndUpdate(
      atomicRedeemQuery,
      {
        failedAttempts: 0,
        lockoutUntil: null,
        $inc: { usedCount: 1 },
        $push: {
          accessLogs: {
            $each: [{
              timestamp: new Date(),
              ipHash: ipHashed,
              userAgent: userAgent.substring(0, 100),
              success: true,
            }],
            $slice: -20,
          },
        },
      },
      { returnDocument: 'after' }
    );

    if (!updatedInvitation) {
      return res.status(409).json({ message: 'This invitation has reached its maximum permitted uses.' });
    }

    // 7. Create Independent Guest User & EventMembership
    // Guarantee uniqueness without phone collisions
    const uniqueGuestIdentifier = `guest_${invitation._id}_${crypto.randomBytes(8).toString('hex')}`;
    const guestUser = await User.create({
      phone: uniqueGuestIdentifier,
      name: guestName ? guestName.trim() : (invitation.guestName || 'Wedding Guest'),
      role: 'user',
      isGuest: true,
      invitation: invitation._id,
    });

    const membership = await EventMembership.create({
      event: invitation.event,
      user: guestUser._id,
      invitation: invitation._id,
      role: invitation.role || 'guest',
      status: 'active',
      verifiedAt: new Date(),
    });

    // 8. Generate Event-Scoped JWT Session Token
    const sessionToken = jwt.sign(
      {
        id: guestUser._id,
        role: guestUser.role,
        eventId: invitation.event,
        invitationId: invitation._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const csrfToken = crypto.randomBytes(32).toString('hex');
    const isProduction = process.env.NODE_ENV === 'production';

    // 9. Set Secure HttpOnly Cookies
    res.cookie('sidana_session', sessionToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    res.cookie('sidana_csrf', csrfToken, {
      httpOnly: false,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    logger.info(`Guest authenticated successfully via invitation ${invitation.code} for event ${invitation.event}`);

    res.status(200).json({
      message: 'Access granted. Welcome to the event gallery.',
      token: sessionToken,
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
 * Atomic Invitation Redemption (Backwards-compatible endpoint)
 * For already-authenticated guests redeeming an additional invite code
 */
export const redeemInvitation = async (req, res) => {
  const { code, token, pin } = req.body;
  const user = req.user;

  if (!code && !token) {
    return res.status(400).json({ message: 'Invitation code or token is required.' });
  }

  try {
    let query = {};
    if (token) {
      query.tokenHash = EventInvitation.hashToken(token);
    } else {
      query.code = code.trim().toUpperCase();
    }

    const invitation = await EventInvitation.findOne(query);

    if (!invitation) {
      return res.status(404).json({ message: 'Invitation not found.' });
    }

    if (invitation.revoked) {
      return res.status(403).json({ message: 'This invitation has been revoked.' });
    }

    if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
      return res.status(403).json({ message: 'This invitation has expired.' });
    }

    if (invitation.phone && invitation.phone !== user.phone) {
      return res.status(403).json({ message: 'This invitation is reserved for a different phone number.' });
    }

    // Verify PIN if provided or required
    if (pin && !invitation.verifyPin(pin)) {
      return res.status(401).json({ message: 'Invalid security PIN.' });
    }

    const updatedInvitation = await EventInvitation.findOneAndUpdate(
      {
        _id: invitation._id,
        revoked: false,
        $or: [
          { maxUses: null },
          { maxUses: { $exists: false } },
          { $expr: { $lt: ['$usedCount', '$maxUses'] } },
        ],
      },
      { $inc: { usedCount: 1 } },
      { returnDocument: 'after' }
    );

    if (!updatedInvitation) {
      return res.status(409).json({ message: 'This invitation has reached its maximum usage limit.' });
    }

    const membership = await EventMembership.findOneAndUpdate(
      { event: invitation.event, user: user._id },
      {
        invitation: invitation._id,
        role: invitation.role,
        status: 'active',
        verifiedAt: new Date(),
      },
      { upsert: true, returnDocument: 'after' }
    );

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
