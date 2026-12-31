import { Router } from 'express';
import { dbAll, dbGet, dbRun } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import { runAgentTurn } from '../services/aiAgent.js';
import type { MentorMode } from '../services/aiMentor.js';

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
         FROM mentor_messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 50`,
        [convo.id, req.user!.id]
      )
    ).map((m) => ({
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
    if (!message) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }

    const mode = (req.body?.mode || 'project_dev') as MentorMode;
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

    const history = await dbAll<{ role: 'user' | 'assistant'; content: string }>(
      `SELECT role, content FROM mentor_messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 12`,
      [convo.id]
    );

    const userMsgId = generateId();
    await dbRun(
      `INSERT INTO mentor_messages (id, user_id, conversation_id, role, content, created_at) VALUES (?, ?, ?, 'user', ?, ?)`,
      [userMsgId, userId, convo.id, message, nowStr]
    );

    const result = await runAgentTurn({
      userId,
      mode,
      userMessage: message,
      history,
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

    await dbRun(`UPDATE mentor_conversations SET summary = ?, updated_at = ? WHERE id = ?`, [
      message.slice(0, 120),
      replyNow,
      convo.id,
    ]);

    res.status(201).json({
      conversationId: convo.id,
      reply: result.reply,
      actions: result.actions,
      providerUsed: result.providerUsed,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
