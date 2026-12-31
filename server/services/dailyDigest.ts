import { getDb } from '../db/database.js';
import { generateId } from '../utils/crypto.js';
import { computeUserAnalytics } from './analytics.js';
import { buildMentorContext } from './aiMentor.js';

export type DigestType = 'morning' | 'evening';

export function getZonedClock(timeZone = 'Asia/Kolkata', now = new Date()): {
  localDate: string;
  yesterdayDate: string;
  localHour: number;
  localTimeLabel: string;
} {
  let tz = timeZone || 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(now);
  } catch {
    tz = 'UTC';
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const localDate = `${get('year')}-${get('month')}-${get('day')}`;
  const hourRaw = Number(get('hour'));
  const localHour = hourRaw === 24 ? 0 : hourRaw;
  const localTimeLabel = `${String(localHour).padStart(2, '0')}:${get('minute')}`;

  const yDate = new Date(Date.parse(`${localDate}T12:00:00Z`) - 86400000);
  const yesterdayDate = yDate.toISOString().slice(0, 10);

  return { localDate, yesterdayDate, localHour, localTimeLabel };
}

function safeJsonArray<T = string>(val: unknown): T[] {
  if (typeof val !== 'string') return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function buildMorningDigest(userId: string, timeZone = 'Asia/Kolkata') {
  const db = getDb();
  const { localDate, yesterdayDate } = getZonedClock(timeZone);
  const user = db.prepare('SELECT full_name, username FROM users WHERE id = ?').get(userId) as any;
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId) as any;
  const analytics = computeUserAnalytics(userId);
  const ctx = buildMentorContext(userId);

  const yesterdayTasksDone = db
    .prepare(
      `SELECT title, category FROM tasks WHERE user_id = ? AND completed = 1 AND substr(completed_at, 1, 10) = ?`
    )
    .all(userId, yesterdayDate) as { title: string; category: string }[];

  const yesterdayLogs = db
    .prepare(`SELECT topic, domain, duration_minutes FROM learning_logs WHERE user_id = ? AND logged_at = ?`)
    .all(userId, yesterdayDate) as { topic: string; domain: string; duration_minutes: number }[];

  const yesterdayReview = db
    .prepare(`SELECT * FROM daily_reviews WHERE user_id = ? AND review_date = ?`)
    .get(userId, yesterdayDate) as any;

  const carriedPriorities = safeJsonArray<string>(yesterdayReview?.tomorrow_priorities_json);

  const todayTasks = db
    .prepare(
      `SELECT title, category, priority, estimated_minutes FROM tasks
       WHERE user_id = ? AND completed = 0 AND (scheduled_for_today = 1 OR (due_date IS NOT NULL AND due_date <= ?))
       ORDER BY CASE priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END LIMIT 12`
    )
    .all(userId, localDate) as any[];

  const activeGoals = db
    .prepare(`SELECT title, category, progress FROM goals WHERE user_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 5`)
    .all(userId) as any[];

  const dueFollowUps = db
    .prepare(
      `SELECT name, company, follow_up_date FROM contacts WHERE user_id = ? AND follow_up_date IS NOT NULL AND follow_up_date != '' AND follow_up_date <= ?`
    )
    .all(userId, localDate) as any[];

  const topGap = ctx.weaknessesAndGaps[0] || '';
  const morningThought =
    profile?.daily_focus
      ? `Anchor your day around your primary focus: "${profile.daily_focus}".`
      : topGap
      ? `Consider dedicating 45 minutes today to closing your flagged skill gap: ${topGap}.`
      : `Pick one concrete AI or ECE micro-deliverable today and finish a 45-minute focused study or build block before checking distractions.`;

  const name = user?.full_name || user?.username || 'Engineer';
  const subject = `NEXUS 2027 Morning Brief (${localDate}) — Previous Progress & Today's Plan`;

  const prevDoneItems: string[] = [
    ...yesterdayTasksDone.map((t) => `Task completed: ${t.title} [${t.category}]`),
    ...yesterdayLogs.map((l) => `Studied: ${l.topic} (${l.duration_minutes} min · ${l.domain.toUpperCase()})`),
  ];
  if (yesterdayReview?.learned_today) {
    prevDoneItems.push(`Yesterday's takeaway: ${yesterdayReview.learned_today}`);
  }

  const todayPlanItems: string[] = [
    ...carriedPriorities.map((p) => `Carried priority: ${p}`),
    ...todayTasks.map((t) => `Task (${t.priority}): ${t.title} [${t.category}, ~${t.estimated_minutes}m]`),
    ...dueFollowUps.map((c) => `Networking follow-up due: ${c.name}${c.company ? ` (${c.company})` : ''}`),
  ];

  const textLines = [
    `NEXUS 2027 — 8:00 AM MORNING PROGRESS & ACTION BRIEF`,
    `Good morning, ${name} (${localDate})`,
    `2027 Overall Progress: ${analytics.overallProgress}% | Streak: ${analytics.learningStreak}d`,
    ``,
    `1. PREVIOUS THINGS DONE (${yesterdayDate})`,
    ...(prevDoneItems.length > 0
      ? prevDoneItems.map((i) => `- ${i}`)
      : ['- No completed tasks or study logs were recorded yesterday. Start fresh today and log a 30-minute session!']),
    ``,
    `2. TODAY'S TASKS & THOUGHTS TO DO`,
    ...(profile?.daily_focus ? [`Primary Focus: ${profile.daily_focus}`] : []),
    ...(todayPlanItems.length > 0
      ? todayPlanItems.map((i) => `- ${i}`)
      : ['- No tasks scheduled for today yet. Add 2–3 key tasks in Command Centre.']),
    ``,
    `3. ACTIVE GOALS & UPCOMING`,
    ...(activeGoals.length > 0
      ? activeGoals.map((g) => `- ${g.title} (${g.category} — ${g.progress}%)`)
      : ['- No active goals tracked yet.']),
    ``,
    `4. MORNING THOUGHT`,
    morningThought,
  ];

  const html = renderEmailShell({
    badge: '8:00 AM MORNING BRIEF',
    title: `Good morning, ${escapeHtml(name)}`,
    subtitle: `${localDate} · Overall 2027 Progress: ${analytics.overallProgress}% · Streak: ${analytics.learningStreak}d`,
    sections: [
      {
        heading: `Previous Progress (${yesterdayDate})`,
        items:
          prevDoneItems.length > 0
            ? prevDoneItems
            : ['No completed tasks or study logs recorded yesterday. Log your first focused block today!'],
      },
      {
        heading: `What To Do Today (Tasks & Priorities)`,
        highlight: profile?.daily_focus ? `Primary Focus: ${profile.daily_focus}` : undefined,
        items:
          todayPlanItems.length > 0
            ? todayPlanItems
            : ['No tasks scheduled for today yet — set 2 clear deliverables in Command Centre.'],
      },
      {
        heading: 'Active Goals Snapshot',
        items:
          activeGoals.length > 0
            ? activeGoals.map((g) => `${g.title} (${g.category} · ${g.progress}%)`)
            : ['No active goals recorded yet.'],
      },
      {
        heading: 'Morning Focus Thought',
        items: [morningThought],
      },
    ],
  });

  return {
    type: 'morning' as const,
    localDate,
    subject,
    text: textLines.join('\n'),
    html,
    summary: {
      previousDoneCount: prevDoneItems.length,
      todayPlanCount: todayPlanItems.length,
      morningThought,
    },
  };
}

