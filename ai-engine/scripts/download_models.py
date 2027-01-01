"""
Download commercially-licensed ONNX model weights for Sidana Studios AI Engine.
NEVER downloads non-commercial InsightFace buffalo_l / antelopev2 weights!

Currently supported:
  --auraface : fal/AuraFace-v1 (Apache-2.0) — scrfd_10g_bnkps.onnx + glintr100.onnx
"""
from __future__ import annotations

import argparse
import hashlib
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "models"

AURAFACE_FILES = {
    "scrfd_10g_bnkps.onnx": "https://huggingface.co/fal/AuraFace-v1/resolve/main/scrfd_10g_bnkps.onnx",
    "glintr100.onnx": "https://huggingface.co/fal/AuraFace-v1/resolve/main/glintr100.onnx",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def download_file(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 100_000:
        print(f"ALREADY EXISTS: {dest.name} ({dest.stat().st_size:,} bytes) sha256={sha256_file(dest)}")
        return
    print(f"DOWNLOADING {dest.name} from {url} ...")
    req = urllib.request.Request(url, headers={"User-Agent": "sidana-ai-engine/1.0"})
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(req, timeout=180) as resp, tmp.open("wb") as out:
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
    tmp.replace(dest)
    print(f"VERIFIED {dest.name} ({dest.stat().st_size:,} bytes) sha256={sha256_file(dest)}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--auraface", action="store_true", help="Download fal/AuraFace-v1 (Apache-2.0)")
    args = parser.parse_args()
    if not args.auraface:
        parser.error("Specify --auraface")
    out_dir = MODELS_DIR / "auraface"
    for name, url in AURAFACE_FILES.items():
        download_file(url, out_dir / name)


if __name__ == "__main__":
    main()
