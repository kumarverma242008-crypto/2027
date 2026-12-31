import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { slugify } from '../utils/crypto.js';

const router = Router();

function safeJson<T>(val: unknown, fallback: T): T {
  if (typeof val !== 'string') return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

// --- PUBLIC PROFESSIONAL PROFILE (NO AUTH REQUIRED) ---
// Strictly exposes ONLY fields opted in by the owner; never exposes private notes, contacts, mentor convos, or career apps.
export const publicProfileRouter = Router();

publicProfileRouter.get('/profile/:slug', (req, res) => {
  const db = getDb();
  const profile = db
    .prepare('SELECT * FROM profiles WHERE slug = ? AND public_enabled = 1')
    .get(String(req.params.slug)) as any;

  if (!profile) {
    res.status(404).json({ error: 'Public profile not found or is currently private' });
    return;
  }

  const user = db.prepare('SELECT full_name FROM users WHERE id = ?').get(profile.user_id) as
    | { full_name: string }
    | undefined;
  const sections = safeJson<Record<string, boolean>>(profile.public_sections_json, {});

  const skills = sections.skills || sections.ece
    ? (db
        .prepare('SELECT id, domain, module, name, level, current_proficiency FROM skills WHERE user_id = ? AND is_public = 1')
        .all(profile.user_id) as any[])
    : [];

  const courses = sections.courses || sections.certifications
    ? (db
        .prepare(
          'SELECT id, category, title, provider, completion_pct, status, certificate_earned, certificate_url FROM courses WHERE user_id = ? AND is_public = 1'
        )
        .all(profile.user_id) as any[]).map((c) => ({
        ...c,
        certificate_earned: Boolean(c.certificate_earned),
      }))
    : [];

  const projects = sections.projects
    ? (db
        .prepare(
          'SELECT id, title, problem_statement, category, description, technologies_json, tags_json, ai_integration, ece_integration, stage, progress_pct, github_url, demo_url, docs_url, results, recognition FROM projects WHERE user_id = ? AND is_public = 1 ORDER BY updated_at DESC'
        )
        .all(profile.user_id) as any[]).map((p) => ({
        ...p,
        technologies: safeJson(p.technologies_json, []),
        tags: safeJson(p.tags_json, []),
      }))
    : [];

  const hackathons = sections.hackathons
    ? (db
        .prepare(
          'SELECT id, name, organizer, event_dates, theme, problem_statement, status, result, certificate_url FROM hackathons WHERE user_id = ? AND is_public = 1 ORDER BY updated_at DESC'
        )
        .all(profile.user_id) as any[])
    : [];

  const workshops = sections.workshops
    ? (db
        .prepare(
          'SELECT id, title, organization, confirmed_date, proposed_date, status, topics_json, attendance_count, outcomes FROM workshops WHERE user_id = ? AND is_public = 1 ORDER BY updated_at DESC'
        )
        .all(profile.user_id) as any[]).map((w) => ({
        ...w,
        topics: safeJson(w.topics_json, []),
      }))
    : [];

  const collaborations = sections.collaborations
    ? (db
        .prepare(
          'SELECT id, name, designation, company, industry, collaboration_opportunity FROM contacts WHERE user_id = ? AND is_public_collaboration = 1'
        )
        .all(profile.user_id) as any[])
    : [];

  const achievements = sections.milestones
    ? (db
        .prepare('SELECT id, title, description, category, unlocked_at, criteria_met FROM achievements WHERE user_id = ? AND is_public = 1 ORDER BY unlocked_at DESC')
        .all(profile.user_id) as any[])
    : [];

  res.json({
    profile: {
      full_name: user?.full_name || 'Engineer',
      slug: profile.slug,
      headline: profile.headline,
      bio: sections.bio !== false ? profile.bio : '',
      career_vision: sections.vision !== false ? profile.career_vision : '',
      avatar_url: profile.avatar_url,
      college: profile.college,
      degree: profile.degree,
      branch: profile.branch,
      graduation_year: profile.graduation_year,
      location: profile.location,
      linkedin_url: sections.contact !== false ? profile.linkedin_url : '',
      github_url: sections.contact !== false ? profile.github_url : '',
      website_url: sections.contact !== false ? profile.website_url : '',
      mission_note: profile.mission_note,
      public_sections: sections,
    },
    skills,
    courses,
    projects,
    hackathons,
    workshops,
    collaborations,
    achievements,
  });
});

// --- AUTHENTICATED OWNER PROFILE & BACKUP ---
router.use(requireAuth);

router.get('/', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user!.id) as any;
  res.json({
    user: req.user,
    profile: profile
      ? {
          ...profile,
          public_enabled: Boolean(profile.public_enabled),
          morning_digest_enabled: Boolean(profile.morning_digest_enabled),
          evening_digest_enabled: Boolean(profile.evening_digest_enabled),
          public_sections: safeJson(profile.public_sections_json, {}),
        }
      : null,
  });
});

