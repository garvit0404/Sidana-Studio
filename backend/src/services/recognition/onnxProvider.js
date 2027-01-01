import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import faceService from '../faceService.js';
import {
  isValidEmbedding,
  normalizeEmbedding,
  cosineSimilarity,
  euclideanDistance,
  normalizedChordDistance,
} from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Commercially-licensed OpenCV Zoo ONNX Evaluation Provider
 * - Detector:  YuNet (face_detection_yunet_2023mar.onnx) — MIT License
 * - Recognizer: SFace (face_recognition_sface_2021dec.onnx) — Apache-2.0 License
 * - Runtime:   onnxruntime-node — MIT License
 *
 * NOTE: InsightFace buffalo_l (SCRFD / ArcFace w600k_r50) is NOT used here because
 * its pretrained weights are non-commercial research-only without a paid license.
 *
 * Enabled ONLY via RECOGNITION_ENGINE=onnx (evaluation feature flag) or direct import.
 */

const MODEL_VERSION = 'opencv-zoo-yunet2023mar-sface2021dec-v1';
const EMBEDDING_DIM = 128;

// Standard 5-point ArcFace/SFace 112x112 reference template
const SFACE_TEMPLATE_112 = [
  [38.2946, 51.6963], // right eye (viewer's left)
  [73.5318, 51.5014], // left eye (viewer's right)
  [56.0252, 71.7366], // nose tip
  [41.5493, 92.3655], // right mouth corner
  [70.7299, 92.2041], // left mouth corner
];

const getOnnxDir = () =>
  process.env.ONNX_MODELS_PATH
    ? path.resolve(process.env.ONNX_MODELS_PATH)
    : path.resolve(__dirname, '../../models/onnx-eval');

const getDetectorPath = () => path.join(getOnnxDir(), 'face_detection_yunet_2023mar.onnx');
const getRecognizerPath = () => path.join(getOnnxDir(), 'face_recognition_sface_2021dec.onnx');

let ortModule = null;
let detSession = null;
let recSession = null;
let loadPromise = null;
let loadMeta = null;

async function ensureOrt() {
  if (ortModule) return ortModule;
  const imported = await import('onnxruntime-node');
  ortModule = imported.default || imported;
  return ortModule;
}

function getCpuThreads() {
  const raw = parseInt(process.env.ONNX_INTRA_OP_THREADS || '2', 10);
  return Number.isFinite(raw) && raw >= 1 && raw <= 8 ? raw : 2;
}

async function loadModels({ intraOpNumThreads = getCpuThreads() } = {}) {
  if (detSession && recSession) return loadMeta;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const t0 = Date.now();
    const detPath = getDetectorPath();
    const recPath = getRecognizerPath();
    if (!fs.existsSync(detPath) || !fs.existsSync(recPath)) {
      throw new Error(`ONNX evaluation models missing in ${getOnnxDir()}`);
    }

    const ort = await ensureOrt();
    const sessionOpts = {
      executionProviders: ['cpu'],
      graphOptimizationLevel: 'all',
      logSeverityLevel: 3, // suppress harmless OpenCV Zoo initializer-in-input warnings
      intraOpNumThreads,
      interOpNumThreads: 1,
    };

    detSession = await ort.InferenceSession.create(detPath, sessionOpts);
    recSession = await ort.InferenceSession.create(recPath, sessionOpts);
    loadMeta = {
      modelVersion: MODEL_VERSION,
      loadMs: Date.now() - t0,
      intraOpNumThreads,
      detInputs: detSession.inputNames,
      detOutputs: detSession.outputNames,
      recInputs: recSession.inputNames,
      recOutputs: recSession.outputNames,
    };
    return loadMeta;
  })().finally(() => {
    loadPromise = null;
  });

  return loadPromise;
}

function resetSessions() {
  detSession = null;
  recSession = null;
  loadMeta = null;
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter === 0) return 0;
  const areaA = a.width * a.height;
  const areaB = b.width * b.height;
  return inter / (areaA + areaB - inter);
}

