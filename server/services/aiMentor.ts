import { dbAll, dbGet } from '../db/database.js';
import { answerGeneralQuestionLocally } from './knowledgeService.js';
import type { DetectedLanguage, IntentCategory } from './intentService.js';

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

export async function buildMentorContext(userId: string): Promise<RetrievedMentorContext> {
  const [user, profile, goals, skills, courses, projects, hackathons, workshops, achievements, recentLogs, recentReviews, previousConvos] =
    await Promise.all([
      dbGet<{ full_name: string }>('SELECT full_name FROM users WHERE id = ?', [userId]),
      dbGet<any>('SELECT * FROM profiles WHERE user_id = ?', [userId]),
      dbAll<any>('SELECT title, category, timeframe, progress, status FROM goals WHERE user_id = ? ORDER BY updated_at DESC LIMIT 15', [userId]),
      dbAll<any>('SELECT name, domain, module, level, current_proficiency, gap_notes FROM skills WHERE user_id = ? ORDER BY current_proficiency ASC LIMIT 30', [userId]),
      dbAll<any>('SELECT title, category, provider, completion_pct, status FROM courses WHERE user_id = ? ORDER BY updated_at DESC LIMIT 15', [userId]),
      dbAll<any>('SELECT title, stage, progress_pct, ai_integration, ece_integration FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10', [userId]),
      dbAll<any>('SELECT name, status, theme FROM hackathons WHERE user_id = ? ORDER BY updated_at DESC LIMIT 8', [userId]),
      dbAll<any>('SELECT title, status, attendance_count FROM workshops WHERE user_id = ? ORDER BY updated_at DESC LIMIT 8', [userId]),
      dbAll<any>('SELECT title, criteria_met FROM achievements WHERE user_id = ? ORDER BY unlocked_at DESC LIMIT 10', [userId]),
      dbAll<any>('SELECT topic, domain, duration_minutes, logged_at FROM learning_logs WHERE user_id = ? ORDER BY logged_at DESC LIMIT 10', [userId]),
      dbAll<any>('SELECT review_date, learned_today, problems_faced FROM daily_reviews WHERE user_id = ? ORDER BY review_date DESC LIMIT 5', [userId]),
      dbAll<any>("SELECT title, mode, summary FROM mentor_conversations WHERE user_id = ? AND summary != '' ORDER BY updated_at DESC LIMIT 5", [userId]),
    ]);

  const weaknessesAndGaps = skills
    .filter((s) => (s.gap_notes && s.gap_notes.trim()) || s.current_proficiency < 40)
    .slice(0, 10)
    .map((s) => `${s.name} (${s.current_proficiency}%): ${s.gap_notes || 'Needs foundational practice'}`);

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

export function resolveFreeGeminiKey(): string {
  const explicit = process.env.GEMINI_API_KEY?.trim();
  if (explicit) return explicit;
  for (const candidate of [
    process.env.key?.trim(),
    process.env.KEY?.trim(),
    process.env.email?.trim(),
    process.env.EMAIL?.trim(),
  ]) {
    if (candidate && candidate.startsWith('AIza')) return candidate;
  }
  return '';
}

export function resolveFreeGroqKey(): string {
  const explicit = process.env.GROQ_API_KEY?.trim();
  if (explicit) return explicit;
  for (const candidate of [process.env.key?.trim(), process.env.KEY?.trim()]) {
    if (candidate && candidate.startsWith('gsk_')) return candidate;
  }
  return '';
}

export function getGeminiModelCandidates(): string[] {
  const custom = process.env.GEMINI_MODEL?.trim();
  return Array.from(
    new Set([custom, 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter(Boolean) as string[])
  );
}

export interface LlmCallOutcome {
  ok: boolean;
  text?: string;
  providerUsed: string;
  fallbackNotice?: string;
}

export async function fetchWithTimeoutRetry(
  url: string,
  init: RequestInit,
  timeoutMs = 15000,
  maxRetries = 1
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (res.status >= 500 && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network request timed out');
}

export function describeProviderFailure(providerLabel: string, status: number): string {
  if (status === 401 || status === 403) {
    return `${providerLabel} rejected the API key (HTTP ${status}). Verify your free API key in environment variables.`;
  }
  if (status === 429) {
    return `${providerLabel} free-tier rate limit reached (HTTP 429). Switched to built-in free assistant for this turn.`;
  }
  if (status >= 500) {
    return `${providerLabel} temporarily unavailable (HTTP ${status}). Switched to built-in free assistant for this turn.`;
  }
  return `${providerLabel} returned HTTP ${status}. Switched to built-in free assistant for this turn.`;
}

export async function generateFreeLlmText(opts: {
  systemPrompt?: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
  userMessage: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<LlmCallOutcome | null> {
  const temperature = opts.temperature ?? 0.6;
  const maxTokens = opts.maxTokens ?? 1400;
  const history = opts.history || [];
  let failureNotice: string | undefined;

  const geminiKey = resolveFreeGeminiKey();
  if (geminiKey) {
    const contents = [
      ...history.slice(-12).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: opts.userMessage }] },
    ];
    for (const model of getGeminiModelCandidates()) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
        const body: Record<string, unknown> = {
          contents,
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        };
        if (opts.systemPrompt) {
          body.systemInstruction = { parts: [{ text: opts.systemPrompt }] };
        }
        const response = await fetchWithTimeoutRetry(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!response.ok) {
          failureNotice = describeProviderFailure(`Google Gemini (${model})`, response.status);
          if (response.status === 401 || response.status === 403) break;
          continue;
        }
        const data = (await response.json()) as any;
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && typeof text === 'string' && text.trim()) {
          return { ok: true, text: text.trim(), providerUsed: `gemini:${model}` };
        }
      } catch (err: any) {
        failureNotice =
          err?.name === 'AbortError'
            ? `Google Gemini (${model}) timed out. Using built-in free assistant.`
            : `Google Gemini (${model}) network error. Using built-in free assistant.`;
      }
    }
  }

  const groqKey = resolveFreeGroqKey();
  if (groqKey) {
    const groqModel = process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
    try {
      const messages = [
        ...(opts.systemPrompt ? [{ role: 'system', content: opts.systemPrompt }] : []),
        ...history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: opts.userMessage },
      ];
      const res = await fetchWithTimeoutRetry('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: groqModel,
          messages,
          temperature,
          max_tokens: maxTokens,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as any;
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text === 'string' && text.trim()) {
          return { ok: true, text: text.trim(), providerUsed: `groq:${groqModel}` };
        }
      } else {
        failureNotice = describeProviderFailure(`Groq (${groqModel})`, res.status);
      }
    } catch (err: any) {
      failureNotice =
        err?.name === 'AbortError'
          ? `Groq (${groqModel}) timed out. Using built-in free assistant.`
          : `Groq (${groqModel}) network error. Using built-in free assistant.`;
    }
  }

  return failureNotice ? { ok: false, providerUsed: 'local_fallback', fallbackNotice: failureNotice } : null;
}

