'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import type { CinematicPhotoItem } from './CinematicModal';
import styles from '@/styles/cinematic.module.css';

interface GalleryWalkthroughProps {
  photos: CinematicPhotoItem[];
  onOpenPhoto: (index: number) => void;
}

const CORRIDOR_FRAMES = Array.from({ length: 7 }, (_, i) => [
  { side: -1, depthIdx: i, photoIdx: i % 6 },
  { side: 1, depthIdx: i, photoIdx: (i + 2) % 6 },
]).flat();

function useIsMobileCorridor(): boolean | null {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia('(max-width: 640px)');
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia('(max-width: 640px)').matches,
    () => null
  );
}

export default function GalleryWalkthrough({ photos, onOpenPhoto }: GalleryWalkthroughProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const isMobile = useIsMobileCorridor();
  const [walk, setWalk] = useState(0);
  const [mobileIdx, setMobileIdx] = useState(0);
  const [nearViewport, setNearViewport] = useState(false);
  const dragStartRef = useRef<{ x: number; walk: number } | null>(null);
  const mobileSwipeRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNearViewport(true);
          io.disconnect();
        }
      },
      { rootMargin: '500px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const clampWalk = (v: number) => Math.min(100, Math.max(0, v));

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartRef.current = { x: e.clientX, walk };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const delta = (dragStartRef.current.x - e.clientX) * 0.16;
    setWalk(clampWalk(dragStartRef.current.walk + delta));
  };

  const onPointerUp = () => {
    dragStartRef.current = null;
  };

  const stepMobile = (delta: number) => {
    setMobileIdx((cur) => (cur + delta + photos.length) % photos.length);
  };

  const onMobileTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (t) mobileSwipeRef.current = { x: t.clientX, y: t.clientY };
  };

  const onMobileTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = mobileSwipeRef.current;
    mobileSwipeRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      stepMobile(dx < 0 ? 1 : -1);
    }
  };

  return (
    <section id="gallery" ref={sectionRef} className={`${styles.chapter} ${styles.gallerySection}`}>
      {/* Desktop / Tablet 3D Exhibition Corridor — mounted ONLY on non-mobile when near viewport */}
      {isMobile === false && nearViewport && (
        <div
          className={styles.galleryStage}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
        >
          <div
            className={styles.corridor}
            style={{ transform: `translateZ(${walk * 19}px)` }}
          >
            <div className={`${styles.corridorWall} ${styles.wallLeft}`} />
            <div className={`${styles.corridorWall} ${styles.wallRight}`} />
            <div className={`${styles.corridorWall} ${styles.wallFloor}`} />
            <div className={`${styles.corridorWall} ${styles.wallCeiling}`} />

            <div className={styles.endWall}>
              <button
                type="button"
                onClick={() => onOpenPhoto(4 % photos.length)}
                aria-label={`Open ${photos[4 % photos.length].caption}`}
                className={styles.endFrame}
              >
                <Image
                  src={photos[4 % photos.length].src}
                  alt={photos[4 % photos.length].alt}
                  fill
                  loading="lazy"
                  sizes="250px"
                  className="object-cover"
                />
              </button>
            </div>

            {CORRIDOR_FRAMES.map(({ side, depthIdx, photoIdx }) => {
              const item = photos[photoIdx % photos.length];
              const tx = side * 330 - 110;
              const tz = 80 - depthIdx * 350;
              const ry = -side * 90;
              return (
                <button
                  key={`${side}-${depthIdx}`}
                  type="button"
                  onClick={() => onOpenPhoto(photoIdx % photos.length)}
                  aria-label={`Open framed wedding photograph: ${item.caption}`}
                  className={styles.corridorFrame}
                  style={{
                    transform: `translate3d(${tx}px, -145px, ${tz}px) rotateY(${ry}deg)`,
                  }}
                >
                  <Image
                    src={item.src}
                    alt={item.alt}
                    fill
                    loading="lazy"
                    sizes="220px"
                    className="object-cover"
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile Illuminated CSS 3D Photographic Corridor — mounted ONLY on mobile when near viewport */}
      {isMobile === true && nearViewport && (
        <div
          className={styles.mobileCorridor}
          onTouchStart={onMobileTouchStart}
          onTouchEnd={onMobileTouchEnd}
          aria-label="Mobile exhibition corridor"
        >
          <div className={styles.mobileCorridorFloor} aria-hidden="true" />
          <div className={styles.mobileCorridorStage}>
            {photos.map((item, idx) => {
              const rawDiff = idx - mobileIdx;
              let offset = rawDiff;
              if (offset > photos.length / 2) offset -= photos.length;
              if (offset < -photos.length / 2) offset += photos.length;
              const abs = Math.abs(offset);
              const isHidden = abs > 2;

              const tx = offset * 64;
              const tz = -abs * 115;
              const ry = -offset * 34;
              const scale = Math.max(0.66, 1 - abs * 0.16);
              const opacity = isHidden ? 0 : Math.max(0.32, 1 - abs * 0.34);

              return (
                <button
                  key={item.src}
                  type="button"
                  onClick={() => {
                    if (offset === 0) {
                      onOpenPhoto(idx);
                    } else {
                      setMobileIdx(idx);
                    }
                  }}
                  aria-label={offset === 0 ? `Open ${item.caption} in fullscreen` : `Focus ${item.caption}`}
                  className={`${styles.mobileCorridorFrame} ${offset === 0 ? styles.mobileCorridorFrameActive : ''}`}
                  style={{
                    transform: `translate3d(-50%, -50%, 0) translateX(${tx}%) translateZ(${tz}px) rotateY(${ry}deg) scale(${scale})`,
                    opacity,
                    zIndex: 10 - abs,
                    pointerEvents: isHidden ? 'none' : 'auto',
                  }}
                >
                  <div className={styles.mobileFrameSpotlight} aria-hidden="true" />
                  <div className={styles.mobileFramePhoto}>
                    <Image
                      src={item.src}
                      alt={item.alt}
                      fill
                      loading="lazy"
                      sizes="(max-width: 640px) 62vw, 280px"
                      className="object-cover"
                    />
                  </div>
                  <span className={styles.mobileFrameCaption}>{item.caption}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.mobileCorridorControls}>
            <button
              type="button"
              onClick={() => stepMobile(-1)}
              aria-label="Previous gallery photograph"
              className={styles.walkBtn}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className={styles.mobileCorridorCount} aria-live="polite">
              0{mobileIdx + 1} / 0{photos.length}
            </span>
            <button
              type="button"
              onClick={() => stepMobile(1)}
              aria-label="Next gallery photograph"
              className={styles.walkBtn}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className={styles.galleryCopy}>
        <p className={styles.eyebrow}>The private exhibition</p>
        <h2 className={styles.headingLG}>
          Step inside
          <br />
          <em>our gallery.</em>
        </h2>
        <p className={`${styles.bodyCopy} mt-3`}>
          The closer you look, the more you feel. Select any illuminated frame to view it closely.
        </p>

        <div className={styles.walkControls}>
          <button
            type="button"
            onClick={() => setWalk((v) => clampWalk(v - 14))}
            aria-label="Walk backward in gallery"
            className={styles.walkBtn}
          >
            <Minus className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(walk)}
            onChange={(e) => setWalk(Number(e.target.value))}
            aria-label="Gallery walkthrough depth"
            className={styles.walkSlider}
          />
          <button
            type="button"
            onClick={() => setWalk((v) => clampWalk(v + 14))}
            aria-label="Walk forward in gallery"
            className={styles.walkBtn}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
        <span className={`${styles.mutedText} ${styles.walkDesktopHint}`}>
          Drag sideways or use the controls to walk through the corridor.
        </span>
        <span className={`${styles.mutedText} ${styles.walkMobileHint}`}>
          Swipe sideways or tap any illuminated frame to inspect it.
        </span>
      </div>
    </section>
  );
}
