# Sidana Studios — Python AI Engine

Dedicated internal FastAPI computer vision service for high-accuracy wedding face detection, alignment, quality validation, multi-frame selfie aggregation, and event-scoped vector matching.

- **Security:** Binds to `127.0.0.1:8001` only, requires `X-Internal-AI-Key` (constant-time HMAC compare), validates magic bytes + pixel limits, never exposes raw embeddings to browsers, never accepts arbitrary filesystem paths or external URLs.
- **Commercial licensing:**
  - `auraface`: `fal/AuraFace-v1` (Apache-2.0, `scrfd_10g_bnkps.onnx` + `glintr100.onnx`, 512-d)
  - `sface`: OpenCV Zoo YuNet (MIT) + SFace (Apache-2.0, 128-d reference)
  - Non-commercial InsightFace `buffalo_l` / `antelopev2` weights are intentionally excluded.

## Quick Start (Windows PowerShell)
```powershell
cd "D:\Sidana Studio\ai-engine"
uv venv --python 3.12 .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
.venv\Scripts\python.exe scripts/download_models.py --auraface
Copy-Item .env.example .env  # set strong AI_INTERNAL_API_KEY
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```
