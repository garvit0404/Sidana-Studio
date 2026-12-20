import fs from 'fs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import EventMembership from '../models/EventMembership.js';
import ConsentRecord from '../models/ConsentRecord.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import faceService from '../services/faceService.js';
import imageValidator from '../utils/imageValidator.js';
import { getMatchThreshold } from '../services/photoAuthorizationService.js';
import logger from '../config/logger.js';

const unlinkQuietly = (filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    try { fs.unlinkSync(filePath); } catch {}
  }
};

const uploadSelfie = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Selfie image is required' });
  }

  const { eventId, consentGiven } = req.body || {};
  const filePath = req.file.path;

  try {
    // 1. Strict affirmative consent check BEFORE reading/processing image
    const isAffirmativeConsent = consentGiven === true || consentGiven === 'true';
    if (!isAffirmativeConsent) {
      unlinkQuietly(filePath);
      return res.status(400).json({
        message: 'Explicit affirmative biometric consent is required before processing facial verification data.',
      });
    }

    // 2. Enforce event membership when eventId is supplied (mandatory for guests)
    if (eventId) {
      if (!mongoose.Types.ObjectId.isValid(eventId)) {
        unlinkQuietly(filePath);
        return res.status(400).json({ message: 'Invalid Event ID format.' });
      }
      const event = await Event.findById(eventId).lean();
      if (!event) {
        unlinkQuietly(filePath);
        return res.status(404).json({ message: 'Event not found.' });
      }
      if (req.user.role !== 'admin') {
        if (!event.isPublished) {
          unlinkQuietly(filePath);
          return res.status(403).json({ message: 'This event gallery is not yet published.' });
        }
        const membership = await EventMembership.findOne({
          event: eventId,
          user: req.user._id,
          status: 'active',
        }).lean();
        if (!membership) {
          unlinkQuietly(filePath);
          return res.status(403).json({
            message: 'Access denied. You must be an active member of this event before enrolling a selfie.',
          });
        }
      }
    } else if (req.user.role !== 'admin') {
      unlinkQuietly(filePath);
      return res.status(400).json({ message: 'Event ID is required for guest selfie verification.' });
    }

    // 3. Validate selfie magic bytes, format, and decompression-bomb safety
    const validation = await imageValidator.validateImagePayload(filePath, {
      maxFileSize: 10 * 1024 * 1024,
      removeOnFail: true,
    });
    if (!validation.valid) {
      return res.status(400).json({
        message: `Invalid selfie image: ${validation.error}`,
      });
    }

    // 4. Extract single clear face descriptor
    const faceResult = await faceService.extractSingleFace(filePath);

    if (!faceResult.success) {
      return res.status(400).json({
        message: faceResult.message,
        error: faceResult.error,
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const embedding = faceResult.embedding;
    const now = new Date();
    const expiryDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // Strict 30-day retention

    user.faceEmbedding = embedding;
    user.faceEmbeddingConsentDate = now;
    user.faceEmbeddingExpiry = expiryDate;
    await user.save();

    await ConsentRecord.create({
      user: user._id,
      event: eventId || null,
      consentGiven: true,
      consentType: 'biometric_face_matching',
      policyVersion: 'v1.0',
      ipAddress: req.ip,
      userAgent: (req.headers['user-agent'] || '').slice(0, 200),
      consentDate: now,
      expiresAt: expiryDate,
    });

    if (eventId) {
      await GuestMatchSession.findOneAndUpdate(
        { user: user._id, event: eventId },
        {
          $set: {
            selfieEmbedding: embedding,
            status: 'active',
            expiresAt: expiryDate,
            matchedPhotoIds: [],
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
    }

    logger.info(`Biometric embedding enrolled for user ${user._id} with 30-day expiry (${expiryDate.toISOString()})`);

    res.status(200).json({
      message: 'Selfie processed and biometric embedding enrolled with 30-day retention',
      hasFace: true,
      expiresAt: expiryDate,
    });
  } catch (error) {
    logger.error(`Error processing selfie: ${error.message}`);
    res.status(500).json({ message: 'Error processing selfie' });
  } finally {
    // Always delete temporary selfie file from disk promptly
    unlinkQuietly(filePath);
  }
};

const getMyPhotos = async (req, res) => {
  const eventId = req.query.eventId || req.params.eventId;

  if (!eventId) {
    return res.status(400).json({
      message: 'Event ID is mandatory. Unscoped photo matching across the entire database is strictly prohibited.',
    });
  }
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  try {
    const event = await Event.findById(eventId).lean();
    if (!event) {
      return res.status(404).json({ message: 'Event not found.' });
    }

    if (req.user.role === 'admin') {
      if (event.studioAdmin && event.studioAdmin.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Access denied. You do not own this event.' });
      }
    } else {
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
      }).lean();

      if (!membership) {
        return res.status(403).json({
          message: 'Access denied. You do not have an active invitation or membership for this event.',
        });
      }
    }

    const user = await User.findById(req.user._id).select('faceEmbedding faceEmbeddingExpiry');
    let guestEmbedding = null;
    let activeExpiry = user?.faceEmbeddingExpiry || null;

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
      activeExpiry = matchSession.expiresAt;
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

    if (event.status === 'processing') {
      logger.info(`Event ${eventId} is still processing. Skipping match.`);
      return res.status(200).json({
        message: 'Processing in progress',
        status: 'processing',
        retry: true,
        photos: [],
      });
    }

    const threshold = getMatchThreshold();
    const matchedPhotoIdsSet = new Set();
    const indexedPhotoIdsSet = new Set();

    // Stream normalized PhotoFace embeddings with bounded cursor batching (prevents loading 20k+ vectors into RAM)
    const faceCursor = PhotoFace.find({ event: eventId })
      .select('photo embedding')
      .lean()
      .cursor({ batchSize: 500 });

    for await (const face of faceCursor) {
      const pid = face.photo.toString();
      indexedPhotoIdsSet.add(pid);
      if (
        !matchedPhotoIdsSet.has(pid) &&
        face.embedding &&
        faceService.computeSimilarity(guestEmbedding, face.embedding) >= threshold
      ) {
        matchedPhotoIdsSet.add(pid);
      }
    }

    // Safely include any legacy photos not yet migrated to PhotoFace (prevents partial-migration loss)
    const legacyCursor = Photo.find({ event: eventId, 'faces.0': { $exists: true } })
      .select('_id faces')
      .lean()
      .cursor({ batchSize: 200 });

    for await (const photo of legacyCursor) {
      const pid = photo._id.toString();
      if (indexedPhotoIdsSet.has(pid) || matchedPhotoIdsSet.has(pid)) continue;
      for (const face of photo.faces || []) {
        if (face.embedding && faceService.computeSimilarity(guestEmbedding, face.embedding) >= threshold) {
          matchedPhotoIdsSet.add(pid);
          break;
        }
      }
    }

    const matchedPhotoIds = Array.from(matchedPhotoIdsSet);
    const photos = await Photo.find({
      _id: { $in: matchedPhotoIds },
      event: eventId,
    }).select('_id event').lean();

    const matchedPhotos = photos.map((photo) => ({
      id: photo._id,
      thumbnail: `/api/media/events/${photo.event}/photos/${photo._id}/thumbnail`,
      preview: `/api/media/events/${photo.event}/photos/${photo._id}/preview`,
      downloadUrl: `/api/media/events/${photo.event}/photos/${photo._id}/original`,
      eventId: photo.event,
    }));

    // Persist matched IDs without extending existing expiry
    if (activeExpiry && activeExpiry.getTime() > Date.now()) {
      await GuestMatchSession.findOneAndUpdate(
        { user: user._id, event: eventId },
        {
          $set: {
            matchedPhotoIds,
            selfieEmbedding: guestEmbedding,
            status: 'active',
            expiresAt: activeExpiry,
          },
        },
        { upsert: true }
      );
    }

    logger.info(`Matching complete for event ${eventId}. Found ${matchedPhotos.length} matches.`);

    res.status(200).json({
      status: 'ready',
      count: matchedPhotos.length,
      photos: matchedPhotos,
      eventId,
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

    user.faceEmbedding = undefined;
    user.faceEmbeddingConsentDate = undefined;
    user.faceEmbeddingExpiry = undefined;
    await user.save();

    await ConsentRecord.updateMany(
      { user: user._id, revoked: false },
      { $set: { revoked: true, revokedAt: new Date() } }
    );

    await GuestMatchSession.deleteMany({ user: user._id });

    logger.info(`Biometric data and consent successfully revoked for user ${user._id}`);

    res.status(200).json({
      message: 'Biometric data successfully deleted and consent revoked.',
    });
  } catch (error) {
    logger.error(`Error revoking biometric consent: ${error.message}`);
    res.status(500).json({ message: 'Error revoking biometric consent' });
  }
};

const getGuestEvents = async (req, res) => {
  try {
    const memberships = await EventMembership.find({
      user: req.user._id,
      status: 'active',
    }).populate('event', 'name date description coverImage isPublished status photoCount');

    const events = memberships
      .filter((m) => m.event)
      .map((m) => ({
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

const getBiometricStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('faceEmbedding faceEmbeddingConsentDate faceEmbeddingExpiry');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const hasEmbedding = !!(user.faceEmbedding && user.faceEmbedding.length > 0);
    const isExpired = user.faceEmbeddingExpiry ? user.faceEmbeddingExpiry.getTime() <= Date.now() : true;
    const isValid = hasEmbedding && !isExpired;

    const daysRemaining =
      isValid && user.faceEmbeddingExpiry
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
