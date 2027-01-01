import path from 'path';
import mongoose from 'mongoose';
import Event from '../models/Event.js';
import Photo from '../models/Photo.js';
import { photoQueue } from '../config/queue.js';
import photoService from '../services/photoService.js';
import imageValidator from '../utils/imageValidator.js';
import logger from '../config/logger.js';

const isValidCoverUrl = (url) => {
  if (!url) return true;
  if (typeof url !== 'string') return false;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const computeReadOnlyCounts = async (eventId) => {
  const agg = await Photo.aggregate([
    { $match: { event: new mongoose.Types.ObjectId(eventId), isDeleted: { $ne: true } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const counts = { total: 0, queued: 0, processing: 0, completed: 0, failed: 0 };
  for (const row of agg) {
    if (row._id === 'uploaded' || row._id === 'queued') counts.queued += row.count;
    else if (row._id === 'processing') counts.processing += row.count;
    else if (row._id === 'completed') counts.completed += row.count;
    else if (row._id === 'failed') counts.failed += row.count;
    counts.total += row.count;
  }
  return counts;
};

const createEvent = async (req, res) => {
  const { name, date, description, coverImage } = req.body || {};

  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
    return res.status(400).json({ message: 'Valid event name (2–120 characters) is required.' });
  }
  const parsedDate = new Date(date);
  if (!date || Number.isNaN(parsedDate.getTime())) {
    return res.status(400).json({ message: 'A valid event date is required.' });
  }
  if (!isValidCoverUrl(coverImage)) {
    return res.status(400).json({ message: 'Cover image must be a relative path or HTTPS URL.' });
  }

  try {
    const event = await Event.create({
      name: name.trim(),
      date: parsedDate,
      description: typeof description === 'string' ? description.trim().slice(0, 1000) : undefined,
      coverImage: coverImage ? coverImage.trim() : undefined,
      studioAdmin: req.user._id,
      status: 'draft',
      isPublished: false,
    });

    res.status(201).json(event);
  } catch (error) {
    logger.error(`Error creating event: ${error.message}`);
    res.status(500).json({ message: 'Error creating event' });
  }
};

const getEvents = async (req, res) => {
  try {
    const includeDeleted = req.query.includeDeleted === 'true';
    const filter = { studioAdmin: req.user._id };
    if (!includeDeleted) filter.status = { $ne: 'deleted' };

    const events = await Event.find(filter)
      .select('name date description photoCount processedCount queuedCount processingCount completedCount failedCount status isPublished coverImage coverPhoto deletedAt')
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json(events);
  } catch (error) {
    logger.error(`Error fetching events: ${error.message}`);
    res.status(500).json({ message: 'Error fetching events' });
  }
};

/**
 * Real-time read-only Ingestion & Pipeline Status for an Event (no write on GET poll!)
 */
const getEventIngestionStatus = async (req, res) => {
  const { eventId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const counts = await computeReadOnlyCounts(eventId);

    const failedRaw = await Photo.find({ event: eventId, status: 'failed' })
      .select('_id originalPath storageKey processingError processingAttempts updatedAt')
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();

    // Never expose absolute server filesystem paths to browser clients
    const failedPhotos = failedRaw.map((p) => ({
      _id: p._id,
      filename: path.basename(p.storageKey || p.originalPath || String(p._id)),
      processingError: p.processingError || 'Processing error',
      processingAttempts: p.processingAttempts || 0,
      updatedAt: p.updatedAt,
    }));

    const uploadProgress = counts.total > 0 ? 100 : 0;
    const processingProgress = counts.total > 0
      ? Math.round((counts.completed / counts.total) * 100)
      : 0;

    res.status(200).json({
      event: {
        id: event._id,
        name: event.name,
        status: event.status,
        isPublished: event.isPublished,
        publishedAt: event.publishedAt,
      },
      counts,
      progress: {
        uploadProgress,
        processingProgress,
      },
      canPublish: counts.total > 0 && counts.completed === counts.total && counts.failed === 0,
      failedPhotos,
    });
  } catch (error) {
    logger.error(`Error retrieving ingestion status: ${error.message}`);
    res.status(500).json({ message: 'Error retrieving event ingestion status' });
  }
};

const reconcileEventCounts = async (req, res) => {
  const { eventId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const reconciled = await event.reconcileCounts();
    logger.info(`Reconciled event ${eventId} photo counts`);

    res.status(200).json({
      message: 'Event photo counts successfully reconciled from database state',
      reconciled,
    });
  } catch (error) {
    logger.error(`Error reconciling event counts: ${error.message}`);
    res.status(500).json({ message: 'Error reconciling event counts' });
  }
};

const getFailedPhotos = async (req, res) => {
  const { eventId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const failedRaw = await Photo.find({ event: eventId, status: 'failed' })
      .select('_id originalPath storageKey processingError processingAttempts metadata createdAt updatedAt')
      .sort({ updatedAt: -1 })
      .lean();

    const photos = failedRaw.map((p) => ({
      _id: p._id,
      filename: path.basename(p.storageKey || p.originalPath || String(p._id)),
      processingError: p.processingError,
      processingAttempts: p.processingAttempts,
      metadata: p.metadata,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));

    res.status(200).json({ count: photos.length, photos });
  } catch (error) {
    logger.error(`Error retrieving failed photos: ${error.message}`);
    res.status(500).json({ message: 'Error fetching failed photos' });
  }
};

const retryFailedPhotos = async (req, res) => {
  const { eventId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const failedPhotos = await Photo.find({ event: eventId, status: 'failed' });
    if (failedPhotos.length === 0) {
      return res.status(200).json({ message: 'No failed photos to retry', retriedCount: 0 });
    }

    let retriedCount = 0;
    for (const photo of failedPhotos) {
      photo.status = 'queued';
      photo.processingError = null;
      photo.processingAttempts = 0; // Reset attempts so retried items get fresh retries
      await photo.save();

      await photoQueue.add(
        'process-photo',
        { photoId: photo._id, filePath: photo.originalPath, eventId },
        { jobId: `photo:${photo._id}` }
      );
      retriedCount++;
    }

    await event.reconcileCounts();

    res.status(200).json({
      message: `Enqueued ${retriedCount} failed photos for retry`,
      retriedCount,
    });
  } catch (error) {
    logger.error(`Error retrying failed photos: ${error.message}`);
    res.status(500).json({ message: 'Error retrying failed photos' });
  }
};

const publishEvent = async (req, res) => {
  const { eventId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const summary = await event.reconcileCounts();

    if (summary.total === 0) {
      return res.status(400).json({
        message: 'Cannot publish an empty event. Upload photographs first.',
        details: summary,
      });
    }

    if (summary.completed < summary.total || summary.failed > 0 || summary.processing > 0 || summary.queued > 0) {
      return res.status(400).json({
        message: 'Event cannot be published: AI facial indexing is still in progress or contains failed items.',
        details: {
          total: summary.total,
          completed: summary.completed,
          queued: summary.queued,
          processing: summary.processing,
          failed: summary.failed,
          pending: summary.total - summary.completed,
        },
      });
    }

    event.status = 'published';
    event.isPublished = true;
    event.publishedAt = new Date();
    await event.save();

    logger.info(`Event ${eventId} successfully PUBLISHED by admin ${req.user._id}`);

    res.status(200).json({
      message: 'Event successfully published. Guests may now access the private gallery.',
      event,
    });
  } catch (error) {
    logger.error(`Error publishing event: ${error.message}`);
    res.status(500).json({ message: 'Error publishing event' });
  }
};

const archiveEvent = async (req, res) => {
  const { eventId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  try {
    const event = await Event.findOneAndUpdate(
      { _id: eventId, studioAdmin: req.user._id },
      { status: 'archived', isPublished: false },
      { returnDocument: 'after' }
    );
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }
    res.status(200).json({ message: 'Event archived successfully', event });
  } catch (error) {
    logger.error(`Error archiving event: ${error.message}`);
    res.status(500).json({ message: 'Error archiving event' });
  }
};

/**
 * Legacy batch upload endpoint — hardened with ownership check and magic-byte validation
 */
const uploadPhotos = async (req, res) => {
  const { eventId } = req.body || {};
  const files = req.files;

  if (!eventId || !mongoose.Types.ObjectId.isValid(eventId) || !files || files.length === 0) {
    return res.status(400).json({ message: 'Valid Event ID and files are required' });
  }

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }
    if (event.status === 'archived') {
      return res.status(400).json({ message: 'Cannot upload photos to an archived event.' });
    }

    const photoJobs = [];
    const rejected = [];

    for (const file of files) {
      const validation = await imageValidator.validateImagePayload(file.path, { maxFileSize: 50 * 1024 * 1024 });
      if (!validation.valid) {
        rejected.push({ filename: file.originalname, error: validation.error });
        continue;
      }

      const photo = await Photo.create({
        event: eventId,
        originalPath: file.path.replace(/\\/g, '/'),
        storageKey: `originals/${path.basename(file.path)}`,
        status: 'queued',
      });

      await photoQueue.add(
        'process-photo',
        { photoId: photo._id, filePath: file.path, eventId },
        { jobId: `photo:${photo._id}` }
      );
      photoJobs.push(photo._id);
    }

    if (photoJobs.length > 0) {
      await event.reconcileCounts();
    }

    res.status(photoJobs.length > 0 ? 202 : 400).json({
      message: `${photoJobs.length} photos uploaded and scheduled for processing`,
      photoIds: photoJobs,
      rejected,
    });
  } catch (error) {
    logger.error(`Error uploading photos: ${error.message}`);
    res.status(500).json({ message: 'Error uploading photos' });
  }
};

const processBatch = async (req, res) => {
  const { eventId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({ message: 'Invalid Event ID format.' });
  }

  const rawSize = parseInt(req.query.batchSize || req.body?.batchSize || '5', 10);
  const batchSize = Math.min(20, Math.max(1, Number.isFinite(rawSize) ? rawSize : 5));

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id }).lean();
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const results = await photoService.processBatch(eventId, batchSize);
    res.status(200).json({
      message: `Processed batch of ${results.claimed} photos.`,
      results,
    });
  } catch (err) {
    logger.error(`Error in processBatch: ${err.message}`);
    res.status(500).json({ message: 'Error processing photo batch.' });
  }
};

export default {
  createEvent,
  uploadPhotos,
  getEvents,
  getEventIngestionStatus,
  reconcileEventCounts,
  getFailedPhotos,
  retryFailedPhotos,
  processBatch,
  publishEvent,
  archiveEvent,
};
