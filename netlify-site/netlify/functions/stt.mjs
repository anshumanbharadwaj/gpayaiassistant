export const config = { path: '/api/stt' };

export default async function(request) {
  if(request.method!=='POST')return Response.json({error:'Method not allowed'},{status:405});
  const lang=new URL(request.url).searchParams.get('lang');
  if(!['as','hi','en'].includes(lang)||!request.headers.get('content-type')?.startsWith('audio/wav'))
    return Response.json({error:'Invalid audio request'},{status:400});
  const key=process.env.ELEVENLABS_API_KEY;
  if(!key)return Response.json({error:'ElevenLabs recognition is not configured yet'},{status:503});
  const audio=await request.arrayBuffer();
  if(audio.byteLength<44||audio.byteLength>5_000_000)return Response.json({error:'Audio is too large or empty'},{status:400});
  const form=new FormData();
  form.append('file',new Blob([audio],{type:'audio/wav'}),'recording.wav');
  form.append('model_id','scribe_v2');
  form.append('language_code',lang);
  form.append('tag_audio_events','false');
  try{
    const upstream=await fetch('https://api.elevenlabs.io/v1/speech-to-text',{
      method:'POST',headers:{'xi-api-key':key},body:form,signal:AbortSignal.timeout(30000)
    });
    if(!upstream.ok){console.error('ElevenLabs STT status',upstream.status);return Response.json({error:'Speech recognition is temporarily unavailable'},{status:502})}
    const result=await upstream.json();
    return Response.json({text:typeof result.text==='string'?result.text.trim():''},{headers:{'Cache-Control':'no-store'}});
  }catch(error){console.error('ElevenLabs STT request failed',error?.name);return Response.json({error:'Speech recognition is temporarily unavailable'},{status:502})}
}
