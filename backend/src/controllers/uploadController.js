import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import UploadSession from '../models/UploadSession.js';
import Photo from '../models/Photo.js';
import Event from '../models/Event.js';
import EventFolder from '../models/EventFolder.js';
import { photoQueue } from '../config/queue.js';
import { computeFileSha256 } from '../services/photoService.js';
import imageValidator from '../utils/imageValidator.js';
import logger from '../config/logger.js';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB per master original (VPS-safe)
const MAX_CHUNK_SIZE = 10 * 1024 * 1024; // 10MB max chunk

// In-process per-uploadId mutex to serialize concurrent chunk writes cleanly
const chunkLocks = new Map();
const withUploadLock = async (uploadId, fn) => {
  const prev = chunkLocks.get(uploadId) || Promise.resolve();
  let release;
  const next = new Promise((r) => { release = r; });
  chunkLocks.set(uploadId, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (chunkLocks.get(uploadId) === next) {
      chunkLocks.delete(uploadId);
    }
  }
};

const getTempDir = () => {
  const tempDir = path.resolve(process.env.TEMP_PATH || 'uploads/temp');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true, mode: 0o700 });
  }
  return tempDir;
};

const sanitizeFilename = (filename) => {
  const parsed = path.parse(String(filename || 'photo.jpg'));
  const cleanName = parsed.name.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 80) || 'photo';
  const ext = parsed.ext.toLowerCase();
  return `${cleanName}${ext}`;
};

const moveFileSafely = async (src, dest) => {
  try {
    await fs.promises.rename(src, dest);
  } catch (err) {
    if (err.code === 'EXDEV') {
      await fs.promises.copyFile(src, dest);
      await fs.promises.unlink(src);
    } else {
      throw err;
    }
  }
};

const assertOwnedEvent = async (eventId, userId) => {
  if (!eventId || !mongoose.Types.ObjectId.isValid(eventId)) return null;
  return Event.findOne({ _id: eventId, studioAdmin: userId });
};

/**
 * 1. Initiate Resumable Upload Session
 */
