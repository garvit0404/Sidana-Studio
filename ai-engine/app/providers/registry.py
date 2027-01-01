from __future__ import annotations

from app.config import get_settings
from app.providers.base import RecognitionProvider
from app.providers.auraface_provider import AuraFaceProvider
from app.providers.sface_provider import SFaceOpenCVProvider

_cached_provider: RecognitionProvider | None = None


def get_provider(name: str | None = None) -> RecognitionProvider:
    global _cached_provider
    settings = get_settings()
    key = (name or settings.ai_model_provider).strip().lower()

    if name is None and _cached_provider is not None and _cached_provider.id == key:
        return _cached_provider

    if key == "auraface":
        inst: RecognitionProvider = AuraFaceProvider(
            models_dir=settings.models_path,
            intra_op_threads=settings.ai_intra_op_threads,
        )
    elif key == "sface":
        inst = SFaceOpenCVProvider(models_dir=settings.models_path)
    else:
        raise ValueError(f"Unsupported AI provider: {key!r}. Use 'auraface' or 'sface'.")

    if name is None:
        _cached_provider = inst
    return inst


def reset_provider_cache() -> None:
    global _cached_provider
    _cached_provider = None
