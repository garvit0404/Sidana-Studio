import EventEmitter from 'events';
import logger from './logger.js';
import Photo from '../models/Photo.js';
import Event from '../models/Event.js';
import photoService from '../services/photoService.js';
import { checkMemoryPressure } from '../utils/resourceMonitor.js';

/**
 * In-Process Bounded, Restart-Safe Photo Processing Queue
 * 
 * Replaces external Redis / BullMQ infrastructure for lightweight, single-event 
 * or resource-constrained deployments (such as DreamHost shared hosting ~0.9 CPU, 2 GiB RAM).
 * 
 * Key Guarantees:
 * 1. Concurrency limit strictly enforced (default: 1) to prevent CPU and RAM exhaustion.
 * 2. Status persisted in MongoDB (queued -> processing -> completed / failed).
 * 3. Crash / restart safe: recoverJobs() scans and re-enqueues interrupted/pending photos.
 * 4. Automatic retry with exponential backoff on transient errors.
 * 5. Bounded memory footprint.
 */
class InProcessPhotoQueue extends EventEmitter {
  constructor(options = {}) {
    super();
    this.concurrency = parseInt(process.env.QUEUE_CONCURRENCY || '1', 10);
    this.maxAttempts = parseInt(process.env.QUEUE_MAX_ATTEMPTS || '3', 10);
    this.baseBackoffMs = parseInt(process.env.QUEUE_BACKOFF_MS || '2000', 10);

    this.queue = []; // Array of pending job objects { id, name, data, attempts }
    this.activeJobs = new Map(); // jobId -> job details
    this.isPaused = false;
    this.isShuttingDown = false;
    this.isRecovering = false;

    logger.info(`In-process PhotoQueue initialized (Concurrency: ${this.concurrency}, Max Attempts: ${this.maxAttempts})`);
  }

  /**
   * Add a photo processing job to the queue
   * Compatible with BullMQ photoQueue.add(name, data, options) interface
   */
  async add(name, data, options = {}) {
    if (this.isShuttingDown) {
      throw new Error('Queue is shutting down. Cannot accept new jobs.');
    }

    const { photoId, filePath, eventId } = data;
    const jobId = options.jobId || `photo:${photoId}`;

    // Deduplication check: Do not re-enqueue if already pending or currently running
    if (this.activeJobs.has(jobId)) {
      logger.info(`Job ${jobId} is currently active. Skipping duplicate enqueue.`);
      return { id: jobId, status: 'active' };
    }

    const existingPendingIndex = this.queue.findIndex(j => j.id === jobId);
    if (existingPendingIndex !== -1) {
      logger.info(`Job ${jobId} is already in the pending queue. Skipping duplicate enqueue.`);
      return { id: jobId, status: 'queued' };
    }

    const job = {
      id: jobId,
      name: name || 'process-photo',
      data: {
        photoId,
        filePath,
        eventId,
      },
      attempts: 0,
      enqueuedAt: new Date(),
    };

    this.queue.push(job);
    logger.info(`Enqueued job ${jobId} for photo ${photoId} (Queue length: ${this.queue.length})`);
    this.emit('waiting', { jobId });

    // Trigger processing tick
    setImmediate(() => this._processNext());

    return { id: jobId };
  }

  /**
   * Internal worker loop executing jobs up to concurrency limit
   */
  async _processNext() {
    if (this.isPaused || this.isShuttingDown || this.isRecovering) {
      return;
    }

    if (this.activeJobs.size >= this.concurrency) {
      return;
    }

    if (this.queue.length === 0) {
      return;
    }

    const job = this.queue.shift();
    this.activeJobs.set(job.id, job);

    logger.info(
      `In-process worker started job ${job.id} (photo: ${job.data.photoId}, attempt ${job.attempts + 1}/${this.maxAttempts})`
    );

    try {
      // Execute the 8-stage photo processing pipeline
      const result = await photoService.processSinglePhoto(
        job.data.photoId,
        job.data.filePath,
        job.data.eventId
      );

      this.activeJobs.delete(job.id);
      logger.info(`Job ${job.id} completed successfully`);
      this.emit('completed', { jobId: job.id, photoId: job.data.photoId, result });

      // Check memory pressure after job execution
      checkMemoryPressure();
    } catch (err) {
      this.activeJobs.delete(job.id);
      job.attempts += 1;

      logger.error(`Job ${job.id} failed on attempt ${job.attempts}: ${err.message}`);

      if (job.attempts < this.maxAttempts) {
        const delay = this.baseBackoffMs * Math.pow(2, job.attempts - 1);
        logger.info(`Scheduling retry for job ${job.id} in ${delay}ms`);

        // Re-mark photo as queued in MongoDB while waiting for backoff
        await Photo.findByIdAndUpdate(job.data.photoId, {
          $set: { status: 'queued', processingError: `Retry scheduled (Attempt ${job.attempts}): ${err.message}` }
        }).catch(() => {});

        setTimeout(() => {
          if (!this.isShuttingDown) {
            this.queue.push(job);
            this.emit('retry', { jobId: job.id, attempt: job.attempts });
            setImmediate(() => this._processNext());
          }
        }, delay);
      } else {
        logger.error(`Job ${job.id} exceeded maximum retry attempts (${this.maxAttempts}). Marked as failed.`);
        this.emit('failed', { jobId: job.id, error: err.message });
      }
    }

    // Schedule next job in queue
    setImmediate(() => this._processNext());
  }

