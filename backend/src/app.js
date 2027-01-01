import express from 'express';
import multer from 'multer';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import logger from './config/logger.js';
import validateEnv, { getAllowedOrigins, normalizeOrigin } from './config/envValidator.js';
import { verifyCSRF, requireAuthentication, admin } from './middleware/authMiddleware.js';
import photoQueue from './config/queue.js';
import { getActiveEngineInfo } from './services/recognition/index.js';
import { getMemoryUsage } from './utils/resourceMonitor.js';
import authRoutes from './routes/authRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import userRoutes from './routes/userRoutes.js';
import mediaRoutes from './routes/mediaRoutes.js';
import contactRoutes from './routes/contactRoutes.js';

// Validate environment secrets and configuration at startup
validateEnv();

const app = express();

// Trust only the configured reverse proxy hop(s) (Nginx = 1) so req.ip and rate limiting work safely
const trustProxyHops = parseInt(process.env.TRUST_PROXY_HOPS || '1', 10);
app.set('trust proxy', Number.isFinite(trustProxyHops) ? trustProxyHops : 1);
app.disable('x-powered-by');

// Security Headers Middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Strict CORS using centralized canonical allowlist
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }
      const allowedOrigins = getAllowedOrigins();
      const normalized = normalizeOrigin(origin);
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      logger.warn(`CORS rejected unapproved origin: ${origin}`);
      return callback(new Error(`CORS: Origin ${origin} not allowed by access control policy`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token', 'X-Chunk-Index'],
  })
);

app.use(cookieParser(process.env.COOKIE_SECRET));

// Tight global request body limits (chunk upload route attaches its own raw parser)
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// General API rate limiting (per client IP behind trusted Nginx hop).
// Auth endpoints enforce their own strict brute-force limiters separately.
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 2000 : 5000,
  skip: (req) =>
    req.path === '/health/live' ||
    req.path === '/health/ready' ||
    req.path.startsWith('/media/') ||
    /^\/admin\/events\/[^/]+\/(ingestion-status|uploads\/)/.test(req.path),
  message: { message: 'Too many requests from this IP, please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', generalLimiter);

// CSRF Defense on state-changing API mutations
app.use('/api/', verifyCSRF);

// STRICT PRIVACY: All unauthenticated static serving of media is permanently disabled.
app.use('/uploads', (req, res) => {
  res.status(403).json({
    message: 'Direct static access to photographs is prohibited. All media delivery requires authenticated /api/media/ access.',
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/user', userRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/contact', contactRoutes);

// Liveness probe: minimal public response
app.get('/api/health/live', (req, res) => {
  res.status(200).json({ status: 'live', timestamp: new Date().toISOString() });
});

// Readiness probe: verifies critical dependencies (MongoDB + AI models when loaded/required)
app.get('/api/health/ready', (req, res) => {
  const isDbConnected = mongoose.connection.readyState === 1;
  const modelsRequired = process.env.REQUIRE_MODELS_READY !== 'false' && process.env.NODE_ENV === 'production';
  let engineInfo;
  try {
    engineInfo = getActiveEngineInfo();
  } catch (err) {
    return res.status(503).json({
      status: 'unready',
      database: isDbConnected ? 'connected' : 'disconnected',
      models: 'invalid_config',
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
  const areModelsLoaded = engineInfo.modelsLoaded;

  if (!isDbConnected) {
    return res.status(503).json({
      status: 'unready',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }

  if (modelsRequired && !areModelsLoaded) {
    return res.status(503).json({
      status: 'unready',
      database: 'connected',
      models: 'not_loaded',
      engine: engineInfo.engine,
      modelVersion: engineInfo.modelVersion,
      timestamp: new Date().toISOString(),
    });
  }

  res.status(200).json({
    status: 'ready',
    database: 'connected',
    models: areModelsLoaded ? 'loaded' : 'lazy',
    engine: engineInfo.engine,
    modelVersion: engineInfo.modelVersion,
    adaptiveTiling: Boolean(engineInfo.adaptiveTiling),
    multiFrameSelfie: Boolean(engineInfo.multiFrameSelfie),
    timestamp: new Date().toISOString(),
  });
});

// Detailed diagnostics restricted to authenticated administrators
app.get('/api/health', requireAuthentication, admin, (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  const queueStats = photoQueue.getStats();
  const memoryUsage = getMemoryUsage();

  res.status(200).json({
    status: dbStatus === 'connected' ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    service: 'Sidana Studios Backend API',
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    workerMode: process.env.WORKER_MODE || 'embedded',
    database: { mongodb: dbStatus },
    ai: getActiveEngineInfo(),
    queue: queueStats,
    memory: memoryUsage,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  if (err && err.message && err.message.startsWith('CORS:')) {
    logger.warn(`Blocked cross-origin request: ${err.message}`);
    return res.status(403).json({ message: 'Cross-origin request blocked by security policy.' });
  }

  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
    return res.status(400).json({ message: 'Malformed request payload.' });
  }

  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request payload exceeds permitted size limit.' });
  }

  if (err instanceof multer.MulterError) {
    logger.warn(`Multer upload error: ${err.message}`);
    return res.status(400).json({ message: err.message });
  }

  if (err && err.message && (err.message.includes('Only JPEG, PNG, and WebP') || err.message.includes('Invalid file type') || err.message.includes('Invalid MIME type'))) {
    logger.warn(`File filter error: ${err.message}`);
    return res.status(400).json({ message: err.message });
  }

  logger.error(err.stack || err.message);
  res.status(500).json({
    message: 'An internal server error occurred',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined,
  });
});

export default app;
