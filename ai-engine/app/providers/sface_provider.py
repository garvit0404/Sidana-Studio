from __future__ import annotations

import time
from pathlib import Path
import cv2
import numpy as np

from app.providers.base import RecognitionProvider
from app.providers.auraface_provider import _compute_tiles, quality_aware_nms
from app.matching.vector_search import l2_normalize, is_valid_vector
from app.quality.assessment import compute_yaw_ratio


class SFaceOpenCVProvider(RecognitionProvider):
    """
    Reference Python implementation using OpenCV's official built-in FaceDetectorYN (YuNet)
    and FaceRecognizerSF (SFace) SDK classes.
    - License: MIT (YuNet) / Apache-2.0 (SFace) — matches existing Node.js ONNX modelVersion
    """

    id = "sface"
    model_version = "opencv-zoo-yunet2023mar-sface2021dec-v1"
    embedding_dim = 128
    default_threshold = 0.50
    license_info = "MIT (YuNet 2023mar) / Apache-2.0 (SFace 2021dec) — OpenCV Zoo reference"

    def __init__(self, models_dir: Path, det_size: int = 640):
        # Supports either ai-engine/models/sface/ OR existing backend/src/models/onnx-eval/
        self.models_dir = Path(models_dir) / "sface"
        self.fallback_dir = Path(models_dir).parent.parent / "backend" / "src" / "models" / "onnx-eval"
        self.det_size = det_size
        self._detector = None
        self._recognizer = None

    def _resolve_paths(self) -> tuple[Path, Path]:
        base = self.models_dir if (self.models_dir / "face_detection_yunet_2023mar.onnx").exists() else self.fallback_dir
        return (
            base / "face_detection_yunet_2023mar.onnx",
            base / "face_recognition_sface_2021dec.onnx",
        )

    def is_available(self) -> bool:
        det_p, rec_p = self._resolve_paths()
        return det_p.exists() and rec_p.exists()

    def is_loaded(self) -> bool:
        return self._detector is not None and self._recognizer is not None

    def load_models(self) -> dict:
        if self.is_loaded():
            return {"modelVersion": self.model_version, "loaded": True}
        det_p, rec_p = self._resolve_paths()
        if not det_p.exists() or not rec_p.exists():
            raise FileNotFoundError(f"YuNet/SFace weights missing in {self.models_dir} and {self.fallback_dir}")

        t0 = time.perf_counter()
        self._detector = cv2.FaceDetectorYN.create(
            str(det_p), "", (self.det_size, self.det_size), 0.6, 0.3, 5000
        )
        self._recognizer = cv2.FaceRecognizerSF.create(str(rec_p), "")
        return {
            "modelVersion": self.model_version,
            "loadMs": round((time.perf_counter() - t0) * 1000.0, 1),
        }

    def _detect_raw(self, bgr: np.ndarray, score_thresh: float, source: str) -> tuple[list[dict], float]:
        assert self._detector is not None
        h, w = bgr.shape[:2]
        scale = min(self.det_size / w, self.det_size / h)
        rw = max(1, int(round(w * scale)))
        rh = max(1, int(round(h * scale)))
        resized = cv2.resize(bgr, (rw, rh))
        canvas = np.zeros((self.det_size, self.det_size, 3), dtype=np.uint8)
        canvas[:rh, :rw] = resized

        self._detector.setScoreThreshold(float(score_thresh))
        t0 = time.perf_counter()
        _, raw_faces = self._detector.detect(canvas)
        det_ms = (time.perf_counter() - t0) * 1000.0

        dets: list[dict] = []
        if raw_faces is None:
            return dets, det_ms

        inv = 1.0 / scale
        for row in raw_faces:
            bx = int(round(float(row[0]) * inv))
            by = int(round(float(row[1]) * inv))
            bw = int(round(float(row[2]) * inv))
            bh = int(round(float(row[3]) * inv))
            conf = round(float(row[14]), 4)
            kps = [[round(float(row[4 + 2 * k]) * inv, 2), round(float(row[5 + 2 * k]) * inv, 2)] for k in range(5)]
            dets.append(
                {
                    "box": {"x": bx, "y": by, "width": bw, "height": bh},
                    "confidence": conf,
                    "landmarks": kps,
                    "raw_row_scaled": (row.copy(), inv),
                    "source": source,
                }
            )
        return dets, det_ms

    def detect_and_embed(
        self,
        bgr: np.ndarray,
        *,
        score_threshold: float = 0.6,
        adaptive_tiling: bool = True,
        min_face_px: int = 24,
    ) -> dict:
        if not self.is_loaded():
            self.load_models()
        assert self._recognizer is not None

        t_start = time.perf_counter()
        h, w = bgr.shape[:2]
        global_scale = min(self.det_size / w, self.det_size / h)

        base_dets, det_ms = self._detect_raw(bgr, score_threshold, source="global")
        all_dets = list(base_dets)
        tiled_escalated = False

        if adaptive_tiling and max(w, h) >= 1400 and (
            any(min(d["box"]["width"], d["box"]["height"]) < 65 for d in base_dets)
            or len(base_dets) >= 3
            or len(base_dets) == 0
        ):
            tiled_escalated = True
            for tx, ty, tw, th in _compute_tiles(w, h, overlap=0.25):
                tdets, t_ms = self._detect_raw(bgr[ty : ty + th, tx : tx + tw], score_threshold, source="tile")
                det_ms += t_ms
                for td in tdets:
                    all_dets.append(
                        {
                            "box": {
                                "x": td["box"]["x"] + tx,
                                "y": td["box"]["y"] + ty,
                                "width": td["box"]["width"],
                                "height": td["box"]["height"],
                            },
                            "confidence": td["confidence"],
                            "landmarks": [[lx + tx, ly + ty] for lx, ly in td["landmarks"]],
                            "source": "tile",
                        }
                    )

        merged = quality_aware_nms(all_dets, w, h, global_scale, iou_thresh=0.35)
        filtered = [d for d in merged if d["box"]["width"] >= min_face_px and d["box"]["height"] >= min_face_px]

        embed_ms = 0.0
        faces: list[dict] = []
        for det in filtered:
            # Build official YuNet 15-float row in full-image coordinates for cv2.FaceRecognizerSF.alignCrop
            row = np.zeros((15,), dtype=np.float32)
            row[0] = det["box"]["x"]
            row[1] = det["box"]["y"]
            row[2] = det["box"]["width"]
            row[3] = det["box"]["height"]
            for k in range(5):
                row[4 + 2 * k] = det["landmarks"][k][0]
                row[5 + 2 * k] = det["landmarks"][k][1]
            row[14] = det["confidence"]

            aligned = self._recognizer.alignCrop(bgr, row)
            t0 = time.perf_counter()
            feat = self._recognizer.feature(aligned)
            embed_ms += (time.perf_counter() - t0) * 1000.0
            emb = l2_normalize(feat.reshape(-1))
            if not is_valid_vector(emb, self.embedding_dim):
                continue
            faces.append(
                {
                    "box": det["box"],
                    "confidence": det["confidence"],
                    "landmarks": det["landmarks"],
                    "embedding": emb.tolist(),
                    "normMode": "l2_unit",
                    "source": det["source"],
                    "yawRatio": compute_yaw_ratio(det["landmarks"]),
                }
            )

        return {
            "modelVersion": self.model_version,
            "provider": self.id,
            "embeddingDim": self.embedding_dim,
            "tiledEscalated": tiled_escalated,
            "timings": {
                "totalMs": round((time.perf_counter() - t_start) * 1000.0, 2),
                "detectMs": round(det_ms, 2),
                "embedMs": round(embed_ms, 2),
            },
            "faces": faces,
        }
