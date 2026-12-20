import Event from '../models/Event.js';
import Photo from '../models/Photo.js';
import { photoQueue } from '../config/queue.js';
import photoService from '../services/photoService.js';
import logger from '../config/logger.js';

const createEvent = async (req, res) => {
  const { name, date, description, coverImage } = req.body;
  
  try {
    const event = await Event.create({
      name,
      date,
      description,
      coverImage,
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
    const events = await Event.find({ studioAdmin: req.user._id })
      .select('name date description photoCount processedCount queuedCount processingCount completedCount failedCount status isPublished coverImage');
    res.status(200).json(events);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching events' });
  }
};

/**
 * Real-time Ingestion & Pipeline Status for an Event
 * GET /api/admin/events/:eventId/ingestion-status
 */
const getEventIngestionStatus = async (req, res) => {
  const { eventId } = req.params;

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    // Reconcile real-time photo counts
    const statusSummary = await event.reconcileCounts();

    // Fetch top failed photos for inspection
    const failedPhotos = await Photo.find({ event: eventId, status: 'failed' })
      .select('_id originalPath processingError processingAttempts updatedAt')
      .limit(50);

    const uploadProgress = event.photoCount > 0 ? 100 : 0;
    const processingProgress = event.photoCount > 0
      ? Math.round((event.completedCount / event.photoCount) * 100)
      : 0;

    res.status(200).json({
      event: {
        id: event._id,
        name: event.name,
        status: event.status,
        isPublished: event.isPublished,
        publishedAt: event.publishedAt,
      },
      counts: {
        total: event.photoCount,
        queued: event.queuedCount,
        processing: event.processingCount,
        completed: event.completedCount,
        failed: event.failedCount,
      },
      progress: {
        uploadProgress,
        processingProgress,
      },
      canPublish: event.photoCount > 0 && event.completedCount === event.photoCount && event.failedCount === 0,
      failedPhotos,
    });
  } catch (error) {
    logger.error(`Error retrieving ingestion status: ${error.message}`);
    res.status(500).json({ message: 'Error retrieving event ingestion status' });
  }
};

/**
 * Reconcile Photo Counts & Status from Actual Photo Documents
 * POST /api/admin/events/:eventId/reconcile
 */
const reconcileEventCounts = async (req, res) => {
  const { eventId } = req.params;

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const reconciled = await event.reconcileCounts();
    logger.info(`Reconciled event ${eventId} photo counts: ${JSON.stringify(reconciled)}`);

    res.status(200).json({
      message: 'Event photo counts successfully reconciled from database state',
      reconciled,
    });
  } catch (error) {
    logger.error(`Error reconciling event counts: ${error.message}`);
    res.status(500).json({ message: 'Error reconciling event counts' });
  }
};

/**
 * Inspect Failed Photos
 * GET /api/admin/events/:eventId/photos/failed
 */
const getFailedPhotos = async (req, res) => {
  const { eventId } = req.params;

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    const failed = await Photo.find({ event: eventId, status: 'failed' })
      .select('_id originalPath processingError processingAttempts metadata createdAt updatedAt')
      .sort({ updatedAt: -1 });

    res.status(200).json({
      count: failed.length,
      photos: failed,
    });
  } catch (error) {
    logger.error(`Error retrieving failed photos: ${error.message}`);
    res.status(500).json({ message: 'Error fetching failed photos' });
  }
};

/**
 * Retry Failed Photos in Queue
 * POST /api/admin/events/:eventId/retry-failed
 */
const retryFailedPhotos = async (req, res) => {
  const { eventId } = req.params;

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
      await photo.save();

      const jobId = `photo:${photo._id}`;
      await photoQueue.add(
        'process-photo',
        {
          photoId: photo._id,
          filePath: photo.originalPath,
          eventId,
        },
        { jobId }
      );
      retriedCount++;
    }

    // Atomically transition counts
    await Event.findByIdAndUpdate(eventId, {
      $inc: {
        failedCount: -retriedCount,
        queuedCount: retriedCount,
      },
      $set: { status: 'processing' },
    });

    res.status(200).json({
      message: `Enqueued ${retriedCount} failed photos for retry`,
      retriedCount,
    });
  } catch (error) {
    logger.error(`Error retrying failed photos: ${error.message}`);
    res.status(500).json({ message: 'Error retrying failed photos' });
  }
};

/**
 * Strict Event Publication Gate
 * PATCH /api/admin/events/:eventId/publish
 */
const publishEvent = async (req, res) => {
  const { eventId } = req.params;

  try {
    const event = await Event.findOne({ _id: eventId, studioAdmin: req.user._id });
    if (!event) {
      return res.status(404).json({ message: 'Event not found or unauthorized' });
    }

    // Reconcile live counts before gating
    const summary = await event.reconcileCounts();

    if (summary.total === 0) {
      return res.status(400).json({
        message: 'Cannot publish an empty event. Upload photographs first.',
        details: summary,
      });
    }

    // GATING REQUIREMENT: All photos must be completed; none can be queued, processing, or failed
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

    // Successful publication
    event.status = 'published';
    event.isPublished = true;
    event.publishedAt = new Date();
    await event.save();

    logger.info(`Event ${eventId} (${event.name}) successfully PUBLISHED by admin ${req.user._id}`);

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
    res.status(500).json({ message: 'Error archiving event' });
  }
};

// Legacy batch upload endpoint (kept for backward compatibility with 50-file limit)
const uploadPhotos = async (req, res) => {
  const { eventId } = req.body;
  const files = req.files;

  if (!eventId || !files || files.length === 0) {
    return res.status(400).json({ message: 'Event ID and files are required' });
  }

  try {
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    const photoJobs = [];
    for (const file of files) {
      const photo = await Photo.create({
        event: eventId,
        originalPath: file.path.replace(/\\/g, '/'),
        status: 'queued',
      });

      const jobId = `photo:${photo._id}`;
      await photoQueue.add(
        'process-photo',
        {
          photoId: photo._id,
          filePath: file.path,
          eventId: eventId,
        },
        { jobId }
      );
      photoJobs.push(photo._id);
    }

    await Event.findByIdAndUpdate(
      eventId,
      {
        $inc: { photoCount: files.length, queuedCount: files.length },
        $set: { status: 'processing' },
      }
    );

    res.status(202).json({
      message: `${files.length} photos uploaded and scheduled for processing`,
      photoIds: photoJobs,
    });
  } catch (error) {
    logger.error(`Error uploading photos: ${error.message}`);
    res.status(500).json({ message: 'Error uploading photos' });
  }
};

/**
 * Explicitly invoked bounded batch processing endpoint
 * POST /api/admin/events/:eventId/process-batch
 */
const processBatch = async (req, res) => {
  const { eventId } = req.params;
  const batchSize = Math.min(20, parseInt(req.query.batchSize || req.body.batchSize || '5', 10));

  try {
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
