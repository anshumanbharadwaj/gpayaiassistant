# Speech and NLU model evaluation

## Selected local speech models

| Need | Model | Why selected | License and status |
| --- | --- | --- | --- |
| Assamese, Hindi, English TTS | [Meta MMS VITS checkpoints](https://huggingface.co/facebook/mms-tts) `asm`, `hin`, `eng` | About 36M parameters per language; all three generated WAV audio on M4 MPS | CC-BY-NC-4.0; suitable for this non-commercial academic demo, review terms before other use |
| Assamese STT | [AI4Bharat IndicConformer sherpa ONNX export](https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx) `as` | Public 190 MB class int8 model; real local transcription verified | AI4Bharat source MIT; export repository identifies source terms |
| Hindi STT | [OpenVoiceOS IndicConformer ONNX](https://huggingface.co/OpenVoiceOS/ai4bharat-indicconformer-hi-onnx) `hi` | Real local transcription verified; CPU provider avoids a CoreML compilation failure in a restricted run | MIT per model card |
| English STT | [NeMo fast-conformer ONNX export](https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx) `en` | Compact 170 MB class int8 model; real local transcription verified | NVIDIA source CC-BY-4.0 per export card |

Assamese, Hindi, and English support was verified by model metadata **and local inference**, not inferred from a broad multilingual claim. The browser records mono PCM WAV; IndicConformer and NeMo receive 16 kHz audio after resampling. PyTorch and ONNX Runtime installed successfully as macOS arm64 Python 3.11 wheels. All models load lazily into one persistent worker. MMS ran on MPS; ONNX STT ran on CPU. Warm figures are in [TEST_REPORT.md](TEST_REPORT.md).

## Alternatives checked

[AI4Bharat Indic Parler-TTS Pretrained](https://huggingface.co/ai4bharat/indic-parler-tts-pretrained) supports all three languages and uses Apache 2.0, but at roughly 0.9B parameters is much larger than the three 36M MMS models. It remains a candidate for a later listening study if MMS quality is insufficient. [Meta MMS ASR 1B All](https://huggingface.co/facebook/mms-1b-all) covers the languages but is a 1B-parameter CC-BY-NC model and was unnecessary after the smaller ONNX models worked. An advertised [OpenVoiceOS Assamese ONNX repository](https://huggingface.co/OpenVoiceOS/ai4bharat-indicconformer-as-onnx/tree/main) had no model weights or `config.json` when tested; the working sherpa export replaced it. A Moonshine English ONNX export used a model type unsupported by the installed `onnx-asr` version, so the working NeMo export replaced it.

## Local language model boundary

[Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) is a small Apache-2.0 instruction model that ran locally with the installed Transformers stack. Its card claims broad multilingual support but does not specifically establish Assamese financial-language accuracy. In a read-only nine-utterance MPS probe, it classified **6/9** correctly: all three English, two Hindi, and one Assamese. It mislabeled Hindi and Assamese send requests as balance requests and missed an Assamese balance request. Loading took 51.8 s and peak CPU RSS was 2.28 GB, excluding MPS allocations. This small result is insufficient to justify putting it in the live decision path, which remains deterministic. Any later LLM must return a proposed structured interpretation to the same validation and review state machine. It must never call payment actions or infer a bank or recipient on its own. No model has been fine-tuned.
