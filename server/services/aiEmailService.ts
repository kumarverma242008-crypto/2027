import { dbGet } from '../db/database.js';
import { buildMentorContext, generateFreeLlmText } from './aiMentor.js';

export type EmailStyle =
  | 'formal_professional'
  | 'friendly_professional'
  | 'academic'
  | 'corporate'
  | 'follow_up'
  | 'request_permission'
  | 'thank_you'
  | 'application_internship'
  | 'custom';

export type EmailAiAction = 'generate' | 'regenerate' | 'improve' | 'shorten' | 'change_tone';

export const EMAIL_STYLE_META: Record<EmailStyle, { label: string; toneGuide: string }> = {
  formal_professional: { label: 'Formal Professional', toneGuide: 'Polished, respectful, clear executive structure' },
  friendly_professional: { label: 'Friendly Professional', toneGuide: 'Warm, approachable yet crisp and credible' },
  academic: { label: 'Academic', toneGuide: 'Respectful faculty/department format with clear academic intent' },
  corporate: { label: 'Corporate', toneGuide: 'Direct, outcome-oriented business communication' },
  follow_up: { label: 'Follow-up', toneGuide: 'Polite check-in referencing prior contact without being pushy' },
  request_permission: { label: 'Request & Permission', toneGuide: 'Structured proposal with logistics, purpose, and gratitude' },
  thank_you: { label: 'Thank You', toneGuide: 'Sincere appreciation mentioning specific discussion points' },
  application_internship: { label: 'Application & Internship', toneGuide: 'Confident student outreach connecting real skills and projects' },
  custom: { label: 'Custom', toneGuide: 'Balanced modern professional English tailored to instructions' },
};

export interface GeneratedEmailOutput {
  subject: string;
  body: string;
  style: EmailStyle;
  providerUsed: string;
  missingFields: string[];
  contextUsed: string[];
}