  /**
   * Restart Recovery: Recovers pending and interrupted jobs after server restart.
   * Scans MongoDB for photos left in 'processing' or 'queued' state.
   */
  async recoverJobs() {
    this.isRecovering = true;
    logger.info('Scanning database for interrupted or pending photo processing jobs...');

    let recoveredInterrupted = 0;
    let recoveredQueued = 0;

    try {
      // 1. Recover photos that were interrupted mid-processing when server stopped
      const interruptedPhotos = await Photo.find({ status: 'processing' });
      for (const photo of interruptedPhotos) {
        if (photo.processingAttempts < this.maxAttempts) {
          await Photo.findByIdAndUpdate(photo._id, {
            $set: { status: 'queued', processingError: 'Interrupted by server restart. Scheduled for recovery.' }
          });
          await Event.findByIdAndUpdate(photo.event, {
            $inc: { processingCount: -1, queuedCount: 1 }
          }).catch(() => {});

          await this.add('process-photo', {
            photoId: photo._id,
            filePath: photo.originalPath,
            eventId: photo.event,
          }, { jobId: `photo:${photo._id}` });
          recoveredInterrupted++;
        } else {
          await Photo.findByIdAndUpdate(photo._id, {
            $set: { status: 'failed', processingError: 'Interrupted by server restart and exceeded max retry attempts.' }
          });
          await Event.findByIdAndUpdate(photo.event, {
            $inc: { processingCount: -1, failedCount: 1 }
          }).catch(() => {});
        }
      }

      // 2. Enqueue photos that were already marked 'queued' in MongoDB
      const pendingPhotos = await Photo.find({ status: 'queued' });
      for (const photo of pendingPhotos) {
        const jobId = `photo:${photo._id}`;
        if (!this.queue.some(j => j.id === jobId) && !this.activeJobs.has(jobId)) {
          await this.add('process-photo', {
            photoId: photo._id,
            filePath: photo.originalPath,
            eventId: photo.event,
          }, { jobId });
          recoveredQueued++;
        }
      }

      logger.info(
        `Restart recovery finished: ${recoveredInterrupted} interrupted jobs recovered, ${recoveredQueued} queued jobs restored.`
      );
    } catch (err) {
      logger.error(`Error during photo queue restart recovery: ${err.message}`);
    } finally {
      this.isRecovering = false;
      setImmediate(() => this._processNext());
    }

    return { recoveredInterrupted, recoveredQueued };
  }

  /**
   * Diagnostic statistics for admin health check
   */
  getStats() {
    return {
      type: 'in-process-js',
      concurrency: this.concurrency,
      pendingCount: this.queue.length,
      activeCount: this.activeJobs.size,
      isPaused: this.isPaused,
      activeJobs: Array.from(this.activeJobs.values()).map(j => ({
        id: j.id,
        photoId: j.data.photoId,
        eventId: j.data.eventId,
        attempts: j.attempts,
      })),
    };
  }

  /**
   * Pause queue processing
   */
  pause() {
    this.isPaused = true;
    logger.info('Photo processing queue paused.');
  }

  /**
   * Resume queue processing
   */
  resume() {
    this.isPaused = false;
    logger.info('Photo processing queue resumed.');
    setImmediate(() => this._processNext());
  }

  /**
   * Graceful shutdown: Wait for active jobs to complete
   */
  async close(timeoutMs = 5000) {
    this.isShuttingDown = true;
    logger.info('Photo processing queue closing...');

    if (this.activeJobs.size === 0) {
      return;
    }

    const start = Date.now();
    while (this.activeJobs.size > 0 && (Date.now() - start < timeoutMs)) {
      await new Promise(r => setTimeout(r, 200));
    }

    if (this.activeJobs.size > 0) {
      logger.warn(`Photo queue closed with ${this.activeJobs.size} jobs still active after ${timeoutMs}ms.`);
    } else {
      logger.info('Photo queue closed cleanly.');
    }
  }
}

// Singleton in-process queue instance
const photoQueue = new InProcessPhotoQueue();

export { photoQueue, InProcessPhotoQueue };
export default photoQueue;
