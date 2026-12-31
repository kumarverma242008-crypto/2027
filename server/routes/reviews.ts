import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { evaluateAchievements } from '../services/achievements.js';
import { generateReviewAnalysis } from '../services/aiMentor.js';

const router = Router();
router.use(requireAuth);

function safeJson<T>(val: unknown, fallback: T): T {
  if (typeof val !== 'string') return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

// --- DAILY REVIEWS ---
router.get('/daily', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM daily_reviews WHERE user_id = ? ORDER BY review_date DESC LIMIT 60')
    .all(req.user!.id);
  res.json({
    reviews: rows.map((r: any) => ({
      ...r,
      tomorrow_priorities: safeJson(r.tomorrow_priorities_json, []),
    })),
  });
});

router.post('/daily', (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const reviewDate = String(b.review_date || new Date().toISOString().slice(0, 10));
  const db = getDb();

  const existing = db
    .prepare('SELECT id FROM daily_reviews WHERE user_id = ? AND review_date = ?')
    .get(req.user!.id, reviewDate) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE daily_reviews SET
        learned_today = ?, practised_today = ?, tasks_completed_summary = ?, time_invested_minutes = ?,
        problems_faced = ?, observations = ?, tomorrow_priorities_json = ?, mood_rating = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(
      b.learned_today ?? '',
      b.practised_today ?? '',
      b.tasks_completed_summary ?? '',
      Number(b.time_invested_minutes || 0),
      b.problems_faced ?? '',
      b.observations ?? '',
      JSON.stringify(Array.isArray(b.tomorrow_priorities) ? b.tomorrow_priorities : []),
      Number(b.mood_rating || 4),
      existing.id,
      req.user!.id
    );
    evaluateAchievements(req.user!.id);
    const updated = db.prepare('SELECT * FROM daily_reviews WHERE id = ?').get(existing.id) as any;
    res.json({ review: { ...updated, tomorrow_priorities: safeJson(updated.tomorrow_priorities_json, []) } });
    return;
  }

  const id = generateId();
  db.prepare(
    `INSERT INTO daily_reviews (
      id, user_id, review_date, learned_today, practised_today, tasks_completed_summary,
      time_invested_minutes, problems_faced, observations, tomorrow_priorities_json, mood_rating
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    reviewDate,
    b.learned_today ?? '',
    b.practised_today ?? '',
    b.tasks_completed_summary ?? '',
    Number(b.time_invested_minutes || 0),
    b.problems_faced ?? '',
    b.observations ?? '',
    JSON.stringify(Array.isArray(b.tomorrow_priorities) ? b.tomorrow_priorities : []),
    Number(b.mood_rating || 4)
  );
  evaluateAchievements(req.user!.id);
  const created = db.prepare('SELECT * FROM daily_reviews WHERE id = ?').get(id) as any;
  res.status(201).json({ review: { ...created, tomorrow_priorities: safeJson(created.tomorrow_priorities_json, []) } });
});

router.delete('/daily/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  db.prepare('DELETE FROM daily_reviews WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  res.json({ ok: true });
});

// --- WEEKLY REVIEWS ---
router.get('/weekly', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM weekly_reviews WHERE user_id = ? ORDER BY week_start DESC LIMIT 30')
    .all(req.user!.id);
  res.json({
    reviews: rows.map((r: any) => ({
      ...r,
      next_week_priorities: safeJson(r.next_week_priorities_json, []),
    })),
  });
});

router.get('/weekly/aggregate', (req: AuthenticatedRequest, res) => {
  const weekStart = String(req.query.week_start || new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
  const weekEnd = String(req.query.week_end || new Date().toISOString().slice(0, 10));
  const metrics = aggregatePeriodMetrics(req.user!.id, weekStart, weekEnd);
  res.json(metrics);
});

router.post('/weekly', (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const weekStart = String(b.week_start || new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
  const weekEnd = String(b.week_end || new Date().toISOString().slice(0, 10));
  const db = getDb();

  const existing = db
    .prepare('SELECT id FROM weekly_reviews WHERE user_id = ? AND week_start = ?')
    .get(req.user!.id, weekStart) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE weekly_reviews SET
        week_end = ?, accomplishments = ?, courses_progressed = ?, skills_practised = ?,
        project_progress = ?, networking_activity = ?, opportunities_explored = ?, challenges = ?,
        next_week_priorities_json = ?, ai_analysis = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(
      weekEnd,
      b.accomplishments ?? '',
      b.courses_progressed ?? '',
      b.skills_practised ?? '',
      b.project_progress ?? '',
      b.networking_activity ?? '',
      b.opportunities_explored ?? '',
      b.challenges ?? '',
      JSON.stringify(Array.isArray(b.next_week_priorities) ? b.next_week_priorities : []),
      b.ai_analysis ?? '',
      existing.id,
      req.user!.id
    );
    const updated = db.prepare('SELECT * FROM weekly_reviews WHERE id = ?').get(existing.id) as any;
    res.json({ review: { ...updated, next_week_priorities: safeJson(updated.next_week_priorities_json, []) } });
    return;
  }

  const id = generateId();
  db.prepare(
    `INSERT INTO weekly_reviews (
      id, user_id, week_start, week_end, accomplishments, courses_progressed, skills_practised,
      project_progress, networking_activity, opportunities_explored, challenges, next_week_priorities_json, ai_analysis
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    weekStart,
    weekEnd,
    b.accomplishments ?? '',
    b.courses_progressed ?? '',
    b.skills_practised ?? '',
    b.project_progress ?? '',
    b.networking_activity ?? '',
    b.opportunities_explored ?? '',
    b.challenges ?? '',
    JSON.stringify(Array.isArray(b.next_week_priorities) ? b.next_week_priorities : []),
    b.ai_analysis ?? ''
  );
  const created = db.prepare('SELECT * FROM weekly_reviews WHERE id = ?').get(id) as any;
  res.status(201).json({ review: { ...created, next_week_priorities: safeJson(created.next_week_priorities_json, []) } });
});

