from __future__ import annotations

import io
import os
import numpy as np
import pytest
from PIL import Image
from fastapi.testclient import TestClient

os.environ["AI_ENV"] = "test"
os.environ["AI_INTERNAL_API_KEY"] = "test-internal-ai-key-0123456789abcdef0123456789abcdef"

from app.config import get_settings
from app.main import app
from app.matching.vector_search import aggregate_embeddings, l2_normalize, search_event_vectors
from app.preprocessing.image_loader import ImageValidationError, decode_image_bytes
from app.providers.auraface_provider import quality_aware_nms

TEST_KEY = "test-internal-ai-key-0123456789abcdef0123456789abcdef"
HEADERS = {"X-Internal-AI-Key": TEST_KEY}


def _unit_vec(dim: int, seed: float, noise: float = 0.0) -> list[float]:
    rng = np.arange(dim, dtype=np.float32) + 1.0
    v = np.sin(rng * seed) + noise * np.cos((rng + 2.0) * (seed + 0.5))
    return l2_normalize(v).tolist()


def _make_jpeg_bytes(w: int = 128, h: int = 128) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (180, 140, 110)).save(buf, format="JPEG")
    return buf.getvalue()


def test_internal_auth_rejects_missing_and_wrong_keys():
    get_settings.cache_clear()
    client = TestClient(app)
    assert client.get("/v1/models").status_code == 401
    assert client.get("/v1/models", headers={"X-Internal-AI-Key": "wrong"}).status_code == 401
    r_ok = client.get("/v1/models", headers=HEADERS)
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["embeddingDim"] in (128, 512)


def test_health_endpoint_is_safe_and_structured():
    client = TestClient(app)
    r = client.get("/v1/health")
    assert r.status_code == 200
    data = r.json()
    assert "provider" in data and "modelVersion" in data and "embeddingDim" in data


def test_image_loader_validates_signature_and_dimensions():
    with pytest.raises(ImageValidationError):
        decode_image_bytes(b"not an image payload at all")
    with pytest.raises(ImageValidationError):
        decode_image_bytes(b"\x89PNG\r\n\x1a\nshort")
    ok = decode_image_bytes(_make_jpeg_bytes(200, 150))
    assert ok.width == 200 and ok.height == 150 and ok.fmt == "JPEG"
    assert ok.exif_orientation == 1


def test_quality_aware_nms_preserves_large_global_and_upgrades_small_tile():
    dets_large = [
        {"box": {"x": 500, "y": 200, "width": 120, "height": 140}, "confidence": 0.91, "source": "global"},
        {"box": {"x": 502, "y": 198, "width": 121, "height": 141}, "confidence": 0.94, "source": "tile"},
    ]
    kept_large = quality_aware_nms(dets_large, 1600, 1066, global_scale=0.4)
    assert len(kept_large) == 1 and kept_large[0]["source"] == "global"

    dets_small = [
        {"box": {"x": 863, "y": 307, "width": 56, "height": 69}, "confidence": 0.89, "source": "global"},
        {"box": {"x": 863, "y": 310, "width": 56, "height": 65}, "confidence": 0.91, "source": "tile"},
    ]
    kept_small = quality_aware_nms(dets_small, 1600, 1066, global_scale=0.4)
    assert len(kept_small) == 1 and kept_small[0]["source"] == "tile"


def test_aggregate_embeddings_rejects_mixed_identity_outlier():
    a1 = _unit_vec(512, 1.3, 0.02)
    a2 = _unit_vec(512, 1.3, 0.05)
    b = _unit_vec(512, 9.7, 0.01)
    res = aggregate_embeddings([a1, a2, b], [0.95, 0.90, 0.85], expected_dim=512, min_pairwise_cosine=0.45)
    assert sorted(res["acceptedIndices"]) == [0, 1]
    assert res["rejectedIndices"] == [2]
    norm = float(np.linalg.norm(res["embedding"]))
    assert abs(norm - 1.0) < 1e-4


def test_numpy_and_faiss_exact_match_parity_and_deduplication():
    q = _unit_vec(512, 2.1, 0.0)
    match_hi = _unit_vec(512, 2.1, 0.05)
    match_lo = _unit_vec(512, 2.1, 0.15)
    impostor = _unit_vec(512, 8.4, 0.0)
    candidates = [
        ("p1", impostor),
        ("p1", match_hi),  # same photo, multiple faces -> keep max
        ("p2", match_lo),
        ("p3", impostor),
    ]
    res_np = search_event_vectors(q, candidates, expected_dim=512, threshold=0.80, engine="numpy")
    res_fa = search_event_vectors(q, candidates, expected_dim=512, threshold=0.80, engine="faiss")
    assert res_np["matchedPhotoIds"] == ["p1", "p2"]
    assert res_fa["matchedPhotoIds"] == res_np["matchedPhotoIds"]
    assert abs(res_np["scores"][0]["score"] - res_fa["scores"][0]["score"]) < 1e-4


def test_match_endpoint_rejects_model_version_mismatch():
    client = TestClient(app)
    r = client.post(
        "/v1/match",
        headers=HEADERS,
        json={
            "eventId": "evt1",
            "modelVersion": "incompatible-old-model-v0",
            "queryEmbedding": _unit_vec(512, 1.0),
            "candidates": [],
            "threshold": 0.45,
        },
    )
    assert r.status_code == 409


def test_diagnostics_decode_preserves_upright_jpeg():
    client = TestClient(app)
    jpg = _make_jpeg_bytes(160, 120)
    r = client.post(
        "/v1/diagnostics/decode",
        headers=HEADERS,
        files={"file": ("test.jpg", jpg, "image/jpeg")},
    )
    assert r.status_code == 200
    d = r.json()
    assert d["width"] == 160 and d["height"] == 120 and d["exifOrientation"] == 1
    assert d["previewDataUrl"].startswith("data:image/jpeg;base64,")
