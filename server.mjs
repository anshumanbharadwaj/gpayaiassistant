import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {BankingMachine} from './core/banking.mjs';
import {LocalSpeech} from './speech/local.mjs';
import {elevenTTS,elevenSTT} from './speech/elevenlabs.mjs';
import {sarvamTTS,sarvamSTT,sarvamUnderstand} from './speech/sarvam.mjs';
import {openaiTTS,openaiSTT,openaiUnderstand} from './speech/openai.mjs';
import {claudeUnderstand} from './speech/anthropic.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||3000);
const password=process.env.DEMO_PASSWORD||'';
const key=process.env.ELEVENLABS_API_KEY||'';
const sarvamKey=process.env.SARVAM_API_KEY||'';
const openaiKey=process.env.OPENAI_API_KEY||'';
const anthropicKey=process.env.ANTHROPIC_API_KEY||'';
const defaultTts=sarvamKey?'sarvam':openaiKey?'openai':key?'elevenlabs':'local';
const defaultStt=key?'elevenlabs':openaiKey?'openai':sarvamKey?'sarvam':'local';
const defaultLlm=anthropicKey?'claude':openaiKey?'openai':sarvamKey?'sarvam':'deterministic';
const ttsProvider=process.env.MUNSHI_TTS_PROVIDER||defaultTts;
const sttProvider=process.env.MUNSHI_STT_PROVIDER||defaultStt;
const llmProvider=process.env.MUNSHI_LLM_PROVIDER||defaultLlm;
function resolveTts(requested){
  if(requested==='sarvam'&&sarvamKey)return 'sarvam';
  if(requested==='openai'&&openaiKey)return 'openai';
  if(requested==='elevenlabs'&&key)return 'elevenlabs';
  if(requested==='local')return 'local';
  return ttsProvider;
}
function resolveStt(requested){
  if(requested==='elevenlabs'&&key)return 'elevenlabs';
  if(requested==='openai'&&openaiKey)return 'openai';
  if(requested==='sarvam'&&sarvamKey)return 'sarvam';
  if(requested==='local')return 'local';
  return sttProvider;
}
function resolveLlm(requested){
  if(requested==='claude'&&anthropicKey)return 'claude';
  if(requested==='openai'&&openaiKey)return 'openai';
  if(requested==='sarvam'&&sarvamKey)return 'sarvam';
  if(requested==='deterministic')return 'deterministic';
  return llmProvider;
}
if(host!=='127.0.0.1'&&!password){console.error('Set DEMO_PASSWORD before binding publicly.');process.exit(1)}
const annotationsEnabled=process.env.NODE_ENV==='development'&&host==='127.0.0.1';
const sessions=new Map(),speech=new LocalSpeech(),rates=new Map();
const staticFiles=new Map([
  ['/', ['public/index.html','text/html; charset=utf-8','no-store']],
  ['/public/lib/microphone.mjs',['public/lib/microphone.mjs','text/javascript; charset=utf-8','no-store']],
  ['/public/lib/speech.mjs',['public/lib/speech.mjs','text/javascript; charset=utf-8','no-store']],
  ['/public/lib/earcons.mjs',['public/lib/earcons.mjs','text/javascript; charset=utf-8','no-store']],
  ['/public/assets/voice.css',['public/assets/voice.css','text/css; charset=utf-8','no-store']],
  ['/public/assets/voice-orb.js',['public/assets/voice-orb.js','text/javascript; charset=utf-8','no-store']],
  ['/public/lib/pcm-processor.js',['public/lib/pcm-processor.js','text/javascript; charset=utf-8','no-store']],
  ['/public/assets/vad/vad.js',['public/assets/vad/vad.js','text/javascript; charset=utf-8','public, max-age=86400']],
  ['/public/assets/vad/vad.worklet.bundle.min.js',['public/assets/vad/vad.worklet.bundle.min.js','text/javascript; charset=utf-8','public, max-age=86400']],
  ['/public/assets/vad/ort-wasm-simd-threaded.mjs',['public/assets/vad/ort-wasm-simd-threaded.mjs','text/javascript; charset=utf-8','public, max-age=86400']],
  ['/public/assets/vad/ort-wasm-simd-threaded.wasm',['public/assets/vad/ort-wasm-simd-threaded.wasm','application/wasm','public, max-age=86400']],
  ['/public/assets/vad/silero_vad_v5.onnx',['public/assets/vad/silero_vad_v5.onnx','application/octet-stream','public, max-age=86400']]
]);
if(annotationsEnabled)staticFiles.set('/dev/agentation.js',['.cache/agentation.js','text/javascript; charset=utf-8','no-store']);
const validLang=new Set(['as','hi','en']);
function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))}
function authenticate(req){
  if(!password)return true;
  const supplied=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Basic '+Buffer.from('tester:'+password).toString('base64'));
  return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}
