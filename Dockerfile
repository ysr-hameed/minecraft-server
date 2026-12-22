FROM node:22-bookworm-slim
ENV NODE_ENV=production MC_PANEL_PORT=5000 MC_SERVER_DIR=/data/bedrock_server MC_BACKUP_DIR=/data/backups MC_RUNTIME_DIR=/data/runtime MC_UPLOAD_DIR=/data/uploads MC_LOG_DIR=/data/logs
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl zip unzip libcurl4 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --omit=dev --omit=optional --no-audit --no-fund
COPY . .
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 5000/tcp 19132/tcp 19132/udp 19133/udp
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD node -e "fetch('http://127.0.0.1:5000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