export async function buildEveningDigest(userId: string, timeZone = 'Asia/Kolkata') {
  const db = getDb();
  const { localDate } = getZonedClock(timeZone);
  const user = db.prepare('SELECT full_name, username FROM users WHERE id = ?').get(userId) as any;
  const analytics = computeUserAnalytics(userId);
  const ctx = buildMentorContext(userId);

  const completedToday = db
    .prepare(
      `SELECT title, category, estimated_minutes FROM tasks WHERE user_id = ? AND completed = 1 AND substr(completed_at, 1, 10) = ?`
    )
    .all(userId, localDate) as any[];

  const pendingToday = db
    .prepare(
      `SELECT title, category, priority FROM tasks WHERE user_id = ? AND completed = 0 AND (scheduled_for_today = 1 OR (due_date IS NOT NULL AND due_date <= ?))`
    )
    .all(userId, localDate) as any[];

  const logsToday = db
    .prepare(`SELECT topic, domain, duration_minutes, confidence_rating FROM learning_logs WHERE user_id = ? AND logged_at = ?`)
    .all(userId, localDate) as any[];

  const projectsTouched = db
    .prepare(`SELECT title, stage, progress_pct FROM projects WHERE user_id = ? AND substr(updated_at, 1, 10) = ?`)
    .all(userId, localDate) as any[];

  const todayReview = db
    .prepare(`SELECT * FROM daily_reviews WHERE user_id = ? AND review_date = ?`)
    .get(userId, localDate) as any;

  const studyMinutesToday = logsToday.reduce((a, l) => a + (Number(l.duration_minutes) || 0), 0);
  const totalTodayTasks = completedToday.length + pendingToday.length;
  const completionRate = totalTodayTasks > 0 ? Math.round((completedToday.length / totalTodayTasks) * 100) : 0;

  let analysisBullets = await generateEveningAnalysis({
    userName: user?.full_name || user?.username || 'Engineer',
    localDate,
    completedCount: completedToday.length,
    pendingCount: pendingToday.length,
    completionRate,
    studyMinutesToday,
    topicsToday: logsToday.map((l) => `${l.topic} (${l.duration_minutes}m, ${l.confidence_rating}/5)`),
    projectsTouched: projectsTouched.map((p) => `${p.title} (${p.stage} ${p.progress_pct}%)`),
    learnedToday: todayReview?.learned_today || '',
    problemsFaced: todayReview?.problems_faced || '',
    topGap: ctx.weaknessesAndGaps[0] || '',
  });

  const name = user?.full_name || user?.username || 'Engineer';
  const subject = `NEXUS 2027 Evening Analysis (${localDate}) — ${completedToday.length} Tasks · ${(studyMinutesToday / 60).toFixed(1)}h Study`;

  const completedList = [
    ...completedToday.map((t) => `Done: ${t.title} [${t.category}]`),
    ...logsToday.map((l) => `Logged ${l.duration_minutes}m: ${l.topic} (${l.domain.toUpperCase()}, confidence ${l.confidence_rating}/5)`),
    ...projectsTouched.map((p) => `Project updated: ${p.title} (${p.stage} · ${p.progress_pct}%)`),
  ];

  const pendingList = pendingToday.map((t) => `Pending (${t.priority}): ${t.title} [${t.category}]`);

  const textLines = [
    `NEXUS 2027 — 8:00 PM EVENING DAILY WORK ANALYSIS`,
    `Evening Review for ${name} (${localDate})`,
    `Task Completion: ${completedToday.length}/${totalTodayTasks} (${completionRate}%) | Study Time Today: ${studyMinutesToday} min | Streak: ${analytics.learningStreak}d`,
    ``,
    `1. TODAY'S COMPLETED WORK & LEARNING`,
    ...(completedList.length > 0 ? completedList.map((i) => `- ${i}`) : ['- No completed tasks or study sessions logged today.']),
    ``,
    `2. REMAINING ITEMS FOR TOMORROW`,
    ...(pendingList.length > 0 ? pendingList.map((i) => `- ${i}`) : ['- Zero overdue or remaining scheduled tasks for today.']),
    ``,
    `3. DAILY WORK ANALYSIS`,
    ...analysisBullets.map((b) => `- ${b}`),
  ];

  const html = renderEmailShell({
    badge: '8:00 PM EVENING ANALYSIS',
    title: `Daily Work Analysis — ${escapeHtml(name)}`,
    subtitle: `${localDate} · Tasks: ${completedToday.length}/${totalTodayTasks} (${completionRate}%) · Study: ${studyMinutesToday} min`,
    sections: [
      {
        heading: "Today's Completed Work & Sessions",
        items:
          completedList.length > 0
            ? completedList
            : ['No completed tasks or study logs were recorded today.'],
      },
      {
        heading: 'Remaining / Carry-Over Items',
        items: pendingList.length > 0 ? pendingList : ['All scheduled tasks for today are cleared!'],
      },
      {
        heading: 'Evening Performance Analysis & Tomorrow Prep',
        items: analysisBullets,
      },
    ],
  });

  return {
    type: 'evening' as const,
    localDate,
    subject,
    text: textLines.join('\n'),
    html,
    summary: {
      completedCount: completedToday.length,
      pendingCount: pendingToday.length,
      studyMinutesToday,
      completionRate,
      analysisBullets,
    },
  };
}

