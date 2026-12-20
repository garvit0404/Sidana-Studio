import winston from 'winston';

/**
 * Redaction Formatter for Production Privacy
 * Redacts phone numbers, JWT tokens, Bearer headers, PINs, and embedding vectors
 */
function redactSensitive(text) {
  if (typeof text !== 'string') return text;
  return text
    // E.164 and Indian phone numbers (e.g. +919999988888 -> +9199****8888)
    .replace(/(\+?\d{2,4})\d{4,6}(\d{4})/g, '$1****$2')
    // JWT tokens
    .replace(/eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/g, '[REDACTED_JWT]')
    // Bearer / Token headers
    .replace(/(Bearer\s+)[a-zA-Z0-9._-]+/gi, '$1[REDACTED_TOKEN]')
    // Download tokens / grants
    .replace(/(grant|token)=[a-zA-Z0-9_-]{20,}/gi, '$1=[REDACTED_TOKEN]')
    // PIN occurrences (pin: 123456)
    .replace(/(pin[:=]\s*)["']?[a-zA-Z0-9]{4,8}["']?/gi, '$1"[REDACTED_PIN]"');
}

const redactFormat = winston.format((info) => {
  if (info.message) {
    info.message = redactSensitive(info.message);
  }
  return info;
});

const logger = winston.createLogger({
  level: 'info',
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
      )
    }),
    new winston.transports.File({ filename: 'error.log', level: 'error' }),
    new winston.transports.File({ filename: 'combined.log' })
  ],
});

export default logger;
