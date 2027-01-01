# Sidana Studios — Python AI Engine

Dedicated internal FastAPI computer vision service for high-accuracy wedding face detection, alignment, quality validation, multi-frame selfie aggregation, and event-scoped vector matching.

- **Security:** Binds to `127.0.0.1:8001` only, requires `X-Internal-AI-Key` (constant-time HMAC compare), validates magic bytes + pixel limits, never exposes raw embeddings to browsers, never accepts arbitrary filesystem paths or external URLs.
- **Commercial licensing:** See [`models/README.md`](models/README.md) for exact SHA-256 checksums and status.
  - `glintr100.onnx` (`fal/AuraFace-v1`, 512-d): **Apache-2.0**.
  - `scrfd_10g_bnkps.onnx` (active detector): **COMMERCIAL BLOCKER** — SHA-256 matches InsightFace `buffalo_l/det_10g.onnx` (non-commercial research only). Clear legally or evaluate OpenCV Zoo YuNet (`MIT`) before commercial production launch.
  - `sface`: OpenCV Zoo YuNet (MIT) + SFace (Apache-2.0, 128-d reference).

## Quick Start (Windows PowerShell)
```powershell
cd "D:\Sidana Studio\ai-engine"
uv venv --python 3.12 .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
.venv\Scripts\python.exe scripts/download_models.py --auraface
Copy-Item .env.example .env  # set strong AI_INTERNAL_API_KEY
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```
