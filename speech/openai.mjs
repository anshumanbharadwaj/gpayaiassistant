// OpenAI (ChatGPT Voice) cloud adapter: gpt-4o-mini-tts, gpt-4o-mini-transcribe, and chat NLU.
import {understand} from '../core/intent.mjs';
import {buildNluMessages, extractJsonObject, sanitizeParsed} from '../core/nlu.mjs';

const API_BASE = (process.env.OPENAI_API_BASE || 'https://api.openai.com/v1').replace(/\/$/, '');
const LANG_MAP = {as: 'as', hi: 'hi', en: 'en'};
const VOICE_PROMPT = 'Ananya Das, Nandana, Jacob, Tejas, Ajeet, Rahul, Priya, HDFC Bank, Axis Bank, balance, QR code, contacts, transactions.';

export async function openaiTTS(text, lang, key, options = {}) {
  if (!key) throw new Error('OpenAI API key is not configured');
  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts';
  const voice = options.voice || process.env.OPENAI_TTS_VOICE || 'coral';
  const speed = Number(options.speed || 1.0);
  const started = Date.now();

  const response = await fetchImpl(`${API_BASE}/audio/speech`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      voice,
      input: String(text).slice(0, 2000),
      response_format: 'mp3',
      speed: Number.isFinite(speed) ? Math.max(0.5, Math.min(2.0, speed)) : 1.0,
      instructions: 'Speak warmly, clearly, and calmly at a comfortable pace for a banking assistant.'
    }),
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    throw new Error(`OpenAI TTS returned ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  return {
    audio: Buffer.from(await response.arrayBuffer()),
    contentType: 'audio/mpeg',
    model,
    elapsedMs: Date.now() - started,
    device: 'openai-cloud'
  };
}

export async function openaiSTT(audio, lang, key, options = {}) {
  if (!key) throw new Error('OpenAI API key is not configured');
  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.OPENAI_STT_MODEL || 'gpt-4o-mini-transcribe';
  const started = Date.now();

  const form = new FormData();
  form.append('file', new Blob([audio], {type: 'audio/wav'}), 'recording.wav');
  form.append('model', model);
  if (LANG_MAP[lang]) form.append('language', LANG_MAP[lang]);
  form.append('prompt', VOICE_PROMPT);

  const response = await fetchImpl(`${API_BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${key}`},
    body: form,
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    throw new Error(`OpenAI STT returned ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  const data = await response.json();
  return {
    text: typeof data.text === 'string' ? data.text.trim() : '',
    model,
    elapsedMs: Date.now() - started,
    device: 'openai-cloud'
  };
}

export async function openaiUnderstand(text, state, lang, key, options = {}) {
  const baseline = understand(text);
  if (!key || !String(text || '').trim()) return baseline;

  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.OPENAI_LLM_MODEL || 'gpt-4o-mini';
  const {systemPrompt, userPrompt} = buildNluMessages(text, state, lang);

  try {
    const response = await fetchImpl(`${API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 220,
        response_format: {type: 'json_object'},
        messages: [
          {role: 'system', content: systemPrompt},
          {role: 'user', content: userPrompt}
        ]
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) return baseline;
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    return sanitizeParsed(extractJsonObject(content), text);
  } catch {
    return baseline;
  }
}
