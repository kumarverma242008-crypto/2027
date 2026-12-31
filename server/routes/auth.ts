import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  dbGet,
  dbRun,
  dbTransaction,
  ensureDbReady,
  getDatabaseMode,
  getJwtSecret,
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

// In-memory IP rate limiter for sensitive auth actions (protects owner credentials)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(bucket: string, ip: string, maxAttempts = 12): boolean {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || entry.resetAt < now) return true;
  return entry.count < maxAttempts;
}

function recordAttempt(bucket: string, ip: string, windowMs = 15 * 60 * 1000): void {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || entry.resetAt < now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

function clearAttempts(bucket: string, ip: string): void {
  rateLimitMap.delete(`${bucket}:${ip}`);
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
  res.setHeader('Cache-Control', 'no-store');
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
      error: process.env.NODE_ENV === 'production' ? 'Database check failed' : err?.message || 'Database check failed',
      hasOwner: false,
      ownerSlug: null,
      publicEnabled: false,
    });
  }
});

router.post('/register', async (req, res, next) => {
  try {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit('register', ip, 10)) {
      res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    await ensureDbReady();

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
    const userId = generateId();
    const passwordHash = hashPassword(password);
    const nowStr = new Date().toISOString();

    const createdSlug = await dbTransaction(async (tx) => {
      // Atomic single-owner lock inside transaction
      if (process.env.ALLOW_MULTI_USER !== 'true') {
        const ownerRow = await tx.get<{ c: number }>('SELECT COUNT(*) as c FROM users');
        if (Number(ownerRow?.c || 0) > 0) {
          throw Object.assign(
            new Error('Portfolio owner account already exists. Please sign in with your owner credentials.'),
            { status: 403 }
          );
        }
      }

      if (normalizedUsername) {
        const existingUser = await tx.get('SELECT id FROM users WHERE username = ?', [normalizedUsername]);
        if (existingUser) {
          throw Object.assign(new Error('This username is already taken'), { status: 409 });
        }
      }

      if (normalizedEmail) {
        const existingEmail = await tx.get('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
        if (existingEmail) {
          throw Object.assign(new Error('An account with this email already exists'), { status: 409 });
        }
      }

      const baseSlug = slugify(username?.trim() || displayFullName);
      let slug = baseSlug;
      let suffix = 1;
      while (await tx.get('SELECT id FROM profiles WHERE slug = ?', [slug])) {
        slug = `${baseSlug}-${suffix++}`;
      }

      await tx.run(
        'INSERT INTO users (id, username, email, password_hash, full_name, token_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
        [userId, normalizedUsername || null, normalizedEmail, passwordHash, displayFullName, nowStr, nowStr]
      );

      await tx.run(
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

      await tx.run(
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

      return slug;
    });

    const secret = await getJwtSecret();
    const token = signToken(
      { sub: userId, email: normalizedEmail || normalizedUsername, name: displayFullName, tv: 1 },
      60 * 60 * 24 * 7,
      secret
    );
    setAuthCookie(req, res, token);

    res.status(201).json({
      user: { id: userId, username: normalizedUsername, email: normalizedEmail || '', fullName: displayFullName },
      profileSlug: createdSlug,
    });
  } catch (err: any) {
    if (err?.status === 403 || err?.status === 409) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    recordAttempt('register', String(req.ip || 'unknown'));
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit('login', ip, 12)) {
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
      token_version: number | null;
    }>('SELECT id, username, email, password_hash, full_name, token_version FROM users WHERE username = ? OR email = ?', [
      rawIdentifier,
      rawIdentifier,
    ]);

    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      recordAttempt('login', ip);
      res.status(401).json({ error: 'Invalid username/email or password' });
      return;
    }

    clearAttempts('login', ip);
    const secret = await getJwtSecret();
    const token = signToken(
      { sub: user.id, email: user.email || user.username || '', name: user.full_name, tv: Number(user.token_version ?? 1) },
      60 * 60 * 24 * 7,
      secret
    );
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
    res.setHeader('Cache-Control', 'no-store');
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
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit('forgot', ip, 6)) {
      res.status(429).json({ error: 'Too many password reset requests. Please wait 15 minutes.' });
      return;
    }
    recordAttempt('forgot', ip);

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
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit('reset', ip, 10)) {
      res.status(429).json({ error: 'Too many password reset attempts. Please try again in 15 minutes.' });
      return;
    }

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
      recordAttempt('reset', ip);
      res.status(400).json({ error: 'Reset token is invalid or expired' });
      return;
    }

    clearAttempts('reset', ip);
    const newHash = hashPassword(parsed.data.newPassword);
    const nowStr = new Date().toISOString();
    await dbRun(
      `UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1, updated_at = ? WHERE id = ?`,
      [newHash, nowStr, row.user_id]
    );
    await dbRun(`UPDATE password_reset_tokens SET used_at = ? WHERE id = ?`, [nowStr, row.id]);

    res.json({ ok: true, message: 'Password updated successfully. All older sessions were signed out.' });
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

    const user = await dbGet<{ password_hash: string; token_version: number | null; email: string | null; username: string | null; full_name: string }>(
      'SELECT password_hash, token_version, email, username, full_name FROM users WHERE id = ?',
      [req.user!.id]
    );

    if (!user || !verifyPassword(parsed.data.currentPassword, user.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }

    const nextVersion = Number(user.token_version ?? 1) + 1;
    await dbRun(`UPDATE users SET password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?`, [
      hashPassword(parsed.data.newPassword),
      nextVersion,
      new Date().toISOString(),
      req.user!.id,
    ]);

    const secret = await getJwtSecret();
    const freshToken = signToken(
      { sub: req.user!.id, email: user.email || user.username || '', name: user.full_name, tv: nextVersion },
      60 * 60 * 24 * 7,
      secret
    );
    setAuthCookie(req, res, freshToken);

    res.json({ ok: true, message: 'Password updated and older sessions revoked' });
  } catch (err) {
    next(err);
  }
});

export default router;