async function generateEveningAnalysis(input: {
  userName: string;
  localDate: string;
  completedCount: number;
  pendingCount: number;
  completionRate: number;
  studyMinutesToday: number;
  topicsToday: string[];
  projectsTouched: string[];
  learnedToday: string;
  problemsFaced: string;
  topGap: string;
}): Promise<string[]> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const prompt = [
        `Provide a crisp 4-bullet evening daily work analysis for ${input.userName} on ${input.localDate} based ONLY on these real metrics:`,
        JSON.stringify(input),
        `Return 4 short plain-text bullet lines (no markdown symbols). Cover: 1) Wins today, 2) Time/focus balance, 3) Bottlenecks or unlogged review reminder, 4) Top recommendation for tomorrow morning.`,
      ].join('\n');

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.5, maxOutputTokens: 350 },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as any;
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const lines = String(text)
            .split('\n')
            .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
            .filter(Boolean);
          if (lines.length > 0) return lines.slice(0, 5);
        }
      }
    } catch {
      // fallback cleanly
    }
  }

  const bullets: string[] = [];
  bullets.push(
    input.completedCount > 0 || input.studyMinutesToday > 0
      ? `Productivity score: Completed ${input.completedCount} task(s) (${input.completionRate}% of today's list) and logged ${input.studyMinutesToday} minutes of deliberate study.`
      : `Low recorded activity today: 0 completed tasks and 0 logged study minutes. Even logging a quick 20-minute review keeps momentum alive.`
  );
  if (input.topicsToday.length > 0) {
    bullets.push(`Topics covered today: ${input.topicsToday.join('; ')}.`);
  }
  if (input.problemsFaced) {
    bullets.push(`Logged blocker: ${input.problemsFaced}`);
  } else if (!input.learnedToday) {
    bullets.push(`Daily Review not yet submitted for ${input.localDate} — spend 3 minutes logging what you learned and tomorrow's top priorities.`);
  }
  bullets.push(
    input.pendingCount > 0
      ? `Tomorrow's 8:00 AM priority: Clear the ${input.pendingCount} remaining task(s) first before adding new scope.`
      : input.topGap
      ? `Tomorrow's 8:00 AM suggestion: Schedule a focused block on your flagged gap (${input.topGap}).`
      : `Tomorrow's 8:00 AM suggestion: Define 2 concrete engineering or learning tasks at the start of the day.`
  );
  return bullets;
}

