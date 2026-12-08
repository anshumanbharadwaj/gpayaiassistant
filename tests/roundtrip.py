"""Synthetic TTS→ASR probe. This is not a microphone or participant accuracy study."""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = [
    ('as', 'মোৰ বেলেঞ্চ চাব লাগে।'),
    ('as', 'মোৰ ছোৱালীলৈ পাঁচশ টকা পঠিয়াব লাগে।'),
    ('hi', 'मेरा बैलेंस दिखाओ।'),
    ('hi', 'अनन्या को पाँच सौ रुपये भेजना है।'),
    ('en', 'Check my balance.'),
    ('en', 'Send five hundred rupees to Ananya.'),
]


def words(text):
    return re.sub(r'[.,!?।]', '', text.casefold()).split()


def distance(a, b):
    previous = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        current = [i]
        for j, y in enumerate(b, 1):
            current.append(min(current[-1] + 1, previous[j] + 1, previous[j-1] + (x != y)))
        previous = current
    return previous[-1]


child = subprocess.Popen([str(ROOT/'.venv/bin/python'), '-u', str(ROOT/'speech/worker.py')],
                         stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=os.environ.copy())
records=[]
try:
    for index, (lang, text) in enumerate(SAMPLES, 1):
        for request in ({'id':index*2-1,'kind':'tts','lang':lang,'text':text},):
            child.stdin.write(json.dumps(request, ensure_ascii=False)+'\n');child.stdin.flush()
            generated=json.loads(child.stdout.readline())
        if not generated.get('ok'):
            raise RuntimeError(generated.get('error'))
        child.stdin.write(json.dumps({'id':index*2,'kind':'stt','lang':lang,'audio':generated['audio']})+'\n')
        child.stdin.flush();transcribed=json.loads(child.stdout.readline())
        if not transcribed.get('ok'):
            raise RuntimeError(transcribed.get('error'))
        reference,hypothesis=words(text),words(transcribed['text'])
        records.append({'lang':lang,'reference':text,'transcript':transcribed['text'],
                        'wordErrors':distance(reference,hypothesis),'referenceWords':len(reference),
                        'ttsMs':generated['elapsedMs'],'sttMs':transcribed['elapsedMs']})
finally:
    child.stdin.close();child.wait(timeout=10)

total_errors=sum(x['wordErrors'] for x in records)
total_words=sum(x['referenceWords'] for x in records)
print(json.dumps({'method':'synthetic TTS-to-ASR round trip; no human microphone audio',
                  'wordErrorRate':round(total_errors/total_words,3),'wordErrors':total_errors,
                  'referenceWords':total_words,'records':records},ensure_ascii=False,indent=2))
