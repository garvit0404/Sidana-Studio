"""Exact face-by-face diff between Python SFace (38 faces) and AuraFace-v1 (36 faces) on Event E2."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.preprocessing.image_loader import decode_image_bytes
from app.providers.auraface_provider import AuraFaceProvider
from app.providers.sface_provider import SFaceOpenCVProvider


def iou(a: dict, b: dict) -> float:
    x1 = max(a["x"], b["x"])
    y1 = max(a["y"], b["y"])
    x2 = min(a["x"] + a["width"], b["x"] + b["width"])
    y2 = min(a["y"] + a["height"], b["y"] + b["height"])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    if inter <= 0:
        return 0.0
    return inter / max(a["width"] * a["height"] + b["width"] * b["height"] - inter, 1e-6)


def main() -> None:
    manifest = json.loads((ROOT / "benchmarks" / "private_e2_manifest.json").read_text(encoding="utf-8"))
    sface = SFaceOpenCVProvider(ROOT / "models")
    aura = AuraFaceProvider(ROOT / "models", intra_op_threads=2)
    sface.load_models()
    aura.load_models()

    total_s, total_a = 0, 0
    diffs = []
    for item in manifest:
        dec = decode_image_bytes(Path(item["path"]).read_bytes())
        rs = sface.detect_and_embed(dec.bgr, adaptive_tiling=True)
        ra = aura.detect_and_embed(dec.bgr, adaptive_tiling=True)
        fs, fa = rs["faces"], ra["faces"]
        total_s += len(fs)
        total_a += len(fa)
        if len(fs) != len(fa):
            only_s = [f for f in fs if all(iou(f["box"], g["box"]) < 0.25 for g in fa)]
            only_a = [g for g in fa if all(iou(g["box"], f["box"]) < 0.25 for f in fs)]
            entry = {
                "alias": item["alias"],
                "imageSize": f"{dec.width}x{dec.height}",
                "sfaceCount": len(fs),
                "auraCount": len(fa),
                "onlyInSFace": [
                    {
                        "box": f["box"],
                        "conf": f["confidence"],
                        "yawRatio": f["yawRatio"],
                        "source": f["source"],
                    }
                    for f in only_s
                ],
                "onlyInAuraFace": [
                    {
                        "box": g["box"],
                        "conf": g["confidence"],
                        "yawRatio": g["yawRatio"],
                        "source": g["source"],
                    }
                    for g in only_a
                ],
            }
            diffs.append(entry)
            print(json.dumps(entry))

    # Also compute AuraFace score distribution across all 36 faces (non-self photo pairs)
    # to check genuine/impostor separation independently of SFace!
    print(json.dumps({"totalSFace": total_s, "totalAuraFace": total_a, "diffPhotos": len(diffs)}))
    (ROOT / "benchmarks" / "sface_vs_auraface_face_diff.json").write_text(
        json.dumps({"totalSFace": total_s, "totalAuraFace": total_a, "diffs": diffs}, indent=2),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
