import { Router } from 'express';
import { z } from 'zod';
import { dbAll, dbGet, dbRun } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { evaluateAchievements } from '../services/achievements.js';

const router = Router();
router.use(requireAuth);

// --- COURSES ---
router.get('/courses', async (req: AuthenticatedRequest, res, next) => {
  try {
    const rows = (
      await dbAll('SELECT * FROM courses WHERE user_id = ? ORDER BY updated_at DESC', [req.user!.id])
    ).map(hydrateCourse);
    res.json({ courses: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/courses', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      category: z.string().min(1),
      title: z.string().min(1).max(200),
      provider: z.string().max(150).optional().default(''),
      url: z.string().max(500).optional().default(''),
      completion_pct: z.number().min(0).max(100).optional().default(0),
      status: z.enum(['planned', 'in_progress', 'completed']).optional().default('in_progress'),
      certificate_earned: z.boolean().optional().default(false),
      certificate_url: z.string().max(500).optional().default(''),
      notes: z.string().optional().default(''),
      objectives: z.array(z.string()).optional().default([]),
      resources: z.array(z.object({ label: z.string(), url: z.string() })).optional().default([]),
      lessons: z.array(z.object({ id: z.string(), title: z.string(), completed: z.boolean() })).optional().default([]),
      exercises_notes: z.string().optional().default(''),
      revision_reminder_date: z.string().nullable().optional().default(null),
      is_public: z.boolean().optional().default(false),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid course data' });
      return;
    }

    const d = parsed.data;
    const id = generateId();
    await dbRun(
      `INSERT INTO courses (
        id, user_id, category, title, provider, url, completion_pct, status,
        certificate_earned, certificate_url, notes, objectives_json, resources_json,
        lessons_json, exercises_notes, revision_reminder_date, is_public
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        d.category,
        d.title,
        d.provider,
        d.url,
        d.completion_pct,
        d.completion_pct >= 100 ? 'completed' : d.status,
        d.certificate_earned ? 1 : 0,
        d.certificate_url,
        d.notes,
        JSON.stringify(d.objectives),
        JSON.stringify(d.resources),
        JSON.stringify(d.lessons),
        d.exercises_notes,
        d.revision_reminder_date,
        d.is_public ? 1 : 0,
      ]
    );

    await evaluateAchievements(req.user!.id);
    const created = await dbGet('SELECT * FROM courses WHERE id = ?', [id]);
    res.status(201).json({ course: hydrateCourse(created) });
  } catch (err) {
    next(err);
  }
});

router.patch('/courses/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM courses WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Course not found' });
      return;
    }

    const b = req.body || {};
    const lessons = Array.isArray(b.lessons) ? b.lessons : safeJson(existing.lessons_json, []);
    let completionPct = typeof b.completion_pct === 'number' ? b.completion_pct : existing.completion_pct;
    if (Array.isArray(b.lessons) && b.lessons.length > 0 && typeof b.completion_pct !== 'number') {
      const done = b.lessons.filter((l: any) => l.completed).length;
      completionPct = Math.round((done / b.lessons.length) * 100);
    }
    const status = b.status ?? (completionPct >= 100 ? 'completed' : existing.status);

    await dbRun(
      `UPDATE courses SET
        category = ?, title = ?, provider = ?, url = ?, completion_pct = ?, status = ?,
        certificate_earned = ?, certificate_url = ?, notes = ?, objectives_json = ?,
        resources_json = ?, lessons_json = ?, exercises_notes = ?, revision_reminder_date = ?,
        is_public = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        b.category ?? existing.category,
        b.title ?? existing.title,
        b.provider ?? existing.provider,
        b.url ?? existing.url,
        completionPct,
        status,
        typeof b.certificate_earned === 'boolean' ? (b.certificate_earned ? 1 : 0) : existing.certificate_earned,
        b.certificate_url ?? existing.certificate_url,
        b.notes ?? existing.notes,
        Array.isArray(b.objectives) ? JSON.stringify(b.objectives) : existing.objectives_json,
        Array.isArray(b.resources) ? JSON.stringify(b.resources) : existing.resources_json,
        JSON.stringify(lessons),
        b.exercises_notes ?? existing.exercises_notes,
        b.revision_reminder_date !== undefined ? b.revision_reminder_date : existing.revision_reminder_date,
        typeof b.is_public === 'boolean' ? (b.is_public ? 1 : 0) : existing.is_public,
        String(req.params.id),
        req.user!.id,
      ]
    );

    await evaluateAchievements(req.user!.id);
    const updated = await dbGet('SELECT * FROM courses WHERE id = ?', [String(req.params.id)]);
    res.json({ course: hydrateCourse(updated) });
  } catch (err) {
    next(err);
  }
});