export const initiateUpload = async (req, res) => {
  const { eventId } = req.params;
  const { filename, size, mimetype, sha256, chunkSize = 5 * 1024 * 1024, totalChunks, folderId } = req.body || {};

  try {
    const event = await assertOwnedEvent(eventId, req.user._id);
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }
    if (event.status === 'archived') {
      return res.status(400).json({ message: 'Cannot upload photos to an archived event' });
    }

    const numSize = Number(size);
    const numChunkSize = Number(chunkSize);
    const numTotalChunks = Number(totalChunks);

    if (!filename || typeof filename !== 'string' || !Number.isInteger(numSize) || !Number.isInteger(numTotalChunks)) {
      return res.status(400).json({ message: 'Valid filename, size, and totalChunks are required' });
    }

    if (numSize <= 0 || numSize > MAX_FILE_SIZE) {
      return res.status(400).json({ message: `File size must be between 1 byte and ${MAX_FILE_SIZE / (1024 * 1024)}MB` });
    }

    if (!Number.isInteger(numChunkSize) || numChunkSize <= 0 || numChunkSize > MAX_CHUNK_SIZE) {
      return res.status(400).json({ message: `Chunk size must be between 1 byte and ${MAX_CHUNK_SIZE / (1024 * 1024)}MB` });
    }

    const expectedTotalChunks = Math.ceil(numSize / numChunkSize);
    if (numTotalChunks !== expectedTotalChunks) {
      return res.status(400).json({
        message: `Inconsistent chunk metadata: expected totalChunks=${expectedTotalChunks} for size=${numSize} and chunkSize=${numChunkSize}`,
      });
    }

    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_EXTS.has(ext) || (mimetype && !ALLOWED_MIMES.has(mimetype))) {
      return res.status(400).json({ message: `Unsupported file format. Allowed: ${Array.from(ALLOWED_EXTS).join(', ')}` });
    }

    if (sha256 && typeof sha256 === 'string' && /^[a-f0-9]{64}$/i.test(sha256)) {
      const existingPhoto = await Photo.findOne({
        event: eventId,
        'metadata.sha256': sha256.toLowerCase(),
        status: { $ne: 'failed' },
      });

      if (existingPhoto) {
        return res.status(200).json({
          duplicate: true,
          photoId: existingPhoto._id,
          filename,
          message: 'Deduplicated: Identical photograph already exists in this event gallery.',
        });
      }
    }

    const uploadId = crypto.randomUUID();
    const sanitized = sanitizeFilename(filename);
    const tempDir = getTempDir();
    const tempFilePath = path.join(tempDir, `${uploadId}.part`);

    let validatedFolderId = null;
    if (folderId) {
      if (!mongoose.Types.ObjectId.isValid(folderId)) {
        return res.status(400).json({ message: 'Invalid Folder ID format.' });
      }
      const folderDoc = await EventFolder.findOne({ _id: folderId, event: eventId, status: { $ne: 'deleted' } }).lean();
      if (!folderDoc) {
        return res.status(403).json({ message: 'Target folder does not belong to this event.' });
      }
      validatedFolderId = folderDoc._id;
    }

    const session = await UploadSession.create({
      uploadId,
      event: eventId,
      folder: validatedFolderId,
      uploadedBy: req.user._id,
      filename: path.basename(filename).slice(0, 120),
      originalFilename: path.basename(filename).slice(0, 120),
      sanitizedFilename: sanitized,
      mimetype: mimetype || 'image/jpeg',
      size: numSize,
      sha256: sha256 && /^[a-f0-9]{64}$/i.test(sha256) ? sha256.toLowerCase() : undefined,
      chunkSize: numChunkSize,
      totalChunks: numTotalChunks,
      chunksReceived: [],
      bytesReceived: 0,
      tempFilePath,
      status: 'initiated',
    });

    await fs.promises.writeFile(tempFilePath, Buffer.alloc(0));

    logger.info(`Upload session initiated: ${uploadId} (${numSize} bytes) in event ${eventId}`);

    res.status(201).json({
      uploadId: session.uploadId,
      chunkSize: session.chunkSize,
      totalChunks: session.totalChunks,
      receivedChunks: session.chunksReceived,
      filename: session.filename,
    });
  } catch (error) {
    logger.error(`Error initiating upload: ${error.message}`);
    res.status(500).json({ message: 'Error initiating upload session' });
  }
};

/**
 * 2. Upload Chunk (serialized per uploadId, exact chunk length & offset validation, async I/O)
 */
