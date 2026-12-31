import { getDb } from '../db/database.js';

export type MentorMode =
  | 'ai_learning'
  | 'ece_technical'
  | 'project_dev'
  | 'career_industry'
  | 'accountability';

export const MENTOR_MODES: Record<
  MentorMode,
  { label: string; description: string; focusPrompt: string }
> = {
  ai_learning: {
    label: 'AI Learning Mentor',
    description: 'Deep AI fundamentals, GenAI, RAG, Agents, Python, and structured study guidance.',
    focusPrompt:
      'Focus on teaching AI concepts from fundamentals, suggesting practical exercises, evaluating study progress, and connecting theory to implementation.',
  },
  ece_technical: {
    label: 'ECE Technical Mentor',
    description: 'VLSI, Embedded Systems, TinyML, PCB design, Core ECE subjects, and EDA tools.',
    focusPrompt:
      'Focus on bridging Electronics & Communication Engineering (VLSI, RTL, Embedded, PCB, Core ECE) with modern AI/Edge AI workflows and addressing recorded skill gaps.',
  },
  project_dev: {
    label: 'Project Development Mentor',
    description: 'Architecture reviews, debugging, hackathon solutions, workshop material, and prototypes.',
    focusPrompt:
      'Focus on practical engineering architecture, hardware-software integration, debugging strategies, hackathon execution, and shipping real prototypes.',
  },
  career_industry: {
    label: 'Career & Industry Mentor',
    description: 'Internships, resume & LinkedIn strategy, interview practice, and networking outreach.',
    focusPrompt:
      'Focus on realistic career readiness, internship positioning across AI/ECE/R&D, interview practice, and authentic professional communication.',
  },
  accountability: {
    label: 'Personal Accountability Mentor',
    description: 'Weekly & monthly reviews, consistency, time management, and flexible goal adaptation.',
    focusPrompt:
      'Focus on reviewing recorded consistency, tasks, learning logs, daily/weekly/monthly reflections, and proposing realistic next steps without burnout.',
  },
};

export interface RetrievedMentorContext {
  userName: string;
  profile: {
    headline: string;
    college: string;
    branch: string;
    careerVision: string;
    dailyFocus: string;
  };
  goals: { title: string; category: string; timeframe: string; progress: number; status: string }[];
  skills: { name: string; domain: string; module: string; level: string; proficiency: number; gapNotes: string }[];
  weaknessesAndGaps: string[];
  courses: { title: string; category: string; provider: string; completionPct: number; status: string }[];
  projects: { title: string; stage: string; progressPct: number; aiIntegration: string; eceIntegration: string }[];
  hackathons: { name: string; status: string; theme: string }[];
  workshops: { title: string; status: string; attendanceCount: number }[];
  achievements: { title: string; criteriaMet: string }[];
  recentLogs: { topic: string; domain: string; durationMinutes: number; loggedAt: string }[];
  recentReviews: { date: string; learned: string; problems: string }[];
  previousDecisionsAndConversations: { title: string; mode: string; summary: string }[];
}