export async function generateMentorReply(params: {
  userId: string;
  mode: MentorMode;
  userMessage: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  intentCategory?: IntentCategory;
  language?: DetectedLanguage;
}): Promise<{ reply: string; providerUsed: string; context: RetrievedMentorContext; fallbackNotice?: string }> {
  const context = await buildMentorContext(params.userId);
  const modeMeta = MENTOR_MODES[params.mode] || MENTOR_MODES.ai_learning;
  const intent = params.intentCategory || 'technical_mentoring';

  const systemPrompt = [
    `You are NEXUS AI MENTOR, the personal engineering and growth mentor inside NEXUS 2027.`,
    `Personality: Calm, intelligent, professional, friendly, naturally conversational, never robotic or repetitive.`,
    `Active Mentor Mode: ${modeMeta.label} — ${modeMeta.focusPrompt}`,
    `IMPORTANT: You are a full conversational AI — NEVER answer general questions by saying "I am based on your database". Answer general technical or conceptual questions naturally using your engineering knowledge. Only reference RETRIEVED USER CONTEXT when personal progress, projects, or recommendations are relevant.`,
    ``,
    `RETRIEVED USER CONTEXT (from persistent database):`,
    JSON.stringify(context, null, 2),
  ].join('\n');

  const llm = await generateFreeLlmText({
    systemPrompt,
    history: params.history,
    userMessage: params.userMessage,
    temperature: 0.6,
    maxTokens: 1400,
  });
  if (llm?.ok && llm.text) {
    return { reply: llm.text, providerUsed: llm.providerUsed, context };
  }

  const reply = await buildGroundedLocalMentorReply(
    params.mode,
    params.userMessage,
    context,
    intent,
    params.language || 'en'
  );
  return {
    reply,
    providerUsed: 'local_context_engine',
    context,
    fallbackNotice: llm?.fallbackNotice,
  };
}

