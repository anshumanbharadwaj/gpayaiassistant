import test from 'node:test';
import assert from 'node:assert/strict';
import {ConversationMic} from '../public/lib/microphone.mjs';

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