// --- MONTHLY REVIEWS ---
router.get('/monthly', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM monthly_reviews WHERE user_id = ? ORDER BY month_key DESC LIMIT 24')
    .all(req.user!.id);
  res.json({
    reviews: rows.map((r: any) => ({
      ...r,
      next_month_objectives: safeJson(r.next_month_objectives_json, []),
    })),
  });
});

router.get('/monthly/aggregate', (req: AuthenticatedRequest, res) => {
  const monthKey = String(req.query.month_key || new Date().toISOString().slice(0, 7));
  const start = `${monthKey}-01`;
  const end = `${monthKey}-31`;
  const metrics = aggregatePeriodMetrics(req.user!.id, start, end);
  res.json(metrics);
});

router.post('/monthly', (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const monthKey = String(b.month_key || new Date().toISOString().slice(0, 7));
  const db = getDb();

  const existing = db
    .prepare('SELECT id FROM monthly_reviews WHERE user_id = ? AND month_key = ?')
    .get(req.user!.id, monthKey) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE monthly_reviews SET
        performance_summary = ?, skill_improvement = ?, learning_progress = ?, project_milestones = ?,
        hackathon_activity = ?, workshop_activity = ?, networking_progress = ?, career_progress = ?,
        areas_to_improve = ?, next_month_objectives_json = ?, ai_analysis = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(
      b.performance_summary ?? '',
      b.skill_improvement ?? '',
      b.learning_progress ?? '',
      b.project_milestones ?? '',
      b.hackathon_activity ?? '',
      b.workshop_activity ?? '',
      b.networking_progress ?? '',
      b.career_progress ?? '',
      b.areas_to_improve ?? '',
      JSON.stringify(Array.isArray(b.next_month_objectives) ? b.next_month_objectives : []),
      b.ai_analysis ?? '',
      existing.id,
      req.user!.id
    );
    const updated = db.prepare('SELECT * FROM monthly_reviews WHERE id = ?').get(existing.id) as any;
    res.json({ review: { ...updated, next_month_objectives: safeJson(updated.next_month_objectives_json, []) } });
    return;
  }

  const id = generateId();
  db.prepare(
    `INSERT INTO monthly_reviews (
      id, user_id, month_key, performance_summary, skill_improvement, learning_progress,
      project_milestones, hackathon_activity, workshop_activity, networking_progress,
      career_progress, areas_to_improve, next_month_objectives_json, ai_analysis
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    monthKey,
    b.performance_summary ?? '',
    b.skill_improvement ?? '',
    b.learning_progress ?? '',
    b.project_milestones ?? '',
    b.hackathon_activity ?? '',
    b.workshop_activity ?? '',
    b.networking_progress ?? '',
    b.career_progress ?? '',
    b.areas_to_improve ?? '',
    JSON.stringify(Array.isArray(b.next_month_objectives) ? b.next_month_objectives : []),
    b.ai_analysis ?? ''
  );
  const created = db.prepare('SELECT * FROM monthly_reviews WHERE id = ?').get(id) as any;
  res.status(201).json({ review: { ...created, next_month_objectives: safeJson(created.next_month_objectives_json, []) } });
});

router.post('/ai-analyze', async (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const result = await generateReviewAnalysis({
    userId: req.user!.id,
    periodLabel: String(b.periodLabel || 'Review Period'),
    metricsSummary: b.metricsSummary || {},
    userReflection: String(b.userReflection || ''),
  });
  res.json(result);
});

function aggregatePeriodMetrics(userId: string, startDate: string, endDate: string) {
  const db = getDb();
  const logs = db
    .prepare(`SELECT * FROM learning_logs WHERE user_id = ? AND logged_at >= ? AND logged_at <= ?`)
    .all(userId, startDate, endDate) as any[];
  const tasksCompleted = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND completed = 1 AND substr(completed_at, 1, 10) >= ? AND substr(completed_at, 1, 10) <= ?`
      )
      .get(userId, startDate, endDate) as { c: number }
  ).c;
  const dailyReviewsCount = (
    db
      .prepare(`SELECT COUNT(*) as c FROM daily_reviews WHERE user_id = ? AND review_date >= ? AND review_date <= ?`)
      .get(userId, startDate, endDate) as { c: number }
  ).c;
  const coursesActive = db.prepare(`SELECT title, completion_pct, status FROM courses WHERE user_id = ?`).all(userId);
  const projects = db.prepare(`SELECT title, stage, progress_pct FROM projects WHERE user_id = ?`).all(userId);
  const contactsAdded = (
    db
      .prepare(`SELECT COUNT(*) as c FROM contacts WHERE user_id = ? AND substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ?`)
      .get(userId, startDate, endDate) as { c: number }
  ).c;
  const applicationsCount = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM career_applications WHERE user_id = ? AND substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ?`
      )
      .get(userId, startDate, endDate) as { c: number }
  ).c;
  const hackathonsCount = db.prepare(`SELECT COUNT(*) as c FROM hackathons WHERE user_id = ?`).get(userId) as { c: number };
  const workshopsCompleted = db
    .prepare(`SELECT COUNT(*) as c, COALESCE(SUM(attendance_count), 0) as att FROM workshops WHERE user_id = ? AND status = 'completed'`)
    .get(userId) as { c: number; att: number };

  const totalMinutes = logs.reduce((a, l) => a + (Number(l.duration_minutes) || 0), 0);
  const topicsPractised = Array.from(new Set(logs.map((l) => l.topic)));

  return {
    startDate,
    endDate,
    learningHours: Number((totalMinutes / 60).toFixed(1)),
    sessionsLogged: logs.length,
    topicsPractised,
    tasksCompleted,
    dailyReviewsCount,
    coursesCount: coursesActive.length,
    projectsCount: projects.length,
    contactsAdded,
    applicationsCount,
    hackathonsTracked: hackathonsCount.c,
    workshopsCompleted: workshopsCompleted.c,
    workshopAttendance: workshopsCompleted.att,
  };
}

export default router;
