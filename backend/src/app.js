import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import logger from './config/logger.js';
import validateEnv from './config/envValidator.js';
import { verifyCSRF } from './middleware/authMiddleware.js';

// Validate environment secrets and configuration at startup
validateEnv();

const app = express();

// Security Headers Middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Configured CORS: Strictly Whitelisted Origins
const isProduction = process.env.NODE_ENV === 'production';
const extraOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const allowedOrigins = isProduction
  ? [process.env.FRONTEND_URL, ...extraOrigins].filter(Boolean)
  : [process.env.FRONTEND_URL || 'http://localhost:3000', 'http://localhost:3000', 'http://127.0.0.1:3000', ...extraOrigins].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g., same-origin browser fetches, native clients, server-to-server health checks)
    if (!origin) {
      return callback(null, true);
    }
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    logger.warn(`CORS rejected unapproved origin: ${origin}`);
    return callback(new Error(`CORS: Origin ${origin} not allowed by access control policy`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token'],
}));

app.use(cookieParser(process.env.COOKIE_SECRET || process.env.JWT_SECRET));
app.use(express.raw({ type: 'application/octet-stream', limit: '50mb' }));
app.use(express.json({ limit: '150mb' }));
app.use(express.urlencoded({ extended: true, limit: '150mb' }));

// General API rate limiting
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { message: 'Too many requests from this IP, please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', generalLimiter);

// CSRF Defense on state-changing API mutations
app.use('/api/', verifyCSRF);

// STRICT PRIVACY: All unauthenticated static serving of media is permanently disabled.
// Any attempt to directly browse or fetch files under /uploads is blocked.
app.use('/uploads', (req, res) => {
  res.status(403).json({
    message: 'Direct static access to photographs is prohibited. All media delivery requires authenticated /api/media/ access.',
  });
});

// Routes
import authRoutes from './routes/authRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import userRoutes from './routes/userRoutes.js';
import mediaRoutes from './routes/mediaRoutes.js';

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/user', userRoutes);
app.use('/api/media', mediaRoutes);

import mongoose from 'mongoose';
import photoQueue from './config/queue.js';
import { getMemoryUsage } from './utils/resourceMonitor.js';

// Liveness probe: returns 200 as long as the process is running
app.get('/api/health/live', (req, res) => {
  res.status(200).json({ status: 'live', timestamp: new Date().toISOString() });
});

// Readiness probe: returns 200 only when critical dependencies (MongoDB) are connected
app.get('/api/health/ready', (req, res) => {
  const isDbConnected = mongoose.connection.readyState === 1;
  if (!isDbConnected) {
    return res.status(503).json({
      status: 'unready',
      message: 'Database connection unavailable',
      timestamp: new Date().toISOString(),
    });
  }
  res.status(200).json({
    status: 'ready',
    database: 'connected',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  const queueStats = photoQueue.getStats();
  const memoryUsage = getMemoryUsage();

  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'Sidana Studios Backend API',
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    database: {
      mongodb: dbStatus,
    },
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

  if (err instanceof multer.MulterError) {
    logger.warn(`Multer upload error: ${err.message}`);
    return res.status(400).json({ message: err.message });
  }

  if (err && err.message && err.message.includes('Only JPEG, PNG, and WebP')) {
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
