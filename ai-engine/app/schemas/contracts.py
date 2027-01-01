from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class BoundingBox(BaseModel):
    x: int
    y: int
    width: int
    height: int


class DetectedFaceOut(BaseModel):
    box: BoundingBox
    confidence: float
    landmarks: list[list[float]]
    embedding: list[float]
    normMode: Literal["l2_unit"] = "l2_unit"
    source: Literal["global", "tile"] = "global"
    yawRatio: float = 1.0


class TimingsOut(BaseModel):
    totalMs: float
    detectMs: float
    embedMs: float


class DetectAndEmbedResponse(BaseModel):
    modelVersion: str
    provider: str
    embeddingDim: int
    tiledEscalated: bool = False
    exifOrientation: int = 1
    imageWidth: int
    imageHeight: int
    timings: TimingsOut
    faces: list[DetectedFaceOut]


class SelfieExtractResponse(BaseModel):
    success: bool
    error: str | None = None
    message: str | None = None
    modelVersion: str
    provider: str
    embeddingDim: int
    confidence: float | None = None
    embedding: list[float] | None = None
    normMode: Literal["l2_unit"] = "l2_unit"
    quality: dict | None = None
    framesReceived: int = 1
    framesAccepted: int = 0
    framesRejectedConsistency: int = 0
    timings: TimingsOut | None = None


class FaceCandidate(BaseModel):
    photoId: str
    embedding: list[float]


class MatchRequest(BaseModel):
    eventId: str = Field(..., min_length=1, max_length=128)
    modelVersion: str = Field(..., min_length=1, max_length=128)
    queryEmbedding: list[float]
    candidates: list[FaceCandidate]
    threshold: float = Field(..., ge=0.05, le=0.99)
    engine: Literal["numpy", "faiss"] = "numpy"


class MatchedPhotoScore(BaseModel):
    photoId: str
    score: float


class MatchResponse(BaseModel):
    eventId: str
    modelVersion: str
    searchEngine: str
    threshold: float
    evaluatedFaces: int
    matchedPhotoIds: list[str]
    scores: list[MatchedPhotoScore]
    searchLatencyMs: float


class AggregateRequest(BaseModel):
    modelVersion: str
    embeddings: list[list[float]]
    weights: list[float] = Field(default_factory=list)
    minPairwiseCosine: float = Field(default=0.45, ge=0.1, le=0.95)


class AggregateResponse(BaseModel):
    modelVersion: str
    embeddingDim: int
    embedding: list[float] | None
    acceptedIndices: list[int]
    rejectedIndices: list[int]
    anchorIndex: int | None = None


class HealthResponse(BaseModel):
    status: str
    provider: str
    modelVersion: str
    embeddingDim: int
    modelsLoaded: bool
    adaptiveTiling: bool
    license: str
