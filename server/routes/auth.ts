import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../db/database.js';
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

const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  college: z.string().max(150).optional(),
  branch: z.string().max(150).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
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

router.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    return;
  }

  const { fullName, email, password, college, branch } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();
  const db = getDb();

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const userId = generateId();
  const passwordHash = hashPassword(password);

  let baseSlug = slugify(fullName);
  let slug = baseSlug;
  let suffix = 1;
  while (db.prepare('SELECT id FROM profiles WHERE slug = ?').get(slug)) {
    slug = `${baseSlug}-${suffix++}`;
  }

  db.prepare('INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)').run(
    userId,
    normalizedEmail,
    passwordHash,
    fullName.trim()
  );

  db.prepare(
    `INSERT INTO profiles (id, user_id, slug, headline, college, branch, daily_focus, mission_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateId(),
    userId,
    slug,
    'AI & Electronics Engineering Student',
    college?.trim() || '',
    branch?.trim() || 'Electronics & Communication Engineering',
    '',
    'Learn → Build → Connect → Innovate → Achieve'
  );

  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, link)
     VALUES (?, ?, ?, ?, 'welcome', '/academy')`
  ).run(
    generateId(),
    userId,
    'Welcome to NEXUS 2027',
    'Your Personal Growth & Innovation OS is ready. Start by setting your 2027 daily focus or adding your existing skills.'
  );

  const token = signToken({ sub: userId, email: normalizedEmail, name: fullName.trim() });
  setAuthCookie(req, res, token);

  res.status(201).json({
    user: { id: userId, email: normalizedEmail, fullName: fullName.trim() },
    profileSlug: slug,
  });
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required' });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const db = getDb();

  const user = db
    .prepare('SELECT id, email, password_hash, full_name FROM users WHERE email = ?')
    .get(normalizedEmail) as
    | { id: string; email: string; password_hash: string; full_name: string }
    | undefined;

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const token = signToken({ sub: user.id, email: user.email, name: user.full_name });
  setAuthCookie(req, res, token);

  const profile = db.prepare('SELECT slug FROM profiles WHERE user_id = ?').get(user.id) as
    | { slug: string }
    | undefined;

  res.json({
    user: { id: user.id, email: user.email, fullName: user.full_name },
    profileSlug: profile?.slug || '',
  });
});

router.post('/logout', (_req, res) => {
  res.clearCookie('nexus_token', { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user!.id);
  res.json({
    user: req.user,
    profile,
  });
});

router.post('/forgot-password', (req, res) => {
  const schema = z.object({ email: z.string().email() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email address' });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const db = getDb();
  const user = db.prepare('SELECT id, email FROM users WHERE email = ?').get(normalizedEmail) as
    | { id: string; email: string }
    | undefined;

  if (!user) {
    res.json({
      message: 'If an account exists with this email, a reset token has been generated.',
    });
    return;
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.prepare(
    'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)'
  ).run(generateId(), user.id, tokenHash, expiresAt);

  // In production with SMTP configured, email the token; in local/self-hosted mode, return token notice only when non-production so the flow is testable end-to-end.
  res.json({
    message: 'Password reset token generated (valid for 30 minutes).',
    ...(process.env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {}),
  });
});

router.post('/reset-password', (req, res) => {
  const schema = z.object({
    token: z.string().min(10),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid reset token and password (min 8 chars) required' });
    return;
  }

  const db = getDb();
  const tokenHash = sha256(parsed.data.token.trim());
  const row = db
    .prepare(
      `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ? ORDER BY created_at DESC LIMIT 1`
    )
    .get(tokenHash) as
    | { id: string; user_id: string; expires_at: string; used_at: string | null }
    | undefined;

  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Reset token is invalid or expired' });
    return;
  }

  const newHash = hashPassword(parsed.data.newPassword);
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    newHash,
    row.user_id
  );
  db.prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?`).run(row.id);

  res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
});

router.post('/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Current password and new password (min 8 chars) required' });
    return;
  }

  const db = getDb();
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
    | { password_hash: string }
    | undefined;

  if (!user || !verifyPassword(parsed.data.currentPassword, user.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hashPassword(parsed.data.newPassword),
    req.user!.id
  );

  res.json({ ok: true, message: 'Password updated' });
});

export default router;
