import { dbAll, dbGet } from '../db/database.js';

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

export function getGeminiModelCandidates(): string[] {
  const custom = process.env.GEMINI_MODEL?.trim();
  return Array.from(
    new Set([custom, 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter(Boolean) as string[])
  );
}

export async function callOpenAiCompatibleChat(opts: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  userMessage: string;
  temperature: number;
}): Promise<string | null> {
  const res = await fetch(opts.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${opts.apiKey}`,
    },
    body: JSON.stringify({
      model: opts.model,
      messages: [
        { role: 'system', content: opts.systemPrompt },
        ...opts.history.slice(-12).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        { role: 'user', content: opts.userMessage },
      ],
      temperature: opts.temperature,
      max_tokens: 1400,
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as any;
  const text = data?.choices?.[0]?.message?.content;
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}

export async function generateMentorReply(params: {
  userId: string;
  mode: MentorMode;
  userMessage: string;
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<{ reply: string; providerUsed: string; context: RetrievedMentorContext }> {
  const context = await buildMentorContext(params.userId);
  const modeMeta = MENTOR_MODES[params.mode] || MENTOR_MODES.ai_learning;

  const systemPrompt = [
    `You are NEXUS AI MENTOR, the personal engineering and growth mentor inside NEXUS 2027.`,
    `Personality: Professional, friendly, technically knowledgeable across AI and Electronics & Communication Engineering (ECE), encouraging yet realistic, beginner-friendly when teaching, honest about limitations, and focused on practical implementation.`,
    `Active Mentor Mode: ${modeMeta.label} — ${modeMeta.focusPrompt}`,
    `CRITICAL HONESTY RULE: You ONLY know what is present in the RETRIEVED USER CONTEXT below and the current conversation history. Do NOT invent or claim to remember anything that is not explicitly stored in the retrieved context.`,
    ``,
    `RETRIEVED USER CONTEXT (from persistent database):`,
    JSON.stringify(context, null, 2),
  ].join('\n');

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const contents = [
      ...params.history.slice(-12).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: params.userMessage }] },
    ];
    for (const model of getGeminiModelCandidates()) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.6, maxOutputTokens: 1400 },
          }),
        });
        if (!response.ok) continue;
        const data = (await response.json()) as any;
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && typeof text === 'string') {
          return { reply: text.trim(), providerUsed: `gemini:${model}`, context };
        }
      } catch (err) {
        console.error(`Gemini (${model}) call failed, trying next candidate:`, err);
      }
    }
  }

  const openAiTargets = [
    process.env.GROQ_API_KEY?.trim()
      ? {
          endpoint: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: process.env.GROQ_API_KEY.trim(),
          model: process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile',
          label: 'groq',
        }
      : null,
    (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN)?.trim()
      ? {
          endpoint: 'https://ai-gateway.vercel.sh/v1/chat/completions',
          apiKey: (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN)!.trim(),
          model: process.env.AI_GATEWAY_MODEL?.trim() || 'google/gemini-2.5-flash',
          label: 'ai-gateway',
        }
      : null,
  ].filter(Boolean) as { endpoint: string; apiKey: string; model: string; label: string }[];

  for (const target of openAiTargets) {
    try {
      const text = await callOpenAiCompatibleChat({
        endpoint: target.endpoint,
        apiKey: target.apiKey,
        model: target.model,
        systemPrompt,
        history: params.history,
        userMessage: params.userMessage,
        temperature: 0.6,
      });
      if (text) {
        return { reply: text, providerUsed: `${target.label}:${target.model}`, context };
      }
    } catch (err) {
      console.error(`${target.label} mentor call failed, trying next fallback:`, err);
    }
  }

  const reply = buildGroundedLocalMentorReply(params.mode, params.userMessage, context);
  return { reply, providerUsed: 'local_context_engine', context };
}

function buildGroundedLocalMentorReply(
  mode: MentorMode,
  userMessage: string,
  ctx: RetrievedMentorContext
): string {
  const lower = userMessage.toLowerCase().trim();
  const firstName = ctx.userName?.split(' ')[0] || 'there';
  const isTelugu = /\b(nenu|naaku|ivala|repu|ela|em|gurinchi|chesanu|chupinchu)\b|[\u0C00-\u0C7F]/i.test(userMessage);

  // Warm greeting handling
  if (/^(hi|hello|hey|good\s+(?:morning|afternoon|evening)|namaste|ela\s+unnav|hi\s+nexus|hello\s+nexus)[!.,\s]*$/i.test(lower)) {
    const focusNote = ctx.profile.dailyFocus
      ? `Right now your focus is set to **${ctx.profile.dailyFocus}**.`
      : `Tell me what you're working on today or ask me to add tasks to your schedule.`;
    return isTelugu
      ? `Hey ${firstName}! Nenu baagunnanu, thanks for asking. ${focusNote} Eeroju manam em plan cheddam?`
      : `Hey ${firstName}! Great to see you. ${focusNote} How can I help you move forward today?`;
  }

  // Specific AI / ECE mentoring answers (without fabricating user data)
  if (/backpropagation|gradient\s+descent|neural\s+network/i.test(lower)) {
    return [
      `Great question, ${firstName}! **Backpropagation** is simply how a neural network figures out which weights caused an error and how much to adjust each one.`,
      ``,
      `1. **Forward pass:** Inputs flow through weights and activations to produce a prediction.`,
      `2. **Loss:** We measure how far off the prediction is from the true label.`,
      `3. **Backward pass (Chain Rule):** Starting from the loss, we compute gradients layer-by-layer backward so each weight shifts slightly in the direction that shrinks error.`,
      ``,
      `If you'd like, I can schedule a 30-minute Python micro-exercise to code a 2-layer backprop loop from scratch—just say _"Add code tiny backprop in Python to tomorrow's schedule"_.`,
    ].join('\n');
  }

  if (/confused|where\s+to\s+start|how\s+to\s+start|ai\s+agents?|tool\s+calling|rag|transformers?/i.test(lower)) {
    const projectHook =
      ctx.projects.length > 0
        ? `Since you're already building **${ctx.projects[0].title}**, connecting theory straight to your project will make it stick fast.`
        : `Pairing each concept with a 20-line Python script makes it much easier than passive reading.`;
    return [
      `Let's break this down calmly, ${firstName}. ${projectHook}`,
      ``,
      `- **If learning AI Agents:** Start with **structured JSON outputs -> tool calling -> conversation memory**, because those three pieces let an assistant actually take actions instead of just chatting.`,
      `- **If learning RAG / LLMs:** Build a tiny pipeline first: *chunk text -> create embeddings -> retrieve top-3 matches -> answer grounded strictly in those chunks*.`,
      ``,
      `Want me to add a focused 30-minute practice task for this to your schedule?`,
    ].join('\n');
  }

  const lines: string[] = [];
  lines.push(
    isTelugu
      ? `Hey ${firstName}! Mee workspace lo unna real details base chesukoni naa suggestion idigo:`
      : `Hey ${firstName}, glad you reached out! Based on what's currently in your NEXUS workspace, here is how I'd suggest approaching this:`
  );
  lines.push('');

  const summaryBullets: string[] = [];
  if (ctx.profile.dailyFocus) summaryBullets.push(`- **Current Focus:** ${ctx.profile.dailyFocus}`);
  if (ctx.courses.length > 0) {
    const active = ctx.courses.filter((c) => c.status !== 'completed');
    summaryBullets.push(
      `- **Courses:** ${active.length > 0 ? active.slice(0, 3).map((c) => `${c.title} (${c.completionPct}%)`).join(', ') : `${ctx.courses.length} completed`}`
    );
  }
  if (ctx.skills.length > 0 && ctx.weaknessesAndGaps.length > 0) {
    summaryBullets.push(`- **Skills to sharpen next:** ${ctx.weaknessesAndGaps.slice(0, 3).join('; ')}`);
  }
  if (ctx.projects.length > 0) {
    summaryBullets.push(`- **Active Projects:** ${ctx.projects.slice(0, 3).map((p) => `${p.title} (${p.stage}, ${p.progressPct}%)`).join(', ')}`);
  }
  if (summaryBullets.length > 0) {
    lines.push(summaryBullets.join('\n'));
    lines.push('');
  }

  if (mode === 'ece_technical' || /vlsi|esp32|pcb|verilog|embedded|tinyml|ece/i.test(lower)) {
    lines.push(
      `For your **ECE + AI track**, pick one concrete hardware-software bridge right now—like running TinyML on ESP32 or writing a clean Verilog testbench—and ship a small working simulation before adding complexity.`
    );
  } else if (mode === 'career_industry' || /intern|resume|linkedin|interview|career|job/i.test(lower)) {
    lines.push(
      `For **career & internships**, focus on 2–3 well-documented projects that show real problem-solving, keep your resume tailored for AI vs Embedded roles, and reach out warmly to engineers whose work genuinely interests you.`
    );
  } else if (mode === 'project_dev' || /project|hackathon|workshop|build/i.test(lower)) {
    lines.push(
      `To move faster on **projects & hackathons**, lock in one clear user problem first, break it into 2–3 small milestones, and finish an end-to-end working demo early.`
    );
  } else {
    lines.push(
      `Take it one step at a time—consistent 30–45 minute hands-on blocks beat long unfocused sessions. Tell me what you want to work on next and I can schedule it or help walk through the concepts with you!`
    );
  }

  return lines.join('\n');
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
      // fallback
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
  const ctx = await buildMentorContext(params.userId);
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
      // fallback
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
    `  3. Schedule one meaningful follow-up in Networking or submit one well-researched opportunity.`,
  ].join('\n');

  return { analysis, providerUsed: 'local_context_engine' };
}
