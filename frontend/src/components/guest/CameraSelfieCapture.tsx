'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  RefreshCw,
  Upload,
  X,
  Sun,
  Focus,
  CheckCircle2,
  AlertCircle,
  SwitchCamera,
} from 'lucide-react';

interface CameraSelfieCaptureProps {
  selectedFile: File | null;
  previewUrl: string | null;
  onCapture: (file: File) => void;
  onCaptureBurst?: (files: File[]) => void;
  onClear: () => void;
  onError: (msg: string) => void;
  multiFrameEnabled?: boolean;
}

interface LiveQuality {
  brightness: number;
  sharpness: number;
  lightingOk: boolean;
  sharpOk: boolean;
  stable: boolean;
  hint: string;
}

/**
 * Shared single-source capture pipeline for both single-frame and multi-frame capture.
 * Guarantees identity transform (zero horizontal/vertical reflection or unintended rotation),
 * exact native sensor pixel dimensions, and JPEG output matching the live preview frame.
 */
async function captureVideoFrameToJpeg(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  filename: string
): Promise<File | null> {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return null;
  }
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
  );
  if (!blob) return null;
  return new File([blob], filename, { type: 'image/jpeg' });
}

export default function CameraSelfieCapture({
  previewUrl,
  onCapture,
  onCaptureBurst,
  onClear,
  onError,
  multiFrameEnabled = false,
}: CameraSelfieCaptureProps) {
  const [useCamera, setUseCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [capturedFacingMode, setCapturedFacingMode] = useState<'user' | 'environment' | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number } | null>(null);
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [autoCapture, setAutoCapture] = useState(false);
  const [isBurstCapturing, setIsBurstCapturing] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [quality, setQuality] = useState<LiveQuality | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const stableStreakRef = useRef(0);
  const analysisTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopAllTimers = useCallback(() => {
    if (analysisTimerRef.current) {
      clearInterval(analysisTimerRef.current);
      analysisTimerRef.current = null;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
    stableStreakRef.current = 0;
  }, []);

  const stopCamera = useCallback(() => {
    stopAllTimers();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    prevFrameRef.current = null;
    setVideoReady(false);
    setVideoDims(null);
    setQuality(null);
    setUseCamera(false);
  }, [stopAllTimers]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const syncVideoDimensions = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    setVideoDims({ w: video.videoWidth, h: video.videoHeight });
    setVideoReady(video.readyState >= 2);
  }, []);

  useEffect(() => {
    if (!useCamera) return;
    const onOrientationOrResize = () => syncVideoDimensions();
    window.addEventListener('resize', onOrientationOrResize);
    window.addEventListener('orientationchange', onOrientationOrResize);
    return () => {
      window.removeEventListener('resize', onOrientationOrResize);
      window.removeEventListener('orientationchange', onOrientationOrResize);
    };
  }, [useCamera, syncVideoDimensions]);

  const performCapture = useCallback(async () => {
    const video = videoRef.current;
    const canvas = captureCanvasRef.current;
    if (!video || !canvas) return;
    const modeAtCapture = facingMode;
    const file = await captureVideoFrameToJpeg(video, canvas, 'camera-selfie.jpg');
    if (!file) {
      onError('Could not capture photo. Please wait for the camera preview to stabilize and try again.');
      return;
    }
    setCapturedFacingMode(modeAtCapture);
    stopCamera();
    onCapture(file);
  }, [facingMode, onCapture, onError, stopCamera]);

  const performBurstCapture = useCallback(async () => {
    const video = videoRef.current;
    const canvas = captureCanvasRef.current;
    if (!video || !canvas || !onCaptureBurst) return;

    const modeAtCapture = facingMode;
    setIsBurstCapturing(true);
    stopAllTimers();
    const captured: File[] = [];
    try {
      for (let i = 0; i < 3; i++) {
        const file = await captureVideoFrameToJpeg(video, canvas, `camera-selfie-${i + 1}.jpg`);
        if (file) captured.push(file);
        if (i < 2) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
      if (captured.length === 0) {
        onError('Could not capture burst frames. Please try again.');
        return;
      }
      setCapturedFacingMode(modeAtCapture);
      stopCamera();
      onCaptureBurst(captured);
    } finally {
      setIsBurstCapturing(false);
    }
  }, [facingMode, onCaptureBurst, onError, stopAllTimers, stopCamera]);

  const startCameraStream = useCallback(
    async (mode: 'user' | 'environment') => {
      setCameraError('');
      setVideoReady(false);
      setVideoDims(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        const msg = 'Camera access requires HTTPS or a supported browser. Please upload a portrait file instead.';
        setCameraError(msg);
        onError(msg);
        return;
      }

      stopAllTimers();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        streamRef.current = stream;
        const activeSettings = stream.getVideoTracks()[0]?.getSettings();
        const resolvedFacing =
          activeSettings?.facingMode === 'environment'
            ? 'environment'
            : activeSettings?.facingMode === 'user'
            ? 'user'
            : mode;
        setFacingMode(resolvedFacing);
        setUseCamera(true);

        if (navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoCount = devices.filter((d) => d.kind === 'videoinput').length;
          setHasMultipleCameras(videoCount > 1);
        }
      } catch (err: unknown) {
        const name = (err as { name?: string })?.name || '';
        const msg =
          name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in your browser settings or upload a portrait file.'
            : name === 'NotFoundError'
            ? 'No camera detected on this device. Please upload a clear portrait photo.'
            : 'Unable to open camera. You can upload a JPEG, PNG, or WebP portrait instead.';
        setCameraError(msg);
        onError(msg);
        stopCamera();
      }
    },
    [onError, stopAllTimers, stopCamera]
  );

  // Bind stream once <video> mounts and explicitly trigger playback (iOS Safari reliability)
  useEffect(() => {
    if (useCamera && videoRef.current && streamRef.current) {
      const video = videoRef.current;
      video.srcObject = streamRef.current;
      video.play().catch(() => {});
    }
  }, [useCamera]);

  // Lightweight local-only frame quality analyzer (every 500ms, ZERO frames sent to backend!)
  useEffect(() => {
    if (!useCamera) return;

    analysisTimerRef.current = setInterval(() => {
      const video = videoRef.current;
      const canvas = analysisCanvasRef.current;
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth) return;

      const size = 96;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(video, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      const gray = new Uint8ClampedArray(size * size);
      let sum = 0;
      for (let i = 0; i < size * size; i++) {
        const idx = i * 4;
        const lum = Math.round(data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114);
        gray[i] = lum;
        sum += lum;
      }
      const brightness = sum / (size * size);

      let edgeSum = 0;
      let edgeCount = 0;
      for (let y = 16; y < size - 16; y += 2) {
        for (let x = 16; x < size - 16; x += 2) {
          const i = y * size + x;
          const lap = Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - size] - gray[i + size]);
          edgeSum += lap;
          edgeCount++;
        }
      }
      const sharpness = edgeCount > 0 ? edgeSum / edgeCount : 0;

      let diff = 100;
      if (prevFrameRef.current && prevFrameRef.current.length === gray.length) {
        let dSum = 0;
        for (let i = 0; i < gray.length; i += 4) {
          dSum += Math.abs(gray[i] - prevFrameRef.current[i]);
        }
        diff = dSum / (gray.length / 4);
      }
      prevFrameRef.current = gray;

      const lightingOk = brightness >= 50 && brightness <= 220;
      const sharpOk = sharpness >= 10;
      const stable = diff < 8;

      let hint = 'Center your face inside the oval and tap Capture';
      if (brightness < 50) hint = 'Too dark — move toward a light source';
      else if (brightness > 220) hint = 'Too bright — step away from direct glare';
      else if (!sharpOk) hint = 'Hold your phone steady for a sharper portrait';
      else if (!stable) hint = 'Hold still…';
      else hint = 'Lighting & sharpness look good!';

      setQuality({
        brightness: Math.round(brightness),
        sharpness: Math.round(sharpness),
        lightingOk,
        sharpOk,
        stable,
        hint,
      });

      if (autoCapture && lightingOk && sharpOk && stable) {
        stableStreakRef.current += 1;
        if (stableStreakRef.current >= 2 && !countdownTimerRef.current) {
          let remaining = 3;
          setCountdown(remaining);
          countdownTimerRef.current = setInterval(() => {
            remaining -= 1;
            if (remaining <= 0) {
              stopAllTimers();
              void performCapture();
            } else {
              setCountdown(remaining);
            }
          }, 800);
        }
      } else if (countdownTimerRef.current) {
        stopAllTimers();
      } else {
        stableStreakRef.current = 0;
      }
    }, 500);

    return () => {
      if (analysisTimerRef.current) {
        clearInterval(analysisTimerRef.current);
        analysisTimerRef.current = null;
      }
    };
  }, [useCamera, autoCapture, performCapture, stopAllTimers]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      onError('Please upload a JPEG, PNG, or WebP portrait.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onError('Selfie file must be 10 MB or smaller.');
      return;
    }
    setCapturedFacingMode(null);
    stopCamera();
    onCapture(file);
  };

  const handleSwitchCamera = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    void startCameraStream(next);
  };

  return (
    <div className="space-y-3">
      <div className="relative aspect-[3/4] sm:aspect-square max-w-[360px] mx-auto rounded-2xl border border-[#D9CEC2] bg-[#F2E9DF] flex flex-col items-center justify-center overflow-hidden shadow-sm">
        {useCamera ? (
          <div className="relative w-full h-full bg-black flex flex-col items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={syncVideoDimensions}
              onResize={syncVideoDimensions}
              style={{ transform: facingMode === 'user' ? 'scaleX(-1)' : 'none' }}
              className="w-full h-full object-contain bg-black"
            />

            {/* Face Positioning Oval Guide */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`w-[62%] h-[68%] rounded-full border-2 border-dashed transition-colors ${
                  quality?.lightingOk && quality?.sharpOk ? 'border-emerald-400' : 'border-white/75'
                } shadow-[0_0_0_9999px_rgba(0,0,0,0.32)]`}
              />
            </div>

            {/* Top Controls: Switch camera, lens badge & Auto-capture toggle */}
            <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20">
              <button
                type="button"
                onClick={() => setAutoCapture((v) => !v)}
                className={`px-3 py-1.5 rounded-full text-[10px] font-medium uppercase tracking-wider backdrop-blur-md transition-colors ${
                  autoCapture
                    ? 'bg-[#B95F2C] text-white'
                    : 'bg-black/50 text-white/90 hover:bg-black/70'
                }`}
              >
                Auto {autoCapture ? 'On' : 'Off'}
              </button>

              <span className="px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md text-[10px] text-white/85 font-mono">
                {facingMode === 'user' ? 'Front' : 'Rear'}
                {videoDims ? ` · ${videoDims.w}×${videoDims.h}` : ''}
              </span>

              {hasMultipleCameras && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  aria-label="Switch camera"
                  className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/70"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Auto-capture countdown */}
            {countdown !== null && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
                <span className="w-20 h-20 rounded-full bg-black/60 backdrop-blur text-white font-serif text-5xl flex items-center justify-center">
                  {countdown}
                </span>
              </div>
            )}

            {/* Live Quality Feedback Pill */}
            {quality && (
              <div className="absolute bottom-[74px] left-3 right-3 z-20 flex flex-col items-center gap-1.5">
                <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-black/65 backdrop-blur text-[10px] text-white">
                  <Sun className={`w-3 h-3 ${quality.lightingOk ? 'text-emerald-400' : 'text-amber-300'}`} />
                  <span>{quality.lightingOk ? 'Light OK' : 'Adjust light'}</span>
                  <span className="opacity-40">|</span>
                  <Focus className={`w-3 h-3 ${quality.sharpOk ? 'text-emerald-400' : 'text-amber-300'}`} />
                  <span>{quality.sharpOk ? 'Sharp' : 'Steady'}</span>
                </div>
                <p className="text-[11px] text-white/95 bg-black/55 backdrop-blur px-3 py-0.5 rounded-full text-center">
                  {quality.hint}
                </p>
              </div>
            )}

            {/* Capture / Cancel Controls */}
            <div className="absolute bottom-4 left-0 right-0 flex items-center justify-center gap-2.5 z-20">
              {multiFrameEnabled && onCaptureBurst ? (
                <button
                  type="button"
                  disabled={!videoReady || isBurstCapturing}
                  onClick={() => void performBurstCapture()}
                  className="px-5 py-2.5 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] disabled:opacity-50 text-white text-xs font-medium uppercase tracking-wider shadow-lg transition-all"
                >
                  {isBurstCapturing ? 'Scanning…' : 'Scan 3 Frames'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!videoReady}
                  onClick={() => void performCapture()}
                  className="px-6 py-2.5 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] disabled:opacity-50 text-white text-xs font-medium uppercase tracking-wider shadow-lg transition-all"
                >
                  Capture
                </button>
              )}
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-2.5 rounded-full bg-white/20 backdrop-blur text-white text-xs font-medium uppercase tracking-wider hover:bg-white/30 transition-all"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : previewUrl ? (
          <div className="relative w-full h-full bg-black flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Portrait Preview"
              style={{ transform: capturedFacingMode === 'user' ? 'scaleX(-1)' : 'none' }}
              className="w-full h-full object-contain"
            />
            <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-emerald-700/90 text-white text-[10px] uppercase tracking-wider flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Ready to scan</span>
            </div>
            <button
              type="button"
              aria-label="Retake portrait"
              onClick={() => {
                setCapturedFacingMode(null);
                onClear();
                void startCameraStream(facingMode);
              }}
              className="absolute bottom-3 left-3 px-4 py-2 rounded-full bg-black/65 backdrop-blur text-white text-[11px] uppercase tracking-wider flex items-center gap-1.5 hover:bg-black/80"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retake</span>
            </button>
            <button
              type="button"
              aria-label="Remove portrait preview"
              onClick={() => {
                setCapturedFacingMode(null);
                onClear();
              }}
              className="absolute top-3 right-3 p-2 bg-black/55 backdrop-blur-md rounded-full text-white hover:bg-black/75 transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="text-center p-6 space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#FAF7F2] border border-[#D9CEC2] flex items-center justify-center mx-auto text-[#B95F2C]">
              <Camera className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#29241F] font-sans">
                Position Your Face Clearly
              </p>
              <p className="text-[11px] text-[#766B60] font-sans max-w-[230px] mx-auto leading-relaxed">
                Look straight into good light without sunglasses or other faces in the frame.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void startCameraStream('user')}
                className="px-5 py-2.5 rounded-full bg-[#B95F2C] text-white text-xs font-medium uppercase tracking-wider hover:bg-[#9F4D23] transition-all flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Use Camera</span>
              </button>
              <label className="px-5 py-2.5 rounded-full bg-[#FAF7F2] border border-[#D9CEC2] text-[#29241F] text-xs font-medium uppercase tracking-wider hover:bg-[#EAE0D4] transition-all cursor-pointer flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload File</span>
                <input
                  type="file"
                  onChange={handleFileChange}
                  className="hidden"
                  accept="image/jpeg,image/png,image/webp"
                />
              </label>
            </div>
            {cameraError && (
              <p role="alert" className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 flex items-start gap-1.5 text-left">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{cameraError}</span>
              </p>
            )}
          </div>
        )}
        <canvas ref={captureCanvasRef} className="hidden" />
        <canvas ref={analysisCanvasRef} className="hidden" />
      </div>

      <p className="text-[10px] text-[#766B60] text-center font-sans leading-relaxed">
        Front-camera live and confirmation previews are mirrored for natural framing; rear preview and all uploaded
        image bytes preserve natural non-mirrored orientation. Nothing is uploaded until you check consent and submit.
      </p>
    </div>
  );
}
