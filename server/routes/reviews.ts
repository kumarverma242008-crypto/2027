import { Router } from 'express';
import { dbAll, dbGet, dbRun } from '../db/database.js';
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
router.get('/daily', async (req: AuthenticatedRequest, res, next) => {
  try {
    const rows = await dbAll('SELECT * FROM daily_reviews WHERE user_id = ? ORDER BY review_date DESC LIMIT 60', [
      req.user!.id,
    ]);
    res.json({
      reviews: rows.map((r: any) => ({
        ...r,
        tomorrow_priorities: safeJson(r.tomorrow_priorities_json, []),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/daily', async (req: AuthenticatedRequest, res, next) => {
  try {
    const b = req.body || {};
    const reviewDate = String(b.review_date || new Date().toISOString().slice(0, 10));

    const existing = await dbGet<{ id: string }>(
      'SELECT id FROM daily_reviews WHERE user_id = ? AND review_date = ?',
      [req.user!.id, reviewDate]
    );

    if (existing) {
      await dbRun(
        `UPDATE daily_reviews SET
          learned_today = ?, practised_today = ?, tasks_completed_summary = ?, time_invested_minutes = ?,
          problems_faced = ?, observations = ?, tomorrow_priorities_json = ?, mood_rating = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
        [
          b.learned_today ?? '',
          b.practised_today ?? '',
          b.tasks_completed_summary ?? '',
          Number(b.time_invested_minutes || 0),
          b.problems_faced ?? '',
          b.observations ?? '',
          JSON.stringify(Array.isArray(b.tomorrow_priorities) ? b.tomorrow_priorities : []),
          Number(b.mood_rating || 4),
          existing.id,
          req.user!.id,
        ]
      );
      await evaluateAchievements(req.user!.id);
      const updated = await dbGet<any>('SELECT * FROM daily_reviews WHERE id = ?', [existing.id]);
      res.json({ review: { ...updated, tomorrow_priorities: safeJson(updated.tomorrow_priorities_json, []) } });
      return;
    }

    const id = generateId();
    await dbRun(
      `INSERT INTO daily_reviews (
        id, user_id, review_date, learned_today, practised_today, tasks_completed_summary,
        time_invested_minutes, problems_faced, observations, tomorrow_priorities_json, mood_rating
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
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
        Number(b.mood_rating || 4),
      ]
    );
    await evaluateAchievements(req.user!.id);
    const created = await dbGet<any>('SELECT * FROM daily_reviews WHERE id = ?', [id]);
    res.status(201).json({ review: { ...created, tomorrow_priorities: safeJson(created.tomorrow_priorities_json, []) } });
  } catch (err) {
    next(err);
  }
});

router.delete('/daily/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    await dbRun('DELETE FROM daily_reviews WHERE id = ? AND user_id = ?', [String(req.params.id), req.user!.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- WEEKLY REVIEWS ---
router.get('/weekly', async (req: AuthenticatedRequest, res, next) => {
  try {
    const rows = await dbAll('SELECT * FROM weekly_reviews WHERE user_id = ? ORDER BY week_start DESC LIMIT 30', [
      req.user!.id,
    ]);
    res.json({
      reviews: rows.map((r: any) => ({
        ...r,
        next_week_priorities: safeJson(r.next_week_priorities_json, []),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/weekly/aggregate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const weekStart = String(req.query.week_start || new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
    const weekEnd = String(req.query.week_end || new Date().toISOString().slice(0, 10));
    const metrics = await aggregatePeriodMetrics(req.user!.id, weekStart, weekEnd);
    res.json(metrics);
  } catch (err) {
    next(err);
  }
});

router.post('/weekly', async (req: AuthenticatedRequest, res, next) => {
  try {
    const b = req.body || {};
    const weekStart = String(b.week_start || new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
    const weekEnd = String(b.week_end || new Date().toISOString().slice(0, 10));

    const existing = await dbGet<{ id: string }>(
      'SELECT id FROM weekly_reviews WHERE user_id = ? AND week_start = ?',
      [req.user!.id, weekStart]
    );

    if (existing) {
      await dbRun(
        `UPDATE weekly_reviews SET
          week_end = ?, accomplishments = ?, courses_progressed = ?, skills_practised = ?,
          project_progress = ?, networking_activity = ?, opportunities_explored = ?, challenges = ?,
          next_week_priorities_json = ?, ai_analysis = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
        [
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
          req.user!.id,
        ]
      );
      const updated = await dbGet<any>('SELECT * FROM weekly_reviews WHERE id = ?', [existing.id]);
      res.json({ review: { ...updated, next_week_priorities: safeJson(updated.next_week_priorities_json, []) } });
      return;
    }

    const id = generateId();
    await dbRun(
      `INSERT INTO weekly_reviews (
        id, user_id, week_start, week_end, accomplishments, courses_progressed, skills_practised,
        project_progress, networking_activity, opportunities_explored, challenges, next_week_priorities_json, ai_analysis
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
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
        b.ai_analysis ?? '',
      ]
    );
    const created = await dbGet<any>('SELECT * FROM weekly_reviews WHERE id = ?', [id]);
    res.status(201).json({ review: { ...created, next_week_priorities: safeJson(created.next_week_priorities_json, []) } });
  } catch (err) {
    next(err);
  }
});

// --- MONTHLY REVIEWS ---
router.get('/monthly', async (req: AuthenticatedRequest, res, next) => {
  try {
    const rows = await dbAll('SELECT * FROM monthly_reviews WHERE user_id = ? ORDER BY month_key DESC LIMIT 24', [
      req.user!.id,
    ]);
    res.json({
      reviews: rows.map((r: any) => ({
        ...r,
        next_month_objectives: safeJson(r.next_month_objectives_json, []),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/monthly/aggregate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const monthKey = String(req.query.month_key || new Date().toISOString().slice(0, 7));
    const start = `${monthKey}-01`;
    const end = `${monthKey}-31`;
    const metrics = await aggregatePeriodMetrics(req.user!.id, start, end);
    res.json(metrics);
  } catch (err) {
    next(err);
  }
});

router.post('/monthly', async (req: AuthenticatedRequest, res, next) => {
  try {
    const b = req.body || {};
    const monthKey = String(b.month_key || new Date().toISOString().slice(0, 7));

    const existing = await dbGet<{ id: string }>(
      'SELECT id FROM monthly_reviews WHERE user_id = ? AND month_key = ?',
      [req.user!.id, monthKey]
    );

    if (existing) {
      await dbRun(
        `UPDATE monthly_reviews SET
          performance_summary = ?, skill_improvement = ?, learning_progress = ?, project_milestones = ?,
          hackathon_activity = ?, workshop_activity = ?, networking_progress = ?, career_progress = ?,
          areas_to_improve = ?, next_month_objectives_json = ?, ai_analysis = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
        [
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
          req.user!.id,
        ]
      );
      const updated = await dbGet<any>('SELECT * FROM monthly_reviews WHERE id = ?', [existing.id]);
      res.json({ review: { ...updated, next_month_objectives: safeJson(updated.next_month_objectives_json, []) } });
      return;
    }

    const id = generateId();
    await dbRun(
      `INSERT INTO monthly_reviews (
        id, user_id, month_key, performance_summary, skill_improvement, learning_progress,
        project_milestones, hackathon_activity, workshop_activity, networking_progress,
        career_progress, areas_to_improve, next_month_objectives_json, ai_analysis
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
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
        b.ai_analysis ?? '',
      ]
    );
    const created = await dbGet<any>('SELECT * FROM monthly_reviews WHERE id = ?', [id]);
    res.status(201).json({ review: { ...created, next_month_objectives: safeJson(created.next_month_objectives_json, []) } });
  } catch (err) {
    next(err);
  }
});

router.post('/ai-analyze', async (req: AuthenticatedRequest, res, next) => {
  try {
    const b = req.body || {};
    const result = await generateReviewAnalysis({
      userId: req.user!.id,
      periodLabel: String(b.periodLabel || 'Review Period'),
      metricsSummary: b.metricsSummary || {},
      userReflection: String(b.userReflection || ''),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

async function aggregatePeriodMetrics(userId: string, startDate: string, endDate: string) {
  const [
    logs,
    tasksRow,
    dailyRow,
    coursesActive,
    projects,
    contactsRow,
    appsRow,
    hackathonsCount,
    workshopsCompleted,
  ] = await Promise.all([
    dbAll<any>(`SELECT * FROM learning_logs WHERE user_id = ? AND logged_at >= ? AND logged_at <= ?`, [
      userId,
      startDate,
      endDate,
    ]),
    dbGet<{ c: number }>(
      `SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND completed = 1 AND SUBSTR(CAST(completed_at AS TEXT), 1, 10) >= ? AND SUBSTR(CAST(completed_at AS TEXT), 1, 10) <= ?`,
      [userId, startDate, endDate]
    ),
    dbGet<{ c: number }>(
      `SELECT COUNT(*) as c FROM daily_reviews WHERE user_id = ? AND review_date >= ? AND review_date <= ?`,
      [userId, startDate, endDate]
    ),
    dbAll(`SELECT title, completion_pct, status FROM courses WHERE user_id = ?`, [userId]),
    dbAll(`SELECT title, stage, progress_pct FROM projects WHERE user_id = ?`, [userId]),
    dbGet<{ c: number }>(
      `SELECT COUNT(*) as c FROM contacts WHERE user_id = ? AND SUBSTR(CAST(created_at AS TEXT), 1, 10) >= ? AND SUBSTR(CAST(created_at AS TEXT), 1, 10) <= ?`,
      [userId, startDate, endDate]
    ),
    dbGet<{ c: number }>(
      `SELECT COUNT(*) as c FROM career_applications WHERE user_id = ? AND SUBSTR(CAST(created_at AS TEXT), 1, 10) >= ? AND SUBSTR(CAST(created_at AS TEXT), 1, 10) <= ?`,
      [userId, startDate, endDate]
    ),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM hackathons WHERE user_id = ?`, [userId]),
    dbGet<{ c: number; att: number }>(
      `SELECT COUNT(*) as c, COALESCE(SUM(attendance_count), 0) as att FROM workshops WHERE user_id = ? AND status = 'completed'`,
      [userId]
    ),
  ]);

  const totalMinutes = logs.reduce((a, l) => a + (Number(l.duration_minutes) || 0), 0);
  const topicsPractised = Array.from(new Set(logs.map((l) => l.topic)));

  return {
    startDate,
    endDate,
    learningHours: Number((totalMinutes / 60).toFixed(1)),
    sessionsLogged: logs.length,
    topicsPractised,
    tasksCompleted: Number(tasksRow?.c || 0),
    dailyReviewsCount: Number(dailyRow?.c || 0),
    coursesCount: coursesActive.length,
    projectsCount: projects.length,
    contactsAdded: Number(contactsRow?.c || 0),
    applicationsCount: Number(appsRow?.c || 0),
    hackathonsTracked: Number(hackathonsCount?.c || 0),
    workshopsCompleted: Number(workshopsCompleted?.c || 0),
    workshopAttendance: Number(workshopsCompleted?.att || 0),
  };
}

export default router;
