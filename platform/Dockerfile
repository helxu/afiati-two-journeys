# منصة عافيتي — صورة تشغيل بلا اعتماديات خارجية.
# Node 24 includes node:sqlite; install the pinned PostgreSQL foundation dependency.
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=9000 \
    DB_PATH=/app/server/data/afiati.sqlite \
    APP_TIMEZONE=Asia/Aden \
    TRUST_PROXY=false

WORKDIR /app

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --chown=node:node server ./server
COPY --chown=node:node web ./web
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node migrations ./migrations

RUN mkdir -p /app/server/data && chown -R node:node /app/server/data

USER node

EXPOSE 9000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:9000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/src/server.js"]