export function buildMentorContext(userId: string): RetrievedMentorContext {
  const db = getDb();
  const user = db.prepare('SELECT full_name FROM users WHERE id = ?').get(userId) as
    | { full_name: string }
    | undefined;
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId) as any;

  const goals = db
    .prepare('SELECT title, category, timeframe, progress, status FROM goals WHERE user_id = ? ORDER BY updated_at DESC LIMIT 15')
    .all(userId) as any[];

  const skills = db
    .prepare(
      'SELECT name, domain, module, level, current_proficiency, gap_notes FROM skills WHERE user_id = ? ORDER BY current_proficiency ASC LIMIT 30'
    )
    .all(userId) as any[];

  const weaknessesAndGaps = skills
    .filter((s) => (s.gap_notes && s.gap_notes.trim()) || s.current_proficiency < 40)
    .slice(0, 10)
    .map((s) => `${s.name} (${s.current_proficiency}%): ${s.gap_notes || 'Needs foundational practice'}`);

  const courses = db
    .prepare('SELECT title, category, provider, completion_pct, status FROM courses WHERE user_id = ? ORDER BY updated_at DESC LIMIT 15')
    .all(userId) as any[];

  const projects = db
    .prepare(
      'SELECT title, stage, progress_pct, ai_integration, ece_integration FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10'
    )
    .all(userId) as any[];

  const hackathons = db
    .prepare('SELECT name, status, theme FROM hackathons WHERE user_id = ? ORDER BY updated_at DESC LIMIT 8')
    .all(userId) as any[];

  const workshops = db
    .prepare('SELECT title, status, attendance_count FROM workshops WHERE user_id = ? ORDER BY updated_at DESC LIMIT 8')
    .all(userId) as any[];

  const achievements = db
    .prepare('SELECT title, criteria_met FROM achievements WHERE user_id = ? ORDER BY unlocked_at DESC LIMIT 10')
    .all(userId) as any[];

  const recentLogs = db
    .prepare('SELECT topic, domain, duration_minutes, logged_at FROM learning_logs WHERE user_id = ? ORDER BY logged_at DESC LIMIT 10')
    .all(userId) as any[];

  const recentReviews = db
    .prepare(
      'SELECT review_date, learned_today, problems_faced FROM daily_reviews WHERE user_id = ? ORDER BY review_date DESC LIMIT 5'
    )
    .all(userId) as any[];

  const previousConvos = db
    .prepare(
      "SELECT title, mode, summary FROM mentor_conversations WHERE user_id = ? AND summary != '' ORDER BY updated_at DESC LIMIT 5"
    )
    .all(userId) as any[];

  return {
    userName: user?.full_name || 'Engineer',
    profile: {
      headline: profile?.headline || '',
      college: profile?.college || '',
      branch: profile?.branch || '',
      careerVision: profile?.career_vision || '',
      dailyFocus: profile?.daily_focus || '',
    },
    goals,
    skills: skills.map((s) => ({
      name: s.name,
      domain: s.domain,
      module: s.module,
      level: s.level,
      proficiency: s.current_proficiency,
      gapNotes: s.gap_notes || '',
    })),
    weaknessesAndGaps,
    courses: courses.map((c) => ({
      title: c.title,
      category: c.category,
      provider: c.provider,
      completionPct: c.completion_pct,
      status: c.status,
    })),
    projects: projects.map((p) => ({
      title: p.title,
      stage: p.stage,
      progressPct: p.progress_pct,
      aiIntegration: p.ai_integration,
      eceIntegration: p.ece_integration,
    })),
    hackathons,
    workshops: workshops.map((w) => ({
      title: w.title,
      status: w.status,
      attendanceCount: w.attendance_count,
    })),
    achievements: achievements.map((a) => ({
      title: a.title,
      criteriaMet: a.criteria_met,
    })),
    recentLogs: recentLogs.map((l) => ({
      topic: l.topic,
      domain: l.domain,
      durationMinutes: l.duration_minutes,
      loggedAt: l.logged_at,
    })),
    recentReviews: recentReviews.map((r) => ({
      date: r.review_date,
      learned: r.learned_today,
      problems: r.problems_faced,
    })),
    previousDecisionsAndConversations: previousConvos,
  };
}

export async function generateMentorReply(params: {
  userId: string;
  mode: MentorMode;
  userMessage: string;
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<{ reply: string; providerUsed: string; context: RetrievedMentorContext }> {
  const context = buildMentorContext(params.userId);
  const modeMeta = MENTOR_MODES[params.mode] || MENTOR_MODES.ai_learning;

  const systemPrompt = [
    `You are NEXUS AI MENTOR, the personal engineering and growth mentor inside NEXUS 2027.`,
    `Personality: Professional, friendly, technically knowledgeable across AI and Electronics & Communication Engineering (ECE), encouraging yet realistic, beginner-friendly when teaching, honest about limitations, and focused on practical implementation.`,
    `Active Mentor Mode: ${modeMeta.label} — ${modeMeta.focusPrompt}`,
    `CRITICAL HONESTY RULE: You ONLY know what is present in the RETRIEVED USER CONTEXT below and the current conversation history. Do NOT invent or claim to remember anything that is not explicitly stored in the retrieved context. If a section is empty (e.g., no projects or no courses saved yet), acknowledge that honestly and guide the user to record it.`,
    ``,
    `RETRIEVED USER CONTEXT (from persistent database):`,
    JSON.stringify(context, null, 2),
  ].join('\n');

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;

      const contents = [
        ...params.history.slice(-12).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        {
          role: 'user',
          parts: [{ text: params.userMessage }],
        },
      ];

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 1400,
          },
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as any;
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && typeof text === 'string') {
          return {
            reply: text.trim(),
            providerUsed: `gemini:${model}`,
            context,
          };
        }
      }
    } catch (err) {
      console.error('Gemini API call failed, falling back to local context engine:', err);
    }
  }

  // Honest, context-grounded deterministic mentoring engine when GEMINI_API_KEY is not configured
  const reply = buildGroundedLocalMentorReply(params.mode, params.userMessage, context);
  return {
    reply,
    providerUsed: 'local_context_engine',
    context,
  };
}

