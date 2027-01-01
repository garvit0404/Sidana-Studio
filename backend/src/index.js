import 'dotenv/config';
import app from './app.js';
import connectDB, { closeDB } from './config/db.js';
import logger from './config/logger.js';
import { getRecognitionProvider, getActiveEngineInfo } from './services/recognition/index.js';
import photoQueue from './config/queue.js';
import { runBiometricCleanup } from './services/biometricCleanupService.js';
import { cleanupAbandonedUploads } from './controllers/uploadController.js';
import { cleanupTempFiles } from './utils/resourceMonitor.js';

const PORT = parseInt(process.env.PORT || '5000', 10);
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '127.0.0.1' : '127.0.0.1');
const WORKER_MODE = process.env.WORKER_MODE || 'embedded'; // 'embedded' | 'external'

let server = null;
let biometricCleanupTimer = null;
let uploadCleanupTimer = null;
let shuttingDown = false;

const scheduleMaintenanceTasks = () => {
  // 1. Run daily biometric retention cleanup (30-day expiry enforcement)
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  biometricCleanupTimer = setInterval(() => {
    runBiometricCleanup().catch((err) => {
      logger.error(`Scheduled biometric cleanup failed: ${err.message}`);
    });
  }, ONE_DAY_MS);
  if (typeof biometricCleanupTimer.unref === 'function') biometricCleanupTimer.unref();

  // 2. Run hourly abandoned upload & stale temp file cleanup
  const ONE_HOUR_MS = 60 * 60 * 1000;
  uploadCleanupTimer = setInterval(() => {
    cleanupAbandonedUploads().catch((err) => {
      logger.error(`Scheduled abandoned upload cleanup failed: ${err.message}`);
    });
    cleanupTempFiles(process.env.TEMP_PATH || 'uploads/temp', ONE_HOUR_MS);
  }, ONE_HOUR_MS);
  if (typeof uploadCleanupTimer.unref === 'function') uploadCleanupTimer.unref();
};

const gracefulShutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  if (biometricCleanupTimer) clearInterval(biometricCleanupTimer);
  if (uploadCleanupTimer) clearInterval(uploadCleanupTimer);

  try {
    if (server) {
      await new Promise((resolve) => {
        server.close(() => {
          logger.info('HTTP server closed.');
          resolve();
        });
        // Safety cap so shutdown never hangs indefinitely
        setTimeout(resolve, 10000).unref();
      });
    }

    if (WORKER_MODE === 'embedded') {
      await photoQueue.close(10000);
    }

    await closeDB();
    logger.info('Graceful shutdown completed.');
    process.exit(0);
  } catch (err) {
    logger.error(`Error during graceful shutdown: ${err.message}`);
    process.exit(1);
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled Promise Rejection: ${reason instanceof Error ? reason.stack || reason.message : String(reason)}`);
});
process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.stack || err.message}`);
  gracefulShutdown('uncaughtException');
});

const startServer = async () => {
  try {
    await connectDB();

    // Load active AI recognition provider eagerly (ZERO silent fallback to face-api!)
    const provider = getRecognitionProvider();
    await provider.loadModels();
    const engineInfo = getActiveEngineInfo();
    logger.info(
      `Recognition engine initialized: engine=${engineInfo.engine}, modelVersion=${engineInfo.modelVersion}, dim=${engineInfo.embeddingDim}, threshold=${engineInfo.threshold}`
    );

    // In embedded mode, recover pending/interrupted jobs directly in-process.
    // In external mode (recommended for VPS), dedicated worker.js claims jobs from MongoDB.
    if (WORKER_MODE === 'embedded') {
      await photoQueue.recoverJobs();
    } else {
      logger.info('WORKER_MODE=external: Skipping embedded job queue recovery (handled by dedicated worker process).');
    }

    // Run startup cleanup sweep (non-blocking)
    runBiometricCleanup().catch((err) => logger.warn(`Startup biometric cleanup warning: ${err.message}`));
    cleanupAbandonedUploads().catch((err) => logger.warn(`Startup upload cleanup warning: ${err.message}`));
    scheduleMaintenanceTasks();

    server = app.listen(PORT, HOST, () => {
      logger.info(`Server running on http://${HOST}:${PORT} (workerMode=${WORKER_MODE})`);
    });
  } catch (error) {
    logger.error(`Error starting server: ${error.message}`);
    process.exit(1);
  }
};

startServer();