function renderEmailShell(params: {
  badge: string;
  title: string;
  subtitle: string;
  sections: { heading: string; highlight?: string; items: string[] }[];
}): string {
  const sectionHtml = params.sections
    .map(
      (sec) => `
      <div style="margin-top:20px;padding:16px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;">
        <h3 style="margin:0 0 10px 0;font-size:14px;color:#22d3ee;text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(
          sec.heading
        )}</h3>
        ${
          sec.highlight
            ? `<div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;background:#082f49;border:1px solid #0284c7;color:#e0f2fe;font-size:13px;font-weight:600;">${escapeHtml(
                sec.highlight
              )}</div>`
            : ''
        }
        <ul style="margin:0;padding-left:18px;color:#e2e8f0;font-size:13px;line-height:1.6;">
          ${sec.items.map((item) => `<li style="margin-bottom:6px;">${escapeHtml(item)}</li>`).join('')}
        </ul>
      </div>`
    )
    .join('');

  return `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#060913;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f8fafc;">
  <div style="max-width:640px;margin:0 auto;background:#0b1120;border:1px solid #1e293b;border-radius:16px;padding:28px;">
    <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#083344;border:1px solid #06b6d4;color:#67e8f9;font-size:11px;font-weight:700;letter-spacing:0.08em;">
      ${escapeHtml(params.badge)}
    </div>
    <h1 style="margin:12px 0 4px 0;font-size:22px;color:#ffffff;">${params.title}</h1>
    <p style="margin:0;font-size:13px;color:#94a3b8;">${escapeHtml(params.subtitle)}</p>
    ${sectionHtml}
    <p style="margin:24px 0 0 0;font-size:11px;color:#64748b;text-align:center;">
      NEXUS 2027 — Learn · Build · Connect · Innovate · Achieve
    </p>
  </div>
</body>
</html>`;
}

