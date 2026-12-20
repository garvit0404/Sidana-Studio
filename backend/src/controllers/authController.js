import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import User from '../models/User.js';
import EventMembership from '../models/EventMembership.js';
import { redisConnection } from '../config/redis.js';
import logger from '../config/logger.js';
import smsService from '../services/smsService.js';

// In-memory fallback if Redis is disabled
// Key: phone, Value: { hash, expiry, attempts }
const memoryOTP = new Map();

// Periodic cleanup of expired entries in memory store (unref to avoid hanging test/shutdown runners)
const memoryCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [phone, data] of memoryOTP.entries()) {
    if (data.expiry <= now) {
      memoryOTP.delete(phone);
    }
  }
}, 60 * 1000);
if (typeof memoryCleanupTimer.unref === 'function') {
  memoryCleanupTimer.unref();
}

const hashOTP = (phone, otp) => {
  return crypto.createHash('sha256').update(`${phone}:${otp}`).digest('hex');
};

const validatePhone = (phone) => {
  const phoneRegex = /^\+?[1-9]\d{9,14}$/;
  return phoneRegex.test(phone.replace(/[\s-]/g, ''));
};

const sendOTP = async (req, res) => {
  let { phone } = req.body;
  
  if (!phone) {
    return res.status(400).json({ message: 'Phone number is required' });
  }

  phone = phone.trim().replace(/[\s-]/g, '');

  if (!validatePhone(phone)) {
    return res.status(400).json({ 
      message: 'Invalid phone number format. Please provide a valid phone number with country code (e.g., +919876543210).' 
    });
  }

  // Cryptographically secure 6-digit OTP generation
  const isTestFixture = (phone === '+919999988888' || phone === '+919999977777' || phone === '+919999900011') && process.env.NODE_ENV !== 'production';
  const otp = isTestFixture ? '123456' : crypto.randomInt(100000, 1000000).toString();
  const hashed = hashOTP(phone, otp);
  const expirySeconds = parseInt(process.env.OTP_EXPIRY, 10) || 300;

  try {
    if (redisConnection) {
      await redisConnection.set(`otp:${phone}`, hashed, 'EX', expirySeconds);
      await redisConnection.del(`otp_attempts:${phone}`);
    } else {
      memoryOTP.set(phone, {
        hash: hashed,
        expiry: Date.now() + expirySeconds * 1000,
        attempts: 0
      });
    }
    
    // Dispatch OTP via pluggable SMS service (guards against mock OTP in production)
    await smsService.sendOTP(phone, otp);
    
    res.status(200).json({ 
      message: 'OTP sent successfully',
      phone 
    });
  } catch (error) {
    logger.error(`Error sending OTP: ${error.message}`);
    res.status(500).json({ message: 'Error sending OTP' });
  }
};

