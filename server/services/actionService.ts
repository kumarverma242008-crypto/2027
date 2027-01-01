import { dbAll, dbGet, dbRun } from '../db/database.js';
import { generateId } from '../utils/crypto.js';
import { evaluateAchievements } from './achievements.js';
import { computeUserAnalytics } from './analytics.js';
import { saveMemoryFact } from './memoryService.js';
import { fetchFreeWebResearch } from './knowledgeService.js';

export interface ExecutedAgentAction {
  tool: string;
  label: string;
  detail: string;
  route: string;
  recordId?: string;
}

export interface ToolExecutionOutcome {
  result: Record<string, any>;
  action?: ExecutedAgentAction;
  navigationRoute?: string;
  requiresConfirmation?: {
    tool: string;
    prompt: string;
    args: Record<string, any>;
  };
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function yesterdayIso(): string {
  return new Date(Date.now() - 86400000).toISOString().slice(0, 10);
}

export function tomorrowIso(): string {
  return new Date(Date.now() + 86400000).toISOString().slice(0, 10);
}

function inferDomain(topic: string): 'ai' | 'ece' | 'coding' | 'personal' {
  if (/verilog|vlsi|esp32|arduino|pcb|kicad|ece|circuit|embedded|tinyml|signals|control|analog|digital|uart|spi|i2c/i.test(topic)) {
    return 'ece';
  }
  if (/python|c\+\+|typescript|javascript|coding|dsa|algorithm|leetcode|rust|java/i.test(topic)) {
    return 'coding';
  }
  if (/communication|speaking|leadership|interview|presentation|english|networking/i.test(topic)) {
    return 'personal';
  }
  return 'ai';
}

const VALID_ROUTE_SET = new Set([
  '/',
  '/academy',
  '/ece-lab',
  '/projects',
  '/hackathons',
  '/workshops',
  '/networking',
  '/career',
  '/skills',
  '/goals',
  '/reviews',
  '/analytics',
  '/settings',
  '/mentor',
  '/emails',
  '/nexus-ai',
]);

export async function executeAgentTool(
  userId: string,
  name: string,
  args: Record<string, any>,
  options?: { confirmed?: boolean }
): Promise<ToolExecutionOutcome> {
  const nowStr = new Date().toISOString();

  switch (name) {
    case 'record_daily_activity':
    case 'log_learning_session':
    case 'record_learning_hours': {
      const topic = String(args.topic || args.subject || args.activity || '').trim().slice(0, 200);
      if (!topic) return { result: { error: 'Activity topic or subject is required' } };
      const mins = Math.max(1, Math.min(720, Number(args.duration_minutes || (args.hours ? Number(args.hours) * 60 : 30))));
      const domain = ['ai', 'ece', 'coding', 'personal'].includes(args.domain)
        ? args.domain
        : inferDomain(topic);
      const dateStr = args.date ? String(args.date).slice(0, 10) : todayIso();
      const notes = String(args.notes || '').trim().slice(0, 1000);

      // Duplicate protection (Test 8): prevent duplicate entry if identical topic+duration already logged today
      const dup = await dbGet<any>(
        `SELECT id, topic, duration_minutes, logged_at FROM learning_logs
         WHERE user_id = ? AND logged_at = ? AND LOWER(topic) = LOWER(?) AND duration_minutes = ?
         ORDER BY created_at DESC LIMIT 1`,
        [userId, dateStr, topic, mins]
      );
      if (dup) {
        return {
          result: {
            ok: true,
            duplicatePrevented: true,
            existingId: dup.id,
            topic: dup.topic,
            duration_minutes: dup.duration_minutes,
            logged_at: dup.logged_at,
          },
        };
      }

      const id = generateId();
      await dbRun(
        `INSERT INTO learning_logs (id, user_id, domain, topic, duration_minutes, notes, confidence_rating, logged_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, domain, topic, mins, notes, Number(args.confidence_rating || 4), dateStr, nowStr]
      );

      // Verify write succeeded in DB
      const verified = await dbGet<any>(`SELECT id, topic, duration_minutes, logged_at FROM learning_logs WHERE id = ?`, [id]);
      if (!verified) {
        return { result: { error: 'Database verification failed after saving learning activity' } };
      }

      // Sync daily review entry cleanly without overwriting existing notes
      const existingReview = await dbGet<{ id: string }>(
        `SELECT id FROM daily_reviews WHERE user_id = ? AND review_date = ?`,
        [userId, dateStr]
      );
      if (existingReview) {
        await dbRun(
          `UPDATE daily_reviews SET
             practised_today = CASE
               WHEN practised_today = '' THEN ?
               WHEN LOWER(practised_today) LIKE '%' || LOWER(?) || '%' THEN practised_today
               ELSE practised_today || '; ' || ?
             END,
             time_invested_minutes = time_invested_minutes + ?,
             updated_at = ?
           WHERE id = ?`,
          [topic, topic, topic, mins, nowStr, existingReview.id]
        );
      } else {
        await dbRun(
          `INSERT INTO daily_reviews (id, user_id, review_date, learned_today, practised_today, time_invested_minutes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [generateId(), userId, dateStr, topic, topic, mins, nowStr, nowStr]
        );
      }

      if (args.update_focus) {
        await dbRun(`UPDATE profiles SET daily_focus = ?, updated_at = ? WHERE user_id = ?`, [topic, nowStr, userId]);
      }

      await saveMemoryFact({
        userId,
        category: 'activity',
        memoryKey: `${dateStr}:${topic}`,
        content: `${dateStr}: Studied/practised ${topic} (${mins} min, ${domain.toUpperCase()})`,
        source: 'action_engine',
      });

      await evaluateAchievements(userId);
      const route = domain === 'ece' ? '/ece-lab' : domain === 'personal' ? '/skills' : '/academy';
      return {
        result: { ok: true, id: verified.id, topic: verified.topic, duration_minutes: mins, domain, date: dateStr },
        action: {
          tool: 'record_daily_activity',
          label: `Logged Activity: ${topic}`,
          detail: `${mins} min · ${domain.toUpperCase()} · ${dateStr}`,
          route,
          recordId: verified.id,
        },
      };
    }

    case 'update_learning_progress':
    case 'create_course': {
      const title = String(args.title || args.course_title || '').trim().slice(0, 200);
      if (!title) return { result: { error: 'Course title is required' } };
      const moduleName = String(args.module_name || args.completed_module || '').trim();

      const existing = await dbGet<any>(
        `SELECT * FROM courses WHERE user_id = ? AND LOWER(title) LIKE ? ORDER BY updated_at DESC LIMIT 1`,
        [userId, `%${title.toLowerCase()}%`]
      );

      if (existing) {
        let lessons: { id: string; title: string; completed: boolean }[] = [];
        try {
          lessons = JSON.parse(existing.lessons_json || '[]');
        } catch {
          lessons = [];
        }

        let nextPct = existing.completion_pct;
        if (moduleName) {
          const already = lessons.find((l) => l.title.toLowerCase() === moduleName.toLowerCase());
          if (!already) {
            lessons.push({ id: `mod-${Date.now()}`, title: moduleName, completed: true });
          } else {
            already.completed = true;
          }
          // Partial completion calculation: never mark whole course 100% when only a single module was completed!
          const doneCount = lessons.filter((l) => l.completed).length;
          if (lessons.length <= 1) {
            nextPct = Math.min(95, Math.max(existing.completion_pct, 25));
          } else {
            nextPct = Math.min(95, Math.round((doneCount / Math.max(lessons.length, 4)) * 100));
          }
        } else if (typeof args.completion_pct === 'number') {
          nextPct = Math.max(0, Math.min(100, args.completion_pct));
        }

        const nextStatus = nextPct >= 100 ? 'completed' : 'in_progress';
        await dbRun(
          `UPDATE courses SET completion_pct = ?, status = ?, lessons_json = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
          [nextPct, nextStatus, JSON.stringify(lessons), nowStr, existing.id, userId]
        );
        await evaluateAchievements(userId);
        return {
          result: { ok: true, id: existing.id, title: existing.title, completion_pct: nextPct, module: moduleName || undefined },
          action: {
            tool: 'update_learning_progress',
            label: `Updated Course: ${existing.title}`,
            detail: moduleName ? `Completed ${moduleName} · ${nextPct}%` : `${nextPct}% completed`,
            route: '/academy',
            recordId: existing.id,
          },
        };
      }

      const id = generateId();
      const lessons = moduleName ? [{ id: `mod-${Date.now()}`, title: moduleName, completed: true }] : [];
      const pct = moduleName ? 25 : Math.max(0, Math.min(100, Number(args.completion_pct || 0)));
      await dbRun(
        `INSERT INTO courses (id, user_id, category, title, provider, url, completion_pct, status, lessons_json, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          userId,
          String(args.category || (/agent|rag|llm|prompt|gen/i.test(title) ? 'generative_ai' : 'ai_fundamentals')),
          title,
          String(args.provider || ''),
          String(args.url || ''),
          pct,
          pct >= 100 ? 'completed' : 'in_progress',
          JSON.stringify(lessons),
          String(args.notes || ''),
          nowStr,
          nowStr,
        ]
      );
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id, title, completion_pct: pct, module: moduleName || undefined },
        action: {
          tool: 'update_learning_progress',
          label: `Tracked Course: ${title}`,
          detail: moduleName ? `${moduleName} completed · ${pct}%` : `${pct}%`,
          route: '/academy',
          recordId: id,
        },
      };
    }

    case 'create_task':
    case 'schedule_daily_tasks': {
      const when = args.when === 'tomorrow' ? 'tomorrow' : 'today';
      const defaultDate = args.due_date ? String(args.due_date).slice(0, 10) : when === 'tomorrow' ? tomorrowIso() : todayIso();
      const items = Array.isArray(args.tasks) ? args.tasks : args.title ? [{ title: args.title, description: args.description, category: args.category, priority: args.priority, estimated_minutes: args.estimated_minutes, due_date: defaultDate }] : [];
      if (items.length === 0) return { result: { error: 'No tasks provided' } };

      const created: { id: string; title: string; due_date: string }[] = [];
      for (const item of items) {
        const title = typeof item === 'string' ? item.trim() : String(item?.title || '').trim();
        if (!title) continue;
        const dueDate = typeof item === 'object' && item?.due_date ? String(item.due_date).slice(0, 10) : defaultDate;
        const existingDup = await dbGet<{ id: string }>(
          `SELECT id FROM tasks WHERE user_id = ? AND completed = 0 AND LOWER(title) = LOWER(?) AND COALESCE(due_date, '') = ? LIMIT 1`,
          [userId, title, dueDate]
        );
        if (existingDup) continue;

        const id = generateId();
        const scheduledToday = dueDate === todayIso() ? 1 : 0;
        await dbRun(
          `INSERT INTO tasks (id, user_id, title, description, category, priority, due_date, scheduled_for_today, estimated_minutes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            userId,
            title.slice(0, 200),
            typeof item === 'object' ? String(item?.description || '') : '',
            typeof item === 'object' && item?.category ? String(item.category) : 'Daily Focus',
            typeof item === 'object' && item?.priority ? String(item.priority) : 'medium',
            dueDate,
            scheduledToday,
            typeof item === 'object' && item?.estimated_minutes ? Number(item.estimated_minutes) : 45,
            nowStr,
            nowStr,
          ]
        );
        created.push({ id, title, due_date: dueDate });
      }

      if (created.length === 0) {
        return { result: { ok: true, duplicatePrevented: true, message: 'Matching task already scheduled for that date' } };
      }

      return {
        result: { ok: true, count: created.length, date: created[0].due_date, tasks: created },
        action: {
          tool: 'create_task',
          label: `Scheduled ${created.length} Task(s) (${created[0].due_date === tomorrowIso() ? 'Tomorrow' : created[0].due_date})`,
          detail: created.map((c) => c.title).join(' · '),
          route: '/goals',
        },
      };
    }

    case 'complete_task': {
      const query = String(args.title || '').trim().toLowerCase();
      if (!query) return { result: { error: 'Task title is required' } };
      const task = await dbGet<{ id: string; title: string }>(
        `SELECT id, title FROM tasks WHERE user_id = ? AND completed = 0 AND LOWER(title) LIKE ? LIMIT 1`,
        [userId, `%${query}%`]
      );
      if (!task) return { result: { error: `No pending task matching "${args.title}" found` } };

      const upd = await dbRun(`UPDATE tasks SET completed = 1, completed_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`, [
        nowStr,
        nowStr,
        task.id,
        userId,
      ]);
      if (upd.changes === 0) return { result: { error: 'Could not mark task complete' } };

      await evaluateAchievements(userId);
      return {
        result: { ok: true, id: task.id, title: task.title },
        action: {
          tool: 'complete_task',
          label: `Completed Task: ${task.title}`,
          detail: 'Verified complete in database',
          route: '/goals',
          recordId: task.id,
        },
      };
    }

    case 'update_task': {
      const query = String(args.title || args.target_title || '').trim().toLowerCase();
      if (!query) return { result: { error: 'Current task title is required' } };
      const task = await dbGet<any>(
        `SELECT * FROM tasks WHERE user_id = ? AND LOWER(title) LIKE ? ORDER BY completed ASC, updated_at DESC LIMIT 1`,
        [userId, `%${query}%`]
      );
      if (!task) return { result: { error: `No task matching "${args.title || args.target_title}" found` } };

      const nextTitle = args.new_title ? String(args.new_title).trim().slice(0, 200) : task.title;
      const nextDueDate =
        args.when === 'tomorrow'
          ? tomorrowIso()
          : args.when === 'today'
          ? todayIso()
          : args.due_date
          ? String(args.due_date).slice(0, 10)
          : task.due_date;
      const nextPriority = ['low', 'medium', 'high', 'urgent'].includes(args.priority) ? args.priority : task.priority;
      const scheduledToday = nextDueDate === todayIso() ? 1 : 0;

      await dbRun(
        `UPDATE tasks SET title = ?, due_date = ?, priority = ?, scheduled_for_today = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
        [nextTitle, nextDueDate, nextPriority, scheduledToday, nowStr, task.id, userId]
      );
      return {
        result: { ok: true, id: task.id, title: nextTitle, due_date: nextDueDate, priority: nextPriority },
        action: {
          tool: 'update_task',
          label: `Updated Task: ${nextTitle}`,
          detail: `Due: ${nextDueDate || 'unscheduled'} · Priority: ${nextPriority}`,
          route: '/goals',
          recordId: task.id,
        },
      };
    }

    case 'delete_task': {
      const query = String(args.title || '').trim().toLowerCase();
      if (!query) return { result: { error: 'Task title is required to delete' } };
      const task = await dbGet<{ id: string; title: string }>(
        `SELECT id, title FROM tasks WHERE user_id = ? AND LOWER(title) LIKE ? ORDER BY updated_at DESC LIMIT 1`,
        [userId, `%${query}%`]
      );
      if (!task) return { result: { error: `No task matching "${args.title}" found` } };

      if (!options?.confirmed) {
        return {
          result: { id: task.id, title: task.title },
          requiresConfirmation: {
            tool: 'delete_task',
            prompt: `Confirm deleting task "${task.title}"? This action cannot be undone.`,
            args: { title: task.title },
          },
        };
      }

      const del = await dbRun(`DELETE FROM tasks WHERE id = ? AND user_id = ?`, [task.id, userId]);
      if (del.changes === 0) return { result: { error: 'Could not delete task' } };
      return {
        result: { ok: true, deletedId: task.id, title: task.title },
        action: {
          tool: 'delete_task',
          label: `Deleted Task: ${task.title}`,
          detail: 'Removed from Goals & Tasks',
          route: '/goals',
          recordId: task.id,
        },
      };
    }

    case 'move_unfinished_tasks_tomorrow': {
      const pendingToday = await dbAll<{ id: string; title: string }>(
        `SELECT id, title FROM tasks WHERE user_id = ? AND completed = 0 AND (scheduled_for_today = 1 OR due_date = ?)`,
        [userId, todayIso()]
      );
      if (pendingToday.length === 0) {
        return { result: { ok: true, moved: 0, message: 'No unfinished tasks scheduled for today' } };
      }

      if (!options?.confirmed) {
        return {
          result: { pendingCount: pendingToday.length, titles: pendingToday.map((t) => t.title) },
          requiresConfirmation: {
            tool: 'move_unfinished_tasks_tomorrow',
            prompt: `Confirm moving ${pendingToday.length} unfinished task(s) (${pendingToday.map((t) => t.title).slice(0, 4).join(', ')}) to tomorrow (${tomorrowIso()})?`,
            args: {},
          },
        };
      }

      const nextDate = tomorrowIso();
      await dbRun(
        `UPDATE tasks SET scheduled_for_today = 0, due_date = ?, updated_at = ? WHERE user_id = ? AND completed = 0 AND (scheduled_for_today = 1 OR due_date = ?)`,
        [nextDate, nowStr, userId, todayIso()]
      );
      return {
        result: { ok: true, moved: pendingToday.length, date: nextDate },
        action: {
          tool: 'move_unfinished_tasks_tomorrow',
          label: `Moved ${pendingToday.length} Task(s) to Tomorrow`,
          detail: `Rescheduled to ${nextDate}`,
          route: '/goals',
        },
      };
    }

    case 'set_daily_focus': {
      const focus = String(args.focus || '').trim().slice(0, 240);
      if (!focus) return { result: { error: 'Focus text required' } };
      await dbRun(`UPDATE profiles SET daily_focus = ?, updated_at = ? WHERE user_id = ?`, [focus, nowStr, userId]);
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

    case 'create_project': {
      const title = String(args.title || '').trim().slice(0, 200);
      if (!title) return { result: { error: 'Project title is required' } };
      const existing = await dbGet<{ id: string }>(
        `SELECT id FROM projects WHERE user_id = ? AND LOWER(title) = LOWER(?) LIMIT 1`,
        [userId, title]
      );
      if (existing) {
        return { result: { ok: true, id: existing.id, duplicatePrevented: true, title } };
      }

      const id = generateId();
      const technologies = Array.isArray(args.technologies) ? args.technologies : [];
      const tags = Array.isArray(args.tags) && args.tags.length > 0 ? args.tags : ['AI'];
      const stage = args.stage || 'idea';
      const isPublic = Boolean(args.is_public);
      await dbRun(
        `INSERT INTO projects (
          id, user_id, title, problem_statement, category, description, technologies_json, tags_json,
          ai_integration, ece_integration, stage, progress_pct, is_public, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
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
          isPublic ? 1 : 0,
          nowStr,
          nowStr,
        ]
      );

      if (Array.isArray(args.milestones)) {
        for (const m of args.milestones) {
          if (typeof m === 'string' && m.trim()) {
            await dbRun(`INSERT INTO project_milestones (id, user_id, project_id, title) VALUES (?, ?, ?, ?)`, [
              generateId(),
              userId,
              id,
              m.trim(),
            ]);
          }
        }
      }

      await evaluateAchievements(userId);
      return {
        result: { ok: true, id, title, stage, is_public: isPublic },
        action: {
          tool: 'create_project',
          label: `Created Project: ${title}`,
          detail: `Stage: ${stage}${isPublic ? ' · Published' : ' · Private'}`,
          route: '/projects',
          recordId: id,
        },
      };
    }

    case 'update_project_progress': {
      const query = String(args.title || '').trim().toLowerCase();
      if (!query) return { result: { error: 'Project title is required' } };
      const project = await dbGet<any>(
        `SELECT * FROM projects WHERE user_id = ? AND LOWER(title) LIKE ? ORDER BY updated_at DESC LIMIT 1`,
        [userId, `%${query}%`]
      );
      if (!project) return { result: { error: `No project matching "${args.title}" found` } };

      const nextPct =
        typeof args.progress_pct === 'number'
          ? Math.max(0, Math.min(100, args.progress_pct))
          : project.progress_pct;
      const nextStage = args.stage ? String(args.stage) : project.stage;
      await dbRun(`UPDATE projects SET progress_pct = ?, stage = ?, updated_at = ? WHERE id = ? AND user_id = ?`, [
        nextPct,
        nextStage,
        nowStr,
        project.id,
        userId,
      ]);
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id: project.id, title: project.title, progress_pct: nextPct, stage: nextStage },
        action: {
          tool: 'update_project_progress',
          label: `Updated Project: ${project.title}`,
          detail: `Stage: ${nextStage} · ${nextPct}%`,
          route: '/projects',
          recordId: project.id,
        },
      };
    }

    case 'add_project_milestone': {
      const projTitle = String(args.project_title || '').trim().toLowerCase();
      const milestoneTitle = String(args.milestone_title || args.title || '').trim();
      if (!projTitle || !milestoneTitle) return { result: { error: 'Project title and milestone title are required' } };
      const project = await dbGet<any>(
        `SELECT id, title FROM projects WHERE user_id = ? AND LOWER(title) LIKE ? ORDER BY updated_at DESC LIMIT 1`,
        [userId, `%${projTitle}%`]
      );
      if (!project) return { result: { error: `No project matching "${args.project_title}" found` } };
      const id = generateId();
      await dbRun(
        `INSERT INTO project_milestones (id, user_id, project_id, title, due_date) VALUES (?, ?, ?, ?, ?)`,
        [id, userId, project.id, milestoneTitle, args.due_date ? String(args.due_date) : null]
      );
      return {
        result: { ok: true, id, project: project.title, milestone: milestoneTitle },
        action: {
          tool: 'add_project_milestone',
          label: `Added Milestone to ${project.title}`,
          detail: milestoneTitle,
          route: '/projects',
          recordId: id,
        },
      };
    }

    case 'update_skill_level':
    case 'upsert_skill': {
      const nameStr = String(args.name || '').trim();
      if (!nameStr) return { result: { error: 'Skill name required' } };
      const domain = ['ai', 'ece', 'personal', 'coding'].includes(args.domain) ? args.domain : inferDomain(nameStr);
      const moduleName = String(args.module || (domain === 'ece' ? 'AI + Embedded Systems' : 'AI Fundamentals'));
      const prof = Math.max(0, Math.min(100, Number(args.current_proficiency ?? 35)));
      const existing = await dbGet<{ id: string }>(
        `SELECT id FROM skills WHERE user_id = ? AND LOWER(name) = LOWER(?) LIMIT 1`,
        [userId, nameStr]
      );
      if (existing) {
        await dbRun(
          `UPDATE skills SET current_proficiency = ?, revision_status = COALESCE(NULLIF(?, ''), revision_status), gap_notes = COALESCE(NULLIF(?, ''), gap_notes), updated_at = ? WHERE id = ?`,
          [prof, String(args.revision_status || ''), String(args.gap_notes || ''), nowStr, existing.id]
        );
        return {
          result: { ok: true, id: existing.id, name: nameStr, proficiency: prof, updated: true },
          action: {
            tool: 'update_skill_level',
            label: `Updated Skill: ${nameStr}`,
            detail: `${prof}% proficiency`,
            route: domain === 'ece' ? '/ece-lab' : domain === 'personal' ? '/skills' : '/academy',
            recordId: existing.id,
          },
        };
      }
      const id = generateId();
      await dbRun(
        `INSERT INTO skills (id, user_id, domain, module, name, level, current_proficiency, is_preexisting, gap_notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, domain, moduleName, nameStr, prof >= 70 ? 'advanced' : prof >= 40 ? 'intermediate' : 'beginner', prof, args.is_preexisting ? 1 : 0, String(args.gap_notes || ''), nowStr, nowStr]
      );
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id, name: nameStr, proficiency: prof },
        action: {
          tool: 'update_skill_level',
          label: `Added Skill: ${nameStr}`,
          detail: `${domain.toUpperCase()} · ${prof}%`,
          route: domain === 'ece' ? '/ece-lab' : domain === 'personal' ? '/skills' : '/academy',
          recordId: id,
        },
      };
    }

    case 'create_goal': {
      const title = String(args.title || '').trim();
      if (!title) return { result: { error: 'Goal title required' } };
      const id = generateId();
      const milestones = Array.isArray(args.milestones)
        ? args.milestones.map((m: any, idx: number) => ({ id: `gm-${idx}-${Date.now()}`, title: String(m), completed: false }))
        : [];
      await dbRun(
        `INSERT INTO goals (id, user_id, title, description, category, timeframe, target_date, progress, status, is_flexible, milestones_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?, ?)`,
        [id, userId, title, String(args.description || ''), String(args.category || 'Technical Learning'), String(args.timeframe || 'quarterly'), args.target_date ? String(args.target_date) : null, Number(args.progress || 0), JSON.stringify(milestones), nowStr, nowStr]
      );
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id, title },
        action: {
          tool: 'create_goal',
          label: `Added Goal: ${title}`,
          detail: `${args.category || 'Technical Learning'} · ${args.timeframe || 'quarterly'}`,
          route: '/goals',
          recordId: id,
        },
      };
    }

    case 'add_hackathon':
    case 'create_hackathon': {
      const hName = String(args.name || '').trim();
      if (!hName) return { result: { error: 'Hackathon name required' } };
      const id = generateId();
      await dbRun(
        `INSERT INTO hackathons (id, user_id, name, organizer, theme, registration_deadline, problem_statement, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, hName, String(args.organizer || ''), String(args.theme || ''), args.registration_deadline ? String(args.registration_deadline) : null, String(args.problem_statement || ''), String(args.status || 'registered'), nowStr, nowStr]
      );
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id, name: hName },
        action: {
          tool: 'add_hackathon',
          label: `Added Hackathon: ${hName}`,
          detail: args.organizer || args.theme || 'Competition tracker',
          route: '/hackathons',
          recordId: id,
        },
      };
    }

    case 'update_hackathon_status': {
      const hName = String(args.name || '').trim().toLowerCase();
      if (!hName) return { result: { error: 'Hackathon name required' } };
      const existing = await dbGet<any>(
        `SELECT * FROM hackathons WHERE user_id = ? AND LOWER(name) LIKE ? ORDER BY updated_at DESC LIMIT 1`,
        [userId, `%${hName}%`]
      );
      if (!existing) return { result: { error: `No hackathon matching "${args.name}" found` } };
      const status = String(args.status || existing.status);
      await dbRun(`UPDATE hackathons SET status = ?, result = COALESCE(NULLIF(?, ''), result), updated_at = ? WHERE id = ?`, [
        status,
        String(args.result || ''),
        nowStr,
        existing.id,
      ]);
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id: existing.id, name: existing.name, status },
        action: {
          tool: 'update_hackathon_status',
          label: `Updated Hackathon: ${existing.name}`,
          detail: `Status: ${status}`,
          route: '/hackathons',
          recordId: existing.id,
        },
      };
    }

    case 'add_workshop':
    case 'create_workshop': {
      const wTitle = String(args.title || '').trim();
      if (!wTitle) return { result: { error: 'Workshop title required' } };
      const id = generateId();
      await dbRun(
        `INSERT INTO workshops (id, user_id, title, organization, proposed_date, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, wTitle, String(args.organization || ''), args.proposed_date ? String(args.proposed_date) : null, String(args.status || 'planning'), nowStr, nowStr]
      );
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id, title: wTitle },
        action: {
          tool: 'add_workshop',
          label: `Planned Workshop: ${wTitle}`,
          detail: args.organization || 'Campus / Organization TBD',
          route: '/workshops',
          recordId: id,
        },
      };
    }

    case 'update_workshop_status': {
      const wTitle = String(args.title || '').trim().toLowerCase();
      if (!wTitle) return { result: { error: 'Workshop title required' } };
      const existing = await dbGet<any>(
        `SELECT * FROM workshops WHERE user_id = ? AND LOWER(title) LIKE ? ORDER BY updated_at DESC LIMIT 1`,
        [userId, `%${wTitle}%`]
      );
      if (!existing) return { result: { error: `No workshop matching "${args.title}" found` } };
      const status = String(args.status || existing.status);
      const attendance = typeof args.attendance_count === 'number' ? args.attendance_count : existing.attendance_count;
      await dbRun(`UPDATE workshops SET status = ?, attendance_count = ?, updated_at = ? WHERE id = ?`, [
        status,
        attendance,
        nowStr,
        existing.id,
      ]);
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id: existing.id, title: existing.title, status, attendance_count: attendance },
        action: {
          tool: 'update_workshop_status',
          label: `Updated Workshop: ${existing.title}`,
          detail: `Status: ${status}`,
          route: '/workshops',
          recordId: existing.id,
        },
      };
    }

    case 'add_professional_connection':
    case 'create_contact': {
      const cName = String(args.name || '').trim();
      if (!cName) return { result: { error: 'Contact name required' } };
      const id = generateId();
      await dbRun(
        `INSERT INTO contacts (id, user_id, name, designation, company, role_type, stage, follow_up_date, how_connected, personal_notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, cName, String(args.designation || ''), String(args.company || ''), String(args.role_type || 'industry_pro'), String(args.stage || 'identified'), args.follow_up_date ? String(args.follow_up_date) : null, String(args.how_connected || ''), String(args.personal_notes || ''), nowStr, nowStr]
      );
      await evaluateAchievements(userId);
      return {
        result: { ok: true, id, name: cName },
        action: {
          tool: 'add_professional_connection',
          label: `Saved Contact: ${cName}`,
          detail: [args.designation, args.company].filter(Boolean).join(' @ ') || 'Networking',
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
      await dbRun(
        `INSERT INTO career_applications (id, user_id, company, job_title, opportunity_type, domain, status, deadline, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, company, jobTitle, String(args.opportunity_type || 'internship'), String(args.domain || 'AI Development'), String(args.status || 'interested'), args.deadline ? String(args.deadline) : null, String(args.notes || ''), nowStr, nowStr]
      );
      await evaluateAchievements(userId);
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

    case 'save_daily_review': {
      const dateStr = args.review_date ? String(args.review_date) : todayIso();
      const existing = await dbGet<{ id: string }>(
        `SELECT id FROM daily_reviews WHERE user_id = ? AND review_date = ?`,
        [userId, dateStr]
      );
      const priorities = Array.isArray(args.tomorrow_priorities) ? args.tomorrow_priorities : [];
      if (existing) {
        await dbRun(
          `UPDATE daily_reviews SET
            learned_today = COALESCE(NULLIF(?, ''), learned_today),
            practised_today = COALESCE(NULLIF(?, ''), practised_today),
            problems_faced = COALESCE(NULLIF(?, ''), problems_faced),
            observations = COALESCE(NULLIF(?, ''), observations),
            tomorrow_priorities_json = CASE WHEN ? != '[]' THEN ? ELSE tomorrow_priorities_json END,
            updated_at = ?
           WHERE id = ?`,
          [String(args.learned_today || ''), String(args.practised_today || ''), String(args.problems_faced || ''), String(args.observations || ''), JSON.stringify(priorities), JSON.stringify(priorities), nowStr, existing.id]
        );
      } else {
        await dbRun(
          `INSERT INTO daily_reviews (id, user_id, review_date, learned_today, practised_today, problems_faced, observations, tomorrow_priorities_json, time_invested_minutes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [generateId(), userId, dateStr, String(args.learned_today || ''), String(args.practised_today || ''), String(args.problems_faced || ''), String(args.observations || ''), JSON.stringify(priorities), Number(args.time_invested_minutes || 60), nowStr, nowStr]
        );
      }
      await evaluateAchievements(userId);
      return {
        result: { ok: true, review_date: dateStr },
        action: {
          tool: 'save_daily_review',
          label: `Saved Daily Review (${dateStr})`,
          detail: String(args.learned_today || args.practised_today || args.observations || 'Daily reflection stored'),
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
        await dbRun(`UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?`, [args.full_name.trim(), nowStr, userId]);
      }
      if (updates.length > 0) {
        updates.push('updated_at = ?');
        values.push(nowStr, userId);
        await dbRun(`UPDATE profiles SET ${updates.join(', ')} WHERE user_id = ?`, values);
      }
      return {
        result: { ok: true, updated_fields: updates.length },
        action: {
          tool: 'update_profile_info',
          label: 'Updated Profile & Settings',
          detail: 'Saved your personal details',
          route: '/settings',
        },
      };
    }

    case 'save_memory_fact': {
      const category = ['profile', 'activity', 'conversation'].includes(args.category) ? args.category : 'profile';
      const content = String(args.content || '').trim();
      if (!content) return { result: { error: 'Memory content required' } };
      const saved = await saveMemoryFact({ userId, category, memoryKey: args.memory_key, content, source: 'nexus_ai', pinned: Boolean(args.pinned) });
      return {
        result: { ok: true, memory: saved },
        action: {
          tool: 'save_memory_fact',
          label: 'Saved to NEXUS Memory',
          detail: content.slice(0, 80),
          route: '/nexus-ai',
          recordId: saved?.id,
        },
      };
    }

    // --- QUERY & ANALYTICS TOOLS ---
    case 'retrieve_daily_progress': {
      const dateStr = args.date ? String(args.date).slice(0, 10) : todayIso();
      const [logs, tasksDone, tasksPending, review] = await Promise.all([
        dbAll<any>(`SELECT topic, domain, duration_minutes, notes FROM learning_logs WHERE user_id = ? AND logged_at = ? ORDER BY created_at DESC`, [userId, dateStr]),
        dbAll<any>(`SELECT title, category FROM tasks WHERE user_id = ? AND completed = 1 AND SUBSTR(CAST(completed_at AS TEXT), 1, 10) = ?`, [userId, dateStr]),
        dbAll<any>(`SELECT title, priority, due_date FROM tasks WHERE user_id = ? AND completed = 0 AND (scheduled_for_today = 1 OR due_date = ?)`, [userId, dateStr]),
        dbGet<any>(`SELECT learned_today, practised_today, time_invested_minutes FROM daily_reviews WHERE user_id = ? AND review_date = ?`, [userId, dateStr]),
      ]);
      const totalMinutes = logs.reduce((s, l) => s + (Number(l.duration_minutes) || 0), 0);
      return {
        result: {
          date: dateStr,
          learningMinutes: totalMinutes,
          learningHours: Number((totalMinutes / 60).toFixed(2)),
          learningLogs: logs,
          completedTasks: tasksDone,
          remainingTasks: tasksPending,
          dailyReview: review || null,
        },
      };
    }

    case 'retrieve_weekly_progress': {
      const start = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
      const end = todayIso();
      const [logs, tasksDone] = await Promise.all([
        dbAll<any>(`SELECT topic, domain, duration_minutes, logged_at FROM learning_logs WHERE user_id = ? AND logged_at >= ? AND logged_at <= ? ORDER BY logged_at DESC`, [userId, start, end]),
        dbAll<any>(`SELECT title FROM tasks WHERE user_id = ? AND completed = 1 AND SUBSTR(CAST(completed_at AS TEXT), 1, 10) >= ?`, [userId, start]),
      ]);
      const totalMinutes = logs.reduce((s, l) => s + (Number(l.duration_minutes) || 0), 0);
      const byDomain: Record<string, number> = {};
      for (const l of logs) {
        byDomain[l.domain] = (byDomain[l.domain] || 0) + (Number(l.duration_minutes) || 0);
      }
      return {
        result: {
          startDate: start,
          endDate: end,
          totalMinutes,
          totalHours: Number((totalMinutes / 60).toFixed(2)),
          sessionsCount: logs.length,
          minutesByDomain: byDomain,
          completedTasksCount: tasksDone.length,
          logs: logs.slice(0, 15),
        },
      };
    }

    case 'retrieve_monthly_progress': {
      const now = new Date();
      let year = now.getUTCFullYear();
      let month = now.getUTCMonth() + 1;
      const monthQuery = String(args.month_name || args.month_key || '').trim().toLowerCase();
      const monthNames = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
      const mIdx = monthNames.findIndex((m) => monthQuery.includes(m) || monthQuery.includes(m.slice(0, 3)));
      if (mIdx >= 0) month = mIdx + 1;
      else if (/^\d{4}-\d{2}$/.test(monthQuery)) {
        year = Number(monthQuery.slice(0, 4));
        month = Number(monthQuery.slice(5, 7));
      }
      const monthKey = `${year}-${String(month).padStart(2, '0')}`;
      const prevDate = new Date(Date.UTC(year, month - 2, 1));
      const prevKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;

      const [currLogs, prevLogs, currTasks, prevTasks] = await Promise.all([
        dbAll<any>(`SELECT duration_minutes, domain FROM learning_logs WHERE user_id = ? AND logged_at LIKE ?`, [userId, `${monthKey}%`]),
        dbAll<any>(`SELECT duration_minutes, domain FROM learning_logs WHERE user_id = ? AND logged_at LIKE ?`, [userId, `${prevKey}%`]),
        dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND completed = 1 AND SUBSTR(CAST(completed_at AS TEXT), 1, 7) = ?`, [userId, monthKey]),
        dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND completed = 1 AND SUBSTR(CAST(completed_at AS TEXT), 1, 7) = ?`, [userId, prevKey]),
      ]);

      const currMins = currLogs.reduce((a, b) => a + (Number(b.duration_minutes) || 0), 0);
      const prevMins = prevLogs.reduce((a, b) => a + (Number(b.duration_minutes) || 0), 0);

      return {
        result: {
          monthKey,
          learningHours: Number((currMins / 60).toFixed(2)),
          sessionsCount: currLogs.length,
          tasksCompleted: Number(currTasks?.c || 0),
          previousMonth: {
            monthKey: prevKey,
            learningHours: Number((prevMins / 60).toFixed(2)),
            sessionsCount: prevLogs.length,
            tasksCompleted: Number(prevTasks?.c || 0),
          },
          deltaHours: Number(((currMins - prevMins) / 60).toFixed(2)),
        },
      };
    }

    case 'retrieve_project_details':
    case 'retrieve_learning_history':
    case 'retrieve_dashboard_statistics':
    case 'query_work_and_schedule': {
      const [analytics, profile, pendingTasks, incompleteGoals, projects, weakEceSkills, recentLogs, courses, hackathons] = await Promise.all([
        computeUserAnalytics(userId),
        dbGet<any>(`SELECT * FROM profiles WHERE user_id = ?`, [userId]),
        dbAll<any>(
          `SELECT id, title, category, priority, due_date, scheduled_for_today, estimated_minutes FROM tasks WHERE user_id = ? AND completed = 0 ORDER BY scheduled_for_today DESC, created_at DESC LIMIT 15`,
          [userId]
        ),
        dbAll<any>(`SELECT id, title, category, timeframe, progress FROM goals WHERE user_id = ? AND status != 'completed' ORDER BY updated_at DESC LIMIT 10`, [userId]),
        dbAll<any>(`SELECT id, title, stage, progress_pct, is_public FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10`, [userId]),
        dbAll<any>(`SELECT id, name, module, current_proficiency, gap_notes, revision_status FROM skills WHERE user_id = ? AND domain = 'ece' AND (current_proficiency < 60 OR gap_notes != '') ORDER BY current_proficiency ASC LIMIT 10`, [userId]),
        dbAll<any>(`SELECT topic, domain, duration_minutes, logged_at FROM learning_logs WHERE user_id = ? ORDER BY logged_at DESC, created_at DESC LIMIT 15`, [userId]),
        dbAll<any>(`SELECT title, category, completion_pct, status FROM courses WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10`, [userId]),
        dbAll<any>(`SELECT name, status, registration_deadline FROM hackathons WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10`, [userId]),
      ]);
      return {
        result: {
          todayDate: todayIso(),
          dailyFocus: profile?.daily_focus || '',
          overallProgress: analytics.overallProgress,
          learningStreak: analytics.learningStreak,
          totalLearningHours: analytics.totalLearningHours,
          weekLearningHours: analytics.weekLearningHours,
          pendingTasks,
          incompleteGoals,
          projects,
          weakEceSkills,
          recentLogs,
          courses,
          hackathons,
          hackathonSummary: analytics.hackathonSummary,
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

    case 'add_achievement': {
      const title = String(args.title || '').trim().slice(0, 180);
      const description = String(args.description || 'Verified milestone recorded via NEXUS AI').trim().slice(0, 500);
      if (!title) return { result: { error: 'Achievement title is required' } };
      const badgeKey = `custom_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48)}`;
      const existing = await dbGet<{ id: string }>(
        `SELECT id FROM achievements WHERE user_id = ? AND (badge_key = ? OR LOWER(title) = LOWER(?)) LIMIT 1`,
        [userId, badgeKey, title]
      );
      if (existing) {
        return { result: { ok: true, duplicatePrevented: true, id: existing.id, title } };
      }
      const id = generateId();
      await dbRun(
        `INSERT INTO achievements (id, user_id, badge_key, title, description, category, criteria_met, earned_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, badgeKey, title, description, String(args.category || 'milestone'), 'User milestone confirmed', nowStr]
      );
      return {
        result: { ok: true, id, title },
        action: {
          tool: 'add_achievement',
          label: `Recorded Achievement: ${title}`,
          detail: description.slice(0, 80),
          route: '/analytics',
          recordId: id,
        },
      };
    }

    case 'retrieve_career_progress': {
      const [applications, contacts, profile] = await Promise.all([
        dbAll<any>(
          `SELECT company, job_title, opportunity_type, domain, status, application_date, deadline, interview_date FROM career_applications WHERE user_id = ? ORDER BY updated_at DESC LIMIT 15`,
          [userId]
        ),
        dbAll<any>(
          `SELECT name, designation, company, stage, follow_up_date FROM contacts WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10`,
          [userId]
        ),
        dbGet<any>(`SELECT career_vision, resume_version, linkedin_url FROM profiles WHERE user_id = ?`, [userId]),
      ]);
      return {
        result: {
          careerVision: profile?.career_vision || '',
          resumeVersion: profile?.resume_version || '',
          applicationsCount: applications.length,
          applications,
          contactsCount: contacts.length,
          contacts,
        },
      };
    }

    case 'web_research': {
      const query = String(args.query || '').trim();
      if (!query) return { result: { error: 'Search query is required' } };
      const research = await fetchFreeWebResearch(query);
      return { result: research };
    }

    case 'navigate_to_dashboard': {
      const targetRoute = String(args.route || '/').trim();
      const label = String(args.label || targetRoute);
      if (!VALID_ROUTE_SET.has(targetRoute)) {
        return { result: { error: `Route "${targetRoute}" is not a valid NEXUS 2027 route` } };
      }
      return {
        result: { ok: true, navigatedTo: targetRoute, label },
        navigationRoute: targetRoute,
        action: {
          tool: 'navigate_to_dashboard',
          label: `Opened ${label}`,
          detail: `Navigated to ${targetRoute}`,
          route: targetRoute,
        },
      };
    }

    default:
      return { result: { error: `Unknown tool: ${name}` } };
  }
}
