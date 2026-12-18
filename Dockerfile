# Transcode worker (Node + FFmpeg), built from the repo root. Railway uses
# this automatically when the service's Root Directory is empty. If Root
# Directory is set to `backend`, Railway uses backend/Dockerfile instead;
# both build the same worker. It needs no open port.
FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev
COPY backend/ ./
CMD ["node", "worker.js"]
