'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { CinematicPhotoItem } from './CinematicModal';
import styles from '@/styles/cinematic.module.css';

interface FloatingGalleryProps {
  photos: CinematicPhotoItem[];
  onOpenPhoto: (index: number) => void;
  reducedMotion: boolean;
}

const FAN_INDICES = [3, 2, 0, 1, 5];
const CARD_CLASSES = [styles.card0, styles.card1, styles.card2, styles.card3, styles.card4];

export default function FloatingGallery({
  photos,
  onOpenPhoto,
  reducedMotion,
}: FloatingGalleryProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const fanRef = useRef<HTMLDivElement | null>(null);
  const [imgsReady, setImgsReady] = useState(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setImgsReady(true);
          io.disconnect();
        }
      },
      { rootMargin: '450px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const sectionEl = sectionRef.current;
    const fanEl = fanRef.current;
    if (!sectionEl || !fanEl) return;

    let rafId = 0;

    const update = () => {
      rafId = 0;
      if (window.innerWidth <= 640) {
        fanEl.style.transform = '';
        return;
      }
      const h = Math.max(1, window.innerHeight);
      const r = sectionEl.getBoundingClientRect();
      if (r.bottom < -100 || r.top > h + 100) return;
      const offset = Math.min(36, Math.max(-24, (r.top - h * 0.16) * 0.06));
      fanEl.style.transform = `translate3d(0, ${offset}px, 0)`;
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [reducedMotion]);

  return (
    <section id="portfolio" ref={sectionRef} className={`${styles.chapter} ${styles.portraits}`}>
      <div className={styles.sectionHeading}>
        <p className={styles.eyebrow}>The stories we tell</p>
        <h2 className={styles.headingLG}>
          Love, in <em>every frame.</em>
        </h2>
      </div>

      <div ref={fanRef} className={styles.photoFan}>
        {FAN_INDICES.map((photoIdx, slotIdx) => {
          const item = photos[photoIdx % photos.length];
          return (
            <button
              key={photoIdx}
              type="button"
              onClick={() => onOpenPhoto(photoIdx % photos.length)}
              aria-label={`Open ${item.caption}`}
              className={`${styles.fanCard} ${CARD_CLASSES[slotIdx]}`}
            >
              <div className={styles.fanCardImageWrap}>
                {imgsReady && (
                  <Image
                    src={item.src}
                    alt={item.alt}
                    fill
                    loading="lazy"
                    fetchPriority="low"
                    sizes="(max-width: 640px) 46vw, (max-width: 1024px) 22vw, 280px"
                    className="object-cover"
                  />
                )}
              </div>
              <span className={styles.fanCardCaption}>{item.caption}</span>
            </button>
          );
        })}
      </div>

      <div className="text-center space-y-5 mt-4 relative z-10">
        <p className={styles.mutedText}>
          Select any photograph to inspect it in fullscreen. Preview images are illustrative until replaced with final studio archives.
        </p>
        <Link href="/gallery" className={styles.btnOutline}>
          <span>View Full Gallery</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </section>
  );
}
