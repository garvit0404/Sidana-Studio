import fs from 'fs';
import sharp from 'sharp';
import logger from '../config/logger.js';

const MAX_PIXELS = 50_000_000; // 50 Megapixels max (protects against decompression bombs)
const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB limit

/**
 * Validates actual binary file signatures (Magic Bytes)
 */
export const checkMagicBytes = (filePath) => {
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(12);
  fs.readSync(fd, buffer, 0, 12, 0);
  fs.closeSync(fd);

  // JPEG signature: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, format: 'jpeg', mimetype: 'image/jpeg' };
  }

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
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

  // WebP signature: RIFF....WEBP
  const isRiff = buffer.toString('ascii', 0, 4) === 'RIFF';
  const isWebp = buffer.toString('ascii', 8, 12) === 'WEBP';
  if (isRiff && isWebp) {
    return { valid: true, format: 'webp', mimetype: 'image/webp' };
  }

  return { valid: false, error: 'Invalid file signature (magic bytes mismatch)' };
};

/**
 * Validates image integrity, dimensions, and pixel limits via Sharp
 */
export const validateImagePayload = async (filePath) => {
  try {
    const stats = fs.statSync(filePath);
    if (stats.size > MAX_FILE_SIZE) {
      throw new Error(`File size ${stats.size} exceeds maximum allowed size of 100MB`);
    }

    if (stats.size < 12) {
      throw new Error('File payload too small to be a valid image');
    }

    // 1. Verify Magic Bytes
    const signature = checkMagicBytes(filePath);
    if (!signature.valid) {
      throw new Error(signature.error);
    }

    // 2. Verify with Sharp for safe decoding
    const metadata = await sharp(filePath, { failOnError: true }).metadata();

    if (!metadata.width || !metadata.height) {
      throw new Error('Unable to decode image dimensions');
    }

    const totalPixels = metadata.width * metadata.height;
    if (totalPixels > MAX_PIXELS) {
      throw new Error(`Image resolution (${metadata.width}x${metadata.height} = ${totalPixels} pixels) exceeds decompression bomb safety limit`);
    }

    return {
      valid: true,
      format: metadata.format,
      width: metadata.width,
      height: metadata.height,
      size: stats.size,
    };
  } catch (err) {
    logger.warn(`Image payload validation failed for ${filePath}: ${err.message}`);
    // Safe cleanup of invalid upload
    if (fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch {}
    }
    return { valid: false, error: err.message };
  }
};

export default {
  checkMagicBytes,
  validateImagePayload,
};
