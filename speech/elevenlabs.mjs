// Optional cloud provider. Voice IDs identify cloud voices only; they cannot clone a local voice.
const voices = {as: 'eMOhw5COtMRaIiF0N8lV', hi: '4vHFqEThBSdolh6O2GCe', en: 'bIHbv24MWmeRgasZH58o'};
const language = {as: 'as', hi: 'hi', en: 'en'};
const STT_KEYTERMS = [
  'Ananya Das', 'Ananya', 'Nandana', 'Jacob', 'Tejas', 'Ajeet', 'Rahul', 'Priya',
  'HDFC Bank', 'Axis Bank', 'balance', 'QR code', 'contacts', 'transactions'
];

async function checked(response) {
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    throw new Error(`ElevenLabs returned ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  return response;
}

export async function elevenTTS(text, lang, key, options = {}) {
  if (!key) throw new Error('ElevenLabs key is not configured');
  const fetchImpl = options.fetchImpl || fetch;
  const started = Date.now();
  const response = await checked(await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${voices[lang]}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: {'xi-api-key': key, 'Content-Type': 'application/json'},
    body: JSON.stringify({text, model_id: 'eleven_v3', language_code: language[lang]}),
    signal: AbortSignal.timeout(30000)
  }));
  return {
    audio: Buffer.from(await response.arrayBuffer()),
    contentType: 'audio/mpeg',
    model: 'eleven_v3',
    elapsedMs: Date.now() - started,
    device: 'elevenlabs-cloud'
  };
}

export async function elevenSTT(audio, lang, key, options = {}) {
  if (!key) throw new Error('ElevenLabs key is not configured');
  const fetchImpl = options.fetchImpl || fetch;
  const model = options.model || process.env.ELEVENLABS_STT_MODEL || 'scribe_v2';
  const started = Date.now();
  const form = new FormData();
  form.append('file', new Blob([audio], {type: 'audio/wav'}), 'recording.wav');
  form.append('model_id', model);
  form.append('language_code', language[lang] || 'en');
  form.append('tag_audio_events', 'false');
  for (const term of STT_KEYTERMS) form.append('keyterms', term);

  const response = await checked(await fetchImpl('https://api.elevenlabs.io/v1/speech-to-text', {
    method: 'POST',
    headers: {'xi-api-key': key},
    body: form,
    signal: AbortSignal.timeout(30000)
  }));
  const data = await response.json();
  return {
    text: typeof data.text === 'string' ? data.text.trim() : '',
    model,
    elapsedMs: Date.now() - started,
    device: 'elevenlabs-cloud'
  };
}