export const uploadChunk = async (req, res) => {
  const { eventId, uploadId } = req.params;
  const rawIdx = req.headers['x-chunk-index'] ?? req.body?.chunkIndex;
  const chunkIndex = parseInt(String(rawIdx), 10);

  if (Number.isNaN(chunkIndex)) {
    if (req.file?.path) fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(400).json({ message: 'x-chunk-index header or chunkIndex body field is required' });
  }

  try {
    const ownedEvent = await assertOwnedEvent(eventId, req.user._id);
    if (!ownedEvent) {
      if (req.file?.path) fs.promises.unlink(req.file.path).catch(() => {});
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const result = await withUploadLock(uploadId, async () => {
      const session = await UploadSession.findOne({ uploadId, event: eventId });
      if (!session) {
        return { status: 404, body: { message: 'Upload session not found' } };
      }

      if (session.uploadedBy.toString() !== req.user._id.toString()) {
        return { status: 403, body: { message: 'Forbidden: You do not own this upload session.' } };
      }

      if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
        if (session.tempFilePath) await fs.promises.unlink(session.tempFilePath).catch(() => {});
        session.status = 'cancelled';
        await session.save();
        return { status: 410, body: { message: 'Upload session has expired.' } };
      }

      if (session.status === 'completed' || session.status === 'cancelled' || session.status === 'assembling') {
        return { status: 400, body: { message: `Cannot append chunk to session in ${session.status} status` } };
      }

      if (chunkIndex < 0 || chunkIndex >= session.totalChunks) {
        return { status: 400, body: { message: `Chunk index ${chunkIndex} out of range (0..${session.totalChunks - 1})` } };
      }

      const chunkData = req.file
        ? await fs.promises.readFile(req.file.path)
        : Buffer.isBuffer(req.body) ? req.body : null;

      if (!chunkData || chunkData.length === 0) {
        return { status: 400, body: { message: 'Chunk binary payload is missing or empty' } };
      }

      // Exact expected byte length prevents overlapping/short/oversized chunk writes
      const offset = chunkIndex * session.chunkSize;
      const expectedLength =
        chunkIndex === session.totalChunks - 1
          ? session.size - offset
          : session.chunkSize;

      if (chunkData.length !== expectedLength) {
        return {
          status: 400,
          body: {
            message: `Invalid chunk byte length for chunk ${chunkIndex}: expected ${expectedLength} bytes, got ${chunkData.length} bytes`,
          },
        };
      }

      // Magic byte sniffing on chunk 0
      if (chunkIndex === 0) {
        const isJpeg = chunkData.length >= 3 && chunkData[0] === 0xff && chunkData[1] === 0xd8 && chunkData[2] === 0xff;
        const isPng =
          chunkData.length >= 8 &&
          chunkData[0] === 0x89 && chunkData[1] === 0x50 && chunkData[2] === 0x4e && chunkData[3] === 0x47;
        const isWebp =
          chunkData.length >= 12 &&
          chunkData.toString('ascii', 0, 4) === 'RIFF' &&
          chunkData.toString('ascii', 8, 12) === 'WEBP';

        if (!isJpeg && !isPng && !isWebp) {
          if (session.tempFilePath) await fs.promises.unlink(session.tempFilePath).catch(() => {});
          session.status = 'failed';
          session.error = 'Invalid file signature (magic bytes mismatch)';
          await session.save();
          return {
            status: 400,
            body: { message: 'Security validation rejected: File signature does not match JPEG, PNG, or WebP.' },
          };
        }
      }

      const fh = await fs.promises.open(session.tempFilePath, 'r+');
      try {
        await fh.write(chunkData, 0, chunkData.length, offset);
      } finally {
        await fh.close();
      }

      const updatedSession = await UploadSession.findOneAndUpdate(
        { uploadId, event: eventId },
        {
          $addToSet: { chunksReceived: chunkIndex },
          $set: { status: 'uploading' },
        },
        { returnDocument: 'after' }
      );

      // Compute exact total bytes received across unique chunk indices (never sparse EOF size)
      let bytesReceived = 0;
      for (const idx of updatedSession.chunksReceived) {
        const start = idx * updatedSession.chunkSize;
        bytesReceived += Math.min(updatedSession.chunkSize, updatedSession.size - start);
      }
      updatedSession.bytesReceived = bytesReceived;
      await updatedSession.save();

      return {
        status: 200,
        body: {
          uploadId: updatedSession.uploadId,
          chunkIndex,
          chunksReceived: updatedSession.chunksReceived,
          bytesReceived,
          totalChunks: updatedSession.totalChunks,
          isComplete: updatedSession.chunksReceived.length === updatedSession.totalChunks,
        },
      };
    });

    res.status(result.status).json(result.body);
  } catch (error) {
    logger.error(`Error uploading chunk for ${uploadId}: ${error.message}`);
    res.status(500).json({ message: 'Error saving chunk' });
  } finally {
    if (req.file?.path) {
      fs.promises.unlink(req.file.path).catch(() => {});
    }
  }
};

/**
 * 3. Query Upload Status (owner-verified)
 */
export const getUploadStatus = async (req, res) => {
  const { eventId, uploadId } = req.params;

  try {
    const ownedEvent = await assertOwnedEvent(eventId, req.user._id);
    if (!ownedEvent) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const session = await UploadSession.findOne({ uploadId, event: eventId }).lean();
    if (!session) {
      return res.status(404).json({ message: 'Upload session not found' });
    }
    if (session.uploadedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Forbidden: You do not own this upload session.' });
    }

    res.status(200).json({
      uploadId: session.uploadId,
      status: session.status,
      filename: session.filename,
      size: session.size,
      chunkSize: session.chunkSize,
      totalChunks: session.totalChunks,
      chunksReceived: session.chunksReceived,
      bytesReceived: session.bytesReceived,
      progress: Math.round((session.chunksReceived.length / session.totalChunks) * 100),
    });
  } catch (error) {
    logger.error(`Error getting upload status: ${error.message}`);
    res.status(500).json({ message: 'Error retrieving upload status' });
  }
};

