import 'dotenv/config';
import validateEnv from './config/envValidator.js';
import connectDB, { closeDB } from './config/db.js';
import logger from './config/logger.js';
import { getRecognitionProvider, getActiveEngineInfo } from './services/recognition/index.js';
import photoService from './services/photoService.js';
import Photo from './models/Photo.js';
import Event from './models/Event.js';
import StudioSettings from './models/StudioSettings.js';
import { checkMemoryPressure } from './utils/resourceMonitor.js';

/**
 * Dedicated Standalone MongoDB-Backed AI Worker Process (Zero Redis / Zero BullMQ)
 *
 * Isolates CPU-intensive TensorFlow.js / Sharp photo indexing from the Express HTTP API
 * so guest galleries, authentication, and media delivery stay responsive on 2 vCPU / 4 GB VPS.
 *
 * Run with: npm run worker (or PM2 process sidana-worker with instances: 1)
 */

validateEnv();

const POLL_INTERVAL_MS = parseInt(process.env.WORKER_POLL_MS || '3000', 10);
const MAX_ATTEMPTS = parseInt(process.env.QUEUE_MAX_ATTEMPTS || '3', 10);
const STALE_PROCESSING_MS = 10 * 60 * 1000; // 10 minutes

let isRunning = false;
let isShuttingDown = false;
let pollTimer = null;

async function recoverStaleJobs() {
  const staleCutoff = new Date(Date.now() - STALE_PROCESSING_MS);
  const stale = await Photo.find({
    status: 'processing',
    $or: [
      { processingStartedAt: { $lt: staleCutoff } },
      { processingStartedAt: { $exists: false } },
    ],
  }).limit(200);

  const touchedEvents = new Set();
  for (const photo of stale) {
    touchedEvents.add(photo.event.toString());
    if (photo.processingAttempts < MAX_ATTEMPTS) {
      await Photo.findByIdAndUpdate(photo._id, {
        $set: { status: 'queued', processingError: 'Recovered stale processing job after worker restart.' },
      });
    } else {
      await Photo.findByIdAndUpdate(photo._id, {
        $set: { status: 'failed', processingError: 'Exceeded max retry attempts after worker restart.' },
      });
    }
  }

  for (const eventId of touchedEvents) {
    const ev = await Event.findById(eventId);
    if (ev) await ev.reconcileCounts().catch(() => {});
  }

  if (stale.length > 0) {
    logger.info(`Worker startup recovery processed ${stale.length} stale jobs.`);
  }
}

async function claimAndProcessNext() {
  if (isShuttingDown || isRunning) return;
  isRunning = true;

  try {
    // Respect admin pause toggle stored in MongoDB
    const paused = await StudioSettings.exists({ workerPaused: true });
    if (paused) {
      isRunning = false;
      return;
    }

    const photo = await Photo.findOneAndUpdate(
      { status: 'queued', isDeleted: { $ne: true } },
      { $set: { status: 'processing', processingStartedAt: new Date() } },
      { sort: { createdAt: 1 }, returnDocument: 'after' }
    );

    if (!photo) {
      isRunning = false;
      return;
    }

    try {
      await photoService.processSinglePhoto(photo._id, photo.originalPath, photo.event, {
        alreadyClaimed: true,
        previousStatus: 'queued',
      });
      checkMemoryPressure();
    } catch (err) {
      if (photo.processingAttempts + 1 < MAX_ATTEMPTS) {
        logger.warn(`Worker scheduling retry for photo ${photo._id} (${err.message})`);
        await Photo.findByIdAndUpdate(photo._id, {
          $set: { status: 'queued', processingError: `Retry pending: ${err.message}` },
        }).catch(() => {});
      } else {
        logger.error(`Worker marked photo ${photo._id} permanently failed after ${MAX_ATTEMPTS} attempts.`);
      }
    }
  } catch (err) {
    logger.error(`Worker loop error: ${err.message}`);
  } finally {
    isRunning = false;
    if (!isShuttingDown) {
      // Immediately check for next queued photo without sleeping if work remains
      setImmediate(() => {
        if (!isShuttingDown) {
          Photo.exists({ status: 'queued' })
            .then((hasMore) => {
              if (hasMore && !isShuttingDown) claimAndProcessNext();
            })
            .catch(() => {});
        }
      });
    }
  }
}

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info(`Worker received ${signal}. Waiting for active photo to finish...`);
  if (pollTimer) clearInterval(pollTimer);

  const deadline = Date.now() + 30_000;
  while (isRunning && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 250));
  }

  await closeDB();
  logger.info('Worker shutdown completed cleanly.');
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

async function startWorker() {
  try {
    await connectDB();
    const provider = getRecognitionProvider();
    await provider.loadModels();
    await recoverStaleJobs();

    const engineInfo = getActiveEngineInfo();
    logger.info(
      `Dedicated AI Worker started (engine=${engineInfo.engine}, modelVersion=${engineInfo.modelVersion}, threshold=${engineInfo.threshold}, poll=${POLL_INTERVAL_MS}ms, concurrency=1, maxAttempts=${MAX_ATTEMPTS})`
    );
    pollTimer = setInterval(claimAndProcessNext, POLL_INTERVAL_MS);
    claimAndProcessNext();
  } catch (err) {
    logger.error(`Worker failed to start: ${err.message}`);
    process.exit(1);
  }
}

startWorker();
