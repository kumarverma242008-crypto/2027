import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  Plus,
  Search,
  Trash2,
  Edit3,
  Download,
  Send,
  Database,
  Sparkles,
  Check,
  CheckCircle2,
  ArrowUpRight,
  PanelRightOpen,
  PanelRightClose,
} from 'lucide-react';
import { api } from '../lib/api';
import type { MentorConversation, MentorMessage } from '../types/nexus';
import { GlassCard, PageHeader, Badge, inputClass, btnPrimary, btnSecondary } from '../components/ui/Primitives';

const MODES: {
  key: MentorConversation['mode'];
  label: string;
  desc: string;
}[] = [
  { key: 'ai_learning', label: 'AI Learning Mentor', desc: 'Fundamentals, RAG, Agents & Python' },
  { key: 'ece_technical', label: 'ECE Technical Mentor', desc: 'VLSI, Embedded, TinyML, PCB & EDA' },
  { key: 'project_dev', label: 'Project Dev Mentor', desc: 'Architecture, Debug & Hackathons' },
  { key: 'career_industry', label: 'Career & Industry', desc: 'Internships, Interviews & Outreach' },
  { key: 'accountability', label: 'Accountability Mentor', desc: 'Weekly/Monthly Reviews & Focus' },
];

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-slate-900 dark:text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 font-mono text-xs"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('_') && tok.endsWith('_') && tok.length > 2) {
      return (
        <em key={i} className="italic text-slate-600 dark:text-slate-300">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-sm font-bold text-cyan-700 dark:text-cyan-300 pt-2">
              {renderInlineMarkdown(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith('- ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-cyan-500 mt-1">•</span>
              <span>{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export function MentorPage() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<MentorConversation[]>([]);
  const [activeConvo, setActiveConvo] = useState<MentorConversation | null>(null);
  const [messages, setMessages] = useState<MentorMessage[]>([]);
  const [contextData, setContextData] = useState<any>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);

  const [searchQ, setSearchQ] = useState('');
  const [mode, setMode] = useState<MentorConversation['mode']>('ai_learning');
  const [inputMsg, setInputMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const loadMeta = useCallback(async () => {
    const [statusRes, ctxRes] = await Promise.all([
      api.get<{ geminiConfigured: boolean }>('/api/mentor/status'),
      api.get<{ context: any }>('/api/mentor/context'),
    ]);
    setGeminiConfigured(statusRes.geminiConfigured);
    setContextData(ctxRes.context);
  }, []);

  const loadConversations = useCallback(async () => {
    const res = await api.get<{ conversations: MentorConversation[] }>(
      `/api/mentor/conversations${searchQ.trim() ? `?q=${encodeURIComponent(searchQ.trim())}` : ''}`
    );
    setConversations(res.conversations);
    if (!activeConvo && res.conversations.length > 0) {
      setActiveConvo(res.conversations[0]);
      setMode(res.conversations[0].mode);
    }
  }, [searchQ, activeConvo]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConvo) {
      setMessages([]);
      return;
    }
    api
      .get<{ conversation: MentorConversation; messages: MentorMessage[] }>(
        `/api/mentor/conversations/${activeConvo.id}/messages`
      )
      .then((res) => {
        setMessages(res.messages);
        setMode(res.conversation.mode);
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      });
  }, [activeConvo?.id]);

  const createConversation = async (selectedMode = mode) => {
    const res = await api.post<{ conversation: MentorConversation }>('/api/mentor/conversations', {
      title: 'New Mentoring Session',
      mode: selectedMode,
    });
    setActiveConvo(res.conversation);
    setMessages([]);
    loadConversations();
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMsg.trim() || sending) return;
    setSending(true);
    try {
      let targetConvo = activeConvo;
      if (!targetConvo) {
        const created = await api.post<{ conversation: MentorConversation }>('/api/mentor/conversations', {
          title: 'New Mentoring Session',
          mode,
        });
        targetConvo = created.conversation;
        setActiveConvo(targetConvo);
      }

      const text = inputMsg.trim();
      setInputMsg('');
      const res = await api.post<{
        conversation: MentorConversation;
        userMessage: MentorMessage;
        assistantMessage: MentorMessage;
      }>(`/api/mentor/conversations/${targetConvo.id}/messages`, {
        content: text,
        mode,
      });

      setActiveConvo(res.conversation);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      loadConversations();
      loadMeta();
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } finally {
      setSending(false);
    }
  };

  const saveRename = async (id: string) => {
    if (!renameText.trim()) return;
    await api.patch(`/api/mentor/conversations/${id}`, { title: renameText.trim() });
    setRenamingId(null);
    loadConversations();
  };

  const deleteConvo = async (id: string) => {
    await api.delete(`/api/mentor/conversations/${id}`);
    if (activeConvo?.id === id) {
      setActiveConvo(null);
      setMessages([]);
    }
    loadConversations();
  };

  const exportConvo = async (format: 'markdown' | 'json') => {
    if (!activeConvo) return;
    const res = await fetch(`/api/mentor/conversations/${activeConvo.id}/export?format=${format}`, {
      credentials: 'include',
    });
    const text = await res.text();
    const blob = new Blob([text], { type: format === 'json' ? 'application/json' : 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-mentor-${activeConvo.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${
      format === 'json' ? 'json' : 'md'
    }`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        badge="NEXUS AI MENTOR"
        title="Context-Aware Engineering & Career Mentor"
        subtitle="Grounded in your persisted goals, skills, gaps, courses, projects, reviews, and past mentoring decisions. Server-side AI integration only."
        actions={
          <>
            <Badge variant={geminiConfigured ? 'emerald' : 'amber'}>
              {geminiConfigured ? 'Gemini Live API Connected' : 'Local Context-Grounded Engine'}
            </Badge>
            <button type="button" onClick={() => setShowContext((v) => !v)} className={btnSecondary}>
              {showContext ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
              Memory Context
            </button>
            <button type="button" onClick={() => createConversation()} className={btnPrimary}>
              <Plus className="w-4 h-4" /> New Chat
            </button>
          </>
        }
      />

      {/* 5 Mentor Modes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setMode(m.key)}
            className={`p-3 rounded-xl border text-left transition-all ${
              mode === m.key
                ? 'glass-panel border-cyan-500/40 bg-cyan-500/10'
                : 'border-slate-200 dark:border-slate-800 bg-white/40 dark:bg-slate-900/40 hover:border-slate-400'
            }`}
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-white">{m.label}</div>
            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{m.desc}</div>
          </button>
        ))}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Conversation Sidebar */}
        <GlassCard className="lg:col-span-3 p-4 flex flex-col max-h-[640px]">
          <div className="relative mb-3">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search conversations..."
              className={`${inputClass} pl-8 py-1.5 text-xs`}
            />
          </div>
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {conversations.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">No conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <div
                  key={c.id}
                  className={`p-2.5 rounded-xl border transition-colors ${
                    activeConvo?.id === c.id
                      ? 'bg-cyan-500/10 border-cyan-500/30'
                      : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-900/60'
                  }`}
                >
                  {renamingId === c.id ? (
                    <div className="flex gap-1">
                      <input
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className={`${inputClass} py-1 text-xs`}
                      />
                      <button
                        type="button"
                        onClick={() => saveRename(c.id)}
                        className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-500"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveConvo(c)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="text-xs font-semibold truncate">{c.title}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">{c.mode}</div>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(c.id);
                            setRenameText(c.title);
                          }}
                          className="p-1 text-slate-400 hover:text-cyan-500"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteConvo(c.id)}
                          className="p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </GlassCard>

        {/* Chat Area */}
        <GlassCard
          className={`${
            showContext ? 'lg:col-span-6' : 'lg:col-span-9'
          } p-4 sm:p-5 flex flex-col h-[640px]`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Bot className="w-5 h-5 text-cyan-500 shrink-0" />
              <div className="truncate">
                <div className="text-sm font-semibold truncate">
                  {activeConvo?.title || 'Start a new mentoring session'}
                </div>
                <div className="text-[11px] text-slate-500">
                  Mode: {MODES.find((m) => m.key === mode)?.label}
                </div>
              </div>
            </div>
            {activeConvo && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => exportConvo('markdown')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-xs hover:border-cyan-500/40 inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> .md
                </button>
                <button
                  type="button"
                  onClick={() => exportConvo('json')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-xs hover:border-cyan-500/40 inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> .json
                </button>
              </div>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto">
                <Sparkles className="w-8 h-8 text-cyan-500 mb-3" />
                <h3 className="text-sm font-semibold">Talk to NEXUS AI Agent &amp; Mentor</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Ask questions about your works &amp; schedule, or instruct me to create projects, schedule daily
                  tasks, and organize &amp; save your notes directly into the database.
                </p>
                <div className="flex flex-wrap justify-center gap-2 mt-4">
                  {[
                    'Create a new project called Edge AI Sensor Monitor using ESP32',
                    'Schedule my daily tasks: study Verilog 45m, build RAG API, write daily review',
                    'What is on my schedule and projects today?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setInputMsg(prompt)}
                      className="text-xs px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white whitespace-pre-wrap'
                          : 'bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {m.role === 'assistant' ? <FormattedMessage content={m.content} /> : m.content}
                      {m.role === 'assistant' && m.provider_used && (
                      <div className="text-[10px] font-mono text-slate-400 mt-2 pt-1.5 border-t border-slate-200/50 dark:border-slate-800">
                        Engine: {m.provider_used}
                      </div>
                    )}
                  </div>
                  {m.role === 'assistant' && m.actions && m.actions.length > 0 && (
                    <div className="mt-2 max-w-[85%] w-full space-y-1.5">
                      {m.actions.map((act, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => navigate(act.route)}
                          className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-left hover:border-emerald-400 transition-colors"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                                {act.label}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">{act.detail}</div>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-emerald-500 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form onSubmit={sendMessage} className="pt-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
            <input
              value={inputMsg}
              onChange={(e) => setInputMsg(e.target.value)}
              placeholder={`Ask ${MODES.find((m) => m.key === mode)?.label}...`}
              className={inputClass}
            />
            <button type="submit" disabled={sending || !inputMsg.trim()} className={btnPrimary}>
              <Send className="w-4 h-4" />
              {sending ? 'Thinking...' : 'Send'}
            </button>
          </form>
        </GlassCard>

        {/* Inspectable Retrieved Context Drawer */}
        {showContext && contextData && (
          <GlassCard className="lg:col-span-3 p-4 h-[640px] overflow-y-auto space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
              <Database className="w-4 h-4" /> Retrieved Persistent Context
            </div>
            <p className="text-[11px] text-slate-500">
              Only facts shown here are known to the mentor. Nothing is fabricated.
            </p>
            <div className="space-y-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/70">
                <div className="font-semibold">Courses ({contextData.courses?.length || 0})</div>
                <div className="text-slate-500 mt-0.5">
                  {contextData.courses?.slice(0, 4).map((c: any) => `${c.title} (${c.completionPct}%)`).join(', ') || 'None yet'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/70">
                <div className="font-semibold">Skills ({contextData.skills?.length || 0})</div>
                <div className="text-slate-500 mt-0.5">
                  {contextData.skills?.slice(0, 5).map((s: any) => `${s.name} ${s.proficiency}%`).join(', ') || 'None yet'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/70">
                <div className="font-semibold">Weaknesses &amp; Gaps</div>
                <div className="text-slate-500 mt-0.5">
                  {contextData.weaknessesAndGaps?.slice(0, 4).join('; ') || 'None flagged yet'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/70">
                <div className="font-semibold">Projects ({contextData.projects?.length || 0})</div>
                <div className="text-slate-500 mt-0.5">
                  {contextData.projects?.map((p: any) => `${p.title} (${p.stage})`).join(', ') || 'None yet'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/70">
                <div className="font-semibold">Goals ({contextData.goals?.length || 0})</div>
                <div className="text-slate-500 mt-0.5">
                  {contextData.goals?.slice(0, 4).map((g: any) => g.title).join(', ') || 'None yet'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/70">
                <div className="font-semibold">Completed Milestones</div>
                <div className="text-slate-500 mt-0.5">
                  {contextData.achievements?.map((a: any) => a.title).join(', ') || 'None yet'}
                </div>
              </div>
            </div>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
