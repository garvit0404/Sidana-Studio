import path from 'path';
import fs from 'fs';
import archiver from 'archiver';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import EventMembership from '../models/EventMembership.js';
import GuestMatchSession from '../models/GuestMatchSession.js';
import User from '../models/User.js';
import logger from '../config/logger.js';
import faceService from '../services/faceService.js';
import { authorizePhotoAccess, AuthorizationError } from '../services/photoAuthorizationService.js';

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

    const filePath = path.resolve(photo.originalPath);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Original master file not found on server storage.' });
    }

    // Deliver full original resolution master file
    res.download(filePath, path.basename(filePath));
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

  try {
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found.' });
    }

    // Publication Gate: Non-admin guests cannot access unpublished events
    if (user.role !== 'admin' && !event.isPublished) {
      return res.status(403).json({ 
        message: 'This event gallery is currently being curated and has not yet been published.' 
      });
    }

    // Role-based authorization & Event Membership Verification
    if (user.role !== 'admin') {
      const membership = await EventMembership.findOne({
        event: eventId,
        user: user._id,
        status: 'active',
      });

      if (!membership) {
        return res.status(403).json({ 
          message: 'Access denied. You do not have an active membership for this event.' 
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
      const fullUser = await User.findById(user._id);
      if (!fullUser || !fullUser.faceEmbedding || fullUser.faceEmbedding.length === 0) {
        return res.status(400).json({ message: 'Face embedding required for matching before bulk download.' });
      }

      if (fullUser.faceEmbeddingExpiry && fullUser.faceEmbeddingExpiry.getTime() <= Date.now()) {
        return res.status(403).json({ 
          message: 'Biometric consent has expired (30-day limit). Please provide fresh consent to download photos.' 
        });
      }
      guestEmbedding = fullUser.faceEmbedding;
    } else if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
      return res.status(403).json({
        message: 'Biometric consent has expired (30-day limit). Please provide fresh consent to download photos.',
      });
    }

    const THRESHOLD = parseFloat(process.env.MATCH_THRESHOLD) || 0.70;
    const matchedPhotoIdsSet = new Set();

    // 1. Check normalized PhotoFace collection
    const photoFaces = await PhotoFace.find({ event: eventId });
    if (photoFaces.length > 0) {
      for (const face of photoFaces) {
        if (face.embedding && faceService.computeSimilarity(guestEmbedding, face.embedding) >= THRESHOLD) {
          matchedPhotoIdsSet.add(face.photo.toString());
        }
      }
    } else {
      // Fallback for legacy photo.faces
      const photos = await Photo.find({ event: eventId });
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

    if (matchedPhotoIdsSet.size === 0) {
      return res.status(404).json({ message: 'No matched photos found to download.' });
    }

    const matchedPhotos = await Photo.find({ _id: { $in: Array.from(matchedPhotoIdsSet) } });

    const safeEventName = event.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const archive = archiver('zip', {
      zlib: { level: 9 },
    });

    res.attachment(`${safeEventName}_master_originals.zip`);

    archive.on('error', (err) => {
      logger.error(`Archiver error for event ${eventId}: ${err.message}`);
      throw err;
    });

    archive.pipe(res);

    for (const photo of matchedPhotos) {
      const filePath = path.resolve(photo.originalPath);
      if (fs.existsSync(filePath)) {
        archive.file(filePath, { name: path.basename(filePath) });
      }
    }

    await archive.finalize();
  } catch (error) {
    logger.error(`Error bulk downloading photos for event ${eventId}: ${error.message}`);
    if (!res.headersSent) {
      res.status(500).json({ message: 'Error generating bulk download.' });
    }
  }
};

export default {
  downloadSingle,
  downloadBulk,
};
