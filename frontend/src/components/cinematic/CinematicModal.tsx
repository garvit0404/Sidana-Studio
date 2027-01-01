'use client';

import { useEffect } from 'react';
import Image from 'next/image';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import styles from '@/styles/cinematic.module.css';

export interface CinematicPhotoItem {
  src: string;
  alt: string;
  caption: string;
  note?: string;
}

interface CinematicModalProps {
  items: CinematicPhotoItem[];
  activeIndex: number | null;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}

export default function CinematicModal({
  items,
  activeIndex,
  onClose,
  onNavigate,
}: CinematicModalProps) {
  useEffect(() => {
    if (activeIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onNavigate((activeIndex + 1) % items.length);
      if (e.key === 'ArrowLeft') onNavigate((activeIndex - 1 + items.length) % items.length);
    };

    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [activeIndex, items.length, onClose, onNavigate]);

  if (activeIndex === null || !items[activeIndex]) return null;
  const item = items[activeIndex];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.caption}
      className={styles.modalBackdrop}
      onClick={onClose}
    >
      <div className={styles.modalPanel} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className={styles.modalIconBtn}
          style={{ top: 24, right: 24 }}
        >
          <X className="w-5 h-5" />
        </button>

        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => onNavigate((activeIndex - 1 + items.length) % items.length)}
              aria-label="Previous photograph"
              className={styles.modalIconBtn}
              style={{ left: 24, top: '50%', transform: 'translateY(-50%)' }}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate((activeIndex + 1) % items.length)}
              aria-label="Next photograph"
              className={styles.modalIconBtn}
              style={{ right: 24, top: '50%', transform: 'translateY(-50%)' }}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        <div className={styles.modalMedia}>
          <Image
            src={item.src}
            alt={item.alt}
            fill
            sizes="(max-width: 960px) 92vw, 880px"
            className="object-contain"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-2 pt-4">
          <p className="font-cormorant text-[22px] text-[#F6EAD7]">{item.caption}</p>
          <p className="font-jost text-[11px] uppercase tracking-[0.18em] text-[#A99C8B]">
            {item.note || 'Illustrative preview portfolio'} · {activeIndex + 1} / {items.length}
          </p>
        </div>
      </div>
    </div>
  );
}
