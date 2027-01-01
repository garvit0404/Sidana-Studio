'use client';

import { useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { businessInfo } from '@/config/business';
import type { CinematicPhotoItem } from './CinematicModal';
import styles from '@/styles/cinematic.module.css';

interface CinematicTestimonialsProps {
  photos: CinematicPhotoItem[];
}

// Reuses the existing site testimonials pending owner-supplied verified client reviews
const TESTIMONIALS = [
  {
    quote: `${businessInfo.name} didn't just capture our wedding, they captured every emotion, every tear, every laugh. Absolutely timeless!`,
    name: 'Priya & Arjun',
    role: 'New Delhi · Sample testimonial',
    avatar: '/images/avatar-1.webp',
  },
  {
    quote: "The cinematic film was beyond our dreams. They turned our love story into a movie we'll cherish forever.",
    name: 'Megha & Rohan',
    role: 'Mumbai · Sample testimonial',
    avatar: '/images/avatar-2.webp',
  },
  {
    quote: 'As a photographer, I admire their consistency, creativity, and the way they evolve with technology.',
    name: 'Kunal Malhotra',
    role: 'Wedding Photographer · Sample testimonial',
    avatar: '/images/avatar-3.webp',
  },
];

export default function CinematicTestimonials({ photos }: CinematicTestimonialsProps) {
  const [active, setActive] = useState(0);
  const current = TESTIMONIALS[active];
  const heroImg = photos[0];

  return (
    <section className={styles.testimonials}>
      <div className={styles.testimonialMedia}>
        <Image
          src={heroImg.src}
          alt={heroImg.alt}
          fill
          loading="lazy"
          sizes="(max-width: 900px) 100vw, 50vw"
          className="object-cover"
        />
      </div>

      <div className={styles.testimonialCopy}>
        <p className={styles.eyebrow}>Kind words · illustrative sample</p>
        <span className={styles.quoteMark} aria-hidden="true">“</span>
        <blockquote className={styles.testimonialQuote}>{current.quote}</blockquote>

        <div className="flex items-center gap-3.5">
          <div className="relative w-11 h-11 rounded-full overflow-hidden border border-[#C9A56C]/60 shrink-0 bg-[#14100d]">
            <Image src={current.avatar} alt={current.name} fill loading="lazy" sizes="44px" className="object-cover" />
          </div>
          <div>
            <p className="font-jost text-[14px] text-[#F6EAD7] font-medium">{current.name}</p>
            <p className="font-jost text-[12px] text-[#A99C8B] font-light">{current.role}</p>
          </div>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-4 mt-8">
          <div className={styles.testimonialDots} style={{ marginTop: 0 }}>
            {TESTIMONIALS.map((item, idx) => (
              <button
                key={item.name}
                type="button"
                aria-label={`Show testimonial ${idx + 1}`}
                aria-pressed={active === idx}
                onClick={() => setActive(idx)}
                className={`${styles.testimonialDot} ${active === idx ? styles.testimonialDotActive : ''}`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActive((i) => (i - 1 + TESTIMONIALS.length) % TESTIMONIALS.length)}
              aria-label="Previous testimonial"
              className={styles.walkBtn}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActive((i) => (i + 1) % TESTIMONIALS.length)}
              aria-label="Next testimonial"
              className={styles.walkBtn}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
