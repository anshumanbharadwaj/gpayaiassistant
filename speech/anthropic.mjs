// Anthropic Claude Voice NLU adapter via Messages API.
// Pairs with OpenAI, Sarvam, ElevenLabs, or browser speech for STT/TTS.
import {understand} from '../core/intent.mjs';
import {buildNluMessages, extractJsonObject, sanitizeParsed} from '../core/nlu.mjs';

const API_BASE = (process.env.ANTHROPIC_API_BASE || 'https://api.anthropic.com/v1').replace(/\/$/, '');

export async function claudeUnderstand(text, state, lang, key, options = {}) {
  const baseline = understand(text);
  if (!key || !String(text || '').trim()) return baseline;

  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.ANTHROPIC_LLM_MODEL || 'claude-haiku-4-5';
  const {systemPrompt, userPrompt} = buildNluMessages(text, state, lang);

  try {
    const response = await fetchImpl(`${API_BASE}/messages`, {
      method: 'POST',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        max_tokens: 220,
        temperature: 0.1,
        system: systemPrompt,
        messages: [{role: 'user', content: userPrompt}]
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) return baseline;
    const data = await response.json();
    const textBlock = Array.isArray(data.content)
      ? data.content.find(block => block?.type === 'text')?.text
      : '';
    return sanitizeParsed(extractJsonObject(textBlock), text);
  } catch {
    return baseline;
  }
}
