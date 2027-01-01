import { dbAll, dbGet, dbRun } from '../db/database.js';
import { generateId } from '../utils/crypto.js';
import { computeUserAnalytics } from './analytics.js';
import { buildMentorContext } from './aiMentor.js';
import { getZonedClock } from './dailyDigest.js';
import {
  sanitizeEmailSubject,
  sendViaFreeEmailProvider,
  syncResendMessageStatus,
  validateRecipientEmail,
  wrapEmailBodyHtml,
} from './emailProviderService.js';

export interface EmailAutomationSettings {
  id: string;
  user_id: string;
  recipient_email: string;
  timezone: string;
  reminder_frequency: 'daily' | 'smart_digest' | 'weekly_only';
  reminder_time: string;
  lead_days: number;
  deadlines_enabled: boolean;
  tasks_milestones_enabled: boolean;
  goals_events_enabled: boolean;
  missed_activity_enabled: boolean;
  weekly_report_enabled: boolean;
  monthly_report_enabled: boolean;
  weekly_report_day: number;
  monthly_report_day: number;
  unsubscribed_all: boolean;
  last_deadline_run_date: string | null;
  last_weekly_sent_week: string | null;
  last_monthly_sent_month: string | null;
}

const DEFAULT_TEMPLATES = [
  {
    name: 'Internship HR Joining Clarification',
    style: 'application_internship',
    subject_template: 'Clarification Regarding Internship Joining Process — [Company Name]',
    body_template:
      'Dear [HR Name],\n\nThank you for the internship opportunity at [Company Name]. Could you please confirm the joining date ([Date]), required onboarding documents, and reporting details?\n\nSincerely,\n[Your Name]',
  },
  {
    name: 'College Workshop Permission Request',
    style: 'request_permission',
    subject_template: 'Request for Permission to Conduct Student AI Workshop',
    body_template:
      'Respected [HOD / Faculty Name],\n\nI respectfully request permission to organize a beginner-friendly AI & Engineering workshop on [Proposed Date] in [Venue].\n\nRespectfully,\n[Your Name]',
  },
  {
    name: 'Application Follow-up',
    style: 'follow_up',
    subject_template: 'Following Up on [Role Title] Application',
    body_template:
      'Dear [Recruiter Name],\n\nI hope you are doing well. I am checking in on my application for [Role Title] submitted on [Date] and remain very excited about the role.\n\nSincerely,\n[Your Name]',
  },
];

