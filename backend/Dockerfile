# Transcode worker image: Node + FFmpeg. Deploy to any host that runs
# containers (Railway, Render, Fly.io, a VPS). Set DATABASE_URL, JWT_SECRET,
# R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and,
# optionally, ABLY_API_KEY. It needs no open port.
FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
CMD ["node", "worker.js"]
