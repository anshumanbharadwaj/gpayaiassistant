"""Pre-download local TTS and STT weights into HF_HOME for faster container cold starts."""
import os
import sys

import onnx_asr
from huggingface_hub import hf_hub_download
from transformers import AutoTokenizer, VitsModel

TTS_IDS = {
    'as': 'facebook/mms-tts-asm',
    'hi': 'facebook/mms-tts-hin',
    'en': 'facebook/mms-tts-eng',
}
SHERPA_REPO = 'parismitaglobalsolutions/indicconformer-sherpa-onnx'
HINDI_ASR_ID = 'OpenVoiceOS/ai4bharat-indicconformer-hi-onnx'


def main():
    raw = os.getenv('PRELOAD_LANGS', 'as,hi,en')
    langs = [item.strip() for item in raw.split(',') if item.strip()]
    invalid = [lang for lang in langs if lang not in TTS_IDS]
    if invalid:
        raise ValueError(f'Unsupported language(s) in PRELOAD_LANGS: {invalid}')

    for lang in langs:
        tts_id = TTS_IDS[lang]
        print(f'[preload] Downloading TTS model ({lang}): {tts_id}', flush=True)
        AutoTokenizer.from_pretrained(tts_id)
        VitsModel.from_pretrained(tts_id)

        if lang == 'hi':
            print(f'[preload] Downloading STT model (hi): {HINDI_ASR_ID}', flush=True)
            onnx_asr.load_model(HINDI_ASR_ID, quantization='int8', providers=['CPUExecutionProvider'])
        else:
            print(f'[preload] Downloading STT model ({lang}): {SHERPA_REPO}', flush=True)
            hf_hub_download(SHERPA_REPO, f'{lang}/model.int8.onnx')
            hf_hub_download(SHERPA_REPO, 'tokens.txt' if lang == 'as' else 'en/tokens.txt')

    print(f'[preload] Completed caching models for: {", ".join(langs)}', flush=True)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(f'[preload] Failed: {exc}', file=sys.stderr, flush=True)
        sys.exit(1)
