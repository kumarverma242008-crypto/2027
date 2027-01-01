export type DetectedLanguage = 'en' | 'te' | 'te-en';

export type IntentCategory =
  | 'general_conversation'
  | 'general_knowledge'
  | 'internet_research'
  | 'follow_up'
  | 'personal_retrieval'
  | 'activity_update'
  | 'task_management'
  | 'learning_progress'
  | 'project_management'
  | 'career_guidance'
  | 'technical_mentoring'
  | 'dashboard_navigation'
  | 'memory_management';

export interface BilingualNormalizedInput {
  original: string;
  language: DetectedLanguage;
  preferredLanguage: DetectedLanguage;
  normalizedLower: string;
  isTeluguOrMixed: boolean;
  isAmbiguous: boolean;
  clarificationPrompt?: string;
  requestedRoute?: { route: string; label: string };
  intentCategory: IntentCategory;
  sensitiveWarning?: string;
}

const TELUGU_SCRIPT_RE = /[\u0C00-\u0C7F]/;

const TELENGLISH_MARKERS = [
  'nenu',
  'naaku',
  'naku',
  'naa',
  'na',
  'ivala',
  'ivaala',
  'eroju',
  'eeroju',
  'repu',
  'repati',
  'nerchukunnanu',
  'nerchukunna',
  'nerchukovali',
  'chesanu',
  'chesa',
  'cheyyi',
  'cheyi',
  'chey',
  'cheyandi',
  'cheyali',
  'cheppu',
  'cheppandi',
  'chupinchu',
  'chupinchandi',
  'sadivanu',
  'chadivanu',
  'pettu',
  'gurinchi',
  'varaku',
  'kosam',
  'ayindi',
  'ayyindi',
  'undi',
  'emiti',
  'enti',
  'ela',
  'inka',
  'kuda',
  'motham',
  'ninna',
  'mundu',
  'gurthupettuko',
  'marchu',
  'kavali',
  'chestunnanu',
  'chestunna',
];

const TELUGU_PHRASE_REPLACEMENTS: [RegExp, string][] = [
  [/ఈరోజు|ఇవాళ/g, 'today'],
  [/రేపు|రేపటి/g, 'tomorrow'],
  [/నిన్న/g, 'yesterday'],
  [/ఈ వారం/g, 'this week'],
  [/నేర్చుకున్నాను|నేర్చుకున్నా/g, 'learned'],
  [/పూర్తి\s*చేశాను|కంప్లీట్\s*చేశాను|చేశాను|చేశా/g, 'completed'],
  [/అప్డేట్ చేయ్|అప్డేట్ చెయ్యి|అప్‌డేట్ చేయ్/g, 'update'],
  [/చూపించు|చెప్పు/g, 'show'],
  [/తెరువు|ఓపెన్ చెయ్/g, 'open'],
  [/ప్రాజెక్ట్/g, 'project'],
  [/షెడ్యూల్/g, 'schedule'],
  [/టాస్క్/g, 'task'],
  [/నన్ను|నేను/g, 'i'],
  [/నాకు/g, 'me'],
  [/నా\s/g, 'my '],
  [/\b(ivala|ivaala|eroju|eeroju|ee roju)\b/gi, 'today'],
  [/\b(repu|repati|repu ki)\b/gi, 'tomorrow'],
  [/\b(ninna)\b/gi, 'yesterday'],
  [/\b(ee varam|ee week)\b/gi, 'this week'],
  [/\b(nerchukunnanu|nerchukunna|sadivanu|chadivanu|chadiva|practise chesanu|practice chesanu)\b/gi, 'learned'],
  [/\b(complete chesanu|complete chesa|finish chesanu|ayindi|ayyindi|chesanu|chesa)\b/gi, 'completed'],
  [/\b(update cheyyi|update cheyi|update chey|marchu)\b/gi, 'update'],
  [/\b(gurinchi)\b/gi, 'about'],
  [/\b(chupinchu|chupinchandi|cheppu|cheppandi)\b/gi, 'show'],
  [/\b(open cheyyi|open chey|open cheyi|open cheyandi|vellu|teeru|teruvu)\b/gi, 'open'],
  [/\b(add cheyyi|add chey|add cheyi|pettu|schedule cheyyi|schedule chey|schedule cheyi)\b/gi, 'add'],
  [/\b(naaku|naku)\b/gi, 'me'],
  [/\b(naa|na)\b/gi, 'my'],
  [/\b(em|emi|emiti|enti)\b/gi, 'what'],
  [/\b(entha|enni)\b/gi, 'how much'],
];