export async function getOrCreateAutomationSettings(userId: string): Promise<EmailAutomationSettings> {
  let row = await dbGet<any>(`SELECT * FROM email_automation_settings WHERE user_id = ?`, [userId]);
  if (!row) {
    const [profile, user] = await Promise.all([
      dbGet<any>(`SELECT notification_email, digest_timezone FROM profiles WHERE user_id = ?`, [userId]),
      dbGet<any>(`SELECT email FROM users WHERE id = ?`, [userId]),
    ]);
    const id = generateId();
    const now = new Date().toISOString();
    await dbRun(
      `INSERT INTO email_automation_settings (id, user_id, recipient_email, timezone, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        (profile?.notification_email || user?.email || '').trim().toLowerCase(),
        profile?.digest_timezone || 'Asia/Kolkata',
        now,
        now,
      ]
    );
    row = await dbGet<any>(`SELECT * FROM email_automation_settings WHERE user_id = ?`, [userId]);
  }
  return hydrateSettings(row);
}

export async function seedDefaultEmailTemplates(userId: string): Promise<void> {
  const existing = await dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM email_templates WHERE user_id = ?`, [userId]);
  if (Number(existing?.c || 0) > 0) return;
  const now = new Date().toISOString();
  for (const tpl of DEFAULT_TEMPLATES) {
    await dbRun(
      `INSERT INTO email_templates (id, user_id, name, style, subject_template, body_template, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [generateId(), userId, tpl.name, tpl.style, tpl.subject_template, tpl.body_template, now, now]
    );
  }
}

export async function updateAutomationSettings(
  userId: string,
  patch: Partial<{
    recipient_email: string;
    timezone: string;
    reminder_frequency: string;
    reminder_time: string;
    lead_days: number;
    deadlines_enabled: boolean;
    tasks_milestones_enabled: boolean;
    goals_events_enabled: boolean;
    missed_activity_enabled: boolean;
    weekly_report_enabled: boolean;
    monthly_report_enabled: boolean;
    weekly_report_day: number;
    monthly_report_day: number;
    unsubscribed_all: boolean;
  }>
): Promise<EmailAutomationSettings> {
  await getOrCreateAutomationSettings(userId);
  const updates: string[] = [];
  const values: any[] = [];

  if (typeof patch.recipient_email === 'string') {
    updates.push('recipient_email = ?');
    values.push(patch.recipient_email.trim().toLowerCase());
  }
  if (typeof patch.timezone === 'string' && patch.timezone.trim()) {
    updates.push('timezone = ?');
    values.push(patch.timezone.trim());
  }
  if (patch.reminder_frequency && ['daily', 'smart_digest', 'weekly_only'].includes(patch.reminder_frequency)) {
    updates.push('reminder_frequency = ?');
    values.push(patch.reminder_frequency);
  }
  if (typeof patch.reminder_time === 'string' && /^\d{2}:\d{2}$/.test(patch.reminder_time.trim())) {
    updates.push('reminder_time = ?');
    values.push(patch.reminder_time.trim());
  }
  if (typeof patch.lead_days === 'number') {
    updates.push('lead_days = ?');
    values.push(Math.max(1, Math.min(14, Math.round(patch.lead_days))));
  }
  if (typeof patch.weekly_report_day === 'number') {
    updates.push('weekly_report_day = ?');
    values.push(Math.max(0, Math.min(6, Math.round(patch.weekly_report_day))));
  }
  if (typeof patch.monthly_report_day === 'number') {
    updates.push('monthly_report_day = ?');
    values.push(Math.max(1, Math.min(28, Math.round(patch.monthly_report_day))));
  }

  const boolCols = [
    'deadlines_enabled',
    'tasks_milestones_enabled',
    'goals_events_enabled',
    'missed_activity_enabled',
    'weekly_report_enabled',
    'monthly_report_enabled',
    'unsubscribed_all',
  ] as const;
  for (const col of boolCols) {
    if (typeof patch[col] === 'boolean') {
      updates.push(`${col} = ?`);
      values.push(patch[col] ? 1 : 0);
    }
  }

  if (updates.length > 0) {
    updates.push('updated_at = ?');
    values.push(new Date().toISOString(), userId);
    await dbRun(`UPDATE email_automation_settings SET ${updates.join(', ')} WHERE user_id = ?`, values);
  }

  return getOrCreateAutomationSettings(userId);
}

/**
 * Converts a user's local date (YYYY-MM-DD) + time (HH:MM) in a given IANA timezone into UTC ISO string.
 */
export function localDateTimeToUtcIso(dateStr: string, timeStr: string, timeZone = 'Asia/Kolkata'): string {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : new Date().toISOString().slice(0, 10);
  const cleanTime = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '09:00';
  const approxUtc = new Date(`${cleanDate}T${cleanTime}:00Z`);
  if (Number.isNaN(approxUtc.getTime())) return new Date().toISOString();

  try {
    const tzParts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(approxUtc);
    const get = (t: string) => tzParts.find((p) => p.type === t)?.value || '00';
    const hr = Number(get('hour')) === 24 ? 0 : Number(get('hour'));
    const shownAsUtc = Date.parse(`${get('year')}-${get('month')}-${get('day')}T${String(hr).padStart(2, '0')}:${get('minute')}:00Z`);
    const offsetMs = shownAsUtc - approxUtc.getTime();
    return new Date(approxUtc.getTime() - offsetMs).toISOString();
  } catch {
    return approxUtc.toISOString();
  }
}

async function checkUserSendRateLimit(userId: string): Promise<{ allowed: boolean; error?: string }> {
  const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
  const row = await dbGet<{ c: number }>(
    `SELECT COUNT(*) as c FROM scheduled_emails
     WHERE user_id = ? AND status IN ('accepted', 'delivered') AND sent_at >= ?`,
    [userId, oneHourAgo]
  );
  if (Number(row?.c || 0) >= 20) {
    return { allowed: false, error: 'Hourly email safety limit reached (max 20 external sends/hour).' };
  }
  return { allowed: true };
}

export async function sendImmediateEmail(
  userId: string,
  params: {
    recipientEmail: string;
    subject: string;
    bodyText: string;
    draftId?: string;
    approved: boolean;
  }
) {
  if (!params.approved) {
    throw Object.assign(new Error('Explicit user approval is required before sending an external email.'), { status: 400 });
  }

  const settings = await getOrCreateAutomationSettings(userId);
  if (settings.unsubscribed_all) {
    throw Object.assign(new Error('Email sending is paused because you enabled Unsubscribe / Pause All Emails.'), { status: 400 });
  }

  const check = validateRecipientEmail(params.recipientEmail);
  if (!check.valid) {
    throw Object.assign(new Error(check.error || 'Invalid recipient email'), { status: 400 });
  }

  const rl = await checkUserSendRateLimit(userId);
  if (!rl.allowed) {
    throw Object.assign(new Error(rl.error!), { status: 429 });
  }

  const subject = sanitizeEmailSubject(params.subject);
  const bodyText = params.bodyText.trim();
  if (!subject || !bodyText) {
    throw Object.assign(new Error('Subject and body are required.'), { status: 400 });
  }

  // Prevent accidental double-click duplicate send within 2 minutes
  const twoMinsAgo = new Date(Date.now() - 120_000).toISOString();
  const recentDup = await dbGet<any>(
    `SELECT * FROM scheduled_emails
     WHERE user_id = ? AND LOWER(recipient_email) = LOWER(?) AND LOWER(subject) = LOWER(?)
       AND status IN ('accepted', 'delivered', 'pending') AND created_at >= ?
     LIMIT 1`,
    [userId, check.clean, subject, twoMinsAgo]
  );
  if (recentDup) {
    return { duplicatePrevented: true, record: recentDup };
  }

  const id = generateId();
  const now = new Date().toISOString();
  const html = wrapEmailBodyHtml(subject, bodyText, 'NEXUS 2027 · DIRECT EMAIL');

  const sendResult = await sendViaFreeEmailProvider({
    to: check.clean,
    subject,
    text: bodyText,
    html,
  });

  await dbRun(
    `INSERT INTO scheduled_emails (
      id, user_id, draft_id, recipient_email, subject, body_text, body_html,
      source_type, dedupe_key, timezone, scheduled_for_utc, status, attempts, max_attempts,
      provider, provider_message_id, last_error, sent_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'custom', '', ?, ?, ?, 1, 3, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      params.draftId || null,
      check.clean,
      subject,
      bodyText,
      html,
      settings.timezone,
      now,
      sendResult.status,
      sendResult.provider,
      sendResult.providerMessageId,
      sendResult.error || '',
      sendResult.ok ? now : null,
      now,
      now,
    ]
  );

  const record = await dbGet<any>(`SELECT * FROM scheduled_emails WHERE id = ?`, [id]);
  return { duplicatePrevented: false, sendResult, record };
}

export async function scheduleCustomEmail(
  userId: string,
  params: {
    recipientEmail: string;
    subject: string;
    bodyText: string;
    scheduledDate: string;
    scheduledTime: string;
    timezone?: string;
    draftId?: string;
    approved: boolean;
    sourceType?: string;
    dedupeKey?: string;
  }
) {
  if (!params.approved) {
    throw Object.assign(new Error('Explicit approval is required to schedule an email.'), { status: 400 });
  }

  const settings = await getOrCreateAutomationSettings(userId);
  if (settings.unsubscribed_all) {
    throw Object.assign(new Error('Email scheduling is paused while Unsubscribe All is enabled.'), { status: 400 });
  }

  const check = validateRecipientEmail(params.recipientEmail);
  if (!check.valid) {
    throw Object.assign(new Error(check.error || 'Invalid recipient email'), { status: 400 });
  }

  const subject = sanitizeEmailSubject(params.subject);
  const bodyText = params.bodyText.trim();
  if (!subject || !bodyText) {
    throw Object.assign(new Error('Subject and body are required.'), { status: 400 });
  }

  const tz = params.timezone?.trim() || settings.timezone || 'Asia/Kolkata';
  const scheduledForUtc = localDateTimeToUtcIso(params.scheduledDate, params.scheduledTime, tz);

  // Dedupe check
  if (params.dedupeKey) {
    const existingKey = await dbGet<any>(
      `SELECT * FROM scheduled_emails WHERE user_id = ? AND dedupe_key = ? AND status != 'cancelled' LIMIT 1`,
      [userId, params.dedupeKey]
    );
    if (existingKey) return { duplicatePrevented: true, record: existingKey };
  } else {
    const dupWindow = await dbGet<any>(
      `SELECT * FROM scheduled_emails
       WHERE user_id = ? AND LOWER(recipient_email) = LOWER(?) AND LOWER(subject) = LOWER(?)
         AND scheduled_for_utc = ? AND status IN ('pending', 'accepted', 'delivered')
       LIMIT 1`,
      [userId, check.clean, subject, scheduledForUtc]
    );
    if (dupWindow) return { duplicatePrevented: true, record: dupWindow };
  }

  const id = generateId();
  const now = new Date().toISOString();
  const html = wrapEmailBodyHtml(subject, bodyText, 'NEXUS 2027 · SCHEDULED EMAIL');

  await dbRun(
    `INSERT INTO scheduled_emails (
      id, user_id, draft_id, recipient_email, subject, body_text, body_html,
      source_type, dedupe_key, timezone, scheduled_for_utc, status, attempts, max_attempts,
      provider, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, 3, 'pending', ?, ?)`,
    [
      id,
      userId,
      params.draftId || null,
      check.clean,
      subject,
      bodyText,
      html,
      params.sourceType || 'custom',
      params.dedupeKey || '',
      tz,
      scheduledForUtc,
      now,
      now,
    ]
  );

  const record = await dbGet<any>(`SELECT * FROM scheduled_emails WHERE id = ?`, [id]);
  return { duplicatePrevented: false, record };
}

export async function processDueScheduledEmails(opts: {
  userId?: string;
  nowIso?: string;
} = {}): Promise<{ processed: number; accepted: number; retrying: number; failed: number }> {
  const nowIso = opts.nowIso || new Date().toISOString();
  const dueRows = opts.userId
    ? await dbAll<any>(
        `SELECT * FROM scheduled_emails
         WHERE user_id = ? AND status = 'pending' AND scheduled_for_utc <= ?
           AND (next_retry_at IS NULL OR next_retry_at <= ?)
         ORDER BY scheduled_for_utc ASC LIMIT 25`,
        [opts.userId, nowIso, nowIso]
      )
    : await dbAll<any>(
        `SELECT * FROM scheduled_emails
         WHERE status = 'pending' AND scheduled_for_utc <= ?
           AND (next_retry_at IS NULL OR next_retry_at <= ?)
         ORDER BY scheduled_for_utc ASC LIMIT 25`,
        [nowIso, nowIso]
      );

  let processed = 0;
  let accepted = 0;
  let retrying = 0;
  let failed = 0;

  for (const row of dueRows) {
    const settings = await getOrCreateAutomationSettings(row.user_id);
    if (settings.unsubscribed_all) {
      await dbRun(`UPDATE scheduled_emails SET status = 'cancelled', last_error = 'Paused by user unsubscribe setting', updated_at = ? WHERE id = ?`, [
        nowIso,
        row.id,
      ]);
      continue;
    }

    const rl = await checkUserSendRateLimit(row.user_id);
    if (!rl.allowed) continue;

    processed += 1;
    const nextAttempt = Number(row.attempts || 0) + 1;
    const maxAttempts = Number(row.max_attempts || 3);

    const res = await sendViaFreeEmailProvider({
      to: row.recipient_email,
      subject: row.subject,
      text: row.body_text,
      html: row.body_html || wrapEmailBodyHtml(row.subject, row.body_text),
    });

    if (res.ok) {
      accepted += 1;
      await dbRun(
        `UPDATE scheduled_emails
         SET status = 'accepted', attempts = ?, provider = ?, provider_message_id = ?,
             last_error = '', next_retry_at = NULL, sent_at = ?, updated_at = ?
         WHERE id = ?`,
        [nextAttempt, res.provider, res.providerMessageId, nowIso, nowIso, row.id]
      );
    } else if (res.retryable && nextAttempt < maxAttempts) {
      retrying += 1;
      const delayMinutes = nextAttempt === 1 ? 5 : 20;
      const retryAt = new Date(Date.now() + delayMinutes * 60_000).toISOString();
      await dbRun(
        `UPDATE scheduled_emails
         SET status = 'pending', attempts = ?, provider = ?, last_error = ?, next_retry_at = ?, updated_at = ?
         WHERE id = ?`,
        [nextAttempt, res.provider, res.error || 'Temporary failure, retry scheduled', retryAt, nowIso, row.id]
      );
    } else {
      failed += 1;
      await dbRun(
        `UPDATE scheduled_emails
         SET status = 'failed', attempts = ?, provider = ?, last_error = ?, next_retry_at = NULL, updated_at = ?
         WHERE id = ?`,
        [nextAttempt, res.provider, res.error || 'Delivery failed', nowIso, row.id]
      );
    }
  }

  return { processed, accepted, retrying, failed };
}

function getIsoWeekKey(localDate: string): string {
  const d = new Date(`${localDate}T12:00:00Z`);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export async function evaluateEventAutomationsForUser(
  userId: string,
  options: { force?: boolean } = {}
): Promise<{ queued: number; events: string[] }> {
  const settings = await getOrCreateAutomationSettings(userId);
  if (settings.unsubscribed_all) return { queued: 0, events: [] };

  const user = await dbGet<{ full_name: string; email: string | null }>(`SELECT full_name, email FROM users WHERE id = ?`, [userId]);
  const recipient = (settings.recipient_email || user?.email || '').trim().toLowerCase();
  const recCheck = validateRecipientEmail(recipient);
  if (!recCheck.valid) return { queued: 0, events: [] };

  const { localDate, localHour } = getZonedClock(settings.timezone);
  const targetHour = Number(String(settings.reminder_time || '09:00').split(':')[0]);
  if (!options.force && localHour !== targetHour) {
    return { queued: 0, events: [] };
  }

  const horizonDate = new Date(Date.parse(`${localDate}T12:00:00Z`) + settings.lead_days * 86400000)
    .toISOString()
    .slice(0, 10);

  let queued = 0;
  const events: string[] = [];

  const queueAutomation = async (sourceType: string, dedupeKey: string, subject: string, bodyText: string) => {
    const res = await scheduleCustomEmail(userId, {
      recipientEmail: recCheck.clean,
      subject,
      bodyText,
      scheduledDate: localDate,
      scheduledTime: '00:00',
      timezone: 'UTC',
      approved: true,
      sourceType,
      dedupeKey,
    });
    if (!res.duplicatePrevented) {
      // Force due immediately so processDueScheduledEmails sends during this cycle
      await dbRun(`UPDATE scheduled_emails SET scheduled_for_utc = ? WHERE id = ?`, [
        new Date(Date.now() - 1000).toISOString(),
        res.record.id,
      ]);
      queued += 1;
      events.push(sourceType);
    }
  };

  // 1. Upcoming Deadlines (Hackathons, Career Applications, Course Revisions)
  if (settings.deadlines_enabled) {
    const [hackathons, apps, courses] = await Promise.all([
      dbAll<any>(
        `SELECT name, registration_deadline FROM hackathons
         WHERE user_id = ? AND registration_deadline IS NOT NULL AND registration_deadline >= ? AND registration_deadline <= ?`,
        [userId, localDate, horizonDate]
      ),
      dbAll<any>(
        `SELECT company, job_title, deadline, interview_date FROM career_applications
         WHERE user_id = ? AND ((deadline IS NOT NULL AND deadline >= ? AND deadline <= ?) OR (interview_date IS NOT NULL AND interview_date >= ? AND interview_date <= ?))`,
        [userId, localDate, horizonDate, localDate, horizonDate]
      ),
      dbAll<any>(
        `SELECT title, revision_reminder_date FROM courses
         WHERE user_id = ? AND revision_reminder_date IS NOT NULL AND revision_reminder_date >= ? AND revision_reminder_date <= ?`,
        [userId, localDate, horizonDate]
      ),
    ]);

    const lines: string[] = [];
    for (const h of hackathons) lines.push(`- Hackathon Deadline: ${h.name} (by ${h.registration_deadline})`);
    for (const a of apps) {
      if (a.deadline) lines.push(`- Application Deadline: ${a.job_title} @ ${a.company} (by ${a.deadline})`);
      if (a.interview_date) lines.push(`- Upcoming Interview: ${a.job_title} @ ${a.company} on ${a.interview_date}`);
    }
    for (const c of courses) lines.push(`- Course Revision Due: ${c.title} (${c.revision_reminder_date})`);

    if (lines.length > 0) {
      await queueAutomation(
        'automation_deadline',
        `deadline:${localDate}`,
        `NEXUS 2027 Deadline Alert (${localDate}) — ${lines.length} Upcoming Item(s)`,
        `Hi ${user?.full_name || 'there'},\n\nYou have ${lines.length} upcoming deadline(s) within the next ${settings.lead_days} day(s):\n\n${lines.join('\n')}\n\nOpen your dashboard to review and prepare.`
      );
    }
  }

  // 2. Important Tasks & Project Milestones
  if (settings.tasks_milestones_enabled) {
    const [importantTasks, dueMilestones] = await Promise.all([
      dbAll<any>(
        `SELECT title, priority, due_date FROM tasks
         WHERE user_id = ? AND completed = 0 AND (priority IN ('high', 'urgent') OR (due_date IS NOT NULL AND due_date <= ?))
         LIMIT 8`,
        [userId, horizonDate]
      ),
      dbAll<any>(
        `SELECT pm.title, pm.due_date, p.title as project_title FROM project_milestones pm
         JOIN projects p ON p.id = pm.project_id
         WHERE pm.user_id = ? AND pm.completed = 0 AND pm.due_date IS NOT NULL AND pm.due_date <= ? LIMIT 6`,
        [userId, horizonDate]
      ),
    ]);

    const lines: string[] = [];
    for (const t of importantTasks) lines.push(`- Task (${t.priority}): ${t.title}${t.due_date ? ` [Due ${t.due_date}]` : ''}`);
    for (const m of dueMilestones) lines.push(`- Milestone (${m.project_title}): ${m.title} [Due ${m.due_date}]`);

    if (lines.length > 0) {
      await queueAutomation(
        'automation_task',
        `tasks_milestones:${localDate}`,
        `NEXUS 2027 Task & Milestone Reminder (${localDate})`,
        `Hi ${user?.full_name || 'there'},\n\nHere are your active priority tasks and upcoming project milestones:\n\n${lines.join('\n')}`
      );
    }
  }

  // 3. Personal Goals & Important Events (Workshops)
  if (settings.goals_events_enabled) {
    const [dueGoals, workshops] = await Promise.all([
      dbAll<any>(
        `SELECT title, target_date, progress FROM goals
         WHERE user_id = ? AND status = 'active' AND target_date IS NOT NULL AND target_date >= ? AND target_date <= ?`,
        [userId, localDate, horizonDate]
      ),
      dbAll<any>(
        `SELECT title, organization, confirmed_date, proposed_date FROM workshops
         WHERE user_id = ? AND status NOT IN ('completed', 'cancelled')
           AND ((confirmed_date IS NOT NULL AND confirmed_date >= ? AND confirmed_date <= ?)
             OR (proposed_date IS NOT NULL AND proposed_date >= ? AND proposed_date <= ?))`,
        [userId, localDate, horizonDate, localDate, horizonDate]
      ),
    ]);

    const lines: string[] = [];
    for (const g of dueGoals) lines.push(`- Goal Target: ${g.title} (${g.progress}% complete, target ${g.target_date})`);
    for (const w of workshops) lines.push(`- Workshop Event: ${w.title}${w.organization ? ` @ ${w.organization}` : ''} (${w.confirmed_date || w.proposed_date})`);

    if (lines.length > 0) {
      await queueAutomation(
        'automation_milestone',
        `goals_events:${localDate}`,
        `NEXUS 2027 Goals & Events Reminder (${localDate})`,
        `Hi ${user?.full_name || 'there'},\n\nUpcoming goal targets and scheduled events:\n\n${lines.join('\n')}`
      );
    }
  }

  // 4. Missed Important Activity Nudge (only if 0 activity in past 2 days, deduped every 3 days)
  if (settings.missed_activity_enabled) {
    const twoDaysAgo = new Date(Date.parse(`${localDate}T12:00:00Z`) - 2 * 86400000).toISOString().slice(0, 10);
    const [recentLogs, recentCompleted] = await Promise.all([
      dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM learning_logs WHERE user_id = ? AND logged_at >= ?`, [userId, twoDaysAgo]),
      dbGet<{ c: number }>(
        `SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND completed = 1 AND SUBSTR(CAST(completed_at AS TEXT), 1, 10) >= ?`,
        [userId, twoDaysAgo]
      ),
    ]);
    if (Number(recentLogs?.c || 0) === 0 && Number(recentCompleted?.c || 0) === 0) {
      const bucket3Day = Math.floor(Date.parse(`${localDate}T12:00:00Z`) / (3 * 86400000));
      await queueAutomation(
        'automation_missed',
        `missed_activity:${bucket3Day}`,
        `Quick Check-in from NEXUS 2027 (${localDate})`,
        `Hi ${user?.full_name || 'there'},\n\nIt looks like no study sessions or completed tasks were logged over the last two days. Even a focused 25-minute block today keeps your 2027 momentum alive.\n\nOpen NEXUS AI to log a quick session or schedule one small task for tomorrow.`
      );
    }
  }

  // 5. Weekly Productivity Report
  if (settings.weekly_report_enabled) {
    const dayOfWeek = new Date(`${localDate}T12:00:00Z`).getUTCDay();
    if (options.force || dayOfWeek === settings.weekly_report_day) {
      const weekKey = getIsoWeekKey(localDate);
      const analytics = await computeUserAnalytics(userId);
      await queueAutomation(
        'automation_weekly',
        `weekly:${weekKey}`,
        `NEXUS 2027 Weekly Productivity Report (${weekKey})`,
        `Hi ${user?.full_name || 'there'},\n\nYour verified Weekly Productivity Summary (${weekKey}):\n- Overall 2027 Growth Progress: ${analytics.overallProgress}%\n- Weekly Study Hours Logged: ${analytics.weekLearningHours}h\n- Learning Streak: ${analytics.learningStreak} day(s)\n- Completed Tasks: ${analytics.tasksSummary.completed}/${analytics.tasksSummary.total}\n- Active Projects: ${analytics.projectsSummary.active}\n\nKeep building consistently!`
      );
    }
  }

  // 6. Monthly Progress Summary
  if (settings.monthly_report_enabled) {
    const dayOfMonth = Number(localDate.slice(8, 10));
    if (options.force || dayOfMonth === settings.monthly_report_day) {
      const monthKey = localDate.slice(0, 7);
      const [analytics, ctx] = await Promise.all([computeUserAnalytics(userId), buildMentorContext(userId)]);
      await queueAutomation(
        'automation_monthly',
        `monthly:${monthKey}`,
        `NEXUS 2027 Monthly Progress Summary (${monthKey})`,
        `Hi ${user?.full_name || 'there'},\n\nMonthly Progress Summary (${monthKey}):\n- Overall 2027 Score: ${analytics.overallProgress}%\n- Total Cumulative Learning: ${analytics.totalLearningHours}h\n- Projects Tracked: ${analytics.projectsSummary.total}\n- Flagged Focus Areas: ${ctx.weaknessesAndGaps.slice(0, 3).join('; ') || 'None flagged'}\n\nReview your full monthly analytics inside NEXUS 2027.`
      );
    }
  }

  return { queued, events };
}

export async function runEmailAutomationCycle(options: { userId?: string; force?: boolean } = {}) {
  let queuedTotal = 0;
  const triggeredEvents: string[] = [];

  if (options.userId) {
    const ev = await evaluateEventAutomationsForUser(options.userId, { force: options.force });
    queuedTotal += ev.queued;
    triggeredEvents.push(...ev.events);
  } else {
    const users = await dbAll<{ id: string }>(`SELECT id FROM users`);
    for (const u of users) {
      const ev = await evaluateEventAutomationsForUser(u.id, { force: options.force });
      queuedTotal += ev.queued;
      triggeredEvents.push(...ev.events);
    }
  }

  const delivery = await processDueScheduledEmails({ userId: options.userId });
  return { queuedTotal, triggeredEvents, ...delivery };
}

function hydrateSettings(row: any): EmailAutomationSettings {
  return {
    id: row.id,
    user_id: row.user_id,
    recipient_email: row.recipient_email || '',
    timezone: row.timezone || 'Asia/Kolkata',
    reminder_frequency: (row.reminder_frequency || 'daily') as EmailAutomationSettings['reminder_frequency'],
    reminder_time: row.reminder_time || '09:00',
    lead_days: Number(row.lead_days ?? 2),
    deadlines_enabled: row.deadlines_enabled !== 0,
    tasks_milestones_enabled: row.tasks_milestones_enabled !== 0,
    goals_events_enabled: row.goals_events_enabled !== 0,
    missed_activity_enabled: row.missed_activity_enabled !== 0,
    weekly_report_enabled: row.weekly_report_enabled !== 0,
    monthly_report_enabled: row.monthly_report_enabled !== 0,
    weekly_report_day: Number(row.weekly_report_day ?? 0),
    monthly_report_day: Number(row.monthly_report_day ?? 1),
    unsubscribed_all: Boolean(row.unsubscribed_all),
    last_deadline_run_date: row.last_deadline_run_date || null,
    last_weekly_sent_week: row.last_weekly_sent_week || null,
    last_monthly_sent_month: row.last_monthly_sent_month || null,
  };
}
