'use client';

import { forwardRef, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import type { FlipBookHandle } from '@gullabs/react-flipbook';
import type { CinematicPhotoItem } from './CinematicModal';
import styles from '@/styles/cinematic.module.css';

// Load physical curved-page flipbook strictly client-side (zero SSR / hydration issues)
const HTMLFlipBook = dynamic(() => import('@gullabs/react-flipbook').then((m) => m.HTMLFlipBook), {
  ssr: false,
  loading: () => (
    <div className={styles.albumLoadingFallback} aria-hidden="true">
      <div className={styles.albumLoadingPage} />
      <div className={styles.albumLoadingPage} />
    </div>
  ),
});

interface InteractiveAlbumProps {
  photos: CinematicPhotoItem[];
  reducedMotion: boolean;
}

interface AlbumLeafData {
  photoIndex: number;
  caption: string;
  pageNumber: string;
  side: 'left' | 'right';
}

const LEAVES: AlbumLeafData[] = [
  { photoIndex: 0, caption: 'Our beginning.', pageNumber: '01', side: 'left' },
  { photoIndex: 2, caption: 'All the little moments.', pageNumber: '02', side: 'right' },
  { photoIndex: 3, caption: 'Quiet details.', pageNumber: '03', side: 'left' },
  { photoIndex: 4, caption: 'Promises kept.', pageNumber: '04', side: 'right' },
  { photoIndex: 1, caption: 'Golden hour.', pageNumber: '05', side: 'left' },
  { photoIndex: 5, caption: 'The celebration.', pageNumber: '06', side: 'right' },
];

interface AlbumPageProps {
  photo: CinematicPhotoItem;
  caption: string;
  pageNumber: string;
  side: 'left' | 'right';
}

const AlbumPage = forwardRef<HTMLDivElement, AlbumPageProps>(function AlbumPage(
  { photo, caption, pageNumber, side },
  ref
) {
  return (
    <div
      ref={ref}
      className={`${styles.flipPage} ${side === 'left' ? styles.flipPageLeft : styles.flipPageRight}`}
    >
      <div className={styles.flipPageInner}>
        <div className={styles.bookPhotoWrap}>
          <Image
            src={photo.src}
            alt={photo.alt}
            fill
            sizes="(max-width: 640px) 46vw, 300px"
            className="object-cover"
            draggable={false}
          />
        </div>
        <div className={styles.flipPageFooter}>
          <span className={styles.bookCaption}>{caption}</span>
          <span className={styles.flipPageNumber}>{pageNumber}</span>
        </div>
      </div>
    </div>
  );
});

export default function InteractiveAlbum({ photos, reducedMotion }: InteractiveAlbumProps) {
  const bookRef = useRef<FlipBookHandle | null>(null);
  const [pageIdx, setPageIdx] = useState(0);
  const [isPortrait, setIsPortrait] = useState(false);
  const [isTurning, setIsTurning] = useState(false);

  const totalSpreads = Math.ceil(LEAVES.length / 2);
  const currentSpread = Math.min(totalSpreads, Math.floor(pageIdx / 2) + 1);

  const canGoPrev = pageIdx > 0;
  const canGoNext = isPortrait ? pageIdx < LEAVES.length - 1 : pageIdx < LEAVES.length - 2;

  const bookSize = useMemo(() => {
    // Keep traditional hardcover album aspect ratio (per-page 300 x 360)
    return { width: 300, height: 360 };
  }, []);

  const handlePrev = () => {
    if (isTurning || !canGoPrev) return;
    bookRef.current?.flipPrev('bottom');
  };

  const handleNext = () => {
    if (isTurning || !canGoNext) return;
    bookRef.current?.flipNext('bottom');
  };

  return (
    <section id="album" className={`${styles.chapter} ${styles.albumSection}`}>
      <div>
        <p className={styles.eyebrow}>The heirloom</p>
        <h2 className={styles.headingLG}>
          Something to
          <br />
          <em>hold forever.</em>
        </h2>
        <p className={`${styles.bodyCopy} mt-5`}>
          Handcrafted memories, printed and bound to be reopened with family decades from now. Drag any page corner or use the controls below to turn each leaf.
        </p>

        <div className={styles.albumControls}>
          <button
            type="button"
            onClick={handlePrev}
            disabled={!canGoPrev || isTurning}
            className={styles.btnOutline}
          >
            Previous
          </button>
          <span className={styles.albumPageCount} aria-live="polite">
            {isPortrait
              ? `0${pageIdx + 1} / 0${LEAVES.length}`
              : `0${currentSpread} / 0${totalSpreads}`}
          </span>
          <button
            type="button"
            onClick={handleNext}
            disabled={!canGoNext || isTurning}
            className={styles.btnGold}
          >
            Turn Page
          </button>
        </div>
        <p className={`${styles.mutedText} mt-3`}>
          Tip: Click or drag a page corner forward or backward.
        </p>
      </div>

      <div className={styles.flipBookStage}>
        <div className={styles.flipBookHardcover}>
          <div className={styles.flipBookSpine} aria-hidden="true" />
          <div className={styles.flipBookFrame}>
            <HTMLFlipBook
              ref={bookRef}
              width={bookSize.width}
              height={bookSize.height}
              sizing="responsive"
              minWidth={170}
              maxWidth={340}
              minHeight={220}
              maxHeight={408}
              autoSize
              usePortrait
              hardCovers={false}
              drawShadow
              maxShadowOpacity={0.58}
              flippingTime={reducedMotion ? 0 : 950}
              respectReducedMotion
              foldCornerOnHover
              allowTouchScroll
              respectInteractiveContent
              controls="none"
              aria-label="Sidana Studio heirloom wedding album"
              roleDescription="photo album"
              pageBackground="#efe4ca"
              onReady={(snap) => {
                setPageIdx(snap.page);
                setIsPortrait(snap.orientation === 'portrait');
              }}
              onChangeOrientation={({ orientation }) => {
                setIsPortrait(orientation === 'portrait');
              }}
              onPageChange={(snap) => {
                setPageIdx(snap.page);
              }}
              onChangeState={({ state }) => {
                setIsTurning(state !== 'read');
              }}
              className={styles.flipBookEngine}
            >
              {LEAVES.map((leaf) => {
                const photo = photos[leaf.photoIndex % photos.length];
                return (
                  <AlbumPage
                    key={leaf.pageNumber}
                    photo={photo}
                    caption={leaf.caption}
                    pageNumber={leaf.pageNumber}
                    side={leaf.side}
                  />
                );
              })}
            </HTMLFlipBook>
          </div>
        </div>
      </div>
    </section>
  );
}
