import fs from 'fs';
import path from 'path';
import { authorizePhotoAccess, AuthorizationError } from '../services/photoAuthorizationService.js';
import storageService from '../services/storageService.js';
import logger from '../config/logger.js';

const getImageContentType = (filePath) => {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
};

const sendPrivateImage = (res, resolvedPath) => {
  res.setHeader('Content-Type', getImageContentType(resolvedPath));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const stream = fs.createReadStream(resolvedPath);
  stream.on('error', (err) => {
    logger.error(`Error streaming private image: ${err.message}`);
    if (!res.headersSent) {
      res.status(500).json({ message: 'Error delivering image.' });
    } else {
      res.destroy(err);
    }
  });
  stream.pipe(res);
};

/**
 * Deliver private thumbnail
 * Enforces: authenticated session, active membership, event containment, matched photo, AND canonical storage path.
 */
export const getThumbnail = async (req, res) => {
  try {
    const { eventId, photoId } = req.params;
    const { photo } = await authorizePhotoAccess({
      photoId,
      eventId,
      user: req.user,
      requireMatch: true,
    });

    const target = photo.thumbnailKey || photo.thumbnailPath;
    const filePath = storageService.resolveStoredPath(target);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Thumbnail not available.' });
    }

    sendPrivateImage(res, filePath);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error(`Error serving private thumbnail: ${err.message}`);
    res.status(403).json({ message: 'Unable to access requested photograph.' });
  }
};

/**
 * Deliver private preview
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

    const target = photo.previewKey || photo.previewPath;
    const filePath = storageService.resolveStoredPath(target);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Preview not available.' });
    }

    sendPrivateImage(res, filePath);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error(`Error serving private preview: ${err.message}`);
    res.status(403).json({ message: 'Unable to access requested photograph.' });
  }
};

/**
 * Deliver master original photograph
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

    // If a download grant token was supplied, verify it matches photo/user/event
    if (req.query.grant) {
      const verified = storageService.verifyDownloadGrant(String(req.query.grant));
      if (
        !verified ||
        verified.photoId !== photoId.toString() ||
        verified.userId !== req.user._id.toString() ||
        verified.eventId !== eventId.toString()
      ) {
        return res.status(403).json({ message: 'Invalid or expired download grant.' });
      }
    }

    const target = photo.storageKey || photo.originalPath;
    const filePath = storageService.resolveStoredPath(target);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Original master file not found.' });
    }

    const ext = path.extname(filePath).toLowerCase() || '.jpg';
    const downloadName = `sidana-${photo._id}${ext}`;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(filePath, downloadName);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    logger.error(`Error serving master original: ${err.message}`);
    res.status(403).json({ message: 'Unable to access requested photograph.' });
  }
};

/**
 * Generate short-lived HMAC download grant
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
