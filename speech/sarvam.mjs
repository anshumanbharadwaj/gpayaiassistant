// Sarvam AI cloud adapter: Bulbul TTS, Saaras STT, and constrained LLM intent/chat parser.
// All banking invariants remain enforced by core/banking.mjs; the LLM can only propose
// validated slots/intents or a short clarification reply.
import {understand} from '../core/intent.mjs';
import {buildNluMessages, extractJsonObject, sanitizeParsed} from '../core/nlu.mjs';

export {sanitizeParsed};

const API_BASE = (process.env.SARVAM_API_BASE || 'https://api.sarvam.ai').replace(/\/$/, '');
const LANG_MAP = {as: 'as-IN', hi: 'hi-IN', en: 'en-IN'};

async function postSarvamTTS(payload, key, fetchImpl = fetch) {
  return fetchImpl(`${API_BASE}/text-to-speech`, {
    method: 'POST',
    headers: {
      'api-subscription-key': key,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000)
  });
}

export async function sarvamTTS(text, lang, key, options = {}) {
  if (!key) throw new Error('Sarvam API key is not configured');
  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash';
  const speaker = options.speaker || process.env.SARVAM_TTS_SPEAKER || '';
  const targetLang = LANG_MAP[lang] || 'en-IN';
  const started = Date.now();

  const buildPayload = (languageCode) => {
    const body = {
      text: String(text).slice(0, 2500),
      target_language_code: languageCode,
      model,
      output_audio_codec: 'wav',
      speech_sample_rate: 22050
    };
    if (speaker) body.speaker = speaker;
    return body;
  };

  let response = await postSarvamTTS(buildPayload(targetLang), key, fetchImpl);
  // If a Bulbul model does not yet expose an explicit as-IN voice, retry with bn-IN
  // (shared Eastern Nagari script) so Assamese prompts still synthesize cleanly.
  if (!response.ok && (response.status === 400 || response.status === 422) && targetLang === 'as-IN') {
    response = await postSarvamTTS(buildPayload('bn-IN'), key, fetchImpl);
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    throw new Error(`Sarvam TTS returned ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  const data = await response.json();
  const encoded = Array.isArray(data.audios) ? data.audios[0] : '';
  if (!encoded) throw new Error('Sarvam TTS returned no audio');
  return {
    audio: Buffer.from(encoded, 'base64'),
    contentType: 'audio/wav',
    model,
    elapsedMs: Date.now() - started,
    device: 'sarvam-cloud'
  };
}

const STT_KEYTERMS = [
  'Ananya Das', 'Ananya', 'Nandana', 'Jacob', 'Tejas', 'Ajeet', 'Rahul', 'Priya',
  'HDFC Bank', 'Axis Bank', 'balance', 'QR code', 'contacts', 'transactions',
  'অনন্যা', 'ৰাহুল', 'প্ৰিয়া', 'নন্দনা', 'অজিত', 'তেজস', 'জেকব', 'এইচডিএফচি', 'এক্সিছ', 'বেলেঞ্চ',
  'अनन्या', 'राहुल', 'प्रिया', 'नंदना', 'अजीत', 'तेजस', 'जैकब', 'एचडीएफसी', 'एक्सिस', 'बैलेंस'
];

export async function sarvamSTT(audio, lang, key, options = {}) {
  if (!key) throw new Error('Sarvam API key is not configured');
  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.SARVAM_STT_MODEL || 'saaras:v4';
  const languageCode = LANG_MAP[lang] || 'unknown';
  const started = Date.now();

  const form = new FormData();
  form.append('file', new Blob([audio], {type: 'audio/wav'}), 'recording.wav');
  form.append('model', model);
  form.append('language_code', languageCode);
  form.append('mode', 'transcribe');
  if (model === 'saaras:v4') {
    form.append('keyterms', JSON.stringify(STT_KEYTERMS));
  }

  const response = await fetchImpl(`${API_BASE}/speech-to-text`, {
    method: 'POST',
    headers: {'api-subscription-key': key},
    body: form,
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    throw new Error(`Sarvam STT returned ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  const data = await response.json();
  return {
    text: typeof data.transcript === 'string' ? data.transcript.trim() : '',
    model,
    elapsedMs: Date.now() - started,
    device: 'sarvam-cloud'
  };
}

export async function sarvamUnderstand(text, state, lang, key, options = {}) {
  const baseline = understand(text);
  if (!key || !String(text || '').trim()) return baseline;

  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.SARVAM_LLM_MODEL || 'sarvam-105b-conversations';
  const {systemPrompt, userPrompt} = buildNluMessages(text, state, lang);

  try {
    const response = await fetchImpl(`${API_BASE}/v2/chat/completions`, {
      method: 'POST',
      headers: {
        'api-subscription-key': key,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 220,
        reasoning_effort: 'low',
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
    const parsed = extractJsonObject(content);
    return sanitizeParsed(parsed, text);
  } catch {
    return baseline;
  }
}
