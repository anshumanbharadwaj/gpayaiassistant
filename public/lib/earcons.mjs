// Subtle synthesized earcon chimes (ChatGPT/Claude voice-mode feel, zero audio downloads).
let ctx = null;

function getContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!ctx || ctx.state === 'closed') ctx = new Ctx();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(c, freq, startOffset, duration, peak = 0.045) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, c.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, c.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(peak, c.currentTime + startOffset + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(c.currentTime + startOffset);
  osc.stop(c.currentTime + startOffset + duration + 0.01);
}

export function playChime(kind, enabled = true) {
  if (!enabled) return;
  try {
    const c = getContext();
    if (!c) return;
    if (kind === 'listen') {
      tone(c, 520, 0, 0.09, 0.035);
      tone(c, 680, 0.07, 0.11, 0.04);
    } else if (kind === 'sent') {
      tone(c, 660, 0, 0.08, 0.035);
      tone(c, 880, 0.06, 0.1, 0.035);
    } else if (kind === 'interrupt') {
      tone(c, 440, 0, 0.07, 0.03);
    }
  } catch {}
}
