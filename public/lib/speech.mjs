const locale = {as: 'as-IN', hi: 'hi-IN', en: 'en-IN'};
// Minimal 44-byte silent WAV used once inside a user tap to unlock mobile Safari/Chrome playback.
const SILENT_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export class SpeechOutput {
  constructor(onState, onHint) {
    this.onState = onState;
    this.onHint = onHint;
    this.token = 0;
    this.audio = null;
    this.url = null;
    this.abort = null;
    this.unlocked = false;
  }

  ensureElement() {
    if (!this.audio && typeof Audio !== 'undefined') {
      this.audio = new Audio();
      this.audio.playsInline = true;
      this.audio.preload = 'auto';
    }
    return this.audio;
  }

  // Call synchronously inside a click/tap handler so iOS Safari allows async TTS playback.
  unlock() {
    if (this.unlocked) return;
    const el = this.ensureElement();
    if (!el) return;
    try {
      el.muted = true;
      el.src = SILENT_WAV;
      const promise = el.play();
      if (promise?.then) {
        promise.then(() => {
          el.pause();
          el.muted = false;
          this.unlocked = true;
        }).catch(() => {
          el.muted = false;
        });
      }
    } catch {}
  }

  stop() {
    this.token++;
    this.abort?.abort();
    this.abort = null;
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      try {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {}
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    window.speechSynthesis?.cancel();
    this.onState('idle');
  }

  async speak(text, lang) {
    this.stop();
    const token = this.token;
    this.onState('speaking');
    this.onHint('');
    const ctl = new AbortController();
    this.abort = ctl;
    try {
      const result = await fetch('/api/tts', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({lang, text}),
        signal: ctl.signal
      });
      if (!result.ok) throw new Error((await result.json().catch(() => ({}))).error || 'Speech unavailable');
      const blob = await result.blob();
      if (token !== this.token) return;
      const audio = this.ensureElement();
      if (!audio) throw new Error('Audio playback unavailable');
      this.url = URL.createObjectURL(blob);
      audio.muted = false;
      audio.src = this.url;
      audio.onended = () => {
        if (token === this.token) {
          this.stop();
          this.onEnd?.();
        }
      };
      audio.onerror = () => {
        if (token === this.token) {
          this.onHint('Audio playback failed.');
          this.stop();
          this.onEnd?.();
        }
      };
      await audio.play();
    } catch (error) {
      if (token !== this.token || error.name === 'AbortError') return;
      this.browserFallback(text, lang, error.message);
    }
  }

  browserFallback(text, lang, reason) {
    const synth = window.speechSynthesis;
    const voice = synth?.getVoices().find(v => v.lang.toLowerCase() === locale[lang].toLowerCase());
    if (!voice) {
      this.onHint(`Speech unavailable for this language. ${reason}`);
      this.onState('idle');
      this.onEnd?.();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = locale[lang];
    utterance.rate = 0.88;
    const token = this.token;
    utterance.onend = () => {
      if (token === this.token) {
        this.onState('idle');
        this.onEnd?.();
      }
    };
    utterance.onerror = () => {
      if (token === this.token) {
        this.onHint('Browser speech failed.');
        this.onState('idle');
        this.onEnd?.();
      }
    };
    synth.speak(utterance);
    this.onHint(`Using browser ${locale[lang]} voice.`);
  }
}
