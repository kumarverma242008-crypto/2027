import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { runAgentTurn } from '../services/aiAgent.js';
import type { MentorMode } from '../services/aiMentor.js';

const router = Router();
router.use(requireAuth);

router.post('/chat', async (req: AuthenticatedRequest, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'Message is required' });
    return;
  }

  const mode = (req.body?.mode || 'project_dev') as MentorMode;
  const db = getDb();
  const userId = req.user!.id;

  let convo = db
    .prepare(`SELECT * FROM mentor_conversations WHERE user_id = ? AND title = 'NEXUS Quick Agent' LIMIT 1`)
    .get(userId) as any;

  if (!convo) {
    const convoId = generateId();
    db.prepare(
      `INSERT INTO mentor_conversations (id, user_id, title, mode) VALUES (?, ?, 'NEXUS Quick Agent', ?)`
    ).run(convoId, userId, mode);
    convo = db.prepare(`SELECT * FROM mentor_conversations WHERE id = ?`).get(convoId);
  }

  const history = db
    .prepare(`SELECT role, content FROM mentor_messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 12`)
    .all(convo.id) as { role: 'user' | 'assistant'; content: string }[];

  const userMsgId = generateId();
  db.prepare(
    `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content) VALUES (?, ?, ?, 'user', ?)`
  ).run(userMsgId, userId, convo.id, message);

  const result = await runAgentTurn({
    userId,
    mode,
    userMessage: message,
    history,
  });

  const assistantMsgId = generateId();
  db.prepare(
    `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content, context_snapshot_json, actions_json, provider_used)
     VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)`
  ).run(
    assistantMsgId,
    userId,
    convo.id,
    result.reply,
    JSON.stringify(result.context),
    JSON.stringify(result.actions),
    result.providerUsed
  );

  db.prepare(`UPDATE mentor_conversations SET summary = ?, updated_at = datetime('now') WHERE id = ?`).run(
    message.slice(0, 120),
    convo.id
  );

  res.status(201).json({
    conversationId: convo.id,
    reply: result.reply,
    actions: result.actions,
    providerUsed: result.providerUsed,
  });
});

export default router;
