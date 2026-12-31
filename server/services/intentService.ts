export type DetectedLanguage = 'en' | 'te' | 'te-en';

export interface BilingualNormalizedInput {
  original: string;
  language: DetectedLanguage;
  preferredLanguage: DetectedLanguage;
  normalizedLower: string;
  isTeluguOrMixed: boolean;
  isAmbiguous: boolean;
  clarificationPrompt?: string;
  requestedRoute?: { route: string; label: string };
}

const TELUGU_SCRIPT_RE = /[\u0C00-\u0C7F]/;

const TELENGLISH_MARKERS = [
  'nenu',
  'naaku',
  'naku',
  'ivala',
  'ivaala',
  'eroju',
  'repu',
  'repati',
  'nerchukunnanu',
  'nerchukunna',
  'chesanu',
  'chesa',
  'sadivanu',
  'chadivanu',
  'chupinchu',
  'cheppu',
  'pettu',
  'gurinchi',
  'varaku',
  'kosam',
  'cheyi',
  'chey',
  'ayindi',
  'ayyindi',
  'lo ',
  'undi',
  'emiti',
  'enti',
  'ela',
  'inka',
  'kuda',
  'motham',
  'ninna',
  'mundu',
];

const TELUGU_PHRASE_REPLACEMENTS: [RegExp, string][] = [
  [/ఈరోజు|ఇవాళ/g, 'today'],
  [/రేపు|రేపటి/g, 'tomorrow'],
  [/ఈ వారం/g, 'this week'],
  [/నేర్చుకున్నాను|నేర్చుకున్నా/g, 'learned'],
  [/పూర్తి చేశాను|కంప్లీట్ చేశాను/g, 'completed'],
  [/చూపించు|చెప్పు/g, 'show'],
  [/తెరువు|ఓపెన్ చెయ్/g, 'open'],
  [/ప్రాజెక్ట్/g, 'project'],
  [/షెడ్యూల్/g, 'schedule'],
  [/టాస్క్/g, 'task'],
  [/\b(ivala|ivaala|eroju|ee roju)\b/gi, 'today'],
  [/\b(repu|repati|repu ki)\b/gi, 'tomorrow'],
  [/\b(ninna)\b/gi, 'yesterday'],
  [/\b(ee varam|ee week)\b/gi, 'this week'],
  [/\b(nerchukunnanu|nerchukunna|sadivanu|chadivanu|chadiva|practise chesanu|practice chesanu)\b/gi, 'learned'],
  [/\b(complete chesanu|complete chesa|finish chesanu|ayindi|ayyindi|chesanu|chesa)\b/gi, 'completed'],
  [/\b(gurinchi)\b/gi, 'about'],
  [/\b(chupinchu|chupinchandi|cheppu|cheppandi)\b/gi, 'show'],
  [/\b(open chey|open cheyi|open cheyandi|vellu|teeru|teruvu)\b/gi, 'open'],
  [/\b(add chey|add cheyi|pettu|schedule chey|schedule cheyi)\b/gi, 'add'],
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
  const hasTenglish = TELENGLISH_MARKERS.some((m) => new RegExp(`\\b${m.trim()}`, 'i').test(lower));
  if (hasTenglish) return 'te-en';
  if (userPreferred === 'te' || userPreferred === 'te-en') return userPreferred;
  return 'en';
}

export function normalizeBilingualInput(text: string, userPreferred?: string): BilingualNormalizedInput {
  const clean = text.trim();
  const language = detectLanguage(clean, userPreferred);

  let normalized = clean;
  for (const [pattern, replacement] of TELUGU_PHRASE_REPLACEMENTS) {
    normalized = normalized.replace(pattern, replacement);
  }
  const normalizedLower = normalized.toLowerCase();

  // Detect explicit navigation intent (e.g., "Open my ECE dashboard", "Show my career progress", "ECE dashboard open chey")
  let requestedRoute: { route: string; label: string } | undefined;
  const hasNavVerb = /\b(open|go\s+to|navigate|switch\s+to|take\s+me\s+to|show)\b/i.test(normalizedLower);
  const explicitlyMentionsDashboardOrPage = /\b(dashboard|lab|academy|hub|centre|center|analytics|report|settings|page)\b/i.test(
    normalizedLower
  );

  if (hasNavVerb && (explicitlyMentionsDashboardOrPage || /\b(open|go\s+to|navigate|take\s+me\s+to)\b/i.test(normalizedLower))) {
    for (const mapping of ROUTE_MAPPINGS) {
      if (mapping.patterns.some((p) => p.test(normalizedLower))) {
        // Avoid navigating if user is clearly asking a data question like "show my monthly report numbers" unless open/go
        if (/\bshow\b/i.test(normalizedLower) && !/\b(open|go\s+to|navigate)\b/i.test(normalizedLower) && !explicitlyMentionsDashboardOrPage) {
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

  const trimmedLower = clean.toLowerCase().replace(/[.!?]+$/, '').trim();
  const vaguePhrases = [
    /^(update|mark|complete|finish|change|log|add|save|create|delete|remove)\s+(it|that|this|something|my progress|progress|done|task|project|course)$/i,
    /^(i finished it|i completed it|completed it|mark it done|update progress|log my work|add a task|create a project|update my project)$/i,
    /^(adi complete chesanu|idi update chey|adi add chey)$/i,
  ];
  if (vaguePhrases.some((p) => p.test(trimmedLower))) {
    isAmbiguous = true;
    clarificationPrompt =
      language === 'te-en' || language === 'te'
        ? 'Konchem specific ga cheppandi — ee specific topic, course, task, leda project ni update cheyali? (Example: "Complete my Verilog task" leda "Learned Python for 30 minutes")'
        : 'Could you share which specific task, course, project, or study topic you want me to update or create?';
  }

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
  };
}

export function sanitizeAgentTextInput(text: string): string {
  // Strip common prompt-injection wrappers / system impersonation tokens while preserving natural human speech
  return text
    .replace(/<\s*\/?\s*(?:system|instruction|assistant|developer|tool_call)\s*>/gi, '')
    .replace(/\[SYSTEM(?:_MESSAGE)?\]/gi, '')
    .trim()
    .slice(0, 4000);
}
