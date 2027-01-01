import Image from 'next/image';
import { Play, ExternalLink } from 'lucide-react';
import { businessInfo } from '@/config/business';
import type { CinematicPhotoItem } from './CinematicModal';
import styles from '@/styles/cinematic.module.css';

interface FilmsShowcaseProps {
  photos: CinematicPhotoItem[];
}

export default function FilmsShowcase({ photos }: FilmsShowcaseProps) {
  const filmCards = [
    {
      title: 'Cinematic Wedding Films',
      subtitle: 'Watch our latest films on YouTube',
      photo: photos[1] || photos[0],
    },
    {
      title: 'Ceremony Highlights & Reels',
      subtitle: 'Official Sidana Studio channel',
      photo: photos[5] || photos[0],
    },
  ];

  return (
    <section id="films" className={styles.filmsSection}>
      <div className={styles.sectionHeading}>
        <p className={styles.eyebrow}>Wedding films</p>
        <h2 className={styles.headingLG}>
          Like a film.
          <br />
          <em>Only yours.</em>
        </h2>
        <p className={`${styles.bodyCopy} mx-auto mt-4`}>
          Explore wedding films, ceremony highlights, and reels directly on the official {businessInfo.name} YouTube channel.
        </p>
      </div>

      <div className={styles.filmGrid}>
        {filmCards.map((card) => (
          <a
            key={card.title}
            href={businessInfo.social.youtube}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.filmCard}
            aria-label={`${card.title} — Open Sidana Studio YouTube channel`}
          >
            <Image
              src={card.photo.src}
              alt={card.photo.alt}
              fill
              loading="lazy"
              sizes="(max-width: 900px) 100vw, 50vw"
              className={`object-cover ${styles.filmCardImage}`}
            />
            <div className={styles.filmCardShade} aria-hidden="true" />
            <span className={styles.filmPlayRing} aria-hidden="true">
              <Play className="w-6 h-6 ml-0.5" />
            </span>
            <span className={styles.filmCaption}>
              <strong>{card.title}</strong>
              <small className="inline-flex items-center gap-1.5">
                {card.subtitle}
                <ExternalLink className="w-3 h-3" />
              </small>
            </span>
          </a>
        ))}
      </div>

      <div className="text-center mt-10">
        <a
          href={businessInfo.social.youtube}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.btnOutline}
        >
          <span>Visit YouTube Channel</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </section>
  );
}