async function buildGroundedLocalMentorReply(
  mode: MentorMode,
  userMessage: string,
  ctx: RetrievedMentorContext,
  intent: IntentCategory,
  language: DetectedLanguage
): Promise<string> {
  const lower = userMessage.toLowerCase().trim();
  const firstName = ctx.userName?.split(' ')[0] || 'there';
  const isTelugu =
    language === 'te' ||
    language === 'te-en' ||
    /\b(nenu|naaku|ivala|repu|ela|em|gurinchi|chesanu|chupinchu)\b|[\u0C00-\u0C7F]/i.test(userMessage);

  // Casual greeting, conversational address ("Hi ChatGPT, can you speak to me?"), or capability check
  const isGreetingOrDirectChat =
    intent === 'general_conversation' ||
    /^(hi|hello|hey|yo|good\s+(?:morning|afternoon|evening)|namaste|namaskaram|ela\s+unnav|thanks|thank\s+you)/i.test(lower) ||
    /\b(speak\s+(?:to|with)\s+me|talk\s+(?:to|with)\s+me|chat\s+with\s+me|hear\s+me|listen\s+to\s+me|who\s+are\s+you|what\s+is\s+your\s+name|what\s+can\s+you\s+do|can\s+you\s+(?:speak|talk|hear|help))\b/i.test(
      lower
    );

  if (isGreetingOrDirectChat) {
    if (/\b(?:who\s+are\s+you|what\s+is\s+your\s+name|what\s+can\s+you\s+do)\b/i.test(lower)) {
      return isTelugu
        ? `Nenu **NEXUS AI** — mee personal engineering assistant & mentor. Nenu English mariyu తెలుగు lo matladagalanu, technical concepts explain chestanu, mee study logs & tasks update chestanu, mariyu projects track chestanu.`
        : `I'm **NEXUS AI**, your personal engineering assistant and mentor inside NEXUS 2027. I can talk with you in English or తెలుగు, explain AI & ECE concepts, research open-source papers/topics, and update your tasks, study logs, and projects directly.`;
    }
    const focusNote = ctx.profile.dailyFocus
      ? `Your active focus is **${ctx.profile.dailyFocus}**.`
      : `What would you like to talk about, learn, or get done today?`;
    return isTelugu
      ? `Hey ${firstName}! Nenu **NEXUS AI** — tappakunda maatladutanu! English leda తెలుగు lo edaina adagandi. ${focusNote}`
      : `Hey ${firstName}! I'm **NEXUS AI**, right here and listening. Yes, we can speak or chat in English, తెలుగు, or mixed Tenglish. ${focusNote}`;
  }

  // General Knowledge / Internet Research -> ONLY when truly asking an encyclopedic/concept/research question!
  if (intent === 'general_knowledge' || intent === 'internet_research') {
    const gen = await answerGeneralQuestionLocally({
      query: userMessage,
      language,
      intentCategory: intent,
    });
    return gen.reply;
  }

  // Career Confusion / Career Advice -> empathetic & practical guidance
  if (intent === 'career_guidance' || /confused.*career|career.*confused/i.test(lower)) {
    const projHint =
      ctx.projects.length > 0
        ? `You already have real momentum with **${ctx.projects[0].title}** (${ctx.projects[0].stage}).`
        : `Building 1–2 concrete projects will give you much clearer signals than overthinking job titles.`;
    return [
      `It's completely normal to feel unsure about career direction—especially across **AI** and **ECE**, where the options overlap. Here is a calm way to narrow it down:`,
      ``,
      `1. **Pick one primary lane for the next 60 days** instead of splitting attention everywhere:`,
      `   - **Applied AI & Agents:** Python, LLM APIs, RAG, tool calling, deployed web systems.`,
      `   - **Embedded AI / Edge Hardware:** ESP32/STM32, Embedded C, TinyML, sensors & PCB integration.`,
      `   - **VLSI & Verification:** Digital RTL in Verilog/SystemVerilog, verification, and EDA tools.`,
      `2. ${projHint}`,
      `3. **Validate by shipping:** Build one working 2-week demo in your top choice and notice what energizes you most.`,
      ``,
      `Which of those three directions feels closest to what you enjoy right now?`,
    ].join('\n');
  }

  // Curated local concept explainers ONLY (never blind Wikipedia search on general chat!)
  if (
    /\b(vlsi|embedded|backpropagation|neural|artificial intelligence|machine learning|tinyml|edge ai|space\s+technology|cubesat|satellite)\b/i.test(
      lower
    )
  ) {
    const gen = await answerGeneralQuestionLocally({
      query: userMessage,
      language,
      intentCategory: 'general_knowledge',
    });
    return gen.reply;
  }

  if (/confused|where\s+to\s+start|how\s+to\s+start|ai\s+agents?|tool\s+calling|rag|transformers?/i.test(lower)) {
    const projectHook =
      ctx.projects.length > 0
        ? `Since you're already building **${ctx.projects[0].title}**, connecting theory straight to your project will make it stick fast.`
        : `Pairing each concept with a 20-line Python script makes it much easier than passive reading.`;
    return [
      `Let's break this down calmly, ${firstName}. ${projectHook}`,
      ``,
      `- **Learning AI Agents:** Start with **structured outputs → tool calling → conversation memory**, because those three pieces turn a chat box into an action engine.`,
      `- **Learning RAG / LLMs:** Build a tiny loop first: *chunk text → retrieve top matches → answer grounded strictly in context*.`,
      ``,
      `Want me to add a focused 45-minute starter session to tomorrow's schedule?`,
    ].join('\n');
  }

  if (mode === 'ece_technical' || /vlsi|esp32|pcb|verilog|embedded|tinyml|ece/i.test(lower)) {
    const gapNote =
      ctx.weaknessesAndGaps.length > 0
        ? ` Keeping your current focus gaps in mind (${ctx.weaknessesAndGaps.slice(0, 2).join(', ')}), picking one concrete exercise is ideal.`
        : '';
    return `For your **ECE + AI track**, pick one focused hardware-software bridge right now—like running TinyML on ESP32 or writing a clean Verilog testbench—and verify it end-to-end.${gapNote} What exact topic or bug are you working through?`;
  }

  return isTelugu
    ? `Sure ${firstName}, nenu help chestanu. Meeru exact ga ee topic gurinchi matladali anukuntunnaro cheppandi — AI concepts, ECE/VLSI, projects, leda study plan edaina ok.`
    : `I'm ready to help, ${firstName}. Ask me about any technical concept, brainstorm a project idea, or tell me what you'd like to plan or update today.`;
}

