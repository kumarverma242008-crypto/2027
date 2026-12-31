import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { evaluateAchievements } from '../services/achievements.js';
import { generateLinkedInDraft } from '../services/aiMentor.js';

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

// --- PROFESSIONAL NETWORKING CRM ---
router.get('/contacts', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM contacts WHERE user_id = ? ORDER BY updated_at DESC').all(req.user!.id);
  res.json({ contacts: rows.map(hydrateContact) });
});

router.post('/contacts', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().min(1).max(150),
    designation: z.string().optional().default(''),
    company: z.string().optional().default(''),
    role_type: z
      .enum(['founder', 'ceo', 'entrepreneur', 'industry_pro', 'mentor', 'recruiter', 'faculty', 'organizer'])
      .optional()
      .default('industry_pro'),
    linkedin_url: z.string().optional().default(''),
    email: z.string().optional().default(''),
    industry: z.string().optional().default(''),
    how_connected: z.string().optional().default(''),
    stage: z
      .enum([
        'identified',
        'contacted',
        'connected',
        'conversation_started',
        'relationship_building',
        'mentorship',
        'collaboration',
      ])
      .optional()
      .default('identified'),
    conversation_history: z.array(z.object({ date: z.string(), summary: z.string() })).optional().default([]),
    last_interaction_date: z.string().nullable().optional().default(null),
    follow_up_date: z.string().nullable().optional().default(null),
    mentorship_opportunity: z.string().optional().default(''),
    collaboration_opportunity: z.string().optional().default(''),
    personal_notes: z.string().optional().default(''),
    is_public_collaboration: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contact' });
    return;
  }

  const d = parsed.data;
  const id = generateId();
  const db = getDb();
  db.prepare(
    `INSERT INTO contacts (
      id, user_id, name, designation, company, role_type, linkedin_url, email, industry,
      how_connected, stage, conversation_history_json, last_interaction_date, follow_up_date,
      mentorship_opportunity, collaboration_opportunity, personal_notes, is_public_collaboration
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    d.name,
    d.designation,
    d.company,
    d.role_type,
    d.linkedin_url,
    d.email,
    d.industry,
    d.how_connected,
    d.stage,
    JSON.stringify(d.conversation_history),
    d.last_interaction_date,
    d.follow_up_date,
    d.mentorship_opportunity,
    d.collaboration_opportunity,
    d.personal_notes,
    d.is_public_collaboration ? 1 : 0
  );
  evaluateAchievements(req.user!.id);
  const created = db.prepare('SELECT * FROM contacts WHERE id = ?').get(id);
  res.status(201).json({ contact: hydrateContact(created) });
});

router.patch('/contacts/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM contacts WHERE id = ? AND user_id = ?').get(String(req.params.id), req.user!.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Contact not found' });
    return;
  }

  const b = req.body || {};
  db.prepare(
    `UPDATE contacts SET
      name = ?, designation = ?, company = ?, role_type = ?, linkedin_url = ?, email = ?, industry = ?,
      how_connected = ?, stage = ?, conversation_history_json = ?, last_interaction_date = ?, follow_up_date = ?,
      mentorship_opportunity = ?, collaboration_opportunity = ?, personal_notes = ?, is_public_collaboration = ?,
      updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
    b.name ?? existing.name,
    b.designation ?? existing.designation,
    b.company ?? existing.company,
    b.role_type ?? existing.role_type,
    b.linkedin_url ?? existing.linkedin_url,
    b.email ?? existing.email,
    b.industry ?? existing.industry,
    b.how_connected ?? existing.how_connected,
    b.stage ?? existing.stage,
    Array.isArray(b.conversation_history) ? JSON.stringify(b.conversation_history) : existing.conversation_history_json,
    b.last_interaction_date !== undefined ? b.last_interaction_date : existing.last_interaction_date,
    b.follow_up_date !== undefined ? b.follow_up_date : existing.follow_up_date,
    b.mentorship_opportunity ?? existing.mentorship_opportunity,
    b.collaboration_opportunity ?? existing.collaboration_opportunity,
    b.personal_notes ?? existing.personal_notes,
    typeof b.is_public_collaboration === 'boolean'
      ? b.is_public_collaboration
        ? 1
        : 0
      : existing.is_public_collaboration,
    String(req.params.id),
    req.user!.id
  );
  evaluateAchievements(req.user!.id);
  const updated = db.prepare('SELECT * FROM contacts WHERE id = ?').get(String(req.params.id));
  res.json({ contact: hydrateContact(updated) });
});

router.delete('/contacts/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const r = db.prepare('DELETE FROM contacts WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.id);
  if (r.changes === 0) {
    res.status(404).json({ error: 'Contact not found' });
    return;
  }
  res.json({ ok: true });
});

router.post('/contacts/:id/draft-message', async (req: AuthenticatedRequest, res) => {
  try {
    const purpose = String(req.body?.purpose || '');
    const result = await generateLinkedInDraft({
      userId: req.user!.id,
      contactId: String(req.params.id),
      purpose,
    });
    res.json(result);
  } catch (err: any) {
    const status = err?.message === 'Contact not found' ? 404 : 500;
    res.status(status).json({ error: err.message || 'Could not draft message' });
  }
});

