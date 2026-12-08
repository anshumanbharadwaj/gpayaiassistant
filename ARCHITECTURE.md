# Architecture and source inspection

## Supplied prototype, inspected before edits

The supplied `munshi_voice` folder contained seven visible files: `public/index.html`, `server.mjs`, `package.json`, `README.md`, `.env.example`, `.gitignore`, and `.DS_Store`. The HTML file held all CSS, the icon paths, embedded bank logos, native screen templates, a rule-based parser, state variables, ElevenLabs recording/playback code, and click handlers. The Node server served that HTML and proxied ElevenLabs text-to-speech and speech-to-text. There was no local speech stack, independent state machine, evaluation corpus, or automated test suite. The attachment's README described how its earlier cloud-only prototype worked; it did not set requirements for this implementation.

## Implemented data path

```text
Microphone → Web Audio PCM capture and energy VAD → 16-bit WAV → local STT worker
→ deterministic intent/slot parser → server-side banking state machine
→ validated screen state and response → unchanged screen templates
→ local TTS worker → browser audio playback
```

The browser and server components are independently replaceable:

| Component | File | Responsibility |
| --- | --- | --- |
| Existing visual interface | `public/index.html` | Preserved CSS, SVG paths, embedded logos, screen templates, touch controls |
| Microphone and end of turn | `public/lib/microphone.mjs`, `pcm-processor.js` | Single microphone stream per voice session, adaptive RMS detection, automatic turn segmentation, WAV encoding |
| Speech playback | `public/lib/speech.mjs` | Audio request, cancellation, language-specific browser fallback |
| Local speech models | `speech/worker.py`, `speech/local.mjs` | Lazy model loading, one persistent worker, model inference, timing and memory metadata |
| Optional cloud speech | `speech/elevenlabs.mjs` | Future provider with server-side key only |
| Intent and slots | `core/intent.mjs` | Structured multilingual extraction; ambiguous recipients remain unset |
| Financial state | `core/banking.mjs` | Server-owned simulated accounts, review versions, verification, idempotency |
| HTTP boundary | `server.mjs` | Session cookie, bounded requests, origin restriction, speech endpoints |

Only allowlisted frontend assets are served. `core/` and simulated balances are not exposed as static files. The original HTML's initial account balances were replaced with `null`; the actual fictional values are on the server and appear in API responses only after balance verification.

## Payment invariants

The state machine requires contact confirmation, amount, and explicit bank selection. A spoken confirmation opens review; it cannot tap **Pay**. The **Pay** action is accepted only from a current, valid review version and opens simulated verification. Changing a detail invalidates that version. The verification action is accepted only from the matching payment authorization state. A consumed payment key and screen transition prevent duplicate execution. The server records the fictional transaction only after all gates pass; failure never creates a success record. Balance values are returned only for a verified balance screen.

## Interaction design

The assistant speaks one question at a time, after the corresponding screen has rendered. A single tap opens a microphone stream for the conversation. Capture pauses during transcription and playback, then automatically resumes. Silence between turns keeps the session open. The Stop microphone and End controls release the stream, as does leaving the voice screen. The contact command opens the fictional recipient list and retains any amount already entered. The user can repeat, correct, cancel, or answer with buttons or typing. A local language selection is retained in browser storage. The native banking UI remains in its original English presentation, while assistant prompts have Assamese and Hindi translations where supplied by the prototype. This is a deliberate usability-study limitation to validate with older Assamese participants.
