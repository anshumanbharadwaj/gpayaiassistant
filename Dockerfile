FROM node:22-bookworm-slim

# System dependencies for Python 3.11 venv, PyTorch/ONNX CPU runtime, and health checks
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-venv \
    python3-pip \
    libgomp1 \
    ca-certificates \
    curl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Create the virtual environment at /app/.venv so server.mjs finds it automatically
COPY speech/requirements.txt ./speech/requirements.txt
RUN python3 -m venv /app/.venv \
  && /app/.venv/bin/python -m pip install --no-cache-dir --upgrade pip \
  && /app/.venv/bin/python -m pip install --no-cache-dir \
       --index-url https://download.pytorch.org/whl/cpu \
       "torch>=2.5,<3" \
  && /app/.venv/bin/python -m pip install --no-cache-dir \
       --extra-index-url https://download.pytorch.org/whl/cpu \
       -r ./speech/requirements.txt

# Copy runtime application files (server.mjs uses Node built-ins; public/assets/voice-orb.js is prebuilt)
COPY package.json server.mjs ./
COPY core ./core
COPY public ./public
COPY speech ./speech

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    MUNSHI_TTS_PROVIDER=local \
    MUNSHI_STT_PROVIDER=local \
    MUNSHI_TTS_DEVICE=cpu \
    HF_HOME=/app/.cache/hf

# Bake the ~0.9 GB speech weights into the image by default to avoid cold-start timeouts.
# Pass --build-arg PRELOAD_MODELS=false to build a smaller image that downloads models lazily.
ARG PRELOAD_MODELS=true
ARG PRELOAD_LANGS=as,hi,en
RUN mkdir -p /app/.cache/hf \
  && if [ "$PRELOAD_MODELS" = "true" ]; then \
       PRELOAD_LANGS="$PRELOAD_LANGS" /app/.venv/bin/python speech/preload_models.py; \
     fi \
  && chown -R node:node /app

# Run as uid 1000 (compatible with Cloud Run, Render, Fly.io, and Hugging Face Spaces)
USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/healthz" || exit 1

CMD ["node", "server.mjs"]