function nms(detections, iouThresh = 0.3) {
  const sorted = [...detections].sort((a, b) => b.confidence - a.confidence);
  const kept = [];
  for (const det of sorted) {
    if (kept.every((k) => iou(k.box, det.box) < iouThresh)) {
      kept.push(det);
    }
  }
  return kept;
}

/**
 * Pure-JS 2D similarity transform (Umeyama least squares, scale + rotation + translation, no reflection).
 * Maps source 5 facial landmarks -> destination 112x112 canonical template.
 */
function estimateSimilarityTransform(srcPts, dstPts) {
  const n = srcPts.length;
  let mx = 0, my = 0, gx = 0, gy = 0;
  for (let i = 0; i < n; i++) {
    mx += srcPts[i][0];
    my += srcPts[i][1];
    gx += dstPts[i][0];
    gy += dstPts[i][1];
  }
  mx /= n; my /= n; gx /= n; gy /= n;

  let varSrc = 0;
  let c00 = 0, c01 = 0, c10 = 0, c11 = 0;
  for (let i = 0; i < n; i++) {
    const sx = srcPts[i][0] - mx;
    const sy = srcPts[i][1] - my;
    const dx = dstPts[i][0] - gx;
    const dy = dstPts[i][1] - gy;
    varSrc += sx * sx + sy * sy;
    c00 += dx * sx;
    c01 += dx * sy;
    c10 += dy * sx;
    c11 += dy * sy;
  }

  if (varSrc < 1e-8) {
    return null;
  }

  // Optimal 2D proper rotation angle from closed-form SVD of 2x2 matrix
  const a = c00 + c11;
  const b = c10 - c01;
  const denom = Math.hypot(a, b);
  if (denom < 1e-8) return null;

  const cosT = a / denom;
  const sinT = b / denom;
  const scale = denom / varSrc;

  // Forward matrix dst = [s*cosT, -s*sinT; s*sinT, s*cosT] * src + [tx; ty]
  const tx = gx - scale * (cosT * mx - sinT * my);
  const ty = gy - scale * (sinT * mx + cosT * my);

  return { scale, cosT, sinT, tx, ty };
}

/**
 * Bilinear inverse-warp from oriented RGB Buffer -> CHW BGR Float32Array [1, 3, 112, 112] (0..255).
 */
function alignCropToBgrTensor(rgbData, imgW, imgH, landmarks112Src) {
  const tf = estimateSimilarityTransform(landmarks112Src, SFACE_TEMPLATE_112);
  if (!tf) return null;

  const outSize = 112;
  const plane = outSize * outSize;
  const tensor = new Float32Array(3 * plane);
  const invScale = 1 / tf.scale;

  for (let dy = 0; dy < outSize; dy++) {
    const y0 = dy - tf.ty;
    for (let dx = 0; dx < outSize; dx++) {
      const x0 = dx - tf.tx;
      const sx = invScale * (tf.cosT * x0 + tf.sinT * y0);
      const sy = invScale * (-tf.sinT * x0 + tf.cosT * y0);

      let r = 0, g = 0, b = 0;
      if (sx >= 0 && sx <= imgW - 1 && sy >= 0 && sy <= imgH - 1) {
        const xL = Math.floor(sx);
        const yT = Math.floor(sy);
        const xR = Math.min(imgW - 1, xL + 1);
        const yB = Math.min(imgH - 1, yT + 1);
        const fx = sx - xL;
        const fy = sy - yT;

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const i00 = (yT * imgW + xL) * 3;
        const i10 = (yT * imgW + xR) * 3;
        const i01 = (yB * imgW + xL) * 3;
        const i11 = (yB * imgW + xR) * 3;

        r = w00 * rgbData[i00] + w10 * rgbData[i10] + w01 * rgbData[i01] + w11 * rgbData[i11];
        g = w00 * rgbData[i00 + 1] + w10 * rgbData[i10 + 1] + w01 * rgbData[i01 + 1] + w11 * rgbData[i11 + 1];
        b = w00 * rgbData[i00 + 2] + w10 * rgbData[i10 + 2] + w01 * rgbData[i01 + 2] + w11 * rgbData[i11 + 2];
      }

      const idx = dy * outSize + dx;
      // SFace expects BGR channel order, raw 0..255 float values
      tensor[idx] = b;
      tensor[plane + idx] = g;
      tensor[2 * plane + idx] = r;
    }
  }

  return tensor;
}