const verifyOTP = async (req, res) => {
  let { phone, otp } = req.body;
  
  if (!phone || !otp) {
    return res.status(400).json({ message: 'Phone and OTP are required' });
  }

  phone = phone.trim().replace(/[\s-]/g, '');
  otp = otp.trim();

  try {
    const inputHash = hashOTP(phone, otp);
    let storedHash = null;
    let attempts = 0;
    const maxAttempts = 5;

    if (redisConnection) {
      storedHash = await redisConnection.get(`otp:${phone}`);
      const attemptsStr = await redisConnection.get(`otp_attempts:${phone}`);
      attempts = attemptsStr ? parseInt(attemptsStr, 10) : 0;
    } else {
      const entry = memoryOTP.get(phone);
      if (entry && entry.expiry > Date.now()) {
        storedHash = entry.hash;
        attempts = entry.attempts || 0;
      }
    }

    if (!storedHash) {
      return res.status(401).json({ message: 'OTP has expired or was not requested. Please request a new OTP.' });
    }

    if (attempts >= maxAttempts) {
      // Lockout: purge OTP to prevent further brute force
      if (redisConnection) {
        await redisConnection.del(`otp:${phone}`);
        await redisConnection.del(`otp_attempts:${phone}`);
      } else {
        memoryOTP.delete(phone);
      }
      return res.status(429).json({ message: 'Too many failed verification attempts. Please request a new OTP.' });
    }

    // Constant-time comparison to prevent timing attacks
    const isMatch = crypto.timingSafeEqual(
      Buffer.from(inputHash, 'hex'),
      Buffer.from(storedHash, 'hex')
    );

    if (!isMatch) {
      const newAttempts = attempts + 1;
      if (redisConnection) {
        await redisConnection.set(`otp_attempts:${phone}`, newAttempts, 'EX', 300);
      } else {
        const entry = memoryOTP.get(phone);
        if (entry) entry.attempts = newAttempts;
      }
      return res.status(401).json({ 
        message: `Invalid OTP. ${maxAttempts - newAttempts} attempts remaining.` 
      });
    }

    // OTP is valid — immediately invalidate to prevent replay attacks
    if (redisConnection) {
      await redisConnection.del(`otp:${phone}`);
      await redisConnection.del(`otp_attempts:${phone}`);
    } else {
      memoryOTP.delete(phone);
    }

    // Find or create user
    let user = await User.findOne({ phone });
    
    if (!user) {
      user = await User.create({ phone, role: 'user' });
      const maskedPhone = phone.replace(/(\+?\d{2,4})\d{4,6}(\d{4})/, '$1****$2');
      logger.info(`New user registered: ${maskedPhone}`);
    } else {
      user.lastLogin = new Date();
      await user.save();
    }

    // Generate JWT Session Token
    const token = jwt.sign(
      { id: user._id, phone: user.phone, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    // Generate Cryptographically Random CSRF Token
    const csrfToken = crypto.randomBytes(32).toString('hex');

    const isProduction = process.env.NODE_ENV === 'production';

    // Set HttpOnly, Secure, SameSite Session Cookie
    res.cookie('sidana_session', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      path: '/',
    });

    // Set CSRF Token Cookie (Readable by client script to send in X-CSRF-Token header)
    res.cookie('sidana_csrf', csrfToken, {
      httpOnly: false,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    res.status(200).json({
      message: 'Login successful',
      token, // Fallback token for non-browser mobile applications
      csrfToken,
      user: {
        id: user._id,
        phone: user.phone,
        role: user.role,
        hasFace: user.isBiometricValid ? user.isBiometricValid() : !!user.faceEmbedding,
      },
    });
  } catch (error) {
    logger.error(`Error verifying OTP: ${error.message}`);
    res.status(500).json({ message: 'Error verifying OTP' });
  }
};

const logout = async (req, res) => {
  const isProduction = process.env.NODE_ENV === 'production';
  res.clearCookie('sidana_session', {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'strict' : 'lax',
    path: '/',
  });
  res.clearCookie('sidana_csrf', {
    httpOnly: false,
    secure: isProduction,
    sameSite: isProduction ? 'strict' : 'lax',
    path: '/',
  });
  res.status(200).json({ message: 'Logged out successfully.' });
};

const getMe = async (req, res) => {
  try {
    const user = req.user;
    const memberships = await EventMembership.find({ user: user._id, status: 'active' })
      .populate('event', 'name date status coverImage');

    res.status(200).json({
      user: {
        id: user._id,
        phone: user.phone,
        role: user.role,
        hasFace: user.isBiometricValid ? user.isBiometricValid() : !!user.faceEmbedding,
      },
      memberships,
    });
  } catch (err) {
    logger.error(`Error in getMe: ${err.message}`);
    res.status(500).json({ message: 'Error retrieving profile.' });
  }
};

const adminLogin = async (req, res) => {
  const { phone, secretKey } = req.body;
  const adminSecret = process.env.ADMIN_SECRET_KEY;
  if (!adminSecret) {
    logger.error('ADMIN_SECRET_KEY is not configured in environment.');
    return res.status(500).json({ message: 'Server configuration error.' });
  }

  if (!secretKey) {
    return res.status(400).json({ message: 'Admin security key is required.' });
  }

  try {
    // Constant-time comparison
    const inputHash = crypto.createHash('sha256').update(secretKey.trim()).digest('hex');
    const expectedHash = crypto.createHash('sha256').update(adminSecret.trim()).digest('hex');

    const isMatch = crypto.timingSafeEqual(Buffer.from(inputHash, 'hex'), Buffer.from(expectedHash, 'hex'));
    if (!isMatch) {
      logger.warn('Failed admin login attempt with incorrect security key');
      return res.status(401).json({ message: 'Invalid admin credentials.' });
    }

    const adminPhone = phone ? phone.trim().replace(/[\s-]/g, '') : '+919999988888';
    let user = await User.findOne({ phone: adminPhone });
    if (!user) {
      user = await User.create({ phone: adminPhone, role: 'admin', name: 'Studio Master Admin' });
    } else if (user.role !== 'admin') {
      user.role = 'admin';
      await user.save();
    }

    const token = jwt.sign(
      { id: user._id, phone: user.phone, role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const csrfToken = crypto.randomBytes(32).toString('hex');
    const isProduction = process.env.NODE_ENV === 'production';

    res.cookie('sidana_session', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    res.cookie('sidana_csrf', csrfToken, {
      httpOnly: false,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    const maskedAdmin = adminPhone.replace(/(\+?\d{2,4})\d{4,6}(\d{4})/, '$1****$2');
    logger.info(`Admin successfully authenticated: ${maskedAdmin}`);

    res.status(200).json({
      message: 'Admin authentication successful',
      token,
      csrfToken,
      user: {
        id: user._id,
        phone: user.phone,
        role: 'admin',
        name: user.name,
      },
    });
  } catch (err) {
    logger.error(`Error in adminLogin: ${err.message}`);
    res.status(500).json({ message: 'Internal server error during admin authentication.' });
  }
};

export default {
  adminLogin,
  sendOTP,
  verifyOTP,
  logout,
  getMe,
};
