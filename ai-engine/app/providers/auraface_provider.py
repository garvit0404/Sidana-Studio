from __future__ import annotations

import time
from pathlib import Path
import cv2
import numpy as np
import onnxruntime as ort

from app.providers.base import RecognitionProvider
from app.matching.vector_search import l2_normalize, is_valid_vector
from app.quality.assessment import compute_yaw_ratio

# Canonical ArcFace / GlintR100 5-point 112x112 landmark template
ARCFACE_DST_112 = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float32,
)


def align_face_112(bgr: np.ndarray, landmarks: np.ndarray) -> np.ndarray | None:
    """Standard 5-point similarity alignment using OpenCV estimateAffinePartial2D (LMEDS)."""
    src = np.asarray(landmarks, dtype=np.float32).reshape(5, 2)
    mat, _ = cv2.estimateAffinePartial2D(src, ARCFACE_DST_112, method=cv2.LMEDS)
    if mat is None:
        return None
    return cv2.warpAffine(bgr, mat, (112, 112), flags=cv2.INTER_LINEAR, borderValue=0)


def _compute_tiles(width: int, height: int, overlap: float = 0.25) -> list[tuple[int, int, int, int]]:
    tw = min(width, int(round(width * (0.5 + overlap / 2.0))))
    th = min(height, int(round(height * (0.5 + overlap / 2.0))))
    return [
        (0, 0, tw, th),
        (max(0, width - tw), 0, tw, th),
        (0, max(0, height - th), tw, th),
        (max(0, width - tw), max(0, height - th), tw, th),
    ]


def _iou(a: dict, b: dict) -> float:
    x1 = max(a["x"], b["x"])
    y1 = max(a["y"], b["y"])
    x2 = min(a["x"] + a["width"], b["x"] + b["width"])
    y2 = min(a["y"] + a["height"], b["y"] + b["height"])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    if inter <= 0:
        return 0.0
    union = a["width"] * a["height"] + b["width"] * b["height"] - inter
    return inter / max(union, 1e-6)


def quality_aware_nms(
    detections: list[dict],
    img_w: int,
    img_h: int,
    global_scale: float,
    iou_thresh: float = 0.35,
) -> list[dict]:
    """
    Preserves unclipped global detections when already well-resolved (>= 40 px at global scale),
    upgrades small global faces (< 40 px) to sharper tile detections, and adds new unique tile faces.
    """

    def is_clipped(box: dict) -> bool:
        return (
            box["x"] < 2
            or box["y"] < 2
            or box["x"] + box["width"] > img_w - 2
            or box["y"] + box["height"] > img_h - 2
        )

    def score(d: dict) -> float:
        box = d["box"]
        clipped_pen = 0.6 if is_clipped(box) else 1.0
        global_min = min(box["width"], box["height"]) * global_scale
        if d.get("source") == "global" and not is_clipped(box) and global_min >= 40.0:
            src_w = 1.35
        elif d.get("source") == "tile" and not is_clipped(box) and global_min < 40.0:
            src_w = 1.15
        else:
            src_w = 1.0
        return float(d["confidence"]) * clipped_pen * src_w

    ordered = sorted(detections, key=score, reverse=True)
    kept: list[dict] = []
    for det in ordered:
        if all(_iou(k["box"], det["box"]) < iou_thresh for k in kept):
            kept.append(det)
    return kept