function buildGroundedLocalMentorReply(
  mode: MentorMode,
  userMessage: string,
  ctx: RetrievedMentorContext
): string {
  const lower = userMessage.toLowerCase();
  const modeInfo = MENTOR_MODES[mode];

  const lines: string[] = [];
  lines.push(`**[${modeInfo.label} · Context-Grounded Mode]**`);
  lines.push(
    `_Note: Running on the local context-grounded engine (configure \`GEMINI_API_KEY\` on the server for live generative LLM responses). Everything below reflects only what is currently saved in your NEXUS 2027 database._\n`
  );

  lines.push(`Hi ${ctx.userName}, here is what I retrieved from your workspace to address your prompt:\n`);

  // Context snapshot summary
  const summaryBullets: string[] = [];
  if (ctx.profile.dailyFocus) summaryBullets.push(`- **Current Daily Focus:** ${ctx.profile.dailyFocus}`);
  if (ctx.courses.length > 0) {
    const active = ctx.courses.filter((c) => c.status !== 'completed');
    summaryBullets.push(
      `- **Courses Tracked:** ${ctx.courses.length} total (${active.length} active: ${active
        .slice(0, 3)
        .map((c) => `${c.title} [${c.completionPct}%]`)
        .join(', ') || 'all completed'})`
    );
  } else {
    summaryBullets.push(`- **Courses Tracked:** None recorded yet in AI Learning Academy.`);
  }

  if (ctx.skills.length > 0) {
    summaryBullets.push(
      `- **Skills Logged:** ${ctx.skills.length} total. Lowest proficiency / gaps: ${
        ctx.weaknessesAndGaps.slice(0, 3).join('; ') || 'No major gaps flagged yet'
      }.`
    );
  } else {
    summaryBullets.push(`- **Skills Logged:** None recorded yet.`);
  }

  if (ctx.projects.length > 0) {
    summaryBullets.push(
      `- **Projects:** ${ctx.projects.map((p) => `${p.title} (${p.stage}, ${p.progressPct}%)`).join(', ')}`
    );
  } else {
    summaryBullets.push(`- **Projects:** No projects saved yet in Innovation Lab.`);
  }

  if (ctx.goals.length > 0) {
    summaryBullets.push(
      `- **Active Goals:** ${ctx.goals
        .filter((g) => g.status === 'active')
        .slice(0, 3)
        .map((g) => `${g.title} (${g.progress}%)`)
        .join(', ') || 'No active goals'}`
    );
  }

  lines.push(summaryBullets.join('\n'));
  lines.push('');

  // Mode-specific practical guidance
  if (mode === 'ai_learning' || lower.includes('rag') || lower.includes('llm') || lower.includes('learn')) {
    lines.push(`### Practical AI Learning Guidance`);
    if (ctx.courses.length === 0) {
      lines.push(
        `1. Start in **AI Learning Academy** by logging any courses you have already taken or are currently studying, so we don't repeat basics.\n2. Pair every concept (e.g., Transformers → Embeddings → Vector Search → RAG → Tool-Calling Agents) with one small Python script.\n3. Log 30–60 minute focused sessions in Learning Logs with a confidence rating (1–5) so revision reminders stay accurate.`
      );
    } else {
      lines.push(
        `1. Focus first on advancing your active courses (${ctx.courses
          .filter((c) => c.status !== 'completed')
          .slice(0, 2)
          .map((c) => c.title)
          .join(', ') || 'your next module'}) by marking concrete lessons and recording practical exercises.\n2. Write concise implementation notes after each lesson—teaching a concept in your own words is also direct preparation for your student AI workshops.`
      );
    }
  } else if (mode === 'ece_technical' || lower.includes('vlsi') || lower.includes('esp32') || lower.includes('pcb') || lower.includes('verilog')) {
    lines.push(`### AI + ECE Integration Guidance`);
    const eceSkills = ctx.skills.filter((s) => s.domain === 'ece');
    if (eceSkills.length === 0) {
      lines.push(
        `1. Open **AI + ECE Integration Lab** and add skills you already know (e.g., Digital Electronics, Embedded C, KiCad, Verilog) with your honest current proficiency so your roadmap reflects reality.\n2. Pick one bridge track first—**TinyML on ESP32/microcontrollers** or **RTL/Verilog verification fundamentals**—and pair it with a small hardware or simulation mini-project in Wokwi, LTspice, or a Verilog simulator.`
      );
    } else {
      lines.push(
        `1. Prioritize closing the gaps you flagged in ECE: ${
          eceSkills
            .filter((s) => s.proficiency < 60)
            .slice(0, 3)
            .map((s) => `${s.name} (${s.proficiency}%)`)
            .join(', ') || 'refine your advanced simulation & verification exercises'
        }.\n2. Connect each ECE module to an AI workflow—for instance, quantized sensor anomaly detection on ESP32, or LLM-assisted SystemVerilog testbench generation.`
      );
    }
  } else if (mode === 'project_dev' || lower.includes('project') || lower.includes('hackathon') || lower.includes('workshop')) {
    lines.push(`### Project, Hackathon & Workshop Execution`);
    lines.push(
      `1. Define a crystal-clear **Problem Statement** before choosing tools—especially for hackathons, judges evaluate real-world utility and working prototypes over buzzwords.\n2. Break your active work into verifiable milestones in **Innovation & Project Lab** (Idea → Research → Planning → Development → Testing → Prototype).\n3. Keep architecture notes, challenges faced, and test results updated so your public portfolio and interview stories stay accurate.`
    );
  } else if (mode === 'career_industry' || lower.includes('intern') || lower.includes('resume') || lower.includes('linkedin') || lower.includes('interview')) {
    lines.push(`### Career, Internship & Networking Strategy`);
    lines.push(
      `1. Tailor your resume version per domain (AI Engineering vs Embedded AI vs VLSI/Hardware) and track every application in **Career & Internship Tracker**.\n2. In **Networking CRM**, focus on genuine curiosity—reference a specific engineering problem, article, or project when reaching out to founders, engineers, or faculty.\n3. Use your real shipped prototypes and workshop leadership as concrete proof of initiative during interviews.`
    );
  } else {
    lines.push(`### Accountability & Review Next Steps`);
    lines.push(
      `1. Look at your last recorded daily reviews (${ctx.recentReviews.length} logged recently) and identify one recurring bottleneck.\n2. Keep goals flexible around college exams, permissions, and hackathon calendars—consistency beats unrealistic numerical targets.\n3. Before ending today, log 5 minutes in **Daily Review** capturing what you learned, practised, and tomorrow's top 2 priorities.`
    );
  }

  return lines.join('\n');
}