function rgbRawToBgrChw(rgbData, width, height) {
  const plane = width * height;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const p = i * 3;
    out[i] = rgbData[p + 2]; // B
    out[plane + i] = rgbData[p + 1]; // G
    out[2 * plane + i] = rgbData[p]; // R
  }
  return out;
}

function decodeYuNetOutputs(outputs, detW, detH, scaleX, scaleY, scoreThreshold = 0.6) {
  const strides = [8, 16, 32];
  const rawDets = [];

  for (const stride of strides) {
    const cls = outputs[`cls_${stride}`];
    const obj = outputs[`obj_${stride}`];
    const bbox = outputs[`bbox_${stride}`];
    const kps = outputs[`kps_${stride}`];
    if (!cls || !obj || !bbox || !kps) {
      throw new Error(`YuNet output tensor missing for stride ${stride}`);
    }

    const cols = Math.floor(detW / stride);
    const rows = Math.floor(detH / stride);
    const clsData = cls.data;
    const objData = obj.data;
    const bboxData = bbox.data;
    const kpsData = kps.data;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const cScore = Math.max(0, Math.min(1, clsData[idx]));
        const oScore = Math.max(0, Math.min(1, objData[idx]));
        const score = Math.sqrt(cScore * oScore);
        if (score < scoreThreshold) continue;

        const bi = idx * 4;
        const cx = (c + bboxData[bi]) * stride;
        const cy = (r + bboxData[bi + 1]) * stride;
        const w = Math.exp(bboxData[bi + 2]) * stride;
        const h = Math.exp(bboxData[bi + 3]) * stride;

        const ki = idx * 10;
        const landmarks = [];
        for (let k = 0; k < 5; k++) {
          landmarks.push([
            (c + kpsData[ki + 2 * k]) * stride * scaleX,
            (r + kpsData[ki + 2 * k + 1]) * stride * scaleY,
          ]);
        }

        rawDets.push({
          confidence: Math.round(score * 1000) / 1000,
          box: {
            x: Math.round((cx - w / 2) * scaleX),
            y: Math.round((cy - h / 2) * scaleY),
            width: Math.round(w * scaleX),
            height: Math.round(h * scaleY),
          },
          landmarks,
        });
      }
    }
  }

  return nms(rawDets, 0.3);
}

/**
 * Run YuNet + SFace directly on an already-oriented raw RGB buffer (avoids re-decoding / PNG encoding).
 */
async function runYuNetOnRgbBuffer(rgbBuffer, width, height, { detInputSize = 640, scoreThreshold = 0.6 } = {}) {
  const ort = await ensureOrt();
  const scale = Math.min(detInputSize / width, detInputSize / height);
  const resizedW = Math.max(1, Math.round(width * scale));
  const resizedH = Math.max(1, Math.round(height * scale));

  const detImg = await sharp(rgbBuffer, { raw: { width, height, channels: 3 } })
    .resize(resizedW, resizedH, { fit: 'fill' })
    .extend({
      top: 0,
      left: 0,
      right: detInputSize - resizedW,
      bottom: detInputSize - resizedH,
      background: { r: 0, g: 0, b: 0 },
    })
    .raw()
    .toBuffer();

  const detTensor = new ort.Tensor(
    'float32',
    rgbRawToBgrChw(detImg, detInputSize, detInputSize),
    [1, 3, detInputSize, detInputSize]
  );

  const tDet0 = Date.now();
  const detOutputs = await detSession.run({ [detSession.inputNames[0]]: detTensor });
  const detectMs = Date.now() - tDet0;

  const detected = decodeYuNetOutputs(
    detOutputs,
    detInputSize,
    detInputSize,
    1 / scale,
    1 / scale,
    scoreThreshold
  ).filter((d) => d.box.width >= 24 && d.box.height >= 24);

  return { detected, detectMs };
}

