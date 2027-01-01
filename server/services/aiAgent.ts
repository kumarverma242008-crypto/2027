import { MENTOR_MODES, generateMentorReply, getGeminiModelCandidates, type MentorMode } from './aiMentor.js';
import {
  executeAgentTool,
  todayIso,
  tomorrowIso,
  type ExecutedAgentAction,
} from './actionService.js';
import {
  normalizeBilingualInput,
  sanitizeAgentTextInput,
  type DetectedLanguage,
} from './intentService.js';
import {
  retrieveRelevantMemory,
  getProactiveInsights,
  saveMemoryFact,
  type ProactiveSuggestion,
} from './memoryService.js';

export type { ExecutedAgentAction };

export interface AgentTurnResult {
  reply: string;
  language: DetectedLanguage;
  actions: ExecutedAgentAction[];
  navigationRoute?: string;
  requiresConfirmation?: {
    tool: string;
    prompt: string;
    args: Record<string, any>;
  };
  proactiveSuggestions: ProactiveSuggestion[];
  memoryUsed: {
    profileNotesCount: number;
    activityNotesCount: number;
    conversationNotesCount: number;
  };
  providerUsed: string;
  context: any;
}

const GEMINI_TOOL_DECLARATIONS = [
  {
    name: 'record_daily_activity',
    description:
      'Record a learning session, practice activity, coding problems solved, or daily engineering work into learning_logs and daily_reviews (with duplicate protection).',
    parameters: {
      type: 'OBJECT',
      properties: {
        topic: { type: 'STRING' },
        domain: { type: 'STRING', enum: ['ai', 'ece', 'coding', 'personal'] },
        duration_minutes: { type: 'NUMBER' },
        date: { type: 'STRING' },
        notes: { type: 'STRING' },
        update_focus: { type: 'BOOLEAN' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'update_learning_progress',
    description:
      'Update course progress or record completion of a specific module (do NOT mark the whole course 100% if only one module was finished).',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        module_name: { type: 'STRING' },
        completion_pct: { type: 'NUMBER' },
        category: { type: 'STRING' },
        provider: { type: 'STRING' },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_task',
    description: 'Create or schedule one or more tasks for today, tomorrow, or a specific date.',
    parameters: {
      type: 'OBJECT',
      properties: {
        when: { type: 'STRING', enum: ['today', 'tomorrow'] },
        due_date: { type: 'STRING' },
        title: { type: 'STRING' },
        tasks: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              category: { type: 'STRING' },
              priority: { type: 'STRING', enum: ['low', 'medium', 'high', 'urgent'] },
              estimated_minutes: { type: 'NUMBER' },
              due_date: { type: 'STRING' },
            },
            required: ['title'],
          },
        },
      },
    },
  },
  {
    name: 'complete_task',
    description: 'Mark an existing pending task as completed by matching its title.',
    parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' } }, required: ['title'] },
  },
  {
    name: 'move_unfinished_tasks_tomorrow',
    description: 'Move today unfinished tasks to tomorrow (only run bulk update after confirmation).',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'set_daily_focus',
    description: "Set today's primary focus on the Command Centre.",
    parameters: { type: 'OBJECT', properties: { focus: { type: 'STRING' } }, required: ['focus'] },
  },
  {
    name: 'create_project',
    description: 'Create and save a new engineering or AI project in Innovation & Project Lab.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        problem_statement: { type: 'STRING' },
        category: { type: 'STRING' },
        description: { type: 'STRING' },
        ai_integration: { type: 'STRING' },
        ece_integration: { type: 'STRING' },
        technologies: { type: 'ARRAY', items: { type: 'STRING' } },
        tags: { type: 'ARRAY', items: { type: 'STRING' } },
        stage: { type: 'STRING' },
        is_public: { type: 'BOOLEAN' },
        milestones: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_project_progress',
    description: 'Update progress percentage or stage of an existing project.',
    parameters: {
      type: 'OBJECT',
      properties: { title: { type: 'STRING' }, progress_pct: { type: 'NUMBER' }, stage: { type: 'STRING' } },
      required: ['title'],
    },
  },
  {
    name: 'add_project_milestone',
    description: 'Add a milestone to an existing project.',
    parameters: {
      type: 'OBJECT',
      properties: { project_title: { type: 'STRING' }, milestone_title: { type: 'STRING' }, due_date: { type: 'STRING' } },
      required: ['project_title', 'milestone_title'],
    },
  },
  {
    name: 'update_skill_level',
    description: 'Add or update an AI, ECE, coding, or personal skill proficiency and gap notes.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        domain: { type: 'STRING', enum: ['ai', 'ece', 'personal', 'coding'] },
        module: { type: 'STRING' },
        current_proficiency: { type: 'NUMBER' },
        gap_notes: { type: 'STRING' },
        revision_status: { type: 'STRING' },
      },
      required: ['name'],
    },
  },
  {
    name: 'create_goal',
    description: 'Create a flexible goal with optional milestones.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        category: { type: 'STRING' },
        timeframe: { type: 'STRING', enum: ['long_term', 'annual', 'quarterly', 'monthly', 'weekly'] },
        description: { type: 'STRING' },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_hackathon',
    description: 'Add a hackathon to Hackathon Hub.',
    parameters: {
      type: 'OBJECT',
      properties: { name: { type: 'STRING' }, organizer: { type: 'STRING' }, theme: { type: 'STRING' }, registration_deadline: { type: 'STRING' } },
      required: ['name'],
    },
  },
  {
    name: 'update_hackathon_status',
    description: 'Update status or result of an existing hackathon.',
    parameters: {
      type: 'OBJECT',
      properties: { name: { type: 'STRING' }, status: { type: 'STRING' }, result: { type: 'STRING' } },
      required: ['name', 'status'],
    },
  },
  {
    name: 'add_workshop',
    description: 'Plan an AI workshop in Workshop Management.',
    parameters: {
      type: 'OBJECT',
      properties: { title: { type: 'STRING' }, organization: { type: 'STRING' }, proposed_date: { type: 'STRING' } },
      required: ['title'],
    },
  },
  {
    name: 'update_workshop_status',
    description: 'Update workshop permission/schedule/completion status and attendance.',
    parameters: {
      type: 'OBJECT',
      properties: { title: { type: 'STRING' }, status: { type: 'STRING' }, attendance_count: { type: 'NUMBER' } },
      required: ['title', 'status'],
    },
  },
  {
    name: 'add_professional_connection',
    description: 'Save a professional networking contact and follow-up date.',
    parameters: {
      type: 'OBJECT',
      properties: { name: { type: 'STRING' }, designation: { type: 'STRING' }, company: { type: 'STRING' }, follow_up_date: { type: 'STRING' } },
      required: ['name'],
    },
  },
  {
    name: 'create_career_application',
    description: 'Track an internship or career opportunity.',
    parameters: {
      type: 'OBJECT',
      properties: { company: { type: 'STRING' }, job_title: { type: 'STRING' }, domain: { type: 'STRING' }, status: { type: 'STRING' } },
      required: ['company', 'job_title'],
    },
  },
  {
    name: 'save_daily_review',
    description: "Save today's reflection, learnings, practised work, blockers, and tomorrow priorities.",
    parameters: {
      type: 'OBJECT',
      properties: {
        learned_today: { type: 'STRING' },
        practised_today: { type: 'STRING' },
        problems_faced: { type: 'STRING' },
        observations: { type: 'STRING' },
        tomorrow_priorities: { type: 'ARRAY', items: { type: 'STRING' } },
      },
    },
  },
  {
    name: 'save_memory_fact',
    description: 'Persist an important personal goal, preference, weakness, or decision into long-term NEXUS memory.',
    parameters: {
      type: 'OBJECT',
      properties: {
        category: { type: 'STRING', enum: ['profile', 'activity', 'conversation'] },
        content: { type: 'STRING' },
        pinned: { type: 'BOOLEAN' },
      },
      required: ['content'],
    },
  },
  {
    name: 'retrieve_daily_progress',
    description: 'Retrieve actual completed tasks, learning sessions, and reviews for today or a specific date.',
    parameters: { type: 'OBJECT', properties: { date: { type: 'STRING' } } },
  },
  {
    name: 'retrieve_weekly_progress',
    description: 'Calculate total learning hours, domain breakdown, and completed tasks over the past 7 days.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'retrieve_monthly_progress',
    description: 'Retrieve monthly statistics and compare against the previous month.',
    parameters: { type: 'OBJECT', properties: { month_name: { type: 'STRING' }, month_key: { type: 'STRING' } } },
  },
  {
    name: 'retrieve_dashboard_statistics',
    description: 'Retrieve live pending tasks, active projects, incomplete goals, ECE skill gaps, courses, and hackathons.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'navigate_to_dashboard',
    description:
      'Navigate the user to an existing dashboard page (valid routes: /, /academy, /ece-lab, /projects, /hackathons, /workshops, /networking, /career, /skills, /goals, /reviews, /analytics, /settings, /mentor, /nexus-ai).',
    parameters: {
      type: 'OBJECT',
      properties: {
        route: { type: 'STRING' },
        label: { type: 'STRING' },
      },
      required: ['route'],
    },
  },
];

