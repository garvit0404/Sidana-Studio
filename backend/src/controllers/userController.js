import fs from 'fs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import EventMembership from '../models/EventMembership.js';
import ConsentRecord from '../models/ConsentRecord.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import { getRecognitionProvider, getActiveEngineInfo } from '../services/recognition/index.js';
import { aggregateEmbeddings } from '../services/recognition/onnxProvider.js';
import { isValidEmbedding } from '../services/recognition/types.js';
import imageValidator from '../utils/imageValidator.js';
import { getMatchPolicy, matchGuestAgainstEvent } from '../services/photoAuthorizationService.js';
import logger from '../config/logger.js';

let activeSelfieScans = 0;
const MAX_CONCURRENT_SELFIE_SCANS = 1;

const unlinkQuietly = (filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    try { fs.unlinkSync(filePath); } catch {}
  }
};

const cleanupFiles = (paths) => {
  for (const p of paths) unlinkQuietly(p);
};

const uploadSelfie = async (req, res) => {
  const uploadedFiles = req.file
    ? [req.file]
    : [...(req.files?.selfie || []), ...(req.files?.selfies || [])];

  if (uploadedFiles.length === 0) {
    return res.status(400).json({ message: 'Selfie image is required' });
  }

  const filePaths = uploadedFiles.map((f) => f.path);
  const { eventId, consentGiven } = req.body || {};
  const multiFrameEnabled = process.env.ENABLE_MULTIFRAME_SELFIE === 'true';

  try {
    if (uploadedFiles.length > 1 && !multiFrameEnabled) {
      cleanupFiles(filePaths);
      return res.status(400).json({
        message: 'Multi-frame selfie scanning is currently disabled. Please submit a single selfie.',
        error: 'MULTIFRAME_DISABLED',
      });
    }

    // 1. Strict affirmative consent check BEFORE reading/processing any frame
    const isAffirmativeConsent = consentGiven === true || consentGiven === 'true';
    if (!isAffirmativeConsent) {
      cleanupFiles(filePaths);
      return res.status(400).json({
        message: 'Explicit affirmative biometric consent is required before processing facial verification data.',
      });
    }

    // 2. Enforce event membership when eventId is supplied (mandatory for guests)
    if (eventId) {
      if (!mongoose.Types.ObjectId.isValid(eventId)) {
        cleanupFiles(filePaths);
        return res.status(400).json({ message: 'Invalid Event ID format.' });
      }
      const event = await Event.findById(eventId).lean();
      if (!event) {
        cleanupFiles(filePaths);
        return res.status(404).json({ message: 'Event not found.' });
      }
      if (req.user.role !== 'admin') {
        if (!event.isPublished) {
          cleanupFiles(filePaths);
          return res.status(403).json({ message: 'This event gallery is not yet published.' });
        }
        const membership = await EventMembership.findOne({
          event: eventId,
          user: req.user._id,
          status: 'active',
        }).lean();
        if (!membership) {
          cleanupFiles(filePaths);
          return res.status(403).json({
            message: 'Access denied. You must be an active member of this event before enrolling a selfie.',
          });
        }
      }
    } else if (req.user.role !== 'admin') {
      cleanupFiles(filePaths);
      return res.status(400).json({ message: 'Event ID is required for guest selfie verification.' });
    }

    // 3. Validate every selfie frame's magic bytes, format, and decompression-bomb safety
    for (const fp of filePaths) {
      const validation = await imageValidator.validateImagePayload(fp, {
        maxFileSize: 10 * 1024 * 1024,
        removeOnFail: true,
      });
      if (!validation.valid) {
        cleanupFiles(filePaths);
        return res.status(400).json({
          message: `Invalid selfie image: ${validation.error}`,
        });
      }
    }

    // 4. Bounded selfie inference guard (prevents CPU pile-ups on 2 vCPU VPS)
    if (activeSelfieScans >= MAX_CONCURRENT_SELFIE_SCANS) {
      return res.status(429).json({
        message: 'Face scanner is busy processing another selfie. Please try again in a few seconds.',
        error: 'SCANNER_BUSY',
      });
    }

    const provider = getRecognitionProvider();
    if (!provider.isAvailable()) {
      return res.status(503).json({
        message: 'Face recognition engine is currently unavailable. Matching has been safely paused.',
        error: 'RECOGNITION_UNAVAILABLE',
      });
    }

    const scanStart = Date.now();
    activeSelfieScans++;
    const frameResults = [];
    let firstFailure = null;
    try {
      if (provider.id === 'python' && typeof provider.extractSelfieFrames === 'function') {
        const pyRes = await provider.extractSelfieFrames(filePaths);
        if (pyRes.success && isValidEmbedding(pyRes.embedding, provider.embeddingDim)) {
          frameResults.push({ ...pyRes, weight: 1, _preAggregated: true });
        } else {
          firstFailure = pyRes;
        }
      } else {
        for (const fp of filePaths) {
          const resFrame = await provider.extractSingleFace(fp);
          if (resFrame.success && isValidEmbedding(resFrame.embedding, provider.embeddingDim)) {
            const sharpness = Number(resFrame.quality?.sharpness) || 1;
            const weight = (Number(resFrame.confidence) || 0.8) * Math.min(2, Math.max(0.5, sharpness / 25));
            frameResults.push({ ...resFrame, weight });
          } else if (!firstFailure) {
            firstFailure = resFrame;
          }
        }
      }
    } catch (engineErr) {
      logger.error(`Recognition engine (${provider.id}) failed during selfie processing: ${engineErr.message}`);
      return res.status(503).json({
        message: 'Face recognition engine failed to initialize. Guest matching is temporarily disabled for safety.',
        error: 'RECOGNITION_UNAVAILABLE',
      });
    } finally {
      activeSelfieScans = Math.max(0, activeSelfieScans - 1);
    }
    const scanLatencyMs = Date.now() - scanStart;

    if (frameResults.length === 0) {
      const fail = firstFailure || {
        message: 'No usable face detected. Please retake your selfie in clear lighting.',
        error: 'NO_FACE_DETECTED',
      };
      return res.status(400).json({
        message: fail.message,
        error: fail.error,
        quality: fail.quality,
      });
    }

    let finalEmbedding = frameResults[0].embedding;
    let finalConfidence = frameResults[0].confidence;
    let framesAccepted = frameResults[0]._preAggregated ? (frameResults[0].framesAccepted || 1) : 1;
    let framesRejectedConsistency = frameResults[0]._preAggregated ? (frameResults[0].framesRejectedConsistency || 0) : 0;

    if (!frameResults[0]._preAggregated && frameResults.length > 1 && provider.id === 'onnx') {
      const agg = aggregateEmbeddings(
        frameResults.map((f) => f.embedding),
        frameResults.map((f) => f.weight),
        { minPairwiseCosine: 0.45 }
      );
      if (!agg.embedding) {
        return res.status(400).json({
          message: 'Could not extract a consistent facial descriptor across frames. Please hold steady and retake.',
          error: 'INVALID_DESCRIPTOR',
        });
      }
      if (agg.acceptedIndices.length < 2 && agg.rejectedIndices.length > 0) {
        return res.status(400).json({
          message: 'Selfie burst frames did not consistently show the same face. Please hold steady with only yourself in view.',
          error: 'INCONSISTENT_BURST_FRAMES',
        });
      }
      finalEmbedding = agg.embedding;
      framesAccepted = agg.acceptedIndices.length;
      framesRejectedConsistency = agg.rejectedIndices.length;
      finalConfidence =
        Math.round(
          (agg.acceptedIndices.reduce((acc, idx) => acc + (frameResults[idx].confidence || 0), 0) / framesAccepted) *
            1000
        ) / 1000;
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!isValidEmbedding(finalEmbedding, provider.embeddingDim)) {
      return res.status(400).json({
        message: 'Could not extract a valid facial descriptor. Please retake your selfie in clear lighting.',
        error: 'INVALID_DESCRIPTOR',
      });
    }
    const now = new Date();
    const expiryDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // Strict 30-day retention

    user.faceEmbedding = finalEmbedding;
    user.faceEmbeddingModelVersion = provider.modelVersion;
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
            selfieEmbedding: finalEmbedding,
            modelVersion: provider.modelVersion,
            normMode: 'l2_unit',
            status: 'active',
            expiresAt: expiryDate,
            matchedPhotoIds: [],
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
    }

    logger.info(
      `Biometric embedding enrolled for user ${user._id} (engine=${provider.id}, modelVersion=${provider.modelVersion}, frames=${framesAccepted}/${uploadedFiles.length}, rejectedConsistency=${framesRejectedConsistency}, latency=${scanLatencyMs}ms)`
    );

    res.status(200).json({
      message: 'Selfie processed and biometric embedding enrolled with 30-day retention',
      hasFace: true,
      expiresAt: expiryDate,
      scanLatencyMs,
      confidence: finalConfidence,
      engine: provider.id,
      modelVersion: provider.modelVersion,
      multiFrameUsed: framesAccepted > 1,
      framesReceived: uploadedFiles.length,
      framesAccepted,
    });
  } catch (error) {
    logger.error(`Error processing selfie: ${error.message}`);
    res.status(500).json({ message: 'Error processing selfie' });
  } finally {
    // Always delete ALL temporary selfie frame files from disk promptly (zero raw frame retention)
    cleanupFiles(filePaths);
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

    const policy = getMatchPolicy();
    const user = await User.findById(req.user._id).select('faceEmbedding faceEmbeddingModelVersion faceEmbeddingExpiry');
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
      if (matchSession.modelVersion && matchSession.modelVersion !== policy.modelVersion) {
        return res.status(403).json({
          message: 'Recognition model has been updated. Please capture a fresh selfie to continue.',
          error: 'MODEL_VERSION_MISMATCH',
        });
      }
      if ((policy.engine === 'onnx' || policy.engine === 'python') && matchSession.modelVersion !== policy.modelVersion) {
        return res.status(403).json({
          message: 'A fresh selfie scan is required for the active recognition engine.',
          error: 'MODEL_VERSION_MISMATCH',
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
      if ((policy.engine === 'onnx' || policy.engine === 'python') && user.faceEmbeddingModelVersion !== policy.modelVersion) {
        return res.status(403).json({
          message: 'A fresh selfie scan is required for the active recognition engine.',
          error: 'MODEL_VERSION_MISMATCH',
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

    const matchStart = Date.now();
    const isDev = process.env.NODE_ENV !== 'production';
    const { matchedPhotoIds, evaluatedPhotos, decisions } = await matchGuestAgainstEvent({
      eventId,
      guestEmbedding,
      threshold: policy.threshold,
      returnDiagnostics: isDev,
    });
    const matchLatencyMs = Date.now() - matchStart;

    const photos = await Photo.find({
      _id: { $in: matchedPhotoIds },
      event: eventId,
      isDeleted: { $ne: true },
    })
      .select('_id event folder displayName')
      .populate('folder', 'name')
      .lean();

    const matchedPhotos = photos.map((photo) => ({
      id: photo._id,
      thumbnail: `/api/media/events/${photo.event}/photos/${photo._id}/thumbnail`,
      preview: `/api/media/events/${photo.event}/photos/${photo._id}/preview`,
      downloadUrl: `/api/media/events/${photo.event}/photos/${photo._id}/original`,
      eventId: photo.event,
      folderId: photo.folder?._id || null,
      folderName: photo.folder?.name || null,
      displayName: photo.displayName || null,
    }));

    // Persist matched IDs without extending existing expiry
    if (activeExpiry && activeExpiry.getTime() > Date.now()) {
      await GuestMatchSession.findOneAndUpdate(
        { user: user._id, event: eventId },
        {
          $set: {
            matchedPhotoIds,
            selfieEmbedding: guestEmbedding,
            modelVersion: policy.modelVersion,
            normMode: 'l2_unit',
            status: 'active',
            expiresAt: activeExpiry,
          },
        },
        { upsert: true }
      );
    }

    logger.info(
      `Matching complete for event ${eventId} (engine=${policy.engine}, threshold=${policy.threshold}, evaluated=${evaluatedPhotos}, aiMatchedUnique=${matchedPhotoIds.length}, dbFound=${photos.length}, returned=${matchedPhotos.length}, latency=${matchLatencyMs}ms).`
    );

    res.status(200).json({
      status: 'ready',
      count: matchedPhotos.length,
      aiMatchedCount: matchedPhotoIds.length,
      photos: matchedPhotos,
      eventId,
      ...(isDev
        ? {
            diagnostics: {
              engine: policy.engine,
              modelVersion: policy.modelVersion,
              threshold: policy.threshold,
              matchLatencyMs,
              evaluatedPhotos,
              decisions,
            },
          }
        : {}),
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
    user.faceEmbeddingModelVersion = undefined;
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
    const engineInfo = getActiveEngineInfo();
    const user = await User.findById(req.user._id).select('faceEmbedding faceEmbeddingModelVersion faceEmbeddingConsentDate faceEmbeddingExpiry');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const hasEmbedding = !!(user.faceEmbedding && user.faceEmbedding.length > 0);
    const isExpired = user.faceEmbeddingExpiry ? user.faceEmbeddingExpiry.getTime() <= Date.now() : true;
    const isCompatibleModel =
      engineInfo.engine === 'onnx' || engineInfo.engine === 'python'
        ? user.faceEmbeddingModelVersion === engineInfo.modelVersion
        : !user.faceEmbeddingModelVersion || user.faceEmbeddingModelVersion === engineInfo.modelVersion;
    const isValid = hasEmbedding && !isExpired && isCompatibleModel;

    const daysRemaining =
      isValid && user.faceEmbeddingExpiry
        ? Math.max(0, Math.ceil((user.faceEmbeddingExpiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
        : 0;

    res.status(200).json({
      hasFace: isValid,
      modelMismatch: hasEmbedding && !isExpired && !isCompatibleModel,
      engine: engineInfo.engine,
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