/**
 * Quality-aware NMS for combining global 640 detections with 2x2 overlapping tile detections.
 * - Preserves unclipped global detections whenever the face is already well-resolved at global scale
 *   (min(w, h) * globalScale >= 40 px), preventing slight landmark jitter on medium/large faces (e.g. P04).
 * - Upgrades small global faces (< 40 px at global scale, e.g. P06) to higher-res tiled detections.
 * - Always keeps genuinely new unique faces discovered only in tiles.
 * - Penalizes detections clipped against image boundaries so clipped crops never overwrite clean ones.
 */
export function mergeTileDetections(detections, iouThresh = 0.35, opts = {}) {
  const { imgW = 0, imgH = 0, globalScale = 1 } = opts;

  const isClipped = (det) => {
    if (!imgW || !imgH) return false;
    return (
      det.box.x < 2 ||
      det.box.y < 2 ||
      det.box.x + det.box.width > imgW - 2 ||
      det.box.y + det.box.height > imgH - 2
    );
  };

  const rankScore = (det) => {
    const minSide = Math.min(det.box.width, det.box.height);
    const globalMinPx = minSide * globalScale;
    const isGlobal = det.source === 'global';
    const clippedPenalty = isClipped(det) ? 0.6 : 1.0;

    // Large/medium well-resolved global face beats slightly higher-conf tiled crop
    let sourceWeight = 1.0;
    if (isGlobal && !isClipped(det) && globalMinPx >= 40) {
      sourceWeight = 1.35;
    } else if (!isGlobal && globalMinPx < 40 && !isClipped(det)) {
      sourceWeight = 1.15;
    }

    return det.confidence * clippedPenalty * sourceWeight;
  };

  const sorted = [...detections].sort((a, b) => rankScore(b) - rankScore(a));
  const kept = [];
  for (const det of sorted) {
    if (kept.every((k) => iou(k.box, det.box) < iouThresh)) {
      kept.push(det);
    }
  }
  return kept;
}

/**
 * Quality-weighted L2-normalized mean embedding aggregation for multi-frame selfie scans.
 * - Picks the highest-weight frame as the consistency anchor.
 * - Drops outlier frames whose cosine similarity to the anchor falls below `minPairwiseCosine`
 *   so mixed-person bursts can NEVER blend into a poisoned vector.
 * - Never blindly accepts max similarity across frames.
 */
export function aggregateEmbeddings(embeddings, weights = [], { minPairwiseCosine = 0.45 } = {}) {
  if (!Array.isArray(embeddings) || embeddings.length === 0) {
    return { embedding: null, acceptedIndices: [], rejectedIndices: [] };
  }

  const normalized = embeddings.map((e, i) => ({
    idx: i,
    vec: normalizeEmbedding(e, EMBEDDING_DIM),
    weight: Number.isFinite(weights[i]) && weights[i] > 0 ? weights[i] : 1,
  })).filter((item) => isValidEmbedding(item.vec, EMBEDDING_DIM));

  if (normalized.length === 0) {
    return { embedding: null, acceptedIndices: [], rejectedIndices: embeddings.map((_, i) => i) };
  }

  // Sort by weight descending to pick highest-quality anchor frame
  const ordered = [...normalized].sort((a, b) => b.weight - a.weight);
  const anchor = ordered[0];
  const accepted = [anchor];
  const rejectedIndices = [];

  for (let i = 1; i < ordered.length; i++) {
    const candidate = ordered[i];
    const sim = cosineSimilarity(anchor.vec, candidate.vec);
    if (sim >= minPairwiseCosine) {
      accepted.push(candidate);
    } else {
      rejectedIndices.push(candidate.idx);
    }
  }

  const sum = new Array(EMBEDDING_DIM).fill(0);
  let totalW = 0;
  for (const item of accepted) {
    for (let d = 0; d < EMBEDDING_DIM; d++) {
      sum[d] += item.vec[d] * item.weight;
    }
    totalW += item.weight;
  }

  const avg = normalizeEmbedding(sum.map((v) => v / (totalW || 1)), EMBEDDING_DIM);
  return {
    embedding: isValidEmbedding(avg, EMBEDDING_DIM) ? avg : null,
    acceptedIndices: accepted.map((a) => a.idx),
    rejectedIndices,
    anchorIndex: anchor.idx,
  };
}

