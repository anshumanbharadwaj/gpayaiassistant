"""Read-only exploratory NLU probe. It never receives or mutates banking state."""
import json
import re
import resource
import time

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL = 'Qwen/Qwen3-0.6B'
CASES = [
    ('en', 'Check my balance', 'balance'),
    ('en', 'Send five hundred rupees to Ananya', 'send'),
    ('en', 'Open the QR scanner', 'scan'),
    ('hi', 'मेरा बैलेंस दिखाओ', 'balance'),
    ('hi', 'अनन्या को पाँच सौ रुपये भेजना है', 'send'),
    ('hi', 'क्यूआर स्कैनर खोलो', 'scan'),
    ('as', 'মোৰ বেলেঞ্চ চাব লাগে', 'balance'),
    ('as', 'অনন্যাক পাঁচশ টকা পঠিয়াব বিচাৰোঁ', 'send'),
    ('as', 'স্কেনাৰটো খোলক', 'scan'),
]

started = time.perf_counter()
tokenizer = AutoTokenizer.from_pretrained(MODEL)
model = AutoModelForCausalLM.from_pretrained(MODEL, torch_dtype=torch.float16)
device = 'mps' if torch.backends.mps.is_available() else 'cpu'
model.to(device).eval()
load_ms = round((time.perf_counter() - started) * 1000)
results = []
for lang, utterance, expected in CASES:
    prompt = ('Classify a banking request. Return only JSON with one key, "intent", '
              'whose value is balance, history, scan, send, or unknown. '
              'Do not infer an account, recipient, amount, confirmation, or action. '
              f'User language: {lang}. Request: {utterance}')
    messages = [{'role':'user','content':prompt}]
    encoded = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=True,
                                             enable_thinking=False, return_tensors='pt').to(device)
    started = time.perf_counter()
    with torch.inference_mode():
        output = model.generate(encoded, max_new_tokens=48, do_sample=False, pad_token_id=tokenizer.eos_token_id)
    reply = tokenizer.decode(output[0][encoded.shape[1]:], skip_special_tokens=True).strip()
    match = re.search(r'\{[^{}]*\}', reply)
    try:
        actual = json.loads(match.group())['intent'] if match else None
    except (ValueError, KeyError):
        actual = None
    results.append({'lang':lang,'utterance':utterance,'expected':expected,'actual':actual,
                    'correct':actual==expected,'elapsedMs':round((time.perf_counter()-started)*1000),
                    'raw':reply[:200]})
print(json.dumps({'model':MODEL,'device':device,'loadMs':load_ms,
                  'peakRSSMB':round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/(1024*1024),1),
                  'correct':sum(r['correct'] for r in results),'total':len(results),'results':results},
                 ensure_ascii=False,indent=2))
