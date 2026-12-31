import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { computeUserAnalytics } from '../services/analytics.js';
import { evaluateAchievements } from '../services/achievements.js';
import { generateId } from '../utils/crypto.js';

const router = Router();
router.use(requireAuth);

router.get('/overview', (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  evaluateAchievements(userId);
  const analytics = computeUserAnalytics(userId);
  const db = getDb();
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId);
  res.json({
    user: req.user,
    profile,
    analytics,
  });
});

router.get('/analytics', (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  evaluateAchievements(userId);
  const analytics = computeUserAnalytics(userId);
  res.json(analytics);
});

router.get('/search', (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ results: [] });
    return;
  }

  const db = getDb();
  const like = `%${q}%`;

  const projects = db
    .prepare(`SELECT id, title, stage as subtitle FROM projects WHERE user_id = ? AND (LOWER(title) LIKE ? OR LOWER(description) LIKE ?) LIMIT 5`)
    .all(userId, like, like) as any[];
  const courses = db
    .prepare(`SELECT id, title, provider as subtitle FROM courses WHERE user_id = ? AND (LOWER(title) LIKE ? OR LOWER(provider) LIKE ?) LIMIT 5`)
    .all(userId, like, like) as any[];
  const skills = db
    .prepare(`SELECT id, name as title, module as subtitle, domain FROM skills WHERE user_id = ? AND (LOWER(name) LIKE ? OR LOWER(module) LIKE ?) LIMIT 6`)
    .all(userId, like, like) as any[];
  const contacts = db
    .prepare(`SELECT id, name as title, company as subtitle FROM contacts WHERE user_id = ? AND (LOWER(name) LIKE ? OR LOWER(company) LIKE ?) LIMIT 5`)
    .all(userId, like, like) as any[];
  const hackathons = db
    .prepare(`SELECT id, name as title, status as subtitle FROM hackathons WHERE user_id = ? AND LOWER(name) LIKE ? LIMIT 5`)
    .all(userId, like) as any[];
  const workshops = db
    .prepare(`SELECT id, title, organization as subtitle FROM workshops WHERE user_id = ? AND (LOWER(title) LIKE ? OR LOWER(organization) LIKE ?) LIMIT 5`)
    .all(userId, like) as any[];
  const goals = db
    .prepare(`SELECT id, title, category as subtitle FROM goals WHERE user_id = ? AND LOWER(title) LIKE ? LIMIT 5`)
    .all(userId, like) as any[];
  const career = db
    .prepare(`SELECT id, job_title || ' @ ' || company as title, status as subtitle FROM career_applications WHERE user_id = ? AND (LOWER(company) LIKE ? OR LOWER(job_title) LIKE ?) LIMIT 5`)
    .all(userId, like, like) as any[];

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
});

router.get('/notifications', (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const db = getDb();

  // Also synthesize smart non-duplicate reminder notifications for due follow-ups / revision reminders
  const todayStr = new Date().toISOString().slice(0, 10);
  const dueContacts = db
    .prepare(`SELECT id, name, company, follow_up_date FROM contacts WHERE user_id = ? AND follow_up_date IS NOT NULL AND follow_up_date != '' AND follow_up_date <= ?`)
    .all(userId, todayStr) as any[];

  for (const c of dueContacts) {
    const marker = `Follow-up due: ${c.name}`;
    const exists = db
      .prepare(`SELECT id FROM notifications WHERE user_id = ? AND title = ? AND is_read = 0`)
      .get(userId, marker);
    if (!exists) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, link) VALUES (?, ?, ?, ?, 'reminder', '/networking')`
      ).run(generateId(), userId, marker, `Scheduled follow-up with ${c.name}${c.company ? ` (${c.company})` : ''} on ${c.follow_up_date}.`);
    }
  }

  const notifications = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`)
    .all(userId);
  const unreadCount = (
    db.prepare(`SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0`).get(userId) as { c: number }
  ).c;

  res.json({ notifications, unreadCount });
});

router.patch('/notifications/:id/read', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(String(req.params.id), req.user!.id);
  res.json({ ok: true });
});

router.post('/notifications/read-all', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
  res.json({ ok: true });
});

export default router;
