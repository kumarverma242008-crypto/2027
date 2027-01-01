import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  X,
  Send,
  Sparkles,
  CheckCircle2,
  ArrowUpRight,
  Loader2,
  Mic,
  MicOff,
  Square,
  Globe,
  Maximize2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AgentAction, AgentConfirmationPayload } from '../../types/nexus';
import { NexusOrbCore, type NexusAgentState } from '../nexus/NexusOrbCore';
import { speechEngine, type SpeechLangSetting } from '../../services/speechService';
import { navigateSafely } from '../../services/navigationService';
import { inputClass, btnPrimary } from '../ui/Primitives';

interface DrawerMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: AgentAction[];
  requiresConfirmation?: AgentConfirmationPayload;
}

function renderInline(text: string): React.ReactNode[] {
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
        <code key={i} className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 font-mono text-[11px]">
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

function DrawerFormattedMessage({ content }: { content: string }) {
  return (
    <div className="space-y-1 text-xs leading-relaxed">
      {content.split('\n').map((line, i) => {
        const t = line.trim();
        if (!t) return <div key={i} className="h-1" />;
        if (t.startsWith('### ')) {
          return (
            <div key={i} className="text-xs font-bold text-cyan-700 dark:text-cyan-300 pt-1">
              {renderInline(t.slice(4))}
            </div>
          );
        }
        if (t.startsWith('- ')) {
          return (
            <div key={i} className="flex items-start gap-1.5">
              <span className="text-cyan-500 mt-0.5">•</span>
              <span>{renderInline(t.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export function QuickAgentDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [messages, setMessages] = useState<DrawerMsg[]>([]);
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<SpeechLangSetting>('auto');
  const [agentState, setAgentState] = useState<NexusAgentState>('IDLE');
  const [audioLevel, setAudioLevel] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const lastVoiceRef = useRef<{ text: string; ts: number }>({ text: '', ts: 0 });

  useEffect(() => {
    if (!open) return;
    if (!historyLoaded) {
      setLoadingHistory(true);
      api
        .get<{ messages: DrawerMsg[] }>('/api/agent/history')
        .then((res) => {
          setMessages(res.messages || []);
          setHistoryLoaded(true);
        })
        .catch(() => {})
        .finally(() => {
          setLoadingHistory(false);
          setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
        });
    } else {
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [open, historyLoaded]);

  if (!open) return null;

  const dispatchChat = async (
    text: string,
    confirmedAction?: { tool: string; args?: Record<string, any> },
    fromVoice?: boolean
  ) => {
    const clean = text.trim();
    if (!clean && !confirmedAction) return;
    if (inFlightRef.current) return;

    if (fromVoice && clean) {
      const nowTs = Date.now();
      if (lastVoiceRef.current.text === clean.toLowerCase() && nowTs - lastVoiceRef.current.ts < 2500) {
        return;
      }
      lastVoiceRef.current = { text: clean.toLowerCase(), ts: nowTs };
    }

    inFlightRef.current = true;
    setVoiceError('');
    speechEngine.stopSpeaking();

    if (!confirmedAction) {
      setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', content: clean }]);
    }
    setAgentState('THINKING');
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);

    try {
      const res = await api.post<{
        reply: string;
        language?: string;
        actions: AgentAction[];
        navigationRoute?: string;
        requiresConfirmation?: AgentConfirmationPayload;
        fallbackNotice?: string;
      }>('/api/agent/chat', {
        message: clean,
        language,
        confirmedAction,
      });

      if (res.fallbackNotice) setVoiceError(res.fallbackNotice);

      if (res.actions && res.actions.length > 0) {
        setAgentState('EXECUTING');
        window.dispatchEvent(new CustomEvent('nexus:data-updated'));
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          actions: res.actions,
          requiresConfirmation: res.requiresConfirmation,
        },
      ]);

      if (res.navigationRoute) {
        setTimeout(() => {
          navigateSafely(navigate, res.navigationRoute);
          onClose();
        }, 550);
      }

      if (voiceReplyEnabled && !res.navigationRoute) {
        setAgentState('SPEAKING');
        const spoken = speechEngine.speak(res.reply, (res.language as SpeechLangSetting) || language, {
          onStart: () => setAgentState('SPEAKING'),
          onEnd: () => setAgentState('IDLE'),
          onError: () => setAgentState('IDLE'),
        });
        if (!spoken) setAgentState('IDLE');
      } else {
        setAgentState('IDLE');
      }
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err: any) {
      setAgentState('ERROR');
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', content: err.message || 'Could not process request.' },
      ]);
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

    setVoiceError('');
    setInterimText('');

    const started = speechEngine.startListening(language, {
      onInterim: (t) => setInterimText(t),
      onFinal: (t) => setInterimText(t),
      onAudioLevel: (lvl) => setAudioLevel(lvl),
      onError: (msg) => {
        setVoiceError(msg);
        setAgentState('ERROR');
        setAudioLevel(0);
      },
      onEnd: (resolvedTranscript) => {
        setAudioLevel(0);
        setInterimText('');
        if (resolvedTranscript) {
          setAgentState('PROCESSING');
          void dispatchChat(resolvedTranscript, undefined, true);
        } else {
          setAgentState((p) => (p === 'LISTENING' || p === 'PROCESSING' ? 'IDLE' : p));
        }
      },
    });
    if (started) setAgentState('LISTENING');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-white dark:bg-[#060b18] border-l border-slate-200 dark:border-cyan-500/20 shadow-2xl flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center shadow-md shadow-cyan-500/25">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">NEXUS AI</div>
              <div className="text-[11px] text-slate-500">Voice &amp; Text · English &amp; తెలుగు</div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (voiceReplyEnabled) speechEngine.stopSpeaking();
                setVoiceReplyEnabled((v) => !v);
              }}
              title={voiceReplyEnabled ? 'Mute voice replies' : 'Enable voice replies'}
              className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-500"
            >
              {voiceReplyEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                navigate('/nexus-ai');
                onClose();
              }}
              title="Open Full HUD"
              className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-500"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                speechEngine.stopSpeaking();
                speechEngine.stopListening();
                onClose();
              }}
              aria-label="Close AI Agent"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Compact JARVIS Core Strip */}
        <div className="px-4 py-3 bg-[#050b18] border-b border-cyan-500/15 flex items-center justify-between gap-3">
          <NexusOrbCore state={agentState} audioLevel={audioLevel} compact />
          <div className="flex flex-col items-end gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-[11px] text-slate-200">
              <Globe className="w-3 h-3 text-cyan-400" />
              <select
                aria-label="Drawer language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SpeechLangSetting)}
                className="bg-transparent focus:outline-none text-slate-200"
              >
                <option value="auto" className="bg-slate-900">EN / తెలుగు</option>
                <option value="en" className="bg-slate-900">English</option>
                <option value="te-en" className="bg-slate-900">Tenglish</option>
                <option value="te" className="bg-slate-900">తెలుగు</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMic}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  agentState === 'LISTENING'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30'
                }`}
              >
                {agentState === 'LISTENING' ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {agentState === 'LISTENING' ? 'Stop' : 'Speak'}
              </button>
              {agentState === 'SPEAKING' && (
                <button
                  type="button"
                  onClick={() => {
                    speechEngine.stopSpeaking();
                    setAgentState('IDLE');
                  }}
                  className="p-1.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-300"
                  title="Stop speaking"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              )}
            </div>
          </div>
        </div>

        {(interimText || voiceError) && (
          <div className={`px-4 py-1.5 text-[11px] border-b border-slate-800 ${voiceError ? 'bg-rose-500/10 text-rose-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
            {voiceError || `Heard: "${interimText}"`}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loadingHistory ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-500" /> Loading your continuous conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-3">
              <Sparkles className="w-7 h-7 text-cyan-500 mb-3" />
              <h3 className="text-sm font-semibold">Speak or type naturally in English or తెలుగు</h3>
              <p className="text-xs text-slate-500 mt-1">
                Logs study, navigates dashboards, creates projects, schedules tasks, and remembers everything across sessions.
              </p>
              <div className="mt-4 space-y-2 w-full">
                {[
                  'Today I learned Python for 30 minutes.',
                  'Nenu ivala AI agents gurinchi nerchukunnanu.',
                  'Open my ECE dashboard.',
                  'Add PCB design revision to tomorrow.',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setInput(sample)}
                    className="w-full text-left text-xs p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40"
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
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white whitespace-pre-wrap'
                      : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {m.role === 'assistant' ? <DrawerFormattedMessage content={m.content} /> : m.content}
                </div>
                {m.actions && m.actions.length > 0 && (
                  <div className="mt-2 w-[90%] space-y-1.5">
                    {m.actions.map((act, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          navigate(act.route);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-left hover:border-emerald-400 transition-colors"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                              {act.label}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{act.detail}</div>
                          </div>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
                {m.requiresConfirmation && (
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void dispatchChat('', {
                          tool: m.requiresConfirmation!.tool,
                          args: m.requiresConfirmation!.args,
                        })
                      }
                      className="px-3 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-xs font-semibold text-cyan-700 dark:text-cyan-300"
                    >
                      Confirm Action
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
            const val = input;
            setInput('');
            void dispatchChat(val);
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Command NEXUS AI (English / తెలుగు)..."
            className={inputClass}
          />
          <button type="submit" disabled={agentState === 'THINKING' || !input.trim()} className={btnPrimary}>
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