router.delete('/courses/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await dbRun('DELETE FROM courses WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Course not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- SKILLS (AI, ECE, Coding, Personal) ---
router.get('/skills', async (req: AuthenticatedRequest, res, next) => {
  try {
    const domain = req.query.domain ? String(req.query.domain) : null;
    const rows = domain
      ? await dbAll('SELECT * FROM skills WHERE user_id = ? AND domain = ? ORDER BY module ASC, name ASC', [
          req.user!.id,
          domain,
        ])
      : await dbAll('SELECT * FROM skills WHERE user_id = ? ORDER BY domain ASC, module ASC, name ASC', [req.user!.id]);
    res.json({ skills: rows.map(hydrateSkill) });
  } catch (err) {
    next(err);
  }
});

router.post('/skills', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      domain: z.enum(['ai', 'ece', 'personal', 'coding']),
      module: z.string().min(1).max(120),
      name: z.string().min(1).max(150),
      level: z.enum(['beginner', 'intermediate', 'advanced']).optional().default('beginner'),
      current_proficiency: z.number().min(0).max(100).optional().default(0),
      target_proficiency: z.number().min(0).max(100).optional().default(80),
      is_preexisting: z.boolean().optional().default(false),
      resources: z.array(z.object({ label: z.string(), url: z.string() })).optional().default([]),
      exercises: z.array(z.object({ title: z.string(), completed: z.boolean() })).optional().default([]),
      mini_projects: z.array(z.string()).optional().default([]),
      revision_status: z.enum(['not_started', 'needs_revision', 'revised', 'mastered']).optional().default('not_started'),
      gap_notes: z.string().optional().default(''),
      weekly_target_sessions: z.number().min(0).max(21).optional().default(2),
      self_evaluation: z.string().optional().default(''),
      feedback_notes: z.string().optional().default(''),
      is_public: z.boolean().optional().default(false),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid skill data' });
      return;
    }

    const d = parsed.data;
    const id = generateId();
    await dbRun(
      `INSERT INTO skills (
        id, user_id, domain, module, name, level, current_proficiency, target_proficiency,
        is_preexisting, resources_json, exercises_json, mini_projects_json, revision_status,
        gap_notes, weekly_target_sessions, self_evaluation, feedback_notes, is_public
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        d.domain,
        d.module,
        d.name,
        d.level,
        d.current_proficiency,
        d.target_proficiency,
        d.is_preexisting ? 1 : 0,
        JSON.stringify(d.resources),
        JSON.stringify(d.exercises),
        JSON.stringify(d.mini_projects),
        d.revision_status,
        d.gap_notes,
        d.weekly_target_sessions,
        d.self_evaluation,
        d.feedback_notes,
        d.is_public ? 1 : 0,
      ]
    );

    await evaluateAchievements(req.user!.id);
    const created = await dbGet('SELECT * FROM skills WHERE id = ?', [id]);
    res.status(201).json({ skill: hydrateSkill(created) });
  } catch (err) {
    next(err);
  }
});

router.post('/skills/bulk-curriculum', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      items: z
        .array(
          z.object({
            domain: z.enum(['ai', 'ece', 'personal', 'coding']),
            module: z.string().min(1),
            name: z.string().min(1),
            level: z.enum(['beginner', 'intermediate', 'advanced']).optional().default('beginner'),
            current_proficiency: z.number().min(0).max(100).optional().default(0),
            is_preexisting: z.boolean().optional().default(false),
            mini_projects: z.array(z.string()).optional().default([]),
          })
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid curriculum items' });
      return;
    }

    const existingRows = await dbAll<{ domain: string; module: string; lname: string }>(
      'SELECT domain, module, LOWER(name) as lname FROM skills WHERE user_id = ?',
      [req.user!.id]
    );
    const existingSet = new Set(existingRows.map((r) => `${r.domain}::${r.module}::${r.lname}`));

    let added = 0;
    for (const item of parsed.data.items) {
      const key = `${item.domain}::${item.module}::${item.name.toLowerCase()}`;
      if (existingSet.has(key)) continue;
      await dbRun(
        `INSERT INTO skills (
          id, user_id, domain, module, name, level, current_proficiency, is_preexisting, mini_projects_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          generateId(),
          req.user!.id,
          item.domain,
          item.module,
          item.name,
          item.level,
          item.current_proficiency,
          item.is_preexisting ? 1 : 0,
          JSON.stringify(item.mini_projects),
        ]
      );
      existingSet.add(key);
      added++;
    }

    await evaluateAchievements(req.user!.id);
    const skills = (
      await dbAll('SELECT * FROM skills WHERE user_id = ? ORDER BY domain ASC, module ASC, name ASC', [req.user!.id])
    ).map(hydrateSkill);
    res.status(201).json({ added, skills });
  } catch (err) {
    next(err);
  }
});

