# Deploying Munshi Voice Demo

This container packages the Node.js 22 HTTP server together with the Python 3.11 local speech worker (Meta MMS VITS TTS + AI4Bharat IndicConformer / NeMo ONNX STT for Assamese, Hindi, and English).

## Important notes before deploying

- **Authentication**: When `HOST` is not `127.0.0.1`, `server.mjs` requires `DEMO_PASSWORD` and protects the app with HTTP Basic Auth.
  - **Username**: `tester`
  - **Password**: the value you set for `DEMO_PASSWORD`
- **HTTPS required for microphone**: Browsers block `getUserMedia` on non-localhost HTTP pages. All cloud platforms below serve the app over HTTPS automatically.
- **Memory & single instance**: Loading all three TTS and three STT models peaks at ~1.95 GB CPU RAM, so allocate **4 GB RAM** (2 vCPU recommended). Because simulated banking sessions are held in server memory, keep **1 instance** (`max-instances=1`).
- **Preloaded models**: `Dockerfile` bakes the ~0.9 GB speech weights into the image by default (`PRELOAD_MODELS=true`) to prevent cold-start timeouts. Pass `--build-arg PRELOAD_MODELS=false` if you want a smaller image with lazy first-request downloads.
- **Health check**: `GET /healthz` returns `200 {"ok":true}` without authentication for cloud load-balancer probes.

---

## Option 1: Google Cloud Run (recommended for GCP)

Cloud Run builds the `Dockerfile` remotely with Cloud Build (no local Docker needed).

```sh
cd "/Users/anshumanbharadwaj/Documents/Codex/2026-12-08/ai assistant/outputs/munshi_voice"

gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID

gcloud run deploy munshi-voice-demo \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --port 8080 \
  --cpu 2 \
  --memory 4Gi \
  --timeout 300 \
  --concurrency 10 \
  --max-instances 1 \
  --set-env-vars "HOST=0.0.0.0,MUNSHI_TTS_PROVIDER=local,MUNSHI_STT_PROVIDER=local,MUNSHI_TTS_DEVICE=cpu,DEMO_PASSWORD=REPLACE_WITH_STRONG_PASSWORD"
```

For CI/CD with Secret Manager instead of a plain env var, create the secret `munshi-demo-password` and Artifact Registry repo `munshi-voice`, then run `gcloud builds submit --config cloudbuild.yaml .`.

---

## Option 2: Hugging Face Spaces (free 16 GB RAM CPU Docker Space)

Hugging Face Spaces provides a free 16 GB RAM / 2 vCPU container with automatic HTTPS — well suited for PyTorch + ONNX speech demos.

1. Create a new Space on [huggingface.co/new-space](https://huggingface.co/new-space):
   - **SDK**: `Docker` (Blank template)
   - **Hardware**: `CPU basic · 2 vCPU · 16 GB` (free)
   - **Visibility**: `Private` or `Public`
2. In the Space's **Settings → Variables and secrets**:
   - Add **Secret**: `DEMO_PASSWORD` = `<strong password>`
   - Add **Variable**: `PORT` = `7860`
3. Clone the Space repo, copy this folder's files into it (excluding `.venv`, `.cache`, `node_modules`), and add this YAML header to the top of the Space's `README.md`:
   ```yaml
   ---
   title: Munshi Voice Demo
   sdk: docker
   app_port: 7860
   ---
   ```
4. Push to Hugging Face with `git push`.
5. Open the **direct Space URL** (`https://<your-username>-<space-name>.hf.space`) rather than the embedded hub iframe so HTTP Basic Auth (`tester` / `DEMO_PASSWORD`) and browser microphone permissions work cleanly.

---

## Option 3: Render (using `render.yaml`)

1. Push the `munshi_voice` folder to a GitHub or GitLab repository.
2. In the Render dashboard, choose **New → Blueprint** and select the repo (`render.yaml` is detected automatically).
3. Enter a strong value when prompted for `DEMO_PASSWORD`.
4. Deploy. Render checks `/healthz` and serves the app over HTTPS.

---

## Option 4: Fly.io (using `fly.toml`)

```sh
cd "/Users/anshumanbharadwaj/Documents/Codex/2026-12-08/ai assistant/outputs/munshi_voice"

fly auth login
# Change `app = 'munshi-voice-demo'` in fly.toml to a globally unique name first
fly apps create YOUR_UNIQUE_APP_NAME
fly secrets set DEMO_PASSWORD="REPLACE_WITH_STRONG_PASSWORD"
fly deploy
```

> Tip: During active participant sessions, set `min_machines_running = 1` in `fly.toml` (or run `fly scale count 1`) so in-memory demo sessions do not reset between turns.

---

## Option 5: Local Docker / Self-hosted VPS

```sh
cd "/Users/anshumanbharadwaj/Documents/Codex/2026-12-08/ai assistant/outputs/munshi_voice"

DEMO_PASSWORD="REPLACE_WITH_STRONG_PASSWORD" docker compose up --build
```

Then open `http://localhost:8080` and sign in with username `tester` and your `DEMO_PASSWORD`. Put Caddy, Nginx, or Cloudflare Tunnel in front for HTTPS if accessing from another device.
