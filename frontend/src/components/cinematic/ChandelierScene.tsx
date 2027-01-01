'use client';

import { useEffect, useRef } from 'react';
import DustParticles from './DustParticles';
import styles from '@/styles/cinematic.module.css';

interface ChandelierSceneProps {
  reducedMotion: boolean;
}

const ARMS = Array.from({ length: 10 }, (_, i) => i * 36);

export default function ChandelierScene({ reducedMotion }: ChandelierSceneProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const chandelierRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reducedMotion) return;
    const sectionEl = sectionRef.current;
    const chEl = chandelierRef.current;
    if (!sectionEl || !chEl) return;

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const h = Math.max(1, window.innerHeight);
      const r = sectionEl.getBoundingClientRect();
      if (r.bottom < -100 || r.top > h + 100) return;
      const angle = (h - r.top) * 0.08;
      chEl.style.transform = `rotateX(-8deg) rotateY(${angle}deg)`;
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
    <section ref={sectionRef} className={`${styles.chapter} ${styles.evening}`}>
      <DustParticles />

      {/* Dedicated in-flow container for the hanging chandelier so it never overlaps text */}
      <div className={styles.chandelierStage} aria-hidden="true">
        <div
          ref={chandelierRef}
          className={styles.chandelier}
          style={{ transform: 'rotateX(-8deg) rotateY(12deg)' }}
        >
          <div className={styles.chandelierChain} />
          <div className={styles.chandelierCore} />
          {ARMS.map((deg) => (
            <div
              key={deg}
              className={styles.chandelierArm}
              style={{ transform: `rotateY(${deg}deg)` }}
            >
              <div className={styles.chandelierCandle} />
              <div className={styles.chandelierCrystal} />
            </div>
          ))}
        </div>
      </div>

      {/* Dedicated in-flow typography block spaced cleanly beneath the chandelier */}
      <div className={styles.eveningCopy}>
        <p className={styles.eyebrow}>After the vows</p>
        <h2 className={styles.headingLG}>
          A night of
          <br />
          <em>golden light.</em>
        </h2>
        <p className={`${styles.bodyCopy} mx-auto mt-5`}>
          The dance floor, the laughter, the last candle burning late into the night.
        </p>
      </div>
    </section>
  );
}
