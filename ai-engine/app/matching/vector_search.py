from __future__ import annotations

import time
import numpy as np

try:
    import faiss  # type: ignore

    HAS_FAISS = True
except ImportError:
    faiss = None
    HAS_FAISS = False


def l2_normalize(vec: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(vec))
    if not np.isfinite(norm) or norm < 1e-8:
        raise ValueError("Embedding vector has invalid zero or non-finite L2 norm.")
    return (vec / norm).astype(np.float32)


def is_valid_vector(vec: list[float] | np.ndarray, expected_dim: int) -> bool:
    arr = np.asarray(vec, dtype=np.float32)
    if arr.ndim != 1 or arr.shape[0] != expected_dim:
        return False
    if not np.all(np.isfinite(arr)):
        return False
    norm = float(np.linalg.norm(arr))
    return norm > 1e-8


def aggregate_embeddings(
    embeddings: list[list[float]],
    weights: list[float] | None = None,
    expected_dim: int = 512,
    min_pairwise_cosine: float = 0.45,
) -> dict:
    """
    Quality-weighted L2-normalized mean aggregation for multi-frame selfie scans.
    - Selects highest-weight valid frame as the consistency anchor.
    - Rejects outlier frames whose cosine similarity to anchor < min_pairwise_cosine.
    - Never blindly accepts max similarity across frames.
    """
    valid: list[tuple[int, np.ndarray, float]] = []
    for idx, emb in enumerate(embeddings):
        if not is_valid_vector(emb, expected_dim):
            continue
        w = 1.0
        if weights and idx < len(weights) and np.isfinite(weights[idx]) and weights[idx] > 0:
            w = float(weights[idx])
        valid.append((idx, l2_normalize(np.asarray(emb, dtype=np.float32)), w))

    if not valid:
        return {
            "embedding": None,
            "acceptedIndices": [],
            "rejectedIndices": list(range(len(embeddings))),
            "anchorIndex": None,
        }

    valid.sort(key=lambda t: t[2], reverse=True)
    anchor_idx, anchor_vec, anchor_w = valid[0]
    accepted = [(anchor_idx, anchor_vec, anchor_w)]
    rejected: list[int] = []

    for idx, vec, w in valid[1:]:
        sim = float(np.dot(anchor_vec, vec))
        if sim >= min_pairwise_cosine:
            accepted.append((idx, vec, w))
        else:
            rejected.append(idx)

    total_w = sum(w for _, _, w in accepted)
    acc = np.zeros(expected_dim, dtype=np.float32)
    for _, vec, w in accepted:
        acc += vec * (w / total_w)
    merged = l2_normalize(acc)

    return {
        "embedding": merged.tolist(),
        "acceptedIndices": [t[0] for t in accepted],
        "rejectedIndices": rejected,
        "anchorIndex": anchor_idx,
    }


def search_event_vectors(
    query_embedding: list[float],
    candidates: list[tuple[str, list[float]]],
    expected_dim: int,
    threshold: float,
    engine: str = "numpy",
) -> dict:
    """
    Strictly exact cosine similarity search over normalized embeddings for ONE authorized event.
    Supports:
    - 'numpy': vectorized BLAS matrix-vector product (zero extra index memory overhead)
    - 'faiss': exact faiss.IndexFlatIP (inner product over L2-unit vectors)
    Deduplicates per photoId by retaining each photo's highest face similarity.
    """
    if not is_valid_vector(query_embedding, expected_dim):
        raise ValueError(f"Query embedding must be finite and {expected_dim}-dimensional.")

    q = l2_normalize(np.asarray(query_embedding, dtype=np.float32))
    photo_ids: list[str] = []
    vecs: list[np.ndarray] = []

    for pid, emb in candidates:
        if not is_valid_vector(emb, expected_dim):
            continue
        photo_ids.append(pid)
        vecs.append(l2_normalize(np.asarray(emb, dtype=np.float32)))

    if not vecs:
        return {
            "searchEngine": engine,
            "evaluatedFaces": 0,
            "matchedPhotoIds": [],
            "scores": [],
            "searchLatencyMs": 0.0,
        }

    mat = np.vstack(vecs).astype(np.float32, copy=False)
    t0 = time.perf_counter()

    if engine == "faiss" and HAS_FAISS:
        index = faiss.IndexFlatIP(expected_dim)
        index.add(mat)
        sims_arr, idx_arr = index.search(q.reshape(1, -1), mat.shape[0])
        sims = np.empty(mat.shape[0], dtype=np.float32)
        sims[idx_arr[0]] = sims_arr[0]
        used_engine = "faiss"
    else:
        sims = mat @ q
        used_engine = "numpy"

    latency_ms = (time.perf_counter() - t0) * 1000.0

    best_by_photo: dict[str, float] = {}
    for pid, raw_sim in zip(photo_ids, sims.tolist()):
        sim = float(raw_sim)
        prev = best_by_photo.get(pid)
        if prev is None or sim > prev:
            best_by_photo[pid] = sim

    matched_items = sorted(
        ((pid, round(score, 4)) for pid, score in best_by_photo.items() if score >= threshold),
        key=lambda item: item[1],
        reverse=True,
    )

    return {
        "searchEngine": used_engine,
        "evaluatedFaces": len(vecs),
        "matchedPhotoIds": [pid for pid, _ in matched_items],
        "scores": [{"photoId": pid, "score": score} for pid, score in matched_items],
        "searchLatencyMs": round(latency_ms, 3),
    }
