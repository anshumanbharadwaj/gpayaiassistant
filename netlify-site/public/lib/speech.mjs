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

  async speak(text, lang, options = {}) {
    this.stop();
    const token = this.token;
    const speed = Number(options.speed || 1.0);
    const provider = options.provider || '';
    const voice = options.voice || '';
    this.onState('speaking');
    this.onHint('');

    if (provider === 'browser') {
      this.browserFallback(text, lang, '', speed);
      return;
    }

    const ctl = new AbortController();
    this.abort = ctl;
    try {
      const payload = {lang, text, speed};
      if (provider) payload.provider = provider;
      if (voice) payload.voice = voice;
      const result = await fetch('/api/tts', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
        signal: ctl.signal
      });
      if (!result.ok) throw new Error((await result.json().catch(() => ({}))).error || 'Speech unavailable');
      const response = await result.json();
      if (typeof response.audioBase64 !== 'string' || response.contentType !== 'audio/mpeg') throw new Error('Invalid speech response');
      const binary = atob(response.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      const blob = new Blob([bytes], {type: response.contentType});
      if (token !== this.token) return;
      const audio = this.ensureElement();
      if (!audio) throw new Error('Audio playback unavailable');
      this.url = URL.createObjectURL(blob);
      audio.muted = false;
      audio.playbackRate = Number.isFinite(speed) ? Math.max(0.75, Math.min(1.5, speed)) : 1.0;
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
      this.browserFallback(text, lang, error.message, speed);
    }
  }

  browserFallback(text, lang, reason, speed = 1.0) {
    const synth = window.speechSynthesis;
    const voices = synth?.getVoices() || [];
    const exact = voices.find(v => v.lang.toLowerCase() === locale[lang].toLowerCase());
    const prefix = voices.find(v => v.lang.toLowerCase().startsWith(lang));
    const voice = exact || prefix;
    if (!voice) {
      this.onHint(reason ? `Speech unavailable for this language. ${reason}` : 'No installed browser voice for this language.');
      this.onState('idle');
      this.onEnd?.();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = locale[lang];
    utterance.rate = Math.max(0.7, Math.min(1.4, 0.92 * speed));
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
    if (reason) this.onHint(`Using browser ${locale[lang]} voice.`);
  }
}