router.patch('/', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user!.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Profile not found' });
    return;
  }

  const b = req.body || {};
  if (typeof b.full_name === 'string' && b.full_name.trim().length >= 2) {
    db.prepare(`UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?`).run(
      b.full_name.trim(),
      req.user!.id
    );
  }
  if (typeof b.notification_email === 'string' && b.notification_email.trim()) {
    const cleanEmail = b.notification_email.trim().toLowerCase();
    const emailTaken = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(cleanEmail, req.user!.id);
    if (!emailTaken) {
      db.prepare(`UPDATE users SET email = COALESCE(NULLIF(email, ''), ?), updated_at = datetime('now') WHERE id = ?`).run(
        cleanEmail,
        req.user!.id
      );
    }
  }

  let nextSlug = existing.slug;
  if (typeof b.slug === 'string' && b.slug.trim()) {
    const candidate = slugify(b.slug);
    const conflict = db
      .prepare('SELECT id FROM profiles WHERE slug = ? AND user_id != ?')
      .get(candidate, req.user!.id);
    if (conflict) {
      res.status(409).json({ error: 'That public profile URL slug is already taken' });
      return;
    }
    nextSlug = candidate;
  }

  db.prepare(
    `UPDATE profiles SET
      slug = ?, headline = ?, bio = ?, career_vision = ?, avatar_url = ?, college = ?, degree = ?,
      branch = ?, graduation_year = ?, location = ?, linkedin_url = ?, github_url = ?, website_url = ?,
      public_enabled = ?, public_sections_json = ?, daily_focus = ?, mission_note = ?,
      notification_email = ?, digest_timezone = ?, morning_digest_enabled = ?, morning_digest_time = ?,
      evening_digest_enabled = ?, evening_digest_time = ?, updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    nextSlug,
    b.headline ?? existing.headline,
    b.bio ?? existing.bio,
    b.career_vision ?? existing.career_vision,
    b.avatar_url ?? existing.avatar_url,
    b.college ?? existing.college,
    b.degree ?? existing.degree,
    b.branch ?? existing.branch,
    typeof b.graduation_year === 'number' ? b.graduation_year : existing.graduation_year,
    b.location ?? existing.location,
    b.linkedin_url ?? existing.linkedin_url,
    b.github_url ?? existing.github_url,
    b.website_url ?? existing.website_url,
    typeof b.public_enabled === 'boolean' ? (b.public_enabled ? 1 : 0) : existing.public_enabled,
    b.public_sections ? JSON.stringify(b.public_sections) : existing.public_sections_json,
    b.daily_focus ?? existing.daily_focus,
    b.mission_note ?? existing.mission_note,
    typeof b.notification_email === 'string' ? b.notification_email.trim().toLowerCase() : existing.notification_email,
    b.digest_timezone ?? existing.digest_timezone,
    typeof b.morning_digest_enabled === 'boolean'
      ? b.morning_digest_enabled
        ? 1
        : 0
      : existing.morning_digest_enabled,
    b.morning_digest_time ?? existing.morning_digest_time,
    typeof b.evening_digest_enabled === 'boolean'
      ? b.evening_digest_enabled
        ? 1
        : 0
      : existing.evening_digest_enabled,
    b.evening_digest_time ?? existing.evening_digest_time,
    req.user!.id
  );

  const updated = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user!.id) as any;
  res.json({
    profile: {
      ...updated,
      public_enabled: Boolean(updated.public_enabled),
      morning_digest_enabled: Boolean(updated.morning_digest_enabled),
      evening_digest_enabled: Boolean(updated.evening_digest_enabled),
      public_sections: safeJson(updated.public_sections_json, {}),
    },
  });
});

// Full Account Backup Export
router.get('/backup/export', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const uid = req.user!.id;
  const backup = {
    version: '1.0.0',
    platform: 'NEXUS 2027',
    exportedAt: new Date().toISOString(),
    profile: db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(uid),
    goals: db.prepare('SELECT * FROM goals WHERE user_id = ?').all(uid),
    tasks: db.prepare('SELECT * FROM tasks WHERE user_id = ?').all(uid),
    skills: db.prepare('SELECT * FROM skills WHERE user_id = ?').all(uid),
    courses: db.prepare('SELECT * FROM courses WHERE user_id = ?').all(uid),
    learning_logs: db.prepare('SELECT * FROM learning_logs WHERE user_id = ?').all(uid),
    tech_radar_items: db.prepare('SELECT * FROM tech_radar_items WHERE user_id = ?').all(uid),
    projects: db.prepare('SELECT * FROM projects WHERE user_id = ?').all(uid),
    project_milestones: db.prepare('SELECT * FROM project_milestones WHERE user_id = ?').all(uid),
    hackathons: db.prepare('SELECT * FROM hackathons WHERE user_id = ?').all(uid),
    workshops: db.prepare('SELECT * FROM workshops WHERE user_id = ?').all(uid),
    contacts: db.prepare('SELECT * FROM contacts WHERE user_id = ?').all(uid),
    career_applications: db.prepare('SELECT * FROM career_applications WHERE user_id = ?').all(uid),
    mentor_conversations: db.prepare('SELECT * FROM mentor_conversations WHERE user_id = ?').all(uid),
    mentor_messages: db.prepare('SELECT * FROM mentor_messages WHERE user_id = ?').all(uid),
    daily_reviews: db.prepare('SELECT * FROM daily_reviews WHERE user_id = ?').all(uid),
    weekly_reviews: db.prepare('SELECT * FROM weekly_reviews WHERE user_id = ?').all(uid),
    monthly_reviews: db.prepare('SELECT * FROM monthly_reviews WHERE user_id = ?').all(uid),
    achievements: db.prepare('SELECT * FROM achievements WHERE user_id = ?').all(uid),
  };

  res.setHeader('Content-Disposition', `attachment; filename="nexus-2027-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(backup);
});

