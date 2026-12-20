'use client';

import Image from 'next/image';

const strip1Images = [
  { src: '/images/strip-1.webp', isBw: true, alt: 'Bride dancing in black and white' },
  { src: '/images/strip-2.webp', isBw: false, alt: 'Wedding celebration dance' },
  { src: '/images/strip-3.webp', isBw: false, alt: 'Smiling royal bride in jewelry' },
  { src: '/images/strip-4.webp', isBw: false, alt: 'Colorful Indian wedding celebration' },
  { src: '/images/strip-5.webp', isBw: true, alt: 'Romantic couple portrait in monochrome' },
  { src: '/images/strip-6.webp', isBw: false, alt: 'Evening pheras under golden lamps' },
];

const strip2Images = [
  { src: '/images/strip-7.webp', isBw: false, alt: 'Groom kissing bride forehead' },
  { src: '/images/strip-8.webp', isBw: true, alt: 'Palace wedding corridor portrait' },
  { src: '/images/strip-9.webp', isBw: true, alt: 'Traditional family blessing' },
  { src: '/images/strip-10.webp', isBw: false, alt: 'Bride and groom in garlands' },
  { src: '/images/strip-11.webp', isBw: false, alt: 'Royal couple in outdoor gardens' },
  { src: '/images/strip-12.webp', isBw: true, alt: 'Illuminated fairy light tent ceremony' },
  { src: '/images/strip-13.webp', isBw: false, alt: 'Intimate reception moment' },
];

export default function MarqueeStrip() {
  // Seamless loop with 2x copies (50% translation)
  const row1 = [...strip1Images, ...strip1Images];
  const row2 = [...strip2Images, ...strip2Images];

  return (
    <section className="w-full bg-[#EAE0D4]/70 py-2 border-y border-[#D9CEC2]/80 overflow-hidden select-none">
      
      {/* Top Strip */}
      <div className="flex overflow-hidden">
        <div className="flex gap-1.5 animate-marquee-left shrink-0 will-change-transform">
          {row1.map((item, idx) => (
            <div
              key={`row1-${idx}`}
              className="relative w-40 sm:w-52 md:w-64 h-26 sm:h-34 md:h-40 flex-shrink-0 overflow-hidden bg-[#29241F]"
            >
              <Image
                src={item.src}
                alt={item.alt}
                fill
                loading="lazy"
                sizes="(max-width: 640px) 160px, (max-width: 768px) 208px, 256px"
                className={`object-cover ${item.isBw ? 'grayscale contrast-110' : 'saturate-105'}`}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Middle Editorial Divider Bar */}
      <div className="flex items-center justify-center gap-4 py-2.5 bg-[#FAF7F2] border-y border-[#D9CEC2]/80">
        <span className="text-[#B95F2C] text-xs font-light tracking-widest">←</span>
        <p className="font-jost text-[10px] sm:text-[11px] tracking-[0.3em] text-[#766B60] uppercase font-medium">
          STORIES FLOW. MEMORIES LAST FOREVER.
        </p>
        <span className="text-[#B95F2C] text-xs font-light tracking-widest">→</span>
      </div>

      {/* Bottom Strip */}
      <div className="flex overflow-hidden">
        <div className="flex gap-1.5 animate-marquee-right shrink-0 will-change-transform">
          {row2.map((item, idx) => (
            <div
              key={`row2-${idx}`}
              className="relative w-40 sm:w-52 md:w-64 h-26 sm:h-34 md:h-40 flex-shrink-0 overflow-hidden bg-[#29241F]"
            >
              <Image
                src={item.src}
                alt={item.alt}
                fill
                loading="lazy"
                sizes="(max-width: 640px) 160px, (max-width: 768px) 208px, 256px"
                className={`object-cover ${item.isBw ? 'grayscale contrast-110' : 'saturate-105'}`}
              />
            </div>
          ))}
        </div>
      </div>

    </section>
  );
}
