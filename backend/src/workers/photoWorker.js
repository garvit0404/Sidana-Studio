import photoQueue from '../config/queue.js';
import logger from '../config/logger.js';

/**
 * In-Process Photo Worker
 * In the simplified single-event architecture, photo processing runs in-process
 * through the bounded JavaScript InProcessPhotoQueue (concurrency: 1) without
 * requiring Redis, BullMQ, or a separate daemon process.
 */
logger.info('In-process PhotoWorker bound to InProcessPhotoQueue (Redis/BullMQ disabled)');

export default photoQueue;
