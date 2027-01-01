import { Router } from 'express';
import { z } from 'zod';
import { dbAll, dbGet, dbRun } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { buildMentorContext, MENTOR_MODES, type MentorMode } from '../services/aiMentor.js';
import { runAgentTurn } from '../services/aiAgent.js';

const router = Router();
router.use(requireAuth);

router.get('/status', (_req, res) => {
  res.json({
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY?.trim() ||
        process.env.GROQ_API_KEY?.trim() ||
        process.env.AI_GATEWAY_API_KEY?.trim()
    ),
    model:
      process.env.GEMINI_MODEL?.trim() ||
      (process.env.GROQ_API_KEY?.trim() ? process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile' : '') ||
      process.env.AI_GATEWAY_MODEL?.trim() ||
      'gemini-3.8-flash',
    modes: MENTOR_MODES,
  });
});

router.get('/context', async (req: AuthenticatedRequest, res, next) => {
  try {
    const ctx = await buildMentorContext(req.user!.id);
    res.json({ context: ctx });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations', async (req: AuthenticatedRequest, res, next) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const rows = q
      ? await dbAll(
          `SELECT DISTINCT c.* FROM mentor_conversations c
           LEFT JOIN mentor_messages m ON m.conversation_id = c.id
           WHERE c.user_id = ? AND (LOWER(c.title) LIKE ? OR LOWER(COALESCE(m.content, '')) LIKE ?)
           ORDER BY c.updated_at DESC`,
          [req.user!.id, `%${q}%`, `%${q}%`]
        )
      : await dbAll('SELECT * FROM mentor_conversations WHERE user_id = ? ORDER BY updated_at DESC', [req.user!.id]);
    res.json({ conversations: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(1).max(160).optional().default('New Mentoring Session'),
      mode: z
        .enum(['ai_learning', 'ece_technical', 'project_dev', 'career_industry', 'accountability'])
        .optional()
        .default('ai_learning'),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation parameters' });
      return;
    }

    const id = generateId();
    await dbRun(`INSERT INTO mentor_conversations (id, user_id, title, mode) VALUES (?, ?, ?, ?)`, [
      id,
      req.user!.id,
      parsed.data.title,
      parsed.data.mode,
    ]);

    const created = await dbGet('SELECT * FROM mentor_conversations WHERE id = ?', [id]);
    res.status(201).json({ conversation: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/conversations/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>('SELECT * FROM mentor_conversations WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    const b = req.body || {};
    await dbRun(
      `UPDATE mentor_conversations SET title = ?, mode = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
      [b.title ?? existing.title, b.mode ?? existing.mode, String(req.params.id), req.user!.id]
    );
    const updated = await dbGet('SELECT * FROM mentor_conversations WHERE id = ?', [String(req.params.id)]);
    res.json({ conversation: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/conversations/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun('DELETE FROM mentor_conversations WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id/messages', async (req: AuthenticatedRequest, res, next) => {
  try {
    const convo = await dbGet('SELECT * FROM mentor_conversations WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!convo) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    const messages = (
      await dbAll<any>('SELECT * FROM mentor_messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC', [
        String(req.params.id),
        req.user!.id,
      ])
    ).map((m) => ({
      ...m,
      actions: safeJsonArray(m.actions_json),
    }));
    res.json({ conversation: convo, messages });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations/:id/messages', async (req: AuthenticatedRequest, res, next) => {
  try {
    const content = String(req.body?.content || '').trim();
    if (!content) {
      res.status(400).json({ error: 'Message content is required' });
      return;
    }

    const convo = await dbGet<any>('SELECT * FROM mentor_conversations WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!convo) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    const mode = (req.body?.mode || convo.mode || 'ai_learning') as MentorMode;
    const previousMessages = (
      await dbAll<{ role: 'user' | 'assistant'; content: string }>(
        'SELECT role, content FROM mentor_messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 20',
        [String(req.params.id)]
      )
    ).reverse();

    const userMsgId = generateId();
    await dbRun(
      `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content) VALUES (?, ?, ?, 'user', ?)`,
      [userMsgId, req.user!.id, String(req.params.id), content]
    );

    const { reply, actions, providerUsed, context } = await runAgentTurn({
      userId: req.user!.id,
      mode,
      userMessage: content,
      history: previousMessages,
    });

    const assistantMsgId = generateId();
    await dbRun(
      `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content, context_snapshot_json, actions_json, provider_used)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)`,
      [
        assistantMsgId,
        req.user!.id,
        String(req.params.id),
        reply,
        JSON.stringify(context),
        JSON.stringify(actions),
        providerUsed,
      ]
    );

    let updatedTitle = convo.title;
    if (convo.title === 'New Mentoring Session' && previousMessages.length === 0) {
      updatedTitle = content.length > 52 ? `${content.slice(0, 49)}...` : content;
    }
    const summarySnippet = content.slice(0, 120);
    await dbRun(
      `UPDATE mentor_conversations SET title = ?, mode = ?, summary = ?, updated_at = datetime('now') WHERE id = ?`,
      [updatedTitle, mode, summarySnippet, String(req.params.id)]
    );

    const [userMessage, assistantMessage, updatedConvo] = await Promise.all([
      dbGet<any>('SELECT * FROM mentor_messages WHERE id = ?', [userMsgId]),
      dbGet<any>('SELECT * FROM mentor_messages WHERE id = ?', [assistantMsgId]),
      dbGet('SELECT * FROM mentor_conversations WHERE id = ?', [String(req.params.id)]),
    ]);

    res.status(201).json({
      conversation: updatedConvo,
      userMessage: { ...userMessage, actions: [] },
      assistantMessage: { ...assistantMessage, actions },
      actions,
    });
  } catch (err) {
    next(err);
  }
});

function safeJsonArray(val: unknown): any[] {
  if (typeof val !== 'string') return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

router.get('/conversations/:id/export', async (req: AuthenticatedRequest, res, next) => {
  try {
    const convo = await dbGet<any>('SELECT * FROM mentor_conversations WHERE id = ? AND user_id = ?', [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!convo) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    const messages = await dbAll<any>(
      'SELECT role, content, provider_used, created_at FROM mentor_messages WHERE conversation_id = ? ORDER BY created_at ASC',
      [String(req.params.id)]
    );

    const format = String(req.query.format || 'markdown');
    if (format === 'json') {
      res.json({ conversation: convo, messages });
      return;
    }

    const md = [
      `# NEXUS 2027 — AI Mentor Transcript`,
      `**Title:** ${convo.title}`,
      `**Mode:** ${convo.mode}`,
      `**Exported:** ${new Date().toISOString()}`,
      `---`,
      ...messages.map(
        (m) => `### ${m.role === 'user' ? 'You' : 'NEXUS AI Mentor'} (${m.created_at})\n\n${m.content}\n`
      ),
    ].join('\n\n');

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.send(md);
  } catch (err) {
    next(err);
  }
});

export default router;
