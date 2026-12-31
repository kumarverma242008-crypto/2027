import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  dbGet,
  dbRun,
  ensureDbReady,
  getDatabaseMode,
  isDatabaseConfigured,
} from '../db/database.js';
import {
  generateId,
  hashPassword,
  verifyPassword,
  signToken,
  sha256,
  slugify,
} from '../utils/crypto.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

// Simple in-memory login attempt limiter per IP (protects owner password)
const failedLoginMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = failedLoginMap.get(ip);
  if (!entry || entry.resetAt < now) return true;
  return entry.count < 12;
}

function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = failedLoginMap.get(ip);
  if (!entry || entry.resetAt < now) {
    failedLoginMap.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearFailedLogin(ip: string): void {
  failedLoginMap.delete(ip);
}

const registerSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(32, 'Username must be at most 32 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain letters, numbers, _ and -')
    .optional(),
  fullName: z.string().min(2).max(100).optional(),
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().min(8).max(128),
  college: z.string().max(150).optional(),
  branch: z.string().max(150).optional(),
});

const loginSchema = z.object({
  identifier: z.string().min(1).optional(),
  username: z.string().min(1).optional(),
  email: z.string().min(1).optional(),
  password: z.string().min(1),
});

function setAuthCookie(req: any, res: any, token: string): void {
  const isHttps = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
  res.cookie('nexus_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

router.get('/status', async (_req, res) => {
  const dbConfigured = isDatabaseConfigured();
  const dbMode = getDatabaseMode();
  if (!dbConfigured) {
    res.json({
      dbConfigured: false,
      dbMode,
      hasOwner: false,
      ownerSlug: null,
      publicEnabled: false,
      allowMultiUser: process.env.ALLOW_MULTI_USER === 'true',
    });
    return;
  }

  try {
    await ensureDbReady();
    const ownerCountRow = await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM users');
    const hasOwner = Number(ownerCountRow?.c || 0) > 0;
    const ownerProfile = hasOwner
      ? await dbGet<{ slug: string; public_enabled: number }>(
          'SELECT slug, public_enabled FROM profiles ORDER BY created_at ASC LIMIT 1'
        )
      : undefined;

    res.json({
      dbConfigured: true,
      dbMode,
      hasOwner,
      ownerSlug: ownerProfile?.slug || null,
      publicEnabled: Boolean(ownerProfile?.public_enabled === 1),
      allowMultiUser: process.env.ALLOW_MULTI_USER === 'true',
    });
  } catch (err: any) {
    res.status(500).json({
      dbConfigured: false,
      dbMode,
      error: err?.message || 'Database check failed',
      hasOwner: false,
      ownerSlug: null,
      publicEnabled: false,
    });
  }
});

router.post('/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    await ensureDbReady();

    // Single-owner security lock: once an owner account exists, prevent random visitors from creating accounts
    if (process.env.ALLOW_MULTI_USER !== 'true') {
      const ownerRow = await dbGet<{ c: number }>('SELECT COUNT(*) as c FROM users');
      if (Number(ownerRow?.c || 0) > 0) {
        res.status(403).json({
          error: 'Portfolio owner account already exists. Please sign in with your owner credentials.',
        });
        return;
      }
    }

    const { username, fullName, email, password, college, branch } = parsed.data;
    const normalizedEmail = email && email.trim() ? email.trim().toLowerCase() : null;
    const normalizedUsername = username
      ? username.trim().toLowerCase()
      : normalizedEmail
      ? slugify(normalizedEmail.split('@')[0])
      : '';

    if (!normalizedUsername && !normalizedEmail) {
      res.status(400).json({ error: 'Username is required' });
      return;
    }

    const displayFullName = fullName?.trim() || username?.trim() || 'NEXUS Engineer';

    if (normalizedUsername) {
      const existingUser = await dbGet('SELECT id FROM users WHERE username = ?', [normalizedUsername]);
      if (existingUser) {
        res.status(409).json({ error: 'This username is already taken' });
        return;
      }
    }

    if (normalizedEmail) {
      const existingEmail = await dbGet('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
      if (existingEmail) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }
    }

    const userId = generateId();
    const passwordHash = hashPassword(password);

    let baseSlug = slugify(username?.trim() || displayFullName);
    let slug = baseSlug;
    let suffix = 1;
    while (await dbGet('SELECT id FROM profiles WHERE slug = ?', [slug])) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const nowStr = new Date().toISOString();
    await dbRun(
      'INSERT INTO users (id, username, email, password_hash, full_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, normalizedUsername || null, normalizedEmail, passwordHash, displayFullName, nowStr, nowStr]
    );

    await dbRun(
      `INSERT INTO profiles (id, user_id, slug, headline, college, branch, daily_focus, mission_note, notification_email, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        generateId(),
        userId,
        slug,
        'AI & Electronics Engineering Student',
        college?.trim() || '',
        branch?.trim() || 'Electronics & Communication Engineering',
        '',
        'Learn → Build → Connect → Innovate → Achieve',
        normalizedEmail || '',
        nowStr,
        nowStr,
      ]
    );

    await dbRun(
      `INSERT INTO notifications (id, user_id, title, message, type, link, created_at)
       VALUES (?, ?, ?, ?, 'welcome', '/settings', ?)`,
      [
        generateId(),
        userId,
        'Welcome to NEXUS 2027',
        'Complete your profile and add your notification email in Profile & Settings to receive 8:00 AM & 8:00 PM daily digests.',
        nowStr,
      ]
    );

    const token = signToken({ sub: userId, email: normalizedEmail || normalizedUsername, name: displayFullName });
    setAuthCookie(req, res, token);

    res.status(201).json({
      user: { id: userId, username: normalizedUsername, email: normalizedEmail || '', fullName: displayFullName },
      profileSlug: slug,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many failed login attempts. Please try again in 15 minutes.' });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    const rawIdentifier = parsed.success
      ? (parsed.data.identifier || parsed.data.username || parsed.data.email || '').trim().toLowerCase()
      : '';
    if (!parsed.success || !rawIdentifier) {
      res.status(400).json({ error: 'Username (or email) and password are required' });
      return;
    }

    const user = await dbGet<{
      id: string;
      username: string | null;
      email: string | null;
      password_hash: string;
      full_name: string;
    }>('SELECT id, username, email, password_hash, full_name FROM users WHERE username = ? OR email = ?', [
      rawIdentifier,
      rawIdentifier,
    ]);

    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      recordFailedLogin(ip);
      res.status(401).json({ error: 'Invalid username/email or password' });
      return;
    }

    clearFailedLogin(ip);
    const token = signToken({ sub: user.id, email: user.email || user.username || '', name: user.full_name });
    setAuthCookie(req, res, token);

    const profile = await dbGet<{ slug: string }>('SELECT slug FROM profiles WHERE user_id = ?', [user.id]);

    res.json({
      user: { id: user.id, username: user.username || '', email: user.email || '', fullName: user.full_name },
      profileSlug: profile?.slug || '',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (_req, res) => {
  res.clearCookie('nexus_token', { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const profile = await dbGet('SELECT * FROM profiles WHERE user_id = ?', [req.user!.id]);
    res.json({
      user: req.user,
      profile,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const schema = z.object({ identifier: z.string().min(1).optional(), email: z.string().min(1).optional() });
    const parsed = schema.safeParse(req.body);
    const raw = parsed.success ? (parsed.data.identifier || parsed.data.email || '').trim().toLowerCase() : '';
    if (!parsed.success || !raw) {
      res.status(400).json({ error: 'Please provide your username or email address' });
      return;
    }

    const user = await dbGet<{ id: string; email: string | null }>(
      'SELECT id, email FROM users WHERE email = ? OR username = ?',
      [raw, raw]
    );

    if (!user) {
      res.json({
        message: 'If an account exists with this identifier, a reset token has been generated.',
      });
      return;
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    await dbRun(
      'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)',
      [generateId(), user.id, tokenHash, expiresAt]
    );

    res.json({
      message: 'Password reset token generated (valid for 30 minutes).',
      ...(process.env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const schema = z.object({
      token: z.string().min(10),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid reset token and password (min 8 chars) required' });
      return;
    }

    const tokenHash = sha256(parsed.data.token.trim());
    const row = await dbGet<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
      `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ? ORDER BY created_at DESC LIMIT 1`,
      [tokenHash]
    );

    if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Reset token is invalid or expired' });
      return;
    }

    const newHash = hashPassword(parsed.data.newPassword);
    const nowStr = new Date().toISOString();
    await dbRun(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, [newHash, nowStr, row.user_id]);
    await dbRun(`UPDATE password_reset_tokens SET used_at = ? WHERE id = ?`, [nowStr, row.id]);

    res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Current password and new password (min 8 chars) required' });
      return;
    }

    const user = await dbGet<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [
      req.user!.id,
    ]);

    if (!user || !verifyPassword(parsed.data.currentPassword, user.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }

    await dbRun(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, [
      hashPassword(parsed.data.newPassword),
      new Date().toISOString(),
      req.user!.id,
    ]);

    res.json({ ok: true, message: 'Password updated' });
  } catch (err) {
    next(err);
  }
});

export default router;
