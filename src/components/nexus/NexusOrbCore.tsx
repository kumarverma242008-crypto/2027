import React from 'react';
import { motion } from 'framer-motion';

export type NexusAgentState = 'IDLE' | 'LISTENING' | 'PROCESSING' | 'THINKING' | 'EXECUTING' | 'SPEAKING' | 'ERROR';

const STATE_STYLES: Record<
  NexusAgentState,
  { ring: string; badge: string; label: string; glow: string }
> = {
  IDLE: {
    ring: 'border-cyan-400/50',
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    label: 'IDLE',
    glow: 'shadow-[0_0_50px_rgba(6,182,212,0.28)]',
  },
  LISTENING: {
    ring: 'border-emerald-400/80',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
    label: 'LISTENING',
    glow: 'shadow-[0_0_65px_rgba(16,185,129,0.45)]',
  },
  PROCESSING: {
    ring: 'border-sky-400/80',
    badge: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
    label: 'PROCESSING',
    glow: 'shadow-[0_0_55px_rgba(56,189,248,0.4)]',
  },
  THINKING: {
    ring: 'border-blue-400/80',
    badge: 'bg-blue-500/20 text-blue-300 border-blue-400/50',
    label: 'THINKING',
    glow: 'shadow-[0_0_60px_rgba(59,130,246,0.4)]',
  },
  EXECUTING: {
    ring: 'border-violet-400/80',
    badge: 'bg-violet-500/20 text-violet-300 border-violet-400/50',
    label: 'EXECUTING',
    glow: 'shadow-[0_0_60px_rgba(139,92,246,0.45)]',
  },
  SPEAKING: {
    ring: 'border-cyan-300',
    badge: 'bg-cyan-400/25 text-cyan-200 border-cyan-300/60',
    label: 'SPEAKING',
    glow: 'shadow-[0_0_70px_rgba(34,211,238,0.5)]',
  },
  ERROR: {
    ring: 'border-rose-400/80',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
    label: 'ERROR',
    glow: 'shadow-[0_0_45px_rgba(244,63,94,0.4)]',
  },
};

export function NexusOrbCore({
  state,
  audioLevel = 0,
  compact = false,
}: {
  state: NexusAgentState;
  audioLevel?: number;
  compact?: boolean;
}) {
  const style = STATE_STYLES[state];
  const barCount = compact ? 16 : 28;
  const activeScale = state === 'LISTENING' ? 1 + audioLevel * 0.14 : state === 'SPEAKING' ? 1.06 : 1;

  return (
    <div className="flex flex-col items-center justify-center select-none">
      <div
        className={`relative flex items-center justify-center ${
          compact ? 'w-28 h-28' : 'w-48 h-48 sm:w-56 sm:h-56'
        }`}
      >
        {/* Outer rotating orbital ring */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: state === 'THINKING' || state === 'EXECUTING' || state === 'PROCESSING' ? 5 : 18, ease: 'linear' }}
          className={`absolute inset-0 rounded-full border border-dashed ${style.ring} opacity-60`}
        />

        {/* Middle tilted orbital ring */}
        <motion.div
          animate={{ rotate: -360 }}
          transition={{ repeat: Infinity, duration: state === 'LISTENING' ? 6 : 24, ease: 'linear' }}
          className={`absolute inset-2.5 rounded-full border ${style.ring} opacity-45`}
        />

        {/* Inner reactive core sphere */}
        <motion.div
          animate={{ scale: activeScale }}
          transition={{ type: 'spring', stiffness: 220, damping: 18 }}
          className={`relative rounded-full flex flex-col items-center justify-center bg-gradient-to-br from-[#061835] via-[#07264d] to-[#030b1c] border ${style.ring} ${style.glow} ${
            compact ? 'w-20 h-20' : 'w-36 h-36 sm:w-40 sm:h-40'
          }`}
        >
          <div className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-sky-200 to-blue-400 font-bold tracking-tight text-2xl sm:text-3xl font-mono">
            N
          </div>
          {!compact && (
            <>
              <div className="text-xs font-bold tracking-[0.22em] text-cyan-200 mt-1">NEXUS AI</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Personal Companion</div>
            </>
          )}
        </motion.div>
      </div>

      {/* Reactive Waveform Bars */}
      <div className={`flex items-center justify-center gap-1 ${compact ? 'h-5 mt-2' : 'h-9 mt-3'}`} aria-hidden="true">
        {Array.from({ length: barCount }).map((_, idx) => {
          const centerDist = Math.abs(idx - (barCount - 1) / 2) / (barCount / 2);
          const envelope = Math.max(0.18, 1 - centerDist * 0.85);
          const heightPct =
            state === 'LISTENING'
              ? Math.max(18, Math.min(100, 22 + audioLevel * 85 * envelope + ((idx % 3) * 8)))
              : state === 'SPEAKING'
              ? Math.max(20, 35 + ((idx * 17) % 55) * envelope)
              : state === 'THINKING' || state === 'EXECUTING' || state === 'PROCESSING'
              ? Math.max(18, 28 + ((idx * 11) % 35) * envelope)
              : Math.max(14, 20 * envelope);

          return (
            <motion.span
              key={idx}
              animate={{
                height: `${heightPct}%`,
                opacity: state === 'IDLE' ? 0.45 : 0.95,
              }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className={`w-1 rounded-full ${
                state === 'LISTENING'
                  ? 'bg-emerald-400'
                  : state === 'ERROR'
                  ? 'bg-rose-400'
                  : 'bg-gradient-to-t from-blue-500 to-cyan-300'
              }`}
            />
          );
        })}
      </div>

      {/* State Pill */}
      <div
        className={`mt-2 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border text-[10px] font-mono tracking-widest uppercase ${style.badge}`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            state === 'IDLE'
              ? 'bg-cyan-400'
              : state === 'LISTENING'
              ? 'bg-emerald-400 animate-ping'
              : state === 'ERROR'
              ? 'bg-rose-400'
              : 'bg-cyan-300 animate-pulse'
          }`}
        />
        {style.label}
      </div>
    </div>
  );
}