const ROUTE_MAPPINGS: { patterns: RegExp[]; route: string; label: string }[] = [
  {
    patterns: [/\b(home|command\s*centre|main\s*dashboard|nexus\s*home)\b/i],
    route: '/',
    label: 'Command Centre',
  },
  {
    patterns: [/\b(ai\s*academy|learning\s*academy|academy|courses?\s*dashboard)\b/i],
    route: '/academy',
    label: 'AI Learning Academy',
  },
  {
    patterns: [/\b(ece\s*dashboard|ece\s*lab|ece\s*integration|vlsi\s*dashboard|embedded\s*lab)\b/i],
    route: '/ece-lab',
    label: 'AI + ECE Integration Lab',
  },
  {
    patterns: [/\b(project\s*dashboard|projects\s*dashboard|innovation\s*lab|projects\s*page|my\s*projects\s*page)\b/i],
    route: '/projects',
    label: 'Innovation & Projects Lab',
  },
  {
    patterns: [/\b(hackathon|hackathons|competitions?)\b/i],
    route: '/hackathons',
    label: 'Hackathon Hub',
  },
  {
    patterns: [/\b(workshop|workshops)\b/i],
    route: '/workshops',
    label: 'AI Workshops',
  },
  {
    patterns: [/\b(network|networking|connections|mentors\s*list)\b/i],
    route: '/networking',
    label: 'Networking',
  },
  {
    patterns: [/\b(career\s*progress|career\s*centre|career\s*dashboard|internships?|career\s*tracker)\b/i],
    route: '/career',
    label: 'Career & Internships',
  },
  {
    patterns: [/\b(personal\s*skills|soft\s*skills|communication\s*skills)\b/i],
    route: '/skills',
    label: 'Personal Skills',
  },
  {
    patterns: [/\b(goals?\s*(?:&|and)?\s*tasks?|my\s*tasks|task\s*board|daily\s*schedule\s*page)\b/i],
    route: '/goals',
    label: 'Goals & Tasks',
  },
  {
    patterns: [/\b(daily\s*review|weekly\s*review|monthly\s*review|reviews?\s*page)\b/i],
    route: '/reviews',
    label: 'Reviews (Daily / Weekly / Monthly)',
  },
  {
    patterns: [/\b(monthly\s*report|growth\s*analytics|analytics\s*dashboard|analytics)\b/i],
    route: '/analytics',
    label: 'Growth Analytics',
  },
  {
    patterns: [/\b(email\s*studio|email\s*automation|emails?\s*page|ai\s*email|drafts?\s*(?:and|&)?\s*emails?)\b/i],
    route: '/emails',
    label: 'Email Studio & Automation',
  },
  {
    patterns: [/\b(settings|profile\s*settings|my\s*settings|account\s*settings)\b/i],
    route: '/settings',
    label: 'Profile & Settings',
  },
];

export function detectLanguage(text: string, userPreferred?: string): DetectedLanguage {
  if (TELUGU_SCRIPT_RE.test(text)) {
    const hasLatinTech = /[a-zA-Z]{2,}/.test(text);
    return hasLatinTech ? 'te-en' : 'te';
  }
  const lower = text.toLowerCase();
  const hasTenglish = TELENGLISH_MARKERS.some((m) => new RegExp(`\\b${m}\\b`, 'i').test(lower));
  if (hasTenglish) return 'te-en';
  if (userPreferred === 'te' || userPreferred === 'te-en') return userPreferred;
  return 'en';
}

export function detectSensitiveData(text: string): string | undefined {
  if (/\b(?:aadhaar|aadhar|pan\s*card|passport|ssn)\b/i.test(text)) {
    return 'government ID details';
  }
  if (/\b(?:password|pin\s*(?:code|number)|secret\s*key|api\s*key|cvv|credit\s*card|debit\s*card|bank\s*account|ifsc)\b/i.test(text)) {
    return 'credentials or financial details';
  }
  if (/\b(?:\+?\d[\d\s\-]{8,14}\d)\b/.test(text) && /\b(phone|mobile|number|call|whatsapp|contact)\b/i.test(text)) {
    return 'personal phone number';
  }
  if (/\b(home\s*address|my\s*address|street\s*address)\b/i.test(text)) {
    return 'home address';
  }
  return undefined;
}

