from __future__ import annotations

import asyncio
import base64
import logging
from contextlib import asynccontextmanager
import cv2
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, status

from app.config import get_settings
from app.matching.vector_search import aggregate_embeddings, search_event_vectors
from app.preprocessing.image_loader import ImageValidationError, decode_image_bytes
from app.providers.registry import get_provider
from app.quality.assessment import assess_image_quality, is_box_clipped
from app.schemas.contracts import (
    AggregateRequest,
    AggregateResponse,
    DetectAndEmbedResponse,
    HealthResponse,
    MatchRequest,
    MatchResponse,
    SelfieExtractResponse,
)
from app.security.auth import verify_internal_api_key

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [ai-engine] %(message)s",
)
logger = logging.getLogger("sidana.ai_engine")

# Bounded CPU concurrency semaphore prevents event-loop saturation / OOM under concurrent bursts
_inference_sem = asyncio.Semaphore(1)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    settings.validate_startup()
    provider = get_provider()
    if provider.is_available():
        try:
            meta = provider.load_models()
            logger.info("Loaded AI provider=%s modelVersion=%s meta=%s", provider.id, provider.model_version, meta)
        except Exception as exc:
            logger.error("Failed to preload AI provider=%s: %s", provider.id, exc)
    else:
        logger.warning(
            "AI provider=%s weights not found on disk yet. Readiness probe will report unready until downloaded.",
            provider.id,
        )
    yield


app = FastAPI(
    title="Sidana Studios Internal AI Engine",
    version="1.0.0",
    docs_url=None if get_settings().is_production else "/docs",
    redoc_url=None,
    lifespan=lifespan,
)


@app.get("/v1/health", response_model=HealthResponse)
def health() -> HealthResponse:
    settings = get_settings()
    provider = get_provider()
    return HealthResponse(
        status="ready" if provider.is_loaded() else "unready",
        provider=provider.id,
        modelVersion=provider.model_version,
        embeddingDim=provider.embedding_dim,
        modelsLoaded=provider.is_loaded(),
        adaptiveTiling=settings.ai_adaptive_tiling,
        license=provider.license_info,
    )


@app.get("/v1/models", dependencies=[Depends(verify_internal_api_key)])
def model_info() -> dict:
    settings = get_settings()
    provider = get_provider()
    return {
        "provider": provider.id,
        "modelVersion": provider.model_version,
        "embeddingDim": provider.embedding_dim,
        "defaultThreshold": (
            settings.auraface_match_threshold
            if provider.id == "auraface"
            else settings.sface_match_threshold
        ),
        "available": provider.is_available(),
        "loaded": provider.is_loaded(),
        "adaptiveTiling": settings.ai_adaptive_tiling,
        "license": provider.license_info,
    }


