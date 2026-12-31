export type SpeechLangSetting = 'auto' | 'en' | 'te' | 'te-en';

export interface SpeechRecognitionCallbacks {
  onInterim?: (transcript: string) => void;
  onFinal?: (transcript: string) => void;
  onAudioLevel?: (level: number) => void;
  onError?: (errorMessage: string) => void;
  onEnd?: () => void;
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
    .replace(/###\s*/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/→/g, 'to')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ', ')
    .trim();
}

export function mapLanguageToBcp47(lang: SpeechLangSetting): string {
  if (lang === 'te') return 'te-IN';
  // en-IN recognizes Indian English and romanized Telugu-English code-switching very accurately
  return 'en-IN';
}

export class ModularSpeechEngine {
  private recognition: any = null;
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private rafId: number | null = null;
  private active = false;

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

    // Interrupt any currently playing TTS immediately
    this.stopSpeaking();

    try {
      const rec = new RecognitionCtor();
      rec.lang = mapLanguageToBcp47(lang);
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      this.active = true;
      this.recognition = rec;

      let finalCaptured = '';

      rec.onstart = () => {
        // Start optional waveform analyser only after SpeechRecognition acquires the mic cleanly
        void this.startMicWaveform(callbacks.onAudioLevel);
      };

      rec.onresult = (event: any) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalCaptured += (finalCaptured ? ' ' : '') + piece;
          } else {
            interim += piece;
          }
        }
        if (interim.trim()) callbacks.onInterim?.(interim.trim());
        if (finalCaptured.trim()) callbacks.onFinal?.(finalCaptured.trim());
      };

      rec.onerror = (event: any) => {
        const code = event?.error || 'speech_error';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          callbacks.onError?.(
            'Microphone access is blocked by your browser. Click the site settings/lock icon next to the URL, allow Microphone, and try again — or use text input.'
          );
        } else if (code === 'no-speech') {
          callbacks.onError?.('No speech detected. Please speak closer to the mic or type your message.');
        } else if (code === 'audio-capture') {
          callbacks.onError?.('No working microphone found. You can continue seamlessly via text.');
        } else if (code !== 'aborted') {
          callbacks.onError?.(`Voice input error (${code}). Falling back to text mode.`);
        }
      };

      rec.onend = () => {
        this.cleanupAudioAnalyser();
        this.active = false;
        callbacks.onEnd?.();
      };

      rec.start();
      return true;
    } catch (err: any) {
      this.cleanupAudioAnalyser();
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
    this.cleanupAudioAnalyser();
  }

  private async startMicWaveform(onLevel?: (level: number) => void): Promise<void> {
    if (!onLevel || !navigator?.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.mediaStream = stream;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.audioCtx = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!this.active) return;
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / (data.length || 1);
        onLevel(Math.min(1, avg / 90));
        this.rafId = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Optional visual analyser; Web Speech API can continue without crashing
    }
  }

  private cleanupAudioAnalyser(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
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

    try {
      const utter = new SpeechSynthesisUtterance(spokenText.slice(0, 1200));
      const hasTeluguScript = /[\u0C00-\u0C7F]/.test(spokenText);
      const targetLang = hasTeluguScript || lang === 'te' ? 'te-IN' : 'en-IN';
      utter.lang = targetLang;
      utter.rate = 1.02;
      utter.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2))) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (matchedVoice) utter.voice = matchedVoice;

      utter.onstart = () => callbacks?.onStart?.();
      utter.onend = () => callbacks?.onEnd?.();
      utter.onerror = () => callbacks?.onError?.();

      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      callbacks?.onError?.();
      return false;
    }
  }

  stopSpeaking(): void {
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
