import path from 'path';
import sharp from 'sharp';
import fs from 'fs';
import crypto from 'crypto';
import logger from '../config/logger.js';
import Photo from '../models/Photo.js';
import PhotoFace from '../models/PhotoFace.js';
import Event from '../models/Event.js';
import { getRecognitionProvider } from './recognition/index.js';
import imageValidator from '../utils/imageValidator.js';

/**
 * Streaming SHA-256 checksum (bounded RAM — never loads 100 MB photos into memory)
 */
export const computeFileSha256 = (filePath) =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });

/**
 * 8-Stage Resilient Processing Pipeline for Individual Photographs
 */
const processSinglePhoto = async (photoId, filePath, eventId, options = {}) => {
  const processStart = Date.now();
  logger.info(`Starting 8-stage processing for photo ${photoId} (event ${eventId})`);

  const photo = await Photo.findById(photoId);
  if (!photo) {
    throw new Error(`Photo ${photoId} not found in database`);
  }

  if (photo.status === 'completed' && !options.force) {
    logger.info(`Photo ${photoId} is already marked completed. Skipping to maintain idempotency.`);
    return { photoId, status: 'completed', facesCount: photo.facesCount || 0, skipped: true };
  }

  // Only transition state/counters if caller has not already atomically claimed the photo
  const previousStatus = options.previousStatus || photo.status;
  if (!options.alreadyClaimed) {
    await Photo.findByIdAndUpdate(photoId, {
      $set: { status: 'processing', processingError: null, processingStartedAt: new Date() },
      $inc: { processingAttempts: 1 },
    });
  } else {
    await Photo.findByIdAndUpdate(photoId, {
      $set: { processingError: null },
      $inc: { processingAttempts: 1 },
    });
  }

  // Safely keep event counters synchronized (reconcile on state transitions without going negative)
  if (previousStatus !== 'processing') {
    await Event.findByIdAndUpdate(eventId, {
      $inc: {
        queuedCount: previousStatus === 'queued' ? -1 : 0,
        failedCount: previousStatus === 'failed' ? -1 : 0,
        processingCount: 1,
      },
    });
  }

  try {
    // Stage 1: Validate image integrity and security (do NOT auto-delete master inside validator on transient errors)
    const validation = await imageValidator.validateImagePayload(filePath, { removeOnFail: false });
    if (!validation.valid) {
      throw new Error(`Stage 1 security validation failed: ${validation.error}`);
    }

    // Stage 2: Compute streaming SHA-256 & read metadata
    const fileName = path.basename(filePath);
    const sha256 = await computeFileSha256(filePath);
    const metadata = {
      size: validation.size,
      mimetype: validation.mimetype || `image/${validation.format}`,
      width: validation.width,
      height: validation.height,
      sha256,
    };

    const thumbnailDir = path.resolve(process.env.THUMBNAILS_PATH || 'uploads/thumbnails');
    const previewDir = path.resolve(process.env.PREVIEWS_PATH || 'uploads/previews');
    if (!fs.existsSync(thumbnailDir)) fs.mkdirSync(thumbnailDir, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(previewDir)) fs.mkdirSync(previewDir, { recursive: true, mode: 0o700 });

    const thumbnailPath = path.join(thumbnailDir, fileName);
    const previewPath = path.join(previewDir, fileName);

    // Stage 3: Generate thumbnail (300x300, stripped EXIF)
    await sharp(filePath)
      .rotate()
      .resize(300, 300, { fit: 'inside', withoutEnlargement: true })
      .toFile(thumbnailPath);

    // Stage 4: Generate preview (1200x1200, stripped EXIF)
    await sharp(filePath)
      .rotate()
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .toFile(previewPath);

    // Stage 5 & 6: Detect faces and extract embeddings via active recognition provider (throws on AI/decode failure)
    const provider = getRecognitionProvider();
    const extraction = await provider.detectAndEmbed(filePath);
    const faces = extraction.faces;
    const activeModelVersion = provider.modelVersion;

    // Stage 7: Save versioned PhotoFace records idempotently — PRESERVES descriptors from other model versions!
    await PhotoFace.deleteMany({ photo: photo._id, 'metadata.modelVersion': activeModelVersion });

    if (faces.length > 0) {
      const faceDocs = faces.map((face) => ({
        event: eventId,
        photo: photo._id,
        embedding: face.embedding,
        boundingBox: face.box,
        detectionConfidence: face.confidence,
        metadata: {
          qualityScore: face.confidence,
          modelVersion: activeModelVersion,
          normMode: face.normMode || 'l2_unit',
        },
      }));
      await PhotoFace.insertMany(faceDocs);
    }

    // Stage 8: Update Photo document to 'completed'
    const storageKey = `originals/${fileName}`;
    const thumbnailKey = `thumbnails/${fileName}`;
    const previewKey = `previews/${fileName}`;

    await Photo.findByIdAndUpdate(photo._id, {
      $set: {
        thumbnailPath: thumbnailPath.replace(/\\/g, '/'),
        previewPath: previewPath.replace(/\\/g, '/'),
        storageKey,
        thumbnailKey,
        previewKey,
        facesCount: faces.length,
        metadata,
        status: 'completed',
        processingError: null,
        processedAt: new Date(),
        processingTimeMs: Date.now() - processStart,
      },
      $unset: { faces: 1 }, // Avoid storing duplicate embeddings when PhotoFace is authoritative
    });

    // Reconcile accurate event counts from MongoDB (eliminates counter drift / negative counts)
    const eventDoc = await Event.findById(eventId);
    if (eventDoc) {
      await eventDoc.reconcileCounts();
    }

    logger.info(`Successfully processed photo ${photoId} (Indexed ${faces.length} faces)`);
    return { photoId, status: 'completed', facesCount: faces.length };
  } catch (error) {
    logger.error(`Error during processing of photo ${photoId}: ${error.message}`);

    await Photo.findByIdAndUpdate(photoId, {
      $set: {
        status: 'failed',
        processingError: error.message,
      },
    });

    const eventDoc = await Event.findById(eventId);
    if (eventDoc) {
      await eventDoc.reconcileCounts();
    }

    throw error;
  }
};

