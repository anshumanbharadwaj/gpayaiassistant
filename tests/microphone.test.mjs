import test from 'node:test';
import assert from 'node:assert/strict';
import {ConversationMic, encodeWav16k, resampleTo16k} from '../public/lib/microphone.mjs';

test('continuous microphone waits through silence and captures two separate quiet utterances', async () => {
  const recordings = [];
  const mic = new ConversationMic(blob => recordings.push(blob));
  mic.stream = {getTracks: () => []};
  const rate = 16000;
  const quiet = new Float32Array(1600);
  const speech = new Float32Array(1600).fill(0.0035);
  const feed = (frame, repeats) => {
    for (let i = 0; i < repeats; i++) mic.accept(frame, rate);
  };

  mic.listen();
  feed(quiet, 300);
  assert.equal(recordings.length, 0);
  assert.equal(mic.listening, true);
  feed(speech, 4);
  feed(quiet, 14);
  assert.equal(mic.listening, true);
  feed(speech, 4);
  feed(quiet, 19);
  assert.equal(recordings.length, 1);
  feed(speech, 20);
  assert.equal(recordings.length, 1);

  mic.listen();
  feed(speech, 4);
  feed(quiet, 19);
  assert.equal(recordings.length, 2);
  const bytes = await recordings[1].arrayBuffer();
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'RIFF');
  assert.equal(new DataView(bytes).getUint32(24, true), rate);
  mic.close();
  assert.equal(mic.listening, false);
});

test('mobile 48 kHz capture is resampled to 16 kHz WAV and supports manual flush', async () => {
  const recordings = [];
  let speechStarted = 0;
  const mic = new ConversationMic(blob => recordings.push(blob));
  mic.stream = {getTracks: () => []};
  mic.onSpeechStart = () => speechStarted++;

  const rate = 48000;
  const frame = new Float32Array(4800);
  for (let i = 0; i < frame.length; i++) frame[i] = 0.02 * Math.sin((2 * Math.PI * 300 * i) / rate);

  mic.listen();
  mic.accept(frame, rate);
  mic.accept(frame, rate);
  assert.equal(speechStarted, 1);
  assert.equal(mic.flush(), true);
  assert.equal(recordings.length, 1);

  const bytes = await recordings[0].arrayBuffer();
  const view = new DataView(bytes);
  assert.equal(view.getUint32(24, true), 16000);
  const resampled = resampleTo16k(frame, 48000);
  assert.equal(resampled.length, 1600);

  const quietWav = encodeWav16k([frame], 48000);
  assert.ok(quietWav.size < frame.length * 2);
});
