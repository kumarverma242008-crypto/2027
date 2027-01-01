import type { DetectedLanguage } from './intentService.js';

export interface WebResearchResult {
  query: string;
  summary: string;
  sources: { title: string; url: string; snippet: string }[];
  provider: string;
}

const GENERAL_EXPLAINERS: {
  patterns: RegExp[];
  title: string;
  en: string;
  te: string;
}[] = [
  {
    patterns: [/\b(difference|compare|vs|versus)\b.*\b(vlsi|embedded)\b/i, /\b(vlsi)\b.*\b(embedded)\b/i],
    title: 'VLSI vs Embedded Systems',
    en: [
      `**VLSI (Very Large Scale Integration)** vs **Embedded Systems** — both sit at the heart of electronics, just at different layers of hardware:`,
      ``,
      `1. **VLSI Design (Inside the Silicon Chip):**`,
      `- You design the internal digital/analog circuitry of an IC (CPU, GPU, SoC, ASIC, or FPGA) using HDLs like **Verilog / SystemVerilog** and EDA tools.`,
      `- Focus areas: RTL design, logic synthesis, timing closure, verification, and **PPA (Power, Performance, Area)** optimization.`,
      `- *Example:* Designing a custom low-power matrix-multiplication accelerator block on an ASIC or FPGA.`,
      ``,
      `2. **Embedded Systems (Around the Microcontroller/SoC):**`,
      `- You integrate existing chips (**ESP32, STM32, Arduino, ARM Cortex**) with sensors, actuators, communication buses (UART, SPI, I2C), and firmware in **Embedded C / C++ / MicroPython**.`,
      `- Focus areas: Real-time control, hardware interfacing, interrupts, PCB layout, and **Edge AI / TinyML**.`,
      `- *Example:* Building a wearable fall-detection device using an ESP32, IMU sensor, and a quantized TinyML classifier.`,
      ``,
      `**How they connect:** VLSI engineers *create* the silicon chips; Embedded engineers *program and build products using* those chips. Knowing both gives you a huge edge in Edge AI hardware!`,
    ].join('\n'),
    te: [
      `**VLSI** mariyu **Embedded Systems** rendu ECE lo chala important fields, kani work chese level veru:`,
      ``,
      `- **VLSI Design (Chip lopala design):** Silicon IC / ASIC / FPGA lopala circuits ni **Verilog / SystemVerilog** tho design & verify chestaru. Goal: Power, Performance, Area (PPA) optimize cheyatam.`,
      `- **Embedded Systems (Chip tho real-world product):** Ready-made **ESP32, STM32, Arduino** lanti microcontrollers ki sensors, firmware (**Embedded C**), mariyu **TinyML / Edge AI** connect chesi real devices build chestaru.`,
      ``,
      `Simple ga cheppalante: VLSI engineers *chips tayaru chestaru*, Embedded engineers *aa chips tho smart systems build chestaru*.`,
    ].join('\n'),
  },
  {
    patterns: [/^\s*(?:what\s+is|define|explain|tell\s+me\s+about)\s+(?:ai|artificial\s+intelligence)\b/i],
    title: 'Artificial Intelligence',
    en: [
      `**Artificial Intelligence (AI)** is the field of computer science focused on building systems capable of performing tasks that normally require human intelligence — such as understanding language, recognizing images, reasoning over problems, and making decisions.`,
      ``,
      `How the main layers fit together:`,
      `- **Machine Learning (ML):** Systems learn patterns from data instead of following only hand-written \`if/else\` rules (e.g., predicting equipment failure from sensor readings).`,
      `- **Deep Learning & Neural Networks:** Multi-layer networks inspired loosely by brain neurons that excel at complex data like speech, images, and text.`,
      `- **Generative AI & AI Agents:** Modern Large Language Models (LLMs) that generate text/code and use tools to take real multi-step actions.`,
      ``,
      `*Everyday example:* When your phone transcribes your voice, translates languages, or flags spam email automatically, AI models are doing the pattern recognition behind the scenes.`,
    ].join('\n'),
    te: [
      `**Artificial Intelligence (AI)** ante manushula lagane alochinchi, nerchukoni, decisions teesukogalige computer systems tayaru cheyatam.`,
      ``,
      `- **Machine Learning:** Rules manual ga rayakunda data nunchi patterns nerchukuntundi.`,
      `- **Deep Learning:** Multi-layer neural networks use chesi images, voice, text ardham chesukuntundi.`,
      `- **Generative AI & Agents:** Modern LLMs text/code generate cheyatame kakunda tools use chesi real tasks kuda execute chestayi.`,
    ].join('\n'),
  },
  {
    patterns: [/^\s*(?:what\s+is|define|explain|tell\s+me\s+about)\s+(?:ml|machine\s+learning)\b/i],
    title: 'Machine Learning',
    en: [
      `**Machine Learning (ML)** is a branch of AI where computers learn patterns directly from historical examples instead of being explicitly programmed step by step.`,
      ``,
      `- **Supervised Learning:** Learns from labeled examples (e.g., predicting house prices or classifying ECG arrhythmias).`,
      `- **Unsupervised Learning:** Discovers hidden groups in unlabeled data (e.g., clustering sensor anomalies).`,
      `- **Reinforcement Learning:** Learns by trial, feedback, and reward (e.g., balancing a robotic arm or tuning control loops).`,
    ].join('\n'),
    te: [
      `**Machine Learning (ML)** ante computer ki prathi rule manually cheppakunda, past data / examples ichi dani nunchi patterns nerchukune vidhanam. Idi Supervised, Unsupervised, mariyu Reinforcement learning ga untundi.`,
    ].join('\n'),
  },
  {
    patterns: [/\b(backpropagation|gradient\s+descent|neural\s+network)\b/i],
    title: 'Backpropagation & Neural Networks',
    en: [
      `**Backpropagation** is the learning algorithm that teaches a neural network how to reduce its mistakes:`,
      ``,
      `1. **Forward Pass:** Input numbers flow through weighted connections and activation functions to make a prediction.`,
      `2. **Loss Calculation:** A loss function measures how far off the prediction is from the target answer.`,
      `3. **Backward Pass (Chain Rule):** Using calculus gradients, backpropagation works backward from the output to see how strongly each weight contributed to the error.`,
      `4. **Weight Update (Gradient Descent):** Each weight nudges slightly in the opposite direction of its error gradient so the next prediction is closer.`,
    ].join('\n'),
    te: [
      `**Backpropagation** ante neural network tana mistakes nunchi nerchukune process: mundu forward pass lo prediction chestundi, tarvata loss calculate chesi, chain rule dwara backward velli prathi weight ni konchem adjust chestundi.`,
    ].join('\n'),
  },
  {
    patterns: [/\b(tinyml|edge\s*ai)\b/i],
    title: 'Edge AI & TinyML',
    en: [
      `**Edge AI** runs AI models directly on local hardware (smartphones, Jetson, Raspberry Pi, ESP32) instead of sending every byte to the cloud. **TinyML** goes even smaller — squeezing neural networks into kilobytes of RAM on microcontrollers so a battery-powered sensor can detect keywords, vibration faults, or gestures offline in milliseconds.`,
    ].join('\n'),
    te: [
      `**Edge AI / TinyML** ante cloud server meeda depend avvakunda, AI model ni direct ga **ESP32 / microcontroller** lanti chinna hardware lo run cheyatam — low power, offline, fast response kosam.`,
    ].join('\n'),
  },
  {
    patterns: [/\b(space\s+technology|space\s+tech|rockets?|satellites?|isro|nasa|james\s+webb|cubesat)\b/i],
    title: 'Space Technology',
    en: [
      `One of the most fascinating breakthroughs in **space technology** today is the shift from single massive satellites to **AI-powered small-satellite constellations and reusable rockets**:`,
      ``,
      `- **Onboard Edge AI on Satellites:** Modern CubeSats and Earth-observation satellites run neural networks directly on radiation-hardened FPGAs/SoCs in orbit to filter cloudy images before transmitting — saving huge amounts of downlink bandwidth.`,
      `- **Reusable Boosters & Autonomous Landing:** Real-time guidance, navigation, and control (GNC) algorithms solve landing trajectories mid-flight, making launches dramatically cheaper.`,
      `- **Deep-Space Optical Communication:** Laser links (like NASA's DSOC tests) beam data back from millions of kilometers away much faster than traditional RF radio.`,
      ``,
      `Interestingly for an ECE/AI student, CubeSat avionics, SDR (Software-Defined Radio), and FPGA onboard processing sit right at the intersection of electronics and AI!`,
    ].join('\n'),
    te: [
      `**Space technology** lo ippudu chala exciting trend **CubeSats meeda Edge AI mariyu reusable rockets**:`,
      `- Satellites orbit lone radiation-hardened FPGAs meeda AI run chesi cloudy images filter chestayi.`,
      `- Real-time guidance & control algorithms reusable rocket landings ni possible chestunnayi.`,
      `- ECE + AI background unna vallaki satellite avionics, SDR, mariyu FPGA onboard AI chala relevant areas!`,
    ].join('\n'),
  },
];

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'NEXUS-2027-Personal-Assistant/1.0 (free-educational-research)',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 5500): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'NEXUS-2027-Personal-Assistant/1.0 (free-open-source-research)',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseArxivEntries(xml: string): { title: string; url: string; snippet: string }[] {
  const entries: { title: string; url: string; snippet: string }[] = [];
  const matches = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  for (const entry of matches.slice(0, 3)) {
    const title = (entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/\s+/g, ' ').trim();
    const summary = (entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || '').replace(/\s+/g, ' ').trim();
    const link = (entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] || '').trim();
    if (title && link) {
      entries.push({
        title: `[arXiv Paper] ${title}`,
        url: link,
        snippet: summary.slice(0, 320),
      });
    }
  }
  return entries;
}

