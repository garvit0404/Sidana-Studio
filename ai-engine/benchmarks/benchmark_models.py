"""
Controlled local benchmark for Sidana Studios Phase 3.3:
1. Event E2 real-photo comparison: Python OpenCV YuNet+SFace (128-d) vs fal/AuraFace-v1 (512-d, Apache-2.0)
   - Measures model init time, per-photo detection/embedding latency, face count, unique group detections
   - Measures peak RSS, CPU%, and P01-P18 intra-event similarity separation
   - NOTE: Selfies S4-S7 are SFace 128-d vectors in MongoDB; they CANNOT be compared against AuraFace 512-d vectors.
     For AuraFace real-selfie accuracy, fresh physical mobile selfies must be enrolled after switching to Python.
2. Vector search scaling benchmark (1,000 / 3,000 / 5,000 / 10,000 photos x avg 2.5 faces/photo, 512-d):
   - Compares NumPy vectorized exact cosine vs FAISS IndexFlatIP (p50 / p95 / p99 + memory)
"""
from __future__ import annotations

import csv
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import psutil

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.matching.vector_search import l2_normalize, search_event_vectors
from app.preprocessing.image_loader import decode_image_bytes
from app.providers.auraface_provider import AuraFaceProvider
from app.providers.sface_provider import SFaceOpenCVProvider


def bench_vector_scaling(dim: int = 512, avg_faces_per_photo: float = 2.5) -> list[dict]:
    rng = np.random.default_rng(42)
    results = []
    for n_photos in (1000, 3000, 5000, 10000):
        n_faces = int(round(n_photos * avg_faces_per_photo))
        mat = rng.standard_normal((n_faces, dim), dtype=np.float32)
        mat /= np.linalg.norm(mat, axis=1, keepdims=True)
        query = l2_normalize(rng.standard_normal(dim, dtype=np.float32)).tolist()
        pids = [f"p{i // 3}" for i in range(n_faces)]
        candidates = [(pids[i], mat[i].tolist()) for i in range(n_faces)]
        # Pre-built raw matrix timing for fair pure-search latency measurement
        q_vec = np.asarray(query, dtype=np.float32)
        np_times = []
        for _ in range(25):
            t0 = time.perf_counter()
            sims = mat @ q_vec
            _ = int(np.sum(sims >= 0.45))
            np_times.append((time.perf_counter() - t0) * 1000.0)

        import faiss  # type: ignore

        t_idx0 = time.perf_counter()
        index = faiss.IndexFlatIP(dim)
        index.add(mat)
        idx_build_ms = (time.perf_counter() - t_idx0) * 1000.0

        fa_times = []
        q_2d = q_vec.reshape(1, -1)
        for _ in range(25):
            t0 = time.perf_counter()
            sims_f, _ = index.search(q_2d, 50)
            _ = int(np.sum(sims_f >= 0.45))
            fa_times.append((time.perf_counter() - t0) * 1000.0)

        vec_mem_mb = round((n_faces * dim * 4) / (1024 * 1024), 2)
        results.append(
            {
                "photos": n_photos,
                "faces": n_faces,
                "dim": dim,
                "vectorMemoryMB": vec_mem_mb,
                "numpy_p50_ms": round(float(np.percentile(np_times, 50)), 3),
                "numpy_p95_ms": round(float(np.percentile(np_times, 95)), 3),
                "numpy_p99_ms": round(float(np.percentile(np_times, 99)), 3),
                "faiss_build_ms": round(idx_build_ms, 2),
                "faiss_p50_ms": round(float(np.percentile(fa_times, 50)), 3),
                "faiss_p95_ms": round(float(np.percentile(fa_times, 95)), 3),
                "faiss_p99_ms": round(float(np.percentile(fa_times, 99)), 3),
            }
        )
        del candidates, mat, index
    return results