function toOpenAiSchema(param: any): any {
  if (!param || typeof param !== 'object') return param;
  const copy: any = { ...param };
  if (typeof copy.type === 'string') copy.type = copy.type.toLowerCase();
  if (copy.properties) {
    const nextProps: Record<string, any> = {};
    for (const [k, v] of Object.entries(copy.properties)) {
      nextProps[k] = toOpenAiSchema(v);
    }
    copy.properties = nextProps;
  }
  if (copy.items) copy.items = toOpenAiSchema(copy.items);
  return copy;
}

export async function runAgentTurn(params: {
  userId: string;
  mode: MentorMode;
  userMessage: string;
  preferredLanguage?: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  confirmedAction?: { tool: string; args?: Record<string, any> };
}): Promise<AgentTurnResult> {
  const cleanMessage = sanitizeAgentTextInput(params.userMessage);
  const normalized = normalizeBilingualInput(cleanMessage, params.preferredLanguage);
  const memoryBundle = await retrieveRelevantMemory(params.userId, cleanMessage);
  const proactiveSuggestions = await getProactiveInsights(params.userId);
  const modeMeta = MENTOR_MODES[params.mode] || MENTOR_MODES.ai_learning;
  const actions: ExecutedAgentAction[] = [];
  let navigationRoute: string | undefined;
  let requiresConfirmation: AgentTurnResult['requiresConfirmation'];

  const memoryUsed = {
    profileNotesCount: memoryBundle.savedMemoryNotes.profile.length,
    activityNotesCount: memoryBundle.savedMemoryNotes.activity.length,
    conversationNotesCount: memoryBundle.savedMemoryNotes.conversation.length,
  };

  // Execute explicitly confirmed bulk/sensitive action first
  if (params.confirmedAction?.tool) {
    const exec = await executeAgentTool(params.userId, params.confirmedAction.tool, params.confirmedAction.args || {}, {
      confirmed: true,
    });
    if (exec.action) actions.push(exec.action);
    return {
      reply: exec.action
        ? `Confirmed and completed: **${exec.action.label}** — ${exec.action.detail}.`
        : 'Confirmed action processed.',
      language: normalized.language,
      actions,
      proactiveSuggestions,
      memoryUsed,
      providerUsed: 'confirmed_action_engine',
      context: memoryBundle.profileMemory,
    };
  }

  // Handle clear ambiguity before guessing or mutating DB (Test 10)
  if (normalized.isAmbiguous && normalized.clarificationPrompt) {
    return {
      reply: normalized.clarificationPrompt,
      language: normalized.language,
      actions: [],
      proactiveSuggestions,
      memoryUsed,
      providerUsed: 'nexus_ai_clarifier',
      context: memoryBundle.profileMemory,
    };
  }

  const langDirective =
    normalized.language === 'te'
      ? 'Respond in clear, natural Telugu (preserving technical terms like Python, AI Agents, VLSI, PCB, Embedded Systems in English).'
      : normalized.language === 'te-en'
      ? 'Respond naturally in conversational Telugu-English mixed language (or crisp English if clearer), keeping technical terms intact and matching the user tone.'
      : 'Respond in crisp, natural, JARVIS-inspired professional English.';

  const systemPrompt = [
    `You are NEXUS AI — Personal AI Assistant, Learning Mentor, Career Assistant, and Productivity Manager inside NEXUS 2027 (inspired by JARVIS: calm, intelligent, natural, never robotic or repetitive).`,
    `Active Mentor Mode: ${modeMeta.label} — ${modeMeta.focusPrompt}`,
    `Today: ${todayIso()} | Tomorrow: ${tomorrowIso()}`,
    `LANGUAGE RULE: ${langDirective}`,
    `SECURITY & HONESTY RULES:`,
    `- Only state facts present in tool outputs or RETRIEVED PERSISTENT MEMORY below. Never invent numbers, activities, or completion status.`,
    `- Do NOT call database mutation tools for general knowledge questions.`,
    `- Never mark an entire course 100% complete when only one module was finished.`,
    `- If the user gives an ambiguous instruction, ask one brief clarifying question instead of guessing.`,
    `- For navigation requests ("Open my ECE dashboard", "Show my career progress", etc.), call navigate_to_dashboard with the exact route.`,
    `- Do not add generic motivational fluff after every instruction.`,
    ``,
    `RETRIEVED PERSISTENT MEMORY:`,
    JSON.stringify(memoryBundle, null, 2),
  ].join('\n');

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const baseContents: any[] = [
      ...params.history.slice(-12).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: cleanMessage }] },
    ];

    for (const model of getGeminiModelCandidates()) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
        const contents = [...baseContents];
        let shouldTryNextModel = false;

        for (let step = 0; step < 5; step++) {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              tools: [{ functionDeclarations: GEMINI_TOOL_DECLARATIONS }],
              generationConfig: { temperature: 0.4, maxOutputTokens: 1400 },
            }),
          });

          if (!res.ok) {
            if (step === 0) shouldTryNextModel = true;
            break;
          }
          const data = (await res.json()) as any;
          const candidateParts = data?.candidates?.[0]?.content?.parts || [];
          const fnCalls = candidateParts.filter((p: any) => p.functionCall);

          if (fnCalls.length === 0) {
            const text = candidateParts
              .map((p: any) => p.text || '')
              .join('\n')
              .trim();
            if (text) {
              return {
                reply: text,
                language: normalized.language,
                actions,
                navigationRoute,
                requiresConfirmation,
                proactiveSuggestions,
                memoryUsed,
                providerUsed: `nexus-ai-gemini:${model}`,
                context: memoryBundle.profileMemory,
              };
            }
            break;
          }

          contents.push({ role: 'model', parts: candidateParts });
          const fnResponses: any[] = [];
          for (const fc of fnCalls) {
            const callName = fc.functionCall.name;
            const callArgs = fc.functionCall.args || {};
            const exec = await executeAgentTool(params.userId, callName, callArgs);
            if (exec.action) actions.push(exec.action);
            if (exec.navigationRoute) navigationRoute = exec.navigationRoute;
            if (exec.requiresConfirmation) requiresConfirmation = exec.requiresConfirmation;
            fnResponses.push({
              functionResponse: {
                name: callName,
                response: exec.result,
              },
            });
          }
          contents.push({ role: 'user', parts: fnResponses });
        }

        if (!shouldTryNextModel) break;
      } catch (err) {
        console.error(`Gemini (${model}) NEXUS AI failed, trying next model:`, err);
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

  if (openAiTargets.length > 0) {
    const oaiTools = GEMINI_TOOL_DECLARATIONS.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: toOpenAiSchema(t.parameters),
      },
    }));

    for (const target of openAiTargets) {
      try {
        const oaiMessages: any[] = [
          { role: 'system', content: systemPrompt },
          ...params.history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
          { role: 'user', content: cleanMessage },
        ];
        let shouldTryNextProvider = false;

        for (let step = 0; step < 5; step++) {
          const res = await fetch(target.endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${target.apiKey}`,
            },
            body: JSON.stringify({
              model: target.model,
              messages: oaiMessages,
              tools: oaiTools,
              temperature: 0.4,
              max_tokens: 1400,
            }),
          });

          if (!res.ok) {
            if (step === 0) shouldTryNextProvider = true;
            break;
          }
          const data = (await res.json()) as any;
          const choice = data?.choices?.[0]?.message;
          const toolCalls = Array.isArray(choice?.tool_calls) ? choice.tool_calls : [];

          if (toolCalls.length === 0) {
            const text = typeof choice?.content === 'string' ? choice.content.trim() : '';
            if (text) {
              return {
                reply: text,
                language: normalized.language,
                actions,
                navigationRoute,
                requiresConfirmation,
                proactiveSuggestions,
                memoryUsed,
                providerUsed: `${target.label}:${target.model}`,
                context: memoryBundle.profileMemory,
              };
            }
            break;
          }

          oaiMessages.push(choice);
          for (const tc of toolCalls) {
            const callName = tc?.function?.name || '';
            let callArgs: Record<string, any> = {};
            try {
              callArgs = tc?.function?.arguments ? JSON.parse(tc.function.arguments) : {};
            } catch {
              callArgs = {};
            }
            const exec = await executeAgentTool(params.userId, callName, callArgs);
            if (exec.action) actions.push(exec.action);
            if (exec.navigationRoute) navigationRoute = exec.navigationRoute;
            if (exec.requiresConfirmation) requiresConfirmation = exec.requiresConfirmation;
            oaiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              content: JSON.stringify(exec.result),
            });
          }
        }

        if (!shouldTryNextProvider) break;
      } catch (err) {
        console.error(`${target.label} NEXUS AI failed, trying next fallback:`, err);
      }
    }
  }

  const local = await runLocalBilingualEngine(params.userId, params.mode, cleanMessage, normalized, params.history);
  return {
    reply: local.reply,
    language: normalized.language,
    actions: local.actions,
    navigationRoute: local.navigationRoute,
    requiresConfirmation: local.requiresConfirmation,
    proactiveSuggestions,
    memoryUsed,
    providerUsed: 'nexus-ai-local-bilingual',
    context: memoryBundle.profileMemory,
  };
}

async function runLocalBilingualEngine(
  userId: string,
  mode: MentorMode,
  rawMessage: string,
  normalized: ReturnType<typeof normalizeBilingualInput>,
  history: { role: 'user' | 'assistant'; content: string }[]
): Promise<{
  reply: string;
  actions: ExecutedAgentAction[];
  navigationRoute?: string;
  requiresConfirmation?: AgentTurnResult['requiresConfirmation'];
}> {
  const actions: ExecutedAgentAction[] = [];
  let navigationRoute: string | undefined;
  let requiresConfirmation: AgentTurnResult['requiresConfirmation'];
  const lower = normalized.normalizedLower;
  const isTeluguTone = normalized.isTeluguOrMixed;

  const strippedPolite = rawMessage
    .replace(
      /^(?:(?:hey|hi|hello)\s+)?(?:nexus(?:\s+ai)?[,\s]+)?(?:can\s+you\s+(?:please\s+)?|could\s+you\s+(?:please\s+)?|would\s+you\s+(?:please\s+)?|will\s+you\s+(?:please\s+)?|please\s+|i\s+want\s+(?:you\s+)?to\s+|i'd\s+like\s+to\s+|help\s+me\s+(?:to\s+)?)+/i,
      ''
    )
    .replace(/[?!.]+$/g, '')
    .trim();

  // 1. Direct Dashboard Navigation Command (Test 4)
  if (normalized.requestedRoute) {
    const exec = await executeAgentTool(userId, 'navigate_to_dashboard', normalized.requestedRoute);
    if (exec.action) actions.push(exec.action);
    navigationRoute = exec.navigationRoute;
    return {
      reply: isTeluguTone
        ? `Sure! **${normalized.requestedRoute.label}** open chestunnanu.`
        : `Right away! Opening **${normalized.requestedRoute.label}** for you.`,
      actions,
      navigationRoute,
    };
  }

  // 1b. Multi-Turn Slot Filling: resolve follow-up replies when NEXUS AI previously asked for a task or project name
  const lastAssistantMsg = [...history].reverse().find((m) => m.role === 'assistant')?.content || '';
  const isCancelOrNewQuestion =
    /^(?:no|cancel|never\s*mind|skip|what|how|which|who|why|when|where|hi|hello)\b/i.test(strippedPolite) ||
    /\?$/.test(rawMessage.trim());

  if (!isCancelOrNewQuestion && strippedPolite.length >= 2) {
    if (/what task would you like me to put down for (tomorrow|today)|repati \(tomorrow\) schedule lo ee task add cheyali|ivala schedule lo ee task add cheyali/i.test(lastAssistantMsg)) {
      const slotWhen = /repati|tomorrow/i.test(lastAssistantMsg) ? 'tomorrow' : 'today';
      const titleClean = strippedPolite.replace(/^(?:add|schedule|put|its|it's|task\s*:?)\s+/i, '').trim();
      if (titleClean.length >= 2) {
        const exec = await executeAgentTool(userId, 'create_task', { title: titleClean, when: slotWhen });
        if (exec.action) actions.push(exec.action);
        const dateLabel = slotWhen === 'tomorrow' ? `tomorrow (${tomorrowIso()})` : `today (${todayIso()})`;
        return {
          reply: isTeluguTone
            ? `Done! **${titleClean}** ni mee ${slotWhen === 'tomorrow' ? 'repati' : 'ivala'} schedule (${dateLabel}) lo add chesanu. Inka emaina add cheyalante cheppandi!`
            : `Got it! I've added **${titleClean}** to your schedule for **${dateLabel}**. Let me know if you'd like to break it into steps or add another task!`,
          actions,
        };
      }
    }

    if (/what would you like to name your new project/i.test(lastAssistantMsg)) {
      const projClean = strippedPolite.replace(/^(?:name\s+it|call\s+it|project\s*:?)\s+/i, '').trim();
      if (projClean.length >= 2) {
        const exec = await executeAgentTool(userId, 'create_project', { title: projClean, stage: 'idea' });
        if (exec.action) actions.push(exec.action);
        return {
          reply: `Awesome! I've created your project **${projClean}** in the Innovation & Projects Lab. Whenever you're ready, tell me its technologies or milestones and I'll organize those too.`,
          actions,
        };
      }
    }
  }

  // 2. Remember explicit personal memory instruction ("remember that I ...", "naa weakness ...", "gurthupettuko ...")
  const rememberMatch = strippedPolite.match(/(?:remember(?:\s+that)?|note\s+that|gurthupettuko|save\s+(?:to\s+)?memory)\s*:?\s*(.+)/i);
  if (rememberMatch && rememberMatch[1].trim().length >= 5) {
    const exec = await executeAgentTool(userId, 'save_memory_fact', {
      category: 'profile',
      content: rememberMatch[1].trim(),
      pinned: true,
    });
    if (exec.action) actions.push(exec.action);
    return {
      reply: `Got it — I've saved that to your persistent NEXUS memory: _"${rememberMatch[1].trim()}"_.`,
      actions,
    };
  }

  // 3. Bulk Move Unfinished Tasks (Confirmation-Gated)
  if (/\b(move|shift|reschedule)\b.*\b(unfinished|remaining|pending|incomplete)\b.*\btasks?\b.*\btomorrow\b/i.test(lower)) {
    const exec = await executeAgentTool(userId, 'move_unfinished_tasks_tomorrow', {});
    if (exec.requiresConfirmation) {
      requiresConfirmation = exec.requiresConfirmation;
      return {
        reply: exec.requiresConfirmation.prompt,
        actions,
        requiresConfirmation,
      };
    }
    return {
      reply: 'You have no unfinished tasks scheduled for today—you are all caught up!',
      actions,
    };
  }

  // 4. Course Partial Module Completion ("AI agents course lo first module complete chesanu" / "completed module 1 of ...")
  const moduleMatch =
    rawMessage.match(/(?:completed|finished|did)\s+(?:the\s+)?(first|second|third|fourth|module\s*\d+|part\s*\d+|lesson\s*\d+)\s+(?:in|of|from)\s+([^.\n]+)/i) ||
    rawMessage.match(/([a-z0-9\s\-]+?)\s+course\s+lo\s+(first|second|third|1st|2nd|3rd|module\s*\d+|lesson\s*\d+)\s+(?:module\s*)?(?:complete|finish|chesanu)/i);
  if (moduleMatch) {
    const isTenglishForm = /course\s+lo/i.test(moduleMatch[0]);
    const courseName = (isTenglishForm ? moduleMatch[1] : moduleMatch[2])
      .replace(/^(?:nenu|neenu|ivala|ivaala|eroju|today|my)\s+/gi, '')
      .replace(/^(?:nenu|neenu|ivala|ivaala|eroju|today|my)\s+/gi, '')
      .replace(/\bcourse\b/i, '')
      .replace(/[.!?]+$/, '')
      .trim();
    const moduleLabel = (isTenglishForm ? `${moduleMatch[2]} module` : moduleMatch[1]).replace(/[.!?]+$/, '').trim();
    const cExec = await executeAgentTool(userId, 'update_learning_progress', {
      title: courseName,
      module_name: moduleLabel,
    });
    if (cExec.action) actions.push(cExec.action);
    const aExec = await executeAgentTool(userId, 'record_daily_activity', {
      topic: `${courseName} (${moduleLabel})`,
      duration_minutes: 30,
    });
    if (aExec.action) actions.push(aExec.action);

    const pct = cExec.result.completion_pct ?? 25;
    return {
      reply: isTeluguTone
        ? `Super! **${courseName}** lo **${moduleLabel}** complete chesinattu update chesanu (Course progress: **${pct}%**, full course complete ani mark cheyaledu) mariyu ivala activity lo save chesanu.`
        : `Nice job! I updated **${courseName}** — marked **${moduleLabel}** completed (course progress is now **${pct}%**, not 100%) and logged your study session for today.`,
      actions,
    };
  }

  // 5. Create Project (supports polite phrasings too)
  const projectMatch = strippedPolite.match(
    /(?:create|add|start|make|build)\s+(?:a\s+)?(?:new\s+)?project\s*(?:called|named|titled|:)?\s*["']?([^"'\n.;]+)["']?/i
  );
  if (projectMatch) {
    const rawTitle = projectMatch[1]
      .replace(/\s+(?:and\s+)?publish\s+it.*$/i, '')
      .replace(/\s+(?:with|using)\s+.*$/i, '')
      .trim();
    if (/^(?:for\s+me|in\s+nexus|please|here)?$/i.test(rawTitle) || rawTitle.length < 2) {
      return {
        reply: `Sure! What would you like to name your new project? (You can also mention the tech stack or whether to publish it to your public portfolio.)`,
        actions: [],
      };
    }
    const isPublic = /\bpublish\b|\bpublic\b/i.test(rawMessage);
    const tags: string[] = [];
    if (/\bai\b|tinyml|rag|llm|ml/i.test(rawMessage)) tags.push('AI');
    if (/esp32|arduino|embedded|sensor|iot/i.test(rawMessage)) tags.push('Embedded Systems');
    if (/vlsi|verilog|rtl/i.test(rawMessage)) tags.push('VLSI');
    if (/pcb|kicad/i.test(rawMessage)) tags.push('PCB');
    if (tags.length === 0) tags.push('Interdisciplinary');

    const exec = await executeAgentTool(userId, 'create_project', {
      title: rawTitle,
      description: rawMessage,
      tags,
      stage: 'idea',
      is_public: isPublic,
    });
    if (exec.action) actions.push(exec.action);
  }

  // 6. Natural Task Scheduling (handles single, multi-item, polite, and slot-prompt requests for Today/Tomorrow)
  const multiTaskTrigger =
    /(?:schedule|add|create|plan|put)\s+(?:my\s+)?(?:daily\s+)?tasks?(?:\s+(?:to|for|in)\s+(?:my\s+)?(?:schedule\s+(?:for\s+)?)?(today|tomorrow))?\s*[:\-]\s*([\s\S]+)/i.exec(
      strippedPolite
    ) ||
    /(?:tomorrow(?:'s)?\s+(?:work|schedule|tasks?|plan)|today(?:'s)?\s+(?:work|schedule|tasks?|plan))\s*[:\-]\s*([\s\S]+)/i.exec(
      strippedPolite
    );
  if (multiTaskTrigger && !projectMatch) {
    const rawWhen = multiTaskTrigger[1]?.toLowerCase() || (/\btomorrow\b|\brepu\b|\brepati\b/i.test(multiTaskTrigger[0]) ? 'tomorrow' : 'today');
    const when = rawWhen === 'tomorrow' ? 'tomorrow' : 'today';
    const rawList = (multiTaskTrigger[2] || multiTaskTrigger[1])
      .split(/\n|,|\band\b|;/i)
      .map((s) => s.replace(/^[\d.\-*•\s]+/, '').trim())
      .filter((s) => s.length >= 2 && s.length <= 140);
    if (rawList.length > 0) {
      const exec = await executeAgentTool(userId, 'create_task', {
        when,
        tasks: rawList.map((t) => ({ title: t })),
      });
      if (exec.action) actions.push(exec.action);
    }
  }

  const looksLikeTaskAction =
    !/^(?:what|how|which|who|why|when|where|show|am\s+i|is\s+there|are\s+there|list|tell\s+me|did\s+i)\b/i.test(
      strippedPolite
    ) &&
    (/\b(?:add|create|put|plan|set|remind)\b/i.test(strippedPolite) ||
      /^schedule\b/i.test(strippedPolite) ||
      /\bschedule\s+(?:a|my|the|chey|cheyi)\b/i.test(strippedPolite));

  const singleTaskNaturalMatch =
    !projectMatch &&
    actions.length === 0 &&
    looksLikeTaskAction &&
    /\b(?:tomorrow|today|repu|repati|ivala|eroju|schedule|task)\b/i.test(strippedPolite);

  if (singleTaskNaturalMatch) {
    const isTomorrowTarget = /\b(tomorrow(?:'s)?|repu|repati|నెక్స్ట్ డే|రేపు|రేపటి)\b/i.test(strippedPolite);
    const when: 'today' | 'tomorrow' = isTomorrowTarget ? 'tomorrow' : 'today';

    // Try extracting task title cleanly from either "add <title> to tomorrow's schedule" or "add a task for tomorrow: <title>"
    const colonSplit = strippedPolite.match(/[:\-]\s*(.+)$/);
    let candidateTitle = colonSplit ? colonSplit[1] : strippedPolite;

    if (!colonSplit) {
      candidateTitle = candidateTitle
        .replace(/^(?:add|schedule|plan|create|put|set)\s+(?:(?:a|new|one)\s+)?(?:task\s+(?:in|to|on|for)\s+(?:my\s+)?(?:schedule\s+)?)?/i, '')
        .replace(/\b(?:in|to|for|on)\s+(?:my\s+)?(?:daily\s+)?(?:schedule|plan|list)(?:\s+(?:for|of)\s+(?:tomorrow(?:'s)?|today(?:'s)?)(?:\s+work)?)?/gi, ' ')
        .replace(/\b(?:in|to|for|on)\s+(?:my\s+)?(?:tomorrow(?:'s)?|today(?:'s)?|repati|repu|ivala|eroju)(?:\s+(?:work|schedule|tasks?|plan))?/gi, ' ')
        .replace(/\b(?:a\s+)?(?:task|work)\b/gi, (match, offset, full) => {
          // Only drop standalone filler "a task" / "task" / "work" when not part of something meaningful like "framework" or "homework"
          const prev = offset > 0 ? full[offset - 1] : ' ';
          const next = full[offset + match.length] || ' ';
          return /\s/.test(prev) && /\s/.test(next) ? ' ' : match;
        })
        .replace(/\s+(?:add\s+chey|add\s+cheyi|schedule\s+chey|pettu|called|named)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    } else {
      candidateTitle = candidateTitle.replace(/\s+/g, ' ').trim();
    }

    if (candidateTitle.length >= 2) {
      const exec = await executeAgentTool(userId, 'create_task', { title: candidateTitle, when });
      if (exec.action) actions.push(exec.action);
      const dateStr = when === 'tomorrow' ? `tomorrow (${tomorrowIso()})` : `today (${todayIso()})`;
      return {
        reply: isTeluguTone
          ? `Done! **${candidateTitle}** ni mee ${when === 'tomorrow' ? 'repati' : 'ivala'} schedule (${dateStr}) lo add chesanu. Inka emaina add cheyala?`
          : exec.result?.duplicatePrevented
          ? `**${candidateTitle}** is already in your schedule for **${dateStr}**. Would you like to add a different task or adjust its priority?`
          : `Done! I've added **${candidateTitle}** to your schedule for **${dateStr}**. Would you like to add another task or plan time for it?`,
        actions,
      };
    }

    // Intent to add a task for tomorrow/today is clear, but the user hasn't told us *what* task yet!
    return {
      reply: isTeluguTone
        ? `Tappakunda! ${when === 'tomorrow' ? 'Repati (tomorrow)' : 'Ivala'} schedule lo ee task add cheyali? Task peru cheppandi, ventane save chestanu.`
        : `Of course! I'd be happy to add that to your ${when === 'tomorrow' ? "tomorrow's schedule" : "today's schedule"}. What task would you like me to put down for ${when}?`,
      actions: [],
    };
  }

  // 7. Complete Task first if user explicitly says "mark <task> completed/done" or completes a matching pending task
  const explicitMarkTask = strippedPolite.match(
    /(?:mark|complete|finished|finish)\s+(?:the\s+)?(?:task\s+)?(?:my\s+)?["']?([^"'\n.;]+?)(?:\s+as\s+(?:completed|done))["']?$/i
  ) || strippedPolite.match(/^(?:mark|complete|finish)\s+(?:task\s+)?(?:my\s+)?["']?([^"'\n.;]+?)["']?$/i);
  if (explicitMarkTask && actions.length === 0 && !projectMatch && !/\bmodule\b/i.test(strippedPolite) && !/\b\d+\s*(?:min|minutes|hrs?|hours?)\b/i.test(strippedPolite)) {
    const candidate = explicitMarkTask[1].replace(/\b(task|as|completed|done)\b/gi, '').trim();
    if (candidate.length >= 2) {
      const exec = await executeAgentTool(userId, 'complete_task', { title: candidate });
      if (exec.action) actions.push(exec.action);
    }
  }

  // 8. Natural Daily Learning / Multi-Clause Activity Logging (Tests 1, 2, 8)
  const isInfoQuestion =
    /^(?:what|how|which|who|why|when|where|show|am\s+i|is\s+there|are\s+there|tell\s+me|explain|do\s+you\s+know|did\s+i)\b/i.test(
      lower
    );
  if (!isInfoQuestion && !projectMatch && actions.length === 0) {
    const clauses = rawMessage
      .replace(/\b(?:today|yesterday|tomorrow|ivala|ivaala|eroju|nenu|neenu)\b/gi, ' ')
      .split(/,|\band\b|;/i)
      .map((c) => c.trim())
      .filter((c) => c.length >= 5);

    let duplicateHitTopic = '';
    for (const clause of clauses) {
      const activityVerb =
        /(?:learned|learnt|studied|study|revised|revise|practised|practiced|worked\s+on|working\s+on|building|built|completed|finished|solved|nerchukunnanu|nerchukunna|sadivanu|chadivanu|chesanu|నేర్చుకున్నాను|పూర్తి)/i.test(
          clause
        );
      if (!activityVerb) continue;

      const minsMatch = clause.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i);
      let mins = 30;
      if (minsMatch) {
        const val = Number(minsMatch[1]);
        mins = /^h/i.test(minsMatch[2]) ? Math.round(val * 60) : Math.round(val);
      }

      // Extract clean subject/topic
      let topic = clause
        .replace(/^(?:i\s+am|i'm|i)\s+/i, '')
        .replace(/\b(?:currently|now|right\s+now)\b/gi, '')
        .replace(/\b(?:learned|learnt|studied|revised|practised|practiced|worked\s+on|working\s+on|completed|finished|solved|nerchukunnanu|nerchukunna|sadivanu|chadivanu|chesanu|gurinchi|about|my|the|a|an|for|two|three|problems?|revision)\b/gi, ' ')
        .replace(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/gi, ' ')
        .replace(/[.!?,;]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (/coding\s+problems?/i.test(clause) && (!topic || topic.length < 3)) {
        topic = 'Coding Problems';
      } else if (/python/i.test(clause) && /revis/i.test(clause)) {
        topic = 'Python revision';
      } else if (!topic && /ai\s*agents?/i.test(clause)) {
        topic = 'AI Agents';
      } else if (!topic) {
        topic = clause.replace(/[.!?,;]+$/g, '').trim().slice(0, 80);
      }

      const wantsFocus = /currently|right\s+now|working\s+on/i.test(clause);
      if (wantsFocus) {
        const fExec = await executeAgentTool(userId, 'set_daily_focus', { focus: topic });
        if (fExec.action) actions.push(fExec.action);
      }

      const exec = await executeAgentTool(userId, 'record_daily_activity', {
        topic,
        duration_minutes: mins,
        notes: `Recorded from conversation: ${rawMessage.slice(0, 180)}`,
      });
      if (exec.action) actions.push(exec.action);
      else if (exec.result?.duplicatePrevented) duplicateHitTopic = topic;
    }

    if (duplicateHitTopic && actions.length === 0) {
      return {
        reply: isTeluguTone
          ? `Idi already today's learning logs lo save ayindi (**${duplicateHitTopic}**). Duplicate entry create cheyaledu.`
          : `I already have **${duplicateHitTopic}** with that duration logged for today, so I skipped creating a duplicate entry.`,
        actions: [],
      };
    }
  }

  if (actions.length > 0) {
    const summaryList = actions.map((a) => `- **${a.label}** — ${a.detail}`).join('\n');
    return {
      reply: isTeluguTone
        ? `Chala bagundi! Mee NEXUS workspace lo update chesanu:\n\n${summaryList}\n\nInka emaina add cheyalanna, ledha plan cheyalanna cheppandi!`
        : `Awesome, I've taken care of that in your NEXUS workspace:\n\n${summaryList}\n\nLet me know if you want to plan the next step or explore how this fits into your goals!`,
      actions,
      navigationRoute,
      requiresConfirmation,
    };
  }

  // 9. Database Queries (Tests 3, 5, and Q&A over Progress/Skills/Monthly Reports)
  if (/\b(what\s+did\s+i\s+(?:complete|do|learn)|completed\s+today|done\s+today|today'?s?\s+progress)\b/i.test(lower)) {
    const q = (await executeAgentTool(userId, 'retrieve_daily_progress', {})).result;
    const doneItems = [
      ...q.completedTasks.map((t: any) => `- Completed task: **${t.title}**`),
      ...q.learningLogs.map((l: any) => `- Studied/Practised **${l.topic}** (${l.duration_minutes}m · ${l.domain.toUpperCase()})`),
    ];
    return {
      reply:
        doneItems.length > 0
          ? `Here is what you completed today (**${q.date}** — **${q.learningHours}h** logged):\n\n${doneItems.join('\n')}`
          : `No completed tasks or learning sessions are recorded yet for **${q.date}**.`,
      actions: [],
    };
  }

  if (/\b(how\s+much\s+time|how\s+many\s+hours)\b.*\b(week|ee\s*varam|learning)\b/i.test(lower)) {
    const q = (await executeAgentTool(userId, 'retrieve_weekly_progress', {})).result;
    const domainBreakdown = Object.entries(q.minutesByDomain || {})
      .map(([d, m]) => `- **${d.toUpperCase()}**: ${Number(((Number(m) || 0) / 60).toFixed(1))}h (${m} min)`)
      .join('\n');
    return {
      reply:
        q.sessionsCount > 0
          ? `This week (**${q.startDate} → ${q.endDate}**), you logged **${q.totalHours} hours** (${q.totalMinutes} minutes across ${q.sessionsCount} sessions):\n\n${domainBreakdown}`
          : `You have **0 hours** of learning logged between ${q.startDate} and ${q.endDate}. Tell me what you studied today to log it.`,
      actions: [],
    };
  }

  if (/\b(december|january|february|march|april|may|june|july|august|september|october|november|last\s+month|improving\s+compared)\b.*\b(progress|report|month|improving)\b/i.test(lower) || /\bmonthly\s+progress\b/i.test(lower)) {
    const q = (await executeAgentTool(userId, 'retrieve_monthly_progress', { month_name: lower })).result;
    return {
      reply: [
        `### Monthly Progress (${q.monthKey})`,
        `- **Learning Hours:** ${q.learningHours}h (${q.sessionsCount} sessions)`,
        `- **Tasks Completed:** ${q.tasksCompleted}`,
        `- **Previous Month (${q.previousMonth.monthKey}):** ${q.previousMonth.learningHours}h · ${q.previousMonth.tasksCompleted} tasks completed`,
        `- **Comparison:** ${q.deltaHours >= 0 ? `+${q.deltaHours}h` : `${q.deltaHours}h`} vs ${q.previousMonth.monthKey}`,
      ].join('\n'),
      actions: [],
    };
  }

  const isScheduleOrStatsQuery =
    /\b(schedule|pending\s+tasks?|remaining\s+tasks?|weekly\s+priorities|project\s+status|current\s+projects?|how\s+many\s+hackathons?|incomplete\s+goals?|which\s+ece\s+skills?|skills?\s+need\s+improvement|goals?\s+are\s+still\s+incomplete)\b/i.test(
      lower
    );

  if (isScheduleOrStatsQuery) {
    const state = (await executeAgentTool(userId, 'retrieve_dashboard_statistics', {})).result;
    const sections: string[] = [];

    if (/ece|skill/i.test(lower)) {
      const eceList =
        state.weakEceSkills.length > 0
          ? state.weakEceSkills.map((s: any) => `- **${s.name}** (${s.module}) — ${s.current_proficiency}%${s.gap_notes ? ` · Gap: ${s.gap_notes}` : ''}`)
          : ['- No low-proficiency ECE skill gaps recorded yet. Add your ECE skills in AI + ECE Lab.'];
      sections.push(`### ECE Skills Needing Attention\n${eceList.join('\n')}`);
    }
    if (/hackathon/i.test(lower)) {
      sections.push(
        `### Hackathons\n- **Total tracked:** ${state.hackathonSummary.total} (${state.hackathonSummary.submitted} submitted, ${state.hackathonSummary.finalistOrWinner} finalist/winner)`
      );
    }
    if (/project/i.test(lower)) {
      const pList =
        state.projects.length > 0
          ? state.projects.map((p: any) => `- **${p.title}** — Stage: ${p.stage} (${p.progress_pct}%)`)
          : ['- No projects saved yet.'];
      sections.push(`### Projects\n${pList.join('\n')}`);
    }
    if (/goal/i.test(lower)) {
      const gList =
        state.incompleteGoals.length > 0
          ? state.incompleteGoals.map((g: any) => `- **${g.title}** (${g.timeframe}) — ${g.progress}%`)
          : ['- No incomplete goals remaining.'];
      sections.push(`### Incomplete Goals\n${gList.join('\n')}`);
    }
    if (sections.length === 0 || /schedule|task|priorit/i.test(lower)) {
      const tList =
        state.pendingTasks.length > 0
          ? state.pendingTasks.slice(0, 10).map((t: any) => `- **${t.title}** (${t.priority}${t.due_date ? `, due ${t.due_date}` : ''})`)
          : ['- No pending tasks scheduled.'];
      sections.push(`### Pending & Scheduled Tasks\n${tList.join('\n')}`);
    }

    return {
      reply: sections.join('\n\n'),
      actions: [],
    };
  }

  // 10. Conversational Mentor / General Knowledge Q&A (Test 9 — never creates fake records!)
  const mentorResult = await generateMentorReply({
    userId,
    mode,
    userMessage: rawMessage,
    history,
  });
  return {
    reply: mentorResult.reply,
    actions: [],
  };
}
