import { getDb } from '../db/database.js';
import { generateId } from '../utils/crypto.js';
import { evaluateAchievements } from './achievements.js';
import { computeUserAnalytics } from './analytics.js';
import { buildMentorContext, generateMentorReply, MENTOR_MODES, type MentorMode } from './aiMentor.js';

export interface ExecutedAgentAction {
  tool: string;
  label: string;
  detail: string;
  route: string;
  recordId?: string;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function tomorrowIso(): string {
  return new Date(Date.now() + 86400000).toISOString().slice(0, 10);
}

function executeAgentTool(userId: string, name: string, args: Record<string, any>): {
  result: Record<string, any>;
  action?: ExecutedAgentAction;
} {
  const db = getDb();

  switch (name) {
    case 'create_project': {
      const title = String(args.title || '').trim();
      if (!title) return { result: { error: 'Project title is required' } };
      const id = generateId();
      const technologies = Array.isArray(args.technologies) ? args.technologies : [];
      const tags = Array.isArray(args.tags) && args.tags.length > 0 ? args.tags : ['AI'];
      const stage = args.stage || 'idea';
      const isPublic = Boolean(args.is_public);
      db.prepare(
        `INSERT INTO projects (
          id, user_id, title, problem_statement, category, description, technologies_json, tags_json,
          ai_integration, ece_integration, stage, progress_pct, is_public
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        title,
        String(args.problem_statement || ''),
        String(args.category || 'Interdisciplinary'),
        String(args.description || ''),
        JSON.stringify(technologies),
        JSON.stringify(tags),
        String(args.ai_integration || ''),
        String(args.ece_integration || ''),
        stage,
        Number(args.progress_pct || 0),
        isPublic ? 1 : 0
      );

      if (Array.isArray(args.milestones)) {
        const insM = db.prepare(
          `INSERT INTO project_milestones (id, user_id, project_id, title) VALUES (?, ?, ?, ?)`
        );
        for (const m of args.milestones) {
          if (typeof m === 'string' && m.trim()) insM.run(generateId(), userId, id, m.trim());
        }
      }

      evaluateAchievements(userId);
      return {
        result: { ok: true, id, title, stage, is_public: isPublic },
        action: {
          tool: 'create_project',
          label: `Created Project: ${title}`,
          detail: `Stage: ${stage}${isPublic ? ' · Published to Public Portfolio' : ' · Private'}`,
          route: '/projects',
          recordId: id,
        },
      };
    }

    case 'schedule_daily_tasks': {
      const items = Array.isArray(args.tasks) ? args.tasks : [];
      if (items.length === 0) return { result: { error: 'No tasks provided' } };
      const when = args.when === 'tomorrow' ? 'tomorrow' : 'today';
      const defaultDate = when === 'tomorrow' ? tomorrowIso() : todayIso();
      const created: { id: string; title: string }[] = [];

      const ins = db.prepare(
        `INSERT INTO tasks (id, user_id, title, description, category, priority, due_date, scheduled_for_today, estimated_minutes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const item of items) {
        const title = typeof item === 'string' ? item.trim() : String(item?.title || '').trim();
        if (!title) continue;
        const id = generateId();
        const dueDate = typeof item === 'object' && item?.due_date ? String(item.due_date) : defaultDate;
        const scheduledToday = when === 'today' || dueDate === todayIso() ? 1 : 0;
        ins.run(
          id,
          userId,
          title,
          typeof item === 'object' ? String(item?.description || '') : '',
          typeof item === 'object' && item?.category ? String(item.category) : 'Daily Focus',
          typeof item === 'object' && item?.priority ? String(item.priority) : 'medium',
          dueDate,
          scheduledToday,
          typeof item === 'object' && item?.estimated_minutes ? Number(item.estimated_minutes) : 45
        );
        created.push({ id, title });
      }

      return {
        result: { ok: true, count: created.length, date: defaultDate, tasks: created },
        action: {
          tool: 'schedule_daily_tasks',
          label: `Scheduled ${created.length} Task(s) for ${when === 'tomorrow' ? 'Tomorrow' : 'Today'}`,
          detail: created.map((c) => c.title).join(' · '),
          route: '/goals',
        },
      };
    }

    case 'complete_task': {
      const query = String(args.title || '').trim().toLowerCase();
      if (!query) return { result: { error: 'Task title is required' } };
      const task = db
        .prepare(`SELECT id, title FROM tasks WHERE user_id = ? AND completed = 0 AND LOWER(title) LIKE ? LIMIT 1`)
        .get(userId, `%${query}%`) as { id: string; title: string } | undefined;
      if (!task) return { result: { error: `No pending task matching "${args.title}" found` } };

      db.prepare(`UPDATE tasks SET completed = 1, completed_at = ?, updated_at = datetime('now') WHERE id = ?`).run(
        new Date().toISOString(),
        task.id
      );
      return {
        result: { ok: true, id: task.id, title: task.title },
        action: {
          tool: 'complete_task',
          label: `Completed Task: ${task.title}`,
          detail: 'Marked complete in your task list',
          route: '/',
          recordId: task.id,
        },
      };
    }

    case 'set_daily_focus': {
      const focus = String(args.focus || '').trim();
      if (!focus) return { result: { error: 'Focus text required' } };
      db.prepare(`UPDATE profiles SET daily_focus = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
        focus,
        userId
      );
      return {
        result: { ok: true, daily_focus: focus },
        action: {
          tool: 'set_daily_focus',
          label: 'Updated Daily Focus',
          detail: focus,
          route: '/',
        },
      };
    }

    case 'create_goal': {
      const title = String(args.title || '').trim();
      if (!title) return { result: { error: 'Goal title required' } };
      const id = generateId();
      const milestones = Array.isArray(args.milestones)
        ? args.milestones.map((m: any, idx: number) => ({
            id: `gm-${idx}-${Date.now()}`,
            title: String(m),
            completed: false,
          }))
        : [];
      db.prepare(
        `INSERT INTO goals (id, user_id, title, description, category, timeframe, target_date, progress, status, is_flexible, milestones_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?)`
      ).run(
        id,
        userId,
        title,
        String(args.description || ''),
        String(args.category || 'Technical Learning'),
        String(args.timeframe || 'quarterly'),
        args.target_date ? String(args.target_date) : null,
        Number(args.progress || 0),
        JSON.stringify(milestones)
      );
      evaluateAchievements(userId);
      return {
        result: { ok: true, id, title },
        action: {
          tool: 'create_goal',
          label: `Added Flexible Goal: ${title}`,
          detail: `${args.category || 'Technical Learning'} · ${args.timeframe || 'quarterly'}`,
          route: '/goals',
          recordId: id,
        },
      };
    }

    case 'create_course': {
      const title = String(args.title || '').trim();
      if (!title) return { result: { error: 'Course title required' } };
      const id = generateId();
      const pct = Number(args.completion_pct || 0);
      db.prepare(
        `INSERT INTO courses (id, user_id, category, title, provider, url, completion_pct, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        String(args.category || 'ai_fundamentals'),
        title,
        String(args.provider || ''),
        String(args.url || ''),
        pct,
        pct >= 100 ? 'completed' : 'in_progress',
        String(args.notes || '')
      );
      evaluateAchievements(userId);
      return {
        result: { ok: true, id, title, completion_pct: pct },
        action: {
          tool: 'create_course',
          label: `Added Course: ${title}`,
          detail: `${args.provider || 'Self-directed'} · ${pct}%`,
          route: '/academy',
          recordId: id,
        },
      };
    }

    case 'upsert_skill': {
      const name = String(args.name || '').trim();
      if (!name) return { result: { error: 'Skill name required' } };
      const domain = ['ai', 'ece', 'personal', 'coding'].includes(args.domain) ? args.domain : 'ece';
      const moduleName = String(args.module || (domain === 'ece' ? 'AI + Embedded Systems' : 'AI Fundamentals'));
      const prof = Math.max(0, Math.min(100, Number(args.current_proficiency ?? 30)));
      const existing = db
        .prepare(`SELECT id FROM skills WHERE user_id = ? AND LOWER(name) = LOWER(?) LIMIT 1`)
        .get(userId, name) as { id: string } | undefined;

      if (existing) {
        db.prepare(
          `UPDATE skills SET current_proficiency = ?, gap_notes = COALESCE(NULLIF(?, ''), gap_notes), updated_at = datetime('now') WHERE id = ?`
        ).run(prof, String(args.gap_notes || ''), existing.id);
        return {
          result: { ok: true, id: existing.id, name, proficiency: prof, updated: true },
          action: {
            tool: 'upsert_skill',
            label: `Updated Skill: ${name}`,
            detail: `${prof}% proficiency`,
            route: domain === 'ece' ? '/ece-lab' : domain === 'personal' ? '/skills' : '/academy',
            recordId: existing.id,
          },
        };
      }

      const id = generateId();
      db.prepare(
        `INSERT INTO skills (id, user_id, domain, module, name, level, current_proficiency, is_preexisting, gap_notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        domain,
        moduleName,
        name,
        prof >= 70 ? 'advanced' : prof >= 35 ? 'intermediate' : 'beginner',
        prof,
        args.is_preexisting ? 1 : 0,
        String(args.gap_notes || '')
      );
      evaluateAchievements(userId);
      return {
        result: { ok: true, id, name, proficiency: prof, created: true },
        action: {
          tool: 'upsert_skill',
          label: `Added Skill: ${name}`,
          detail: `${moduleName} · ${prof}%`,
          route: domain === 'ece' ? '/ece-lab' : domain === 'personal' ? '/skills' : '/academy',
          recordId: id,
        },
      };
    }

    case 'log_learning_session': {
      const topic = String(args.topic || '').trim();
      if (!topic) return { result: { error: 'Topic is required' } };
      const mins = Math.max(5, Number(args.duration_minutes || 45));
      const domain = String(args.domain || 'ai');
      const id = generateId();
      db.prepare(
        `INSERT INTO learning_logs (id, user_id, domain, topic, duration_minutes, notes, confidence_rating, logged_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, userId, domain, topic, mins, String(args.notes || ''), Number(args.confidence_rating || 4), todayIso());
      evaluateAchievements(userId);
      return {
        result: { ok: true, id, topic, duration_minutes: mins },
        action: {
          tool: 'log_learning_session',
          label: `Logged Study Session: ${topic}`,
          detail: `${mins} min · ${domain.toUpperCase()}`,
          route: '/academy',
          recordId: id,
        },
      };
    }

    case 'create_contact': {
      const cName = String(args.name || '').trim();
      if (!cName) return { result: { error: 'Contact name required' } };
      const id = generateId();
      db.prepare(
        `INSERT INTO contacts (id, user_id, name, designation, company, role_type, stage, follow_up_date, how_connected, personal_notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        cName,
        String(args.designation || ''),
        String(args.company || ''),
        String(args.role_type || 'industry_pro'),
        String(args.stage || 'identified'),
        args.follow_up_date ? String(args.follow_up_date) : null,
        String(args.how_connected || ''),
        String(args.personal_notes || '')
      );
      evaluateAchievements(userId);
      return {
        result: { ok: true, id, name: cName },
        action: {
          tool: 'create_contact',
          label: `Saved Contact: ${cName}`,
          detail: [args.designation, args.company].filter(Boolean).join(' @ ') || 'Networking CRM',
          route: '/networking',
          recordId: id,
        },
      };
    }

    case 'create_career_application': {
      const company = String(args.company || '').trim();
      const jobTitle = String(args.job_title || '').trim();
      if (!company || !jobTitle) return { result: { error: 'Company and job title required' } };
      const id = generateId();
      db.prepare(
        `INSERT INTO career_applications (id, user_id, company, job_title, opportunity_type, domain, status, deadline, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        company,
        jobTitle,
        String(args.opportunity_type || 'internship'),
        String(args.domain || 'AI Development'),
        String(args.status || 'interested'),
        args.deadline ? String(args.deadline) : null,
        String(args.notes || '')
      );
      evaluateAchievements(userId);
      return {
        result: { ok: true, id, company, job_title: jobTitle },
        action: {
          tool: 'create_career_application',
          label: `Tracked Opportunity: ${jobTitle} @ ${company}`,
          detail: `Status: ${args.status || 'interested'}`,
          route: '/career',
          recordId: id,
        },
      };
    }

    case 'create_hackathon': {
      const hName = String(args.name || '').trim();
      if (!hName) return { result: { error: 'Hackathon name required' } };
      const id = generateId();
      db.prepare(
        `INSERT INTO hackathons (id, user_id, name, organizer, theme, registration_deadline, problem_statement, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        hName,
        String(args.organizer || ''),
        String(args.theme || ''),
        args.registration_deadline ? String(args.registration_deadline) : null,
        String(args.problem_statement || ''),
        String(args.status || 'registered')
      );
      evaluateAchievements(userId);
      return {
        result: { ok: true, id, name: hName },
        action: {
          tool: 'create_hackathon',
          label: `Added Hackathon: ${hName}`,
          detail: args.organizer || args.status || 'registered',
          route: '/hackathons',
          recordId: id,
        },
      };
    }

    case 'create_workshop': {
      const wTitle = String(args.title || '').trim();
      if (!wTitle) return { result: { error: 'Workshop title required' } };
      const id = generateId();
      db.prepare(
        `INSERT INTO workshops (id, user_id, title, organization, proposed_date, status, topics_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        wTitle,
        String(args.organization || ''),
        args.proposed_date ? String(args.proposed_date) : null,
        String(args.status || 'planning'),
        JSON.stringify(Array.isArray(args.topics) ? args.topics : [])
      );
      evaluateAchievements(userId);
      return {
        result: { ok: true, id, title: wTitle },
        action: {
          tool: 'create_workshop',
          label: `Planned Workshop: ${wTitle}`,
          detail: args.organization || 'Campus / Organization TBD',
          route: '/workshops',
          recordId: id,
        },
      };
    }

    case 'save_daily_review': {
      const dateStr = args.review_date ? String(args.review_date) : todayIso();
      const existing = db
        .prepare(`SELECT id FROM daily_reviews WHERE user_id = ? AND review_date = ?`)
        .get(userId, dateStr) as { id: string } | undefined;

      const priorities = Array.isArray(args.tomorrow_priorities) ? args.tomorrow_priorities : [];
      if (existing) {
        db.prepare(
          `UPDATE daily_reviews SET
            learned_today = COALESCE(NULLIF(?, ''), learned_today),
            practised_today = COALESCE(NULLIF(?, ''), practised_today),
            problems_faced = COALESCE(NULLIF(?, ''), problems_faced),
            observations = COALESCE(NULLIF(?, ''), observations),
            tomorrow_priorities_json = CASE WHEN ? != '[]' THEN ? ELSE tomorrow_priorities_json END,
            updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          String(args.learned_today || ''),
          String(args.practised_today || ''),
          String(args.problems_faced || ''),
          String(args.observations || ''),
          JSON.stringify(priorities),
          JSON.stringify(priorities),
          existing.id
        );
      } else {
        db.prepare(
          `INSERT INTO daily_reviews (id, user_id, review_date, learned_today, practised_today, problems_faced, observations, tomorrow_priorities_json, time_invested_minutes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          generateId(),
          userId,
          dateStr,
          String(args.learned_today || ''),
          String(args.practised_today || ''),
          String(args.problems_faced || ''),
          String(args.observations || ''),
          JSON.stringify(priorities),
          Number(args.time_invested_minutes || 60)
        );
      }
      evaluateAchievements(userId);
      return {
        result: { ok: true, review_date: dateStr },
        action: {
          tool: 'save_daily_review',
          label: `Saved Daily Review (${dateStr})`,
          detail: String(args.learned_today || args.observations || 'Daily reflection stored'),
          route: '/reviews',
        },
      };
    }

    case 'update_profile_info': {
      const updates: string[] = [];
      const values: any[] = [];
      const allowed = ['headline', 'bio', 'career_vision', 'college', 'branch', 'location', 'notification_email', 'github_url', 'linkedin_url'];
      for (const col of allowed) {
        if (typeof args[col] === 'string' && args[col].trim()) {
          updates.push(`${col} = ?`);
          values.push(col === 'notification_email' ? args[col].trim().toLowerCase() : args[col].trim());
        }
      }
      if (typeof args.full_name === 'string' && args.full_name.trim()) {
        db.prepare(`UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?`).run(
          args.full_name.trim(),
          userId
        );
      }
      if (updates.length > 0) {
        values.push(userId);
        db.prepare(`UPDATE profiles SET ${updates.join(', ')}, updated_at = datetime('now') WHERE user_id = ?`).run(
          ...values
        );
      }
      return {
        result: { ok: true, updated_fields: updates.length },
        action: {
          tool: 'update_profile_info',
          label: 'Updated Profile & Settings',
          detail: 'Saved your personal details to your profile',
          route: '/settings',
        },
      };
    }

    case 'query_work_and_schedule': {
      const analytics = computeUserAnalytics(userId);
      const profile = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as any;
      const pendingTasks = db
        .prepare(`SELECT title, category, priority, due_date, scheduled_for_today, estimated_minutes FROM tasks WHERE user_id = ? AND completed = 0 ORDER BY scheduled_for_today DESC, created_at DESC LIMIT 15`)
        .all(userId);
      const projects = db
        .prepare(`SELECT title, stage, progress_pct, is_public FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10`)
        .all(userId);
      return {
        result: {
          todayDate: todayIso(),
          dailyFocus: profile?.daily_focus || '',
          overallProgress: analytics.overallProgress,
          learningStreak: analytics.learningStreak,
          pendingTasks,
          projects,
          upcomingEvents: analytics.upcomingEvents,
          digestConfig: {
            email: profile?.notification_email || '',
            timezone: profile?.digest_timezone || 'Asia/Kolkata',
            morningTime: profile?.morning_digest_time || '08:00',
            eveningTime: profile?.evening_digest_time || '20:00',
          },
        },
      };
    }

    default:
      return { result: { error: `Unknown tool: ${name}` } };
  }
}

const GEMINI_TOOL_DECLARATIONS = [
  {
    name: 'create_project',
    description: 'Create and save a new engineering or AI project in Innovation & Project Lab.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        problem_statement: { type: 'STRING' },
        category: { type: 'STRING' },
        description: { type: 'STRING' },
        ai_integration: { type: 'STRING' },
        ece_integration: { type: 'STRING' },
        technologies: { type: 'ARRAY', items: { type: 'STRING' } },
        tags: { type: 'ARRAY', items: { type: 'STRING' } },
        stage: { type: 'STRING', enum: ['idea', 'research', 'planning', 'development', 'testing', 'prototype', 'final_product', 'published'] },
        is_public: { type: 'BOOLEAN', description: 'Set true only if user asks to publish to public portfolio' },
        milestones: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['title'],
    },
  },
  {
    name: 'schedule_daily_tasks',
    description: 'Schedule one or more daily tasks for today or tomorrow.',
    parameters: {
      type: 'OBJECT',
      properties: {
        when: { type: 'STRING', enum: ['today', 'tomorrow'] },
        tasks: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              category: { type: 'STRING' },
              priority: { type: 'STRING', enum: ['low', 'medium', 'high', 'urgent'] },
              estimated_minutes: { type: 'NUMBER' },
              due_date: { type: 'STRING' },
            },
            required: ['title'],
          },
        },
      },
      required: ['tasks'],
    },
  },
  {
    name: 'complete_task',
    description: 'Mark an existing pending task as completed by matching title.',
    parameters: {
      type: 'OBJECT',
      properties: { title: { type: 'STRING' } },
      required: ['title'],
    },
  },
  {
    name: 'set_daily_focus',
    description: "Set today's primary focus intention on the Command Centre.",
    parameters: {
      type: 'OBJECT',
      properties: { focus: { type: 'STRING' } },
      required: ['focus'],
    },
  },
  {
    name: 'create_goal',
    description: 'Create a flexible goal with optional milestones.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        category: { type: 'STRING' },
        timeframe: { type: 'STRING', enum: ['long_term', 'annual', 'quarterly', 'monthly', 'weekly'] },
        description: { type: 'STRING' },
        milestones: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_course',
    description: 'Save a course into AI Learning Academy.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        category: { type: 'STRING', enum: ['ai_fundamentals', 'generative_ai', 'advanced_ai', 'practical_ai'] },
        provider: { type: 'STRING' },
        completion_pct: { type: 'NUMBER' },
      },
      required: ['title'],
    },
  },
  {
    name: 'upsert_skill',
    description: 'Add or update a technical AI, ECE, Coding, or Personal skill and proficiency.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        domain: { type: 'STRING', enum: ['ai', 'ece', 'personal', 'coding'] },
        module: { type: 'STRING' },
        current_proficiency: { type: 'NUMBER' },
        is_preexisting: { type: 'BOOLEAN' },
        gap_notes: { type: 'STRING' },
      },
      required: ['name'],
    },
  },
  {
    name: 'log_learning_session',
    description: 'Record a study or practice session.',
    parameters: {
      type: 'OBJECT',
      properties: {
        topic: { type: 'STRING' },
        domain: { type: 'STRING' },
        duration_minutes: { type: 'NUMBER' },
        notes: { type: 'STRING' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'create_contact',
    description: 'Save a professional networking contact and optional follow-up date.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        designation: { type: 'STRING' },
        company: { type: 'STRING' },
        follow_up_date: { type: 'STRING' },
        how_connected: { type: 'STRING' },
      },
      required: ['name'],
    },
  },
  {
    name: 'create_career_application',
    description: 'Track an internship or career opportunity.',
    parameters: {
      type: 'OBJECT',
      properties: {
        company: { type: 'STRING' },
        job_title: { type: 'STRING' },
        domain: { type: 'STRING' },
        status: { type: 'STRING' },
      },
      required: ['company', 'job_title'],
    },
  },
  {
    name: 'create_hackathon',
    description: 'Add a hackathon or competition to the Hackathon Hub.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        organizer: { type: 'STRING' },
        theme: { type: 'STRING' },
        registration_deadline: { type: 'STRING' },
      },
      required: ['name'],
    },
  },
  {
    name: 'create_workshop',
    description: 'Plan an AI workshop in Workshop Management.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        organization: { type: 'STRING' },
        proposed_date: { type: 'STRING' },
      },
      required: ['title'],
    },
  },
  {
    name: 'save_daily_review',
    description: "Save today's reflection, learnings, blockers, and tomorrow's priorities.",
    parameters: {
      type: 'OBJECT',
      properties: {
        learned_today: { type: 'STRING' },
        practised_today: { type: 'STRING' },
        problems_faced: { type: 'STRING' },
        observations: { type: 'STRING' },
        tomorrow_priorities: { type: 'ARRAY', items: { type: 'STRING' } },
      },
    },
  },
  {
    name: 'update_profile_info',
    description: 'Update user profile details or notification email.',
    parameters: {
      type: 'OBJECT',
      properties: {
        full_name: { type: 'STRING' },
        headline: { type: 'STRING' },
        bio: { type: 'STRING' },
        college: { type: 'STRING' },
        branch: { type: 'STRING' },
        career_vision: { type: 'STRING' },
        notification_email: { type: 'STRING' },
      },
    },
  },
  {
    name: 'query_work_and_schedule',
    description: 'Retrieve live pending tasks, active projects, upcoming deadlines, and email schedule.',
    parameters: { type: 'OBJECT', properties: {} },
  },
];