/**
 * 4. Finalize & Assemble Uploaded File (atomically locked, streaming SHA-256, idempotent)
 */
export const completeUpload = async (req, res) => {
  const { eventId, uploadId } = req.params;

  try {
    const ownedEvent = await assertOwnedEvent(eventId, req.user._id);
    if (!ownedEvent) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const existing = await UploadSession.findOne({ uploadId, event: eventId });
    if (!existing) {
      return res.status(404).json({ message: 'Upload session not found' });
    }
    if (existing.uploadedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Forbidden: You do not own this upload session.' });
    }
    if (existing.status === 'completed') {
      return res.status(200).json({
        message: 'Upload already completed and queued',
        photoId: existing.photo,
        status: 'queued',
      });
    }
    if (existing.status === 'failed') {
      return res.status(400).json({
        message: existing.error || 'Upload session failed validation.',
      });
    }
    if (existing.chunksReceived.length < existing.totalChunks) {
      return res.status(400).json({
        message: 'Cannot complete upload: missing chunks',
        chunksReceived: existing.chunksReceived,
        totalChunks: existing.totalChunks,
      });
    }

    // Atomic state lock prevents concurrent /complete requests from double-creating Photo docs/jobs
    const session = await UploadSession.findOneAndUpdate(
      { uploadId, event: eventId, status: { $in: ['initiated', 'uploading'] } },
      { $set: { status: 'assembling' } },
      { returnDocument: 'after' }
    );

    if (!session) {
      const refreshed = await UploadSession.findOne({ uploadId, event: eventId }).lean();
      if (refreshed?.status === 'completed') {
        return res.status(200).json({
          message: 'Upload already completed and queued',
          photoId: refreshed.photo,
          status: 'queued',
        });
      }
      return res.status(409).json({ message: 'Upload assembly is already in progress.' });
    }

    if (!fs.existsSync(session.tempFilePath)) {
      session.status = 'failed';
      session.error = 'Assembled temporary file missing from disk';
      await session.save();
      return res.status(404).json({ message: session.error });
    }

    const stats = await fs.promises.stat(session.tempFilePath);
    if (stats.size !== session.size) {
      await fs.promises.unlink(session.tempFilePath).catch(() => {});
      session.status = 'failed';
      session.error = `File size mismatch: Expected ${session.size} bytes, assembled ${stats.size} bytes`;
      await session.save();
      return res.status(400).json({ message: session.error });
    }

    const validation = await imageValidator.validateImagePayload(session.tempFilePath, { maxFileSize: MAX_FILE_SIZE });
    if (!validation.valid) {
      session.status = 'failed';
      session.error = validation.error;
      await session.save();
      return res.status(400).json({
        message: `Security validation rejected upload: ${validation.error}`,
      });
    }

    // Streaming SHA-256 (bounded RAM)
    const computedSha256 = await computeFileSha256(session.tempFilePath);

    if (session.sha256 && session.sha256 !== computedSha256) {
      await fs.promises.unlink(session.tempFilePath).catch(() => {});
      session.status = 'failed';
      session.error = 'SHA-256 integrity checksum mismatch';
      await session.save();
      return res.status(400).json({ message: session.error });
    }

    const duplicatePhoto = await Photo.findOne({
      event: eventId,
      'metadata.sha256': computedSha256,
      status: { $ne: 'failed' },
    });

    if (duplicatePhoto) {
      await fs.promises.unlink(session.tempFilePath).catch(() => {});
      session.status = 'completed';
      session.photo = duplicatePhoto._id;
      await session.save();
      return res.status(200).json({
        duplicate: true,
        photoId: duplicatePhoto._id,
        filename: session.filename,
        message: 'Deduplicated: Identical photograph already processed in this event.',
      });
    }

    const originalsDir = path.resolve(process.env.ORIGINALS_PATH || 'uploads/originals');
    if (!fs.existsSync(originalsDir)) {
      fs.mkdirSync(originalsDir, { recursive: true, mode: 0o700 });
    }

    const uniquePhotoFilename = `${uploadId}_${session.sanitizedFilename}`;
    const permanentFilePath = path.join(originalsDir, uniquePhotoFilename);
    await moveFileSafely(session.tempFilePath, permanentFilePath);

    const storageKey = `originals/${uniquePhotoFilename}`;

    const photo = await Photo.create({
      event: eventId,
      folder: session.folder || null,
      displayName: session.originalFilename || session.filename,
      originalPath: permanentFilePath.replace(/\\/g, '/'),
      storageKey,
      status: 'queued',
      uploadSession: session._id,
      metadata: {
        size: validation.size,
        mimetype: validation.mimetype || `image/${validation.format}`,
        width: validation.width,
        height: validation.height,
        sha256: computedSha256,
      },
    });

    await photoQueue.add(
      'process-photo',
      { photoId: photo._id, filePath: permanentFilePath, eventId },
      { jobId: `photo:${photo._id}` }
    );

    await ownedEvent.reconcileCounts();

    session.status = 'completed';
    session.photo = photo._id;
    session.sha256 = computedSha256;
    await session.save();

    logger.info(`Photo ${photo._id} assembled and queued for event ${eventId}`);

    res.status(200).json({
      message: 'Photo assembled and scheduled for AI processing',
      photoId: photo._id,
      status: 'queued',
      duplicate: false,
    });
  } catch (error) {
    logger.error(`Error completing upload for ${uploadId}: ${error.message}`);
    res.status(500).json({ message: 'Error completing upload assembly' });
  }
};

