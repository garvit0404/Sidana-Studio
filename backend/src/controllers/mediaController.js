import path from 'path';
import fs from 'fs';
import { authorizePhotoAccess, AuthorizationError } from '../services/photoAuthorizationService.js';
import storageService from '../services/storageService.js';
import logger from '../config/logger.js';

/**
 * Deliver private thumbnail
 * Enforces: Authenticated session, active event membership, and strict event containment (no cross-event IDOR)
 */
export const getThumbnail = async (req, res) => {
  try {
    const { eventId, photoId } = req.params;
    const { photo } = await authorizePhotoAccess({
      photoId,
      eventId,
      user: req.user,
      requireMatch: false,
    });

    const filePath = path.resolve(photo.thumbnailPath);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Thumbnail not available.' });
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error(`Error serving private thumbnail: ${err.message}`);
    res.status(500).json({ message: 'Error delivering thumbnail.' });
  }
};

/**
 * Deliver private preview
 * Enforces: Authenticated session, active event membership, strict event containment, and photo-match authorization
 */
export const getPreview = async (req, res) => {
  try {
    const { eventId, photoId } = req.params;
    const { photo } = await authorizePhotoAccess({
      photoId,
      eventId,
      user: req.user,
      requireMatch: true,
    });

    const filePath = path.resolve(photo.previewPath);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Preview not available.' });
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error(`Error serving private preview: ${err.message}`);
    res.status(500).json({ message: 'Error delivering preview.' });
  }
};

/**
 * Deliver master original photograph
 * Enforces: Authenticated session, active event membership, strict event containment, and fresh photo-match authorization
 */
export const getOriginal = async (req, res) => {
  try {
    const { eventId, photoId } = req.params;
    const { photo } = await authorizePhotoAccess({
      photoId,
      eventId,
      user: req.user,
      requireMatch: true,
    });

    const filePath = path.resolve(photo.originalPath);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Original master file not found.' });
    }

    const filename = path.basename(filePath);
    res.download(filePath, filename);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error(`Error serving master original: ${err.message}`);
    res.status(500).json({ message: 'Error delivering original photograph.' });
  }
};

/**
 * Generate short-lived download grant for client-side download triggers
 */
export const createDownloadGrant = async (req, res) => {
  try {
    const { photoId, eventId } = req.params;
    const { photo } = await authorizePhotoAccess({
      photoId,
      eventId,
      user: req.user,
      requireMatch: true,
    });

    const grant = await storageService.generateDownloadGrant(photo._id, req.user._id, eventId, 300);
    res.status(200).json(grant);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error(`Error generating download grant: ${err.message}`);
    res.status(500).json({ message: 'Error generating download grant.' });
  }
};

export default {
  getThumbnail,
  getPreview,
  getOriginal,
  createDownloadGrant,
};