export async function runAgentTurn(params: {
  userId: string;
  mode: MentorMode;
  userMessage: string;
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<{
  reply: string;
  actions: ExecutedAgentAction[];
  providerUsed: string;
  context: any;
}> {
  const ctx = buildMentorContext(params.userId);
  const modeMeta = MENTOR_MODES[params.mode] || MENTOR_MODES.ai_learning;
  const actions: ExecutedAgentAction[] = [];

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;

      const systemPrompt = [
        `You are NEXUS AI AGENT & MENTOR inside NEXUS 2027.`,
        `Active Mode: ${modeMeta.label} — ${modeMeta.focusPrompt}`,
        `Today's Date: ${todayIso()}`,
        `CAPABILITY: You have real database tools! Whenever the user asks you to create a project, schedule daily tasks, organize notes/information, log study, set goals, add contacts/internships/hackathons/workshops, update their profile, or check their schedule, CALL THE APPROPRIATE TOOL(S) immediately so the data is persisted in their workspace.`,
        `When the user dumps unorganized info, call multiple tools to organize and save every piece cleanly.`,
        `HONESTY RULE: Only state facts present in tool results or RETRIEVED USER CONTEXT below.`,
        ``,
        `RETRIEVED USER CONTEXT:`,
        JSON.stringify(ctx, null, 2),
      ].join('\n');

      const contents: any[] = [
        ...params.history.slice(-10).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: params.userMessage }] },
      ];

      for (let step = 0; step < 5; step++) {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            tools: [{ functionDeclarations: GEMINI_TOOL_DECLARATIONS }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 1400 },
          }),
        });

        if (!res.ok) break;
        const data = (await res.json()) as any;
        const candidateParts = data?.candidates?.[0]?.content?.parts || [];
        const fnCalls = candidateParts.filter((p: any) => p.functionCall);

        if (fnCalls.length === 0) {
          const text = candidateParts
            .map((p: any) => p.text || '')
            .join('\n')
            .trim();
          if (text) {
            return {
              reply: text,
              actions,
              providerUsed: `gemini-agent:${model}`,
              context: buildMentorContext(params.userId),
            };
          }
          break;
        }

        contents.push({ role: 'model', parts: candidateParts });
        const fnResponses: any[] = [];
        for (const fc of fnCalls) {
          const callName = fc.functionCall.name;
          const callArgs = fc.functionCall.args || {};
          const exec = executeAgentTool(params.userId, callName, callArgs);
          if (exec.action) actions.push(exec.action);
          fnResponses.push({
            functionResponse: {
              name: callName,
              response: exec.result,
            },
          });
        }
        contents.push({ role: 'user', parts: fnResponses });
      }
    } catch (err) {
      console.error('Gemini Agent failed, falling back to local agent engine:', err);
    }
  }

  // Deterministic Action-Capable Local Agent Engine
  const local = await runLocalAgentEngine(params.userId, params.mode, params.userMessage, params.history);
  return {
    reply: local.reply,
    actions: local.actions,
    providerUsed: 'local_agent_engine',
    context: buildMentorContext(params.userId),
  };
}