export async function generateLinkedInDraft(params: {
  userId: string;
  contactId: string;
  purpose: string;
}): Promise<{ draft: string; providerUsed: string }> {
  const db = getDb();
  const contact = db
    .prepare('SELECT * FROM contacts WHERE id = ? AND user_id = ?')
    .get(params.contactId, params.userId) as any;

  if (!contact) {
    throw new Error('Contact not found');
  }

  const ctx = buildMentorContext(params.userId);
  const topProject = ctx.projects[0];
  const projectLine = topProject
    ? `I am currently building "${topProject.title}" (${topProject.stage} stage) combining ${topProject.aiIntegration || 'AI'} and ${topProject.eceIntegration || 'Electronics Engineering'}.`
    : `I am an ${ctx.profile.branch || 'Electronics & Communication Engineering'} student focusing on practical AI and hardware integration.`;

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const prompt = [
        `Draft a concise, respectful, authentic LinkedIn message (under 110 words) from ${ctx.userName} to ${contact.name} (${contact.designation} at ${contact.company}).`,
        `How connected: ${contact.how_connected || 'Professional interest in their work'}.`,
        `Purpose: ${params.purpose || 'Meaningful follow-up and learning from their engineering/leadership journey'}.`,
        `Sender real context: ${projectLine}`,
        `Rules: No flattery or spammy templates, no automated outreach tone, sound sincere and specific.`,
      ].join('\n');

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.65, maxOutputTokens: 300 },
        }),
      });
      if (response.ok) {
        const data = (await response.json()) as any;
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return { draft: text.trim(), providerUsed: `gemini:${model}` };
      }
    } catch {
      // Fall back cleanly
    }
  }

  const draft = [
    `Hi ${contact.name},`,
    ``,
    `I hope you're doing well. ${
      contact.how_connected
        ? `Following up after ${contact.how_connected}, I've been closely following your work as ${contact.designation || 'a leader'} at ${contact.company || 'your organization'}.`
        : `I've been following your work as ${contact.designation || 'a leader'} at ${contact.company || 'your organization'}${contact.industry ? ` in ${contact.industry}` : ''}.`
    }`,
    ``,
    `${projectLine} ${
      params.purpose
        ? `I'd love to ${params.purpose.trim()}.`
        : `If you have a few minutes sometime, I'd really value one piece of advice from your experience on building impactful real-world systems.`
    }`,
    ``,
    `Best regards,`,
    `${ctx.userName}`,
  ].join('\n');

  return { draft, providerUsed: 'local_context_engine' };
}

export async function generateReviewAnalysis(params: {
  userId: string;
  periodLabel: string;
  metricsSummary: Record<string, unknown>;
  userReflection: string;
}): Promise<{ analysis: string; providerUsed: string }> {
  const ctx = buildMentorContext(params.userId);
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const prompt = [
        `Analyze ${ctx.userName}'s ${params.periodLabel} performance in NEXUS 2027 based strictly on these recorded metrics and reflections:`,
        `METRICS: ${JSON.stringify(params.metricsSummary)}`,
        `REFLECTION: ${params.userReflection}`,
        `Provide: 1) Honest strengths observed, 2) Key bottleneck or gap, 3) 3 concrete, realistic recommendations for the next period.`,
      ].join('\n\n');

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.5, maxOutputTokens: 700 },
        }),
      });
      if (response.ok) {
        const data = (await response.json()) as any;
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return { analysis: text.trim(), providerUsed: `gemini:${model}` };
      }
    } catch {
      // Fallback
    }
  }

  const m = params.metricsSummary as Record<string, any>;
  const analysis = [
    `### NEXUS Mentor Analysis — ${params.periodLabel}`,
    `- **Recorded Activity:** ${m.learningHours ?? 0}h of logged study, ${m.tasksCompleted ?? 0} tasks completed, ${m.dailyReviewsCount ?? 0} daily reviews written.`,
    `- **Core Observation:** ${
      (m.learningHours ?? 0) > 0 || (m.tasksCompleted ?? 0) > 0
        ? `You maintained measurable forward progress. Ensure your logged hours align with your highest-priority skill gaps (${ctx.weaknessesAndGaps.slice(0, 2).join('; ') || 'none flagged yet'}).`
        : `Very little quantitative activity was logged in this period. Recording even short 25-minute sessions and daily takeaways helps identify real patterns.`
    }`,
    `- **Recommendations for Next Period:**`,
    `  1. Pick one primary AI or ECE skill gap to raise by +15% through hands-on exercises.`,
    `  2. Advance at least one milestone in your active project or upcoming competition/workshop.`,
    `  3. Schedule one meaningful follow-up in your Networking CRM or submit one well-researched opportunity.`,
  ].join('\n');

  return { analysis, providerUsed: 'local_context_engine' };
}
