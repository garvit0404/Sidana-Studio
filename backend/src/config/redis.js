import logger from './logger.js';

/**
 * Legacy Redis Stub
 * Redis and BullMQ have been replaced by the in-process JavaScript queue (queue.js)
 * for single-event, low-resource deployment (e.g., shared hosting).
 */
logger.info('Redis infrastructure bypassed: Using in-process JavaScript queue.');

const redisConnection = null;
const redisConfig = null;

export { redisConnection, redisConfig };
export default redisConnection;
