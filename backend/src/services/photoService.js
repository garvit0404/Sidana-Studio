import path from 'path';
import sharp from 'sharp';
import fs from 'fs';
import crypto from 'crypto';
import logger from '../config/logger.js';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import faceService from './faceService.js';
import imageValidator from '../utils/imageValidator.js';

const computeFileSha256 = (filePath) => {
  const buffer = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buffer).digest('hex');
};

/**
 * 8-Stage Resilient Processing Pipeline for Individual Photographs:
 * Stage 1: Validate image integrity
 * Stage 2: Read image metadata
 * Stage 3: Generate thumbnail
 * Stage 4: Generate preview
 * Stage 5: Detect faces
 * Stage 6: Extract embeddings
 * Stage 7: Save PhotoFace records
 * Stage 8: Update processing status
 */
const processSinglePhoto = async (photoId, filePath, eventId, options = {}) => {
  logger.info(`Starting 8-stage processing for photo ${photoId} (event ${eventId})`);

  const photo = await Photo.findById(photoId);
  if (!photo) {
    throw new Error(`Photo ${photoId} not found in database`);
  }

  // Idempotency guard: avoid double-processing completed photos unless explicitly forced
  if (photo.status === 'completed' && !options.force) {
    logger.info(`Photo ${photoId} is already marked completed. Skipping to maintain idempotency.`);
    return { photoId, status: 'completed', facesCount: photo.facesCount || 0, skipped: true };
  }

  // Transition state: QUEUED / FAILED -> PROCESSING
  await Photo.findByIdAndUpdate(photoId, {
    $set: { status: 'processing', processingError: null },
    $inc: { processingAttempts: 1 },
  });

  // Atomically update event counters
  await Event.findByIdAndUpdate(eventId, {
    $inc: {
      queuedCount: photo.status === 'queued' ? -1 : 0,
      failedCount: photo.status === 'failed' ? -1 : 0,
      processingCount: 1,
    },
  });

  try {
    // Stage 1: Validate image integrity and security
    const validation = await imageValidator.validateImagePayload(filePath);
    if (!validation.valid) {
      throw new Error(`Stage 1 security validation failed: ${validation.error}`);
    }

    // Stage 2: Read image metadata
    const fileName = path.basename(filePath);
    const sha256 = computeFileSha256(filePath);
    const metadata = {
      size: validation.size,
      mimetype: `image/${validation.format}`,
      width: validation.width,
      height: validation.height,
      sha256,
    };

    // Ensure output derivative directories exist
    const thumbnailDir = path.resolve(process.env.THUMBNAILS_PATH || 'uploads/thumbnails');
    const previewDir = path.resolve(process.env.PREVIEWS_PATH || 'uploads/previews');
    if (!fs.existsSync(thumbnailDir)) fs.mkdirSync(thumbnailDir, { recursive: true });
    if (!fs.existsSync(previewDir)) fs.mkdirSync(previewDir, { recursive: true });

    const thumbnailPath = path.join(thumbnailDir, fileName);
    const previewPath = path.join(previewDir, fileName);

    // Stage 3: Generate thumbnail (300x300, stripped EXIF, high quality)
    await sharp(filePath)
      .rotate() // auto-orient based on EXIF
      .resize(300, 300, { fit: 'inside', withoutEnlargement: true })
      .toFile(thumbnailPath);

    // Stage 4: Generate preview (1200x1200, stripped EXIF)
    await sharp(filePath)
      .rotate()
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .toFile(previewPath);

    // Stage 5 & 6: Detect faces and extract 128-d embeddings
    const faces = await faceService.detectFaces(filePath);

    // Stage 7: Save PhotoFace records (idempotent: purge existing records for this photo first)
    await PhotoFace.deleteMany({ photo: photo._id });

    if (faces.length > 0) {
      const faceDocs = faces.map(face => ({
        event: eventId,
        photo: photo._id,
        embedding: face.embedding,
        boundingBox: face.box,
        detectionConfidence: face.confidence,
        metadata: {
          qualityScore: face.confidence,
        },
      }));
      await PhotoFace.insertMany(faceDocs);
    }

    // Stage 8: Update Photo document to 'completed' status
    const storageKey = `events/${eventId}/originals/${fileName}`;
    const thumbnailKey = `events/${eventId}/thumbnails/${fileName}`;
    const previewKey = `events/${eventId}/previews/${fileName}`;

    await Photo.findByIdAndUpdate(photo._id, {
      $set: {
        thumbnailPath: thumbnailPath.replace(/\\/g, '/'),
        previewPath: previewPath.replace(/\\/g, '/'),
        storageKey,
        thumbnailKey,
        previewKey,
        facesCount: faces.length,
        faces, // Maintained for backwards compatibility
        metadata,
        status: 'completed',
        processingError: null,
        processedAt: new Date(),
      },
    });

    // Atomically update Event stats
    const updatedEvent = await Event.findByIdAndUpdate(
      eventId,
      {
        $inc: {
          processingCount: -1,
          completedCount: 1,
          processedCount: 1,
        },
      },
      { returnDocument: 'after' }
    );

    if (updatedEvent) {
      // If all photos in event have completed processing and none are failed/processing
      if (
        updatedEvent.photoCount > 0 &&
        updatedEvent.completedCount >= updatedEvent.photoCount &&
        updatedEvent.failedCount === 0 &&
        !updatedEvent.isPublished
      ) {
        await Event.findByIdAndUpdate(eventId, { $set: { status: 'ready' } });
      }
    }

    logger.info(`Successfully processed photo ${photoId} (Indexed ${faces.length} faces)`);
    return { photoId, status: 'completed', facesCount: faces.length };
  } catch (error) {
    logger.error(`Error during processing of photo ${photoId}: ${error.message}`);

    // Update Photo to 'failed' status with diagnostic error message
    await Photo.findByIdAndUpdate(photoId, {
      $set: {
        status: 'failed',
        processingError: error.message,
      },
    });

    // Atomically transition event counter from processing to failed
    await Event.findByIdAndUpdate(eventId, {
      $inc: {
        processingCount: -1,
        failedCount: 1,
      },
    });

    throw error;
  }
};

