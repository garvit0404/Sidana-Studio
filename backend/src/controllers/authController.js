import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import User from '../models/User.js';
import EventMembership from '../models/EventMembership.js';
import logger from '../config/logger.js';

const getCookieOptions = (httpOnly = true, req = null) => {
  const isProduction = process.env.NODE_ENV === 'production';
  const isHttps = isProduction || req?.headers?.['x-forwarded-proto'] === 'https';
  return {
    httpOnly,
    secure: isHttps,
    sameSite: isProduction ? 'strict' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/',
  };
};

const logout = async (req, res) => {
  const opts = getCookieOptions(true, req);
  delete opts.maxAge;
  res.clearCookie('sidana_session', opts);
  res.clearCookie('sidana_csrf', { ...opts, httpOnly: false });
  res.status(200).json({ message: 'Logged out successfully.' });
};

const getMe = async (req, res) => {
  try {
    const user = req.user;
    const memberships = await EventMembership.find({ user: user._id, status: 'active' })
      .populate('event', 'name date status coverImage isPublished');

    res.status(200).json({
      user: {
        id: user._id,
        name: user.name,
        role: user.role,
        isGuest: !!user.isGuest,
        hasFace: user.isBiometricValid ? user.isBiometricValid() : false,
      },
      memberships,
    });
  } catch (err) {
    logger.error(`Error in getMe: ${err.message}`);
    res.status(500).json({ message: 'Error retrieving profile.' });
  }
};

/**
 * Direct Admin Authentication
 * Bound strictly to pre-provisioned admin accounts; NEVER elevates an arbitrary phone number to admin.
 */
const adminLogin = async (req, res) => {
  const { phone, secretKey } = req.body || {};
  const adminSecret = process.env.ADMIN_SECRET_KEY;
  if (!adminSecret) {
    logger.error('ADMIN_SECRET_KEY is not configured in environment.');
    return res.status(500).json({ message: 'Server configuration error.' });
  }

  if (!secretKey || typeof secretKey !== 'string') {
    return res.status(400).json({ message: 'Admin security key is required.' });
  }

  try {
    const inputHash = crypto.createHash('sha256').update(secretKey.trim()).digest();
    const expectedHash = crypto.createHash('sha256').update(adminSecret.trim()).digest();

    if (!crypto.timingSafeEqual(inputHash, expectedHash)) {
      logger.warn('Failed admin login attempt with incorrect security key');
      return res.status(401).json({ message: 'Invalid admin credentials.' });
    }

    // Look up ONLY pre-provisioned admin accounts (never auto-create or promote arbitrary user)
    let user = null;
    if (phone && typeof phone === 'string' && phone.trim()) {
      const normalizedPhone = phone.trim().replace(/[\s-]/g, '');
      user = await User.findOne({ phone: normalizedPhone, role: 'admin' });
    } else if (process.env.PRIMARY_ADMIN_PHONE) {
      user = await User.findOne({ phone: process.env.PRIMARY_ADMIN_PHONE.trim(), role: 'admin' });
    } else {
      user = await User.findOne({ role: 'admin' }).sort({ createdAt: 1 });
    }

    if (!user) {
      logger.warn('Admin login rejected: no matching pre-provisioned admin account found.');
      return res.status(401).json({ message: 'Invalid admin credentials.' });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = jwt.sign(
      { id: user._id, role: 'admin', sessionVersion: user.sessionVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: '12h' } // Tighter session lifetime for privileged admin access
    );

    const csrfToken = crypto.randomBytes(32).toString('hex');

    const sessionOpts = { ...getCookieOptions(true, req), maxAge: 12 * 60 * 60 * 1000 };
    const csrfOpts = { ...getCookieOptions(false, req), maxAge: 12 * 60 * 60 * 1000 };

    res.cookie('sidana_session', token, sessionOpts);
    res.cookie('sidana_csrf', csrfToken, csrfOpts);

    logger.info(`Admin authenticated: id=${user._id}`);

    // Do NOT return raw JWT in JSON body — browser uses HttpOnly cookie exclusively
    res.status(200).json({
      message: 'Admin authentication successful',
      csrfToken,
      user: {
        id: user._id,
        role: 'admin',
        name: user.name || 'Studio Admin',
      },
    });
  } catch (err) {
    logger.error(`Error in adminLogin: ${err.message}`);
    res.status(500).json({ message: 'Internal server error during admin authentication.' });
  }
};

export default {
  adminLogin,
  logout,
  getMe,
};
