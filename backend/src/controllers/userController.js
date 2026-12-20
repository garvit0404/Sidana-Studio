import User from '../models/User.js';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import EventMembership from '../models/EventMembership.js';
import ConsentRecord from '../models/ConsentRecord.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import faceService from '../services/faceService.js';
import logger from '../config/logger.js';
import fs from 'fs';

const uploadSelfie = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Selfie image is required' });
  }

  const { eventId, consentGiven } = req.body;
  const filePath = req.file.path;

  // STRICT AFFIRMATIVE CONSENT CHECK (Biometric Privacy P0)
  // Require explicit affirmative consent before selfie processing, face embedding generation, storage, or matching.
  const isAffirmativeConsent = consentGiven === true || consentGiven === 'true';
  if (!isAffirmativeConsent) {
    if (req.file && fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch {}
    }
    return res.status(400).json({ 
      message: 'Explicit affirmative biometric consent is required before processing facial verification data.',
    });
  }

  try {
    const faceResult = await faceService.extractSingleFace(filePath);
    
    // Promptly delete temporary uploaded selfie file to ensure biometric privacy
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (err) {
        logger.warn(`Failed to clean up temporary selfie file: ${err.message}`);
      }
    }

    if (!faceResult.success) {
      return res.status(400).json({ 
        message: faceResult.message,
        error: faceResult.error,
        details: faceResult,
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const embedding = faceResult.embedding;
    const now = new Date();
    const expiryDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // Strict 30-day retention

    // Update user embedding with explicit 30-day retention timestamp
    user.faceEmbedding = embedding;
    user.faceEmbeddingConsentDate = now;
    user.faceEmbeddingExpiry = expiryDate;
    await user.save();

    // Create persistent ConsentRecord reflecting genuine affirmative consent
    await ConsentRecord.create({
      user: user._id,
      event: eventId || null,
      consentGiven: true,
      consentType: 'biometric_face_matching',
      policyVersion: 'v1.0',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] || '',
      consentDate: now,
      expiresAt: expiryDate,
    });

    // If eventId provided, create/update active GuestMatchSession
    if (eventId) {
      await GuestMatchSession.findOneAndUpdate(
        { user: user._id, event: eventId },
        {
          selfieEmbedding: embedding,
          status: 'active',
          expiresAt: expiryDate,
        },
        { upsert: true, new: true }
      );
    }

    logger.info(`Biometric embedding enrolled for user ${user._id} with 30-day expiry (${expiryDate.toISOString()})`);

    res.status(200).json({
      message: 'Selfie processed and biometric embedding enrolled with 30-day retention',
      hasFace: true,
      expiresAt: expiryDate,
    });
  } catch (error) {
    if (req.file && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch {}
    }
    logger.error(`Error processing selfie: ${error.message}`);
    res.status(500).json({ message: 'Error processing selfie' });
  }
};

