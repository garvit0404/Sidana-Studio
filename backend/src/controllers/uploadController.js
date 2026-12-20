import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import UploadSession from '../models/UploadSession.js';
import Photo from '../models/Photo.js';
import Event from '../models/Event.js';
import { photoQueue } from '../config/queue.js';
import photoService from '../services/photoService.js';
import storageService from '../services/storageService.js';
import imageValidator from '../utils/imageValidator.js';
import logger from '../config/logger.js';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB per master original

const getTempDir = () => {
  const tempDir = path.resolve(process.env.TEMP_PATH || 'uploads/temp');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  return tempDir;
};

const sanitizeFilename = (filename) => {
  const parsed = path.parse(filename);
  const cleanName = parsed.name.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 80);
  const ext = parsed.ext.toLowerCase();
  return `${cleanName}${ext}`;
};

/**
 * 1. Initiate Resumable Upload Session
 * POST /api/admin/events/:eventId/uploads/initiate
 */
export const initiateUpload = async (req, res) => {
  const { eventId } = req.params;
  const { filename, size, mimetype, sha256, chunkSize = 5 * 1024 * 1024, totalChunks } = req.body;

  try {
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }
    if (event.status === 'archived') {
      return res.status(400).json({ message: 'Cannot upload photos to an archived event' });
    }

    // Validation
    if (!filename || !size || !totalChunks) {
      return res.status(400).json({ message: 'filename, size, and totalChunks are required' });
    }

    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_EXTS.has(ext) || (mimetype && !ALLOWED_MIMES.has(mimetype))) {
      return res.status(400).json({ message: `Unsupported file format. Allowed: ${Array.from(ALLOWED_EXTS).join(', ')}` });
    }

    if (size > MAX_FILE_SIZE) {
      return res.status(400).json({ message: `File size exceeds 100MB limit: ${(size / (1024 * 1024)).toFixed(1)}MB` });
    }

    // SHA-256 Deduplication check (if client pre-computed hash)
    if (sha256) {
      const existingPhoto = await Photo.findOne({
        event: eventId,
        'metadata.sha256': sha256,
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

    // Create session record
    const session = await UploadSession.create({
      uploadId,
      event: eventId,
      uploadedBy: req.user._id,
      filename,
      originalFilename: filename,
      sanitizedFilename: sanitized,
      mimetype: mimetype || 'image/jpeg',
      size: Number(size),
      sha256: sha256 || undefined,
      chunkSize: Number(chunkSize),
      totalChunks: Number(totalChunks),
      chunksReceived: [],
      bytesReceived: 0,
      tempFilePath,
      status: 'initiated',
    });

    // Initialize empty placeholder part file
    fs.writeFileSync(tempFilePath, Buffer.alloc(0));

    logger.info(`Upload session initiated: ${uploadId} for file ${filename} (${size} bytes) in event ${eventId}`);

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
 * 2. Upload Chunk
 * PATCH /api/admin/events/:eventId/uploads/:uploadId/chunk
 */
export const uploadChunk = async (req, res) => {
  const { eventId, uploadId } = req.params;
  const chunkIndex = parseInt(req.headers['x-chunk-index'] || req.body.chunkIndex, 10);

  if (isNaN(chunkIndex)) {
    return res.status(400).json({ message: 'x-chunk-index header or chunkIndex body field is required' });
  }

  try {
    const session = await UploadSession.findOne({ uploadId, event: eventId });
    if (!session) {
      return res.status(404).json({ message: 'Upload session not found' });
    }

    // Verify session ownership
    if (req.user && req.user.role !== 'admin' && session.uploadedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Forbidden: You do not own this upload session.' });
    }

    // Check expiration
    if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
      try { if (fs.existsSync(session.tempFilePath)) fs.unlinkSync(session.tempFilePath); } catch {}
      session.status = 'cancelled';
      await session.save();
      return res.status(410).json({ message: 'Upload session has expired.' });
    }

    if (session.status === 'completed' || session.status === 'cancelled') {
      return res.status(400).json({ message: `Cannot append chunk to session in ${session.status} status` });
    }

    if (chunkIndex < 0 || chunkIndex >= session.totalChunks) {
      return res.status(400).json({ message: `Chunk index ${chunkIndex} out of range (0..${session.totalChunks - 1})` });
    }

    const chunkData = req.file ? fs.readFileSync(req.file.path) : (req.body && Buffer.isBuffer(req.body) ? req.body : null);
    if (!chunkData || chunkData.length === 0) {
      return res.status(400).json({ message: 'Chunk binary payload is missing or empty' });
    }

    // Clean up multer temporary file if provided via multipart
    if (req.file && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch {}
    }

    // Validate chunk offset and byte length against expected file size
    const offset = chunkIndex * session.chunkSize;
    if (offset + chunkData.length > session.size) {
      return res.status(400).json({
        message: `Chunk byte length exceeds total declared file size: offset ${offset} + ${chunkData.length} > ${session.size}`,
      });
    }

    // Magic byte sniffing on first chunk (chunkIndex === 0)
    if (chunkIndex === 0) {
      const isJpeg = chunkData.length >= 3 && chunkData[0] === 0xFF && chunkData[1] === 0xD8 && chunkData[2] === 0xFF;
      const isPng = chunkData.length >= 8 && chunkData[0] === 0x89 && chunkData[1] === 0x50 && chunkData[2] === 0x4E && chunkData[3] === 0x47;
      const isWebp = chunkData.length >= 12 && chunkData.toString('ascii', 0, 4) === 'RIFF' && chunkData.toString('ascii', 8, 12) === 'WEBP';

      if (!isJpeg && !isPng && !isWebp) {
        if (fs.existsSync(session.tempFilePath)) {
          try { fs.unlinkSync(session.tempFilePath); } catch {}
        }
        session.status = 'failed';
        session.error = 'Invalid file signature (magic bytes mismatch)';
        await session.save();
        return res.status(400).json({ message: 'Security validation rejected: File signature does not match JPEG, PNG, or WebP.' });
      }
    }

    // Write chunk at calculated byte offset in .part file
    const fd = fs.openSync(session.tempFilePath, 'r+');
    try {
      fs.writeSync(fd, chunkData, 0, chunkData.length, offset);
    } finally {
      fs.closeSync(fd);
    }

    // Atomically record received chunk index
    const updatedSession = await UploadSession.findOneAndUpdate(
      { uploadId },
      {
        $addToSet: { chunksReceived: chunkIndex },
        $set: { status: 'uploading' },
      },
      { returnDocument: 'after' }
    );

    const actualBytes = fs.statSync(session.tempFilePath).size;
    updatedSession.bytesReceived = actualBytes;
    await updatedSession.save();

    res.status(200).json({
      uploadId: updatedSession.uploadId,
      chunkIndex,
      chunksReceived: updatedSession.chunksReceived,
      bytesReceived: updatedSession.bytesReceived,
      totalChunks: updatedSession.totalChunks,
      isComplete: updatedSession.chunksReceived.length === updatedSession.totalChunks,
    });
  } catch (error) {
    logger.error(`Error uploading chunk for ${uploadId}: ${error.message}`);
    res.status(500).json({ message: 'Error saving chunk' });
  }
};

/**
 * 3. Query Upload Status (For Resumption After Interruption)
 * GET /api/admin/events/:eventId/uploads/:uploadId/status
 */
export const getUploadStatus = async (req, res) => {
  const { eventId, uploadId } = req.params;

  try {
    const session = await UploadSession.findOne({ uploadId, event: eventId });
    if (!session) {
      return res.status(404).json({ message: 'Upload session not found' });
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
 * 4. Finalize & Assemble Uploaded File
 * POST /api/admin/events/:eventId/uploads/:uploadId/complete
 */
export const completeUpload = async (req, res) => {
  const { eventId, uploadId } = req.params;

  try {
    const session = await UploadSession.findOne({ uploadId, event: eventId });
    if (!session) {
      return res.status(404).json({ message: 'Upload session not found' });
    }

    if (session.status === 'completed') {
      return res.status(200).json({
        message: 'Upload already completed and queued',
        photoId: session.photo,
        status: 'queued',
      });
    }

    if (session.status === 'failed') {
      return res.status(400).json({
        message: session.error || 'Upload session failed: Invalid file signature (magic bytes mismatch)',
      });
    }

    // Verify all chunks have been received
    if (session.chunksReceived.length < session.totalChunks) {
      return res.status(400).json({
        message: 'Cannot complete upload: missing chunks',
        chunksReceived: session.chunksReceived,
        totalChunks: session.totalChunks,
      });
    }

    if (!fs.existsSync(session.tempFilePath)) {
      return res.status(404).json({ message: 'Assembled temporary file missing from disk' });
    }

    // Verify assembled byte size matches declared size exactly
    const actualBytes = fs.statSync(session.tempFilePath).size;
    if (actualBytes !== session.size) {
      try { fs.unlinkSync(session.tempFilePath); } catch {}
      session.status = 'failed';
      session.error = `File size mismatch: Expected ${session.size} bytes, assembled ${actualBytes} bytes`;
      await session.save();
      return res.status(400).json({ message: session.error });
    }

    // Validate image integrity and security
    const validation = await imageValidator.validateImagePayload(session.tempFilePath);
    if (!validation.valid) {
      // Remove corrupted / malicious file immediately
      try { fs.unlinkSync(session.tempFilePath); } catch {}
      session.status = 'failed';
      session.error = validation.error;
      await session.save();

      return res.status(400).json({
        message: `Security validation rejected upload: ${validation.error}`,
      });
    }

    // Compute assembled file SHA-256
    const fileBuffer = fs.readFileSync(session.tempFilePath);
    const computedSha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

    // Content-based Deduplication Check within Target Event
    const duplicatePhoto = await Photo.findOne({
      event: eventId,
      'metadata.sha256': computedSha256,
      status: { $ne: 'failed' },
    });

    if (duplicatePhoto) {
      try { fs.unlinkSync(session.tempFilePath); } catch {}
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

    // Move file to permanent storage
    const originalsDir = path.resolve(process.env.ORIGINALS_PATH || 'uploads/originals');
    if (!fs.existsSync(originalsDir)) {
      fs.mkdirSync(originalsDir, { recursive: true });
    }

    const uniquePhotoFilename = `${uploadId}_${session.sanitizedFilename}`;
    const permanentFilePath = path.join(originalsDir, uniquePhotoFilename);
    fs.renameSync(session.tempFilePath, permanentFilePath);

    const storageKey = `events/${eventId}/originals/${uniquePhotoFilename}`;

    // Create Photo document with initial 'queued' status
    const photo = await Photo.create({
      event: eventId,
      originalPath: permanentFilePath.replace(/\\/g, '/'),
      storageKey,
      status: 'queued',
      uploadSession: session._id,
      metadata: {
        size: validation.size,
        mimetype: `image/${validation.format}`,
        width: validation.width,
        height: validation.height,
        sha256: computedSha256,
      },
    });

    // Enqueue job in in-process queue with unique job ID
    const jobId = `photo:${photo._id}`;
    await photoQueue.add(
      'process-photo',
      {
        photoId: photo._id,
        filePath: permanentFilePath,
        eventId,
      },
      { jobId }
    );

    // Atomically increment Event counters
    await Event.findByIdAndUpdate(
      eventId,
      {
        $inc: { photoCount: 1, queuedCount: 1 },
        $set: { status: 'processing' },
      }
    );

    session.status = 'completed';
    session.photo = photo._id;
    session.sha256 = computedSha256;
    await session.save();

    logger.info(`Photo ${photo._id} successfully uploaded and queued for event ${eventId}`);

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
 * 5. Cancel Upload Session
 * DELETE /api/admin/events/:eventId/uploads/:uploadId
 */
export const cancelUpload = async (req, res) => {
  const { eventId, uploadId } = req.params;

  try {
    const session = await UploadSession.findOne({ uploadId, event: eventId });
    if (!session) {
      return res.status(404).json({ message: 'Upload session not found' });
    }

    if (session.tempFilePath && fs.existsSync(session.tempFilePath)) {
      try { fs.unlinkSync(session.tempFilePath); } catch {}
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
 * 6. Clean Up Abandoned Upload Sessions
 * Removes stale temporary .part files older than 24 hours
 */
export const cleanupAbandonedUploads = async () => {
  try {
    const expiredCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const abandonedSessions = await UploadSession.find({
      status: { $in: ['initiated', 'uploading'] },
      updatedAt: { $lt: expiredCutoff },
    });

    for (const session of abandonedSessions) {
      if (session.tempFilePath && fs.existsSync(session.tempFilePath)) {
        try { fs.unlinkSync(session.tempFilePath); } catch {}
      }
      session.status = 'cancelled';
      await session.save();
    }
    if (abandonedSessions.length > 0) {
      logger.info(`Cleaned up ${abandonedSessions.length} abandoned upload sessions.`);
    }
  } catch (err) {
    logger.warn(`Error during abandoned upload cleanup: ${err.message}`);
  }
};
