from __future__ import annotations

import io
from dataclasses import dataclass
import cv2
import numpy as np
from PIL import Image, ImageOps


class ImageValidationError(ValueError):
    """Raised when an uploaded image fails security, format, or dimension checks."""


ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}


@dataclass
class DecodedImage:
    bgr: np.ndarray
    width: int
    height: int
    fmt: str
    exif_orientation: int


def _check_magic_bytes(data: bytes) -> str:
    if len(data) < 12:
        raise ImageValidationError("Image payload is too small.")
    if data[:3] == b"\xff\xd8\xff":
        return "JPEG"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "PNG"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WEBP"
    raise ImageValidationError("Unsupported image signature (only JPEG, PNG, and WebP are permitted).")


def decode_image_bytes(
    data: bytes,
    max_bytes: int = 25 * 1024 * 1024,
    max_pixels: int = 50_000_000,
) -> DecodedImage:
    """
    Securely decode image bytes with:
    - Size ceiling enforcement
    - Binary magic-byte validation
    - Decompression-bomb pixel limit
    - EXIF auto-orientation (zero unintended horizontal or vertical reflection!)
    - Explicit BGR uint8 OpenCV output
    """
    if not data:
        raise ImageValidationError("Empty image payload.")
    if len(data) > max_bytes:
        raise ImageValidationError(f"Image size {len(data)} exceeds max allowed {max_bytes} bytes.")

    _check_magic_bytes(data)

    prev_max = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = max_pixels
    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = (img.format or "").upper()
            if fmt not in ALLOWED_PIL_FORMATS:
                raise ImageValidationError(f"Unsupported decoded format: {fmt}")
            w, h = img.size
            if w < 16 or h < 16:
                raise ImageValidationError("Image dimensions are too small.")
            if w * h > max_pixels:
                raise ImageValidationError("Image pixel count exceeds safety limit.")

            exif = img.getexif()
            exif_ori = int(exif.get(274, 1)) if exif else 1

            # Standard EXIF orientation transpose ONLY — never introduces flip on normal (ori=1) images
            oriented = ImageOps.exif_transpose(img)
            rgb = np.asarray(oriented.convert("RGB"), dtype=np.uint8)
    except ImageValidationError:
        raise
    except Exception as exc:
        raise ImageValidationError(f"Failed to decode image safely: {exc}") from exc
    finally:
        Image.MAX_IMAGE_PIXELS = prev_max

    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    return DecodedImage(
        bgr=bgr,
        width=int(bgr.shape[1]),
        height=int(bgr.shape[0]),
        fmt=fmt,
        exif_orientation=exif_ori,
    )
