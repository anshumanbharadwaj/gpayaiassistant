function wav(chunks,rate){
  const samples=chunks.reduce((n,a)=>n+a.length,0),buffer=new ArrayBuffer(44+samples*2),view=new DataView(buffer);
  const word=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i))};
  word(0,'RIFF');view.setUint32(4,36+samples*2,true);word(8,'WAVE');word(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
  word(36,'data');view.setUint32(40,samples*2,true);
  let position=44;
  for(const chunk of chunks)for(const sample of chunk){const x=Math.max(-1,Math.min(1,sample));view.setInt16(position,x<0?Math.round(x*32768):Math.round(x*32767),true);position+=2}
  return new Blob([buffer],{type:'audio/wav'});
}

export class ConversationMic {
  constructor(onAudio, onError) {
    this.onAudio = onAudio;
    this.onError = onError;
    this.generation = 0;
    this.resetTurn();
  }

  resetTurn() {
    this.leading = [];
    this.parts = [];
    this.speechMs = this.quietMs = this.turnMs = 0;
    this.noise = 0.001;
  }

  open() {
    if (this.stream && this.context?.state === 'running') return Promise.resolve();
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

    const context = new Context();
    const resume = context.resume();
    resume.catch(() => {});
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1},
        video: false
      });
      if (generation !== this.generation) return;
      await resume;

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
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === 'ended') throw new Error('No active microphone was found.');
      track.addEventListener('ended', () => {
        if (generation !== this.generation) return;
        this.close();
        this.onError(new Error('The microphone disconnected. Check your input device and try again.'));
      });
      this.stream = stream;
      this.context = context;
    } finally {
      if (this.context !== context) {
        stream?.getTracks().forEach(track => track.stop());
        await context.close().catch(() => {});
      }
    }
  }

  listen() {
    if (!this.stream) return false;
    this.resetTurn();
    this.listening = true;
    return true;
  }

  pause() {
    this.listening = false;
    this.resetTurn();
  }

  close() {
    this.generation++;
    this.opening = null;
    this.pause();
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    const context = this.context;
    this.context = null;
    context?.close().catch(() => {});
  }

  accept(samples, rate) {
    if (!this.listening || !samples.length) return;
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

    if (!this.parts.length) this.parts = [...this.leading];
    this.parts.push(samples);
    this.turnMs += duration;
    this.quietMs = voiced ? 0 : this.quietMs + duration;
    if (voiced) this.speechMs += duration;
    const maxTurnMs = Math.min(18000, 1400000000 / rate);
    if (this.quietMs < 1850 && this.turnMs < maxTurnMs) return;

    if (this.speechMs < 120) {
      this.resetTurn();
      return;
    }
    const recording = wav(this.parts, rate);
    this.pause();
    this.onAudio(recording);
  }
}