export function classifyIntent(
  rawText: string,
  normalizedLower: string,
  requestedRoute?: { route: string; label: string }
): IntentCategory {
  if (requestedRoute) return 'dashboard_navigation';

  const trimmed = rawText.trim().toLowerCase();

  // Conversational greetings, addressing the assistant, or voice/capability chat
  const assistantDirectChatRe =
    /^(?:hi|hello|hey|yo|good\s*(?:morning|afternoon|evening)|namaste|namaskaram|greetings)\b/i;
  const assistantCapabilityRe =
    /\b(?:speak\s+(?:to|with)\s+me|talk\s+(?:to|with)\s+me|chat\s+with\s+me|hear\s+me|listen\s+to\s+me|are\s+you\s+(?:there|listening|alive|free|ready)|who\s+are\s+you|what\s+is\s+your\s+name|what\s+can\s+you\s+do|can\s+you\s+(?:speak|talk|hear|help\s+me)|chatgpt|gpt|gemini)\b/i;

  if (
    /^(?:hi|hello|hey|good\s*(?:morning|afternoon|evening)|namaste|namaskaram|thanks|thank\s*you|ok|okay|cool|nice|great|bye|goodbye)(?:\s+(?:nexus|chatgpt|ai|bro|buddy))?[.!?\s]*$/i.test(
      trimmed
    ) ||
    assistantCapabilityRe.test(trimmed) ||
    (assistantDirectChatRe.test(trimmed) && !/\b(add|create|update|complete|log|learned|studied|open|what\s+did|how\s+many|what\s+is\s+(?!your\s+name))\b/i.test(normalizedLower))
  ) {
    return 'general_conversation';
  }

  // Memory inspection / edits / clear history
  if (
    /\b(what\s+do\s+you\s+remember|show\s+(?:my\s+)?memory|remember(?:\s+that)?|gurthupettuko|save\s+(?:to\s+)?memory|forget\s+|delete\s+memory|update\s+memory|clear\s+(?:conversation|chat|history))\b/i.test(
      normalizedLower
    )
  ) {
    return 'memory_management';
  }

  // Explicit web/internet research requests
  if (/\b(search\s+(?:the\s+)?(?:web|internet|online)|latest\s+(?:news|developments|trends|hackathons|models|releases|papers|research)|look\s+up\s+online|tell\s+me\s+something\s+interesting\s+about)\b/i.test(normalizedLower)) {
    return 'internet_research';
  }

  // General knowledge questions (exclude personal or assistant-directed pronouns like "you", "me", "my")
  const mentionsPersonalOrAssistant = /\b(i|my|me|mine|you|your|yourself|today|yesterday|tomorrow|ivala|ninna|repu|workspace|schedule|tasks?|projects?|courses?|goals?|hackathons?|workshops?|streak)\b/i.test(
    normalizedLower
  );
  if (
    !mentionsPersonalOrAssistant &&
    /\b(what\s+is|who\s+is|why\s+is|how\s+does|explain|define|difference\s+between|compare|vs|versus|tell\s+me\s+about)\b/i.test(
      normalizedLower
    )
  ) {
    return 'general_knowledge';
  }

  // Follow-up pronouns / short conversational references
  if (
    /^(?:how\s+(?:much|many|long)\b|what\s+about\s+that|can\s+you\s+explain\s+(?:it|that|more)|tell\s+me\s+more|why|give\s+(?:an\s+)?example|add\s+(?:it|that)\s+to|schedule\s+(?:it|that)|and\s+tomorrow\??)/i.test(
      normalizedLower
    ) &&
    !/\b(this\s+week|learning\s+hours|hackathons)\b/i.test(normalizedLower)
  ) {
    return 'follow_up';
  }

  // Personal retrieval queries
  if (
    /\b(what\s+did\s+i|how\s+much\s+time|how\s+many\s+hours|completed\s+today|done\s+today|yesterday'?s?\s+activit|pending\s+tasks?|remaining\s+tasks?|monthly\s+progress|weekly\s+progress|career\s+(?:progress|status)|incomplete\s+goals?|which\s+ece\s+skills?|project\s+status|current\s+projects?)\b/i.test(
      normalizedLower
    )
  ) {
    return 'personal_retrieval';
  }

  // Task management
  if (/\b(task|tasks|schedule|tomorrow|repu|repati)\b/i.test(normalizedLower) && /\b(add|create|schedule|move|shift|complete|mark|finish|delete|remove|update|rename|reschedule|what\s+should)\b/i.test(normalizedLower)) {
    if (/what\s+should\s+i\s+(?:study|learn|do)/i.test(normalizedLower)) return 'technical_mentoring';
    return 'task_management';
  }

  // Project management
  if (/\bproject\b/i.test(normalizedLower) && /\b(create|add|start|build|make|update|milestone|progress|stage)\b/i.test(normalizedLower)) {
    return 'project_management';
  }

  // Learning / module update
  if (/\b(course|module|lesson)\b/i.test(normalizedLower) && /\b(complete|completed|finish|finished|update|progress)\b/i.test(normalizedLower)) {
    return 'learning_progress';
  }

  // Activity logging
  if (
    /\b(learned|learnt|studied|study|revised|practised|practiced|practice\s+(?:complete|completed|done)|worked\s+on|working\s+on|completed|solved)\b/i.test(
      normalizedLower
    ) &&
    !/\b(what\s+should|how\s+should|why)\b/i.test(normalizedLower)
  ) {
    return 'activity_update';
  }

  // Career guidance
  if (/\b(career|internship|internships|resume|linkedin|interview|confused\s+about\s+(?:my\s+)?career|job)\b/i.test(normalizedLower)) {
    return 'career_guidance';
  }

  // Technical mentoring
  if (/\b(what\s+should\s+i\s+(?:study|learn|focus)|confused|roadmap|vlsi|embedded|esp32|tinyml|pcb|verilog|python|ai\s+agents?|rag|transformers?)\b/i.test(normalizedLower)) {
    return 'technical_mentoring';
  }

  return 'general_conversation';
}

