const TARGET_RATE = 16000;

export function concatFloat32(chunks) {
  const total = chunks.reduce((n, a) => n + a.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function resampleTo16k(samples, rate) {
  if (!samples.length || !rate || rate === TARGET_RATE) return samples;
  const ratio = rate / TARGET_RATE;
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLen);
  if (ratio > 1) {
    // Box-averaged decimation suppresses aliasing above 8 kHz on 44.1/48 kHz phone mics.
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) sum += samples[j];
      out[i] = sum / (end - start);
    }
    return out;
  }
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = samples[idx] ?? 0;
    const b = samples[Math.min(samples.length - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

export function preparePcm16k(chunks, rate) {
  const merged = Array.isArray(chunks) ? concatFloat32(chunks) : chunks;
  if (!merged.length) return new Float32Array(0);
  const resampled = resampleTo16k(merged, rate);
  let mean = 0;
  for (let i = 0; i < resampled.length; i++) mean += resampled[i];
  mean /= resampled.length;

  const cleaned = new Float32Array(resampled.length);
  let maxAbs = 0;
  for (let i = 0; i < resampled.length; i++) {
    const v = resampled[i] - mean;
    cleaned[i] = v;
    const a = Math.abs(v);
    if (a > maxAbs) maxAbs = a;
  }

  // Gently boost quiet mobile speech without amplifying pure silence or clipping.
  if (maxAbs >= 0.004 && maxAbs < 0.25) {
    const gain = Math.min(6, 0.35 / maxAbs);
    for (let i = 0; i < cleaned.length; i++) {
      cleaned[i] = Math.max(-1, Math.min(1, cleaned[i] * gain));
    }
  }
  return cleaned;
}

export function encodeWav16k(chunks, rate = TARGET_RATE) {
  const pcm = preparePcm16k(chunks, rate);
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const word = (offset, value) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  word(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  word(8, 'WAVE');
  word(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, TARGET_RATE, true);
  view.setUint32(28, TARGET_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  let position = 44;
  for (let i = 0; i < pcm.length; i++) {
    const x = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(position, x < 0 ? Math.round(x * 32768) : Math.round(x * 32767), true);
    position += 2;
  }
  return new Blob([buffer], {type: 'audio/wav'});
}

function configureMobileAudioSession() {
  try {
    // Safari 17+ Web Audio Session API keeps mic + loudspeaker active together on iOS.
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      navigator.audioSession.type = 'play-and-record';
    }
  } catch {}
}

export class ConversationMic {
  constructor(onAudio, onError) {
    this.onAudio = onAudio;
    this.onError = onError;
    this.generation = 0;
    this.vad = null;
    this.engine = 'fallback';
    this.lastRate = TARGET_RATE;
    this.resetTurn();
  }

  resetTurn() {
    this.leading = [];
    this.parts = [];
    this.speechMs = this.quietMs = this.turnMs = 0;
    this.noise = 0.001;
    this.speakingDetected = false;
    this.turnSubmitted = false;
  }

  open() {
    if (this.stream && this.context && this.context.state !== 'closed') {
      this.context.resume?.().catch(() => {});
      return Promise.resolve();
    }
    if (this.opening) return this.opening;
    const generation = ++this.generation;
    this.opening = this.connect(generation).finally(() => {
      if (generation === this.generation) this.opening = null;
    });
    return this.opening;
  }

  async connect(generation) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !Context) {
      throw new Error('Open the demo in a browser on localhost or HTTPS to use the microphone.');
    }

    configureMobileAudioSession();
    const context = new Context();
    const resume = context.resume();
    resume.catch(() => {});
    let stream;
    let vad = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1
        },
        video: false
      });
      if (generation !== this.generation) return;
      await resume;

      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === 'ended') throw new Error('No active microphone was found.');
      track.addEventListener('ended', () => {
        if (generation !== this.generation) return;
        this.close();
        this.onError(new Error('The microphone disconnected. Check your input device and try again.'));
      });

      // Prefer Silero VAD v5 (neural voice activity detection, 16 kHz) for noisy mobile environments.
      try {
        const {MicVAD} = await import('/public/assets/vad/vad.js');
        if (generation !== this.generation) return;
        vad = await MicVAD.new({
          model: 'v5',
          baseAssetPath: '/public/assets/vad/',
          onnxWASMBasePath: '/public/assets/vad/',
          audioContext: context,
          startOnLoad: false,
          positiveSpeechThreshold: 0.45,
          negativeSpeechThreshold: 0.30,
          redemptionMs: 1100,
          preSpeechPadMs: 450,
          minSpeechMs: 220,
          submitUserSpeechOnPause: false,
          getStream: async () => stream,
          pauseStream: async () => {},
          resumeStream: async () => stream,
          ortConfig: (ort) => {
            ort.env.logLevel = 'error';
            ort.env.wasm.numThreads = 1;
          },
          onFrameProcessed: (probs, frame) => {
            if (generation !== this.generation || !this.listening) return;
            let energy = 0;
            for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i];
            const rms = Math.sqrt(energy / frame.length);
            const speechProb = probs?.isSpeech || 0;
            this.onLevel?.(Math.min(1, Math.max(rms * 14, speechProb * 0.85)));
          },
          onSpeechStart: () => {
            if (generation !== this.generation || !this.listening) return;
            this.speakingDetected = true;
            this.onSpeechStart?.();
          },
          onVADMisfire: () => {
            if (generation !== this.generation || !this.listening) return;
            this.speakingDetected = false;
            this.onSpeechCancel?.();
          },
          onSpeechEnd: (audio16k) => {
            if (generation !== this.generation || this.turnSubmitted) return;
            if (!audio16k || audio16k.length < TARGET_RATE * 0.12) {
              this.speakingDetected = false;
              this.onSpeechCancel?.();
              return;
            }
            this.turnSubmitted = true;
            this.speakingDetected = false;
            this.listening = false;
            void this.vad?.pause?.().catch(() => {});
            this.onAudio(encodeWav16k([audio16k], TARGET_RATE));
          }
        });
        if (generation !== this.generation) return;
        this.vad = vad;
        this.engine = 'silero-vad-v5';
      } catch {
        // Automatic fallback to local Web Audio capture with 16 kHz downsampling + adaptive noise floor.
        vad = null;
        this.engine = 'fallback';
        const source = context.createMediaStreamSource(stream);
        let node;
        try {
          await context.audioWorklet.addModule('/public/lib/pcm-processor.js');
          node = new AudioWorkletNode(context, 'munshi-pcm');
          node.port.onmessage = ({data}) => {
            if (generation === this.generation) this.accept(data, context.sampleRate);
          };
        } catch (error) {
          if (!context.createScriptProcessor) throw error;
          node = context.createScriptProcessor(2048, 1, 1);
          node.onaudioprocess = event => {
            if (generation === this.generation) {
              this.accept(new Float32Array(event.inputBuffer.getChannelData(0)), context.sampleRate);
            }
          };
        }
        if (generation !== this.generation) return;
        const muteOutput = context.createGain();
        muteOutput.gain.value = 0;
        source.connect(node);
        node.connect(muteOutput);
        muteOutput.connect(context.destination);
      }

      this.stream = stream;
      this.context = context;
    } finally {
      if (this.context !== context) {
        await vad?.destroy?.().catch(() => {});
        stream?.getTracks().forEach(track => track.stop());
        await context.close().catch(() => {});
      }
    }
  }

  listen() {
    if (!this.stream) return false;
    configureMobileAudioSession();
    // Critical for iOS Safari / Android Chrome: resume AudioContext after TTS playback.
    if (this.context && this.context.state !== 'running') {
      this.context.resume().catch(() => {});
    }
    this.resetTurn();
    this.listening = true;
    if (this.vad) {
      this.vad.start().catch(error => {
        this.onError?.(error);
      });
    }
    return true;
  }

  flush() {
    if (!this.listening || this.turnSubmitted) return false;
    if (this.vad) {
      if (!this.speakingDetected) return false;
      this.vad.setOptions({submitUserSpeechOnPause: true});
      this.listening = false;
      void this.vad.pause().finally(() => {
        this.vad?.setOptions({submitUserSpeechOnPause: false});
      }).catch(() => {});
      return true;
    }
    if (!this.parts.length || this.speechMs < 120) return false;
    const recording = encodeWav16k(this.parts, this.lastRate);
    this.turnSubmitted = true;
    this.pause();
    this.onAudio(recording);
    return true;
  }

  pause() {
    this.listening = false;
    if (this.vad) {
      this.vad.setOptions({submitUserSpeechOnPause: false});
      void this.vad.pause().catch(() => {});
    }
    this.resetTurn();
  }

  close() {
    this.generation++;
    this.opening = null;
    const vad = this.vad;
    this.vad = null;
    this.listening = false;
    this.resetTurn();
    vad?.destroy?.().catch(() => {});
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    const context = this.context;
    this.context = null;
    context?.close().catch(() => {});
  }

  accept(samples, rate) {
    if (!this.listening || !samples.length) return;
    this.lastRate = rate;
    const duration = samples.length / rate * 1000;
    let energy = 0;
    for (const sample of samples) energy += sample ** 2;
    const level = Math.sqrt(energy / samples.length);
    this.onLevel?.(Math.min(1, level * 12));
    const voiced = level > Math.max(0.0025, this.noise * 2.8);

    if (!this.parts.length && !voiced) {
      this.noise = this.noise * 0.94 + level * 0.06;
      this.leading.push(samples);
      if (this.leading.length > Math.ceil(500 / duration)) this.leading.shift();
      return;
    }

    if (!this.parts.length) {
      this.parts = [...this.leading];
      this.speakingDetected = true;
      this.onSpeechStart?.();
    }
    this.parts.push(samples);
    this.turnMs += duration;
    this.quietMs = voiced ? 0 : this.quietMs + duration;
    if (voiced) this.speechMs += duration;
    const maxTurnMs = Math.min(18000, 1400000000 / rate);
    if (this.quietMs < 1850 && this.turnMs < maxTurnMs) return;

    if (this.speechMs < 120) {
      this.resetTurn();
      this.onSpeechCancel?.();
      return;
    }
    const recording = encodeWav16k(this.parts, rate);
    this.turnSubmitted = true;
    this.pause();
    this.onAudio(recording);
  }
}
