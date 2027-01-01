export type SpeechLangSetting = 'auto' | 'en' | 'te' | 'te-en';

export interface SpeechRecognitionCallbacks {
  onInterim?: (transcript: string) => void;
  onFinal?: (transcript: string) => void;
  onAudioLevel?: (level: number) => void;
  onError?: (errorMessage: string) => void;
  onEnd?: (resolvedTranscript: string) => void;
}

export interface SpeechCapabilities {
  sttSupported: boolean;
  ttsSupported: boolean;
  micAnalyserSupported: boolean;
}

export function getSpeechCapabilities(): SpeechCapabilities {
  if (typeof window === 'undefined') {
    return { sttSupported: false, ttsSupported: false, micAnalyserSupported: false };
  }
  const w = window as any;
  return {
    sttSupported: Boolean(w.SpeechRecognition || w.webkitSpeechRecognition),
    ttsSupported: Boolean('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'),
    micAnalyserSupported: Boolean(navigator?.mediaDevices?.getUserMedia),
  };
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/###\s*/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/→/g, 'to')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function mapLanguageToBcp47(lang: SpeechLangSetting): string {
  if (lang === 'te') return 'te-IN';
  // en-IN provides optimal recognition for Indian English and romanized Telugu-English mixed speech
  return 'en-IN';
}