router.patch('/skills/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM skills WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Skill not found' });
      return;
    }

    const b = req.body || {};
    await dbRun(
      `UPDATE skills SET
        domain = ?, module = ?, name = ?, level = ?, current_proficiency = ?, target_proficiency = ?,
        is_preexisting = ?, resources_json = ?, exercises_json = ?, mini_projects_json = ?,
        revision_status = ?, gap_notes = ?, weekly_target_sessions = ?, self_evaluation = ?,
        feedback_notes = ?, is_public = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        b.domain ?? existing.domain,
        b.module ?? existing.module,
        b.name ?? existing.name,
        b.level ?? existing.level,
        typeof b.current_proficiency === 'number' ? b.current_proficiency : existing.current_proficiency,
        typeof b.target_proficiency === 'number' ? b.target_proficiency : existing.target_proficiency,
        typeof b.is_preexisting === 'boolean' ? (b.is_preexisting ? 1 : 0) : existing.is_preexisting,
        Array.isArray(b.resources) ? JSON.stringify(b.resources) : existing.resources_json,
        Array.isArray(b.exercises) ? JSON.stringify(b.exercises) : existing.exercises_json,
        Array.isArray(b.mini_projects) ? JSON.stringify(b.mini_projects) : existing.mini_projects_json,
        b.revision_status ?? existing.revision_status,
        b.gap_notes ?? existing.gap_notes,
        typeof b.weekly_target_sessions === 'number' ? b.weekly_target_sessions : existing.weekly_target_sessions,
        b.self_evaluation ?? existing.self_evaluation,
        b.feedback_notes ?? existing.feedback_notes,
        typeof b.is_public === 'boolean' ? (b.is_public ? 1 : 0) : existing.is_public,
        String(req.params.id),
        req.user!.id,
      ]
    );

    await evaluateAchievements(req.user!.id);
    const updated = await dbGet('SELECT * FROM skills WHERE id = ?', [String(req.params.id)]);
    res.json({ skill: hydrateSkill(updated) });
  } catch (err) {
    next(err);
  }
});

router.delete('/skills/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await dbRun('DELETE FROM skills WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Skill not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- LEARNING LOGS ---
router.get('/logs', async (req: AuthenticatedRequest, res, next) => {
  try {
    const logs = await dbAll(
      'SELECT * FROM learning_logs WHERE user_id = ? ORDER BY logged_at DESC, created_at DESC LIMIT 100',
      [req.user!.id]
    );
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

router.post('/logs', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      skill_id: z.string().nullable().optional().default(null),
      course_id: z.string().nullable().optional().default(null),
      domain: z.string().min(1).default('ai'),
      topic: z.string().min(1).max(200),
      duration_minutes: z.number().min(1).max(720),
      notes: z.string().optional().default(''),
      confidence_rating: z.number().min(1).max(5).optional().default(3),
      logged_at: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid log entry' });
      return;
    }

    const d = parsed.data;
    const id = generateId();
    const loggedAt = d.logged_at || new Date().toISOString().slice(0, 10);

    await dbRun(
      `INSERT INTO learning_logs (id, user_id, skill_id, course_id, domain, topic, duration_minutes, notes, confidence_rating, logged_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, req.user!.id, d.skill_id, d.course_id, d.domain, d.topic, d.duration_minutes, d.notes, d.confidence_rating, loggedAt]
    );

    if (d.skill_id) {
      await dbRun(
        `UPDATE skills SET practice_count = practice_count + 1, last_practiced_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
        [d.skill_id, req.user!.id]
      );
    }

    await evaluateAchievements(req.user!.id);
    const created = await dbGet('SELECT * FROM learning_logs WHERE id = ?', [id]);
    res.status(201).json({ log: created });
  } catch (err) {
    next(err);
  }
});

router.delete('/logs/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun('DELETE FROM learning_logs WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Log not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- TECH RADAR & VERIFIED UPDATES ---
router.get('/tech-radar', async (req: AuthenticatedRequest, res, next) => {
  try {
    const items = await dbAll('SELECT * FROM tech_radar_items WHERE user_id = ? ORDER BY updated_at DESC', [
      req.user!.id,
    ]);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/tech-radar', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(150),
      category: z.string().optional().default('AI'),
      ring: z.enum(['emerging', 'learning', 'practised', 'explore']).optional().default('emerging'),
      description: z.string().optional().default(''),
      source_url: z.string().optional().default(''),
      source_name: z.string().optional().default(''),
      published_date: z.string().nullable().optional().default(null),
      is_update: z.boolean().optional().default(false),
      notes: z.string().optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid tech radar item' });
      return;
    }

    const d = parsed.data;
    const id = generateId();
    await dbRun(
      `INSERT INTO tech_radar_items (id, user_id, name, category, ring, description, source_url, source_name, published_date, is_update, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        d.name,
        d.category,
        d.ring,
        d.description,
        d.source_url,
        d.source_name,
        d.published_date,
        d.is_update ? 1 : 0,
        d.notes,
      ]
    );
    const created = await dbGet('SELECT * FROM tech_radar_items WHERE id = ?', [id]);
    res.status(201).json({ item: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/tech-radar/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM tech_radar_items WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    const b = req.body || {};
    await dbRun(
      `UPDATE tech_radar_items SET
        name = ?, category = ?, ring = ?, description = ?, source_url = ?, source_name = ?,
        published_date = ?, is_update = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        b.name ?? existing.name,
        b.category ?? existing.category,
        b.ring ?? existing.ring,
        b.description ?? existing.description,
        b.source_url ?? existing.source_url,
        b.source_name ?? existing.source_name,
        b.published_date !== undefined ? b.published_date : existing.published_date,
        typeof b.is_update === 'boolean' ? (b.is_update ? 1 : 0) : existing.is_update,
        b.notes ?? existing.notes,
        String(req.params.id),
        req.user!.id,
      ]
    );
    const updated = await dbGet('SELECT * FROM tech_radar_items WHERE id = ?', [String(req.params.id)]);
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/tech-radar/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun('DELETE FROM tech_radar_items WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function safeJson<T>(val: unknown, fallback: T): T {
  if (typeof val !== 'string') return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

function hydrateCourse(row: any) {
  if (!row) return null;
  return {
    ...row,
    certificate_earned: Boolean(row.certificate_earned),
    is_public: Boolean(row.is_public),
    objectives: safeJson(row.objectives_json, []),
    resources: safeJson(row.resources_json, []),
    lessons: safeJson(row.lessons_json, []),
  };
}

function hydrateSkill(row: any) {
  if (!row) return null;
  return {
    ...row,
    is_preexisting: Boolean(row.is_preexisting),
    is_public: Boolean(row.is_public),
    resources: safeJson(row.resources_json, []),
    exercises: safeJson(row.exercises_json, []),
    mini_projects: safeJson(row.mini_projects_json, []),
  };
}

export default router;