/**
 * Compute 2x2 overlapping tile windows with exact bounds containment.
 */
export function computeTileOffsets(width, height, overlap = 0.25) {
  const tileW = Math.min(width, Math.round(width * (0.5 + overlap / 2)));
  const tileH = Math.min(height, Math.round(height * (0.5 + overlap / 2)));
  return [
    { left: 0, top: 0, width: tileW, height: tileH },
    { left: Math.max(0, width - tileW), top: 0, width: tileW, height: tileH },
    { left: 0, top: Math.max(0, height - tileH), width: tileW, height: tileH },
    { left: Math.max(0, width - tileW), top: Math.max(0, height - tileH), width: tileW, height: tileH },
  ];
}

async function detectAndEmbed(imageInput, opts = {}) {
  const tStart = Date.now();
  await loadModels();
  const ort = await ensureOrt();

  const scoreThreshold = typeof opts.scoreThreshold === 'number' ? opts.scoreThreshold : 0.6;
  const detInputSize = 640; // face_detection_yunet_2023mar.onnx has static [1,3,640,640] input
  const adaptiveTiling = typeof opts.adaptiveTiling === 'boolean'
    ? opts.adaptiveTiling
    : process.env.ONNX_ADAPTIVE_TILING === 'true';

  const rawBuffer = Buffer.isBuffer(imageInput)
    ? imageInput
    : await fs.promises.readFile(imageInput);

  // Auto-orient EXIF BEFORE measuring, detecting, or aligning (zero flip/flop!)
  const oriented = await sharp(rawBuffer, { failOnError: true, limitInputPixels: 50_000_000 })
    .rotate()
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  const origW = oriented.info.width;
  const origH = oriented.info.height;
  if (origW < 32 || origH < 32) {
    return {
      modelVersion: MODEL_VERSION,
      embeddingDim: EMBEDDING_DIM,
      timings: { totalMs: Date.now() - tStart, detectMs: 0, alignMs: 0, embedMs: 0 },
      faces: [],
    };
  }

  const baseDet = await runYuNetOnRgbBuffer(oriented.data, origW, origH, { detInputSize, scoreThreshold });
  const globalScale = Math.min(detInputSize / origW, detInputSize / origH);
  let detectMs = baseDet.detectMs;
  let allDetected = baseDet.detected.map((d) => ({ ...d, source: 'global' }));
  let tiledEscalated = false;

  // Strategy E (Adaptive, Quality-Aware): escalate high-res group/small-face shots to 2x2 overlapping tiles
  // using the already-decoded full-res oriented buffer (zero PNG re-encoding!).
  const maxDim = Math.max(origW, origH);
  const hasSmallFace = baseDet.detected.some((d) => Math.min(d.box.width, d.box.height) < 65);
  if (adaptiveTiling && maxDim >= 1400 && (hasSmallFace || baseDet.detected.length >= 3 || baseDet.detected.length === 0)) {
    tiledEscalated = true;
    const tiles = computeTileOffsets(origW, origH, 0.25);
    for (const tile of tiles) {
      const tileRaw = await sharp(oriented.data, { raw: { width: origW, height: origH, channels: 3 } })
        .extract(tile)
        .raw()
        .toBuffer();
      const tileDet = await runYuNetOnRgbBuffer(tileRaw, tile.width, tile.height, { detInputSize, scoreThreshold });
      detectMs += tileDet.detectMs;
      for (const d of tileDet.detected) {
        allDetected.push({
          confidence: d.confidence,
          source: 'tile',
          box: {
            x: d.box.x + tile.left,
            y: d.box.y + tile.top,
            width: d.box.width,
            height: d.box.height,
          },
          landmarks: d.landmarks.map(([lx, ly]) => [lx + tile.left, ly + tile.top]),
        });
      }
    }
    allDetected = mergeTileDetections(allDetected, 0.35, {
      imgW: origW,
      imgH: origH,
      globalScale,
    });
  }

  const detected = allDetected.filter((d) => d.box.width >= 24 && d.box.height >= 24);

  let alignMs = 0;
  let embedMs = 0;
  const faces = [];

  for (const det of detected) {
    const tAlign0 = Date.now();
    // Always extract aligned 112x112 recognition crop from the ORIGINAL full-resolution oriented buffer!
    const cropTensorData = alignCropToBgrTensor(oriented.data, origW, origH, det.landmarks);
    alignMs += Date.now() - tAlign0;
    if (!cropTensorData) continue;

    const recTensor = new ort.Tensor('float32', cropTensorData, [1, 3, 112, 112]);
    const tEmb0 = Date.now();
    const recOutputs = await recSession.run({ [recSession.inputNames[0]]: recTensor });
    embedMs += Date.now() - tEmb0;

    const rawVec = Array.from(recOutputs[recSession.outputNames[0]].data);
    const normalized = normalizeEmbedding(rawVec, EMBEDDING_DIM);
    if (!isValidEmbedding(normalized, EMBEDDING_DIM)) continue;

    const dR = Math.abs(det.landmarks[2][0] - det.landmarks[0][0]);
    const dL = Math.abs(det.landmarks[1][0] - det.landmarks[2][0]);
    const yawRatio = Math.max(dR, dL) > 0 ? Math.min(dR, dL) / Math.max(dR, dL) : 1;

    faces.push({
      box: det.box,
      confidence: det.confidence,
      source: det.source || 'global',
      landmarks: det.landmarks.map(([x, y]) => [Math.round(x), Math.round(y)]),
      embedding: normalized,
      normMode: 'l2_unit',
      framing: {
        isExtremePose: yawRatio < 0.25,
        yawRatio: Math.round(yawRatio * 100) / 100,
      },
    });
  }

  return {
    modelVersion: MODEL_VERSION,
    embeddingDim: EMBEDDING_DIM,
    tiledEscalated,
    timings: {
      totalMs: Date.now() - tStart,
      detectMs,
      alignMs,
      embedMs,
    },
    faces,
  };
}

