// Optional cloud provider. Voice IDs identify cloud voices only; they cannot clone a local voice.
const voices={as:'eMOhw5COtMRaIiF0N8lV',hi:'4vHFqEThBSdolh6O2GCe',en:'bIHbv24MWmeRgasZH58o'};
const language={as:'as',hi:'hi',en:'en'};
async function checked(response){
  if(!response.ok)throw new Error(`ElevenLabs returned ${response.status}`);
  return response;
}
export async function elevenTTS(text,lang,key){
  if(!key)throw new Error('ElevenLabs key is not configured');
  const response=await checked(await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voices[lang]}?output_format=mp3_44100_128`,{
    method:'POST',headers:{'xi-api-key':key,'Content-Type':'application/json'},
    body:JSON.stringify({text,model_id:'eleven_v3',language_code:language[lang]}),signal:AbortSignal.timeout(30000)
  }));
  return {audio:Buffer.from(await response.arrayBuffer()),contentType:'audio/mpeg',model:'eleven_v3'};
}
export async function elevenSTT(audio,lang,key){
  if(!key)throw new Error('ElevenLabs key is not configured');
  const form=new FormData();form.append('file',new Blob([audio],{type:'audio/wav'}),'recording.wav');
  form.append('model_id','scribe_v2');form.append('language_code',language[lang]);
  const response=await checked(await fetch('https://api.elevenlabs.io/v1/speech-to-text',{
    method:'POST',headers:{'xi-api-key':key},body:form,signal:AbortSignal.timeout(30000)
  }));
  const data=await response.json();return {text:typeof data.text==='string'?data.text:''};
}
