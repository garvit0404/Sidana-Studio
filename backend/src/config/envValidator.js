import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import logger from './logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env relative to module location (only if not explicitly in test mode)
function warnDuplicateEnvKeys(envPath) {
  try {
    const raw = fs.readFileSync(envPath, 'utf8');
    const seen = new Set();
    const dupes = new Set();
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const m = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=/);
      if (!m) continue;
      const key = m[1];
      if (seen.has(key)) dupes.add(key);
      seen.add(key);
    }
    if (dupes.size > 0) {
      logger.warn(
        `Duplicate key(s) detected in backend/.env (${Array.from(dupes).join(', ')}). dotenv keeps the first occurrence.`
      );
    }
  } catch {
    // Non-fatal diagnostic only
  }
}

if (process.env.NODE_ENV !== 'test') {
  const envPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(envPath)) {
    warnDuplicateEnvKeys(envPath);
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
 * Validate and canonicalize a public application origin URL.
 * Rejects non-http(s) protocols, embedded credentials, and (when requireHttps is true)
 * non-HTTPS origins on non-loopback hosts. Never reads Host / X-Forwarded-Host headers.
 */
export function validatePublicOrigin(raw, { requireHttps = false } = {}) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  if (parsed.username || parsed.password) return '';
  const isLoopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (requireHttps && parsed.protocol !== 'https:' && !isLoopback) return '';
  return `${parsed.protocol}//${parsed.host}`;
}

/**
 * Resolve the single explicitly configured and validated public application origin
 * for server-generated links (PUBLIC_APP_URL preferred, then FRONTEND_URL).
 */
export function resolvePublicAppOrigin() {
  const isProduction = process.env.NODE_ENV === 'production';
  const candidate = process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || '';
  if (candidate.trim()) {
    const validated = validatePublicOrigin(candidate, { requireHttps: isProduction });
    if (validated) return validated;
    if (isProduction) {
      throw new Error('Configured PUBLIC_APP_URL / FRONTEND_URL is not a valid HTTPS origin.');
    }
  }
  if (isProduction) {
    throw new Error('PUBLIC_APP_URL or FRONTEND_URL must be explicitly configured in production.');
  }
  return 'http://localhost:3000';
}

/**
 * Shared canonical CORS / CSRF allowed origin list
 */
export function getAllowedOrigins() {
  const isProduction = process.env.NODE_ENV === 'production';
  const configuredPrimary = validatePublicOrigin(process.env.FRONTEND_URL, { requireHttps: isProduction });
  const configuredPublic = validatePublicOrigin(process.env.PUBLIC_APP_URL, { requireHttps: isProduction });
  const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => validatePublicOrigin(s, { requireHttps: isProduction }))
    .filter(Boolean);

  if (isProduction) {
    return Array.from(new Set([configuredPrimary, configuredPublic, ...extraOrigins].filter(Boolean)));
  }

  return Array.from(
    new Set(
      [
        configuredPrimary || 'http://localhost:3000',
        configuredPublic,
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

  if (process.env.PUBLIC_APP_URL !== undefined && process.env.PUBLIC_APP_URL.trim() !== '') {
    if (!validatePublicOrigin(process.env.PUBLIC_APP_URL, { requireHttps: isProduction })) {
      errors.push(
        isProduction
          ? 'Invalid PUBLIC_APP_URL in production: Must be a valid https:// origin without credentials.'
          : 'Invalid PUBLIC_APP_URL format: Must be a valid http(s):// origin without credentials.'
      );
    }
  }

  if (isProduction) {
    if (!process.env.FRONTEND_URL) {
      errors.push('FRONTEND_URL is required in production for strict CORS origin verification.');
    } else if (!validatePublicOrigin(process.env.FRONTEND_URL, { requireHttps: true })) {
      try {
        const parsed = new URL(process.env.FRONTEND_URL);
        const isLoopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        if (parsed.protocol !== 'https:' && !isLoopback) {
          errors.push('FRONTEND_URL in production must use https:// protocol.');
        } else {
          errors.push('Invalid FRONTEND_URL: must be a valid origin without credentials.');
        }
      } catch {
        errors.push(`Invalid FRONTEND_URL format: ${process.env.FRONTEND_URL}`);
      }
    }

    if (process.env.ADMIN_SECRET_KEY && process.env.ADMIN_SECRET_KEY.trim().length < 24) {
      errors.push('Insecure ADMIN_SECRET_KEY in production: Minimum length is 24 characters.');
    }

    // Reject temporary local tunnel domains in production
    for (const urlKey of ['FRONTEND_URL', 'PUBLIC_APP_URL', 'ALLOWED_ORIGINS']) {
      const val = process.env[urlKey] || '';
      if (/ngrok|trycloudflare\.com/i.test(val)) {
        errors.push(`Invalid ${urlKey} in production: Temporary tunnel URLs (ngrok/trycloudflare) are prohibited.`);
      }
    }

    // Reject accidental localhost MongoDB connection in production
    if (process.env.MONGODB_URI && /^mongodb:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(process.env.MONGODB_URI.trim())) {
      errors.push('Invalid MONGODB_URI in production: Localhost MongoDB is prohibited; configure MongoDB Atlas.');
    }

    // Require internal AI key and URL when Python AI Engine is enabled in production
    if ((process.env.RECOGNITION_ENGINE || '').trim().toLowerCase() === 'python') {
      const pyKey = process.env.PYTHON_AI_API_KEY || process.env.AI_INTERNAL_API_KEY || '';
      if (pyKey.trim().length < 32) {
        errors.push('Missing/weak PYTHON_AI_API_KEY in production: Minimum 32 characters required for Python AI Engine.');
      }
      if (!process.env.PYTHON_AI_URL) {
        errors.push('Missing PYTHON_AI_URL in production when RECOGNITION_ENGINE=python.');
      }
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