async function runLocalAgentEngine(
  userId: string,
  mode: MentorMode,
  userMessage: string,
  history: { role: 'user' | 'assistant'; content: string }[]
): Promise<{ reply: string; actions: ExecutedAgentAction[] }> {
  const actions: ExecutedAgentAction[] = [];
  const lower = userMessage.toLowerCase();

  // 1. Create Project intent
  const projectMatch = userMessage.match(
    /(?:create|add|start|make|build)\s+(?:a\s+)?(?:new\s+)?project\s*(?:called|named|titled|:)?\s*["']?([^"'\n.;]+)["']?/i
  );
  if (projectMatch) {
    let rawTitle = projectMatch[1]
      .replace(/\s+(?:and\s+)?publish\s+it.*$/i, '')
      .replace(/\s+(?:with|using)\s+.*$/i, '')
      .trim();
    if (rawTitle.length >= 2) {
      const isPublic = /\bpublish\b|\bpublic\b/i.test(userMessage);
      const tags: string[] = [];
      if (/\bai\b|tinyml|rag|llm|ml/i.test(userMessage)) tags.push('AI');
      if (/esp32|arduino|embedded|sensor|iot/i.test(userMessage)) tags.push('Embedded Systems');
      if (/vlsi|verilog|rtl/i.test(userMessage)) tags.push('VLSI');
      if (/pcb|kicad/i.test(userMessage)) tags.push('PCB');
      if (tags.length === 0) tags.push('Interdisciplinary');

      const exec = executeAgentTool(userId, 'create_project', {
        title: rawTitle,
        description: userMessage,
        tags,
        stage: 'idea',
        is_public: isPublic,
        ai_integration: /\bai\b|tinyml|rag|llm|ml/i.test(userMessage) ? 'Planned AI module from prompt' : '',
        ece_integration: /esp32|vlsi|pcb|embedded|sensor/i.test(userMessage) ? 'Planned ECE hardware/EDA module' : '',
      });
      if (exec.action) actions.push(exec.action);
    }
  }

  // 2. Complete Task intent
  const completeMatch = userMessage.match(/(?:complete|finish|mark\s+done|done\s+with)\s+(?:task\s+)?["']?([^"'\n.;]+)["']?/i);
  if (completeMatch && !projectMatch) {
    const exec = executeAgentTool(userId, 'complete_task', { title: completeMatch[1].trim() });
    if (exec.action) actions.push(exec.action);
  }

  // 3. Schedule Daily Tasks intent (supports comma/newline/numbered lists)
  const taskTrigger =
    /(?:schedule|add|create|plan)\s+(?:my\s+)?(?:daily\s+)?tasks?(?:\s+for\s+(today|tomorrow))?\s*[:\-]?\s*([\s\S]+)/i.exec(
      userMessage
    );
  if (taskTrigger) {
    const when = taskTrigger[1]?.toLowerCase() === 'tomorrow' ? 'tomorrow' : 'today';
    const rawList = taskTrigger[2]
      .split(/\n|,|\band\b|;/i)
      .map((s) => s.replace(/^[\d.\-*•\s]+/, '').trim())
      .filter((s) => s.length >= 3 && s.length <= 140);
    if (rawList.length > 0) {
      const exec = executeAgentTool(userId, 'schedule_daily_tasks', {
        when,
        tasks: rawList.map((t) => ({ title: t })),
      });
      if (exec.action) actions.push(exec.action);
    }
  }

  // 4. Set Daily Focus intent
  const focusMatch = userMessage.match(/(?:set|my)\s+(?:daily\s+)?focus\s*(?:is|to|:)\s*["']?([^"'\n]+)["']?/i);
  if (focusMatch) {
    const exec = executeAgentTool(userId, 'set_daily_focus', { focus: focusMatch[1].trim() });
    if (exec.action) actions.push(exec.action);
  }

  // 5. Create Goal intent
  const goalMatch = userMessage.match(/(?:create|add|set)\s+(?:a\s+)?(?:new\s+)?goal\s*(?:called|to|:)?\s*["']?([^"'\n.;]+)["']?/i);
  if (goalMatch && !projectMatch) {
    const exec = executeAgentTool(userId, 'create_goal', {
      title: goalMatch[1].trim(),
      timeframe: lower.includes('weekly') ? 'weekly' : lower.includes('monthly') ? 'monthly' : 'quarterly',
    });
    if (exec.action) actions.push(exec.action);
  }

  // 6. Add Course intent
  const courseMatch = userMessage.match(/(?:add|create|track)\s+(?:a\s+)?course\s*(?:called|named|on|:)?\s*["']?([^"'\n.;]+)["']?/i);
  if (courseMatch) {
    const exec = executeAgentTool(userId, 'create_course', {
      title: courseMatch[1].trim(),
      category: lower.includes('rag') || lower.includes('llm') ? 'generative_ai' : 'ai_fundamentals',
    });
    if (exec.action) actions.push(exec.action);
  }

  // 7. Log study session intent
  const logMatch = userMessage.match(/(?:log|studied|practised|practiced)\s+(\d+)\s*(?:min|minutes|m)\s+(?:of|on|studying)?\s*([^.\n]+)/i);
  if (logMatch) {
    const exec = executeAgentTool(userId, 'log_learning_session', {
      duration_minutes: Number(logMatch[1]),
      topic: logMatch[2].trim(),
      domain: /verilog|vlsi|esp32|pcb|ece/i.test(logMatch[2]) ? 'ece' : 'ai',
    });
    if (exec.action) actions.push(exec.action);
  }

  // 8. Save Contact intent
  const contactMatch = userMessage.match(/(?:add|save)\s+(?:a\s+)?contact\s+([A-Z][a-zA-Z\s]{2,40})(?:,\s*([^,\n]+))?(?:,\s*at\s+([^,\n]+))?/i);
  if (contactMatch) {
    const exec = executeAgentTool(userId, 'create_contact', {
      name: contactMatch[1].trim(),
      designation: contactMatch[2]?.trim() || '',
      company: contactMatch[3]?.trim() || '',
    });
    if (exec.action) actions.push(exec.action);
  }

  // 9. Organize unstructured info / Daily Review / Email detection
  const emailMatch = userMessage.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
  if (emailMatch && /(?:email|mail|digest|update|notify|save|organize)/i.test(userMessage)) {
    const exec = executeAgentTool(userId, 'update_profile_info', { notification_email: emailMatch[1] });
    if (exec.action) actions.push(exec.action);
  }

  const learnedMatch = userMessage.match(/(?:today\s+i\s+learned|learned\s+today|learned\s*:)\s*([^.\n]+)/i);
  const tomorrowLineMatch = userMessage.match(/(?:tomorrow\s+(?:i\s+need\s+to|priority|priorities|plan)\s*:?)\s*([^.\n]+)/i);
  if (learnedMatch || tomorrowLineMatch) {
    const exec = executeAgentTool(userId, 'save_daily_review', {
      learned_today: learnedMatch?.[1]?.trim() || '',
      tomorrow_priorities: tomorrowLineMatch ? [tomorrowLineMatch[1].trim()] : [],
    });
    if (exec.action) actions.push(exec.action);
    if (tomorrowLineMatch && !taskTrigger) {
      const tExec = executeAgentTool(userId, 'schedule_daily_tasks', {
        when: 'tomorrow',
        tasks: [{ title: tomorrowLineMatch[1].trim() }],
      });
      if (tExec.action) actions.push(tExec.action);
    }
  }

  // 10. Query live schedule & work status to answer questions accurately
  const state = executeAgentTool(userId, 'query_work_and_schedule', {}).result;

  if (actions.length > 0) {
    const lines = [
      `Done — I organized your request and saved **${actions.length} update(s)** directly into your NEXUS 2027 workspace:`,
      ``,
      ...actions.map((a) => `- **${a.label}** — ${a.detail}`),
      ``,
      `### Live Workspace Snapshot`,
      `- **Daily Focus:** ${state.dailyFocus || 'Not set yet'}`,
      `- **Pending Tasks:** ${state.pendingTasks.length} scheduled`,
      `- **Active Projects:** ${state.projects.length}`,
      `- **Daily Email Digest:** ${
        state.digestConfig.email
          ? `${state.digestConfig.email} (${state.digestConfig.morningTime} & ${state.digestConfig.eveningTime}, ${state.digestConfig.timezone})`
          : 'No notification email configured yet'
      }`,
    ];
    return { reply: lines.join('\n'), actions };
  }

  // Pure Q&A grounded in live work & schedule
  const isScheduleQuestion = /\b(schedule|today|tomorrow|task|tasks|deadline|deadlines|upcoming|status|digest|email)\b/i.test(
    lower
  );
  if (isScheduleQuestion) {
    const taskLines =
      state.pendingTasks.length > 0
        ? state.pendingTasks
            .slice(0, 8)
            .map(
              (t: any) =>
                `- **${t.title}** (${t.priority}, ~${t.estimated_minutes}m${t.due_date ? `, due ${t.due_date}` : ''})`
            )
        : ['- No pending tasks scheduled yet. Ask me: _"Schedule my daily tasks: ..."_'];

    const projectLines =
      state.projects.length > 0
        ? state.projects
            .slice(0, 5)
            .map((p: any) => `- **${p.title}** — Stage: ${p.stage} (${p.progress_pct}%${p.is_public ? ', Public' : ', Private'})`)
        : ['- No projects saved yet. Ask me: _"Create a new project called ..."_'];

    const eventLines =
      state.upcomingEvents.length > 0
        ? state.upcomingEvents.map((e: any) => `- **${e.type}:** ${e.title} (${e.date})`)
        : ['- No upcoming deadlines or interviews logged.'];

    const lines = [
      `### Your Current Work & Schedule (${state.todayDate})`,
      `- **2027 Overall Progress:** ${state.overallProgress}% · **Streak:** ${state.learningStreak}d`,
      `- **Daily Focus:** ${state.dailyFocus || 'Not set yet'}`,
      `- **Email Digests:** ${
        state.digestConfig.email
          ? `${state.digestConfig.email} at ${state.digestConfig.morningTime} & ${state.digestConfig.eveningTime} (${state.digestConfig.timezone})`
          : 'Not configured yet'
      }`,
      ``,
      `### Pending & Scheduled Tasks`,
      ...taskLines,
      ``,
      `### Projects`,
      ...projectLines,
      ``,
      `### Upcoming Deadlines & Events`,
      ...eventLines,
      ``,
      `_Tip: You can ask me to "Create a new project called ...", "Schedule my daily tasks: ...", "Log 45 min studying ...", or paste notes for me to organize and save._`,
    ];
    return { reply: lines.join('\n'), actions: [] };
  }

  // Technical / Career / Mentoring guidance using full persisted DB context
  const mentorResult = await generateMentorReply({
    userId,
    mode,
    userMessage,
    history,
  });
  return {
    reply: mentorResult.reply,
    actions: [],
  };
}
