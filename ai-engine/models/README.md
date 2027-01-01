# AI Model Weights Manifest

Model weights (`*.onnx`) are **never** committed to Git. Install them reproducibly via:

```bash
cd ai-engine
.venv/bin/python scripts/download_models.py --auraface
```

## Active Model Version: `fal-auraface-v1-scrfd10g-glintr100-512d`

| File | Directory | Size (bytes) | SHA-256 | Embedding Dim | License / Provenance |
|---|---|---:|---|---:|---|
| `scrfd_10g_bnkps.onnx` | `models/auraface/` | `16,923,827` | `5838f7fe053675b1c7a08b633df49e7af5495cee0493c7dcf6697200b85b5b91` | Detector | Bundled in `fal/AuraFace-v1` (Apache-2.0 repo card). **No separate detector provenance statement in README — confirm with `fal` / legal review before commercial production launch.** |
| `glintr100.onnx` | `models/auraface/` | `260,694,151` | `a7933ea5330113b01c9b60351d8f4c33003f145d8470ac5f0e52ee2effe25c60` | `512-d` | **Apache-2.0** (`fal/AuraFace-v1`, trained on commercially and publicly available datasets; no itemized dataset list published). |

## Source
- Hugging Face repository: `https://huggingface.co/fal/AuraFace-v1`
- Non-commercial InsightFace `buffalo_l` / `antelopev2` weights are intentionally excluded.

## Verification Behavior
- Missing or corrupted weights cause `/v1/health` to report `status: "unready"` and authenticated inference calls to fail closed with HTTP `503`.
- Weights are **never** auto-downloaded at application startup.
