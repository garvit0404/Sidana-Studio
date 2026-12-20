import fs from 'fs';
import path from 'path';
import logger from '../config/logger.js';

/**
 * DreamHost Self-Managed VPS Target Resource Profile (Ubuntu 24.04 LTS)
 * Specifications: 2 vCPU, 4 GiB RAM, 75 GB NVMe SSD
 */
export const HOSTING_LIMITS = {
  cpuCoreEquivalent: 2,
  maxMemoryMb: 4096,
  warningHeapMb: 1024,
  maxStorageGb: 75,
  maxUploadBatchSize: parseInt(process.env.UPLOAD_BATCH_SIZE || '25', 10),
  defaultQueueConcurrency: 1,
};

export const getMemoryUsage = () => {
  const mem = process.memoryUsage();
  return {
    rssMb: Math.round(mem.rss / 1024 / 1024),
    heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
    heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
    externalMb: Math.round(mem.external / 1024 / 1024),
    arrayBuffersMb: Math.round((mem.arrayBuffers || 0) / 1024 / 1024),
  };
};

export const checkMemoryPressure = (thresholdMb = HOSTING_LIMITS.warningHeapMb) => {
  const stats = getMemoryUsage();
  if (stats.heapUsedMb > thresholdMb || stats.rssMb > HOSTING_LIMITS.maxMemoryMb * 0.6) {
    logger.warn(
      `Resource warning: High memory usage detected (Heap: ${stats.heapUsedMb}MB / RSS: ${stats.rssMb}MB).`
    );
    if (typeof global.gc === 'function') {
      try {
        global.gc();
        const afterGc = getMemoryUsage();
        logger.info(`Manual GC invoked: Heap reduced from ${stats.heapUsedMb}MB to ${afterGc.heapUsedMb}MB`);
      } catch (err) {
        logger.warn(`GC execution failed: ${err.message}`);
      }
    }
    return true;
  }
  return false;
};

export const cleanupTempFiles = (dirPath = process.env.TEMP_PATH || 'uploads/temp', maxAgeMs = 60 * 60 * 1000) => {
  const resolved = path.resolve(dirPath);
  if (!fs.existsSync(resolved)) return { cleaned: 0, bytesFreed: 0 };

  let cleaned = 0;
  let bytesFreed = 0;
  const now = Date.now();

  try {
    const files = fs.readdirSync(resolved);
    for (const file of files) {
      const fullPath = path.join(resolved, file);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && now - stat.mtimeMs > maxAgeMs) {
          bytesFreed += stat.size;
          fs.unlinkSync(fullPath);
          cleaned++;
        }
      } catch {}
    }
  } catch (err) {
    logger.warn(`Temp cleanup error in ${resolved}: ${err.message}`);
  }

  if (cleaned > 0) {
    logger.info(`Cleaned up ${cleaned} stale temp files (${(bytesFreed / 1024 / 1024).toFixed(2)} MB freed)`);
  }

  return { cleaned, bytesFreed };
};

export default {
  HOSTING_LIMITS,
  getMemoryUsage,
  checkMemoryPressure,
  cleanupTempFiles,
};
