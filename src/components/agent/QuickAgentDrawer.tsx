import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, X, Send, Sparkles, CheckCircle2, ArrowUpRight, Loader2 } from 'lucide-react';
import { api } from '../../lib/api';
import type { AgentAction } from '../../types/nexus';
import { inputClass, btnPrimary } from '../ui/Primitives';

interface DrawerMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: AgentAction[];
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
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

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

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const text = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', content: text }]);
    setSending(true);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    try {
      const res = await api.post<{ reply: string; actions: AgentAction[] }>('/api/agent/chat', {
        message: text,
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: res.reply, actions: res.actions },
      ]);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', content: err.message || 'Could not process request.' },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-white dark:bg-[#080d1b] border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">NEXUS AI Agent</div>
              <div className="text-[11px] text-slate-500">Continuous assistant · live updates &amp; scheduling</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Agent"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loadingHistory ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-500" /> Loading your continuous conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-3">
              <Sparkles className="w-7 h-7 text-cyan-500 mb-3" />
              <h3 className="text-sm font-semibold">Tell me what you&apos;re working on, or what to schedule</h3>
              <p className="text-xs text-slate-500 mt-1">
                Updates save automatically to your private workspace and resume whenever you come back.
              </p>
              <div className="mt-4 space-y-2 w-full">
                {[
                  'I am currently working on learning Transformers and attention math for 45 minutes',
                  'Create a new project called Edge TinyML Acoustic Monitor using ESP32',
                  'Schedule my daily tasks: study Verilog 45m, build RAG API, update daily review',
                  'What is on my schedule and projects right now?',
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
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {m.content}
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
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={send} className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tell me what you're doing or ask a question..."
            className={inputClass}
          />
          <button type="submit" disabled={sending || !input.trim()} className={btnPrimary}>
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
