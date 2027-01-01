from __future__ import annotations

import hmac
from fastapi import Header, HTTPException, status
from app.config import get_settings


def verify_internal_api_key(x_internal_ai_key: str | None = Header(default=None)) -> None:
    """
    Fail-closed constant-time internal authentication between Node.js backend and Python AI Engine.
    - Rejects missing/mismatched keys with 401.
    - Rejects all authenticated requests with 503 if server key is unconfigured.
    """
    expected = get_settings().ai_internal_api_key
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Internal AI service key is not configured.",
        )
    if not x_internal_ai_key or not hmac.compare_digest(
        x_internal_ai_key.encode("utf-8"), expected.encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized internal AI request.",
        )
