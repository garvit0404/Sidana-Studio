from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

AI_ENGINE_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(AI_ENGINE_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ai_env: str = "development"
    ai_host: str = "127.0.0.1"
    ai_port: int = 8001
    ai_internal_api_key: str = ""
    ai_model_provider: str = "auraface"  # 'auraface' | 'sface'
    ai_intra_op_threads: int = 2
    ai_models_dir: str = str(AI_ENGINE_ROOT / "models")
    ai_adaptive_tiling: bool = True
    ai_max_image_bytes: int = 25 * 1024 * 1024  # 25 MB
    ai_max_image_pixels: int = 50_000_000
    ai_max_burst_frames: int = 5
    ai_det_score_threshold: float = 0.55
    ai_selfie_min_confidence: float = 0.65
    ai_selfie_min_face_px: int = 60
    ai_min_photo_face_px: int = 24
    auraface_match_threshold: float = 0.45
    sface_match_threshold: float = 0.50

    @property
    def models_path(self) -> Path:
        p = Path(self.ai_models_dir)
        return p if p.is_absolute() else (AI_ENGINE_ROOT / p).resolve()

    @property
    def is_production(self) -> bool:
        return self.ai_env.lower() == "production"

    def validate_startup(self) -> None:
        if self.ai_model_provider not in ("auraface", "sface"):
            raise ValueError(
                f"Unsupported AI_MODEL_PROVIDER={self.ai_model_provider!r}. Use 'auraface' or 'sface'."
            )
        if self.is_production and (
            not self.ai_internal_api_key or len(self.ai_internal_api_key) < 32
        ):
            raise ValueError("AI_INTERNAL_API_KEY (>= 32 chars) is mandatory in production.")
        if self.ai_intra_op_threads < 1 or self.ai_intra_op_threads > 16:
            raise ValueError("AI_INTRA_OP_THREADS must be between 1 and 16.")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
