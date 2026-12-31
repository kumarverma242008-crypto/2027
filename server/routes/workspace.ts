import { Router } from 'express';
import { z } from 'zod';
import { dbAll, dbGet, dbRun } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { evaluateAchievements } from '../services/achievements.js';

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

// --- GOALS ---
router.get('/goals', async (req: AuthenticatedRequest, res, next) => {
  try {
    const rows = await dbAll('SELECT * FROM goals WHERE user_id = ? ORDER BY updated_at DESC', [req.user!.id]);
    res.json({
      goals: rows.map((g: any) => ({
        ...g,
        is_flexible: Boolean(g.is_flexible),
        milestones: safeJson(g.milestones_json, []),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/goals', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(1).max(200),
      description: z.string().optional().default(''),
      category: z.string().min(1),
      timeframe: z.enum(['long_term', 'annual', 'quarterly', 'monthly', 'weekly']),
      target_date: z.string().nullable().optional().default(null),
      progress: z.number().min(0).max(100).optional().default(0),
      status: z.enum(['active', 'paused', 'completed', 'archived']).optional().default('active'),
      is_flexible: z.boolean().optional().default(true),
      milestones: z.array(z.object({ id: z.string(), title: z.string(), completed: z.boolean() })).optional().default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal' });
      return;
    }

    const d = parsed.data;
    const id = generateId();
    await dbRun(
      `INSERT INTO goals (id, user_id, title, description, category, timeframe, target_date, progress, status, is_flexible, milestones_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        d.title,
        d.description,
        d.category,
        d.timeframe,
        d.target_date,
        d.progress,
        d.progress >= 100 ? 'completed' : d.status,
        d.is_flexible ? 1 : 0,
        JSON.stringify(d.milestones),
      ]
    );
    await evaluateAchievements(req.user!.id);
    const created = await dbGet<any>('SELECT * FROM goals WHERE id = ?', [id]);
    res.status(201).json({ goal: { ...created, is_flexible: Boolean(created.is_flexible), milestones: safeJson(created.milestones_json, []) } });
  } catch (err) {
    next(err);
  }
});

router.patch('/goals/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM goals WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Goal not found' });
      return;
    }

    const b = req.body || {};
    const milestones = Array.isArray(b.milestones) ? b.milestones : safeJson(existing.milestones_json, []);
    let progress = typeof b.progress === 'number' ? b.progress : existing.progress;
    if (Array.isArray(b.milestones) && b.milestones.length > 0 && typeof b.progress !== 'number') {
      const done = b.milestones.filter((m: any) => m.completed).length;
      progress = Math.round((done / b.milestones.length) * 100);
    }
    const status = b.status ?? (progress >= 100 ? 'completed' : existing.status);

    await dbRun(
      `UPDATE goals SET title = ?, description = ?, category = ?, timeframe = ?, target_date = ?, progress = ?, status = ?, is_flexible = ?, milestones_json = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        b.title ?? existing.title,
        b.description ?? existing.description,
        b.category ?? existing.category,
        b.timeframe ?? existing.timeframe,
        b.target_date !== undefined ? b.target_date : existing.target_date,
        progress,
        status,
        typeof b.is_flexible === 'boolean' ? (b.is_flexible ? 1 : 0) : existing.is_flexible,
        JSON.stringify(milestones),
        String(req.params.id),
        req.user!.id,
      ]
    );
    await evaluateAchievements(req.user!.id);
    const updated = await dbGet<any>('SELECT * FROM goals WHERE id = ?', [String(req.params.id)]);
    res.json({ goal: { ...updated, is_flexible: Boolean(updated.is_flexible), milestones: safeJson(updated.milestones_json, []) } });
  } catch (err) {
    next(err);
  }
});

router.delete('/goals/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun('DELETE FROM goals WHERE id = ? AND user_id = ?', [String(req.params.id), req.user!.id]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Goal not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- TASKS ---
router.get('/tasks', async (req: AuthenticatedRequest, res, next) => {
  try {
    const rows = await dbAll(
      'SELECT * FROM tasks WHERE user_id = ? ORDER BY completed ASC, scheduled_for_today DESC, created_at DESC',
      [req.user!.id]
    );
    res.json({
      tasks: rows.map((t: any) => ({
        ...t,
        scheduled_for_today: Boolean(t.scheduled_for_today),
        completed: Boolean(t.completed),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/tasks', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      goal_id: z.string().nullable().optional().default(null),
      project_id: z.string().nullable().optional().default(null),
      title: z.string().min(1).max(200),
      description: z.string().optional().default(''),
      category: z.string().optional().default('General'),
      priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
      due_date: z.string().nullable().optional().default(null),
      scheduled_for_today: z.boolean().optional().default(true),
      estimated_minutes: z.number().min(5).max(600).optional().default(30),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task' });
      return;
    }
    const d = parsed.data;
    const id = generateId();
    await dbRun(
      `INSERT INTO tasks (id, user_id, goal_id, project_id, title, description, category, priority, due_date, scheduled_for_today, estimated_minutes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        d.goal_id,
        d.project_id,
        d.title,
        d.description,
        d.category,
        d.priority,
        d.due_date,
        d.scheduled_for_today ? 1 : 0,
        d.estimated_minutes,
      ]
    );
    const created = await dbGet<any>('SELECT * FROM tasks WHERE id = ?', [id]);
    res.status(201).json({
      task: { ...created, scheduled_for_today: Boolean(created.scheduled_for_today), completed: Boolean(created.completed) },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/tasks/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM tasks WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const b = req.body || {};
    const completed = typeof b.completed === 'boolean' ? (b.completed ? 1 : 0) : existing.completed;
    const completedAt =
      typeof b.completed === 'boolean'
        ? b.completed
          ? new Date().toISOString()
          : null
        : existing.completed_at;

    await dbRun(
      `UPDATE tasks SET
        goal_id = ?, project_id = ?, title = ?, description = ?, category = ?, priority = ?,
        due_date = ?, scheduled_for_today = ?, completed = ?, completed_at = ?, estimated_minutes = ?,
        updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        b.goal_id !== undefined ? b.goal_id : existing.goal_id,
        b.project_id !== undefined ? b.project_id : existing.project_id,
        b.title ?? existing.title,
        b.description ?? existing.description,
        b.category ?? existing.category,
        b.priority ?? existing.priority,
        b.due_date !== undefined ? b.due_date : existing.due_date,
        typeof b.scheduled_for_today === 'boolean' ? (b.scheduled_for_today ? 1 : 0) : existing.scheduled_for_today,
        completed,
        completedAt,
        typeof b.estimated_minutes === 'number' ? b.estimated_minutes : existing.estimated_minutes,
        String(req.params.id),
        req.user!.id,
      ]
    );
    const updated = await dbGet<any>('SELECT * FROM tasks WHERE id = ?', [String(req.params.id)]);
    res.json({
      task: { ...updated, scheduled_for_today: Boolean(updated.scheduled_for_today), completed: Boolean(updated.completed) },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/tasks/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun('DELETE FROM tasks WHERE id = ? AND user_id = ?', [String(req.params.id), req.user!.id]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- PROJECTS & MILESTONES ---
router.get('/projects', async (req: AuthenticatedRequest, res, next) => {
  try {
    const [projects, milestones, tasks] = await Promise.all([
      dbAll<any>('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC', [req.user!.id]),
      dbAll<any>('SELECT * FROM project_milestones WHERE user_id = ? ORDER BY sort_order ASC, created_at ASC', [req.user!.id]),
      dbAll<any>('SELECT * FROM tasks WHERE user_id = ? AND project_id IS NOT NULL', [req.user!.id]),
    ]);

    res.json({
      projects: projects.map((p) => ({
        ...hydrateProject(p),
        milestones: milestones
          .filter((m) => m.project_id === p.id)
          .map((m) => ({ ...m, completed: Boolean(m.completed) })),
        tasks: tasks
          .filter((t) => t.project_id === p.id)
          .map((t) => ({ ...t, completed: Boolean(t.completed), scheduled_for_today: Boolean(t.scheduled_for_today) })),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/projects', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(1).max(200),
      problem_statement: z.string().optional().default(''),
      category: z.string().optional().default('Interdisciplinary'),
      description: z.string().optional().default(''),
      technologies: z.array(z.string()).optional().default([]),
      tags: z.array(z.string()).optional().default([]),
      ai_integration: z.string().optional().default(''),
      ece_integration: z.string().optional().default(''),
      team_members: z.array(z.string()).optional().default([]),
      objectives: z.array(z.string()).optional().default([]),
      stage: z
        .enum(['idea', 'research', 'planning', 'development', 'testing', 'prototype', 'final_product', 'published'])
        .optional()
        .default('idea'),
      progress_pct: z.number().min(0).max(100).optional().default(0),
      github_url: z.string().optional().default(''),
      demo_url: z.string().optional().default(''),
      docs_url: z.string().optional().default(''),
      media: z.array(z.object({ type: z.string(), url: z.string(), caption: z.string().optional() })).optional().default([]),
      challenges: z.string().optional().default(''),
      results: z.string().optional().default(''),
      recognition: z.string().optional().default(''),
      is_public: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project data' });
      return;
    }

    const d = parsed.data;
    const id = generateId();
    await dbRun(
      `INSERT INTO projects (
        id, user_id, title, problem_statement, category, description, technologies_json, tags_json,
        ai_integration, ece_integration, team_members_json, objectives_json, stage, progress_pct,
        github_url, demo_url, docs_url, media_json, challenges, results, recognition, is_public
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        d.title,
        d.problem_statement,
        d.category,
        d.description,
        JSON.stringify(d.technologies),
        JSON.stringify(d.tags),
        d.ai_integration,
        d.ece_integration,
        JSON.stringify(d.team_members),
        JSON.stringify(d.objectives),
        d.stage,
        d.progress_pct,
        d.github_url,
        d.demo_url,
        d.docs_url,
        JSON.stringify(d.media),
        d.challenges,
        d.results,
        d.recognition,
        d.is_public ? 1 : 0,
      ]
    );
    await evaluateAchievements(req.user!.id);
    const created = await dbGet('SELECT * FROM projects WHERE id = ?', [id]);
    res.status(201).json({ project: { ...hydrateProject(created), milestones: [], tasks: [] } });
  } catch (err) {
    next(err);
  }
});

router.patch('/projects/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM projects WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const b = req.body || {};
    await dbRun(
      `UPDATE projects SET
        title = ?, problem_statement = ?, category = ?, description = ?, technologies_json = ?, tags_json = ?,
        ai_integration = ?, ece_integration = ?, team_members_json = ?, objectives_json = ?, stage = ?, progress_pct = ?,
        github_url = ?, demo_url = ?, docs_url = ?, media_json = ?, challenges = ?, results = ?, recognition = ?,
        is_public = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        b.title ?? existing.title,
        b.problem_statement ?? existing.problem_statement,
        b.category ?? existing.category,
        b.description ?? existing.description,
        Array.isArray(b.technologies) ? JSON.stringify(b.technologies) : existing.technologies_json,
        Array.isArray(b.tags) ? JSON.stringify(b.tags) : existing.tags_json,
        b.ai_integration ?? existing.ai_integration,
        b.ece_integration ?? existing.ece_integration,
        Array.isArray(b.team_members) ? JSON.stringify(b.team_members) : existing.team_members_json,
        Array.isArray(b.objectives) ? JSON.stringify(b.objectives) : existing.objectives_json,
        b.stage ?? existing.stage,
        typeof b.progress_pct === 'number' ? b.progress_pct : existing.progress_pct,
        b.github_url ?? existing.github_url,
        b.demo_url ?? existing.demo_url,
        b.docs_url ?? existing.docs_url,
        Array.isArray(b.media) ? JSON.stringify(b.media) : existing.media_json,
        b.challenges ?? existing.challenges,
        b.results ?? existing.results,
        b.recognition ?? existing.recognition,
        typeof b.is_public === 'boolean' ? (b.is_public ? 1 : 0) : existing.is_public,
        String(req.params.id),
        req.user!.id,
      ]
    );
    await evaluateAchievements(req.user!.id);
    const updated = await dbGet('SELECT * FROM projects WHERE id = ?', [String(req.params.id)]);
    const milestones = (
      await dbAll('SELECT * FROM project_milestones WHERE project_id = ? ORDER BY sort_order ASC', [
        String(req.params.id),
      ])
    ).map((m: any) => ({ ...m, completed: Boolean(m.completed) }));
    res.json({ project: { ...hydrateProject(updated), milestones } });
  } catch (err) {
    next(err);
  }
});

router.delete('/projects/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun('DELETE FROM projects WHERE id = ? AND user_id = ?', [String(req.params.id), req.user!.id]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/projects/:id/milestones', async (req: AuthenticatedRequest, res, next) => {
  try {
    const project = await dbGet('SELECT id FROM projects WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const title = String(req.body?.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Milestone title required' });
      return;
    }
    const id = generateId();
    await dbRun(
      `INSERT INTO project_milestones (id, user_id, project_id, title, description, due_date) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, req.user!.id, String(req.params.id), title, req.body?.description || '', req.body?.due_date || null]
    );
    const created = await dbGet<any>('SELECT * FROM project_milestones WHERE id = ?', [id]);
    res.status(201).json({ milestone: { ...created, completed: Boolean(created.completed) } });
  } catch (err) {
    next(err);
  }
});

router.patch('/milestones/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM project_milestones WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Milestone not found' });
      return;
    }
    const completed = typeof req.body?.completed === 'boolean' ? (req.body.completed ? 1 : 0) : existing.completed;
    await dbRun(`UPDATE project_milestones SET completed = ?, completed_at = ? WHERE id = ? AND user_id = ?`, [
      completed,
      completed ? new Date().toISOString() : null,
      String(req.params.id),
      req.user!.id,
    ]);

    const all = await dbAll<{ completed: number }>('SELECT completed FROM project_milestones WHERE project_id = ?', [
      existing.project_id,
    ]);
    if (all.length > 0) {
      const pct = Math.round((all.filter((m) => Number(m.completed) === 1).length / all.length) * 100);
      await dbRun(`UPDATE projects SET progress_pct = ?, updated_at = datetime('now') WHERE id = ?`, [
        pct,
        existing.project_id,
      ]);
    }
    await evaluateAchievements(req.user!.id);
    const updated = await dbGet<any>('SELECT * FROM project_milestones WHERE id = ?', [String(req.params.id)]);
    res.json({ milestone: { ...updated, completed: Boolean(updated.completed) } });
  } catch (err) {
    next(err);
  }
});

router.delete('/milestones/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    await dbRun('DELETE FROM project_milestones WHERE id = ? AND user_id = ?', [String(req.params.id), req.user!.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- HACKATHONS ---
router.get('/hackathons', async (req: AuthenticatedRequest, res, next) => {
  try {
    const rows = await dbAll('SELECT * FROM hackathons WHERE user_id = ? ORDER BY updated_at DESC', [req.user!.id]);
    res.json({ hackathons: rows.map(hydrateHackathon) });
  } catch (err) {
    next(err);
  }
});

router.post('/hackathons', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      organizer: z.string().optional().default(''),
      url: z.string().optional().default(''),
      registration_deadline: z.string().nullable().optional().default(null),
      event_dates: z.string().optional().default(''),
      theme: z.string().optional().default(''),
      team_members: z.array(z.string()).optional().default([]),
      problem_statement: z.string().optional().default(''),
      idea_notes: z.string().optional().default(''),
      problem_analysis: z.string().optional().default(''),
      architecture_notes: z.string().optional().default(''),
      prototype_checklist: z.array(z.object({ id: z.string(), title: z.string(), completed: z.boolean() })).optional().default([]),
      pitch_notes: z.string().optional().default(''),
      presentation_progress: z.number().min(0).max(100).optional().default(0),
      prototype_status: z.string().optional().default('not_started'),
      submission_status: z.string().optional().default('not_submitted'),
      status: z
        .enum(['registered', 'preparing', 'submitted', 'shortlisted', 'finalist', 'winner', 'completed'])
        .optional()
        .default('registered'),
      result: z.string().optional().default(''),
      certificate_url: z.string().optional().default(''),
      feedback: z.string().optional().default(''),
      is_public: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid hackathon data' });
      return;
    }

    const d = parsed.data;
    const id = generateId();
    await dbRun(
      `INSERT INTO hackathons (
        id, user_id, name, organizer, url, registration_deadline, event_dates, theme,
        team_members_json, problem_statement, idea_notes, problem_analysis, architecture_notes,
        prototype_checklist_json, pitch_notes, presentation_progress, prototype_status, submission_status,
        status, result, certificate_url, feedback, is_public
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        d.name,
        d.organizer,
        d.url,
        d.registration_deadline,
        d.event_dates,
        d.theme,
        JSON.stringify(d.team_members),
        d.problem_statement,
        d.idea_notes,
        d.problem_analysis,
        d.architecture_notes,
        JSON.stringify(d.prototype_checklist),
        d.pitch_notes,
        d.presentation_progress,
        d.prototype_status,
        d.submission_status,
        d.status,
        d.result,
        d.certificate_url,
        d.feedback,
        d.is_public ? 1 : 0,
      ]
    );
    await evaluateAchievements(req.user!.id);
    const created = await dbGet('SELECT * FROM hackathons WHERE id = ?', [id]);
    res.status(201).json({ hackathon: hydrateHackathon(created) });
  } catch (err) {
    next(err);
  }
});

router.patch('/hackathons/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM hackathons WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Hackathon not found' });
      return;
    }

    const b = req.body || {};
    await dbRun(
      `UPDATE hackathons SET
        name = ?, organizer = ?, url = ?, registration_deadline = ?, event_dates = ?, theme = ?,
        team_members_json = ?, problem_statement = ?, idea_notes = ?, problem_analysis = ?, architecture_notes = ?,
        prototype_checklist_json = ?, pitch_notes = ?, presentation_progress = ?, prototype_status = ?, submission_status = ?,
        status = ?, result = ?, certificate_url = ?, feedback = ?, is_public = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        b.name ?? existing.name,
        b.organizer ?? existing.organizer,
        b.url ?? existing.url,
        b.registration_deadline !== undefined ? b.registration_deadline : existing.registration_deadline,
        b.event_dates ?? existing.event_dates,
        b.theme ?? existing.theme,
        Array.isArray(b.team_members) ? JSON.stringify(b.team_members) : existing.team_members_json,
        b.problem_statement ?? existing.problem_statement,
        b.idea_notes ?? existing.idea_notes,
        b.problem_analysis ?? existing.problem_analysis,
        b.architecture_notes ?? existing.architecture_notes,
        Array.isArray(b.prototype_checklist) ? JSON.stringify(b.prototype_checklist) : existing.prototype_checklist_json,
        b.pitch_notes ?? existing.pitch_notes,
        typeof b.presentation_progress === 'number' ? b.presentation_progress : existing.presentation_progress,
        b.prototype_status ?? existing.prototype_status,
        b.submission_status ?? existing.submission_status,
        b.status ?? existing.status,
        b.result ?? existing.result,
        b.certificate_url ?? existing.certificate_url,
        b.feedback ?? existing.feedback,
        typeof b.is_public === 'boolean' ? (b.is_public ? 1 : 0) : existing.is_public,
        String(req.params.id),
        req.user!.id,
      ]
    );
    await evaluateAchievements(req.user!.id);
    const updated = await dbGet('SELECT * FROM hackathons WHERE id = ?', [String(req.params.id)]);
    res.json({ hackathon: hydrateHackathon(updated) });
  } catch (err) {
    next(err);
  }
});

router.delete('/hackathons/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun('DELETE FROM hackathons WHERE id = ? AND user_id = ?', [String(req.params.id), req.user!.id]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Hackathon not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- WORKSHOPS ---
router.get('/workshops', async (req: AuthenticatedRequest, res, next) => {
  try {
    const rows = await dbAll('SELECT * FROM workshops WHERE user_id = ? ORDER BY updated_at DESC', [req.user!.id]);
    res.json({ workshops: rows.map(hydrateWorkshop) });
  } catch (err) {
    next(err);
  }
});

router.post('/workshops', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(1).max(200),
      organization: z.string().optional().default(''),
      contact_person: z.string().optional().default(''),
      contact_email: z.string().optional().default(''),
      permission_status: z.enum(['not_requested', 'requested', 'approved', 'declined']).optional().default('not_requested'),
      proposed_date: z.string().nullable().optional().default(null),
      confirmed_date: z.string().nullable().optional().default(null),
      status: z
        .enum(['idea', 'planning', 'permission_requested', 'approved', 'scheduled', 'completed', 'cancelled'])
        .optional()
        .default('idea'),
      topics: z.array(z.string()).optional().default([]),
      objectives: z.array(z.string()).optional().default([]),
      tools_required: z.array(z.string()).optional().default([]),
      presentation_url: z.string().optional().default(''),
      content_outline: z.array(z.object({ duration: z.string(), segment: z.string(), activity: z.string() })).optional().default([]),
      registrations_count: z.number().min(0).optional().default(0),
      attendance_count: z.number().min(0).optional().default(0),
      feedback_summary: z.string().optional().default(''),
      outcomes: z.string().optional().default(''),
      photos: z.array(z.string()).optional().default([]),
      certificates_notes: z.string().optional().default(''),
      is_public: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid workshop data' });
      return;
    }

    const d = parsed.data;
    const id = generateId();
    await dbRun(
      `INSERT INTO workshops (
        id, user_id, title, organization, contact_person, contact_email, permission_status,
        proposed_date, confirmed_date, status, topics_json, objectives_json, tools_required_json,
        presentation_url, content_outline_json, registrations_count, attendance_count,
        feedback_summary, outcomes, photos_json, certificates_notes, is_public
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.id,
        d.title,
        d.organization,
        d.contact_person,
        d.contact_email,
        d.permission_status,
        d.proposed_date,
        d.confirmed_date,
        d.status,
        JSON.stringify(d.topics),
        JSON.stringify(d.objectives),
        JSON.stringify(d.tools_required),
        d.presentation_url,
        JSON.stringify(d.content_outline),
        d.registrations_count,
        d.attendance_count,
        d.feedback_summary,
        d.outcomes,
        JSON.stringify(d.photos),
        d.certificates_notes,
        d.is_public ? 1 : 0,
      ]
    );
    await evaluateAchievements(req.user!.id);
    const created = await dbGet('SELECT * FROM workshops WHERE id = ?', [id]);
    res.status(201).json({ workshop: hydrateWorkshop(created) });
  } catch (err) {
    next(err);
  }
});

router.patch('/workshops/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM workshops WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Workshop not found' });
      return;
    }

    const b = req.body || {};
    await dbRun(
      `UPDATE workshops SET
        title = ?, organization = ?, contact_person = ?, contact_email = ?, permission_status = ?,
        proposed_date = ?, confirmed_date = ?, status = ?, topics_json = ?, objectives_json = ?, tools_required_json = ?,
        presentation_url = ?, content_outline_json = ?, registrations_count = ?, attendance_count = ?,
        feedback_summary = ?, outcomes = ?, photos_json = ?, certificates_notes = ?, is_public = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [
        b.title ?? existing.title,
        b.organization ?? existing.organization,
        b.contact_person ?? existing.contact_person,
        b.contact_email ?? existing.contact_email,
        b.permission_status ?? existing.permission_status,
        b.proposed_date !== undefined ? b.proposed_date : existing.proposed_date,
        b.confirmed_date !== undefined ? b.confirmed_date : existing.confirmed_date,
        b.status ?? existing.status,
        Array.isArray(b.topics) ? JSON.stringify(b.topics) : existing.topics_json,
        Array.isArray(b.objectives) ? JSON.stringify(b.objectives) : existing.objectives_json,
        Array.isArray(b.tools_required) ? JSON.stringify(b.tools_required) : existing.tools_required_json,
        b.presentation_url ?? existing.presentation_url,
        Array.isArray(b.content_outline) ? JSON.stringify(b.content_outline) : existing.content_outline_json,
        typeof b.registrations_count === 'number' ? b.registrations_count : existing.registrations_count,
        typeof b.attendance_count === 'number' ? b.attendance_count : existing.attendance_count,
        b.feedback_summary ?? existing.feedback_summary,
        b.outcomes ?? existing.outcomes,
        Array.isArray(b.photos) ? JSON.stringify(b.photos) : existing.photos_json,
        b.certificates_notes ?? existing.certificates_notes,
        typeof b.is_public === 'boolean' ? (b.is_public ? 1 : 0) : existing.is_public,
        String(req.params.id),
        req.user!.id,
      ]
    );
    await evaluateAchievements(req.user!.id);
    const updated = await dbGet('SELECT * FROM workshops WHERE id = ?', [String(req.params.id)]);
    res.json({ workshop: hydrateWorkshop(updated) });
  } catch (err) {
    next(err);
  }
});

router.delete('/workshops/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun('DELETE FROM workshops WHERE id = ? AND user_id = ?', [String(req.params.id), req.user!.id]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Workshop not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function hydrateProject(row: any) {
  return {
    ...row,
    is_public: Boolean(row.is_public),
    technologies: safeJson(row.technologies_json, []),
    tags: safeJson(row.tags_json, []),
    team_members: safeJson(row.team_members_json, []),
    objectives: safeJson(row.objectives_json, []),
    media: safeJson(row.media_json, []),
  };
}

function hydrateHackathon(row: any) {
  return {
    ...row,
    is_public: Boolean(row.is_public),
    team_members: safeJson(row.team_members_json, []),
    prototype_checklist: safeJson(row.prototype_checklist_json, []),
  };
}

function hydrateWorkshop(row: any) {
  return {
    ...row,
    is_public: Boolean(row.is_public),
    topics: safeJson(row.topics_json, []),
    objectives: safeJson(row.objectives_json, []),
    tools_required: safeJson(row.tools_required_json, []),
    content_outline: safeJson(row.content_outline_json, []),
    photos: safeJson(row.photos_json, []),
  };
}

export default router;
