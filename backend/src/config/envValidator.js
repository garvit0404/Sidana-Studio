import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import logger from './logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env relative to module location (only if not explicitly in test mode)
if (process.env.NODE_ENV !== 'test') {
  const envPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

const KNOWN_PLACEHOLDERS = new Set([
  'your_super_secret_jwt_key_here',
  'sidana_dev_secret_key_2026',
  'sidana-secure-download-secret',
  'sidana-production-pin-secret-key-2026',
  'sidana-admin-master-2026',
  'replace_with_64_byte_hex_secret_generated_via_openssl',
  'replace_with_strong_studio_master_admin_passphrase',
  'GENERATE_RANDOM_64_CHAR_HEX_KEY',
  'secret',
  'changeme',
  'password',
  'test',
]);

/**
 * Normalize an origin URL (strip trailing slashes, lowercase host)
 */
export function normalizeOrigin(origin) {
  if (!origin || typeof origin !== 'string') return '';
  try {
    const parsed = new URL(origin.trim());
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return origin.trim().replace(/\/+$/, '');
  }
}

/**
 * Shared canonical CORS / CSRF allowed origin list
 */
export function getAllowedOrigins() {
  const isProduction = process.env.NODE_ENV === 'production';
  const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => normalizeOrigin(s))
    .filter(Boolean);

  if (isProduction) {
    return Array.from(
      new Set([normalizeOrigin(process.env.FRONTEND_URL), ...extraOrigins].filter(Boolean))
    );
  }

  return Array.from(
    new Set(
      [
        normalizeOrigin(process.env.FRONTEND_URL || 'http://localhost:3000'),
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        ...extraOrigins,
      ].filter(Boolean)
    )
  );
}

/**
 * Environment Configuration Validator
 * Strictly validates mandatory environment variables, secret entropy, and URL safety.
 * Never infers test mode from process.argv and never injects hardcoded fallback secrets.
 */
export function validateEnv() {
  const env = process.env.NODE_ENV || 'development';
  const isProduction = env === 'production';
  const isTest = env === 'test';

  const errors = [];

  const requiredSecrets = [
    { key: 'JWT_SECRET', minLen: 32 },
    { key: 'COOKIE_SECRET', minLen: 32 },
    { key: 'CSRF_SECRET', minLen: 32 },
    { key: 'PIN_SECRET', minLen: 32 },
    { key: 'DOWNLOAD_SECRET', minLen: 32 },
    { key: 'ADMIN_SECRET_KEY', minLen: 16 },
  ];

  for (const { key, minLen } of requiredSecrets) {
    const val = process.env[key];
    if (!val || val.trim().length === 0) {
      errors.push(`Missing mandatory environment variable: ${key}`);
    } else if (val.trim().length < minLen) {
      errors.push(`Insecure ${key}: Minimum length is ${minLen} characters (provided ${val.trim().length})`);
    } else if (isProduction && KNOWN_PLACEHOLDERS.has(val.trim())) {
      errors.push(`Insecure ${key}: Known placeholder/default cannot be used in production.`);
    }
  }

  if (!isTest) {
    if (!process.env.MONGODB_URI) {
      errors.push('Missing mandatory environment variable: MONGODB_URI');
    }
  }

  if (isProduction) {
    if (!process.env.FRONTEND_URL) {
      errors.push('FRONTEND_URL is required in production for strict CORS origin verification.');
    } else {
      try {
        const parsed = new URL(process.env.FRONTEND_URL);
        const isLoopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        if (parsed.protocol !== 'https:' && !isLoopback) {
          errors.push('FRONTEND_URL in production must use https:// protocol.');
        }
      } catch {
        errors.push(`Invalid FRONTEND_URL format: ${process.env.FRONTEND_URL}`);
      }
    }

    if (process.env.ADMIN_SECRET_KEY && process.env.ADMIN_SECRET_KEY.trim().length < 24) {
      errors.push('Insecure ADMIN_SECRET_KEY in production: Minimum length is 24 characters.');
    }
  }

  // Validate MATCH_THRESHOLD if supplied
  if (process.env.MATCH_THRESHOLD !== undefined && process.env.MATCH_THRESHOLD !== '') {
    const t = Number(process.env.MATCH_THRESHOLD);
    if (!Number.isFinite(t) || t < 0.5 || t > 0.99) {
      errors.push(`Invalid MATCH_THRESHOLD (${process.env.MATCH_THRESHOLD}): Must be a finite number between 0.50 and 0.99.`);
    }
  }

  if (errors.length > 0) {
    logger.error('CRITICAL: Environment validation failed during startup:');
    for (const err of errors) {
      logger.error(`  - ${err}`);
    }
    throw new Error(`Environment configuration error: ${errors.join('; ')}`);
  }

  if (!isTest) {
    logger.info(`Environment configuration validated successfully for [${env}] mode.`);
  }
}

export default validateEnv;
