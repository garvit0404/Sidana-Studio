# AI Model Weights Manifest

Model weights (`*.onnx`) are **never** committed to Git. Install them reproducibly via:

```bash
cd ai-engine
.venv/bin/python scripts/download_models.py --auraface
```

## Active Model Version: `fal-auraface-v1-scrfd10g-glintr100-512d`

| File | Directory | Size (bytes) | SHA-256 | Embedding Dim | License / Provenance |
|---|---|---:|---|---:|---|
| `scrfd_10g_bnkps.onnx` | `models/auraface/` | `16,923,827` | `5838f7fe053675b1c7a08b633df49e7af5495cee0493c7dcf6697200b85b5b91` | Detector | **COMMERCIAL BLOCKER.** Although bundled inside `fal/AuraFace-v1` (Apache-2.0 repo card), this exact SHA-256 is byte-identical to **InsightFace `buffalo_l/det_10g.onnx`** (non-commercial research license only). Do **not** approve for commercial production without written legal clearance or replacement with a commercially licensed detector. |
| `glintr100.onnx` | `models/auraface/` | `260,694,151` | `a7933ea5330113b01c9b60351d8f4c33003f145d8470ac5f0e52ee2effe25c60` | `512-d` | **Apache-2.0** (`fal/AuraFace-v1`, stated to be trained on commercially and publicly available datasets; no itemized dataset list published). |

## Source & Commercial Licensing Status
- Hugging Face repository: `https://huggingface.co/fal/AuraFace-v1`
- InsightFace `buffalo_l` / `antelopev2` weights are non-commercial research only. Because `scrfd_10g_bnkps.onnx` matches `buffalo_l/det_10g.onnx` by SHA-256, it is flagged as an unresolved commercial launch blocker.
- **Candidate MIT-licensed detector alternative (evaluation pending — do NOT auto-replace):** OpenCV Zoo YuNet `face_detection_yunet_2023mar.onnx` (MIT license, already present locally under `backend/src/models/onnx-eval/`). Pair-testing YuNet + `glintr100.onnx` on accuracy, side-profile/group recall, latency, and threshold calibration is required before any replacement.
- Legacy reference weights (not active): OpenCV Zoo SFace `face_recognition_sface_2021dec.onnx` (Apache-2.0) and `face-api.js` weights (MIT).

## Verification Behavior
- Missing or corrupted weights cause `/v1/health` to report `status: "unready"` and authenticated inference calls to fail closed with HTTP `503`.
- Weights are **never** auto-downloaded at application startup.
