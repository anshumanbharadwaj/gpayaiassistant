const voices = {as:'eMOhw5COtMRaIiF0N8lV',hi:'4vHFqEThBSdolh6O2GCe',en:'bIHbv24MWmeRgasZH58o'};

export async function POST(request) {
  if(request.method!=='POST')return Response.json({error:'Method not allowed'},{status:405});
  let body;
  try{body=await request.json()}catch{return Response.json({error:'Invalid request'},{status:400})}
  const {text,lang}=body||{};
  if(typeof text!=='string'||!text.trim()||text.length>500||!Object.hasOwn(voices,lang))
    return Response.json({error:'Invalid language or speech text'},{status:400});
  const key=process.env.ELEVENLABS_API_KEY;
  if(!key)return Response.json({error:'ElevenLabs voice is not configured yet'},{status:503});
  try{
    const upstream=await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voices[lang]}?output_format=mp3_44100_128`,{
      method:'POST',
      headers:{'xi-api-key':key,'Content-Type':'application/json'},
      body:JSON.stringify({text:text.trim(),model_id:'eleven_v3',language_code:lang}),
      signal:AbortSignal.timeout(30000)
    });
    if(!upstream.ok){
      const detail=await upstream.json().catch(()=>({}));
      const code=detail?.detail?.code;
      console.error('ElevenLabs TTS status',upstream.status,code||'unknown');
      if(code==='quota_exceeded')return Response.json({error:'ElevenLabs credits are exhausted. Add credits to restore Assamese speech.'},{status:402});
      return Response.json({error:'Assistant voice is temporarily unavailable'},{status:502});
    }
    const audioBase64=Buffer.from(await upstream.arrayBuffer()).toString('base64');
    return Response.json({audioBase64,contentType:'audio/mpeg'},{headers:{'Cache-Control':'no-store'}});
  }catch(error){console.error('ElevenLabs TTS request failed',error?.name);return Response.json({error:'Assistant voice is temporarily unavailable'},{status:502})}
}