const RESEARCH_STOPWORDS = new Set([
  'hi',
  'hello',
  'hey',
  'chatgpt',
  'nexus',
  'gemini',
  'you',
  'me',
  'my',
  'your',
  'can',
  'could',
  'would',
  'will',
  'please',
  'speak',
  'talk',
  'tell',
  'about',
  'what',
  'who',
  'why',
  'how',
  'the',
  'and',
  'for',
  'with',
  'to',
  'is',
  'are',
  'something',
  'interesting',
]);

function isRelevantWikiResult(cleanedTopic: string, wikiTitle: string): boolean {
  const subjectWords = cleanedTopic
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !RESEARCH_STOPWORDS.has(w));
  if (subjectWords.length === 0) return false;
  const lowerTitle = wikiTitle.toLowerCase();
  return subjectWords.some((w) => lowerTitle.includes(w));
}

/**
 * 100% Free, Open-Source, Zero-API-Key Knowledge & Research Tool
 * Uses Wikipedia (MediaWiki CC-BY-SA) + Cornell arXiv Open-Access API.
 */
export async function fetchFreeWebResearch(rawQuery: string): Promise<WebResearchResult> {
  const query = rawQuery.trim().slice(0, 220);
  const cleanedTopic = query
    .replace(/^(?:what\s+is|who\s+is|explain|tell\s+me\s+(?:about|something\s+interesting\s+about)|search\s+(?:for|about)|latest\s+(?:news|developments|trends|papers|research)\s+(?:on|about|in)|find\s+about)\s+/i, '')
    .replace(/[?!.]+$/g, '')
    .trim();

  const meaningfulWords = cleanedTopic
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !RESEARCH_STOPWORDS.has(w));

  if (meaningfulWords.length === 0) {
    return {
      query,
      summary: '',
      sources: [],
      provider: 'free_open_source_wikipedia_arxiv',
    };
  }

  const wantsResearchPaper = /\b(paper|papers|research|arxiv|study|latest|developments|trends)\b/i.test(query);

  const [wikiSearch, arxivXml] = await Promise.all([
    fetchJsonWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(meaningfulWords.join(' '))}&srlimit=3&format=json&utf8=1`
    ),
    wantsResearchPaper
      ? fetchTextWithTimeout(
          `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(meaningfulWords.join(' '))}&start=0&max_results=3&sortBy=submittedDate&sortOrder=descending`
        )
      : Promise.resolve(null),
  ]);

  const sources: { title: string; url: string; snippet: string }[] = [];

  if (arxivXml) {
    sources.push(...parseArxivEntries(arxivXml));
  }

  const hits: any[] = wikiSearch?.query?.search || [];
  const relevantHits = hits.filter((h) => isRelevantWikiResult(cleanedTopic, String(h.title || '')));
  if (relevantHits.length > 0) {
    const topTitle = relevantHits[0].title;
    const summaryData = await fetchJsonWithTimeout(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle.replace(/\s+/g, '_'))}`
    );
    if (summaryData?.extract && summaryData?.type !== 'disambiguation') {
      sources.unshift({
        title: summaryData.title || topTitle,
        url: summaryData?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(topTitle.replace(/\s+/g, '_'))}`,
        snippet: String(summaryData.extract).trim(),
      });
    } else {
      for (const h of relevantHits.slice(0, 2)) {
        const cleanSnippet = String(h.snippet || '').replace(/<[^>]+>/g, '').trim();
        sources.push({
          title: h.title,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(h.title).replace(/\s+/g, '_'))}`,
          snippet: cleanSnippet,
        });
      }
    }
  }

  const bestSummary =
    sources[0]?.snippet ||
    `I couldn't find an open-source encyclopedia or arXiv summary for "${query}". Try asking with a more specific term or connect a free-tier LLM key.`;

  return {
    query,
    summary: bestSummary,
    sources: sources.slice(0, 3),
    provider: 'free_open_source_wikipedia_arxiv',
  };
}

