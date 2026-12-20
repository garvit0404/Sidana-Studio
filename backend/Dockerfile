# OPTIONAL: Retained for containerized deployments only. Docker is NOT required for native execution.
# Production Dockerfile for Sidana Studios Backend
FROM node:20-slim AS base

# Install system dependencies for node-canvas and sharp image processing
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libcairo2-dev \
    libpango1.0-dev \
    libjpeg-dev \
    libgif-dev \
    librsvg2-dev \
    python3 \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci --only=production

# Copy source code and models
COPY src ./src

# Create private storage directories
RUN mkdir -p uploads/originals uploads/previews uploads/thumbnails uploads/temp \
    && chmod -R 750 uploads

ENV NODE_ENV=production
ENV PORT=5000

EXPOSE 5000

# Health check endpoint
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:5000/api/health || exit 1

CMD ["node", "src/index.js"]
