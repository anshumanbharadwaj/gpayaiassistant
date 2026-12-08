# Verification report — 8 December 2026

All accounts, contacts, payments, and research utterances in these tests are fictional. The measured machine was a MacBook Air M4 with 16 GB unified memory. Commands used: `npm test`, `npm run evaluate`, `python3 tests/http_smoke.py <sample-folder>`, `python3 tests/roundtrip.py`, and `python3 tests/llm_probe.py`. The last two are exploratory probes. Saved sample WAV files are in `samples/`.

## Speech recognition accuracy

The three local STT models transcribed generated sample audio in all three languages. A six-utterance **synthetic TTS→ASR** probe had 3 word errors in 29 whitespace-delimited reference words: **10.3% WER** (Assamese 1/10, Hindi 1/10, English 1/9). This is not a human-speech benchmark. The errors included Assamese and Hindi variants of “balance” and an English pronunciation of “Ananya” heard as “Aani”. Safe balance variants were added to intent parsing; uncertain recipient names still require explicit clarification. No controlled participant microphone recordings were available to estimate real-world WER.

## Intent and slot extraction

The held-out synthetic evaluation has 34 utterances. Before any fine-tuning, the deterministic baseline scored **32/34 intent (94.1%)**, **8/8 amount**, **8/8 recipient**, **4/4 bank**, and **3/3 correction-field** exact matches. These small, authored examples are a development check, not a population accuracy claim. The two remaining intent errors are “Say it again” and “इसे रद्द करो”; the UI still offers a Repeat button and End button. The read-only Qwen3-0.6B probe scored 6/9 intent and was not integrated. No model was fine-tuned.

## Response latency

With all models already cached, a persistent worker produced the following **warm MPS/CPU inference** results for short example prompts (model time, not microphone or network time):

| Language | Local TTS on MPS | Local STT on ONNX | Live HTTP TTS / STT |
| --- | ---: | ---: | ---: |
| Assamese | 149 ms | 147 ms | 1,666 / 526 ms |
| Hindi | 165 ms | 171 ms | 1,369 / 941 ms |
| English | 160 ms | 117 ms | 769 / 55 ms |

The HTTP figures include model loading for the first request, worker IPC, WAV transfer, and server work. Cold model load was several seconds: in the MPS run the first Assamese TTS request took 8.45 s. Real microphone-to-response latency in noisy rooms has not been measured.

## Task completion

The deterministic evaluation completed **4/4 scripted tasks**: balance navigation, transaction history, QR scanner opening, and a simulated payment through review and verification. The live HTTP integration test completed the same four server paths. In the browser, the preserved visual screen rendered an Assamese payment question, masked balances before verification, a separate verification screen, and revealed fictional balances only after its button was pressed. Participant task-completion rates remain unmeasured.

## Error recovery

Unknown requests stay in conversation and ask a clarifying question. Ambiguous contacts remain unset; invalid or uncertain amounts are rejected. Cancellation clears the draft. Microphone capture has a stop control, automatic pause detection, and a bounded length for each utterance. It resumes after playback and waits through silence between turns. If speech fails, text and touch remain available; browser TTS is attempted only for an installed voice matching the selected language. These controls were code-reviewed and some paths were exercised in the browser; hands-free use with participants, network outages, and model corruption were not tested in a live session.

## Memory consumption

The persistent worker reached **1.36 GB peak CPU resident memory** after loading all three TTS and all three STT models in the MPS run. A CPU-only run reached **1.95 GB**. MPS GPU allocation is not included in these RSS figures. The isolated Python environment occupied about 1.0 GB, and the six speech model caches about 0.9 GB. Qwen3-0.6B separately reached 2.28 GB CPU RSS in its read-only probe.

## Voice naturalness

Local WAV output was generated in all three languages; the browser audio path was exercised during interface testing. **Naturalness, accent fit, warmth, and intelligibility to adults 60+ have not been rated by human listeners.** The three [sample clips](samples/) support a listening study. The local voices do not reproduce the ElevenLabs custom voices.

## Interface synchronisation

The browser renders the server state before starting its corresponding spoken response. Clicking the mic cancels playback. Browser inspection confirmed the Assamese prompt and banking screens followed the state transitions. The microphone automatically entered its listening state after the spoken prompt. No frame-level audio/UI synchronization measurement or accessibility study with participants has been completed.

## Financial safeguards

Eight automated state-machine tests passed. The live HTTP test confirmed hidden balances, explicit review, separate simulated verification, one fictional transaction per successful payment, and no second transaction on repeated verification. `core/banking.mjs` enforces version invalidation when details change, explicit account choice, and no voice-authorized payment. It has no real payment, biometric, PIN, OTP, or credential integration.

## Continuous listening and contacts follow-up

The browser opened the microphone from one tap on Voice. A typed “show contacts” opened the seven demo recipients. Choosing Rahul displayed his confirmation and listening resumed after each spoken prompt without a mic tap. Ending the conversation returned to the home screen. The regression suite now has ten tests, including simulated microphone frames across 30 seconds of silence and two speech turns, plus contact navigation and draft preservation. Physical speech recognition for a live speaker was not measured in this check.

## Remaining usability work

Controlled microphone recordings in Assamese, Hindi, and Indian English; rural/noisy-room WER; code-switching accuracy; older-adult voice naturalness ratings; timeout tolerance; and end-to-end task completion with participants are still required before claiming usability or accuracy for the intended population. The supplied native banking screen labels remain English to preserve the prototype and should be tested for comprehension.