class AuraFaceProvider(RecognitionProvider):
    """
    fal/AuraFace-v1 provider:
    - Detector:   scrfd_10g_bnkps.onnx (multi-stride SCRFD-10G with 5-point landmarks;
                  SHA-256 matches InsightFace buffalo_l/det_10g.onnx — commercial review required)
    - Recognizer: glintr100.onnx (ArcFace-style ResNet-100, 512-d L2-unit embedding, Apache-2.0)
    - Runtime:    onnxruntime (MIT) + OpenCV (Apache-2.0)
    """

    id = "auraface"
    model_version = "fal-auraface-v1-scrfd10g-glintr100-512d"
    embedding_dim = 512
    default_threshold = 0.45
    license_info = "glintr100: Apache-2.0 (fal/AuraFace-v1); scrfd_10g_bnkps: commercial clearance pending (matches InsightFace det_10g.onnx SHA-256)"

    def __init__(self, models_dir: Path, intra_op_threads: int = 2, det_size: int = 640):
        self.models_dir = Path(models_dir) / "auraface"
        self.det_path = self.models_dir / "scrfd_10g_bnkps.onnx"
        self.rec_path = self.models_dir / "glintr100.onnx"
        self.intra_op_threads = intra_op_threads
        self.det_size = det_size
        self._det_sess: ort.InferenceSession | None = None
        self._rec_sess: ort.InferenceSession | None = None
        self._center_cache: dict[tuple[int, int, int], np.ndarray] = {}
        self._det_input_name = ""
        self._rec_input_name = ""
        self._fmc = 3
        self._strides = (8, 16, 32)
        self._num_anchors = 2

    def is_available(self) -> bool:
        return self.det_path.exists() and self.rec_path.exists()

    def is_loaded(self) -> bool:
        return self._det_sess is not None and self._rec_sess is not None

    def load_models(self) -> dict:
        if self.is_loaded():
            return {"modelVersion": self.model_version, "loaded": True}
        if not self.is_available():
            raise FileNotFoundError(
                f"AuraFace-v1 ONNX weights missing in {self.models_dir}. "
                "Run `python scripts/download_models.py --auraface`."
            )

        t0 = time.perf_counter()
        so = ort.SessionOptions()
        so.intra_op_num_threads = self.intra_op_threads
        so.inter_op_num_threads = 1
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

        self._det_sess = ort.InferenceSession(
            str(self.det_path), sess_options=so, providers=["CPUExecutionProvider"]
        )
        self._rec_sess = ort.InferenceSession(
            str(self.rec_path), sess_options=so, providers=["CPUExecutionProvider"]
        )
        self._det_input_name = self._det_sess.get_inputs()[0].name
        self._rec_input_name = self._rec_sess.get_inputs()[0].name

        # Confirm SCRFD output count (standard 9 outputs = 3 strides x (scores, bboxes, kps))
        n_out = len(self._det_sess.get_outputs())
        if n_out not in (6, 9):
            raise RuntimeError(f"Unexpected SCRFD output count: {n_out}")
        self._fmc = 3
        self._strides = (8, 16, 32)
        self._num_anchors = 2 if n_out == 9 else 1

        return {
            "modelVersion": self.model_version,
            "loadMs": round((time.perf_counter() - t0) * 1000.0, 1),
            "intraOpNumThreads": self.intra_op_threads,
            "detOutputs": n_out,
        }

    def _get_anchor_centers(self, height: int, width: int, stride: int) -> np.ndarray:
        key = (height, width, stride)
        cached = self._center_cache.get(key)
        if cached is not None:
            return cached
        centers = np.stack(np.mgrid[:height, :width][::-1], axis=-1).astype(np.float32)
        centers = (centers * stride).reshape((-1, 2))
        if self._num_anchors > 1:
            centers = np.stack([centers] * self._num_anchors, axis=1).reshape((-1, 2))
        self._center_cache[key] = centers
        return centers

    def _run_scrfd(self, bgr: np.ndarray, score_thresh: float, source: str) -> tuple[list[dict], float]:
        assert self._det_sess is not None
        h, w = bgr.shape[:2]
        im_ratio = float(h) / w
        model_ratio = 1.0
        if im_ratio > model_ratio:
            new_h = self.det_size
            new_w = max(1, int(new_h / im_ratio))
        else:
            new_w = self.det_size
            new_h = max(1, int(new_w * im_ratio))
        det_scale = float(new_h) / h

        resized = cv2.resize(bgr, (new_w, new_h))
        padded = np.zeros((self.det_size, self.det_size, 3), dtype=np.uint8)
        padded[:new_h, :new_w, :] = resized

        # Official SCRFD blob normalization: RGB, (pixel - 127.5) / 128.0
        blob = cv2.dnn.blobFromImage(
            padded,
            scalefactor=1.0 / 128.0,
            size=(self.det_size, self.det_size),
            mean=(127.5, 127.5, 127.5),
            swapRB=True,
        )

        t0 = time.perf_counter()
        outs = self._det_sess.run(None, {self._det_input_name: blob})
        det_ms = (time.perf_counter() - t0) * 1000.0

        dets: list[dict] = []
        fmc = self._fmc
        for idx, stride in enumerate(self._strides):
            scores = outs[idx].reshape(-1)
            bbox_preds = outs[idx + fmc].reshape((-1, 4)) * stride
            kps_preds = outs[idx + fmc * 2].reshape((-1, 10)) * stride

            pos_inds = np.where(scores >= score_thresh)[0]
            if pos_inds.size == 0:
                continue

            fh = self.det_size // stride
            fw = self.det_size // stride
            centers = self._get_anchor_centers(fh, fw, stride)

            c_pos = centers[pos_inds]
            b_pos = bbox_preds[pos_inds]
            k_pos = kps_preds[pos_inds]
            s_pos = scores[pos_inds]

            x1 = (c_pos[:, 0] - b_pos[:, 0]) / det_scale
            y1 = (c_pos[:, 1] - b_pos[:, 1]) / det_scale
            x2 = (c_pos[:, 0] + b_pos[:, 2]) / det_scale
            y2 = (c_pos[:, 1] + b_pos[:, 3]) / det_scale

            for i in range(pos_inds.size):
                bx1 = int(round(max(0.0, float(x1[i]))))
                by1 = int(round(max(0.0, float(y1[i]))))
                bx2 = int(round(min(float(w), float(x2[i]))))
                by2 = int(round(min(float(h), float(y2[i]))))
                bw = bx2 - bx1
                bh = by2 - by1
                if bw < 8 or bh < 8:
                    continue

                kps = []
                for k in range(5):
                    lx = float(c_pos[i, 0] + k_pos[i, 2 * k]) / det_scale
                    ly = float(c_pos[i, 1] + k_pos[i, 2 * k + 1]) / det_scale
                    kps.append([round(lx, 2), round(ly, 2)])

                dets.append(
                    {
                        "box": {"x": bx1, "y": by1, "width": bw, "height": bh},
                        "confidence": round(float(s_pos[i]), 4),
                        "landmarks": kps,
                        "source": source,
                    }
                )

        return dets, det_ms

    def _embed_crop(self, aligned_bgr: np.ndarray) -> tuple[np.ndarray, float]:
        assert self._rec_sess is not None
        # Official ArcFace / GlintR100 preprocessing: RGB, (pixel - 127.5) / 127.5
        blob = cv2.dnn.blobFromImage(
            aligned_bgr,
            scalefactor=1.0 / 127.5,
            size=(112, 112),
            mean=(127.5, 127.5, 127.5),
            swapRB=True,
        )
        t0 = time.perf_counter()
        raw = self._rec_sess.run(None, {self._rec_input_name: blob})[0][0]
        ms = (time.perf_counter() - t0) * 1000.0
        return l2_normalize(np.asarray(raw, dtype=np.float32)), ms

    def detect_and_embed(
        self,
        bgr: np.ndarray,
        *,
        score_threshold: float = 0.55,
        adaptive_tiling: bool = True,
        min_face_px: int = 24,
    ) -> dict:
        if not self.is_loaded():
            self.load_models()

        t_start = time.perf_counter()
        h, w = bgr.shape[:2]
        global_scale = min(self.det_size / w, self.det_size / h)

        base_dets, det_ms = self._run_scrfd(bgr, score_threshold, source="global")
        base_kept = quality_aware_nms(base_dets, w, h, global_scale, iou_thresh=0.4)
        all_dets = list(base_kept)
        tiled_escalated = False

        max_dim = max(w, h)
        has_small = any(min(d["box"]["width"], d["box"]["height"]) < 65 for d in base_kept)
        if adaptive_tiling and max_dim >= 1400 and (has_small or len(base_kept) >= 3 or len(base_kept) == 0):
            tiled_escalated = True
            for tx, ty, tw, th in _compute_tiles(w, h, overlap=0.25):
                tile = bgr[ty : ty + th, tx : tx + tw]
                tdets, t_ms = self._run_scrfd(tile, score_threshold, source="tile")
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
            aligned = align_face_112(bgr, np.asarray(det["landmarks"], dtype=np.float32))
            if aligned is None:
                continue
            emb, e_ms = self._embed_crop(aligned)
            embed_ms += e_ms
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
