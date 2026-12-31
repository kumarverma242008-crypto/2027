import { Router } from 'express';
import { dbAll, dbGet, dbRun, dbTransaction } from '../db/database.js';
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

async function buildPublicPortfolioPayload(profile: any) {
  const user = await dbGet<{ full_name: string }>('SELECT full_name FROM users WHERE id = ?', [profile.user_id]);
  const sections = safeJson<Record<string, boolean>>(profile.public_sections_json, {});

  const [skills, coursesRaw, projectsRaw, hackathons, workshopsRaw, collaborations, achievements] = await Promise.all([
    sections.skills || sections.ece
      ? dbAll<any>(
          'SELECT id, domain, module, name, level, current_proficiency FROM skills WHERE user_id = ? AND is_public = 1',
          [profile.user_id]
        )
      : Promise.resolve([]),
    sections.courses || sections.certifications
      ? dbAll<any>(
          'SELECT id, category, title, provider, completion_pct, status, certificate_earned, certificate_url FROM courses WHERE user_id = ? AND is_public = 1',
          [profile.user_id]
        )
      : Promise.resolve([]),
    sections.projects
      ? dbAll<any>(
          'SELECT id, title, problem_statement, category, description, technologies_json, tags_json, ai_integration, ece_integration, stage, progress_pct, github_url, demo_url, docs_url, results, recognition FROM projects WHERE user_id = ? AND is_public = 1 ORDER BY updated_at DESC',
          [profile.user_id]
        )
      : Promise.resolve([]),
    sections.hackathons
      ? dbAll<any>(
          'SELECT id, name, organizer, event_dates, theme, problem_statement, status, result, certificate_url FROM hackathons WHERE user_id = ? AND is_public = 1 ORDER BY updated_at DESC',
          [profile.user_id]
        )
      : Promise.resolve([]),
    sections.workshops
      ? dbAll<any>(
          'SELECT id, title, organization, confirmed_date, proposed_date, status, topics_json, attendance_count, outcomes FROM workshops WHERE user_id = ? AND is_public = 1 ORDER BY updated_at DESC',
          [profile.user_id]
        )
      : Promise.resolve([]),
    sections.collaborations
      ? dbAll<any>(
          'SELECT id, name, designation, company, industry, collaboration_opportunity FROM contacts WHERE user_id = ? AND is_public_collaboration = 1',
          [profile.user_id]
        )
      : Promise.resolve([]),
    sections.milestones
      ? dbAll<any>(
          'SELECT id, title, description, category, unlocked_at, criteria_met FROM achievements WHERE user_id = ? AND is_public = 1 ORDER BY unlocked_at DESC',
          [profile.user_id]
        )
      : Promise.resolve([]),
  ]);

  return {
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
    courses: coursesRaw.map((c) => ({ ...c, certificate_earned: Boolean(c.certificate_earned) })),
    projects: projectsRaw.map((p) => ({
      ...p,
      technologies: safeJson(p.technologies_json, []),
      tags: safeJson(p.tags_json, []),
    })),
    hackathons,
    workshops: workshopsRaw.map((w) => ({
      ...w,
      topics: safeJson(w.topics_json, []),
    })),
    collaborations,
    achievements,
  };
}

// --- PUBLIC PROFESSIONAL PROFILE (NO AUTH REQUIRED) ---
// Strictly exposes ONLY fields opted in by the owner; never exposes private notes, contacts, mentor convos, or career apps.
export const publicProfileRouter = Router();