/**
 * Migration helper: Safely migrates legacy Photo.faces into normalized PhotoFace collection
 * Reversible by keeping original records until verified via dryRun=false.
 */
const migrateLegacyFaces = async ({ dryRun = false } = {}) => {
  logger.info(`Starting legacy PhotoFace migration (dryRun=${dryRun})...`);
  const cursor = Photo.find({ 'faces.0': { $exists: true } }).cursor({ batchSize: 100 });

  let migratedCount = 0;
  let photosProcessed = 0;

  for await (const photo of cursor) {
    const existingCount = await PhotoFace.countDocuments({ photo: photo._id });
    if (existingCount === 0 && photo.faces && photo.faces.length > 0) {
      if (!dryRun) {
        const docs = photo.faces.map((face) => ({
          event: photo.event,
          photo: photo._id,
          embedding: face.embedding,
          boundingBox: face.box || { x: 0, y: 0, width: 0, height: 0 },
          detectionConfidence: face.confidence || 0.9,
        }));
        await PhotoFace.insertMany(docs);
        await Photo.findByIdAndUpdate(photo._id, {
          $set: { facesCount: docs.length },
          $unset: { faces: 1 },
        });
      }
      migratedCount += photo.faces.length;
      photosProcessed++;
    }
  }

  logger.info(`PhotoFace migration completed. Photos=${photosProcessed}, Faces=${migratedCount}.`);
  return { photosProcessed, migratedCount, dryRun };
};

/**
 * Explicitly invoked bounded batch processor (atomically claims queued photos from MongoDB)
 */
const processBatch = async (eventId, batchSize = 5) => {
  const safeBatchSize = Math.min(20, Math.max(1, Number.isFinite(batchSize) ? batchSize : 5));
  const query = { status: 'queued' };
  if (eventId) query.event = eventId;

  const results = {
    claimed: 0,
    completed: 0,
    failed: 0,
    photos: [],
  };

  for (let i = 0; i < safeBatchSize; i++) {
    const photo = await Photo.findOneAndUpdate(
      query,
      { $set: { status: 'processing', processingStartedAt: new Date() } },
      { sort: { createdAt: 1 }, returnDocument: 'after' }
    );

    if (!photo) break;

    results.claimed++;
    try {
      const res = await processSinglePhoto(photo._id, photo.originalPath, photo.event, {
        alreadyClaimed: true,
        previousStatus: 'queued',
      });
      results.completed++;
      results.photos.push({ id: photo._id, status: 'completed', facesCount: res.facesCount });
    } catch (err) {
      results.failed++;
      results.photos.push({ id: photo._id, status: 'failed', error: err.message });
      logger.error(`Batch processing failed for photo ${photo._id}: ${err.message}`);
    }
  }

  results.remainingQueued = await Photo.countDocuments(query);
  return results;
};

export default {
  processSinglePhoto,
  processBatch,
  migrateLegacyFaces,
  computeFileSha256,
};
