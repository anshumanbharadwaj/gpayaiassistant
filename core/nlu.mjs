// Shared, auditable NLU prompt builder and strict output sanitizer for all LLM providers
// (Sarvam, OpenAI, Anthropic Claude). Banking invariants remain enforced by core/banking.mjs.
import {CONTACTS, normalize, understand} from './intent.mjs';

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

export function extractJsonObject(content) {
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

export function buildNluMessages(text, state, lang) {
  const langName = {as: 'Assamese', hi: 'Hindi', en: 'English'}[lang] || 'English';
  const contactNames = CONTACTS.map(c => c.name).join(', ');
  const systemPrompt = [
    'You are the NLU parser for Munshi, a simulated voice-first banking research demo.',
    'You NEVER execute payments or reveal balances. You only classify the user utterance into strict JSON.',
    'Allowed intents: send, balance, history, scan, contacts, yes, no, change, cancel, repeat, unknown.',
    'Allowed change fields: amount, recipient, bank, or null.',
    `Allowed fictional contacts (exact names only): ${contactNames}.`,
    'Allowed fictional banks: hdfc (HDFC Bank 5602), axis (Axis Bank 4066), or null.',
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

  return {systemPrompt, userPrompt};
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
