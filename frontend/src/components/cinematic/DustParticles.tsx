'use client';

import styles from '@/styles/cinematic.module.css';

// Deterministic coordinates prevent SSR hydration mismatches while matching prototype ambiance
const MOTES = Array.from({ length: 28 }, (_, i) => ({
  left: `${((i * 37) % 98) + 1}%`,
  top: `${((i * 53) % 94) + 3}%`,
  size: `${2 + (i % 3)}px`,
  delay: `${-(i * 0.6)}s`,
  duration: `${4.2 + (i % 6) * 1.1}s`,
}));

export default function DustParticles() {
  return (
    <div className={styles.dustLayer} aria-hidden="true">
      {MOTES.map((m, idx) => (
        <span
          key={idx}
          className={styles.dustMote}
          style={{
            left: m.left,
            top: m.top,
            width: m.size,
            height: m.size,
            animationDelay: m.delay,
            animationDuration: m.duration,
          }}
        />
      ))}
    </div>
  );
}
