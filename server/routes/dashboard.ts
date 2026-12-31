import { Router } from 'express';
import { dbAll, dbGet, dbRun } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { computeUserAnalytics } from '../services/analytics.js';
import { evaluateAchievements } from '../services/achievements.js';
import { generateId } from '../utils/crypto.js';

const router = Router();
router.use(requireAuth);

router.get('/overview', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    await evaluateAchievements(userId);
    const [analytics, profile] = await Promise.all([
      computeUserAnalytics(userId),
      dbGet('SELECT * FROM profiles WHERE user_id = ?', [userId]),
    ]);
    res.json({
      user: req.user,
      profile,
      analytics,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    await evaluateAchievements(userId);
    const analytics = await computeUserAnalytics(userId);
    res.json(analytics);
  } catch (err) {
    next(err);
  }
});

router.get('/search', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q) {
      res.json({ results: [] });
      return;
    }

    const like = `%${q}%`;
    const [projects, courses, skills, contacts, hackathons, workshops, goals, career] = await Promise.all([
      dbAll<any>(`SELECT id, title, stage as subtitle FROM projects WHERE user_id = ? AND (LOWER(title) LIKE ? OR LOWER(description) LIKE ?) LIMIT 5`, [userId, like, like]),
      dbAll<any>(`SELECT id, title, provider as subtitle FROM courses WHERE user_id = ? AND (LOWER(title) LIKE ? OR LOWER(provider) LIKE ?) LIMIT 5`, [userId, like, like]),
      dbAll<any>(`SELECT id, name as title, module as subtitle, domain FROM skills WHERE user_id = ? AND (LOWER(name) LIKE ? OR LOWER(module) LIKE ?) LIMIT 6`, [userId, like, like]),
      dbAll<any>(`SELECT id, name as title, company as subtitle FROM contacts WHERE user_id = ? AND (LOWER(name) LIKE ? OR LOWER(company) LIKE ?) LIMIT 5`, [userId, like, like]),
      dbAll<any>(`SELECT id, name as title, status as subtitle FROM hackathons WHERE user_id = ? AND LOWER(name) LIKE ? LIMIT 5`, [userId, like]),
      dbAll<any>(`SELECT id, title, organization as subtitle FROM workshops WHERE user_id = ? AND (LOWER(title) LIKE ? OR LOWER(organization) LIKE ?) LIMIT 5`, [userId, like, like]),
      dbAll<any>(`SELECT id, title, category as subtitle FROM goals WHERE user_id = ? AND LOWER(title) LIKE ? LIMIT 5`, [userId, like]),
      dbAll<any>(`SELECT id, job_title || ' @ ' || company as title, status as subtitle FROM career_applications WHERE user_id = ? AND (LOWER(company) LIKE ? OR LOWER(job_title) LIKE ?) LIMIT 5`, [userId, like, like]),
    ]);

    const results = [
      ...projects.map((r) => ({ ...r, type: 'Project', route: '/projects' })),
      ...courses.map((r) => ({ ...r, type: 'Course', route: '/academy' })),
      ...skills.map((r) => ({
        ...r,
        type: r.domain === 'ece' ? 'ECE Skill' : r.domain === 'personal' ? 'Personal Skill' : 'AI Skill',
        route: r.domain === 'ece' ? '/ece-lab' : r.domain === 'personal' ? '/skills' : '/academy',
      })),
      ...contacts.map((r) => ({ ...r, type: 'Contact', route: '/networking' })),
      ...hackathons.map((r) => ({ ...r, type: 'Hackathon', route: '/hackathons' })),
      ...workshops.map((r) => ({ ...r, type: 'Workshop', route: '/workshops' })),
      ...goals.map((r) => ({ ...r, type: 'Goal', route: '/goals' })),
      ...career.map((r) => ({ ...r, type: 'Opportunity', route: '/career' })),
    ];

    res.json({ results });
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const todayStr = new Date().toISOString().slice(0, 10);
    const dueContacts = await dbAll<any>(
      `SELECT id, name, company, follow_up_date FROM contacts WHERE user_id = ? AND follow_up_date IS NOT NULL AND follow_up_date != '' AND follow_up_date <= ?`,
      [userId, todayStr]
    );

    for (const c of dueContacts) {
      const marker = `Follow-up due: ${c.name}`;
      const exists = await dbGet(
        `SELECT id FROM notifications WHERE user_id = ? AND title = ? AND is_read = 0`,
        [userId, marker]
      );
      if (!exists) {
        await dbRun(
          `INSERT INTO notifications (id, user_id, title, message, type, link) VALUES (?, ?, ?, ?, 'reminder', '/networking')`,
          [
            generateId(),
            userId,
            marker,
            `Scheduled follow-up with ${c.name}${c.company ? ` (${c.company})` : ''} on ${c.follow_up_date}.`,
          ]
        );
      }
    }

    const notifications = await dbAll(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`,
      [userId]
    );
    const unreadRow = await dbGet<{ c: number }>(
      `SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0`,
      [userId]
    );

    res.json({ notifications, unreadCount: Number(unreadRow?.c || 0) });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', async (req: AuthenticatedRequest, res, next) => {
  try {
    await dbRun(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`, [
      String(req.params.id),
      req.user!.id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', async (req: AuthenticatedRequest, res, next) => {
  try {
    await dbRun(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, [req.user!.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
