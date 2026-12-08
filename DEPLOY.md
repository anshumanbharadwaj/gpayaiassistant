# Deploying Munshi Voice Demo (Sarvam AI)

This lightweight **Node.js 22-only** container (~50 MB RAM, fast builds) uses **Sarvam AI** for:
- **Speech-to-Text (STT)**: `saaras:v4` (Assamese `as-IN`, Hindi `hi-IN`, Indian English `en-IN`)
- **Text-to-Speech (TTS)**: `bulbul:v4-flash` (with automatic `as-IN` → `bn-IN` fallback if a Bulbul model does not expose `as-IN`)
- **Intent & Chat Understanding (LLM)**: `sarvam-105b-conversations` via `/v2/chat/completions` (strictly constrained to propose slots/intents or a brief clarification reply; all banking & payment safeguards remain enforced deterministically by `core/banking.mjs`)

## Required environment variables

| Variable | Description |
| --- | --- |
| `SARVAM_API_KEY` | Your Sarvam AI API subscription key |
| `DEMO_PASSWORD` | Strong password required whenever `HOST` is not `127.0.0.1` (HTTP Basic Auth username: `tester`) |

Optional overrides: `SARVAM_TTS_MODEL` (default `bulbul:v4-flash`, or `bulbul:v3`), `SARVAM_TTS_SPEAKER`, `SARVAM_STT_MODEL` (default `saaras:v4`), `SARVAM_LLM_MODEL` (default `sarvam-105b-conversations`).

> **Note**: Keep **1 instance** (`max-instances=1`) because simulated banking sessions are stored in server memory. All cloud hosts below provide automatic HTTPS (required by browsers for microphone access) and probe `GET /healthz`.

---

## Option 1: Render (Free Tier via `render.yaml`)

1. In the Render dashboard, choose **New → Blueprint** and connect `anshumanbharadwaj/gpayaiassistant`.
2. Render automatically detects `render.yaml` (`plan: free`).
3. Enter your **`SARVAM_API_KEY`** and a strong **`DEMO_PASSWORD`** when prompted.
4. Click **Apply**. Open your `https://<service>.onrender.com` URL and sign in with username `tester` and your `DEMO_PASSWORD`.

*(Tip: Upgrade to Render `starter` during active participant sessions if you want zero free-tier sleep delays.)*

---

## Option 2: Google Cloud Run (512 MiB)

No local Docker required — Cloud Run builds directly from source.

```sh
cd "/Users/anshumanbharadwaj/Documents/Codex/2026-12-08/ai assistant/outputs/munshi_voice"

gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID

gcloud run deploy munshi-voice-demo \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --port 8080 \
  --cpu 1 \
  --memory 512Mi \
  --timeout 120 \
  --max-instances 1 \
  --set-env-vars "HOST=0.0.0.0,MUNSHI_TTS_PROVIDER=sarvam,MUNSHI_STT_PROVIDER=sarvam,MUNSHI_LLM_PROVIDER=sarvam,SARVAM_API_KEY=REPLACE_WITH_SARVAM_KEY,DEMO_PASSWORD=REPLACE_WITH_STRONG_PASSWORD"
```

For Secret Manager CI/CD, create `munshi-demo-password` and `munshi-sarvam-api-key`, then run `gcloud builds submit --config cloudbuild.yaml .`.

---

## Option 3: Fly.io (256 MB VM via `fly.toml`)

```sh
cd "/Users/anshumanbharadwaj/Documents/Codex/2026-12-08/ai assistant/outputs/munshi_voice"

fly auth login
# Change `app = 'munshi-voice-demo'` in fly.toml to a globally unique name first
fly apps create YOUR_UNIQUE_APP_NAME
fly secrets set SARVAM_API_KEY="REPLACE_WITH_SARVAM_KEY" DEMO_PASSWORD="REPLACE_WITH_STRONG_PASSWORD"
fly deploy
```

---

## Option 4: Hugging Face Spaces (Free Docker Space)

1. Create a **Docker (Blank)** Space on [huggingface.co/new-space](https://huggingface.co/new-space).
2. In **Settings → Variables and secrets**, add:
   - Secret `SARVAM_API_KEY`
   - Secret `DEMO_PASSWORD`
   - Variable `PORT` = `7860`
3. Add the Space YAML header to the top of `README.md` (`sdk: docker`, `app_port: 7860`), push, and open the direct `https://<user>-<space>.hf.space` URL.

---

## Option 5: Local Node or Docker Compose

```sh
# Local Node (no Docker needed):
cp .env.example .env
# Add SARVAM_API_KEY to .env
npm start
# Open http://127.0.0.1:3000

# Or local Docker:
SARVAM_API_KEY="REPLACE_WITH_SARVAM_KEY" DEMO_PASSWORD="REPLACE_WITH_STRONG_PASSWORD" docker compose up --build
```