function session(req,res){
  const id=(req.headers.cookie||'').match(/(?:^|;\s*)munshi_session=([a-f0-9]{32})/)?.[1];
  if(id&&sessions.has(id))return sessions.get(id);
  const next=randomBytes(16).toString('hex'),machine=new BankingMachine();
  sessions.set(next,machine);
  res.setHeader('Set-Cookie',`munshi_session=${next}; HttpOnly; SameSite=Strict; Path=/`);
  return machine;
}
function sameOrigin(req){
  if(!req.headers.origin)return true;
  try{return new URL(req.headers.origin).host===req.headers.host}catch{return false}
}
function rate(req){
  const ip=req.socket.remoteAddress||'local',now=Date.now();
  const old=(rates.get(ip)||[]).filter(t=>now-t<60000);
  if(old.length>=45)return false;old.push(now);rates.set(ip,old);return true;
}
async function body(req,limit){
  let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw Object.assign(new Error('Request too large'),{status:413});chunks.push(chunk)}
  return Buffer.concat(chunks);
}
const server=http.createServer(async(req,res)=>{
  try{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','microphone=(self), camera=(self)');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob: data:; connect-src 'self' blob:; object-src 'none'; base-uri 'none'");
    const url=new URL(req.url,'http://localhost');
    if(req.method==='GET'&&url.pathname==='/healthz'){json(res,200,{ok:true});return}
    if(!authenticate(req)){res.writeHead(401,{'WWW-Authenticate':'Basic realm="Voice Assistant Demo"'});res.end('Research access required');return}
    if(req.method==='GET'&&staticFiles.has(url.pathname)){
      const [name,type,cacheControl]=staticFiles.get(url.pathname);let data=await readFile(path.join(root,name));
      if(annotationsEnabled&&url.pathname==='/'){
        data=data.toString('utf8').replace('</body>','<script type="module" src="/dev/agentation.js"></script></body>');
      }
      res.writeHead(200,{'Content-Type':type,'Cache-Control':cacheControl||'no-store'});res.end(data);return;
    }
    if(req.method==='GET'&&url.pathname==='/api/status'){
      const localWorkerInstalled=await stat(path.join(root,'.venv/bin/python')).then(()=>true).catch(()=>false);
      json(res,200,{
        ttsProvider,sttProvider,llmProvider,localWorkerInstalled,
        sarvamConfigured:!!sarvamKey,elevenLabsConfigured:!!key,openaiConfigured:!!openaiKey,anthropicConfigured:!!anthropicKey,
        availableTts:[...(sarvamKey?['sarvam']:[]),...(openaiKey?['openai']:[]),...(key?['elevenlabs']:[]),...(localWorkerInstalled?['local']:[])],
        availableStt:[...(key?['elevenlabs']:[]),...(openaiKey?['openai']:[]),...(sarvamKey?['sarvam']:[]),...(localWorkerInstalled?['local']:[])],
        availableLlm:[...(anthropicKey?['claude']:[]),...(openaiKey?['openai']:[]),...(sarvamKey?['sarvam']:[]),'deterministic'],
        languages:['as','hi','en'],simulated:true
      });return;
    }
    if(req.method==='GET'&&url.pathname==='/api/state'){json(res,200,session(req,res).view());return}
    if(req.method!=='POST'||!['/api/action','/api/tts','/api/stt'].includes(url.pathname)){json(res,404,{error:'Not found'});return}
    if(!sameOrigin(req)){json(res,403,{error:'Cross-origin request blocked'});return}
    if(!rate(req)){json(res,429,{error:'Please wait a moment and try again'});return}
    if(url.pathname==='/api/action'){
      const data=JSON.parse((await body(req,4096)).toString());
      if(typeof data.action!=='string'||data.action.length>40||typeof data.text==='string'&&data.text.length>300){json(res,400,{error:'Invalid action'});return}
      const machine=session(req,res);
      let parsed=null;
      const activeLlm=resolveLlm(data.llmProvider);
      if(data.action==='utterance'&&machine.screen==='conversation'&&machine.stage!=='ended'){
        const lang=validLang.has(data.lang)?data.lang:'en';
        if(activeLlm==='claude'&&anthropicKey)parsed=await claudeUnderstand(data.text,machine.view(),lang,anthropicKey);
        else if(activeLlm==='openai'&&openaiKey)parsed=await openaiUnderstand(data.text,machine.view(),lang,openaiKey);
        else if(activeLlm==='sarvam'&&sarvamKey)parsed=await sarvamUnderstand(data.text,machine.view(),lang,sarvamKey);
      }
      machine.act(data.action,{text:data.text,index:data.index,parsed});json(res,200,machine.view());return;
    }
    if(url.pathname==='/api/tts'){
      const data=JSON.parse((await body(req,4096)).toString());
      if(!validLang.has(data.lang)||typeof data.text!=='string'||!data.text.trim()||data.text.length>500){json(res,400,{error:'Invalid speech request'});return}
      const activeTts=resolveTts(data.provider);
      let result;
      if(activeTts==='sarvam')result=await sarvamTTS(data.text,data.lang,sarvamKey);
      else if(activeTts==='openai')result=await openaiTTS(data.text,data.lang,openaiKey,{voice:typeof data.voice==='string'?data.voice:undefined,speed:data.speed});
      else if(activeTts==='elevenlabs')result=await elevenTTS(data.text,data.lang,key);
      else {const reply=await speech.request('tts',data.lang,{text:data.text});result={audio:Buffer.from(reply.audio,'base64'),contentType:reply.contentType,model:reply.model,elapsedMs:reply.elapsedMs,peakMemoryMB:reply.peakMemoryMB,device:reply.device}}
      res.writeHead(200,{'Content-Type':result.contentType,'Cache-Control':'no-store','X-Speech-Model':result.model,'X-Speech-Latency-Ms':String(result.elapsedMs||0),'X-Speech-Peak-Memory-Mb':String(result.peakMemoryMB||0),'X-Speech-Device':result.device||'cloud'});
      res.end(result.audio);return;
    }
    if((req.headers['content-type']||'').split(';')[0]!=='audio/wav'){json(res,415,{error:'Send 16-bit PCM WAV'});return}
    const lang=url.searchParams.get('lang');if(!validLang.has(lang)){json(res,400,{error:'Invalid language'});return}
    const activeStt=resolveStt(url.searchParams.get('provider'));
    const bytes=await body(req,3*1024*1024);if(bytes.length<44||bytes.subarray(0,4).toString()!=='RIFF'){json(res,400,{error:'Invalid WAV recording'});return}
    const result=activeStt==='elevenlabs'?await elevenSTT(bytes,lang,key):activeStt==='openai'?await openaiSTT(bytes,lang,openaiKey):activeStt==='sarvam'?await sarvamSTT(bytes,lang,sarvamKey):await speech.request('stt',lang,{audio:bytes.toString('base64')});
    json(res,200,{text:result.text,model:result.model||'scribe_v2',elapsedMs:result.elapsedMs||null,peakMemoryMB:result.peakMemoryMB||null});
  }catch(error){json(res,error.status|| (error instanceof SyntaxError?400:503),{error:error.status?error.message:'Speech or server operation failed',detail:process.env.NODE_ENV==='development'?error.message:undefined})}
});
server.listen(port,host,()=>console.log(`Voice Assistant demo at http://${host}:${port}; tts=${ttsProvider}; stt=${sttProvider}; llm=${llmProvider}; simulated banking`));
process.on('SIGTERM',()=>{speech.close();server.close(()=>process.exit(0));server.closeIdleConnections?.()});