@app.post(
    "/v1/detect-and-embed",
    response_model=DetectAndEmbedResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
async def detect_and_embed_endpoint(
    file: UploadFile = File(...),
    adaptive_tiling: bool | None = Form(default=None),
    score_threshold: float | None = Form(default=None),
) -> DetectAndEmbedResponse:
    settings = get_settings()
    provider = get_provider()
    if not provider.is_available():
        raise HTTPException(status_code=503, detail="Active AI model weights are unavailable.")

    raw = await file.read()
    try:
        decoded = decode_image_bytes(
            raw,
            max_bytes=settings.ai_max_image_bytes,
            max_pixels=settings.ai_max_image_pixels,
        )
    except ImageValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    use_tiling = settings.ai_adaptive_tiling if adaptive_tiling is None else adaptive_tiling
    det_thresh = settings.ai_det_score_threshold if score_threshold is None else score_threshold

    async with _inference_sem:
        result = await asyncio.to_thread(
            provider.detect_and_embed,
            decoded.bgr,
            score_threshold=det_thresh,
            adaptive_tiling=use_tiling,
            min_face_px=settings.ai_min_photo_face_px,
        )

    return DetectAndEmbedResponse(
        **result,
        exifOrientation=decoded.exif_orientation,
        imageWidth=decoded.width,
        imageHeight=decoded.height,
    )


@app.post(
    "/v1/extract-selfie",
    response_model=SelfieExtractResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
async def extract_selfie_endpoint(
    files: list[UploadFile] = File(...),
) -> SelfieExtractResponse:
    """
    Validates 1..N selfie frames (single-face, exposure, blur, pose, clipping, size),
    optionally aggregates consistent frames via quality-weighted L2 mean.
    Zero raw frames retained on disk. Does NOT claim liveness verification.
    """
    settings = get_settings()
    provider = get_provider()
    if not provider.is_available():
        raise HTTPException(status_code=503, detail="Active AI model weights are unavailable.")
    if not files:
        raise HTTPException(status_code=400, detail="At least one selfie image is required.")
    if len(files) > settings.ai_max_burst_frames:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {settings.ai_max_burst_frames} selfie frames permitted per scan.",
        )

    raw_frames = [await f.read() for f in files]
    decoded_frames = []
    for raw in raw_frames:
        try:
            decoded_frames.append(
                decode_image_bytes(
                    raw,
                    max_bytes=10 * 1024 * 1024,
                    max_pixels=settings.ai_max_image_pixels,
                )
            )
        except ImageValidationError as exc:
            raise HTTPException(status_code=400, detail=f"Invalid selfie image: {exc}") from exc

    accepted = []
    first_err: tuple[str, str, dict | None] | None = None
    tot_detect = 0.0
    tot_embed = 0.0
    tot_total = 0.0

    async with _inference_sem:
        for dec in decoded_frames:
            q = assess_image_quality(dec.bgr)
            if q.is_too_dark:
                first_err = first_err or ("POOR_LIGHTING", "Image is too dark. Move into brighter, even light.", q.to_dict())
                continue
            if q.is_overexposed:
                first_err = first_err or ("POOR_LIGHTING", "Image is overexposed. Step away from harsh glare.", q.to_dict())
                continue
            if q.is_blurry:
                first_err = first_err or ("FACE_BLURRY", "Image is blurry. Hold your phone steady and retry.", q.to_dict())
                continue

            res = await asyncio.to_thread(
                provider.detect_and_embed,
                dec.bgr,
                score_threshold=min(0.50, settings.ai_selfie_min_confidence),
                adaptive_tiling=False,
                min_face_px=settings.ai_min_photo_face_px,
            )
            tot_detect += res["timings"]["detectMs"]
            tot_embed += res["timings"]["embedMs"]
            tot_total += res["timings"]["totalMs"]

            faces = res["faces"]
            if len(faces) == 0:
                first_err = first_err or ("NO_FACE_DETECTED", "No usable face detected. Look straight into the camera.", q.to_dict())
                continue
            if len(faces) > 1:
                first_err = first_err or ("MULTIPLE_FACES_DETECTED", f"Detected {len(faces)} faces. Only one face is allowed in a selfie.", q.to_dict())
                continue

            face = faces[0]
            if face["confidence"] < settings.ai_selfie_min_confidence:
                first_err = first_err or ("LOW_CONFIDENCE", "Face clarity is too low. Ensure even front lighting.", q.to_dict())
                continue
            if face["box"]["width"] < settings.ai_selfie_min_face_px or face["box"]["height"] < settings.ai_selfie_min_face_px:
                first_err = first_err or ("FACE_TOO_SMALL", "Move closer so your face fills the guide oval.", q.to_dict())
                continue
            if is_box_clipped(face["box"], dec.width, dec.height):
                first_err = first_err or ("FACE_CLIPPED", "Part of your face is cropped at the edge. Center inside the oval.", q.to_dict())
                continue
            if face["yawRatio"] < 0.25:
                first_err = first_err or ("EXTREME_POSE", "Look straight toward the camera instead of turning sharply sideways.", q.to_dict())
                continue

            weight = face["confidence"] * min(2.0, max(0.5, q.sharpness / 80.0))
            accepted.append({"embedding": face["embedding"], "confidence": face["confidence"], "quality": q.to_dict(), "weight": weight})

    if not accepted:
        code, msg, qdict = first_err or ("NO_FACE_DETECTED", "Could not extract a usable face.", None)
        return SelfieExtractResponse(
            success=False,
            error=code,
            message=msg,
            modelVersion=provider.model_version,
            provider=provider.id,
            embeddingDim=provider.embedding_dim,
            quality=qdict,
            framesReceived=len(files),
            framesAccepted=0,
        )

    if len(accepted) == 1:
        item = accepted[0]
        return SelfieExtractResponse(
            success=True,
            modelVersion=provider.model_version,
            provider=provider.id,
            embeddingDim=provider.embedding_dim,
            confidence=item["confidence"],
            embedding=item["embedding"],
            quality=item["quality"],
            framesReceived=len(files),
            framesAccepted=1,
            timings={"totalMs": round(tot_total, 2), "detectMs": round(tot_detect, 2), "embedMs": round(tot_embed, 2)},
        )

    agg = aggregate_embeddings(
        [a["embedding"] for a in accepted],
        [a["weight"] for a in accepted],
        expected_dim=provider.embedding_dim,
        min_pairwise_cosine=0.45,
    )
    if agg["embedding"] is None:
        return SelfieExtractResponse(
            success=False,
            error="INVALID_DESCRIPTOR",
            message="Could not build a valid facial descriptor.",
            modelVersion=provider.model_version,
            provider=provider.id,
            embeddingDim=provider.embedding_dim,
            framesReceived=len(files),
            framesAccepted=0,
        )
    if len(agg["acceptedIndices"]) < 2 and len(agg["rejectedIndices"]) > 0:
        return SelfieExtractResponse(
            success=False,
            error="INCONSISTENT_BURST_FRAMES",
            message="Burst frames did not consistently show the same person. Hold steady with only yourself visible.",
            modelVersion=provider.model_version,
            provider=provider.id,
            embeddingDim=provider.embedding_dim,
            framesReceived=len(files),
            framesAccepted=0,
            framesRejectedConsistency=len(agg["rejectedIndices"]),
        )

    avg_conf = round(
        sum(accepted[i]["confidence"] for i in agg["acceptedIndices"]) / len(agg["acceptedIndices"]),
        4,
    )
    return SelfieExtractResponse(
        success=True,
        modelVersion=provider.model_version,
        provider=provider.id,
        embeddingDim=provider.embedding_dim,
        confidence=avg_conf,
        embedding=agg["embedding"],
        quality=accepted[agg["anchorIndex"]]["quality"],
        framesReceived=len(files),
        framesAccepted=len(agg["acceptedIndices"]),
        framesRejectedConsistency=len(agg["rejectedIndices"]),
        timings={"totalMs": round(tot_total, 2), "detectMs": round(tot_detect, 2), "embedMs": round(tot_embed, 2)},
    )


@app.post(
    "/v1/aggregate",
    response_model=AggregateResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def aggregate_endpoint(req: AggregateRequest) -> AggregateResponse:
    provider = get_provider()
    if req.modelVersion != provider.model_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Model version mismatch. Refusing to aggregate incompatible embeddings.",
        )
    res = aggregate_embeddings(
        req.embeddings,
        req.weights or None,
        expected_dim=provider.embedding_dim,
        min_pairwise_cosine=req.minPairwiseCosine,
    )
    return AggregateResponse(
        modelVersion=provider.model_version,
        embeddingDim=provider.embedding_dim,
        **res,
    )


@app.post(
    "/v1/match",
    response_model=MatchResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def match_endpoint(req: MatchRequest) -> MatchResponse:
    provider = get_provider()
    if req.modelVersion != provider.model_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Model version mismatch. Refusing cross-model similarity matching.",
        )
    try:
        res = search_event_vectors(
            query_embedding=req.queryEmbedding,
            candidates=[(c.photoId, c.embedding) for c in req.candidates],
            expected_dim=provider.embedding_dim,
            threshold=req.threshold,
            engine=req.engine,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return MatchResponse(
        eventId=req.eventId,
        modelVersion=provider.model_version,
        threshold=req.threshold,
        **res,
    )


@app.post(
    "/v1/diagnostics/decode",
    dependencies=[Depends(verify_internal_api_key)],
)
async def diagnostics_decode(file: UploadFile = File(...)) -> dict:
    """Dev-only orientation verification: decodes bytes via Pillow+OpenCV without persisting to disk."""
    settings = get_settings()
    if settings.is_production:
        raise HTTPException(status_code=404, detail="Diagnostic endpoint disabled in production.")
    raw = await file.read()
    try:
        decoded = decode_image_bytes(raw, max_bytes=10 * 1024 * 1024, max_pixels=settings.ai_max_image_pixels)
    except ImageValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    ok, buf = cv2.imencode(".jpg", decoded.bgr, [cv2.IMWRITE_JPEG_QUALITY, 85])
    if not ok:
        raise HTTPException(status_code=500, detail="Failed to encode decoded frame.")
    return {
        "width": decoded.width,
        "height": decoded.height,
        "format": decoded.fmt,
        "exifOrientation": decoded.exif_orientation,
        "previewDataUrl": "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii"),
    }