function splitSpeechChunks(text: string, maxLen = 190): string[] {
  const sentences = text.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let buf = '';
  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if ((buf + ' ' + trimmed).trim().length <= maxLen) {
      buf = (buf + ' ' + trimmed).trim();
    } else {
      if (buf) chunks.push(buf);
      if (trimmed.length <= maxLen) {
        buf = trimmed;
      } else {
        const words = trimmed.split(/\s+/);
        let wordBuf = '';
        for (const w of words) {
          if ((wordBuf + ' ' + w).trim().length <= maxLen) {
            wordBuf = (wordBuf + ' ' + w).trim();
          } else {
            if (wordBuf) chunks.push(wordBuf);
            wordBuf = w;
          }
        }
        buf = wordBuf;
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export class ModularSpeechEngine {
  private recognition: any = null;
  private pulseTimer: ReturnType<typeof setInterval> | null = null;
  private active = false;
  private speechSessionId = 0;
  private voicesLoaded = false;

  private preloadVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const list = window.speechSynthesis.getVoices();
    if (list.length > 0) this.voicesLoaded = true;
    if (!this.voicesLoaded && 'onvoiceschanged' in window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = () => {
        this.voicesLoaded = true;
      };
    }
    return list;
  }

  startListening(lang: SpeechLangSetting, callbacks: SpeechRecognitionCallbacks): boolean {
    this.stopListening();
    const w = window as any;
    const RecognitionCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      callbacks.onError?.('Speech recognition is unavailable in this browser. Please use Chrome/Edge or type below.');
      return false;
    }

    if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      callbacks.onError?.('Microphone requires HTTPS or localhost. Please open the HTTPS site or type below.');
      return false;
    }

    // Stop any active TTS immediately to prevent echo/feedback loops
    this.stopSpeaking();

    try {
      const rec = new RecognitionCtor();
      rec.lang = mapLanguageToBcp47(lang);
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      this.active = true;
      this.recognition = rec;

      const finalSegments: string[] = [];
      let latestInterim = '';
      let lastSpeechActivity = Date.now();
      let settled = false;

      // Single-stream visual energy cadence (avoids double-mic lock contention with getUserMedia!)
      this.pulseTimer = setInterval(() => {
        if (!this.active) return;
        const recentSpeech = Date.now() - lastSpeechActivity < 650;
        const simulatedLevel = recentSpeech ? 0.45 + Math.random() * 0.45 : 0.12 + Math.random() * 0.14;
        callbacks.onAudioLevel?.(simulatedLevel);
      }, 140);

      rec.onresult = (event: any) => {
        lastSpeechActivity = Date.now();
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = (event.results[i][0]?.transcript || '').trim();
          if (!piece) continue;
          if (event.results[i].isFinal) {
            if (finalSegments[finalSegments.length - 1]?.toLowerCase() !== piece.toLowerCase()) {
              finalSegments.push(piece);
            }
          } else {
            interim += (interim ? ' ' : '') + piece;
          }
        }
        latestInterim = interim.trim();
        const combined = [...finalSegments, latestInterim].filter(Boolean).join(' ').trim();
        if (combined) callbacks.onInterim?.(combined);
        const finalized = finalSegments.join(' ').trim();
        if (finalized) callbacks.onFinal?.(finalized);
      };

      rec.onerror = (event: any) => {
        const code = event?.error || 'speech_error';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          callbacks.onError?.(
            'Microphone access is blocked by your browser. Click the site settings/lock icon next to the URL, allow Microphone, and try again — or use text input.'
          );
        } else if (code === 'no-speech') {
          callbacks.onError?.('No speech detected. Speak clearly after tapping the mic, or type your message.');
        } else if (code === 'audio-capture') {
          callbacks.onError?.('No active microphone found or another app is using it. You can continue seamlessly via text.');
        } else if (code === 'network') {
          callbacks.onError?.('Speech recognition service temporarily unavailable. Please type your message below.');
        } else if (code !== 'aborted') {
          callbacks.onError?.(`Voice input issue (${code}). Please type below or retry.`);
        }
      };

      rec.onend = () => {
        if (settled) return;
        settled = true;
        this.cleanupPulse();
        this.active = false;
        const resolved = (finalSegments.join(' ').trim() || latestInterim).replace(/\s+/g, ' ').trim();
        callbacks.onEnd?.(resolved.length >= 2 ? resolved : '');
      };

      rec.start();
      return true;
    } catch (err: any) {
      this.cleanupPulse();
      callbacks.onError?.(err?.message || 'Unable to activate microphone.');
      return false;
    }
  }

  stopListening(): void {
    this.active = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this.cleanupPulse();
  }

  private cleanupPulse(): void {
    if (this.pulseTimer !== null) {
      clearInterval(this.pulseTimer);
      this.pulseTimer = null;
    }
  }

  speak(
    text: string,
    lang: SpeechLangSetting,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: () => void }
  ): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      callbacks?.onEnd?.();
      return false;
    }

    this.stopSpeaking();
    const spokenText = stripMarkdownForSpeech(text);
    if (!spokenText) {
      callbacks?.onEnd?.();
      return false;
    }

    const sessionId = ++this.speechSessionId;
    const chunks = splitSpeechChunks(spokenText.slice(0, 1400));
    if (chunks.length === 0) {
      callbacks?.onEnd?.();
      return false;
    }

    try {
      const hasTeluguScript = /[\u0C00-\u0C7F]/.test(spokenText);
      const targetLang = hasTeluguScript || lang === 'te' ? 'te-IN' : 'en-IN';
      const voices = this.preloadVoices();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2))) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'));

      let idx = 0;
      let startedOnce = false;

      const speakNext = () => {
        if (sessionId !== this.speechSessionId) return;
        if (idx >= chunks.length) {
          callbacks?.onEnd?.();
          return;
        }
        const utter = new SpeechSynthesisUtterance(chunks[idx]);
        utter.lang = targetLang;
        utter.rate = 1.02;
        utter.pitch = 1.0;
        if (matchedVoice) utter.voice = matchedVoice;

        utter.onstart = () => {
          if (sessionId === this.speechSessionId && !startedOnce) {
            startedOnce = true;
            callbacks?.onStart?.();
          }
        };
        utter.onend = () => {
          if (sessionId !== this.speechSessionId) return;
          idx += 1;
          speakNext();
        };
        utter.onerror = () => {
          if (sessionId === this.speechSessionId) {
            callbacks?.onError?.();
          }
        };

        window.speechSynthesis.speak(utter);
      };

      speakNext();
      return true;
    } catch {
      callbacks?.onError?.();
      return false;
    }
  }

  stopSpeaking(): void {
    this.speechSessionId += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }
}

export const speechEngine = new ModularSpeechEngine();