def bench_models_on_manifest(manifest_path: Path, out_dir: Path) -> list[dict]:
    items = json.loads(manifest_path.read_text(encoding="utf-8"))
    proc = psutil.Process(os.getpid())
    summary = []
    per_photo_rows = []

    for label, prov, tiling in [
        ("py_sface_global640", SFaceOpenCVProvider(ROOT / "models"), False),
        ("py_sface_adaptive", SFaceOpenCVProvider(ROOT / "models"), True),
        ("py_auraface_global640", AuraFaceProvider(ROOT / "models", intra_op_threads=2), False),
        ("py_auraface_adaptive", AuraFaceProvider(ROOT / "models", intra_op_threads=2), True),
    ]:
        if not prov.is_available():
            summary.append({"config": label, "status": "UNAVAILABLE"})
            continue
        load_meta = prov.load_models()
        times = []
        total_faces = 0
        p04_faces = 0
        p06_faces = 0
        p06_min_conf = 0.0
        peak_rss = proc.memory_info().rss / (1024 * 1024)
        # Keep representative cross-photo probe (largest face in P15 = clear portrait of Person A)
        p15_emb = None
        photo_embs: dict[str, list[np.ndarray]] = {}

        for item in items:
            raw = Path(item["path"]).read_bytes()
            dec = decode_image_bytes(raw)
            res = prov.detect_and_embed(dec.bgr, adaptive_tiling=tiling)
            times.append(res["timings"]["totalMs"])
            fc = len(res["faces"])
            total_faces += fc
            if item["alias"] == "P04":
                p04_faces = fc
            if item["alias"] == "P06":
                p06_faces = fc
                if fc:
                    p06_min_conf = min(f["confidence"] for f in res["faces"])
            embs = [np.asarray(f["embedding"], dtype=np.float32) for f in res["faces"]]
            photo_embs[item["alias"]] = embs
            if item["alias"] == "P15" and embs:
                # Clear single-person portrait of Person A (reference proxy across identical images)
                p15_emb = embs[0]
            rss = proc.memory_info().rss / (1024 * 1024)
            if rss > peak_rss:
                peak_rss = rss

        # Cross-photo proxy separation vs P15 (clear Person A portrait; strictly NOT a substitute for fresh mobile selfie!)
        a_scores = []
        b_scores = []
        for item in items:
            alias = item["alias"]
            embs = photo_embs.get(alias, [])
            best = max((float(np.dot(p15_emb, e)) for e in embs), default=-1.0) if p15_emb is not None else -1.0
            is_b = alias in ("P01", "P02", "P03")
            if alias != "P15":
                if is_b:
                    b_scores.append(best)
                else:
                    a_scores.append(best)
            per_photo_rows.append(
                {
                    "config": label,
                    "provider": prov.id,
                    "model_version": prov.model_version,
                    "dim": prov.embedding_dim,
                    "alias": alias,
                    "gt_provisional": "B_provisional" if is_b else "A_provisional",
                    "faces_detected": len(embs),
                    "p15_proxy_cos_sim": round(best, 4),
                    "license": prov.license_info,
                }
            )

        a_min = min(a_scores) if a_scores else 0.0
        b_max = max(b_scores) if b_scores else 0.0
        row = {
            "config": label,
            "status": "BENCHMARKED",
            "provider": prov.id,
            "dim": prov.embedding_dim,
            "load_ms": load_meta.get("loadMs", 0),
            "avg_ms_per_photo": round(float(np.mean(times)), 1),
            "p95_ms_per_photo": round(float(np.percentile(times, 95)), 1),
            "total_faces_18": total_faces,
            "P04_faces": p04_faces,
            "P06_faces": p06_faces,
            "P06_min_conf": round(p06_min_conf, 3),
            "P15_proxy_A_min_excl_self": round(a_min, 4),
            "P15_proxy_B_max": round(b_max, 4),
            "P15_proxy_margin": round(a_min - b_max, 4),
            "peak_rss_mb": round(peak_rss, 1),
            "license": prov.license_info,
        }
        summary.append(row)
        print("BENCH:", json.dumps(row))

    out_dir.mkdir(parents=True, exist_ok=True)
    csv_path = out_dir / "MODEL_BENCHMARK_RESULTS.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "config",
                "provider",
                "model_version",
                "dim",
                "alias",
                "gt_provisional",
                "faces_detected",
                "p15_proxy_cos_sim",
                "license",
            ],
        )
        writer.writeheader()
        writer.writerows(per_photo_rows)

    (ROOT / "benchmarks" / "latest_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


if __name__ == "__main__":
    out_dir = ROOT.parent / "PHASE_3_3_PYTHON_AI"
    scaling = bench_vector_scaling()
    print("=== VECTOR SCALING (512-d) ===")
    for s in scaling:
        print(json.dumps(s))
    (ROOT / "benchmarks" / "vector_scaling.json").write_text(json.dumps(scaling, indent=2), encoding="utf-8")

    if len(sys.argv) > 1 and sys.argv[1] == "--manifest":
        bench_models_on_manifest(Path(sys.argv[2]), out_dir)
