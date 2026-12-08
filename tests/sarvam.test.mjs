import test from 'node:test';
import assert from 'node:assert/strict';
import {BankingMachine} from '../core/banking.mjs';
import {sanitizeParsed, sarvamSTT, sarvamTTS, sarvamUnderstand} from '../speech/sarvam.mjs';

test('sanitizeParsed rejects invalid intents, unknown contacts, and out-of-bounds amounts', () => {
  const out = sanitizeParsed({
    intent: 'pay_now',
    field: 'pin',
    amount: -500,
    contacts: ['Hacker', 'Rahul'],
    bank: 'sbi',
    daughter: false,
    reply: 'Sure!'
  }, 'hello');
  assert.equal(out.intent, 'unknown');
  assert.equal(out.field, null);
  assert.equal(out.amount, null);
  assert.deepEqual(out.contacts, ['Rahul']);
  assert.equal(out.bank, null);
  assert.equal(out.reply, 'Sure!');
});

test('sarvamTTS calls Bulbul and falls back from as-IN to bn-IN on 400', async () => {
  const calls = [];
  const wav = Buffer.from('RIFFtest').toString('base64');
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({url, key: init.headers['api-subscription-key'], body});
    if (body.target_language_code === 'as-IN') {
      return new Response('Unsupported language as-IN', {status: 400});
    }
    return new Response(JSON.stringify({audios: [wav]}), {
      status: 200,
      headers: {'Content-Type': 'application/json'}
    });
  };
  const res = await sarvamTTS('নমস্কাৰ', 'as', 'sk_test', {fetchImpl});
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.target_language_code, 'as-IN');
  assert.equal(calls[1].body.target_language_code, 'bn-IN');
  assert.equal(calls[0].key, 'sk_test');
  assert.equal(res.audio.toString(), 'RIFFtest');
  assert.equal(res.contentType, 'audio/wav');
});

test('sarvamSTT sends multipart WAV to Saaras v4 with keyterms and parses transcript', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = {
      url,
      key: init.headers['api-subscription-key'],
      model: init.body.get('model'),
      lang: init.body.get('language_code'),
      keyterms: JSON.parse(init.body.get('keyterms'))
    };
    return new Response(JSON.stringify({transcript: '  Rahul ko 500 bhejo  '}), {
      status: 200,
      headers: {'Content-Type': 'application/json'}
    });
  };
  const res = await sarvamSTT(Buffer.from('RIFF0000'), 'hi', 'sk_test', {fetchImpl});
  assert.equal(seen.key, 'sk_test');
  assert.equal(seen.model, 'saaras:v4');
  assert.equal(seen.lang, 'hi-IN');
  assert.ok(seen.keyterms.includes('Ananya Das') && seen.keyterms.includes('HDFC Bank'));
  assert.equal(res.text, 'Rahul ko 500 bhejo');
});

test('sarvamUnderstand feeds validated slots into BankingMachine without bypassing confirmation', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({
    choices: [{
      message: {
        content: '```json\n{"intent":"send","field":null,"amount":750,"contacts":["Ananya"],"bank":"hdfc","daughter":true,"reply":""}\n```'
      }
    }]
  }), {status: 200, headers: {'Content-Type': 'application/json'}});

  const m = new BankingMachine();
  m.act('voice');
  const parsed = await sarvamUnderstand('transfer seven fifty to my daughter ananya from hdfc', m.view(), 'en', 'sk_test', {fetchImpl});
  m.act('utterance', {text: 'transfer seven fifty to my daughter ananya from hdfc', parsed});
  assert.equal(m.view().screen, 'conversation');
  assert.equal(m.view().stage, 'confirmContact');
  assert.equal(m.view().candidate, 'Ananya Das');
  assert.equal(m.view().draft.amount, 750);
  assert.equal(m.view().draft.bank, 'hdfc');
  // LLM output can never execute payment directly
  assert.equal(m.view().paid, null);
});

test('sarvamUnderstand falls back cleanly to deterministic parser on API error', async () => {
  const fetchImpl = async () => new Response('Server error', {status: 500});
  const parsed = await sarvamUnderstand('Check my balance', {stage: 'start'}, 'en', 'sk_test', {fetchImpl});
  assert.equal(parsed.intent, 'balance');
});
