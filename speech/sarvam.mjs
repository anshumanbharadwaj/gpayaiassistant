// Sarvam AI cloud adapter: Bulbul TTS, Saaras STT, and constrained LLM intent/chat parser.
// All banking invariants remain enforced by core/banking.mjs; the LLM can only propose
// validated slots/intents or a short clarification reply.
import {CONTACTS, normalize, understand} from '../core/intent.mjs';

const API_BASE = (process.env.SARVAM_API_BASE || 'https://api.sarvam.ai').replace(/\/$/, '');
const LANG_MAP = {as: 'as-IN', hi: 'hi-IN', en: 'en-IN'};
const VALID_INTENTS = new Set([
  'send', 'balance', 'history', 'scan', 'contacts',
  'yes', 'no', 'change', 'cancel', 'repeat', 'unknown'
]);
const VALID_FIELDS = new Set(['amount', 'recipient', 'bank']);
const VALID_BANKS = new Set(['hdfc', 'axis']);

function resolveContact(raw) {
  const s = normalize(raw);
  if (!s) return null;
  for (const contact of CONTACTS) {
    if (normalize(contact.name) === s || contact.aliases.some(a => normalize(a) === s)) {
      return contact.name;
    }
  }
  for (const contact of CONTACTS) {
    if (contact.aliases.some(a => s.includes(normalize(a)))) {
      return contact.name;
    }
  }
  return null;
}

export function sanitizeParsed(candidate, rawText) {
  const baseline = understand(rawText);
  if (!candidate || typeof candidate !== 'object') return baseline;

  const intent = VALID_INTENTS.has(candidate.intent) ? candidate.intent : baseline.intent;
  const field = VALID_FIELDS.has(candidate.field) ? candidate.field : (intent === 'change' ? baseline.field : null);

  let amount = null;
  if (typeof candidate.amount === 'number' && Number.isFinite(candidate.amount) && candidate.amount > 0 && candidate.amount <= 100000) {
    amount = Math.round(candidate.amount * 100) / 100;
  } else if (typeof candidate.amount === 'string' && candidate.amount.trim()) {
    const parsedNum = Number(candidate.amount.replaceAll(',', ''));
    if (Number.isFinite(parsedNum) && parsedNum > 0 && parsedNum <= 100000) {
      amount = Math.round(parsedNum * 100) / 100;
    }
  }
  if (amount === null) amount = baseline.amount;

  const contactsSet = new Set();
  if (Array.isArray(candidate.contacts)) {
    for (const item of candidate.contacts) {
      const matched = resolveContact(item);
      if (matched) contactsSet.add(matched);
    }
  } else if (typeof candidate.recipient === 'string') {
    const matched = resolveContact(candidate.recipient);
    if (matched) contactsSet.add(matched);
  }
  if (contactsSet.size === 0) {
    for (const matched of baseline.contacts) contactsSet.add(matched);
  }

  let bank = typeof candidate.bank === 'string' ? candidate.bank.toLowerCase().trim() : null;
  if (!VALID_BANKS.has(bank)) bank = baseline.bank;

  const daughter = typeof candidate.daughter === 'boolean' ? candidate.daughter : baseline.daughter;
  const reply = typeof candidate.reply === 'string' && candidate.reply.trim()
    ? candidate.reply.trim().replace(/\s+/gu, ' ').slice(0, 220)
    : '';

  return {
    text: baseline.text,
    intent,
    field,
    amount,
    contacts: [...contactsSet],
    bank,
    daughter,
    reply
  };
}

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

function extractJsonObject(content) {
  const raw = String(content || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function sarvamUnderstand(text, state, lang, key, options = {}) {
  const baseline = understand(text);
  if (!key || !String(text || '').trim()) return baseline;

  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.SARVAM_LLM_MODEL || 'sarvam-105b-conversations';
  const langName = {as: 'Assamese', hi: 'Hindi', en: 'English'}[lang] || 'English';
  const contactNames = CONTACTS.map(c => c.name).join(', ');

  const systemPrompt = [
    'You are the NLU parser for Munshi, a simulated voice-first banking research demo.',
    'You NEVER execute payments or reveal balances. You only classify the user utterance into strict JSON.',
    `Allowed intents: send, balance, history, scan, contacts, yes, no, change, cancel, repeat, unknown.`,
    `Allowed change fields: amount, recipient, bank, or null.`,
    `Allowed fictional contacts (exact names only): ${contactNames}.`,
    `Allowed fictional banks: hdfc (HDFC Bank 5602), axis (Axis Bank 4066), or null.`,
    'Rules:',
    '- Return ONLY a JSON object with keys: intent, field, amount, contacts, bank, daughter, reply.',
    '- amount must be a positive number <= 100000 or null. Never guess an ambiguous amount.',
    '- contacts must be an array of exact allowed contact names mentioned in the utterance (empty if none).',
    '- If the user mentions their daughter without naming a contact, set daughter=true and contacts=[].',
    `- Only fill reply (one brief, warm sentence in ${langName}, max 25 words, no fake balances) when intent is unknown on the start stage and the user asked a general question; otherwise set reply to "".`
  ].join('\n');

  const userPrompt = JSON.stringify({
    stage: state?.stage || 'start',
    candidate: state?.candidate || null,
    draft: state?.draft || {amount: null, recipient: null, bank: null},
    language: langName,
    utterance: String(text)
  });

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
