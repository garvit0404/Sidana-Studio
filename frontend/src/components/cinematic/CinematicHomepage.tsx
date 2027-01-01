'use client';

import { useEffect, useRef, useState } from 'react';
import CinematicNavbar from './CinematicNavbar';
import CameraHero from './CameraHero';
import MandapScene from './MandapScene';
import FloatingGallery from './FloatingGallery';
import GalleryWalkthrough from './GalleryWalkthrough';
import FilmsShowcase from './FilmsShowcase';
import ChandelierScene from './ChandelierScene';
import InteractiveAlbum from './InteractiveAlbum';
import CinematicServices from './CinematicServices';
import PhotoAccessSection from './PhotoAccessSection';
import CinematicTestimonials from './CinematicTestimonials';
import BookingSection from './BookingSection';
import CinematicFooter from './CinematicFooter';
import CinematicModal, { type CinematicPhotoItem } from './CinematicModal';
import styles from '@/styles/cinematic.module.css';

// Approved reference portfolio assets (fallback cleanly to existing studio images if needed)
const PORTFOLIO_PHOTOS: CinematicPhotoItem[] = [
  { src: '/images/cinematic/photo0.jpg', alt: 'Wedding couple portrait', caption: 'The promise', note: 'Illustrative preview photography' },
  { src: '/images/cinematic/photo1.jpg', alt: 'Intimate quiet wedding moment', caption: 'The quiet', note: 'Illustrative preview photography' },
  { src: '/images/cinematic/photo2.jpg', alt: 'Bridal portrait', caption: 'The bride', note: 'Illustrative preview photography' },
  { src: '/images/cinematic/photo3.jpg', alt: 'Ceremony details', caption: 'The little things', note: 'Illustrative preview photography' },
  { src: '/images/cinematic/photo4.jpg', alt: 'Framed ceremonial portrait', caption: 'Timeless vows', note: 'Illustrative preview photography' },
  { src: '/images/cinematic/photo5.jpg', alt: 'Wedding celebration joy', caption: 'The celebration', note: 'Illustrative preview photography' },
];

export default function CinematicHomepage() {
  const [activePhotoIndex, setActivePhotoIndex] = useState<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const progressRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Match document overscroll backdrop strictly while homepage is mounted; restore on route exit
  useEffect(() => {
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.backgroundColor = '#100e0d';
    document.body.style.backgroundColor = '#100e0d';
    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg;
      document.body.style.backgroundColor = prevBodyBg;
    };
  }, []);

  useEffect(() => {
    const bar = progressRef.current;
    if (!bar) return;

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / max));
      bar.style.transform = `scaleX(${ratio})`;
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
  }, []);

  return (
    <div className={styles.cinematicRoot}>
      <div className={styles.progressRail} aria-hidden="true">
        <div ref={progressRef} className={styles.progressFill} style={{ transform: 'scaleX(0)' }} />
      </div>

      <CinematicNavbar />

      <main>
        <CameraHero reducedMotion={reducedMotion} />
        <MandapScene reducedMotion={reducedMotion} />
        <FloatingGallery
          photos={PORTFOLIO_PHOTOS}
          onOpenPhoto={setActivePhotoIndex}
          reducedMotion={reducedMotion}
        />
        <GalleryWalkthrough
          photos={PORTFOLIO_PHOTOS}
          onOpenPhoto={setActivePhotoIndex}
        />
        <FilmsShowcase photos={PORTFOLIO_PHOTOS} />
        <ChandelierScene reducedMotion={reducedMotion} />
        <InteractiveAlbum
          photos={PORTFOLIO_PHOTOS}
          reducedMotion={reducedMotion}
        />
        <CinematicServices />
        <PhotoAccessSection />
        <CinematicTestimonials photos={PORTFOLIO_PHOTOS} />
        <BookingSection />
      </main>

      <CinematicFooter />

      <CinematicModal
        items={PORTFOLIO_PHOTOS}
        activeIndex={activePhotoIndex}
        onClose={() => setActivePhotoIndex(null)}
        onNavigate={setActivePhotoIndex}
      />
    </div>
  );
}
