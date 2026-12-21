const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const { query } = require('../config/db');
const { optionalAuthMiddleware, generateTokenPair } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');
const { z } = require('zod');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts, please try again later.' },
});

const registerSchema = z.object({
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(50),
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

const cookieBase = {
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'lax',
};

function setAuthCookies(res, tokens) {
  res.cookie('access_token', tokens.accessToken, {
    ...cookieBase,
    maxAge: 8 * 60 * 60 * 1000,
  });
  res.cookie('refresh_token', tokens.refreshToken, {
    ...cookieBase,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const existing = await query('SELECT id FROM users WHERE lower(username) = lower($1) OR lower(email) = lower($2)', [
      data.username,
      data.email,
    ]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Username or email already exists' });
    }
    const passwordHash = await bcrypt.hash(data.password, 10);
    const userId = crypto.randomUUID();
    const result = await query(
      'INSERT INTO users (id, username, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING id, username, email, role, created_at',
      [userId, data.username, data.email, passwordHash]
    );
    const user = result.rows[0];
    const tokens = generateTokenPair(user);
    setAuthCookies(res, tokens);
    logAudit({
      userId: user.id,
      action: 'INSERT',
      tableName: 'users',
      recordId: user.id,
      newValues: { username: user.username, email: user.email, role: user.role },
    });
    res.status(201).json({ user: { id: user.id, username: user.username, email: user.email, role: user.role } });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const result = await query('SELECT id, username, email, password_hash, role FROM users WHERE lower(username) = lower($1)', [
      data.username,
    ]);
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const user = result.rows[0];
    const valid = await bcrypt.compare(data.password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const { password_hash, ...userWithoutPassword } = user;
    const tokens = generateTokenPair(userWithoutPassword);
    setAuthCookies(res, tokens);
    res.json({ user: userWithoutPassword });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('access_token', cookieBase);
  res.clearCookie('refresh_token', cookieBase);
  res.json({ ok: true });
});

router.post('/refresh', async (req, res) => {
  try {
    const refreshToken = req.cookies.refresh_token;
    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token required' });
    }
    const decoded = jwt.verify(refreshToken, process.env.REFRESH_SECRET || 'dev-refresh-secret-change-me');
    const result = await query('SELECT id, username, email, role FROM users WHERE id = $1', [decoded.userId]);
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }
    const tokens = generateTokenPair(result.rows[0]);
    setAuthCookies(res, tokens);
    res.json({ ok: true, user: result.rows[0] });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }
});

router.get('/me', optionalAuthMiddleware, async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(200).json({ authenticated: false });
    }
    const result = await query('SELECT id, username, email, role, created_at FROM users WHERE id = $1', [
      req.user.userId,
    ]);
    if (result.rows.length === 0) {
      return res.status(200).json({ authenticated: false });
    }
    res.json({ authenticated: true, user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