export async function answerGeneralQuestionLocally(params: {
  query: string;
  language: DetectedLanguage;
  intentCategory: string;
}): Promise<{ reply: string; usedWebResearch: boolean }> {
  const { query, language, intentCategory } = params;
  const isTelugu = language === 'te' || language === 'te-en';

  // 1. Check built-in domain & general concept explainers first (never mentions database)
  for (const exp of GENERAL_EXPLAINERS) {
    if (exp.patterns.some((p) => p.test(query))) {
      return {
        reply: isTelugu ? exp.te : exp.en,
        usedWebResearch: false,
      };
    }
  }

  // 2. General knowledge, definitions, comparisons, or internet research -> free Wikipedia/DDG lookup
  if (
    intentCategory === 'general_knowledge' ||
    intentCategory === 'internet_research' ||
    /\b(what\s+is|who\s+is|how\s+does|why\s+does|explain|define|compare|difference\s+between|tell\s+me\s+about|latest|interesting)\b/i.test(query)
  ) {
    const research = await fetchFreeWebResearch(query);
    if (research.sources.length > 0) {
      const top = research.sources[0];
      const more = research.sources.slice(1).map((s) => `- **${s.title}**: ${s.url}`).join('\n');
      const reply = isTelugu
        ? `**${top.title}** gurinchi summary:\n\n${top.snippet}\n\nSource: ${top.url}${more ? `\n${more}` : ''}`
        : `Here's a clear overview of **${top.title}**:\n\n${top.snippet}\n\n**Verified Reference:** ${top.url}${more ? `\n${more}` : ''}`;
      return { reply, usedWebResearch: true };
    }
  }

  return {
    reply: isTelugu
      ? `Adi manchi question! Dini gurinchi detailed AI explanation kosam free Google AI Studio (` + '`GEMINI_API_KEY`' + `) ledha Groq (` + '`GROQ_API_KEY`' + `) connect chesthe nenu inka deeper ga explain cheyagalanu. Meanwhile, meeru em angle lo telusukovali anukuntunnaro konchem specific ga cheppandi!`
      : `That's a great question! If you'd like me to give an exact definition or comparison, name the specific concept (e.g., *"Compare RISC-V vs ARM"* or *"Explain Transformers"*), or connect a free no-card Google AI Studio \`GEMINI_API_KEY\` / Groq \`GROQ_API_KEY\` for open-ended reasoning.`,
    usedWebResearch: false,
  };
}
