import crypto from 'crypto';
import AdminActivityLog from '../models/AdminActivityLog.js';
import logger, { redactSensitive } from '../config/logger.js';

const BLOCKED_META_KEYS = /^(pin|rawpin|token|rawtoken|secret|secretkey|password|authorization|cookie|faceembedding|selfieembedding|embedding|pinhash|tokenhash|mongodb_uri)$/i;

function sanitizeMeta(obj, depth = 0) {
  if (depth > 3 || obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return redactSensitive(obj).slice(0, 300);
  if (typeof obj === 'number' || typeof obj === 'boolean') return obj;
  if (Array.isArray(obj)) {
    if (obj.length > 50 && obj.every((x) => typeof x === 'number')) {
      return `[REDACTED_VECTOR:${obj.length}]`;
    }
    return obj.slice(0, 20).map((item) => sanitizeMeta(item, depth + 1));
  }
  if (typeof obj === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(obj)) {
      if (BLOCKED_META_KEYS.test(k)) continue;
      clean[k] = sanitizeMeta(v, depth + 1);
    }
    return clean;
  }
  return String(obj).slice(0, 120);
}

export async function logAdminActivity({
  adminId,
  action,
  targetType,
  targetId = '',
  result = 'success',
  metadata = {},
  ip = '',
}) {
  try {
    const ipHash = ip
      ? crypto.createHash('sha256').update(String(ip)).digest('hex').slice(0, 16)
      : undefined;

    await AdminActivityLog.create({
      admin: adminId,
      action,
      targetType,
      targetId: targetId ? String(targetId).slice(0, 120) : '',
      result,
      metadata: sanitizeMeta(metadata),
      ipHash,
    });
  } catch (err) {
    logger.warn(`Failed to persist admin activity log (${action}): ${err.message}`);
  }
}

export default { logAdminActivity };
