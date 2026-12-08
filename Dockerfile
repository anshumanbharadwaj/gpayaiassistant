FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY ui ./ui
COPY scripts ./scripts
RUN npm run build:vad

FROM node:22-alpine

WORKDIR /app

# server.mjs uses Node 22 built-ins only; browser bundles and Silero VAD assets come from builder
COPY package.json server.mjs ./
COPY core ./core
COPY public ./public
COPY --from=builder /app/public/assets/vad ./public/assets/vad
COPY speech/sarvam.mjs speech/elevenlabs.mjs speech/local.mjs ./speech/

RUN chown -R node:node /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    MUNSHI_TTS_PROVIDER=sarvam \
    MUNSHI_STT_PROVIDER=sarvam \
    MUNSHI_LLM_PROVIDER=sarvam

# Run as uid 1000 (compatible with Cloud Run, Render, Fly.io, and Hugging Face Spaces)
USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
