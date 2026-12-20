import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import logger from './logger.js';

// Load .env from current directory or backend/.env
const possibleEnvPaths = [
  path.resolve('.env'),
  path.resolve('backend', '.env'),
  path.resolve('..', 'backend', '.env'),
];

for (const p of possibleEnvPaths) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

/**
 * Environment Configuration Validator
 * Validates mandatory environment variables, secret entropy, and production settings.
 * Fails startup when required secrets are missing, insecure, or using placeholder defaults.
 */

const KNOWN_PLACEHOLDERS = new Set([
  'your_super_secret_jwt_key_here',
  'sidana_dev_secret_key_2026',
  'sidana-secure-download-secret',
  'sidana-production-pin-secret-key-2026',
  'sidana-admin-master-2026',
  'secret',
  'changeme',
  'password',
  'test',
]);

export function validateEnv() {
  const isTest = process.env.NODE_ENV === 'test' || process.argv.some(a => a.includes('--test') || a.includes('test'));
  const env = isTest ? 'test' : (process.env.NODE_ENV || 'development');
  const isProduction = env === 'production';

  // For automated testing runners, populate deterministic test secrets if missing
  if (isTest) {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
    process.env.COOKIE_SECRET = process.env.COOKIE_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
    process.env.CSRF_SECRET = process.env.CSRF_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
    process.env.DOWNLOAD_SECRET = process.env.DOWNLOAD_SECRET || 'd9f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96ff4';
    process.env.PIN_SECRET = process.env.PIN_SECRET || 'a8e23f0c9635cfa8d8d647aa2fbb88ab87ad6183c064f5b6726dcac53bb37577c82bf19d927a5563d832757c2239208a5f268e8f55333f01ea0af9ed2a704e96aa2';
    process.env.ADMIN_SECRET_KEY = process.env.ADMIN_SECRET_KEY || 'sidana-admin-master-2026';
    process.env.TEST_MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27018/sidana-test';
    return;
  }

  const errors = [];

  // Required secrets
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
      errors.push(`Insecure ${key}: Known development placeholder cannot be used in production.`);
    }
  }

  // Database URI
  if (!process.env.MONGODB_URI && !process.env.MONGO_URI) {
    errors.push('Missing mandatory environment variable: MONGODB_URI');
  }

  // Production-only validations
  if (isProduction) {
    if (!process.env.FRONTEND_URL) {
      errors.push('FRONTEND_URL is required in production for strict CORS origin verification.');
    } else {
      try {
        const parsed = new URL(process.env.FRONTEND_URL);
        if (parsed.protocol !== 'https:' && !parsed.hostname.includes('localhost') && !parsed.hostname.includes('127.0.0.1')) {
          errors.push('FRONTEND_URL in production must use https:// protocol.');
        }
      } catch {
        errors.push(`Invalid FRONTEND_URL format: ${process.env.FRONTEND_URL}`);
      }
    }
  }

  if (errors.length > 0) {
    logger.error('CRITICAL: Environment validation failed during startup:');
    for (const err of errors) {
      logger.error(`  - ${err}`);
    }
    throw new Error(`Environment configuration error: ${errors.join('; ')}`);
  }

  logger.info(`Environment configuration validated successfully for [${env}] mode.`);
}

export default validateEnv;
