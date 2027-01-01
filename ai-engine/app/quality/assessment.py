from __future__ import annotations

from dataclasses import dataclass
import cv2
import numpy as np


@dataclass
class QualityMetrics:
    brightness: float
    sharpness: float
    is_too_dark: bool
    is_overexposed: bool
    is_blurry: bool

    def to_dict(self) -> dict:
        return {
            "brightness": round(self.brightness, 2),
            "sharpness": round(self.sharpness, 2),
            "isTooDark": self.is_too_dark,
            "isOverexposed": self.is_overexposed,
            "isBlurry": self.is_blurry,
        }


def assess_image_quality(bgr: np.ndarray) -> QualityMetrics:
    """Fast CPU-only exposure and blur assessment for selfies."""
    h, w = bgr.shape[:2]
    scale = min(1.0, 512.0 / max(h, w))
    if scale < 1.0:
        sample = cv2.resize(bgr, (max(1, int(w * scale)), max(1, int(h * scale))))
    else:
        sample = bgr
    gray = cv2.cvtColor(sample, cv2.COLOR_BGR2GRAY)
    brightness = float(np.mean(gray))
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    return QualityMetrics(
        brightness=brightness,
        sharpness=sharpness,
        is_too_dark=brightness < 45.0,
        is_overexposed=brightness > 225.0,
        is_blurry=sharpness < 30.0,
    )


def compute_yaw_ratio(landmarks: list[list[float]]) -> float:
    """
    Symmetry ratio from 5-point landmarks [left_eye, right_eye, nose, mouth_l, mouth_r].
    1.0 = frontal, ~0.0 = extreme profile.
    """
    if len(landmarks) < 3:
        return 1.0
    d_left = abs(landmarks[2][0] - landmarks[0][0])
    d_right = abs(landmarks[1][0] - landmarks[2][0])
    denom = max(d_left, d_right)
    if denom < 1e-6:
        return 1.0
    return round(min(d_left, d_right) / denom, 3)


def is_box_clipped(box: dict[str, int], img_w: int, img_h: int) -> bool:
    mx = max(4.0, img_w * 0.015)
    my = max(4.0, img_h * 0.015)
    return (
        box["x"] < -mx
        or box["y"] < -my
        or box["x"] + box["width"] > img_w + mx
        or box["y"] + box["height"] > img_h + my
    )