/**
 * 5. Cancel Upload Session (owner-verified)
 */
export const cancelUpload = async (req, res) => {
  const { eventId, uploadId } = req.params;

  try {
    const ownedEvent = await assertOwnedEvent(eventId, req.user._id);
    if (!ownedEvent) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const session = await UploadSession.findOne({ uploadId, event: eventId });
    if (!session) {
      return res.status(404).json({ message: 'Upload session not found' });
    }
    if (session.uploadedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Forbidden: You do not own this upload session.' });
    }

    if (session.tempFilePath) {
      await fs.promises.unlink(session.tempFilePath).catch(() => {});
    }
    session.status = 'cancelled';
    await session.save();

    res.status(200).json({ message: 'Upload session cancelled and cleaned up successfully' });
  } catch (error) {
    logger.error(`Error cancelling upload ${uploadId}: ${error.message}`);
    res.status(500).json({ message: 'Error cancelling upload' });
  }
};

/**
 * 6. Clean Up Abandoned Upload Sessions & Orphaned .part Files
 */
export const cleanupAbandonedUploads = async () => {
  try {
    const expiredCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const abandonedSessions = await UploadSession.find({
      status: { $in: ['initiated', 'uploading', 'assembling'] },
      updatedAt: { $lt: expiredCutoff },
    });

    for (const session of abandonedSessions) {
      if (session.tempFilePath) {
        await fs.promises.unlink(session.tempFilePath).catch(() => {});
      }
      session.status = 'cancelled';
      await session.save();
    }

    // Also sweep orphaned .part files whose MongoDB TTL session already expired
    const tempDir = getTempDir();
    let orphanCount = 0;
    const files = await fs.promises.readdir(tempDir).catch(() => []);
    for (const f of files) {
      if (!f.endsWith('.part')) continue;
      const fullPath = path.join(tempDir, f);
      try {
        const st = await fs.promises.stat(fullPath);
        if (Date.now() - st.mtimeMs > 24 * 60 * 60 * 1000) {
          await fs.promises.unlink(fullPath);
          orphanCount++;
        }
      } catch {}
    }

    if (abandonedSessions.length > 0 || orphanCount > 0) {
      logger.info(`Cleaned up ${abandonedSessions.length} abandoned upload sessions and ${orphanCount} orphaned .part files.`);
    }
    return { sessionsCleaned: abandonedSessions.length, orphansCleaned: orphanCount };
  } catch (err) {
    logger.warn(`Error during abandoned upload cleanup: ${err.message}`);
    return { sessionsCleaned: 0, orphansCleaned: 0 };
  }
};