/**
 * Migration helper: Safely migrates existing Photo.faces into PhotoFace collection
 */
const migrateLegacyFaces = async () => {
  logger.info('Starting legacy PhotoFace data migration...');
  const photosWithLegacyFaces = await Photo.find({
    'faces.0': { $exists: true },
  });

  let migratedCount = 0;
  for (const photo of photosWithLegacyFaces) {
    const existingCount = await PhotoFace.countDocuments({ photo: photo._id });
    if (existingCount === 0 && photo.faces && photo.faces.length > 0) {
      const docs = photo.faces.map(face => ({
        event: photo.event,
        photo: photo._id,
        embedding: face.embedding,
        boundingBox: face.box || { x: 0, y: 0, width: 0, height: 0 },
        detectionConfidence: face.confidence || 0.9,
      }));
      await PhotoFace.insertMany(docs);
      await Photo.findByIdAndUpdate(photo._id, { facesCount: docs.length });
      migratedCount += docs.length;
    }
  }
  logger.info(`PhotoFace migration completed. Migrated ${migratedCount} face records.`);
  return { migratedCount };
};

/**
 * Lightweight, explicitly-invoked bounded batch processor
 * Atomically claims up to batchSize queued photos from MongoDB and processes them.
 * Safe for serverless execution (Vercel Functions) and constrained environments.
 */
const processBatch = async (eventId, batchSize = 5) => {
  const query = { status: 'queued' };
  if (eventId) query.event = eventId;

  const results = {
    claimed: 0,
    completed: 0,
    failed: 0,
    photos: [],
  };

  for (let i = 0; i < batchSize; i++) {
    // Atomic claiming from database to prevent duplicate processing
    const photo = await Photo.findOneAndUpdate(
      query,
      { $set: { status: 'processing', processingStartedAt: new Date() } },
      { returnDocument: 'after' }
    );

    if (!photo) break; // No more queued photos

    results.claimed++;
    try {
      const res = await processSinglePhoto(photo._id, photo.originalPath, photo.event);
      results.completed++;
      results.photos.push({ id: photo._id, status: 'completed', facesCount: res.facesCount });
    } catch (err) {
      results.failed++;
      results.photos.push({ id: photo._id, status: 'failed', error: err.message });
      logger.error(`Batch processing failed for photo ${photo._id}: ${err.message}`);
    }
  }

  const remainingQueued = await Photo.countDocuments(query);
  results.remainingQueued = remainingQueued;

  return results;
};

export default {
  processSinglePhoto,
  processBatch,
  migrateLegacyFaces,
};