export async function generateProfessionalEmail(params: {
  userId: string;
  instruction?: string;
  recipientEmail?: string;
  recipientName?: string;
  style?: EmailStyle;
  action?: EmailAiAction;
  currentSubject?: string;
  currentBody?: string;
  extraContext?: string;
}): Promise<GeneratedEmailOutput> {
  const style: EmailStyle =
    params.style && EMAIL_STYLE_META[params.style] ? params.style : 'formal_professional';
  const action: EmailAiAction = params.action || 'generate';
  const ctx = await buildMentorContext(params.userId);
  const profileRow = await dbGet<any>(
    `SELECT college, degree, branch, graduation_year, linkedin_url, github_url, headline FROM profiles WHERE user_id = ?`,
    [params.userId]
  );

  const fullName = ctx.userName || 'Student';
  const educationLine = [
    profileRow?.degree || 'B.Tech',
    profileRow?.branch || 'Electronics & Communication Engineering',
    profileRow?.college ? `at ${profileRow.college}` : '',
    profileRow?.graduation_year ? `(Class of ${profileRow.graduation_year})` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const contextUsed: string[] = [];
  if (profileRow?.college || profileRow?.branch) contextUsed.push(`Education: ${educationLine}`);
  if (ctx.projects.length > 0) contextUsed.push(`Top Project: ${ctx.projects[0].title}`);
  if (ctx.workshops.length > 0) contextUsed.push(`Workshop: ${ctx.workshops[0].title}`);

  const realFacts = {
    senderName: fullName,
    education: educationLine,
    linkedin: profileRow?.linkedin_url || '',
    github: profileRow?.github_url || '',
    projects: ctx.projects.slice(0, 3).map((p) => ({
      title: p.title,
      stage: p.stage,
      ai: p.aiIntegration,
      ece: p.eceIntegration,
    })),
    workshops: ctx.workshops.slice(0, 2).map((w) => ({ title: w.title, status: w.status })),
  };

  const styleInfo = EMAIL_STYLE_META[style];
  const systemPrompt = [
    `You are AURA, the professional email writer inside NEXUS 2027.`,
    `Write in modern, clear, natural professional English. Never use robotic fluff or overly complex vocabulary.`,
    `CRITICAL GROUNDING RULE: Only use verified personal details from REAL USER CONTEXT below. NEVER invent achievements, company names, dates, or commitments that are missing — insert clean [Bracket Placeholders] (e.g. [HR Name], [Company Name], [Date]) and list them in missingFields.`,
    `Include: Subject line, Greeting, Clear Introduction, Main Message, Relevant Supporting Details, Professional Closing, and Signature (${fullName}).`,
    `Style: ${styleInfo.label} (${styleInfo.toneGuide}).`,
    `Return ONLY valid JSON: {"subject":"...","body":"...","missingFields":["..."]}`,
    ``,
    `REAL USER CONTEXT:`,
    JSON.stringify(realFacts, null, 2),
  ].join('\n');

  const userTaskPrompt = [
    `Action: ${action}`,
    params.instruction ? `User Instruction: ${params.instruction}` : '',
    params.recipientName ? `Recipient Name: ${params.recipientName}` : '',
    params.recipientEmail ? `Recipient Email: ${params.recipientEmail}` : '',
    params.currentSubject ? `Current Subject: ${params.currentSubject}` : '',
    params.currentBody ? `Current Body:\n${params.currentBody}` : '',
    params.extraContext ? `Extra Context: ${params.extraContext}` : '',
    action === 'shorten'
      ? `Make the email concise (around 80-115 words) while keeping all key facts, greeting, closing, and signature.`
      : action === 'improve'
      ? `Polish grammar, clarity, flow, and professionalism without changing verified facts.`
      : action === 'change_tone'
      ? `Rewrite cleanly in the "${styleInfo.label}" tone while preserving factual details.`
      : `Generate a complete, ready-to-edit professional email.`,
  ]
    .filter(Boolean)
    .join('\n');

  const llm = await generateFreeLlmText({
    systemPrompt,
    userMessage: userTaskPrompt,
    temperature: action === 'regenerate' ? 0.72 : 0.45,
    maxTokens: 900,
  });

  if (llm?.ok && llm.text) {
    try {
      const jsonMatch = llm.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (typeof parsed.subject === 'string' && typeof parsed.body === 'string') {
          return {
            subject: parsed.subject.trim(),
            body: parsed.body.trim(),
            style,
            providerUsed: llm.providerUsed,
            missingFields: Array.isArray(parsed.missingFields) ? parsed.missingFields.map(String) : [],
            contextUsed,
          };
        }
      }
    } catch {
      // fall through cleanly to deterministic composer
    }
  }

  return buildDeterministicProfessionalEmail({
    instruction: params.instruction || '',
    recipientName: params.recipientName || '',
    recipientEmail: params.recipientEmail || '',
    style,
    action,
    currentSubject: params.currentSubject || '',
    currentBody: params.currentBody || '',
    fullName,
    educationLine,
    topProject: ctx.projects[0]?.title || '',
    topWorkshop: ctx.workshops[0]?.title || '',
    linkedinUrl: profileRow?.linkedin_url || '',
    contextUsed,
  });
}

