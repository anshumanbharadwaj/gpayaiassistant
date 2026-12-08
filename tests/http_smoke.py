"""Live local-server smoke test, including speech with generated sample WAVs if supplied."""
import http.cookiejar
import json
import sys
import time
import urllib.request
from pathlib import Path

BASE = 'http://127.0.0.1:3000'
CLIENT = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def request(route, data=None, content_type='application/json'):
    payload = None if data is None else (data if isinstance(data, bytes) else json.dumps(data).encode())
    req = urllib.request.Request(BASE + route, data=payload, headers={'Content-Type': content_type} if payload else {})
    started = time.perf_counter()
    with CLIENT.open(req, timeout=120) as response:
        body = response.read()
        kind = response.headers.get_content_type()
        return (json.loads(body) if kind == 'application/json' else body), round((time.perf_counter()-started)*1000)


def action(name, text=None):
    result, _ = request('/api/action', {'action': name, 'text': text})
    return result


state, _ = request('/api/state')
assert all(a['balance'] is None for a in state['accounts'])
action('voice')
assert action('utterance', 'Check my balance')['screen'] == 'balances'
assert all(a['balance'] is None for a in action('verify')['accounts'])
action('verifyBalance')
assert action('verify')['accounts'][0]['balance'] == 12840
action('home')
action('voice')
action('utterance', 'Send 500 to Ananya')
action('utterance', 'yes')
action('utterance', 'Axis')
assert action('utterance', 'yes')['screen'] == 'review'
assert action('utterance', 'yes')['screen'] == 'review'
assert action('pay')['screen'] == 'auth'
assert action('verify')['screen'] == 'success'
assert len(action('verify')['transactions']) == 6
action('transactions')
assert action('scanner')['screen'] == 'scanner'
print('HTTP banking flows and payment safeguards: PASS')

if len(sys.argv) > 1:
    folder = Path(sys.argv[1])
    prompts = {'as':'নমস্কাৰ।','hi':'नमस्ते।','en':'Hello.'}
    for lang, text in prompts.items():
        audio, tts_ms = request('/api/tts', {'lang': lang, 'text': text})
        assert audio[:4] == b'RIFF' and len(audio) > 44
        sample = (folder / f'tts_{lang}.wav').read_bytes()
        transcript, stt_ms = request('/api/stt?lang=' + lang, sample, 'audio/wav')
        assert transcript['text'].strip()
        print(f'{lang}: TTS {tts_ms} ms, {len(audio)} bytes; STT {stt_ms} ms; transcript={transcript["text"]}')