export async function sendEmailViaResend(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; provider: string; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      provider: 'not_configured',
      error: 'RESEND_API_KEY is not configured on the server; digest saved to in-app logs.',
    };
  }

  const from = process.env.EMAIL_FROM?.trim() || 'NEXUS 2027 <onboarding@resend.dev>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      return { ok: false, provider: 'resend', error: `Resend API error (${res.status}): ${errBody}` };
    }
    return { ok: true, provider: 'resend' };
  } catch (err: any) {
    return { ok: false, provider: 'resend', error: err?.message || 'Failed to reach Resend API' };
  }
}

export async function dispatchDigestForUser(
  userId: string,
  type: DigestType,
  options: { force?: boolean; executionId?: string } = {}
) {
  const db = getDb();
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId) as any;
  const user = db.prepare('SELECT email FROM users WHERE id = ?').get(userId) as { email: string | null } | undefined;

  const recipient = (profile?.notification_email || user?.email || '').trim();
  const timeZone = profile?.digest_timezone || 'Asia/Kolkata';

  const digest =
    type === 'morning'
      ? await buildMorningDigest(userId, timeZone)
      : await buildEveningDigest(userId, timeZone);

  if (!options.force) {
    const lastSent = type === 'morning' ? profile?.last_morning_sent_date : profile?.last_evening_sent_date;
    if (lastSent === digest.localDate) {
      return { skipped: true, reason: 'Already dispatched today', digest };
    }
  }

  let status = 'preview_only';
  let provider = 'none';
  let errorMessage = '';

  if (recipient) {
    const sendResult = await sendEmailViaResend({
      to: recipient,
      subject: digest.subject,
      html: digest.html,
      text: digest.text,
    });
    provider = sendResult.provider;
    if (sendResult.ok) {
      status = 'sent';
      const col = type === 'morning' ? 'last_morning_sent_date' : 'last_evening_sent_date';
      db.prepare(`UPDATE profiles SET ${col} = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
        digest.localDate,
        userId
      );
    } else {
      status = sendResult.provider === 'not_configured' ? 'preview_only' : 'failed';
      errorMessage = sendResult.error || '';
    }
  } else {
    errorMessage = 'No notification email configured on profile.';
  }

  const logId = generateId();
  db.prepare(
    `INSERT INTO email_digest_logs (
      id, user_id, digest_type, recipient_email, subject, body_html, body_text,
      status, provider, error_message, execution_id, sent_for_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    logId,
    userId,
    type,
    recipient,
    digest.subject,
    digest.html,
    digest.text,
    status,
    provider,
    errorMessage,
    options.executionId || '',
    digest.localDate
  );

  return { skipped: false, status, provider, errorMessage, recipient, digest, logId };
}

export async function runScheduledDigests(executionId = ''): Promise<{ processed: number; sent: number }> {
  const db = getDb();
  const profiles = db.prepare(`SELECT * FROM profiles`).all() as any[];
  let processed = 0;
  let sent = 0;

  for (const p of profiles) {
    const user = db.prepare('SELECT email FROM users WHERE id = ?').get(p.user_id) as { email: string | null } | undefined;
    const recipient = (p.notification_email || user?.email || '').trim();
    if (!recipient) continue;

    const tz = p.digest_timezone || 'Asia/Kolkata';
    const { localDate, localHour } = getZonedClock(tz);

    const morningHour = Number(String(p.morning_digest_time || '08:00').split(':')[0]);
    const eveningHour = Number(String(p.evening_digest_time || '20:00').split(':')[0]);

    if (p.morning_digest_enabled === 1 && localHour === morningHour && p.last_morning_sent_date !== localDate) {
      processed++;
      const res = await dispatchDigestForUser(p.user_id, 'morning', { executionId });
      if (res.status === 'sent') sent++;
    }

    if (p.evening_digest_enabled === 1 && localHour === eveningHour && p.last_evening_sent_date !== localDate) {
      processed++;
      const res = await dispatchEmailAndTrack(p.user_id, executionId);
      if (res.status === 'sent') sent++;
    }
  }

  return { processed, sent };
}

async function dispatchEmailAndTrack(userId: string, executionId: string) {
  return dispatchDigestForUser(userId, 'evening', { executionId });
}
