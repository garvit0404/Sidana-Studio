import EventEmitter from 'events';
import mongoose from 'mongoose';
import logger from './logger.js';
import Photo from '../models/Photo.js';
import Event from '../models/Event.js';
import photoService from '../services/photoService.js';
import { checkMemoryPressure } from '../utils/resourceMonitor.js';

/**
 * In-Process Bounded, Restart-Safe Photo Processing Queue
 *
 * When WORKER_MODE=external, jobs remain persisted in MongoDB ('queued')
 * and are claimed atomically by the dedicated worker.js process.
 * When WORKER_MODE=embedded (default for dev), this in-process queue executes
 * jobs with bounded concurrency=1 and clean retry timer management.
 */
class InProcessPhotoQueue extends EventEmitter {
  constructor(options = {}) {
    super();
    this.concurrency = parseInt(options.concurrency || process.env.QUEUE_CONCURRENCY || '1', 10);
    this.maxAttempts = parseInt(options.maxAttempts || process.env.QUEUE_MAX_ATTEMPTS || '3', 10);
    this.baseBackoffMs = parseInt(options.baseBackoffMs || process.env.QUEUE_BACKOFF_MS || '2000', 10);

    this.queue = [];
    this.activeJobs = new Map();
    this.retryTimers = new Map(); // jobId -> Timeout
    this.isPaused = false;
    this.isShuttingDown = false;
    this.isRecovering = false;

    logger.info(`In-process PhotoQueue initialized (Concurrency: ${this.concurrency}, Max Attempts: ${this.maxAttempts})`);
  }

  async add(name, data, options = {}) {
    if (this.isShuttingDown) {
      throw new Error('Queue is shutting down. Cannot accept new jobs.');
    }

    const { photoId, filePath, eventId } = data;
    const jobId = options.jobId || `photo:${photoId}`;

    // In external worker mode, durable MongoDB state ('queued') is the queue!
    if (process.env.WORKER_MODE === 'external') {
      logger.info(`WORKER_MODE=external: Job ${jobId} persisted in MongoDB for dedicated worker.`);
      return { id: jobId, status: 'queued-external' };
    }

    if (this.activeJobs.has(jobId) || this.retryTimers.has(jobId)) {
      logger.info(`Job ${jobId} is currently active or awaiting retry. Skipping duplicate enqueue.`);
      return { id: jobId, status: 'active' };
    }

    if (this.queue.some((j) => j.id === jobId)) {
      logger.info(`Job ${jobId} is already in the pending queue. Skipping duplicate enqueue.`);
      return { id: jobId, status: 'queued' };
    }

    const job = {
      id: jobId,
      name: name || 'process-photo',
      data: { photoId, filePath, eventId },
      attempts: 0,
      enqueuedAt: new Date(),
    };

    this.queue.push(job);
    logger.info(`Enqueued job ${jobId} for photo ${photoId} (Queue length: ${this.queue.length})`);
    this.emit('waiting', { jobId });

    setImmediate(() => this._processNext());
    return { id: jobId };
  }

  async _processNext() {
    if (this.isPaused || this.isShuttingDown || this.isRecovering) {
      return;
    }
    if (this.activeJobs.size >= this.concurrency || this.queue.length === 0) {
      return;
    }
    if (mongoose.connection.readyState !== 1) {
      return;
    }

    const job = this.queue.shift();
    this.activeJobs.set(job.id, job);

    logger.info(
      `In-process worker started job ${job.id} (photo: ${job.data.photoId}, attempt ${job.attempts + 1}/${this.maxAttempts})`
    );

    try {
      const result = await photoService.processSinglePhoto(
        job.data.photoId,
        job.data.filePath,
        job.data.eventId
      );

      this.activeJobs.delete(job.id);
      logger.info(`Job ${job.id} completed successfully`);
      this.emit('completed', { jobId: job.id, photoId: job.data.photoId, result });
      checkMemoryPressure();
    } catch (err) {
      this.activeJobs.delete(job.id);
      job.attempts += 1;

      logger.error(`Job ${job.id} failed on attempt ${job.attempts}: ${err.message}`);

      if (this.isShuttingDown || mongoose.connection.readyState !== 1) {
        return;
      }

      if (job.attempts < this.maxAttempts) {
        const delay = this.baseBackoffMs * Math.pow(2, job.attempts - 1);
        logger.info(`Scheduling retry for job ${job.id} in ${delay}ms`);

        await Photo.findByIdAndUpdate(job.data.photoId, {
          $set: { status: 'queued', processingError: `Retry scheduled (Attempt ${job.attempts}): ${err.message}` },
        }).catch(() => {});

        const timer = setTimeout(() => {
          this.retryTimers.delete(job.id);
          if (!this.isShuttingDown && mongoose.connection.readyState === 1) {
            this.queue.push(job);
            this.emit('retry', { jobId: job.id, attempt: job.attempts });
            setImmediate(() => this._processNext());
          }
        }, delay);
        if (typeof timer.unref === 'function') timer.unref();
        this.retryTimers.set(job.id, timer);
      } else {
        logger.error(`Job ${job.id} exceeded maximum retry attempts (${this.maxAttempts}). Marked as failed.`);
        this.emit('failed', { jobId: job.id, error: err.message });
      }
    }

    setImmediate(() => this._processNext());
  }