// Restore from JSON Backup (merges/upserts safely scoped to the authenticated user)
router.post('/backup/restore', (req: AuthenticatedRequest, res) => {
  const b = req.body;
  if (!b || b.platform !== 'NEXUS 2027') {
    res.status(400).json({ error: 'Invalid NEXUS 2027 backup payload' });
    return;
  }

  const db = getDb();
  const uid = req.user!.id;
  let restoredCounts: Record<string, number> = {};

  db.exec('BEGIN TRANSACTION;');
  try {
    const tables: { key: string; table: string; cols: string[] }[] = [
      {
        key: 'goals',
        table: 'goals',
        cols: ['id', 'user_id', 'title', 'description', 'category', 'timeframe', 'target_date', 'progress', 'status', 'is_flexible', 'milestones_json'],
      },
      {
        key: 'projects',
        table: 'projects',
        cols: ['id', 'user_id', 'title', 'problem_statement', 'category', 'description', 'technologies_json', 'tags_json', 'ai_integration', 'ece_integration', 'team_members_json', 'objectives_json', 'stage', 'progress_pct', 'github_url', 'demo_url', 'docs_url', 'media_json', 'challenges', 'results', 'recognition', 'is_public'],
      },
      {
        key: 'skills',
        table: 'skills',
        cols: ['id', 'user_id', 'domain', 'module', 'name', 'level', 'current_proficiency', 'target_proficiency', 'is_preexisting', 'resources_json', 'exercises_json', 'mini_projects_json', 'revision_status', 'gap_notes', 'weekly_target_sessions', 'practice_count', 'self_evaluation', 'feedback_notes', 'is_public'],
      },
      {
        key: 'courses',
        table: 'courses',
        cols: ['id', 'user_id', 'category', 'title', 'provider', 'url', 'completion_pct', 'status', 'certificate_earned', 'certificate_url', 'notes', 'objectives_json', 'resources_json', 'lessons_json', 'exercises_notes', 'revision_reminder_date', 'is_public'],
      },
      {
        key: 'hackathons',
        table: 'hackathons',
        cols: ['id', 'user_id', 'name', 'organizer', 'url', 'registration_deadline', 'event_dates', 'theme', 'team_members_json', 'problem_statement', 'idea_notes', 'problem_analysis', 'architecture_notes', 'prototype_checklist_json', 'pitch_notes', 'presentation_progress', 'prototype_status', 'submission_status', 'status', 'result', 'certificate_url', 'feedback', 'is_public'],
      },
      {
        key: 'workshops',
        table: 'workshops',
        cols: ['id', 'user_id', 'title', 'organization', 'contact_person', 'contact_email', 'permission_status', 'proposed_date', 'confirmed_date', 'status', 'topics_json', 'objectives_json', 'tools_required_json', 'presentation_url', 'content_outline_json', 'registrations_count', 'attendance_count', 'feedback_summary', 'outcomes', 'photos_json', 'certificates_notes', 'is_public'],
      },
      {
        key: 'contacts',
        table: 'contacts',
        cols: ['id', 'user_id', 'name', 'designation', 'company', 'role_type', 'linkedin_url', 'email', 'industry', 'how_connected', 'stage', 'conversation_history_json', 'last_interaction_date', 'follow_up_date', 'mentorship_opportunity', 'collaboration_opportunity', 'personal_notes', 'is_public_collaboration'],
      },
      {
        key: 'career_applications',
        table: 'career_applications',
        cols: ['id', 'user_id', 'company', 'job_title', 'opportunity_type', 'domain', 'application_url', 'required_skills_json', 'application_date', 'deadline', 'resume_version', 'status', 'interview_date', 'interview_feedback', 'follow_up_date', 'notes'],
      },
    ];

    for (const def of tables) {
      const rows = Array.isArray(b[def.key]) ? b[def.key] : [];
      const placeholders = def.cols.map(() => '?').join(', ');
      const stmt = db.prepare(`INSERT OR REPLACE INTO ${def.table} (${def.cols.join(', ')}) VALUES (${placeholders})`);
      let count = 0;
      for (const r of rows) {
        const values = def.cols.map((c) => (c === 'user_id' ? uid : r[c] ?? null));
        stmt.run(...values);
        count++;
      }
      restoredCounts[def.key] = count;
    }

    db.exec('COMMIT;');
    res.json({ ok: true, restoredCounts });
  } catch (err: any) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: err.message || 'Restore failed' });
  }
});

export default router;
