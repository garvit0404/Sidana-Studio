import path from 'path';
import fs from 'fs';
import mongoose from 'mongoose';
import { ZipArchive } from 'archiver';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import EventMembership from '../models/EventMembership.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import User from '../models/User.js';
import logger from '../config/logger.js';
import faceService from '../services/faceService.js';
import storageService from '../services/storageService.js';
import {
  authorizePhotoAccess,
  AuthorizationError,
  getMatchThreshold,
} from '../services/photoAuthorizationService.js';

const MAX_CONCURRENT_BULK_DOWNLOADS = parseInt(process.env.DOWNLOAD_BULK_MAX_CONCURRENT || '2', 10);
let activeBulkDownloads = 0;

const downloadSingle = async (req, res) => {
  const { photoId } = req.params;
  const eventId = req.query.eventId;

  try {
    const { photo } = await authorizePhotoAccess({
      photoId,
      eventId,
      user: req.user,
      requireMatch: true,
    });

    const target = photo.storageKey || photo.originalPath;
    const filePath = storageService.resolveStoredPath(target);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Original master file not found on server storage.' });
    }

    const ext = path.extname(filePath).toLowerCase() || '.jpg';
    const downloadName = `sidana-${photo._id}${ext}`;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(filePath, downloadName);
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    logger.error(`Error downloading photo ${photoId}: ${error.message}`);
    res.status(500).json({ message: 'Error downloading photograph.' });
  }
};

const downloadBulk = async (req, res) => {
  const { eventId } = req.params;
  const user = req.user;

  if (!eventId || !mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  if (activeBulkDownloads >= MAX_CONCURRENT_BULK_DOWNLOADS) {
    return res.status(503).json({
      message: 'Bulk download service is temporarily busy. Please try again in a moment.',
    });
  }

  activeBulkDownloads++;
  let archive = null;
  let released = false;
  const releaseSlot = () => {
    if (!released) {
      released = true;
      activeBulkDownloads = Math.max(0, activeBulkDownloads - 1);
    }
  };

  try {
    const event = await Event.findById(eventId);
    if (!event) {
      releaseSlot();
      return res.status(404).json({ message: 'Event not found.' });
    }

    if (user.role === 'admin') {
      if (event.studioAdmin && event.studioAdmin.toString() !== user._id.toString()) {
        releaseSlot();
        return res.status(403).json({ message: 'Access denied. You do not own this event.' });
      }
    } else {
      if (!event.isPublished) {
        releaseSlot();
        return res.status(403).json({
          message: 'This event gallery is currently being curated and has not yet been published.',
        });
      }

      const membership = await EventMembership.findOne({
        event: eventId,
        user: user._id,
        status: 'active',
      });

      if (!membership) {
        releaseSlot();
        return res.status(403).json({
          message: 'Access denied. You do not have an active membership for this event.',
        });
      }
    }

    // Retrieve guest embedding and verify retention
    const session = await GuestMatchSession.findOne({
      user: user._id,
      event: eventId,
      status: 'active',
    });

    let guestEmbedding = session?.selfieEmbedding;

    if (!guestEmbedding || guestEmbedding.length === 0) {
      const fullUser = await User.findById(user._id).select('faceEmbedding faceEmbeddingExpiry');
      if (!fullUser || !fullUser.faceEmbedding || fullUser.faceEmbedding.length === 0) {
        releaseSlot();
        return res.status(400).json({ message: 'Face embedding required for matching before bulk download.' });
      }
      if (fullUser.faceEmbeddingExpiry && fullUser.faceEmbeddingExpiry.getTime() <= Date.now()) {
        releaseSlot();
        return res.status(403).json({
          message: 'Biometric consent has expired (30-day limit). Please provide fresh consent to download photos.',
        });
      }
      guestEmbedding = fullUser.faceEmbedding;
    } else if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
      releaseSlot();
      return res.status(403).json({
        message: 'Biometric consent has expired (30-day limit). Please provide fresh consent to download photos.',
      });
    }

    const threshold = getMatchThreshold();
    const matchedPhotoIdsSet = new Set();
    const indexedPhotoIdsSet = new Set();

    // Stream normalized PhotoFace embeddings in bounded batches (low memory!)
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

    // Safely include any legacy photos not yet migrated to PhotoFace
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

    if (matchedPhotoIdsSet.size === 0) {
      releaseSlot();
      return res.status(404).json({ message: 'No matched photos found to download.' });
    }

    const matchedPhotos = await Photo.find({
      _id: { $in: Array.from(matchedPhotoIdsSet) },
      event: eventId,
    }).select('_id storageKey originalPath').lean();

    const safeEventName = (event.name || 'event').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);

    // Use store: true (zero zlib compression) because JPEG/PNG/WebP are already compressed!
    // Avoids pegging 2 vCPU cores with level-9 deflation.
    archive = new ZipArchive({ store: true });

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.attachment(`${safeEventName}_master_originals.zip`);

    archive.on('error', (err) => {
      logger.error(`Archiver error for event ${eventId}: ${err.message}`);
      releaseSlot();
      if (!res.headersSent) {
        res.status(500).json({ message: 'Error generating bulk download.' });
      } else {
        res.destroy(err);
      }
    });

    req.on('close', () => {
      if (archive && !res.writableEnded) {
        try { archive.abort(); } catch {}
      }
      releaseSlot();
    });

    res.on('finish', releaseSlot);

    archive.pipe(res);

    let added = 0;
    for (const photo of matchedPhotos) {
      try {
        const target = photo.storageKey || photo.originalPath;
        const filePath = storageService.resolveStoredPath(target);
        if (fs.existsSync(filePath)) {
          const ext = path.extname(filePath).toLowerCase() || '.jpg';
          archive.file(filePath, { name: `sidana-${photo._id}${ext}` });
          added++;
        }
      } catch (pathErr) {
        logger.warn(`Skipping unsafe/missing photo ${photo._id} in ZIP: ${pathErr.message}`);
      }
    }

    if (added === 0) {
      archive.abort();
      releaseSlot();
      if (!res.headersSent) {
        return res.status(404).json({ message: 'Matched photo files are unavailable on storage.' });
      }
      return;
    }

    await archive.finalize();
  } catch (error) {
    logger.error(`Error bulk downloading photos for event ${eventId}: ${error.message}`);
    releaseSlot();
    if (!res.headersSent) {
      res.status(500).json({ message: 'Error generating bulk download.' });
    }
  }
};

export default {
  downloadSingle,
  downloadBulk,
};