function buildDeterministicProfessionalEmail(opts: {
  instruction: string;
  recipientName: string;
  recipientEmail: string;
  style: EmailStyle;
  action: EmailAiAction;
  currentSubject: string;
  currentBody: string;
  fullName: string;
  educationLine: string;
  topProject: string;
  topWorkshop: string;
  linkedinUrl: string;
  contextUsed: string[];
}): GeneratedEmailOutput {
  const lower = opts.instruction.toLowerCase();
  const recipientGreet = opts.recipientName ? opts.recipientName.trim() : '';
  const signature = [
    `Best regards,`,
    opts.fullName,
    opts.educationLine,
    opts.linkedinUrl ? `LinkedIn: ${opts.linkedinUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const signOffWord =
    opts.style === 'friendly_professional'
      ? 'Warm regards,'
      : opts.style === 'academic' || opts.style === 'request_permission'
      ? 'Respectfully,'
      : 'Sincerely,';

  const customSignature = signature.replace('Best regards,', signOffWord);

  // Editor transformations on existing body (shorten / improve / change_tone)
  if (opts.currentBody.trim() && (opts.action === 'shorten' || opts.action === 'improve' || opts.action === 'change_tone')) {
    const cleanedLines = opts.currentBody
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const subject = opts.currentSubject.trim() || 'Following Up';

    if (opts.action === 'shorten') {
      const firstGreeting = cleanedLines[0]?.match(/^(dear|hi|hello)/i) ? cleanedLines[0] : `Dear ${recipientGreet || '[Recipient Name]'},`;
      const coreParagraphs = cleanedLines
        .filter((l) => !/^(dear|hi|hello|best|warm|sincerely|respectfully|regards)/i.test(l) && l !== opts.fullName)
        .slice(0, 2);
      const compactBody = [
        firstGreeting,
        '',
        coreParagraphs.join(' ').slice(0, 360),
        '',
        customSignature,
      ].join('\n');
      return {
        subject,
        body: compactBody,
        style: opts.style,
        providerUsed: 'aura_local_email_composer',
        missingFields: extractBracketPlaceholders(compactBody),
        contextUsed: opts.contextUsed,
      };
    }

    const bodyNormalized = cleanedLines
      .map((l) =>
        /^(best regards|warm regards|sincerely|respectfully|kind regards),?$/i.test(l) ? signOffWord : l
      )
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n');

    return {
      subject,
      body: bodyNormalized,
      style: opts.style,
      providerUsed: 'aura_local_email_composer',
      missingFields: extractBracketPlaceholders(bodyNormalized),
      contextUsed: opts.contextUsed,
    };
  }

  // Scenario 1: Internship HR Joining Process / Clarification
  if (/\b(internship|hr|joining|onboarding|offer)\b/i.test(lower)) {
    const greeting = `Dear ${recipientGreet || '[HR / Recruiter Name]'},`;
    const intro =
      opts.action === 'regenerate'
        ? `I hope you are having a productive week. I am writing to kindly request clarification regarding the joining and onboarding process for my upcoming internship at [Company Name].`
        : `I hope this message finds you well. Thank you again for the internship opportunity at [Company Name]. I am reaching out to confirm a few details regarding my upcoming joining process.`;
    const details = [
      `Could you please share clarity on the following items so I can prepare everything well ahead of time?`,
      `- Confirmed joining date and reporting time ([Tentative Date])`,
      `- Required documents or verification forms to submit prior to Day 1`,
      `- Any pre-onboarding setup or team orientation schedule`,
    ].join('\n');
    const closing = `I am genuinely excited to contribute to the team${opts.topProject ? ` and apply my hands-on experience from projects like ${opts.topProject}` : ''}. Thank you for your time and guidance.`;

    const body = [greeting, '', intro, '', details, '', closing, '', customSignature].join('\n');
    return {
      subject: 'Clarification Regarding Internship Joining & Onboarding Process — [Company Name]',
      body,
      style: opts.style === 'formal_professional' ? 'application_internship' : opts.style,
      providerUsed: 'aura_local_email_composer',
      missingFields: extractBracketPlaceholders(body),
      contextUsed: opts.contextUsed,
    };
  }

  // Scenario 2: College Workshop Permission Request
  if (/\b(workshop|permission|college|hod|principal|faculty|seminar|session)\b/i.test(lower)) {
    const workshopTitle = opts.topWorkshop || '[Workshop Title, e.g., Hands-On AI & Embedded Systems Workshop]';
    const greeting = `Respected ${recipientGreet || '[HOD / Faculty Coordinator Name]'},`;
    const intro = `I am ${opts.fullName}, pursuing ${opts.educationLine}. I am writing to respectfully request permission to organize a beginner-friendly student workshop titled "${workshopTitle}" for our engineering students.`;
    const details = [
      `Proposed Workshop Summary:`,
      `- Topic & Scope: Practical introduction to modern AI development and real-world engineering workflows`,
      `- Proposed Date & Duration: [Proposed Date], [Duration / Time Slot]`,
      `- Venue & Requirements: [Seminar Hall / Lab Room], projector, and basic Wi-Fi access`,
      `- Target Participants: Interested undergraduate students (no prior advanced prerequisites required)`,
    ].join('\n');
    const closing = `The session is structured to help peers build practical skills cleanly alongside their coursework. I would be grateful for an opportunity to discuss the schedule and share the session outline at your convenience.`;

    const body = [greeting, '', intro, '', details, '', closing, '', customSignature].join('\n');
    return {
      subject: `Request for Permission to Conduct Student AI Workshop — ${workshopTitle}`,
      body,
      style: opts.style === 'formal_professional' ? 'request_permission' : opts.style,
      providerUsed: 'aura_local_email_composer',
      missingFields: extractBracketPlaceholders(body),
      contextUsed: opts.contextUsed,
    };
  }

  // Scenario 3: Application Follow-up
  if (/\b(follow[\s-]?up|status|application|applied)\b/i.test(lower)) {
    const greeting = `Dear ${recipientGreet || '[Hiring Manager / Recruiter Name]'},`;
    const intro = `I hope you are doing well. I am writing to politely follow up on my application for the [Role / Internship Title] position at [Company Name], submitted on [Application Date].`;
    const projectNote = opts.topProject
      ? `Since applying, I have continued advancing my work on ${opts.topProject}, strengthening my practical problem-solving skills.`
      : `I remain very enthusiastic about the opportunity to contribute my engineering and AI skills to your team.`;
    const closing = `Whenever your schedule permits, I would appreciate any update on the review timeline. Thank you for your time and consideration.`;

    const body = [greeting, '', intro, '', projectNote, '', closing, '', customSignature].join('\n');
    return {
      subject: `Following Up: [Role / Internship Title] Application — ${opts.fullName}`,
      body,
      style: opts.style === 'formal_professional' ? 'follow_up' : opts.style,
      providerUsed: 'aura_local_email_composer',
      missingFields: extractBracketPlaceholders(body),
      contextUsed: opts.contextUsed,
    };
  }

  // Scenario 4: Post-Interview Thank You
  if (/\b(thank[\s-]?you|thanks|interview|interviewed)\b/i.test(lower)) {
    const greeting = `Dear ${recipientGreet || '[Interviewer Name]'},`;
    const intro = `Thank you very much for taking the time to speak with me today regarding the [Role / Internship Title] role at [Company Name]. I truly enjoyed our conversation about [Specific Topic Discussed].`;
    const projectNote = opts.topProject
      ? `Our discussion reinforced my excitement to bring the practical mindset I have built through projects like ${opts.topProject} to your team.`
      : `Our conversation made me even more excited about the team's engineering work and how I could contribute.`;
    const closing = `Please feel free to reach out if you need any additional details from my side. Thank you again for your time and consideration.`;

    const body = [greeting, '', intro, '', projectNote, '', closing, '', customSignature].join('\n');
    return {
      subject: `Thank You — [Role / Internship Title] Interview`,
      body,
      style: opts.style === 'formal_professional' ? 'thank_you' : opts.style,
      providerUsed: 'aura_local_email_composer',
      missingFields: extractBracketPlaceholders(body),
      contextUsed: opts.contextUsed,
    };
  }

  // General Custom Professional Email
  const cleanPurpose = opts.instruction.trim() || '[Purpose of Email]';
  const greeting =
    opts.style === 'friendly_professional'
      ? `Hi ${recipientGreet || '[Recipient Name]'},`
      : `Dear ${recipientGreet || '[Recipient Name]'},`;
  const intro = `I hope you are doing well. I am ${opts.fullName} (${opts.educationLine}), reaching out regarding ${cleanPurpose.replace(/^(write|prepare|generate|draft)\s+(an?\s+)?email\s+(to|about|regarding|for)?\s*/i, '')}.`;
  const support = opts.topProject
    ? `For context, I am currently working on ${opts.topProject} and focusing on practical AI and Electronics Engineering applications.`
    : `I would appreciate your guidance or a brief response regarding [Key Question / Next Step].`;
  const body = [greeting, '', intro, '', support, '', `Thank you for your time and consideration.`, '', customSignature].join('\n');

  return {
    subject: `[Subject: ${cleanPurpose.slice(0, 60)}]`,
    body,
    style: opts.style,
    providerUsed: 'aura_local_email_composer',
    missingFields: extractBracketPlaceholders(body),
    contextUsed: opts.contextUsed,
  };
}

function extractBracketPlaceholders(text: string): string[] {
  const matches = text.match(/\[[^\]]{2,55}\]/g) || [];
  return Array.from(new Set(matches)).slice(0, 8);
}
