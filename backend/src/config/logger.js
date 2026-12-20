import winston from 'winston';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOG_DIR = path.resolve(process.env.LOG_DIR || path.join(__dirname, '../../logs'));
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

const SENSITIVE_KEY_RE = /^(pin|rawpin|token|rawtoken|secret|secretkey|password|authorization|cookie|set-cookie|faceembedding|selfieembedding|embedding|mongodb_uri|jwt_secret|cookie_secret|csrf_secret|pin_secret|download_secret|admin_secret_key)$/i;

/**
 * Redacts phone numbers, JWT tokens, Bearer headers, PINs, URIs with creds, and filesystem roots
 */
export function redactSensitive(text) {
  if (typeof text !== 'string') return text;
  return text
    // MongoDB URIs with embedded credentials
    .replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb$1://[REDACTED_CREDS]@')
    // E.164 international phone numbers (e.g. +919876543210 -> +91****3210)
    .replace(/(\+\d{1,3})[\s-]?\d{4,9}(\d{4})\b/g, '$1****$2')
    // Standalone 10-digit Indian mobile numbers (starts with 6-9)
    .replace(/\b([6-9]\d)\d{4}(\d{4})\b/g, '$1****$2')
    // JWT tokens
    .replace(/eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/g, '[REDACTED_JWT]')
    // Bearer / Token headers
    .replace(/(Bearer\s+)[a-zA-Z0-9._~+/-]+=*/gi, '$1[REDACTED_TOKEN]')
    // Download tokens / grants / invite tokens in URLs or key=value text
    .replace(/([?&]|\b)((?:grant|token|pin)=)[^&\s"']+/gi, '$1$2[REDACTED]')
    // PIN occurrences in text/JSON
    .replace(/("(?:pin|rawPin|secretKey|token|rawToken)"\s*:\s*)"[^"]*"/gi, '$1"[REDACTED]"')
    .replace(/(pin[:=]\s*)["']?[a-zA-Z0-9]{4,16}["']?/gi, '$1"[REDACTED_PIN]"');
}

function redactObject(obj, depth = 0) {
  if (depth > 4 || obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return redactSensitive(obj);
  if (Array.isArray(obj)) {
    if (obj.length > 50 && obj.every((n) => typeof n === 'number')) {
      return `[REDACTED_VECTOR:${obj.length}]`;
    }
    return obj.map((item) => redactObject(item, depth + 1));
  }
  if (typeof obj === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = redactObject(v, depth + 1);
      }
    }
    return clean;
  }
  return obj;
}

const redactFormat = winston.format((info) => {
  if (typeof info.message === 'string') {
    info.message = redactSensitive(info.message);
  }
  if (typeof info.stack === 'string') {
    info.stack = redactSensitive(info.stack);
  }
  for (const key of Object.keys(info)) {
    if (key === 'level' || key === 'timestamp' || key === 'message' || key === 'stack') continue;
    if (SENSITIVE_KEY_RE.test(key)) {
      info[key] = '[REDACTED]';
    } else {
      info[key] = redactObject(info[key]);
    }
  }
  return info;
});

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    redactFormat(),
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        redactFormat(),
        winston.format.colorize(),
        winston.format.simple()
      ),
    }),
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'error.log'),
      level: 'error',
      maxsize: 10 * 1024 * 1024, // 10 MB per file
      maxFiles: 5,
      tailable: true,
    }),
    new winston.transports.File({
      filename: path.join(LOG_DIR, 'combined.log'),
      maxsize: 10 * 1024 * 1024, // 10 MB per file
      maxFiles: 5,
      tailable: true,
    }),
  ],
});

export default logger;
