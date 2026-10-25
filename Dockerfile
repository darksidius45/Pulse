# syntax=docker/dockerfile:1
# Образ Pulse: сервер, собранный фронтенд и модель настроения внутри.
# Модель скачивается с Hugging Face при сборке, в репозитории её нет.

ARG NODE_IMAGE=node:22-bookworm-slim

# ---------- Все зависимости (нужны для сборки фронтенда) ----------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---------- Сборка фронтенда ----------
FROM deps AS build
COPY index.html vite.config.ts tsconfig.json ./
COPY web ./web
COPY shared ./shared
RUN npm run build

# ---------- Модель эмбеддингов ----------
# Отдельный слой: пересобирается, только если сменили модель или зеркало.
FROM deps AS model
ARG PULSE_SENTIMENT_MODEL=Xenova/multilingual-e5-small
ARG PULSE_MODELS_HOST=https://huggingface.co/
ENV PULSE_SENTIMENT_MODEL=${PULSE_SENTIMENT_MODEL} \
    PULSE_MODELS_HOST=${PULSE_MODELS_HOST} \
    PULSE_MODELS_DIR=/app/models
COPY server/sentiment/model.ts ./server/sentiment/model.ts
COPY scripts/download-model.ts ./scripts/download-model.ts
RUN npx tsx scripts/download-model.ts

# ---------- Итоговый образ ----------
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ARG PULSE_SENTIMENT_MODEL=Xenova/multilingual-e5-small
ENV NODE_ENV=production \
    PORT=3000 \
    PULSE_DB=/app/data/pulse.db \
    PULSE_MODELS_DIR=/app/models \
    PULSE_MODELS_OFFLINE=1 \
    PULSE_SENTIMENT_MODEL=${PULSE_SENTIMENT_MODEL} \
    PULSE_LAN_DETECT=0

COPY package.json package-lock.json ./
# onnxruntime-node везёт бинарники под все ОС и архитектуры (~260 МБ) — оставляем только Linux текущей архитектуры.
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force \
 && for d in node_modules/onnxruntime-node/bin/napi-v*; do \
      rm -rf "$d/darwin" "$d/win32"; \
      find "$d/linux" -mindepth 1 -maxdepth 1 ! -name "$(node -p process.arch)" -exec rm -rf {} +; \
    done

COPY --from=model /app/models ./models
COPY --from=build /app/dist ./dist
COPY shared ./shared
COPY server ./server

RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
VOLUME /app/data
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "--disable-warning=ExperimentalWarning", "--import", "tsx", "server/index.ts"]
