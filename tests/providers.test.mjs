import test from 'node:test';
import assert from 'node:assert/strict';
import {openaiSTT, openaiTTS, openaiUnderstand} from '../speech/openai.mjs';
import {claudeUnderstand} from '../speech/anthropic.mjs';
import {elevenSTT} from '../speech/elevenlabs.mjs';

test('openaiTTS calls /audio/speech with voice and clamped speed', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = {url, auth: init.headers.Authorization, body: JSON.parse(init.body)};
    return new Response(new Uint8Array([1, 2, 3, 4]), {status: 200});
  };
  const res = await openaiTTS('Hello there', 'en', 'sk-openai-test', {fetchImpl, voice: 'sage', speed: 1.15});
  assert.ok(seen.url.endsWith('/audio/speech'));
  assert.equal(seen.auth, 'Bearer sk-openai-test');
  assert.equal(seen.body.voice, 'sage');
  assert.equal(seen.body.speed, 1.15);
  assert.equal(res.contentType, 'audio/mpeg');
  assert.equal(res.audio.length, 4);
});

test('openaiSTT sends WAV to /audio/transcriptions and returns trimmed text', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = {url, auth: init.headers.Authorization, model: init.body.get('model'), lang: init.body.get('language')};
    return new Response(JSON.stringify({text: '  Send 500 to Priya  '}), {
      status: 200,
      headers: {'Content-Type': 'application/json'}
    });
  };
  const res = await openaiSTT(Buffer.from('RIFF0000'), 'en', 'sk-openai-test', {fetchImpl});
  assert.ok(seen.url.endsWith('/audio/transcriptions'));
  assert.equal(seen.auth, 'Bearer sk-openai-test');
  assert.equal(seen.model, 'gpt-4o-mini-transcribe');
  assert.equal(seen.lang, 'en');
  assert.equal(res.text, 'Send 500 to Priya');
});

test('openaiUnderstand parses JSON response safely via shared sanitizer', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({
    choices: [{
      message: {
        content: '{"intent":"send","field":null,"amount":400,"contacts":["Rahul"],"bank":"axis","daughter":false,"reply":""}'
      }
    }]
  }), {status: 200, headers: {'Content-Type': 'application/json'}});

  const parsed = await openaiUnderstand('send four hundred to rahul from axis', {stage: 'start'}, 'en', 'sk-openai-test', {fetchImpl});
  assert.equal(parsed.intent, 'send');
  assert.equal(parsed.amount, 400);
  assert.deepEqual(parsed.contacts, ['Rahul']);
  assert.equal(parsed.bank, 'axis');
});

test('claudeUnderstand calls Anthropic /v1/messages and enforces safe banking schema', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = {url, key: init.headers['x-api-key'], version: init.headers['anthropic-version']};
    return new Response(JSON.stringify({
      content: [{
        type: 'text',
        text: '{"intent":"unknown","field":null,"amount":null,"contacts":["UnknownPerson"],"bank":null,"daughter":false,"reply":"This is a simulated banking demo with no real money."}'
      }]
    }), {status: 200, headers: {'Content-Type': 'application/json'}});
  };

  const parsed = await claudeUnderstand('is this real money?', {stage: 'start'}, 'en', 'sk-ant-test', {fetchImpl});
  assert.ok(seen.url.endsWith('/messages'));
  assert.equal(seen.key, 'sk-ant-test');
  assert.equal(seen.version, '2023-06-01');
  assert.equal(parsed.intent, 'unknown');
  assert.deepEqual(parsed.contacts, []);
  assert.match(parsed.reply, /simulated banking demo/i);
});

test('elevenSTT sends keyterms and tag_audio_events=false to Scribe v2', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = {
      url,
      key: init.headers['xi-api-key'],
      model: init.body.get('model_id'),
      tag: init.body.get('tag_audio_events'),
      keyterms: init.body.getAll('keyterms')
    };
    return new Response(JSON.stringify({text: 'Check balance'}), {
      status: 200,
      headers: {'Content-Type': 'application/json'}
    });
  };

  const res = await elevenSTT(Buffer.from('RIFF0000'), 'en', 'sk_el_test', {fetchImpl});
  assert.equal(seen.key, 'sk_el_test');
  assert.equal(seen.model, 'scribe_v2');
  assert.equal(seen.tag, 'false');
  assert.ok(seen.keyterms.includes('Ananya Das') && seen.keyterms.includes('HDFC Bank'));
  assert.equal(res.text, 'Check balance');
});