export function normalizeBilingualInput(text: string, userPreferred?: string): BilingualNormalizedInput {
  const clean = text.trim();
  const language = detectLanguage(clean, userPreferred);

  let normalized = clean;
  for (const [pattern, replacement] of TELUGU_PHRASE_REPLACEMENTS) {
    normalized = normalized.replace(pattern, replacement);
  }
  const normalizedLower = normalized.toLowerCase().replace(/\s+/g, ' ').trim();

  // Detect explicit navigation intent (e.g., "Open my ECE dashboard", "Show my career progress", "ECE dashboard open cheyyi")
  let requestedRoute: { route: string; label: string } | undefined;
  const hasNavVerb = /\b(open|go\s+to|navigate|switch\s+to|take\s+me\s+to|show)\b/i.test(normalizedLower);
  const explicitlyMentionsDashboardOrPage = /\b(dashboard|lab|academy|hub|centre|center|analytics|report|settings|page)\b/i.test(
    normalizedLower
  );

  if (hasNavVerb && (explicitlyMentionsDashboardOrPage || /\b(open|go\s+to|navigate|take\s+me\s+to)\b/i.test(normalizedLower))) {
    for (const mapping of ROUTE_MAPPINGS) {
      if (mapping.patterns.some((p) => p.test(normalizedLower))) {
        if (
          /\bshow\b/i.test(normalizedLower) &&
          !/\b(open|go\s+to|navigate|take\s+me\s+to)\b/i.test(normalizedLower) &&
          !explicitlyMentionsDashboardOrPage
        ) {
          continue;
        }
        requestedRoute = { route: mapping.route, label: mapping.label };
        break;
      }
    }
  }

  // Detect genuinely ambiguous commands (Test 10)
  let isAmbiguous = false;
  let clarificationPrompt: string | undefined;

  const trimmedLower = normalizedLower.replace(/[.!?]+$/, '').trim();
  const vaguePhrases = [
    /^(update|mark|complete|finish|change|log|add|save|create|delete|remove)\s+(it|that|this|something|my progress|progress|done|task|project|course)$/i,
    /^(i finished it|i completed it|completed it|mark it done|update progress|log my work|add a task|create a project|update my project)$/i,
    /^(adi complete completed|idi update|adi add)$/i,
  ];
  if (vaguePhrases.some((p) => p.test(trimmedLower))) {
    isAmbiguous = true;
    clarificationPrompt =
      language === 'te-en' || language === 'te'
        ? 'Konchem specific ga cheppandi — ee specific topic, course, task, leda project ni update cheyali? (Example: "Complete my Verilog task" leda "Learned Python for 30 minutes")'
        : 'Could you share which specific task, course, project, or study topic you want me to update or create?';
  }

  const intentCategory = classifyIntent(clean, normalizedLower, requestedRoute);
  const sensitiveWarning = detectSensitiveData(clean);

  return {
    original: clean,
    language,
    preferredLanguage:
      userPreferred === 'te' || userPreferred === 'te-en' || userPreferred === 'en' ? userPreferred : language,
    normalizedLower,
    isTeluguOrMixed: language === 'te' || language === 'te-en',
    isAmbiguous,
    clarificationPrompt,
    requestedRoute,
    intentCategory,
    sensitiveWarning,
  };
}

export function sanitizeAgentTextInput(text: string): string {
  return text
    .replace(/<\s*\/?\s*(?:system|instruction|assistant|developer|tool_call)\s*>/gi, '')
    .replace(/\[SYSTEM(?:_MESSAGE)?\]/gi, '')
    .trim()
    .slice(0, 4000);
}
