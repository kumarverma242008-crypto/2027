import { Router } from 'express';
import { z } from 'zod';
import { dbAll, dbGet, dbRun } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { runAgentTurn } from '../services/aiAgent.js';
import { computeUserAnalytics } from '../services/analytics.js';
import {
  clearQuickAgentHistory,
  deleteMemoryItem,
  getProactiveInsights,
  listMemoryItems,
  retrieveRelevantMemory,
  saveMemoryFact,
  updateMemoryItem,
  type MemoryCategory,
} from '../services/memoryService.js';
import { resolveFreeGeminiKey, resolveFreeGroqKey, type MentorMode } from '../services/aiMentor.js';

const router = Router();
router.use(requireAuth);

function safeJsonArray(val: unknown): any[] {
  if (typeof val !== 'string') return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

router.get('/hub', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const [analytics, profile, suggestions, recentMsgs] = await Promise.all([
      computeUserAnalytics(userId),
      dbGet<any>(`SELECT daily_focus, mission_note, preferred_language, proactive_suggestions_enabled FROM profiles WHERE user_id = ?`, [userId]),
      getProactiveInsights(userId),
      dbAll<any>(
        `SELECT actions_json, created_at FROM mentor_messages
         WHERE user_id = ? AND role = 'assistant' AND actions_json != '[]'
         ORDER BY created_at DESC LIMIT 6`,
        [userId]
      ),
    ]);

    const aiDomain = analytics.domains.find((d) => d.key === 'ai_knowledge');
    const eceDomain = analytics.domains.find((d) => d.key === 'ece_skills');
    const recentActions = recentMsgs.flatMap((m) => safeJsonArray(m.actions_json)).slice(0, 8);

    res.json({
      geminiConfigured: Boolean(resolveFreeGeminiKey() || resolveFreeGroqKey()),
      preferredLanguage: profile?.preferred_language || 'auto',
      proactiveSuggestionsEnabled: profile?.proactive_suggestions_enabled !== 0,
      dailyFocus: profile?.daily_focus || '',
      missionNote: profile?.mission_note || 'Learn → Build → Connect → Innovate → Achieve',
      stats: {
        overallProgress: analytics.overallProgress,
        aiLearningPct: aiDomain?.score || 0,
        eceSkillsPct: eceDomain?.score || 0,
        weekLearningHours: analytics.weekLearningHours,
        totalLearningHours: analytics.totalLearningHours,
        learningStreak: analytics.learningStreak,
        projectsTotal: analytics.projectsSummary.total,
        projectsActive: analytics.projectsSummary.active,
        hackathonsTotal: analytics.hackathonSummary.total,
        goalsTotal: analytics.goalsSummary.total,
        goalsCompleted: analytics.goalsSummary.completed,
        todayTasks: analytics.tasksSummary.todayTasks,
      },
      proactiveSuggestions: suggestions,
      recentActions,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/history', async (req: AuthenticatedRequest, res, next) => {
  try {
    const convo = await dbGet<any>(
      `SELECT * FROM mentor_conversations WHERE user_id = ? AND title = 'NEXUS Quick Agent' LIMIT 1`,
      [req.user!.id]
    );
    if (!convo) {
      res.json({ conversationId: null, messages: [] });
      return;
    }
    const messages = (
      await dbAll<any>(
        `SELECT id, role, content, actions_json, provider_used, created_at
         FROM mentor_messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 60`,
        [convo.id, req.user!.id]
      )
    )
      .reverse()
      .map((m) => ({
      ...m,
      actions: safeJsonArray(m.actions_json),
    }));
    res.json({ conversationId: convo.id, messages });
  } catch (err) {
    next(err);
  }
});

router.post('/chat', async (req: AuthenticatedRequest, res, next) => {
  try {
    const message = String(req.body?.message || '').trim();
    const confirmedAction = req.body?.confirmedAction;
    if (!message && !confirmedAction?.tool) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }

    const mode = (req.body?.mode || 'project_dev') as MentorMode;
    const preferredLanguage = typeof req.body?.language === 'string' ? req.body.language : undefined;
    const userId = req.user!.id;
    const nowStr = new Date().toISOString();

    let convo = await dbGet<any>(
      `SELECT * FROM mentor_conversations WHERE user_id = ? AND title = 'NEXUS Quick Agent' LIMIT 1`,
      [userId]
    );

    if (!convo) {
      const convoId = generateId();
      await dbRun(
        `INSERT INTO mentor_conversations (id, user_id, title, mode, created_at, updated_at) VALUES (?, ?, 'NEXUS Quick Agent', ?, ?, ?)`,
        [convoId, userId, mode, nowStr, nowStr]
      );
      convo = await dbGet<any>(`SELECT * FROM mentor_conversations WHERE id = ?`, [convoId]);
    }

    const history = (
      await dbAll<{ role: 'user' | 'assistant'; content: string }>(
        `SELECT role, content FROM mentor_messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 14`,
        [convo.id]
      )
    ).reverse();

    const userTextToStore = message || `Confirmed: ${confirmedAction.tool}`;
    const userMsgId = generateId();
    await dbRun(
      `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content, created_at) VALUES (?, ?, ?, 'user', ?, ?)`,
      [userMsgId, userId, convo.id, userTextToStore, nowStr]
    );

    const result = await runAgentTurn({
      userId,
      mode,
      userMessage: userTextToStore,
      preferredLanguage,
      history,
      confirmedAction,
    });

    const assistantMsgId = generateId();
    const replyNow = new Date().toISOString();
    await dbRun(
      `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content, context_snapshot_json, actions_json, provider_used, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?)`,
      [
        assistantMsgId,
        userId,
        convo.id,
        result.reply,
        JSON.stringify(result.context),
        JSON.stringify(result.actions),
        result.providerUsed,
        replyNow,
      ]
    );

    const convoTitle = convo.title && convo.title !== 'NEXUS Quick Agent' ? convo.title : 'NEXUS Quick Agent';
    const topicSummary = `${result.intentCategory}: ${userTextToStore.slice(0, 90)}${
      result.actions.length > 0 ? ` [${result.actions.map((a) => a.label).slice(0, 2).join(', ')}]` : ''
    }`;
    await dbRun(`UPDATE mentor_conversations SET title = ?, summary = ?, updated_at = ? WHERE id = ?`, [
      convoTitle,
      topicSummary.slice(0, 180),
      replyNow,
      convo.id,
    ]);

    res.status(201).json({
      conversationId: convo.id,
      reply: result.reply,
      language: result.language,
      intentCategory: result.intentCategory,
      actions: result.actions,
      navigationRoute: result.navigationRoute,
      requiresConfirmation: result.requiresConfirmation,
      proactiveSuggestions: result.proactiveSuggestions,
      memoryUsed: result.memoryUsed,
      providerUsed: result.providerUsed,
      fallbackNotice: result.fallbackNotice,
    });
  } catch (err) {
    next(err);
  }
});

// --- MEMORY MANAGEMENT ---
router.get('/memory', async (req: AuthenticatedRequest, res, next) => {
  try {
    const category = req.query.category as MemoryCategory | undefined;
    const [items, bundle] = await Promise.all([
      listMemoryItems(req.user!.id, category),
      retrieveRelevantMemory(req.user!.id, ''),
    ]);
    res.json({
      items,
      structuredSummary: {
        profile: bundle.profileMemory.profile,
        goalsCount: bundle.profileMemory.goals.length,
        skillsCount: bundle.profileMemory.skills.length,
        weaknessesCount: bundle.profileMemory.weaknessesAndGaps.length,
        coursesCount: bundle.profileMemory.courses.length,
        projectsCount: bundle.profileMemory.projects.length,
        conversationsCount: bundle.recentConversations.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/memory', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      category: z.enum(['profile', 'activity', 'conversation']).default('profile'),
      content: z.string().min(2).max(600),
      memory_key: z.string().max(100).optional(),
      pinned: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid memory item' });
      return;
    }
    const item = await saveMemoryFact({
      userId: req.user!.id,
      category: parsed.data.category,
      memoryKey: parsed.data.memory_key,
      content: parsed.data.content,
      source: 'manual',
      pinned: parsed.data.pinned,
    });
    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});

router.patch('/memory/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      category: z.enum(['profile', 'activity', 'conversation']).optional(),
      content: z.string().min(2).max(600).optional(),
      pinned: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid memory update' });
      return;
    }
    const item = await updateMemoryItem(req.user!.id, String(req.params.id), parsed.data);
    if (!item) {
      res.status(404).json({ error: 'Memory item not found' });
      return;
    }
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

router.delete('/memory/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const ok = await deleteMemoryItem(req.user!.id, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Memory item not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/history', async (req: AuthenticatedRequest, res, next) => {
  try {
    const deletedCount = await clearQuickAgentHistory(req.user!.id);
    res.json({ ok: true, deletedCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/preferences', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      preferredLanguage: z.enum(['auto', 'en', 'te', 'te-en']).optional(),
      proactiveSuggestionsEnabled: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid preferences' });
      return;
    }

    const updates: string[] = [];
    const values: any[] = [];
    if (parsed.data.preferredLanguage) {
      updates.push('preferred_language = ?');
      values.push(parsed.data.preferredLanguage);
    }
    if (typeof parsed.data.proactiveSuggestionsEnabled === 'boolean') {
      updates.push('proactive_suggestions_enabled = ?');
      values.push(parsed.data.proactiveSuggestionsEnabled ? 1 : 0);
    }
    if (updates.length > 0) {
      updates.push('updated_at = ?');
      values.push(new Date().toISOString(), req.user!.id);
      await dbRun(`UPDATE profiles SET ${updates.join(', ')} WHERE user_id = ?`, values);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
