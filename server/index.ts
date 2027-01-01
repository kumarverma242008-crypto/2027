import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { ensureDbReady, getDatabaseMode, isDatabaseConfigured } from './db/database.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import learningRoutes from './routes/learning.js';
import workspaceRoutes from './routes/workspace.js';
import careerCrmRoutes from './routes/careerCrm.js';
import reviewsRoutes from './routes/reviews.js';
import mentorRoutes from './routes/mentor.js';
import profileRoutes, { publicProfileRouter } from './routes/profile.js';
import digestRoutes from './routes/digests.js';
import agentRoutes from './routes/agent.js';
import emailRoutes from './routes/emails.js';

function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>(['http://localhost:5173', 'http://localhost:3001', 'http://127.0.0.1:5173', 'http://127.0.0.1:3001']);
  if (process.env.APP_URL) allowed.add(process.env.APP_URL.trim().replace(/\/+$/, ''));
  if (process.env.VERCEL_URL) allowed.add(`https://${process.env.VERCEL_URL.trim()}`);
  if (process.env.VERCEL_BRANCH_URL) allowed.add(`https://${process.env.VERCEL_BRANCH_URL.trim()}`);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    allowed.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`);
  }
  return allowed;
}

export function createApp() {
  if (isDatabaseConfigured()) {
    void ensureDbReady().catch((err) => {
      console.error('Database initialization warning:', err?.message || err);
    });
  }

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );

  // Lightweight built-in rate limiter (zero paid deps) for auth & AI endpoints
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const createRateLimiter = (scope: string, maxReq: number, windowMs = 60_000) => {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (process.env.NODE_ENV === 'test') return next();
      const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
      const key = `${scope}:${ip}`;
      const now = Date.now();
      const bucket = rateBuckets.get(key);
      if (!bucket || now > bucket.resetAt) {
        rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
        if (rateBuckets.size > 500) {
          for (const [k, v] of rateBuckets.entries()) {
            if (now > v.resetAt) rateBuckets.delete(k);
          }
        }
        return next();
      }
      bucket.count += 1;
      if (bucket.count > maxReq) {
        res.status(429).json({ error: 'Too many requests. Please pause a moment and try again.' });
        return;
      }
      next();
    };
  };

  const allowedOrigins = getAllowedOrigins();
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  // Defense-in-depth CSRF Origin verification for mutating API requests
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }
    const origin = req.headers.origin;
    if (!origin) return next();
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
      if (originHost === requestHost || allowedOrigins.has(origin)) {
        return next();
      }
      res.status(403).json({ error: 'Cross-origin state mutation blocked' });
    } catch {
      res.status(403).json({ error: 'Invalid request origin' });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      platform: 'NEXUS 2027',
      databaseConfigured: isDatabaseConfigured(),
      databaseMode: getDatabaseMode(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createRateLimiter('auth', 40), authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/learning', learningRoutes);
  app.use('/api/workspace', workspaceRoutes);
  app.use('/api/career-crm', careerCrmRoutes);
  app.use('/api/reviews', reviewsRoutes);
  app.use('/api/mentor', createRateLimiter('mentor', 60), mentorRoutes);
  app.use('/api/agent', createRateLimiter('agent', 60), agentRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/digests', digestRoutes);
  app.use('/api/emails', createRateLimiter('emails', 50), emailRoutes);
  app.use('/api/public', publicProfileRouter);

  // Serve built frontend in production
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API Error:', err);
    const status = typeof err?.status === 'number' ? err.status : 500;
    const message =
      status >= 500 && process.env.NODE_ENV === 'production' && err?.name !== 'DatabaseConfigError'
        ? 'Internal server error'
        : err?.message || 'Internal server error';
    res.status(status).json({ error: message });
  });

  return app;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === path.resolve(import.meta.filename).toLowerCase();

if (isDirectRun) {
  const port = Number(process.env.PORT || 3001);
  ensureDbReady()
    .then(() => {
      const app = createApp();
      app.listen(port, () => {
        console.log(`NEXUS 2027 API running on http://localhost:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize database:', err);
      process.exit(1);
    });
}
