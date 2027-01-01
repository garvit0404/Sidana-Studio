'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { RotateCcw, Pause, Play, Move3d } from 'lucide-react';
import styles from '@/styles/cinematic.module.css';

const Mandap3DCanvas = dynamic(() => import('./Mandap3DCanvas'), {
  ssr: false,
});

interface MandapSceneProps {
  reducedMotion: boolean;
}

const emptySubscribe = () => () => {};
function useIsClientWebGLSupported(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => {
      try {
        const test = document.createElement('canvas');
        return Boolean(test.getContext('webgl2') || test.getContext('webgl'));
      } catch {
        return false;
      }
    },
    () => false
  );
}

export default function MandapScene({ reducedMotion }: MandapSceneProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [inView, setInView] = useState(false);
  const [imgNear, setImgNear] = useState(false);
  const webglSupported = useIsClientWebGLSupported();
  const [webglFailed, setWebglFailed] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [hasActivated, setHasActivated] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    // Defer mandap fallback image until user scrolls within 120px so hero LCP downloads uncontested
    const imgIo = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setImgNear(true);
          imgIo.disconnect();
        }
      },
      { rootMargin: '120px 0px' }
    );
    imgIo.observe(el);

    // Defer heavy 3D mandap WebGL initialization until the user actually scrolls toward #story
    // (prevents blocking initial hero paint/TBT while still loading promptly on scroll/click)
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.isIntersecting && entry.intersectionRatio >= 0.08) {
          setHasActivated(true);
        }
      },
      { threshold: [0, 0.08], rootMargin: '0px' }
    );
    io.observe(el);
    return () => {
      imgIo.disconnect();
      io.disconnect();
    };
  }, []);

  const handleLoaded = useCallback(() => setSceneReady(true), []);
  const handleError = useCallback(() => {
    setWebglFailed(true);
    setSceneReady(false);
  }, []);

  const shouldMount3D = webglSupported && !webglFailed && !reducedMotion && hasActivated;

  return (
    <section id="story" ref={sectionRef} className={`${styles.chapter} ${styles.ritual}`}>
      {/* Instant photorealistic fallback (remains visible during lazy-load, reduced motion, or WebGL fallback) */}
      <div
        className={styles.ritualMedia}
        style={{
          opacity: sceneReady ? 0 : 1,
          transition: 'opacity 0.75s ease',
          pointerEvents: 'none',
        }}
      >
        {imgNear && (
          <Image
            src="/images/cinematic/mandap-real.webp"
            alt="Flower-decorated Indian wedding mandap glowing with warm candlelight"
            fill
            loading="lazy"
            fetchPriority="low"
            sizes="100vw"
            className="object-cover"
            style={{ objectPosition: 'center 52%' }}
          />
        )}
      </div>

      {/* Full 360° Interactive Real-Time 3D Mandap */}
      {shouldMount3D && (
        <div
          className={styles.mandap3DLayer}
          style={{
            opacity: sceneReady ? 1 : 0,
            transition: 'opacity 0.85s ease',
          }}
        >
          <Mandap3DCanvas
            active={inView}
            reduced={reducedMotion}
            resetSignal={resetSignal}
            autoRotate={autoRotate}
            onLoaded={handleLoaded}
            onError={handleError}
          />
        </div>
      )}

      {/* Subtle left scrim keeps editorial headline legible without blocking 360° pointer drag */}
      <div className={styles.ritualShade} aria-hidden="true" />

      <div className={styles.ritualCopy} style={{ pointerEvents: 'none' }}>
        <p className={styles.eyebrow}>The sacred moments</p>
        <h2 className={styles.headingLG}>
          Where two lives
          <br />
          <em>become one.</em>
        </h2>
        <p className={`${styles.bodyCopy} mt-5`}>
          Every ritual, every quiet promise, every lamp glowing through the night. We photograph not just what happens, but how it feels to be there.
        </p>
      </div>

      {/* Minimal 360° interactive scene controls */}
      <div className={styles.mandapHud}>
        <span className={styles.mandapHintBadge}>
          <Move3d className="w-3.5 h-3.5 text-[#C9A56C]" />
          <span>{sceneReady ? 'Drag 360° to explore' : 'Loading 3D mandap...'}</span>
        </span>
        {sceneReady && (
          <div className={styles.mandapControlGroup}>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              aria-label={autoRotate ? 'Pause slow rotation' : 'Resume slow rotation'}
              aria-pressed={autoRotate}
              className={styles.mandapCtrlBtn}
            >
              {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{autoRotate ? 'Pause' : 'Orbit'}</span>
            </button>
            <button
              type="button"
              onClick={() => setResetSignal((n) => n + 1)}
              aria-label="Reset 3D mandap camera view"
              className={styles.mandapCtrlBtn}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
