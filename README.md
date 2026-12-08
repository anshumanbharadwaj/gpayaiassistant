# Munshi voice-first banking research demo

This is a local, **simulated** banking application for usability research. It keeps the supplied Google Pay-inspired HTML screens, icons, colours, typography, layout, and banking paths. The assistant navigates; the participant decides. No real account, payment, PIN, OTP, password, or biometric service is connected.

## Run locally

Requires Node.js 22+, Python 3.11+, and about 3 GB of free disk space for the Python environment and lazily downloaded speech weights. Tested on a MacBook Air M4 with 16 GB memory.

```sh
cd outputs/munshi_voice
sh setup-local.sh
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). After setup, `npm start` is the only development command. The first spoken request in each language downloads its local model into `.cache/hf`; later requests work offline. Type or tap if microphone access is unavailable. Run `npm test` and `npm run evaluate` for the deterministic banking engine and synthetic held-out evaluation.

## Use the prototype

The four solid-color bars react to the microphone and show the current voice phase. The browser bundle is included. To rebuild the visual after editing its source, run `npm ci` and `npm run build`.

Tap **Voice** once and allow microphone access if the browser asks. The assistant uses your saved language, or English the first time. You can switch languages in the voice screen. When you see **Listening to you…**, speak and pause when you finish. Listening resumes after each reply and stays available through silence. Tap **Stop microphone** or **End** to stop, or leave voice help.

Say **“Show contacts”**, **“मेरे संपर्क दिखाओ”**, or **“যোগাযোগৰ তালিকা দেখুৱাওক”** to open the demo contact list. Say a name or tap a contact, then confirm the recipient. You can also start with **“Send ₹500 to Rahul”**. The app uses its fictional contacts and requires an explicit review, a Pay tap, and a separate simulated face verification. Checking a balance requires its own simulated verification. For the QR flow, use **Use sample QR**.

If the app reports that microphone access is blocked, allow microphone access for this page and browser, then tap **Start voice**. You can type or select a contact while resolving the microphone permission. Expand **Type instead** to see the last words the recognizer returned and type a correction.

Try these fictional examples:

- Assamese: `মোৰ ছোৱালীলৈ পাঁচশ টকা পঠিয়াব লাগে`
- Hindi: `अनन्या को पाँच सौ रुपये भेजना है`
- English: `Check my balance`, `Show transaction history`, or `Open the QR scanner`

All sample accounts and contacts are fictional. Use fictional information only in participant sessions.

### Leave visual feedback

Run `npm ci` once in the project folder and start the localhost preview with `npm run dev`. Click the Agentation toolbar at the bottom right of the desktop browser, pick an element, write a note, then copy the feedback into this chat. [Agentation setup](https://www.agentation.com/install)

## Speech providers

The default TTS provider is local [Meta MMS VITS](https://huggingface.co/facebook/mms-tts), with separate Assamese, Hindi, and English models. The default STT provider uses a compact [AI4Bharat IndicConformer ONNX export](https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx) for Assamese, an [IndicConformer ONNX Hindi model](https://huggingface.co/OpenVoiceOS/ai4bharat-indicconformer-hi-onnx), and a compact English NeMo ONNX model in the same sherpa repository. Models load only when needed. MMS uses MPS where available and falls back to CPU. Browser speech synthesis is used only when the selected language has an installed browser voice. Typed and touch controls remain available after speech failure.

Local voices are **not** copies of the three ElevenLabs custom voices. Their IDs are stored only in the optional ElevenLabs adapter. The value supplied in this chat was rejected by ElevenLabs as an **API key ID**, so no usable cloud credential was saved or enabled. If you later obtain a valid secret key, copy `.env.example` to `.env`, place the key in `ELEVENLABS_API_KEY`, and set `MUNSHI_TTS_PROVIDER=elevenlabs` or `MUNSHI_STT_PROVIDER=elevenlabs`. `.env` is ignored by Git. Cloud STT sends microphone audio to ElevenLabs and should only be enabled with research consent.

## Privacy and deployment

The app binds to `127.0.0.1` by default. Banking state is held in server memory per browser session. The browser receives no unrevealed balance values; audio is not saved by the app. No PIN, OTP, or password is requested. For a restricted remote usability demo, put the server behind HTTPS, set `HOST=0.0.0.0`, and set a unique `DEMO_PASSWORD` in the host's secret environment settings. The prototype uses a global request limit and origin checks; broad public deployment needs stronger participant authentication and abuse controls.

See [ARCHITECTURE.md](ARCHITECTURE.md), [MODEL_EVALUATION.md](MODEL_EVALUATION.md), and [TEST_REPORT.md](TEST_REPORT.md) for the inspection, model decisions, measured results, and limitations. The synthetic examples are in `data/`; actual user-research data has a separate empty boundary in `data/research/`.