function isLoaded() {
  return Boolean(detSession && recSession);
}

/**
 * Strict single-face extraction & quality gate for guest selfies (ONNX YuNet + SFace).
 * Applies EXIF .rotate(), brightness/blur checks, single-face enforcement,
 * minimum face box (>= 60x60 px), detection confidence (>= 0.70), and pose/clipping guards.
 */
async function extractSingleFace(imageInput, minConfidence = 0.70) {
  const rawBuffer = Buffer.isBuffer(imageInput)
    ? imageInput
    : await fs.promises.readFile(imageInput);

  const orientedInfo = await sharp(rawBuffer, { failOnError: true, limitInputPixels: 50_000_000 })
    .rotate()
    .toBuffer({ resolveWithObject: true });

  const quality = await faceService.assessImageQuality(orientedInfo.data);
  if (quality.isTooDark) {
    return {
      success: false,
      error: 'POOR_LIGHTING',
      message: 'Image is too dark. Please move into brighter, even lighting and try again.',
      quality,
    };
  }
  if (quality.isOverexposed) {
    return {
      success: false,
      error: 'POOR_LIGHTING',
      message: 'Image is overexposed or washed out. Avoid standing directly against bright light.',
      quality,
    };
  }
  if (quality.isBlurry) {
    return {
      success: false,
      error: 'FACE_BLURRY',
      message: 'Image appears blurry. Hold your phone steady and retake your selfie.',
      quality,
    };
  }

  const result = await detectAndEmbed(orientedInfo.data, {
    scoreThreshold: Math.min(0.55, minConfidence),
    detInputSize: 640,
  });

  if (result.faces.length === 0) {
    return {
      success: false,
      error: 'NO_FACE_DETECTED',
      message: 'No usable face detected. Look straight into the camera with your face inside the oval guide.',
      quality,
    };
  }
  if (result.faces.length > 1) {
    return {
      success: false,
      error: 'MULTIPLE_FACES_DETECTED',
      message: `Detected ${result.faces.length} faces. Please capture a selfie with only yourself in the frame.`,
      faceCount: result.faces.length,
      quality,
    };
  }

  const face = result.faces[0];
  if (face.confidence < minConfidence) {
    return {
      success: false,
      error: 'LOW_CONFIDENCE',
      message: 'Face clarity is too low. Remove sunglasses/obstructions and ensure even front lighting.',
      confidence: face.confidence,
      quality,
    };
  }
  if (face.box.width < 60 || face.box.height < 60) {
    return {
      success: false,
      error: 'FACE_TOO_SMALL',
      message: 'Your face is too far from the camera. Move closer so your face fills the guide oval.',
      dimensions: face.box,
      quality,
    };
  }
  const marginX = Math.max(4, orientedInfo.info.width * 0.015);
  const marginY = Math.max(4, orientedInfo.info.height * 0.015);
  const isClipped =
    face.box.x < -marginX ||
    face.box.y < -marginY ||
    face.box.x + face.box.width > orientedInfo.info.width + marginX ||
    face.box.y + face.box.height > orientedInfo.info.height + marginY;
  if (isClipped) {
    return {
      success: false,
      error: 'FACE_CLIPPED',
      message: 'Part of your face is cropped at the edge. Center your entire face inside the oval guide.',
      quality,
    };
  }
  if (face.framing?.isExtremePose) {
    return {
      success: false,
      error: 'EXTREME_POSE',
      message: 'Please look straight toward the camera instead of turning sharply to the side.',
      yawRatio: face.framing.yawRatio,
      quality,
    };
  }

  return {
    success: true,
    face,
    embedding: face.embedding,
    confidence: face.confidence,
    quality,
    modelVersion: MODEL_VERSION,
    normMode: 'l2_unit',
    timings: result.timings,
  };
}

export const onnxProvider = {
  id: 'onnx',
  modelVersion: MODEL_VERSION,
  embeddingDim: EMBEDDING_DIM,
  defaultMetric: 'cosine',
  license: 'MIT (YuNet + onnxruntime-node) / Apache-2.0 (SFace) — commercial use permitted (review training-data provenance)',
  isAvailable: () => fs.existsSync(getDetectorPath()) && fs.existsSync(getRecognizerPath()),
  isLoaded,
  loadModels,
  resetSessions,
  extractSingleFace,
  detectFaces: async (imageInput, opts = {}) => {
    const res = await detectAndEmbed(imageInput, opts);
    return res.faces;
  },
  detectAndEmbed,
  computeTileOffsets,
  mergeTileDetections,
  aggregateEmbeddings,
  isValidEmbedding: (vec) => isValidEmbedding(vec, EMBEDDING_DIM),
  compare: (a, b, meta = {}) => ({
    cosine: cosineSimilarity(a, b, meta),
    euclidean: euclideanDistance(a, b, meta),
    chord: normalizedChordDistance(a, b, meta),
  }),
};

export default onnxProvider;
