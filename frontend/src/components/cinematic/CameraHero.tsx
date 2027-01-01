'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { businessInfo } from '@/config/business';
import DustParticles from './DustParticles';
import styles from '@/styles/cinematic.module.css';

interface CameraHeroProps {
  reducedMotion: boolean;
}

export default function CameraHero({ reducedMotion }: CameraHeroProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reducedMotion) return;
    // Skip continuous JS pointer-inertia loop on touch/mobile devices to eliminate mobile TBT
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!finePointer) return;

    const cameraEl = cameraRef.current;
    const stageEl = stageRef.current;
    const haloEl = haloRef.current;
    const shadowEl = shadowRef.current;
    if (!cameraEl || !stageEl) return;

    let rafId = 0;
    let visible = true;
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };

    const tick = (now: number) => {
      rafId = 0;
      if (!visible) return;

      const t = now * 0.001;
      const p = Math.min(1, Math.max(0, window.scrollY / Math.max(1, window.innerHeight)));

      current.x += (target.x - current.x) * 0.085;
      current.y += (target.y - current.y) * 0.085;

      const floatY = Math.sin(t * 1.15) * 6;
      const floatZ = Math.sin(t * 0.78) * 0.65;
      const ry = -3 + current.x * 20 + p * 11;
      const rx = 1 - current.y * 13 + p * 3;
      const scale = 1 + p * 0.14;

      cameraEl.style.transform = `translate3d(0, ${floatY.toFixed(2)}px, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${(-2 + floatZ).toFixed(2)}deg) scale(${scale.toFixed(3)})`;

      if (haloEl) {
        const hx = current.x * 26;
        const hy = current.y * 18 - floatY * 0.5;
        haloEl.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy.toFixed(1)}px, 0)`;
      }
      if (shadowEl) {
        const sx = -current.x * 16;
        const ss = 1 - floatY * 0.008;
        shadowEl.style.transform = `translate3d(${sx.toFixed(1)}px, 0, 0) rotate(-6deg) scaleX(${ss.toFixed(3)})`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (!rafId && visible) rafId = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (e: PointerEvent) => {
      const r = stageEl.getBoundingClientRect();
      target.x = Math.max(-0.55, Math.min(0.55, (e.clientX - r.left - r.width / 2) / Math.max(1, r.width)));
      target.y = Math.max(-0.55, Math.min(0.55, (e.clientY - r.top - r.height / 2) / Math.max(1, r.height)));
    };

    const onPointerLeave = () => {
      target.x = 0;
      target.y = 0;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting);
        if (visible) {
          start();
        } else if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { rootMargin: '120px 0px' }
    );

    observer.observe(stageEl);
    stageEl.addEventListener('pointermove', onPointerMove, { passive: true });
    stageEl.addEventListener('pointerleave', onPointerLeave);
    start();

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      stageEl.removeEventListener('pointermove', onPointerMove);
      stageEl.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [reducedMotion]);

  return (
    <section id="home" className={`${styles.chapter} ${styles.hero}`}>
      <DustParticles />

      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>
          {businessInfo.establishedLabel} · {businessInfo.address.city}, {businessInfo.address.state}
        </p>
        <h1 className={styles.headingXL}>
          Some moments
          <br />
          are <em>forever.</em>
        </h1>
        <p className={styles.heroLede}>
          Over five decades of wedding photography, cinematic films, and portraits — crafted by {businessInfo.name} since {businessInfo.established}.
        </p>
        <div className={styles.heroCtas}>
          <a href="#story" className={styles.btnGold}>
            Explore Our Stories
          </a>
          <Link href="/access-photos" className={styles.btnOutline}>
            <span>Find My Photos</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <div
        ref={stageRef}
        className={styles.cameraStage}
        aria-label="Interactive photorealistic professional camera showcase"
      >
        <div ref={haloRef} className={styles.cameraHalo} aria-hidden="true" />
        <div ref={shadowRef} className={styles.cameraShadow} aria-hidden="true" />
        <div ref={cameraRef} className={styles.cameraReal}>
          <Image
            src="/images/cinematic/camera-real.webp"
            alt="Professional mirrorless camera with prime lens representing Sidana Studio"
            fill
            priority
            fetchPriority="high"
            sizes="(max-width: 640px) 340px, (max-width: 1024px) 520px, 620px"
          />
        </div>
        <span className={styles.sceneHint}>Move your cursor to tilt the camera</span>
      </div>

      <p className={styles.scrollCue}>
        SCROLL TO DISCOVER <span className={styles.scrollCueLine} />
      </p>
      <div className={styles.chapterIndex}>01 / 08</div>
    </section>
  );
}
