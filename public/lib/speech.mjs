const locale={as:'as-IN',hi:'hi-IN',en:'en-IN'};
export class SpeechOutput{
  constructor(onState,onHint){this.onState=onState;this.onHint=onHint;this.token=0;this.audio=null;this.url=null;this.abort=null}
  stop(){
    this.token++;this.abort?.abort();this.abort=null;
    this.audio?.pause();this.audio=null;if(this.url)URL.revokeObjectURL(this.url);this.url=null;
    window.speechSynthesis?.cancel();this.onState('idle');
  }
  async speak(text,lang){
    this.stop();const token=this.token;this.onState('speaking');this.onHint('');
    const ctl=new AbortController();this.abort=ctl;
    try{
      const result=await fetch('/api/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lang,text}),signal:ctl.signal});
      if(!result.ok)throw new Error((await result.json().catch(()=>({}))).error||'Local speech unavailable');
      const blob=await result.blob();if(token!==this.token)return;
      const audio=new Audio(this.url=URL.createObjectURL(blob));
      this.audio=audio;audio.onended=()=>{if(token===this.token){this.stop();this.onEnd?.()}};
      audio.onerror=()=>{if(token===this.token){this.onHint('Audio playback failed.');this.stop();this.onEnd?.()}};
      await audio.play();
    }catch(error){
      if(token!==this.token||error.name==='AbortError')return;
      this.browserFallback(text,lang,error.message);
    }
  }
  browserFallback(text,lang,reason){
    const synth=window.speechSynthesis;
    const voice=synth?.getVoices().find(v=>v.lang.toLowerCase()===locale[lang].toLowerCase());
    if(!voice){this.onHint(`Speech unavailable for this language. ${reason}`);this.onState('idle');this.onEnd?.();return}
    const utterance=new SpeechSynthesisUtterance(text);utterance.voice=voice;utterance.lang=locale[lang];utterance.rate=.88;
    const token=this.token;
    utterance.onend=()=>{if(token===this.token){this.onState('idle');this.onEnd?.()}};
    utterance.onerror=()=>{if(token===this.token){this.onHint('Browser speech failed.');this.onState('idle');this.onEnd?.()}};
    synth.speak(utterance);this.onHint(`Using browser ${locale[lang]} voice.`);
  }
}
