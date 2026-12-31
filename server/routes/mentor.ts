import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import {
  buildMentorContext,
  MENTOR_MODES,
  type MentorMode,
} from '../services/aiMentor.js';
import { runAgentTurn } from '../services/aiAgent.js';

const router = Router();
router.use(requireAuth);

router.get('/status', (_req, res) => {
  res.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    modes: MENTOR_MODES,
  });
});

router.get('/context', (req: AuthenticatedRequest, res) => {
  const ctx = buildMentorContext(req.user!.id);
  res.json({ context: ctx });
});

router.get('/conversations', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = q
    ? db
        .prepare(
          `SELECT DISTINCT c.* FROM mentor_conversations c
           LEFT JOIN mentor_messages m ON m.conversation_id = c.id
           WHERE c.user_id = ? AND (LOWER(c.title) LIKE ? OR LOWER(COALESCE(m.content, '')) LIKE ?)
           ORDER BY c.updated_at DESC`
        )
        .all(req.user!.id, `%${q}%`, `%${q}%`)
    : db
        .prepare('SELECT * FROM mentor_conversations WHERE user_id = ? ORDER BY updated_at DESC')
        .all(req.user!.id);
  res.json({ conversations: rows });
});

router.post('/conversations', (req: AuthenticatedRequest, res) => {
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
  const db = getDb();
  db.prepare(
    `INSERT INTO mentor_conversations (id, user_id, title, mode) VALUES (?, ?, ?, ?)`
  ).run(id, req.user!.id, parsed.data.title, parsed.data.mode);

  const created = db.prepare('SELECT * FROM mentor_conversations WHERE id = ?').get(id);
  res.status(201).json({ conversation: created });
});

router.patch('/conversations/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM mentor_conversations WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE mentor_conversations SET title = ?, mode = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
  ).run(b.title ?? existing.title, b.mode ?? existing.mode, String(req.params.id), req.user!.id);
  const updated = db.prepare('SELECT * FROM mentor_conversations WHERE id = ?').get(String(req.params.id));
  res.json({ conversation: updated });
});

router.delete('/conversations/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const r = db
    .prepare('DELETE FROM mentor_conversations WHERE id = ? AND user_id = ?')
    .run(String(req.params.id), req.user!.id);
  if (r.changes === 0) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  res.json({ ok: true });
});

router.get('/conversations/:id/messages', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const convo = db
    .prepare('SELECT * FROM mentor_conversations WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id);
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const messages = (
    db
      .prepare('SELECT * FROM mentor_messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC')
      .all(String(req.params.id), req.user!.id) as any[]
  ).map((m) => ({
    ...m,
    actions: safeJsonArray(m.actions_json),
  }));
  res.json({ conversation: convo, messages });
});

router.post('/conversations/:id/messages', async (req: AuthenticatedRequest, res) => {
  const content = String(req.body?.content || '').trim();
  if (!content) {
    res.status(400).json({ error: 'Message content is required' });
    return;
  }

  const db = getDb();
  const convo = db
    .prepare('SELECT * FROM mentor_conversations WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as any;
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  const mode = (req.body?.mode || convo.mode || 'ai_learning') as MentorMode;
  const previousMessages = db
    .prepare('SELECT role, content FROM mentor_messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 20')
    .all(String(req.params.id)) as { role: 'user' | 'assistant'; content: string }[];

  const userMsgId = generateId();
  db.prepare(
    `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content) VALUES (?, ?, ?, 'user', ?)`
  ).run(userMsgId, req.user!.id, String(req.params.id), content);

  const { reply, actions, providerUsed, context } = await runAgentTurn({
    userId: req.user!.id,
    mode,
    userMessage: content,
    history: previousMessages,
  });

  const assistantMsgId = generateId();
  db.prepare(
    `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content, context_snapshot_json, actions_json, provider_used)
     VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)`
  ).run(
    assistantMsgId,
    req.user!.id,
    String(req.params.id),
    reply,
    JSON.stringify(context),
    JSON.stringify(actions),
    providerUsed
  );

  // Auto-title if still default
  let updatedTitle = convo.title;
  if (convo.title === 'New Mentoring Session' && previousMessages.length === 0) {
    updatedTitle = content.length > 52 ? `${content.slice(0, 49)}...` : content;
  }
  const summarySnippet = content.slice(0, 120);
  db.prepare(
    `UPDATE mentor_conversations SET title = ?, mode = ?, summary = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(updatedTitle, mode, summarySnippet, String(req.params.id));

  const userMessage = db.prepare('SELECT * FROM mentor_messages WHERE id = ?').get(userMsgId) as any;
  const assistantMessage = db.prepare('SELECT * FROM mentor_messages WHERE id = ?').get(assistantMsgId) as any;
  const updatedConvo = db.prepare('SELECT * FROM mentor_conversations WHERE id = ?').get(String(req.params.id));

  res.status(201).json({
    conversation: updatedConvo,
    userMessage: { ...userMessage, actions: [] },
    assistantMessage: { ...assistantMessage, actions },
    actions,
  });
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

router.get('/conversations/:id/export', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const convo = db
    .prepare('SELECT * FROM mentor_conversations WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as any;
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const messages = db
    .prepare('SELECT role, content, provider_used, created_at FROM mentor_messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(String(req.params.id)) as any[];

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
});

export default router;