publicProfileRouter.get('/featured', async (_req, res, next) => {
  try {
    const profile = await dbGet<any>('SELECT * FROM profiles ORDER BY created_at ASC LIMIT 1');
    if (!profile || Number(profile.public_enabled) !== 1) {
      res.status(404).json({ error: 'Public portfolio is not enabled yet' });
      return;
    }
    const payload = await buildPublicPortfolioPayload(profile);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

publicProfileRouter.get('/profile/:slug', async (req, res, next) => {
  try {
    const profile = await dbGet<any>('SELECT * FROM profiles WHERE slug = ? AND public_enabled = 1', [
      String(req.params.slug),
    ]);

    if (!profile) {
      res.status(404).json({ error: 'Public profile not found or is currently private' });
      return;
    }

    const payload = await buildPublicPortfolioPayload(profile);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// --- AUTHENTICATED OWNER PROFILE & BACKUP ---
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const profile = await dbGet<any>('SELECT * FROM profiles WHERE user_id = ?', [req.user!.id]);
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
  } catch (err) {
    next(err);
  }
});

router.patch('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM profiles WHERE user_id = ?', [req.user!.id]);
    if (!existing) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }

    const b = req.body || {};
    if (typeof b.full_name === 'string' && b.full_name.trim().length >= 2) {
      await dbRun(`UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?`, [
        b.full_name.trim(),
        req.user!.id,
      ]);
    }
    if (typeof b.notification_email === 'string' && b.notification_email.trim()) {
      const cleanEmail = b.notification_email.trim().toLowerCase();
      const emailTaken = await dbGet('SELECT id FROM users WHERE email = ? AND id != ?', [cleanEmail, req.user!.id]);
      if (!emailTaken) {
        await dbRun(`UPDATE users SET email = COALESCE(NULLIF(email, ''), ?), updated_at = datetime('now') WHERE id = ?`, [
          cleanEmail,
          req.user!.id,
        ]);
      }
    }

    let nextSlug = existing.slug;
    if (typeof b.slug === 'string' && b.slug.trim()) {
      const candidate = slugify(b.slug);
      const conflict = await dbGet('SELECT id FROM profiles WHERE slug = ? AND user_id != ?', [candidate, req.user!.id]);
      if (conflict) {
        res.status(409).json({ error: 'That public profile URL slug is already taken' });
        return;
      }
      nextSlug = candidate;
    }

    await dbRun(
      `UPDATE profiles SET
        slug = ?, headline = ?, bio = ?, career_vision = ?, avatar_url = ?, college = ?, degree = ?,
        branch = ?, graduation_year = ?, location = ?, linkedin_url = ?, github_url = ?, website_url = ?,
        public_enabled = ?, public_sections_json = ?, daily_focus = ?, mission_note = ?,
        notification_email = ?, digest_timezone = ?, morning_digest_enabled = ?, morning_digest_time = ?,
        evening_digest_enabled = ?, evening_digest_time = ?, updated_at = datetime('now')
       WHERE user_id = ?`,
      [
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
        req.user!.id,
      ]
    );

    const updated = await dbGet<any>('SELECT * FROM profiles WHERE user_id = ?', [req.user!.id]);
    res.json({
      profile: {
        ...updated,
        public_enabled: Boolean(updated.public_enabled),
        morning_digest_enabled: Boolean(updated.morning_digest_enabled),
        evening_digest_enabled: Boolean(updated.evening_digest_enabled),
        public_sections: safeJson(updated.public_sections_json, {}),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Full Account Backup Export
router.get('/backup/export', async (req: AuthenticatedRequest, res, next) => {
  try {
    const uid = req.user!.id;
    const [
      profile,
      goals,
      tasks,
      skills,
      courses,
      learning_logs,
      tech_radar_items,
      projects,
      project_milestones,
      hackathons,
      workshops,
      contacts,
      career_applications,
      mentor_conversations,
      mentor_messages,
      daily_reviews,
      weekly_reviews,
      monthly_reviews,
      achievements,
    ] = await Promise.all([
      dbGet('SELECT * FROM profiles WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM goals WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM tasks WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM skills WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM courses WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM learning_logs WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM tech_radar_items WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM projects WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM project_milestones WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM hackathons WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM workshops WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM contacts WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM career_applications WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM mentor_conversations WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM mentor_messages WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM daily_reviews WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM weekly_reviews WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM monthly_reviews WHERE user_id = ?', [uid]),
      dbAll('SELECT * FROM achievements WHERE user_id = ?', [uid]),
    ]);

    const backup = {
      version: '1.0.0',
      platform: 'NEXUS 2027',
      exportedAt: new Date().toISOString(),
      profile,
      goals,
      tasks,
      skills,
      courses,
      learning_logs,
      tech_radar_items,
      projects,
      project_milestones,
      hackathons,
      workshops,
      contacts,
      career_applications,
      mentor_conversations,
      mentor_messages,
      daily_reviews,
      weekly_reviews,
      monthly_reviews,
      achievements,
    };

    res.setHeader('Content-Disposition', `attachment; filename="nexus-2027-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json(backup);
  } catch (err) {
    next(err);
  }
});

// Restore from JSON Backup (merges/upserts safely scoped to the authenticated user)
router.post('/backup/restore', async (req: AuthenticatedRequest, res) => {
  const b = req.body;
  if (!b || b.platform !== 'NEXUS 2027') {
    res.status(400).json({ error: 'Invalid NEXUS 2027 backup payload' });
    return;
  }

  const uid = req.user!.id;
  const restoredCounts: Record<string, number> = {};

  try {
    await dbTransaction(async (tx) => {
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
        const updateSet = def.cols
          .filter((c) => c !== 'id')
          .map((c) => `${c} = EXCLUDED.${c}`)
          .join(', ');
        const sql = `INSERT INTO ${def.table} (${def.cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT (id) DO UPDATE SET ${updateSet} WHERE ${def.table}.user_id = EXCLUDED.user_id`;

        let count = 0;
        for (const r of rows) {
          const values = def.cols.map((c) => (c === 'user_id' ? uid : r[c] ?? null));
          await tx.run(sql, values);
          count++;
        }
        restoredCounts[def.key] = count;
      }
    });

    res.json({ ok: true, restoredCounts });
  } catch (err: any) {
    res.status(err?.status || 400).json({ error: err.message || 'Restore failed' });
  }
});

export default router;