// --- CAREER & INTERNSHIP TRACKER ---
router.get('/career', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const apps = db
    .prepare('SELECT * FROM career_applications WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id)
    .map(hydrateCareer);
  const profile = db
    .prepare('SELECT resume_version, resume_checklist_json, resume_notes, linkedin_checklist_json, linkedin_notes FROM profiles WHERE user_id = ?')
    .get(req.user!.id) as any;

  res.json({
    applications: apps,
    readiness: {
      resume_version: profile?.resume_version || '',
      resume_checklist: safeJson(profile?.resume_checklist_json, []),
      resume_notes: profile?.resume_notes || '',
      linkedin_checklist: safeJson(profile?.linkedin_checklist_json, []),
      linkedin_notes: profile?.linkedin_notes || '',
    },
  });
});

router.post('/career', (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    company: z.string().min(1).max(150),
    job_title: z.string().min(1).max(150),
    opportunity_type: z.enum(['internship', 'full_time', 'research', 'fellowship']).optional().default('internship'),
    domain: z.string().optional().default('AI Development'),
    application_url: z.string().optional().default(''),
    required_skills: z.array(z.string()).optional().default([]),
    application_date: z.string().nullable().optional().default(null),
    deadline: z.string().nullable().optional().default(null),
    resume_version: z.string().optional().default(''),
    status: z
      .enum(['interested', 'preparing', 'applied', 'assessment', 'interview', 'selected', 'rejected', 'withdrawn'])
      .optional()
      .default('interested'),
    interview_date: z.string().nullable().optional().default(null),
    interview_feedback: z.string().optional().default(''),
    follow_up_date: z.string().nullable().optional().default(null),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid application' });
    return;
  }

  const d = parsed.data;
  const id = generateId();
  const db = getDb();
  db.prepare(
    `INSERT INTO career_applications (
      id, user_id, company, job_title, opportunity_type, domain, application_url, required_skills_json,
      application_date, deadline, resume_version, status, interview_date, interview_feedback, follow_up_date, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    d.company,
    d.job_title,
    d.opportunity_type,
    d.domain,
    d.application_url,
    JSON.stringify(d.required_skills),
    d.application_date,
    d.deadline,
    d.resume_version,
    d.status,
    d.interview_date,
    d.interview_feedback,
    d.follow_up_date,
    d.notes
  );
  evaluateAchievements(req.user!.id);
  const created = db.prepare('SELECT * FROM career_applications WHERE id = ?').get(id);
  res.status(201).json({ application: hydrateCareer(created) });
});

router.patch('/career/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM career_applications WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }

  const b = req.body || {};
  db.prepare(
    `UPDATE career_applications SET
      company = ?, job_title = ?, opportunity_type = ?, domain = ?, application_url = ?, required_skills_json = ?,
      application_date = ?, deadline = ?, resume_version = ?, status = ?, interview_date = ?,
      interview_feedback = ?, follow_up_date = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
    b.company ?? existing.company,
    b.job_title ?? existing.job_title,
    b.opportunity_type ?? existing.opportunity_type,
    b.domain ?? existing.domain,
    b.application_url ?? existing.application_url,
    Array.isArray(b.required_skills) ? JSON.stringify(b.required_skills) : existing.required_skills_json,
    b.application_date !== undefined ? b.application_date : existing.application_date,
    b.deadline !== undefined ? b.deadline : existing.deadline,
    b.resume_version ?? existing.resume_version,
    b.status ?? existing.status,
    b.interview_date !== undefined ? b.interview_date : existing.interview_date,
    b.interview_feedback ?? existing.interview_feedback,
    b.follow_up_date !== undefined ? b.follow_up_date : existing.follow_up_date,
    b.notes ?? existing.notes,
    String(req.params.id),
    req.user!.id
  );
  evaluateAchievements(req.user!.id);
  const updated = db.prepare('SELECT * FROM career_applications WHERE id = ?').get(String(req.params.id));
  res.json({ application: hydrateCareer(updated) });
});

router.delete('/career/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const r = db
    .prepare('DELETE FROM career_applications WHERE id = ? AND user_id = ?')
    .run(String(req.params.id), req.user!.id);
  if (r.changes === 0) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }
  res.json({ ok: true });
});

router.patch('/career-readiness', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const existing = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user!.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Profile not found' });
    return;
  }
  db.prepare(
    `UPDATE profiles SET
      resume_version = ?, resume_checklist_json = ?, resume_notes = ?,
      linkedin_checklist_json = ?, linkedin_notes = ?, updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    b.resume_version ?? existing.resume_version,
    Array.isArray(b.resume_checklist) ? JSON.stringify(b.resume_checklist) : existing.resume_checklist_json,
    b.resume_notes ?? existing.resume_notes,
    Array.isArray(b.linkedin_checklist) ? JSON.stringify(b.linkedin_checklist) : existing.linkedin_checklist_json,
    b.linkedin_notes ?? existing.linkedin_notes,
    req.user!.id
  );
  res.json({ ok: true });
});

function hydrateContact(row: any) {
  return {
    ...row,
    is_public_collaboration: Boolean(row.is_public_collaboration),
    conversation_history: safeJson(row.conversation_history_json, []),
  };
}

function hydrateCareer(row: any) {
  return {
    ...row,
    required_skills: safeJson(row.required_skills_json, []),
  };
}

export default router;
