import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { dbAll, dbGet, dbRun } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { generateId } from '../utils/crypto.js';
import {
  EMAIL_STYLE_META,
  generateProfessionalEmail,
  type EmailAiAction,
  type EmailStyle,
} from '../services/aiEmailService.js';
import {
  getEmailProviderStatus,
  sendViaFreeEmailProvider,
  syncResendMessageStatus,
  wrapEmailBodyHtml,
} from '../services/emailProviderService.js';
import {
  getOrCreateAutomationSettings,
  runEmailAutomationCycle,
  scheduleCustomEmail,
  seedDefaultEmailTemplates,
  sendImmediateEmail,
  updateAutomationSettings,
} from '../services/emailAutomationService.js';

const router = Router();
router.use(requireAuth);

router.get('/hub', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    await seedDefaultEmailTemplates(userId);
    const [settings, drafts, scheduled, templates, digestLogs] = await Promise.all([
      getOrCreateAutomationSettings(userId),
      dbAll<any>(`SELECT * FROM email_drafts WHERE user_id = ? ORDER BY updated_at DESC LIMIT 40`, [userId]),
      dbAll<any>(`SELECT * FROM scheduled_emails WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`, [userId]),
      dbAll<any>(`SELECT * FROM email_templates WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC LIMIT 30`, [userId]),
      dbAll<any>(
        `SELECT id, digest_type, recipient_email, subject, status, provider, provider_message_id, error_message, sent_for_date, created_at
         FROM email_digest_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
        [userId]
      ),
    ]);

    res.json({
      providerStatus: getEmailProviderStatus(),
      styles: EMAIL_STYLE_META,
      settings,
      drafts,
      scheduled,
      templates,
      digestLogs,
    });
  } catch (err) {
    next(err);
  }
});

const updateSettingsHandler = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      recipient_email: z.string().max(254).optional(),
      timezone: z.string().max(80).optional(),
      reminder_frequency: z.enum(['daily', 'smart_digest', 'weekly_only']).optional(),
      reminder_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      lead_days: z.number().int().min(1).max(14).optional(),
      deadlines_enabled: z.boolean().optional(),
      tasks_milestones_enabled: z.boolean().optional(),
      goals_events_enabled: z.boolean().optional(),
      missed_activity_enabled: z.boolean().optional(),
      weekly_report_enabled: z.boolean().optional(),
      monthly_report_enabled: z.boolean().optional(),
      weekly_report_day: z.number().int().min(0).max(6).optional(),
      monthly_report_day: z.number().int().min(1).max(28).optional(),
      unsubscribed_all: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid automation settings' });
      return;
    }

    if (parsed.data.recipient_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parsed.data.recipient_email.trim())) {
      res.status(400).json({ error: 'Please provide a valid recipient email address.' });
      return;
    }

    const updated = await updateAutomationSettings(req.user!.id, parsed.data);
    res.json({ settings: updated });
  } catch (err) {
    next(err);
  }
};

router.put('/settings', updateSettingsHandler);
router.patch('/settings', updateSettingsHandler);

router.post('/generate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      instruction: z.string().max(1500).optional(),
      recipientEmail: z.string().max(254).optional(),
      recipientName: z.string().max(120).optional(),
      style: z
        .enum([
          'formal_professional',
          'friendly_professional',
          'academic',
          'corporate',
          'follow_up',
          'request_permission',
          'thank_you',
          'application_internship',
          'custom',
        ])
        .optional()
        .default('formal_professional'),
      action: z.enum(['generate', 'regenerate', 'improve', 'shorten', 'change_tone']).optional().default('generate'),
      currentSubject: z.string().max(300).optional(),
      currentBody: z.string().max(8000).optional(),
      extraContext: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid generation input' });
      return;
    }
    if (!parsed.data.instruction?.trim() && !parsed.data.currentBody?.trim()) {
      res.status(400).json({ error: 'Provide an instruction or existing email body.' });
      return;
    }

    const generated = await generateProfessionalEmail({
      userId: req.user!.id,
      instruction: parsed.data.instruction,
      recipientEmail: parsed.data.recipientEmail,
      recipientName: parsed.data.recipientName,
      style: parsed.data.style as EmailStyle,
      action: parsed.data.action as EmailAiAction,
      currentSubject: parsed.data.currentSubject,
      currentBody: parsed.data.currentBody,
      extraContext: parsed.data.extraContext,
    });
    res.json(generated);
  } catch (err) {
    next(err);
  }
});

router.post('/drafts', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      id: z.string().optional(),
      recipient_email: z.string().max(254).optional().default(''),
      subject: z.string().min(1).max(250),
      body_text: z.string().min(1).max(12000),
      style: z.string().max(60).optional().default('formal_professional'),
      prompt_instruction: z.string().max(1500).optional().default(''),
      context_summary: z.string().max(1000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid draft data' });
      return;
    }

    const now = new Date().toISOString();
    const userId = req.user!.id;
    const html = wrapEmailBodyHtml(parsed.data.subject, parsed.data.body_text);

    if (parsed.data.id) {
      const existing = await dbGet<any>(`SELECT id FROM email_drafts WHERE id = ? AND user_id = ?`, [parsed.data.id, userId]);
      if (existing) {
        await dbRun(
          `UPDATE email_drafts SET recipient_email = ?, subject = ?, body_text = ?, body_html = ?, style = ?, prompt_instruction = ?, context_summary = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`,
          [
            parsed.data.recipient_email.trim(),
            parsed.data.subject.trim(),
            parsed.data.body_text.trim(),
            html,
            parsed.data.style,
            parsed.data.prompt_instruction,
            parsed.data.context_summary,
            now,
            existing.id,
            userId,
          ]
        );
        const updated = await dbGet<any>(`SELECT * FROM email_drafts WHERE id = ?`, [existing.id]);
        res.json({ draft: updated });
        return;
      }
    }

    const id = generateId();
    await dbRun(
      `INSERT INTO email_drafts (id, user_id, recipient_email, subject, body_text, body_html, style, prompt_instruction, context_summary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        parsed.data.recipient_email.trim(),
        parsed.data.subject.trim(),
        parsed.data.body_text.trim(),
        html,
        parsed.data.style,
        parsed.data.prompt_instruction,
        parsed.data.context_summary,
        now,
        now,
      ]
    );
    const created = await dbGet<any>(`SELECT * FROM email_drafts WHERE id = ?`, [id]);
    res.status(201).json({ draft: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/drafts/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await dbGet<any>(`SELECT * FROM email_drafts WHERE id = ? AND user_id = ?`, [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Draft not found' });
      return;
    }
    const nextSubject = typeof req.body?.subject === 'string' && req.body.subject.trim() ? req.body.subject.trim() : existing.subject;
    const nextBody = typeof req.body?.body_text === 'string' && req.body.body_text.trim() ? req.body.body_text.trim() : existing.body_text;
    const nextRecipient = typeof req.body?.recipient_email === 'string' ? req.body.recipient_email.trim() : existing.recipient_email;
    const nextStyle = typeof req.body?.style === 'string' ? req.body.style : existing.style;
    const now = new Date().toISOString();

    await dbRun(
      `UPDATE email_drafts SET recipient_email = ?, subject = ?, body_text = ?, body_html = ?, style = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      [nextRecipient, nextSubject, nextBody, wrapEmailBodyHtml(nextSubject, nextBody), nextStyle, now, existing.id, req.user!.id]
    );
    const draft = await dbGet<any>(`SELECT * FROM email_drafts WHERE id = ?`, [existing.id]);
    res.json({ draft });
  } catch (err) {
    next(err);
  }
});

router.delete('/drafts/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun(`DELETE FROM email_drafts WHERE id = ? AND user_id = ?`, [
      String(req.params.id),
      req.user!.id,
    ]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Draft not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/templates', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(120),
      style: z.string().max(60).optional().default('formal_professional'),
      subject_template: z.string().min(2).max(240),
      body_template: z.string().min(5).max(8000),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid template' });
      return;
    }
    const id = generateId();
    const now = new Date().toISOString();
    await dbRun(
      `INSERT INTO email_templates (id, user_id, name, style, subject_template, body_template, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, req.user!.id, parsed.data.name, parsed.data.style, parsed.data.subject_template, parsed.data.body_template, now, now]
    );
    const template = await dbGet<any>(`SELECT * FROM email_templates WHERE id = ?`, [id]);
    res.status(201).json({ template });
  } catch (err) {
    next(err);
  }
});

router.delete('/templates/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const r = await dbRun(`DELETE FROM email_templates WHERE id = ? AND user_id = ?`, [
      String(req.params.id),
      req.user!.id,
    ]);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/send', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      recipientEmail: z.string().min(3).max(254),
      subject: z.string().min(1).max(240),
      bodyText: z.string().min(1).max(15000),
      draftId: z.string().optional(),
      approved: z.boolean(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email send request' });
      return;
    }

    const result = await sendImmediateEmail(req.user!.id, parsed.data);
    res.status(result.record?.status === 'accepted' ? 200 : result.duplicatePrevented ? 200 : 202).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/schedule', async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({
      recipientEmail: z.string().min(3).max(254),
      subject: z.string().min(1).max(240),
      bodyText: z.string().min(1).max(15000),
      scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      scheduledTime: z.string().regex(/^\d{2}:\d{2}$/),
      timezone: z.string().max(80).optional(),
      draftId: z.string().optional(),
      approved: z.boolean(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schedule payload' });
      return;
    }

    const result = await scheduleCustomEmail(req.user!.id, parsed.data);
    res.status(result.duplicatePrevented ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/scheduled/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const row = await dbGet<any>(`SELECT * FROM scheduled_emails WHERE id = ? AND user_id = ?`, [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!row) {
      res.status(404).json({ error: 'Scheduled email not found' });
      return;
    }
    if (row.status !== 'pending') {
      res.status(400).json({ error: `Cannot cancel email with status "${row.status}"` });
      return;
    }
    await dbRun(`UPDATE scheduled_emails SET status = 'cancelled', updated_at = ? WHERE id = ? AND user_id = ?`, [
      new Date().toISOString(),
      row.id,
      req.user!.id,
    ]);
    const updated = await dbGet<any>(`SELECT * FROM scheduled_emails WHERE id = ?`, [row.id]);
    res.json({ record: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/scheduled/:id/retry', async (req: AuthenticatedRequest, res, next) => {
  try {
    const row = await dbGet<any>(`SELECT * FROM scheduled_emails WHERE id = ? AND user_id = ?`, [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!row) {
      res.status(404).json({ error: 'Email record not found' });
      return;
    }
    const now = new Date().toISOString();
    const resSend = await sendViaFreeEmailProvider({
      to: row.recipient_email,
      subject: row.subject,
      text: row.body_text,
      html: row.body_html,
    });
    const nextAttempts = Number(row.attempts || 0) + 1;
    await dbRun(
      `UPDATE scheduled_emails SET status = ?, attempts = ?, provider = ?, provider_message_id = ?, last_error = ?, sent_at = COALESCE(?, sent_at), updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        resSend.status,
        nextAttempts,
        resSend.provider,
        resSend.providerMessageId,
        resSend.error || '',
        resSend.ok ? now : null,
        now,
        row.id,
        req.user!.id,
      ]
    );
    const updated = await dbGet<any>(`SELECT * FROM scheduled_emails WHERE id = ?`, [row.id]);
    res.json({ sendResult: resSend, record: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/scheduled/:id/sync-status', async (req: AuthenticatedRequest, res, next) => {
  try {
    const row = await dbGet<any>(`SELECT * FROM scheduled_emails WHERE id = ? AND user_id = ?`, [
      String(req.params.id),
      req.user!.id,
    ]);
    if (!row) {
      res.status(404).json({ error: 'Email record not found' });
      return;
    }
    if (row.provider !== 'resend' || !row.provider_message_id) {
      res.json({ record: row, info: 'Live provider status sync is only available for Resend messages with a message ID.' });
      return;
    }
    const sync = await syncResendMessageStatus(row.provider_message_id);
    await dbRun(
      `UPDATE scheduled_emails SET status = ?, last_error = COALESCE(NULLIF(?, ''), last_error), updated_at = ? WHERE id = ? AND user_id = ?`,
      [sync.status, sync.error || '', new Date().toISOString(), row.id, req.user!.id]
    );
    const updated = await dbGet<any>(`SELECT * FROM scheduled_emails WHERE id = ?`, [row.id]);
    res.json({ sync, record: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/automation/run', async (req: AuthenticatedRequest, res, next) => {
  try {
    const force = req.body?.force !== false;
    const summary = await runEmailAutomationCycle({ userId: req.user!.id, force });
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

export default router;
