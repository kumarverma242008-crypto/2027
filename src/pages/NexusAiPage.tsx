import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mic,
  MicOff,
  Square,
  Send,
  Database,
  Sparkles,
  CheckCircle2,
  Circle,
  ArrowUpRight,
  Plus,
  LayoutDashboard,
  FolderGit2,
  Calendar,
  Trash2,
  Volume2,
  VolumeX,
  Bell,
  X,
  Globe,
  Cpu,
  Pencil,
  Check,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type {
  AgentAction,
  AgentConfirmationPayload,
  AgentMemoryItem,
  ProactiveSuggestion,
  TaskItem,
} from '../types/nexus';
import { NexusOrbCore, type NexusAgentState } from '../components/nexus/NexusOrbCore';
import {
  speechEngine,
  getSpeechCapabilities,
  type SpeechLangSetting,
} from '../services/speechService';
import { navigateSafely } from '../services/navigationService';
import { GlassCard, Badge, inputClass, btnPrimary, btnSecondary } from '../components/ui/Primitives';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: AgentAction[];
  navigationRoute?: string;
  requiresConfirmation?: AgentConfirmationPayload;
  provider_used?: string;
}

interface HubPayload {
  geminiConfigured: boolean;
  preferredLanguage: SpeechLangSetting;
  proactiveSuggestionsEnabled: boolean;
  dailyFocus: string;
  missionNote: string;
  stats: {
    overallProgress: number;
    aiLearningPct: number;
    eceSkillsPct: number;
    weekLearningHours: number;
    totalLearningHours: number;
    learningStreak: number;
    projectsTotal: number;
    projectsActive: number;
    hackathonsTotal: number;
    goalsTotal: number;
    goalsCompleted: number;
    todayTasks: TaskItem[];
  };
  proactiveSuggestions: ProactiveSuggestion[];
  recentActions: AgentAction[];
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[11px]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('_') && tok.endsWith('_') && tok.length > 2) {
      return (
        <em key={i} className="italic text-slate-300">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function FormattedHudMessage({ content }: { content: string }) {
  return (
    <div className="space-y-1 text-xs leading-relaxed">
      {content.split('\n').map((line, i) => {
        const t = line.trim();
        if (!t) return <div key={i} className="h-1" />;
        if (t.startsWith('### ')) {
          return (
            <div key={i} className="text-xs font-bold text-cyan-300 pt-1">
              {renderInline(t.slice(4))}
            </div>
          );
        }
        if (t.startsWith('- ')) {
          return (
            <div key={i} className="flex items-start gap-1.5">
              <span className="text-cyan-400 mt-0.5">•</span>
              <span>{renderInline(t.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

function StatGauge({
  valueLabel,
  label,
  pct,
  colorClass,
}: {
  valueLabel: string;
  label: string;
  pct: number;
  colorClass: string;
}) {
  const clamped = Math.max(8, Math.min(100, pct));
  const dashOffset = 100 - clamped;
  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative w-12 h-12 flex items-center justify-center">
        <svg viewBox="0 0 36 36" className="w-12 h-12 -rotate-90">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="3" />
          <circle
            cx="18"
            cy="18"
            r="15.9"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeDasharray="100 100"
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            className={colorClass}
          />
        </svg>
        <span className="absolute text-[11px] font-bold font-mono text-white">{valueLabel}</span>
      </div>
      <span className="text-[11px] text-slate-400 mt-1">{label}</span>
    </div>
  );
}

export function NexusAiPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [hub, setHub] = useState<HubPayload | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [inputMode, setInputMode] = useState<'voice' | 'text'>('voice');
  const [language, setLanguage] = useState<SpeechLangSetting>('auto');
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [agentState, setAgentState] = useState<NexusAgentState>('IDLE');
  const [audioLevel, setAudioLevel] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [statusError, setStatusError] = useState('');
  const [inputText, setInputText] = useState('');

  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memories, setMemories] = useState<AgentMemoryItem[]>([]);
  const [memoryDraft, setMemoryDraft] = useState('');
  const [memoryCat, setMemoryCat] = useState<'profile' | 'activity' | 'conversation'>('profile');
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState('');
  const [clearConfirmPending, setClearConfirmPending] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const lastVoiceRef = useRef<{ text: string; ts: number }>({ text: '', ts: 0 });
  const speechCaps = getSpeechCapabilities();

  const loadHubOnly = useCallback(async () => {
    try {
      const hubRes = await api.get<HubPayload>('/api/agent/hub');
      setHub(hubRes);
      if (hubRes.preferredLanguage) setLanguage(hubRes.preferredLanguage);
    } catch {
      // ignore
    }
  }, []);

  const loadHubAndHistory = useCallback(async () => {
    try {
      const [hubRes, histRes] = await Promise.all([
        api.get<HubPayload>('/api/agent/hub'),
        api.get<{ messages: ChatMsg[] }>('/api/agent/history'),
      ]);
      setHub(hubRes);
      if (hubRes.preferredLanguage) setLanguage(hubRes.preferredLanguage);
      setMessages(histRes.messages || []);
    } catch {
      // ignore
    }
  }, []);

  const loadMemory = useCallback(async () => {
    try {
      const res = await api.get<{ items: AgentMemoryItem[] }>('/api/agent/memory');
      setMemories(res.items || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHubAndHistory();
  }, [loadHubAndHistory]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    return () => {
      speechEngine.stopListening();
      speechEngine.stopSpeaking();
    };
  }, []);

  const sendMessageToAgent = async (
    text: string,
    opts?: { confirmedAction?: { tool: string; args?: Record<string, any> }; fromVoice?: boolean }
  ) => {
    const clean = text.trim();
    if (!clean && !opts?.confirmedAction) return;
    if (inFlightRef.current) return;

    if (opts?.fromVoice && clean) {
      const nowTs = Date.now();
      if (lastVoiceRef.current.text === clean.toLowerCase() && nowTs - lastVoiceRef.current.ts < 2500) {
        return;
      }
      lastVoiceRef.current = { text: clean.toLowerCase(), ts: nowTs };
    }

    inFlightRef.current = true;
    setStatusError('');
    speechEngine.stopSpeaking();

    if (!opts?.confirmedAction) {
      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', content: clean }]);
    }

    setAgentState('THINKING');
    try {
      const res = await api.post<{
        reply: string;
        language: string;
        actions: AgentAction[];
        navigationRoute?: string;
        requiresConfirmation?: AgentConfirmationPayload;
        proactiveSuggestions?: ProactiveSuggestion[];
        providerUsed: string;
        fallbackNotice?: string;
      }>('/api/agent/chat', {
        message: clean,
        language,
        mode: 'project_dev',
        confirmedAction: opts?.confirmedAction,
      });

      if (opts?.confirmedAction?.tool === 'clear_conversation_history') {
        setMessages([]);
      }

      if (res.fallbackNotice) {
        setStatusError(res.fallbackNotice);
      }

      if (res.actions && res.actions.length > 0) {
        setAgentState('EXECUTING');
        window.dispatchEvent(new CustomEvent('nexus:data-updated'));
        await loadHubOnly();
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          actions: res.actions,
          navigationRoute: res.navigationRoute,
          requiresConfirmation: res.requiresConfirmation,
          provider_used: res.providerUsed,
        },
      ]);

      if (res.navigationRoute) {
        setTimeout(() => {
          navigateSafely(navigate, res.navigationRoute);
        }, 650);
      }

      if (voiceReplyEnabled && speechCaps.ttsSupported && !res.navigationRoute) {
        setAgentState('SPEAKING');
        const startedSpeech = speechEngine.speak(res.reply, (res.language as SpeechLangSetting) || language, {
          onStart: () => setAgentState('SPEAKING'),
          onEnd: () => setAgentState('IDLE'),
          onError: () => setAgentState('IDLE'),
        });
        if (!startedSpeech) setAgentState('IDLE');
      } else {
        setAgentState('IDLE');
      }
    } catch (err: any) {
      setAgentState('ERROR');
      setStatusError(err?.message || 'NEXUS AI request failed.');
    } finally {
      inFlightRef.current = false;
    }
  };

  const toggleMic = () => {
    if (agentState === 'LISTENING') {
      speechEngine.stopListening();
      setAgentState('PROCESSING');
      setAudioLevel(0);
      return;
    }

    if (agentState === 'SPEAKING') {
      speechEngine.stopSpeaking();
    }

    setStatusError('');
    setInputMode('voice');
    setInterimText('');

    const started = speechEngine.startListening(language, {
      onInterim: (t) => setInterimText(t),
      onFinal: (t) => setInterimText(t),
      onAudioLevel: (lvl) => setAudioLevel(lvl),
      onError: (msg) => {
        setStatusError(msg);
        setAgentState('ERROR');
        setAudioLevel(0);
      },
      onEnd: (resolvedTranscript) => {
        setAudioLevel(0);
        setInterimText('');
        if (resolvedTranscript) {
          setAgentState('PROCESSING');
          void sendMessageToAgent(resolvedTranscript, { fromVoice: true });
        } else {
          setAgentState((prev) => (prev === 'LISTENING' || prev === 'PROCESSING' ? 'IDLE' : prev));
        }
      },
    });

    if (started) {
      setAgentState('LISTENING');
    }
  };

  const handleStopSpeaking = () => {
    speechEngine.stopSpeaking();
    speechEngine.stopListening();
    setAgentState('IDLE');
    setAudioLevel(0);
  };

  const toggleTodayTask = async (task: TaskItem) => {
    await api.patch(`/api/workspace/tasks/${task.id}`, { completed: !task.completed });
    window.dispatchEvent(new CustomEvent('nexus:data-updated'));
    loadHubOnly();
  };

  const updateLanguagePref = async (nextLang: SpeechLangSetting) => {
    setLanguage(nextLang);
    await api.patch('/api/agent/preferences', { preferredLanguage: nextLang }).catch(() => {});
  };

  const toggleProactive = async () => {
    const nextVal = !(hub?.proactiveSuggestionsEnabled ?? true);
    await api.patch('/api/agent/preferences', { proactiveSuggestionsEnabled: nextVal });
    loadHubOnly();
  };

  const addMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memoryDraft.trim()) return;
    await api.post('/api/agent/memory', { category: memoryCat, content: memoryDraft.trim(), pinned: true });
    setMemoryDraft('');
    loadMemory();
  };

  const removeMemory = async (id: string) => {
    await api.delete(`/api/agent/memory/${id}`);
    loadMemory();
  };

  const saveEditedMemory = async (id: string) => {
    const clean = editingMemoryText.trim();
    if (clean.length < 2) return;
    await api.patch(`/api/agent/memory/${id}`, { content: clean });
    setEditingMemoryId(null);
    setEditingMemoryText('');
    loadMemory();
  };

  const confirmClearHistory = async () => {
    await api.delete('/api/agent/history');
    setMessages([]);
    setClearConfirmPending(false);
    loadHubOnly();
  };

  const firstName = user?.fullName?.split(' ')[0] || 'Engineer';

  return (
    <div className="space-y-5">
      {/* JARVIS HUD Stage */}
      <div className="relative rounded-3xl overflow-hidden border border-cyan-500/25 bg-gradient-to-br from-[#030712] via-[#061126] to-[#040918] p-4 sm:p-6 shadow-2xl text-slate-100">
        {/* Ambient radial glow */}
        <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full bg-cyan-500/10 blur-[120px]" />

        {/* Top HUD Strip */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-cyan-500/15">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-[11px] font-mono text-cyan-300">
              <Cpu className="w-3.5 h-3.5" /> NEXUS AI · Bilingual Voice &amp; Action Core
            </span>
            <Badge variant={hub?.geminiConfigured ? 'emerald' : 'cyan'}>
              {hub?.geminiConfigured ? 'Gemini Connected' : 'Local Bilingual Engine'}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMemoryOpen(true);
                loadMemory();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-700 hover:border-cyan-400/50 text-xs font-medium text-slate-200 transition-colors"
            >
              <Database className="w-3.5 h-3.5 text-cyan-400" /> Memory Vault
            </button>
            <button
              type="button"
              onClick={() => setVoiceReplyEnabled((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-700 hover:border-cyan-400/50 text-xs font-medium text-slate-200 transition-colors"
              title="Toggle voice responses"
            >
              {voiceReplyEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> Voice On
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" /> Muted
                </>
              )}
            </button>
          </div>
        </div>

        {/* Main 3-Column HUD Grid */}
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* LEFT COLUMN: Welcome, Today's Focus, Quick Actions */}
          <div className="lg:col-span-3 flex flex-col gap-4 justify-between">
            <div className="space-y-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                  Welcome Back,
                  <span className="block text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-blue-400">
                    {firstName}!
                  </span>
                </h1>
                <p className="text-xs text-slate-400 mt-1.5">{hub?.missionNote || 'Your 2027 mission is active. Let’s build together.'}</p>
              </div>

              {/* Today's Focus Checklist */}
              <div className="rounded-2xl bg-slate-900/65 border border-cyan-500/20 p-4 backdrop-blur-md">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> Today&apos;s Focus
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/goals')}
                    className="text-[11px] text-cyan-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    View Plan <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
                {hub?.dailyFocus && (
                  <div className="mb-2.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-[11px] text-cyan-200">
                    {hub.dailyFocus}
                  </div>
                )}
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {hub?.stats.todayTasks && hub.stats.todayTasks.length > 0 ? (
                    hub.stats.todayTasks.slice(0, 5).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTodayTask(t)}
                        className="w-full flex items-center gap-2 text-left text-xs py-1 hover:text-cyan-300 transition-colors"
                      >
                        {t.completed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 text-cyan-400/70 shrink-0" />
                        )}
                        <span className={t.completed ? 'line-through text-slate-500 truncate' : 'text-slate-200 truncate'}>
                          {t.title}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="text-[11px] text-slate-500">No tasks scheduled today. Tell NEXUS AI to add one.</p>
                  )}
                </div>
              </div>

              {/* Proactive Intelligence */}
              {hub?.proactiveSuggestions && hub.proactiveSuggestions.length > 0 && (
                <div className="rounded-2xl bg-slate-900/55 border border-amber-500/25 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-amber-300">
                    <span className="inline-flex items-center gap-1">
                      <Bell className="w-3 h-3" /> Proactive Insights
                    </span>
                    <button type="button" onClick={toggleProactive} className="text-[10px] text-slate-400 hover:text-white">
                      Hide
                    </button>
                  </div>
                  {hub.proactiveSuggestions.slice(0, 2).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => navigate(s.route)}
                      className="w-full text-left p-2 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-amber-400/40 transition-colors"
                    >
                      <div className="text-[11px] font-semibold text-slate-100 truncate">{s.title}</div>
                      <div className="text-[10px] text-slate-400 line-clamp-1">{s.detail}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Actions */}
            <div className="rounded-2xl bg-slate-900/65 border border-cyan-500/20 p-3.5">
              <div className="text-[11px] font-semibold text-cyan-300 mb-2.5 flex items-center gap-1.5">
                Quick Actions
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Command', icon: LayoutDashboard, onClick: () => navigate('/') },
                  { label: 'Add Task', icon: Plus, onClick: () => setInputText('Add task: ') },
                  { label: 'Projects', icon: FolderGit2, onClick: () => navigate('/projects') },
                  { label: 'Tomorrow', icon: Calendar, onClick: () => setInputText('Add PCB design revision to tomorrow') },
                ].map((q) => {
                  const Icon = q.icon;
                  return (
                    <button
                      key={q.label}
                      type="button"
                      onClick={q.onClick}
                      className="flex flex-col items-center justify-center p-2 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-cyan-400/50 text-[10px] text-slate-300 gap-1 transition-colors"
                    >
                      <Icon className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="truncate max-w-full">{q.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* CENTER COLUMN: JARVIS Core + Waveform + Voice Controls */}
          <div className="lg:col-span-4 flex flex-col items-center justify-between py-2 gap-4">
            <div className="flex-1 flex flex-col items-center justify-center">
              <NexusOrbCore state={agentState} audioLevel={audioLevel} />

              {interimText && (
                <div className="mt-3 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 max-w-xs text-center">
                  &ldquo;{interimText}&rdquo;
                </div>
              )}

              {statusError && (
                <div className="mt-3 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200 max-w-xs text-center">
                  {statusError}
                </div>
              )}
            </div>

            {/* Central Mic + Interrupt + Mode/Language Controls */}
            <div className="w-full flex flex-col items-center gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-label={agentState === 'LISTENING' ? 'Stop microphone' : 'Activate microphone'}
                  className={`w-14 h-14 rounded-full flex items-center justify-center border-2 transition-all ${
                    agentState === 'LISTENING'
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.55)] scale-105'
                      : 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200 hover:bg-cyan-500/30 shadow-[0_0_24px_rgba(6,182,212,0.35)]'
                  }`}
                >
                  {agentState === 'LISTENING' ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                </button>

                {(agentState === 'SPEAKING' || agentState === 'LISTENING') && (
                  <button
                    type="button"
                    onClick={handleStopSpeaking}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/50 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    {agentState === 'SPEAKING' ? 'Stop Speaking' : 'Cancel'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {/* Voice / Text Toggle */}
                <div className="inline-flex rounded-full bg-slate-900/90 border border-slate-700 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setInputMode('voice')}
                    className={`px-3 py-1 rounded-full transition-colors ${
                      inputMode === 'voice' ? 'bg-cyan-500/25 text-cyan-200 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    Voice
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('text')}
                    className={`px-3 py-1 rounded-full transition-colors ${
                      inputMode === 'text' ? 'bg-cyan-500/25 text-cyan-200 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    Text
                  </button>
                </div>

                {/* Bilingual Selector */}
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/90 border border-slate-700 text-[11px]">
                  <Globe className="w-3.5 h-3.5 text-cyan-400" />
                  <select
                    aria-label="Assistant language"
                    value={language}
                    onChange={(e) => updateLanguagePref(e.target.value as SpeechLangSetting)}
                    className="bg-transparent text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="auto" className="bg-slate-900">English / తెలుగు (Auto)</option>
                    <option value="en" className="bg-slate-900">English</option>
                    <option value="te-en" className="bg-slate-900">Telugu + English</option>
                    <option value="te" className="bg-slate-900">తెలుగు (Telugu)</option>
                  </select>
                </div>
              </div>

              {!speechCaps.sttSupported && (
                <div className="text-[10px] text-slate-400 text-center">
                  Browser SpeechRecognition unavailable — type commands seamlessly below.
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Conversation Feed + Composer + Live Stats */}
          <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
            <div className="rounded-2xl bg-slate-900/65 border border-cyan-500/20 p-4 flex flex-col h-[370px] backdrop-blur-md">
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-2">
                    <Sparkles className="w-6 h-6 text-cyan-400 mb-2" />
                    <div className="text-sm font-semibold text-white">Hello {firstName}!</div>
                    <p className="text-xs text-slate-400 mt-1">
                      Speak or type in English, తెలుగు, or mixed Tenglish.
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                      {[
                        'Today I learned Python for 30 minutes.',
                        'Nenu ivala AI agents gurinchi nerchukunnanu.',
                        'What did I complete today?',
                        'Open my ECE dashboard.',
                      ].map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          onClick={() => void sendMessageToAgent(sample)}
                          className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-950/70 border border-slate-800 hover:border-cyan-400/50 text-slate-300"
                        >
                          {sample}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs ${
                          m.role === 'user'
                            ? 'bg-gradient-to-r from-cyan-500/30 to-blue-600/35 border border-cyan-400/40 text-white'
                            : 'bg-slate-950/80 border border-slate-800 text-slate-100'
                        }`}
                      >
                        {m.role === 'assistant' ? <FormattedHudMessage content={m.content} /> : m.content}
                      </div>

                      {m.actions && m.actions.length > 0 && (
                        <div className="mt-1.5 w-[90%] space-y-1">
                          {m.actions.map((act, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => navigate(act.route)}
                              className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-left hover:border-emerald-400 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span className="text-[11px] font-medium text-emerald-200 truncate">{act.label}</span>
                              </div>
                              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}

                      {m.requiresConfirmation && (
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void sendMessageToAgent('', {
                                confirmedAction: {
                                  tool: m.requiresConfirmation!.tool,
                                  args: m.requiresConfirmation!.args,
                                },
                              })
                            }
                            className="px-3 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
                          >
                            Confirm Action
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setMessages((prev) => [
                                ...prev,
                                { id: `c-${Date.now()}`, role: 'assistant', content: 'Cancelled. Nothing was modified.' },
                              ])
                            }
                            className="px-3 py-1 rounded-lg bg-slate-800 text-xs text-slate-300 hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = inputText;
                  setInputText('');
                  void sendMessageToAgent(val);
                }}
                className="pt-3 mt-2 border-t border-slate-800 flex gap-2"
              >
                <input
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={
                    language === 'te'
                      ? 'తెలుగు లేదా English లో మాట్లాడండి / టైప్ చేయండి...'
                      : 'Speak or type naturally (English / తెలుగు / Tenglish)...'
                  }
                  className="flex-1 rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  disabled={agentState === 'THINKING' || !inputText.trim()}
                  className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>

            {/* Live Stats Bottom Strip */}
            <div className="rounded-2xl bg-slate-900/65 border border-cyan-500/20 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-cyan-300">Live Stats</span>
                <button
                  type="button"
                  onClick={() => navigate('/analytics')}
                  className="text-[11px] text-cyan-400 hover:underline inline-flex items-center gap-0.5"
                >
                  View Analytics <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <StatGauge
                  valueLabel={`${hub?.stats.weekLearningHours ?? 0}h`}
                  label="Learning"
                  pct={Math.min(100, Math.round(((hub?.stats.weekLearningHours ?? 0) / 14) * 100))}
                  colorClass="text-cyan-400"
                />
                <StatGauge
                  valueLabel={String(hub?.stats.projectsTotal ?? 0)}
                  label="Projects"
                  pct={(hub?.stats.projectsTotal ?? 0) > 0 ? Math.min(100, (hub?.stats.projectsTotal ?? 0) * 25) : 0}
                  colorClass="text-violet-400"
                />
                <StatGauge
                  valueLabel={String(hub?.stats.hackathonsTotal ?? 0)}
                  label="Hackathons"
                  pct={(hub?.stats.hackathonsTotal ?? 0) > 0 ? Math.min(100, (hub?.stats.hackathonsTotal ?? 0) * 33) : 0}
                  colorClass="text-emerald-400"
                />
                <StatGauge
                  valueLabel={String(hub?.stats.goalsTotal ?? 0)}
                  label="Goals"
                  pct={(hub?.stats.goalsTotal ?? 0) > 0 ? Math.min(100, (hub?.stats.goalsTotal ?? 0) * 20) : 0}
                  colorClass="text-amber-400"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Memory Inspector Modal */}
      {memoryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          onClick={() => setMemoryOpen(false)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl">
          <GlassCard
            className="w-full p-6 max-h-[85vh] flex flex-col gap-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Database className="w-4 h-4 text-cyan-500" /> NEXUS AI Persistent Memory Vault
                </h2>
                <p className="text-xs text-slate-500">
                  Saved Profile, Activity, and Conversational memory stored in your database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMemoryOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={addMemory} className="flex flex-wrap gap-2">
              <select
                value={memoryCat}
                onChange={(e) => setMemoryCat(e.target.value as any)}
                className={`${inputClass} w-36 text-xs`}
              >
                <option value="profile">Profile Memory</option>
                <option value="activity">Activity Memory</option>
                <option value="conversation">Decision / Chat</option>
              </select>
              <input
                value={memoryDraft}
                onChange={(e) => setMemoryDraft(e.target.value)}
                placeholder="Save a long-term goal, preference, or weakness..."
                className={`${inputClass} flex-1 min-w-[200px] text-xs`}
              />
              <button type="submit" className={btnPrimary}>
                <Plus className="w-4 h-4" /> Save
              </button>
            </form>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {memories.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No custom memory facts saved yet. Tell NEXUS AI &ldquo;Remember that I want to focus on Embedded AI&rdquo; or add one above.
                </div>
              ) : (
                memories.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <Badge variant={m.category === 'profile' ? 'cyan' : m.category === 'activity' ? 'emerald' : 'violet'}>
                          {m.category}
                        </Badge>
                        <span className="text-[10px] font-mono text-slate-500">{m.created_at.slice(0, 10)}</span>
                      </div>
                      {editingMemoryId === m.id ? (
                        <div className="flex gap-2 mt-1">
                          <input
                            value={editingMemoryText}
                            onChange={(e) => setEditingMemoryText(e.target.value)}
                            className={`${inputClass} flex-1 text-xs py-1`}
                          />
                          <button
                            type="button"
                            onClick={() => void saveEditedMemory(m.id)}
                            aria-label="Save edited memory"
                            className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-500 hover:bg-emerald-500/30"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-800 dark:text-slate-100">{m.content}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMemoryId(m.id);
                          setEditingMemoryText(m.content);
                        }}
                        aria-label="Edit memory"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMemory(m.id)}
                        aria-label="Delete memory"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">
                  Proactive Insights: {hub?.proactiveSuggestionsEnabled ? 'Enabled' : 'Disabled'}
                </span>
                {clearConfirmPending ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void confirmClearHistory()}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-xs font-semibold text-rose-400"
                    >
                      Confirm Clear Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => setClearConfirmPending(false)}
                      className="px-2 py-1 rounded-lg text-xs text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setClearConfirmPending(true)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-500 hover:text-rose-400"
                  >
                    Clear Chat History
                  </button>
                )}
              </div>
              <button type="button" onClick={toggleProactive} className={btnSecondary}>
                {hub?.proactiveSuggestionsEnabled ? 'Disable Proactive Insights' : 'Enable Proactive Insights'}
              </button>
            </div>
          </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
}
