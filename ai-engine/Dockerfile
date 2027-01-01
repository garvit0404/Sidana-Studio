# Sidana Studio — Python AI Engine Dockerfile (CPU-only ONNX Runtime)
# Model weights (*.onnx) are NOT baked into this image; mount read-only at /app/models.

FROM python:3.12.16-slim-bookworm AS builder
WORKDIR /build

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"

COPY requirements.txt ./
RUN pip install --no-cache-dir --upgrade pip \
 && pip install --no-cache-dir -r requirements.txt

FROM python:3.12.16-slim-bookworm AS runner
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PATH="/opt/venv/bin:${PATH}"
ENV AI_ENV=production
ENV AI_HOST=0.0.0.0
ENV AI_PORT=8001
ENV AI_MODELS_DIR=/app/models

# Minimal OS runtime libraries for OpenCV headless, ONNX Runtime, Pillow, and FAISS CPU
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends \
      libglib2.0-0 \
      libgomp1 \
      libstdc++6 \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid 1001 sidana \
 && useradd --system --uid 1001 --gid sidana --home-dir /app --shell /usr/sbin/nologin sidana

COPY --from=builder /opt/venv /opt/venv
COPY --chown=sidana:sidana app ./app
COPY --chown=sidana:sidana scripts/download_models.py ./scripts/download_models.py

RUN mkdir -p /app/models && chown -R sidana:sidana /app/models

USER sidana
EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=10s --start-period=45s --retries=3 \
  CMD python -c "import json,sys,urllib.request; r=urllib.request.urlopen('http://127.0.0.1:8001/v1/health',timeout=5); d=json.loads(r.read()); sys.exit(0 if d.get('status')=='ready' else 1)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001", "--workers", "1"]
