"""Line-delimited local speech worker. Models load on first use, one language at a time."""
import base64
import io
import json
import os
import resource
import sys
import time
import wave

TTS_IDS = {'as': 'facebook/mms-tts-asm', 'hi': 'facebook/mms-tts-hin', 'en': 'facebook/mms-tts-eng'}
ASR_IDS = {'as': 'parismitaglobalsolutions/indicconformer-sherpa-onnx:as',
           'hi': 'OpenVoiceOS/ai4bharat-indicconformer-hi-onnx',
           'en': 'parismitaglobalsolutions/indicconformer-sherpa-onnx:en'}
_tts = {}
_asr = {}


def memory_mb():
    # macOS ru_maxrss reports bytes, Linux reports KiB.
    n = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(n / (1024 * 1024 if sys.platform == 'darwin' else 1024), 1)


def speech(text, lang):
    import torch
    from transformers import AutoTokenizer, VitsModel
    if lang not in _tts:
        model_id = TTS_IDS[lang]
        tokenizer = AutoTokenizer.from_pretrained(model_id)
        model = VitsModel.from_pretrained(model_id)
        device = 'mps' if torch.backends.mps.is_available() and os.getenv('MUNSHI_TTS_DEVICE', 'auto') != 'cpu' else 'cpu'
        try:
            model = model.to(device)
        except Exception:
            device = 'cpu'
            model = model.to(device)
        model.eval()
        _tts[lang] = (tokenizer, model, device)
    tokenizer, model, device = _tts[lang]
    inputs = tokenizer(text, return_tensors='pt').to(device)
    try:
        with torch.inference_mode():
            waveform = model(**inputs).waveform[0].float().cpu().numpy()
    except Exception:
        if device != 'mps':
            raise
        # Some VITS operations are unsupported on MPS. Keep the model usable on CPU.
        model = model.to('cpu')
        _tts[lang] = (tokenizer, model, 'cpu')
        with torch.inference_mode():
            waveform = model(**tokenizer(text, return_tensors='pt')).waveform[0].float().numpy()
        device = 'cpu'
    pcm = (waveform.clip(-1, 1) * 32767).astype('<i2')
    buffer = io.BytesIO()
    with wave.open(buffer, 'wb') as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(model.config.sampling_rate)
        output.writeframes(pcm.tobytes())
    return {'audio': base64.b64encode(buffer.getvalue()).decode(), 'contentType': 'audio/wav',
            'durationSeconds': round(len(pcm) / model.config.sampling_rate, 2), 'device': device,
            'model': TTS_IDS[lang]}


def recognize(audio, lang):
    from audio_input import prepare_audio
    samples = prepare_audio(audio)
    # Hindi ONNX export carries an onnx-asr config and was verified on this Mac.
    if lang == 'hi':
        import onnx_asr
        if lang not in _asr:
            _asr[lang] = onnx_asr.load_model(ASR_IDS[lang], quantization='int8', providers=['CPUExecutionProvider'])
        text = _asr[lang].recognize(samples, sample_rate=16000)
        return {'text': str(text).strip(), 'model': ASR_IDS[lang], 'device': 'onnxruntime'}
    # The separate OpenVoiceOS Assamese repository advertises a model but has no weights.
    # Use the verified public sherpa-onnx export instead, shared with the English path.
    import sherpa_onnx
    from huggingface_hub import hf_hub_download
    repo = 'parismitaglobalsolutions/indicconformer-sherpa-onnx'
    if lang not in _asr:
        model = hf_hub_download(repo, f'{lang}/model.int8.onnx')
        tokens = hf_hub_download(repo, 'tokens.txt' if lang == 'as' else 'en/tokens.txt')
        _asr[lang] = sherpa_onnx.OfflineRecognizer.from_nemo_ctc(
            model=model, tokens=tokens, num_threads=2, decoding_method='greedy_search')
    stream = _asr[lang].create_stream()
    stream.accept_waveform(16000, samples)
    _asr[lang].decode_stream(stream)
    return {'text': stream.result.text.strip(), 'model': ASR_IDS[lang], 'device': 'onnxruntime-cpu'}


for line in sys.stdin:
    try:
        request = json.loads(line)
        started = time.perf_counter()
        lang = request.get('lang')
        if lang not in TTS_IDS:
            raise ValueError('Unsupported language')
        if request.get('kind') == 'tts':
            text = request.get('text', '')
            if not isinstance(text, str) or not text.strip() or len(text) > 500:
                raise ValueError('Invalid text')
            result = speech(text, lang)
        elif request.get('kind') == 'stt':
            result = recognize(base64.b64decode(request['audio']), lang)
        else:
            raise ValueError('Unsupported operation')
        result.update(id=request['id'], ok=True, elapsedMs=round((time.perf_counter()-started)*1000), peakMemoryMB=memory_mb())
    except Exception as error:
        result = {'id': request.get('id') if 'request' in locals() else None, 'ok': False,
                  'error': f'{type(error).__name__}: {error}', 'peakMemoryMB': memory_mb()}
    sys.stdout.write(json.dumps(result, ensure_ascii=False) + '\n')
    sys.stdout.flush()