export async function generateLinkedInDraft(params: {
  userId: string;
  contactId: string;
  purpose: string;
}): Promise<{ draft: string; providerUsed: string }> {
  const contact = await dbGet<any>('SELECT * FROM contacts WHERE id = ? AND user_id = ?', [
    params.contactId,
    params.userId,
  ]);

  if (!contact) {
    throw new Error('Contact not found');
  }

  const ctx = await buildMentorContext(params.userId);
  const topProject = ctx.projects[0];
  const projectLine = topProject
    ? `I am currently building "${topProject.title}" (${topProject.stage} stage) combining ${topProject.aiIntegration || 'AI'} and ${topProject.eceIntegration || 'Electronics Engineering'}.`
    : `I am an ${ctx.profile.branch || 'Electronics & Communication Engineering'} student focusing on practical AI and hardware integration.`;

  const prompt = [
    `Draft a concise, respectful, authentic LinkedIn message (under 110 words) from ${ctx.userName} to ${contact.name} (${contact.designation} at ${contact.company}).`,
    `How connected: ${contact.how_connected || 'Professional interest in their work'}.`,
    `Purpose: ${params.purpose || 'Meaningful follow-up and learning from their engineering/leadership journey'}.`,
    `Sender real context: ${projectLine}`,
    `Rules: No flattery or spammy templates, no automated outreach tone, sound sincere and specific.`,
  ].join('\n');

  const llm = await generateFreeLlmText({ userMessage: prompt, temperature: 0.65, maxTokens: 300 });
  if (llm?.ok && llm.text) return { draft: llm.text, providerUsed: llm.providerUsed };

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
  const ctx = await buildMentorContext(params.userId);
  const prompt = [
    `Analyze ${ctx.userName}'s ${params.periodLabel} performance in NEXUS 2027 based strictly on these recorded metrics and reflections:`,
    `METRICS: ${JSON.stringify(params.metricsSummary)}`,
    `REFLECTION: ${params.userReflection}`,
    `Provide: 1) Honest strengths observed, 2) Key bottleneck or gap, 3) 3 concrete, realistic recommendations for the next period.`,
  ].join('\n\n');

  const llm = await generateFreeLlmText({ userMessage: prompt, temperature: 0.5, maxTokens: 700 });
  if (llm?.ok && llm.text) return { analysis: llm.text, providerUsed: llm.providerUsed };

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
    `  3. Schedule one meaningful follow-up in Networking or submit one well-researched opportunity.`,
  ].join('\n');

  return { analysis, providerUsed: 'local_context_engine' };
}