  /**
   * Bounded restart recovery: recovers interrupted ('processing') and pending ('queued') photos.
   */
  async recoverJobs(maxRecover = 500) {
    this.isRecovering = true;
    logger.info('Scanning database for interrupted or pending photo processing jobs...');

    let recoveredInterrupted = 0;
    let recoveredQueued = 0;
    const touchedEvents = new Set();

    try {
      const interruptedPhotos = await Photo.find({ status: 'processing' }).limit(maxRecover);
      for (const photo of interruptedPhotos) {
        touchedEvents.add(photo.event.toString());
        if (photo.processingAttempts < this.maxAttempts) {
          await Photo.findByIdAndUpdate(photo._id, {
            $set: { status: 'queued', processingError: 'Interrupted by server restart. Scheduled for recovery.' },
          });
          await this.add('process-photo', {
            photoId: photo._id,
            filePath: photo.originalPath,
            eventId: photo.event,
          }, { jobId: `photo:${photo._id}` });
          recoveredInterrupted++;
        } else {
          await Photo.findByIdAndUpdate(photo._id, {
            $set: { status: 'failed', processingError: 'Interrupted by server restart and exceeded max retry attempts.' },
          });
        }
      }

      const pendingPhotos = await Photo.find({ status: 'queued' }).sort({ createdAt: 1 }).limit(maxRecover);
      for (const photo of pendingPhotos) {
        const jobId = `photo:${photo._id}`;
        if (!this.queue.some((j) => j.id === jobId) && !this.activeJobs.has(jobId) && !this.retryTimers.has(jobId)) {
          await this.add('process-photo', {
            photoId: photo._id,
            filePath: photo.originalPath,
            eventId: photo.event,
          }, { jobId });
          recoveredQueued++;
        }
      }

      for (const eventId of touchedEvents) {
        const ev = await Event.findById(eventId);
        if (ev) await ev.reconcileCounts().catch(() => {});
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

  getStats() {
    return {
      type: process.env.WORKER_MODE === 'external' ? 'external-mongo-worker' : 'in-process-js',
      concurrency: this.concurrency,
      pendingCount: this.queue.length,
      activeCount: this.activeJobs.size,
      retryScheduledCount: this.retryTimers.size,
      isPaused: this.isPaused,
    };
  }

  pause() {
    this.isPaused = true;
    logger.info('Photo processing queue paused.');
  }

  resume() {
    this.isPaused = false;
    logger.info('Photo processing queue resumed.');
    setImmediate(() => this._processNext());
  }

  async close(timeoutMs = 5000) {
    this.isShuttingDown = true;
    logger.info('Photo processing queue closing...');

    // Cancel pending retry timers immediately
    for (const timer of this.retryTimers.values()) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
    this.queue = [];

    if (this.activeJobs.size === 0) return;

    const start = Date.now();
    while (this.activeJobs.size > 0 && Date.now() - start < timeoutMs) {
      await new Promise((r) => setTimeout(r, 200));
    }

    if (this.activeJobs.size > 0) {
      logger.warn(`Photo queue closed with ${this.activeJobs.size} jobs still active after ${timeoutMs}ms.`);
    } else {
      logger.info('Photo queue closed cleanly.');
    }
  }
}

const photoQueue = new InProcessPhotoQueue();

export { photoQueue, InProcessPhotoQueue };
export default photoQueue;
