# Sidana Studio — Backend API & Standalone Worker Dockerfile
# Single shared image used by BOTH `sidana-backend` (src/index.js) and `sidana-worker` (src/worker.js).

FROM node:22.24.0-bookworm-slim AS deps
WORKDIR /app

# Native build toolchain for sharp / canvas (legacy rollback) / onnxruntime-node
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 \
      make \
      g++ \
      pkg-config \
      libcairo2-dev \
      libpango1.0-dev \
      libjpeg62-turbo-dev \
      libgif-dev \
      librsvg2-dev \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22.24.0-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=5000

# Runtime shared libraries only (no compilers or dev headers in final image)
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends \
      libcairo2 \
      libpango-1.0-0 \
      libpangocairo-1.0-0 \
      libjpeg62-turbo \
      libgif7 \
      librsvg2-2 \
      libgomp1 \
      libstdc++6 \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/lib/node_modules/corepack /usr/local/bin/corepack

RUN groupadd --system --gid 1001 sidana \
 && useradd --system --uid 1001 --gid sidana --home-dir /app --shell /usr/sbin/nologin sidana

COPY --from=deps --chown=sidana:sidana /app/node_modules ./node_modules
COPY --chown=sidana:sidana package.json package-lock.json ./
COPY --chown=sidana:sidana src ./src
COPY --chown=sidana:sidana scripts/createAdmin.js ./scripts/createAdmin.js

RUN mkdir -p /app/uploads/originals /app/uploads/thumbnails /app/uploads/previews /app/uploads/faces /app/uploads/temp /app/uploads/exports /app/logs \
 && chown -R sidana:sidana /app/uploads /app/logs \
 && chmod 700 /app/uploads /app/logs

USER sidana
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/api/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# API server default; worker service overrides CMD to ["node", "src/worker.js"]
CMD ["node", "src/index.js"]
