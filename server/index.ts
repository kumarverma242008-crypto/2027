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

export function createApp() {
  if (isDatabaseConfigured()) {
    void ensureDbReady().catch((err) => {
      console.error('Database initialization warning:', err?.message || err);
    });
  }

  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin: process.env.APP_URL || 'http://localhost:5173',
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      platform: 'NEXUS 2027',
      databaseConfigured: isDatabaseConfigured(),
      databaseMode: getDatabaseMode(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/learning', learningRoutes);
  app.use('/api/workspace', workspaceRoutes);
  app.use('/api/career-crm', careerCrmRoutes);
  app.use('/api/reviews', reviewsRoutes);
  app.use('/api/mentor', mentorRoutes);
  app.use('/api/agent', agentRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/digests', digestRoutes);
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
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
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
