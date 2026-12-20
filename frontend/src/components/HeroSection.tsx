import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

export default function HeroSection() {
  return (
    <section className="relative w-full bg-[#FAF7F2] pt-28 pb-16 lg:pt-36 lg:pb-24 overflow-hidden">
      {/* Decorative Golden Botanical Sprig in Top Right */}
      <div className="absolute top-12 right-6 lg:right-16 w-36 h-48 lg:w-56 lg:h-72 pointer-events-none opacity-40 z-0">
        <svg viewBox="0 0 200 300" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full stroke-[#B8965A]">
          <path d="M120 280 C110 210, 140 140, 180 70" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M140 210 C165 195, 175 180, 185 160" strokeWidth="1" strokeLinecap="round" />
          <path d="M125 170 C95 155, 80 140, 70 120" strokeWidth="1" strokeLinecap="round" />
          <path d="M150 130 C180 115, 195 95, 200 70" strokeWidth="1" strokeLinecap="round" />
          <path d="M165 95 C145 75, 135 55, 130 30" strokeWidth="1" strokeLinecap="round" />
          {/* Subtle leaves/buds */}
          <ellipse cx="185" cy="160" rx="6" ry="12" transform="rotate(25 185 160)" fill="#B8965A" fillOpacity="0.3" />
          <ellipse cx="70" cy="120" rx="5" ry="10" transform="rotate(-35 70 120)" fill="#B8965A" fillOpacity="0.3" />
          <ellipse cx="200" cy="70" rx="7" ry="14" transform="rotate(30 200 70)" fill="#B8965A" fillOpacity="0.3" />
          <ellipse cx="130" cy="30" rx="5" ry="10" transform="rotate(-20 130 30)" fill="#B8965A" fillOpacity="0.3" />
        </svg>
      </div>

      <div className="max-w-7xl mx-auto px-6 lg:px-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          
          {/* Left Column: Editorial Headline & Copy */}
          <div className="lg:col-span-5 z-10">
            {/* Small Establishment Tag */}
            <div className="flex items-center gap-3 mb-6">
              <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#766B60] uppercase">
                EST. 1970
              </span>
              <span className="w-12 h-[1px] bg-[#D9CEC2]" />
            </div>

            {/* Main Editorial Headline */}
            <h1 className="font-cormorant text-[54px] sm:text-[64px] lg:text-[76px] leading-[1.02] text-[#29241F] tracking-tight mb-7">
              Five Decades<br />
              of <span className="italic font-normal text-[#B95F2C]">Captured</span><br />
              Moments.
            </h1>

            {/* Subtext */}
            <p className="font-jost text-[15px] sm:text-[16px] font-light text-[#766B60] leading-relaxed max-w-sm mb-10">
              Weddings. Pre-Weddings. Cinematic Films.<br />
              And the AI that finds you in all of them.
            </p>

            {/* CTA Buttons */}
            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/gallery"
                className="inline-flex items-center justify-center px-7 py-3 rounded-md border border-[#29241F] text-[#29241F] hover:bg-[#29241F] hover:text-[#FAF7F2] font-jost text-[13px] font-medium tracking-wide transition-all duration-300"
              >
                Explore Gallery
              </Link>
              <Link
                href="/access-photos"
                className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-md bg-[#B95F2C] hover:bg-[#9F4D23] text-white font-jost text-[13px] font-medium tracking-wide transition-all duration-300 shadow-sm hover:shadow"
              >
                <span>Find My Photos</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Right Column: Layered Editorial Photo Collage (Visible by Default) */}
          <div className="lg:col-span-7 relative h-[460px] sm:h-[540px] lg:h-[620px] w-full">
            
            {/* 1. Large Central Bridal Portrait (Primary LCP Image) */}
            <div className="absolute left-[3%] sm:left-[8%] top-[4%] w-[210px] sm:w-[280px] lg:w-[320px] h-[300px] sm:h-[400px] lg:h-[460px] bg-white p-2 sm:p-2.5 shadow-[0_15px_35px_-5px_rgba(41,36,31,0.18)] z-[10] transition-transform duration-500 hover:scale-[1.01]">
              <div className="relative w-full h-full overflow-hidden bg-[#EAE0D4]">
                <Image
                  src="/images/hero-bride.webp"
                  alt="Traditional Indian bride in royal lehenga"
                  fill
                  priority
                  sizes="(max-width: 640px) 210px, (max-width: 1024px) 280px, 320px"
                  className="object-cover object-top"
                />
              </div>
            </div>

            {/* 2. Top-Right Couple Portrait */}
            <div className="absolute right-[4%] sm:right-[12%] top-0 w-[140px] sm:w-[185px] lg:w-[210px] h-[165px] sm:h-[220px] lg:h-[250px] bg-white p-2 shadow-[0_10px_25px_-5px_rgba(41,36,31,0.15)] z-[20] transition-transform duration-500 hover:scale-[1.02]">
              <div className="relative w-full h-full overflow-hidden bg-[#EAE0D4]">
                <Image
                  src="/images/hero-couple.webp"
                  alt="Bride and groom smiling in ivory wedding attire"
                  fill
                  loading="lazy"
                  sizes="(max-width: 640px) 140px, (max-width: 1024px) 185px, 210px"
                  className="object-cover"
                />
              </div>
            </div>

            {/* 3. Middle-Right Tilted Black & White Royal Palace Arch Photo */}
            <div className="absolute right-[2%] sm:right-[8%] top-[28%] sm:top-[26%] w-[145px] sm:w-[195px] lg:w-[225px] h-[190px] sm:h-[250px] lg:h-[290px] bg-white p-2 shadow-[0_15px_35px_-5px_rgba(41,36,31,0.22)] z-[15] origin-center rotate-[11deg] transition-transform duration-500 hover:rotate-[8deg]">
              <div className="relative w-full h-full overflow-hidden bg-[#EAE0D4]">
                <Image
                  src="/images/hero-arch.webp"
                  alt="Couple under heritage archway in black and white"
                  fill
                  loading="lazy"
                  sizes="(max-width: 640px) 145px, (max-width: 1024px) 195px, 225px"
                  className="object-cover grayscale contrast-110"
                />
              </div>
            </div>

            {/* 4. Bottom-Right Photo: Evening Garlands Ceremony (Tilted Left) */}
            <div className="absolute right-[10%] sm:right-[18%] bottom-[4%] sm:bottom-[6%] w-[125px] sm:w-[165px] lg:w-[190px] h-[155px] sm:h-[200px] lg:h-[230px] bg-white p-2 shadow-[0_12px_30px_-5px_rgba(41,36,31,0.2)] z-[30] origin-center rotate-[-5deg] transition-transform duration-500 hover:rotate-[-2deg]">
              <div className="relative w-full h-full overflow-hidden bg-[#EAE0D4]">
                <Image
                  src="/images/hero-mandap.webp"
                  alt="Wedding mandap ceremony with lights"
                  fill
                  loading="lazy"
                  sizes="(max-width: 640px) 125px, (max-width: 1024px) 165px, 190px"
                  className="object-cover"
                />
              </div>
            </div>

            {/* 5. Vintage 1970 Circular Stamp */}
            <div className="absolute left-[2%] sm:left-[5%] bottom-[14%] sm:bottom-[18%] w-20 h-20 sm:w-28 sm:h-28 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] shadow-sm flex items-center justify-center z-[35]">
              {/* Spinning perimeter text */}
              <div className="absolute inset-0 animate-[spin_30s_linear_infinite]">
                <svg viewBox="0 0 100 100" className="w-full h-full">
                  <path id="heroStampPath" d="M 50, 50 m -38, 0 a 38,38 0 1,1 76,0 a 38,38 0 1,1 -76,0" fill="none" />
                  <text className="font-jost text-[6.5px] uppercase tracking-[0.16em] fill-[#766B60]">
                    <textPath href="#heroStampPath">
                      ESTABLISHED · 1970 · LEGACY OF TRUST ·
                    </textPath>
                  </text>
                </svg>
              </div>

              {/* Center 1970 numeral */}
              <div className="text-center relative z-10">
                <span className="font-jost text-[7px] uppercase tracking-[0.15em] text-[#766B60] block leading-none">
                  ESTD.
                </span>
                <span className="font-cormorant text-[18px] sm:text-[22px] font-bold text-[#29241F] block leading-tight mt-0.5">
                  1970
                </span>
                <span className="w-4 sm:w-5 h-[1px] bg-[#B95F2C] block mx-auto mt-0.5" />
              </div>
            </div>

          </div>

        </div>
      </div>
    </section>
  );
}
