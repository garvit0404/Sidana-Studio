from __future__ import annotations

from abc import ABC, abstractmethod
import numpy as np


class RecognitionProvider(ABC):
    id: str
    model_version: str
    embedding_dim: int
    default_threshold: float
    license_info: str

    @abstractmethod
    def is_available(self) -> bool: ...

    @abstractmethod
    def is_loaded(self) -> bool: ...

    @abstractmethod
    def load_models(self) -> dict: ...

    @abstractmethod
    def detect_and_embed(
        self,
        bgr: np.ndarray,
        *,
        score_threshold: float = 0.55,
        adaptive_tiling: bool = True,
        min_face_px: int = 24,
    ) -> dict: ...
