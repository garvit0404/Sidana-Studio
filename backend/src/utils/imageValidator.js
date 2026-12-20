import fs from 'fs';
import sharp from 'sharp';
import logger from '../config/logger.js';

const MAX_PIXELS = 50_000_000; // 50 Megapixels max (decompression bomb defense)
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB hard safety ceiling
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

/**
 * Validates actual binary file signatures (Magic Bytes) with safe FD cleanup
 */
export const checkMagicBytes = (filePath) => {
  let fd;
  const buffer = Buffer.alloc(12);
  try {
    fd = fs.openSync(filePath, 'r');
    const bytesRead = fs.readSync(fd, buffer, 0, 12, 0);
    if (bytesRead < 12) {
      return { valid: false, error: 'File payload too small to be a valid image' };
    }
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, format: 'jpeg', mimetype: 'image/jpeg' };
  }

  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, format: 'png', mimetype: 'image/png' };
  }

  const isRiff = buffer.toString('ascii', 0, 4) === 'RIFF';
  const isWebp = buffer.toString('ascii', 8, 12) === 'WEBP';
  if (isRiff && isWebp) {
    return { valid: true, format: 'webp', mimetype: 'image/webp' };
  }

  return { valid: false, error: 'Invalid file signature (magic bytes mismatch)' };
};

/**
 * Validates image integrity, format allowlist, dimensions, and decompression-bomb limits via Sharp
 */
export const validateImagePayload = async (filePath, options = { removeOnFail: true }) => {
  try {
    const stats = fs.statSync(filePath);
    const maxBytes = options.maxFileSize || MAX_FILE_SIZE;
    if (stats.size > maxBytes) {
      throw new Error(`File size ${stats.size} exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))}MB`);
    }
    if (stats.size < 12) {
      throw new Error('File payload too small to be a valid image');
    }

    const signature = checkMagicBytes(filePath);
    if (!signature.valid) {
      throw new Error(signature.error);
    }

    const metadata = await sharp(filePath, {
      failOnError: true,
      limitInputPixels: MAX_PIXELS,
    }).metadata();

    if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
      throw new Error(`Unsupported decoded image format: ${metadata.format || 'unknown'}`);
    }

    if (!metadata.width || !metadata.height) {
      throw new Error('Unable to decode image dimensions');
    }

    const totalPixels = metadata.width * metadata.height;
    if (totalPixels > MAX_PIXELS) {
      throw new Error(`Image resolution (${metadata.width}x${metadata.height}) exceeds decompression bomb safety limit`);
    }

    return {
      valid: true,
      format: metadata.format,
      mimetype: `image/${metadata.format}`,
      width: metadata.width,
      height: metadata.height,
      size: stats.size,
    };
  } catch (err) {
    logger.warn(`Image payload validation failed for ${filePath}: ${err.message}`);
    if (options.removeOnFail !== false && fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch {}
    }
    return { valid: false, error: err.message };
  }
};

export default {
  checkMagicBytes,
  validateImagePayload,
  ALLOWED_FORMATS,
};