const getMyPhotos = async (req, res) => {
  const eventId = req.query.eventId || req.params.eventId;

  // Strict enforcement: eventId is mandatory to prevent cross-event dumps
  if (!eventId) {
    return res.status(400).json({ 
      message: 'Event ID is mandatory. Unscoped photo matching across the entire database is strictly prohibited.' 
    });
  }

  // 1. Mandatory Event Existence & Publication Gate
  const event = await Event.findById(eventId);
  if (!event) {
    return res.status(404).json({ message: 'Event not found.' });
  }

  // Publication Gate: Non-admin guests cannot view unpublished events
  if (req.user.role !== 'admin' && !event.isPublished) {
    return res.status(403).json({
      message: 'This event gallery is currently being curated and has not yet been published.',
      status: event.status,
    });
  }

  // 2. Mandatory Event Membership Verification
  if (req.user.role !== 'admin') {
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
  }

  // 2. Retrieve user biometric embedding and verify 30-day retention
  const user = await User.findById(req.user._id);
  let guestEmbedding = null;

  // Check event-scoped GuestMatchSession first
  const matchSession = await GuestMatchSession.findOne({
    user: req.user._id,
    event: eventId,
    status: 'active',
  });

  if (matchSession && matchSession.selfieEmbedding && matchSession.selfieEmbedding.length > 0) {
    if (matchSession.expiresAt && matchSession.expiresAt.getTime() <= Date.now()) {
      return res.status(403).json({
        message: 'Your biometric session has expired (30-day limit). Please provide fresh consent and verification.',
      });
    }
    guestEmbedding = matchSession.selfieEmbedding;
  } else if (user && user.faceEmbedding && user.faceEmbedding.length > 0) {
    if (user.faceEmbeddingExpiry && user.faceEmbeddingExpiry.getTime() <= Date.now()) {
      return res.status(403).json({
        message: 'Your biometric consent has expired after 30 days. Please provide fresh consent and upload a new portrait.',
      });
    }
    guestEmbedding = user.faceEmbedding;
  }

  if (!guestEmbedding || guestEmbedding.length === 0) {
    return res.status(400).json({ message: 'Please upload a verification selfie first to find your photos.' });
  }

  try {
    if (event.status === 'processing') {
      logger.info(`Event ${eventId} is still processing. Skipping match.`);
      return res.status(200).json({
        message: 'Processing in progress',
        status: 'processing',
        retry: true,
        photos: []
      });
    }

    // 4. Server-calibrated threshold ONLY
    const THRESHOLD = parseFloat(process.env.MATCH_THRESHOLD) || 0.7;

    const matchedPhotoIdsSet = new Set();

    // 5. Query normalized PhotoFace collection first
    const photoFaces = await PhotoFace.find({ event: eventId });

    if (photoFaces.length > 0) {
      for (const face of photoFaces) {
        if (face.embedding && faceService.computeSimilarity(guestEmbedding, face.embedding) >= THRESHOLD) {
          matchedPhotoIdsSet.add(face.photo.toString());
        }
      }
    } else {
      // Fallback to Photo collection for legacy non-migrated records
      const photos = await Photo.find({ event: eventId }).select('faces');
      for (const photo of photos) {
        if (photo.faces && photo.faces.length > 0) {
          for (const face of photo.faces) {
            if (face.embedding && faceService.computeSimilarity(guestEmbedding, face.embedding) >= THRESHOLD) {
              matchedPhotoIdsSet.add(photo._id.toString());
              break;
            }
          }
        }
      }
    }

    // 6. Retrieve photo documents for matched IDs
    const matchedPhotoIds = Array.from(matchedPhotoIdsSet);
    const photos = await Photo.find({
      _id: { $in: matchedPhotoIds },
      event: eventId,
    }).select('thumbnailPath previewPath event');

    // Format safe private media delivery endpoints
    const matchedPhotos = photos.map(photo => ({
      id: photo._id,
      thumbnail: `/api/media/events/${photo.event}/photos/${photo._id}/thumbnail`,
      preview: `/api/media/events/${photo.event}/photos/${photo._id}/preview`,
      downloadUrl: `/api/media/events/${photo.event}/photos/${photo._id}/original`,
      eventId: photo.event,
    }));

    // Cache matched IDs in GuestMatchSession
    await GuestMatchSession.findOneAndUpdate(
      { user: user._id, event: eventId },
      {
        matchedPhotoIds,
        selfieEmbedding: guestEmbedding,
        status: 'active',
        expiresAt: user.faceEmbeddingExpiry || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
      { upsert: true }
    );

    logger.info(`Matching complete for event ${eventId}. Found ${matchedPhotos.length} matches.`);

    res.status(200).json({
      status: 'ready',
      count: matchedPhotos.length,
      photos: matchedPhotos,
      eventId: eventId,
    });
  } catch (error) {
    logger.error(`Error matching photos: ${error.message}`);
    res.status(500).json({ message: 'Error fetching your photos' });
  }
};

const revokeBiometricConsent = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Immediately purge biometric embedding from user record
    user.faceEmbedding = undefined;
    user.faceEmbeddingConsentDate = undefined;
    user.faceEmbeddingExpiry = undefined;
    await user.save();

    // Revoke all active consent records for this user
    await ConsentRecord.updateMany(
      { user: user._id, revoked: false },
      { $set: { revoked: true, revokedAt: new Date() } }
    );

    // Delete all active guest match sessions
    await GuestMatchSession.deleteMany({ user: user._id });

    logger.info(`Biometric data and consent successfully revoked for user ${user._id}`);

    res.status(200).json({
      message: 'Biometric data successfully deleted and consent revoked.'
    });
  } catch (error) {
    logger.error(`Error revoking biometric consent: ${error.message}`);
    res.status(500).json({ message: 'Error revoking biometric consent' });
  }
};

/**
 * Get events where the authenticated guest has active membership
 * GET /api/user/events
 */
const getGuestEvents = async (req, res) => {
  try {
    const memberships = await EventMembership.find({
      user: req.user._id,
      status: 'active',
    }).populate('event', 'name date description coverImage isPublished status photoCount');

    const events = memberships
      .filter(m => m.event)
      .map(m => ({
        membershipId: m._id,
        role: m.role,
        verifiedAt: m.verifiedAt,
        event: m.event,
      }));

    res.status(200).json({ events });
  } catch (error) {
    logger.error(`Error fetching guest events: ${error.message}`);
    res.status(500).json({ message: 'Error fetching your events.' });
  }
};

/**
 * Get guest biometric consent and enrollment status
 * GET /api/user/biometrics/status
 */
const getBiometricStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('faceEmbedding faceEmbeddingConsentDate faceEmbeddingExpiry');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const hasEmbedding = !!(user.faceEmbedding && user.faceEmbedding.length > 0);
    const isExpired = user.faceEmbeddingExpiry ? user.faceEmbeddingExpiry.getTime() <= Date.now() : true;
    const isValid = hasEmbedding && !isExpired;

    const daysRemaining = isValid && user.faceEmbeddingExpiry
      ? Math.max(0, Math.ceil((user.faceEmbeddingExpiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
      : 0;

    res.status(200).json({
      hasFace: isValid,
      consentDate: user.faceEmbeddingConsentDate || null,
      expiryDate: user.faceEmbeddingExpiry || null,
      daysRemaining,
      isExpired: hasEmbedding && isExpired,
    });
  } catch (error) {
    logger.error(`Error checking biometric status: ${error.message}`);
    res.status(500).json({ message: 'Error checking biometric status.' });
  }
};

export default {
  uploadSelfie,
  getMyPhotos,
  revokeBiometricConsent,
  getGuestEvents,
  getBiometricStatus,
};
