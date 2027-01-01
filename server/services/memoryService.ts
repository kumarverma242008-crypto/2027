import { dbAll, dbGet, dbRun } from '../db/database.js';
import { generateId } from '../utils/crypto.js';
import { buildMentorContext, type RetrievedMentorContext } from './aiMentor.js';

export type MemoryCategory = 'profile' | 'activity' | 'conversation';

export interface AgentMemoryRecord {
  id: string;
  category: MemoryCategory;
  memory_key: string;
  content: string;
  source: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProactiveSuggestion {
  id: string;
  type: 'revision' | 'deadline' | 'goal' | 'task' | 'milestone' | 'followup';
  title: string;
  detail: string;
  route: string;
  priority: 'low' | 'medium' | 'high';
}

export interface RetrievedMemoryBundle {
  profileMemory: RetrievedMentorContext;
  savedMemoryNotes: {
    profile: AgentMemoryRecord[];
    activity: AgentMemoryRecord[];
    conversation: AgentMemoryRecord[];
  };
  recentTasks: { id: string; title: string; due_date: string | null; completed: boolean; priority: string }[];
  recentConversations: { id: string; title: string; mode: string; summary: string; updated_at: string }[];
  preferences: {
    proactiveSuggestionsEnabled: boolean;
    preferredLanguage: string;
  };
}

export async function saveMemoryFact(params: {
  userId: string;
  category: MemoryCategory;
  memoryKey?: string;
  content: string;
  source?: string;
  pinned?: boolean;
}): Promise<AgentMemoryRecord | null> {
  const cleanContent = params.content.trim().slice(0, 600);
  if (!cleanContent) return null;

  const cleanKey = (params.memoryKey || cleanContent.slice(0, 64)).trim().toLowerCase();
  const nowStr = new Date().toISOString();

  // Deduplicate exact same fact
  const existing = await dbGet<any>(
    `SELECT * FROM agent_memory WHERE user_id = ? AND category = ? AND (LOWER(content) = LOWER(?) OR (memory_key != '' AND LOWER(memory_key) = ?)) LIMIT 1`,
    [params.userId, params.category, cleanContent, cleanKey]
  );

  if (existing) {
    await dbRun(
      `UPDATE agent_memory SET content = ?, pinned = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      [cleanContent, params.pinned ? 1 : existing.pinned, nowStr, existing.id, params.userId]
    );
    const updated = await dbGet<any>(`SELECT * FROM agent_memory WHERE id = ?`, [existing.id]);
    return hydrateMemory(updated);
  }

  const id = generateId();
  await dbRun(
    `INSERT INTO agent_memory (id, user_id, category, memory_key, content, source, pinned, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.category,
      cleanKey,
      cleanContent,
      params.source || 'nexus_ai',
      params.pinned ? 1 : 0,
      nowStr,
      nowStr,
    ]
  );
  const created = await dbGet<any>(`SELECT * FROM agent_memory WHERE id = ?`, [id]);
  return hydrateMemory(created);
}

export async function listMemoryItems(userId: string, category?: MemoryCategory): Promise<AgentMemoryRecord[]> {
  const rows = category
    ? await dbAll<any>(
        `SELECT * FROM agent_memory WHERE user_id = ? AND category = ? ORDER BY pinned DESC, updated_at DESC LIMIT 80`,
        [userId, category]
      )
    : await dbAll<any>(
        `SELECT * FROM agent_memory WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC LIMIT 120`,
        [userId]
      );
  return rows.map(hydrateMemory);
}

export async function updateMemoryItem(
  userId: string,
  id: string,
  updates: { content?: string; category?: MemoryCategory; pinned?: boolean }
): Promise<AgentMemoryRecord | null> {
  const existing = await dbGet<any>(`SELECT * FROM agent_memory WHERE id = ? AND user_id = ?`, [id, userId]);
  if (!existing) return null;
  const nextContent = typeof updates.content === 'string' && updates.content.trim()
    ? updates.content.trim().slice(0, 600)
    : existing.content;
  const nextCategory = updates.category && ['profile', 'activity', 'conversation'].includes(updates.category)
    ? updates.category
    : existing.category;
  const nextPinned = typeof updates.pinned === 'boolean' ? (updates.pinned ? 1 : 0) : existing.pinned;
  const nowStr = new Date().toISOString();

  await dbRun(
    `UPDATE agent_memory SET content = ?, category = ?, pinned = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    [nextContent, nextCategory, nextPinned, nowStr, id, userId]
  );
  const updated = await dbGet<any>(`SELECT * FROM agent_memory WHERE id = ?`, [id]);
  return updated ? hydrateMemory(updated) : null;
}

export async function deleteMemoryItem(userId: string, id: string): Promise<boolean> {
  const r = await dbRun(`DELETE FROM agent_memory WHERE id = ? AND user_id = ?`, [id, userId]);
  return r.changes > 0;
}

export async function clearQuickAgentHistory(userId: string): Promise<number> {
  const convo = await dbGet<{ id: string }>(
    `SELECT id FROM mentor_conversations WHERE user_id = ? AND title = 'NEXUS Quick Agent' LIMIT 1`,
    [userId]
  );
  if (!convo) return 0;
  const res = await dbRun(`DELETE FROM mentor_messages WHERE conversation_id = ? AND user_id = ?`, [
    convo.id,
    userId,
  ]);
  await dbRun(`UPDATE mentor_conversations SET summary = '', updated_at = ? WHERE id = ?`, [
    new Date().toISOString(),
    convo.id,
  ]);
  return res.changes;
}

export function extractAutoMemoryFacts(userMessage: string): { category: MemoryCategory; content: string; memoryKey: string }[] {
  const facts: { category: MemoryCategory; content: string; memoryKey: string }[] = [];
  const trimmed = userMessage.trim();
  const prefMatch = trimmed.match(/(?:i\s+prefer|my\s+learning\s+preference\s+is|i\s+learn\s+best\s+(?:by|when|with))\s+([^.\n!?]{6,160})/i);
  if (prefMatch) {
    facts.push({
      category: 'profile',
      memoryKey: 'learning_preference',
      content: `Learning preference: ${prefMatch[0].trim()}`,
    });
  }
  const goalMatch = trimmed.match(/(?:my\s+(?:main|primary|long-term|2027)?\s*goal\s+is\s+(?:to\s+)?|i\s+want\s+to\s+become\s+(?:a|an)\s+)([^.\n!?]{6,160})/i);
  if (goalMatch) {
    facts.push({
      category: 'profile',
      memoryKey: 'career_ambition',
      content: `Goal / Ambition: ${goalMatch[0].trim()}`,
    });
  }
  return facts;
}

export async function retrieveRelevantMemory(userId: string, query: string): Promise<RetrievedMemoryBundle> {
  const [profileMemory, rawNotes, recentTasks, recentConvos, profilePrefs] = await Promise.all([
    buildMentorContext(userId),
    listMemoryItems(userId),
    dbAll<any>(
      `SELECT id, title, due_date, completed, priority FROM tasks WHERE user_id = ? ORDER BY completed ASC, updated_at DESC LIMIT 20`,
      [userId]
    ),
    dbAll<any>(
      `SELECT id, title, mode, summary, updated_at FROM mentor_conversations WHERE user_id = ? AND summary != '' ORDER BY updated_at DESC LIMIT 8`,
      [userId]
    ),
    dbGet<{ proactive_suggestions_enabled: number | null; preferred_language: string | null }>(
      `SELECT proactive_suggestions_enabled, preferred_language FROM profiles WHERE user_id = ?`,
      [userId]
    ),
  ]);

  const queryTerms = query
    .toLowerCase()
    .split(/[^a-z0-9\u0C00-\u0C7F]+/)
    .filter((w) => w.length >= 3);

  const scoreAndSort = (items: AgentMemoryRecord[]) =>
    items
      .map((item) => {
        const lower = `${item.memory_key} ${item.content}`.toLowerCase();
        const matches = queryTerms.reduce((acc, term) => acc + (lower.includes(term) ? 1 : 0), 0);
        return { item, score: (item.pinned ? 5 : 0) + matches * 3 };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((x) => x.item);

  return {
    profileMemory,
    savedMemoryNotes: {
      profile: scoreAndSort(rawNotes.filter((n) => n.category === 'profile')),
      activity: scoreAndSort(rawNotes.filter((n) => n.category === 'activity')),
      conversation: scoreAndSort(rawNotes.filter((n) => n.category === 'conversation')),
    },
    recentTasks: recentTasks.map((t) => ({
      ...t,
      completed: Boolean(t.completed),
    })),
    recentConversations: recentConvos,
    preferences: {
      proactiveSuggestionsEnabled: profilePrefs?.proactive_suggestions_enabled !== 0,
      preferredLanguage: profilePrefs?.preferred_language || 'auto',
    },
  };
}

export async function getProactiveInsights(userId: string): Promise<ProactiveSuggestion[]> {
  const pref = await dbGet<{ proactive_suggestions_enabled: number | null }>(
    `SELECT proactive_suggestions_enabled FROM profiles WHERE user_id = ?`,
    [userId]
  );
  if (pref && pref.proactive_suggestions_enabled === 0) return [];

  const today = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  const [pendingTasks, weakSkills, activeGoals, contactsDue, hackathonsSoon, projects] = await Promise.all([
    dbAll<any>(
      `SELECT id, title, due_date FROM tasks WHERE user_id = ? AND completed = 0 AND due_date IS NOT NULL AND due_date <= ? LIMIT 3`,
      [userId, today]
    ),
    dbAll<any>(
      `SELECT id, name, domain, current_proficiency, revision_status FROM skills WHERE user_id = ? AND (revision_status = 'needs_revision' OR current_proficiency < 35) ORDER BY current_proficiency ASC LIMIT 2`,
      [userId]
    ),
    dbAll<any>(
      `SELECT id, title, progress FROM goals WHERE user_id = ? AND status = 'active' AND progress < 25 ORDER BY updated_at ASC LIMIT 2`,
      [userId]
    ),
    dbAll<any>(
      `SELECT id, name, company, follow_up_date FROM contacts WHERE user_id = ? AND follow_up_date IS NOT NULL AND follow_up_date != '' AND follow_up_date <= ? LIMIT 2`,
      [userId, today]
    ),
    dbAll<any>(
      `SELECT id, name, registration_deadline FROM hackathons WHERE user_id = ? AND registration_deadline IS NOT NULL AND registration_deadline >= ? AND registration_deadline <= ? LIMIT 2`,
      [userId, today, nextWeek]
    ),
    dbAll<any>(
      `SELECT id, title, stage, progress_pct FROM projects WHERE user_id = ? AND stage != 'published' ORDER BY updated_at DESC LIMIT 2`,
      [userId]
    ),
  ]);

  const suggestions: ProactiveSuggestion[] = [];

  for (const h of hackathonsSoon) {
    suggestions.push({
      id: `hack-${h.id}`,
      type: 'deadline',
      title: `Upcoming Hackathon Deadline: ${h.name}`,
      detail: `Registration deadline is ${h.registration_deadline}. Check prototype readiness.`,
      route: '/hackathons',
      priority: 'high',
    });
  }

  for (const t of pendingTasks) {
    suggestions.push({
      id: `task-${t.id}`,
      type: 'task',
      title: `Pending Scheduled Task: ${t.title}`,
      detail: `Scheduled for ${t.due_date}. Complete it or move it to tomorrow.`,
      route: '/goals',
      priority: 'high',
    });
  }

  for (const c of contactsDue) {
    suggestions.push({
      id: `contact-${c.id}`,
      type: 'followup',
      title: `Follow-up Due: ${c.name}`,
      detail: `${c.company || 'Connection'} follow-up scheduled for ${c.follow_up_date}.`,
      route: '/networking',
      priority: 'medium',
    });
  }

  for (const s of weakSkills) {
    suggestions.push({
      id: `skill-${s.id}`,
      type: 'revision',
      title: `Revision Recommended: ${s.name}`,
      detail: `Currently at ${s.current_proficiency}% (${s.revision_status.replace('_', ' ')}).`,
      route: s.domain === 'ece' ? '/ece-lab' : s.domain === 'personal' ? '/skills' : '/academy',
      priority: 'medium',
    });
  }

  for (const p of projects) {
    suggestions.push({
      id: `proj-${p.id}`,
      type: 'milestone',
      title: `Advance Project: ${p.title}`,
      detail: `Stage: ${p.stage} (${p.progress_pct}%). Add or finish your next milestone.`,
      route: '/projects',
      priority: 'low',
    });
  }

  for (const g of activeGoals) {
    suggestions.push({
      id: `goal-${g.id}`,
      type: 'goal',
      title: `Goal Needs Attention: ${g.title}`,
      detail: `Progress is currently at ${g.progress}%. Schedule a focused session today.`,
      route: '/goals',
      priority: 'low',
    });
  }

  return suggestions.slice(0, 5);
}

function hydrateMemory(row: any): AgentMemoryRecord {
  return {
    id: row.id,
    category: (row.category || 'profile') as MemoryCategory,
    memory_key: row.memory_key || '',
    content: row.content || '',
    source: row.source || 'nexus_ai',
    pinned: Boolean(row.pinned),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
