import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { evaluateAchievements } from '../services/achievements.js';

const router = Router();
router.use(requireAuth);

// --- COURSES ---
router.get('/courses', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM courses WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id)
    .map(hydrateCourse);
  res.json({ courses: rows });
});

router.post('/courses', (req: AuthenticatedRequest, res) => {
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
  const db = getDb();
  db.prepare(
    `INSERT INTO courses (
      id, user_id, category, title, provider, url, completion_pct, status,
      certificate_earned, certificate_url, notes, objectives_json, resources_json,
      lessons_json, exercises_notes, revision_reminder_date, is_public
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
    d.is_public ? 1 : 0
  );

  evaluateAchievements(req.user!.id);
  const created = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
  res.status(201).json({ course: hydrateCourse(created) });
});

router.patch('/courses/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM courses WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as any;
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

  db.prepare(
    `UPDATE courses SET
      category = ?, title = ?, provider = ?, url = ?, completion_pct = ?, status = ?,
      certificate_earned = ?, certificate_url = ?, notes = ?, objectives_json = ?,
      resources_json = ?, lessons_json = ?, exercises_notes = ?, revision_reminder_date = ?,
      is_public = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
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
    req.user!.id
  );

  evaluateAchievements(req.user!.id);
  const updated = db.prepare('SELECT * FROM courses WHERE id = ?').get(String(req.params.id));
  res.json({ course: hydrateCourse(updated) });
});

router.delete('/courses/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const result = db.prepare('DELETE FROM courses WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Course not found' });
    return;
  }
  res.json({ ok: true });
});

// --- SKILLS (AI, ECE, Coding, Personal) ---
router.get('/skills', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const domain = req.query.domain ? String(req.query.domain) : null;
  const rows = domain
    ? db
        .prepare('SELECT * FROM skills WHERE user_id = ? AND domain = ? ORDER BY module ASC, name ASC')
        .all(req.user!.id, domain)
    : db.prepare('SELECT * FROM skills WHERE user_id = ? ORDER BY domain ASC, module ASC, name ASC').all(req.user!.id);
  res.json({ skills: rows.map(hydrateSkill) });
});

router.post('/skills', (req: AuthenticatedRequest, res) => {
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
  const db = getDb();
  db.prepare(
    `INSERT INTO skills (
      id, user_id, domain, module, name, level, current_proficiency, target_proficiency,
      is_preexisting, resources_json, exercises_json, mini_projects_json, revision_status,
      gap_notes, weekly_target_sessions, self_evaluation, feedback_notes, is_public
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
    d.is_public ? 1 : 0
  );

  evaluateAchievements(req.user!.id);
  const created = db.prepare('SELECT * FROM skills WHERE id = ?').get(id);
  res.status(201).json({ skill: hydrateSkill(created) });
});

router.post('/skills/bulk-curriculum', (req: AuthenticatedRequest, res) => {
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

  const db = getDb();
  const existingRows = db
    .prepare('SELECT domain, module, LOWER(name) as lname FROM skills WHERE user_id = ?')
    .all(req.user!.id) as { domain: string; module: string; lname: string }[];
  const existingSet = new Set(existingRows.map((r) => `${r.domain}::${r.module}::${r.lname}`));

  const insert = db.prepare(
    `INSERT INTO skills (
      id, user_id, domain, module, name, level, current_proficiency, is_preexisting, mini_projects_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  let added = 0;
  for (const item of parsed.data.items) {
    const key = `${item.domain}::${item.module}::${item.name.toLowerCase()}`;
    if (existingSet.has(key)) continue;
    insert.run(
      generateId(),
      req.user!.id,
      item.domain,
      item.module,
      item.name,
      item.level,
      item.current_proficiency,
      item.is_preexisting ? 1 : 0,
      JSON.stringify(item.mini_projects)
    );
    existingSet.add(key);
    added++;
  }

  evaluateAchievements(req.user!.id);
  const skills = db
    .prepare('SELECT * FROM skills WHERE user_id = ? ORDER BY domain ASC, module ASC, name ASC')
    .all(req.user!.id)
    .map(hydrateSkill);
  res.status(201).json({ added, skills });
});

router.patch('/skills/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM skills WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Skill not found' });
    return;
  }

  const b = req.body || {};
  db.prepare(
    `UPDATE skills SET
      domain = ?, module = ?, name = ?, level = ?, current_proficiency = ?, target_proficiency = ?,
      is_preexisting = ?, resources_json = ?, exercises_json = ?, mini_projects_json = ?,
      revision_status = ?, gap_notes = ?, weekly_target_sessions = ?, self_evaluation = ?,
      feedback_notes = ?, is_public = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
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
    req.user!.id
  );

  evaluateAchievements(req.user!.id);
  const updated = db.prepare('SELECT * FROM skills WHERE id = ?').get(String(req.params.id));
  res.json({ skill: hydrateSkill(updated) });
});

router.delete('/skills/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const result = db.prepare('DELETE FROM skills WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Skill not found' });
    return;
  }
  res.json({ ok: true });
});

// --- LEARNING LOGS ---
router.get('/logs', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const logs = db
    .prepare('SELECT * FROM learning_logs WHERE user_id = ? ORDER BY logged_at DESC, created_at DESC LIMIT 100')
    .all(req.user!.id);
  res.json({ logs });
});

router.post('/logs', (req: AuthenticatedRequest, res) => {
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
  const db = getDb();

  db.prepare(
    `INSERT INTO learning_logs (id, user_id, skill_id, course_id, domain, topic, duration_minutes, notes, confidence_rating, logged_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, req.user!.id, d.skill_id, d.course_id, d.domain, d.topic, d.duration_minutes, d.notes, d.confidence_rating, loggedAt);

  if (d.skill_id) {
    db.prepare(
      `UPDATE skills SET practice_count = practice_count + 1, last_practiced_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(d.skill_id, req.user!.id);
  }

  evaluateAchievements(req.user!.id);
  const created = db.prepare('SELECT * FROM learning_logs WHERE id = ?').get(id);
  res.status(201).json({ log: created });
});

router.delete('/logs/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const r = db.prepare('DELETE FROM learning_logs WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  if (r.changes === 0) {
    res.status(404).json({ error: 'Log not found' });
    return;
  }
  res.json({ ok: true });
});

// --- TECH RADAR & VERIFIED UPDATES ---
router.get('/tech-radar', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const items = db
    .prepare('SELECT * FROM tech_radar_items WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id);
  res.json({ items });
});

router.post('/tech-radar', (req: AuthenticatedRequest, res) => {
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
  const db = getDb();
  db.prepare(
    `INSERT INTO tech_radar_items (id, user_id, name, category, ring, description, source_url, source_name, published_date, is_update, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
    d.notes
  );
  const created = db.prepare('SELECT * FROM tech_radar_items WHERE id = ?').get(id);
  res.status(201).json({ item: created });
});

router.patch('/tech-radar/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM tech_radar_items WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE tech_radar_items SET
      name = ?, category = ?, ring = ?, description = ?, source_url = ?, source_name = ?,
      published_date = ?, is_update = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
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
    req.user!.id
  );
  const updated = db.prepare('SELECT * FROM tech_radar_items WHERE id = ?').get(String(req.params.id));
  res.json({ item: updated });
});

router.delete('/tech-radar/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const r = db.prepare('DELETE FROM tech_radar_items WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  if (r.changes === 0) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  res.json({ ok: true });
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
