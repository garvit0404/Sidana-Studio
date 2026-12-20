'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

const SERVICES_DETAIL = [
  {
    id: 'wedding',
    tag: 'SIGNATURE CRAFT',
    title: 'Wedding Photography',
    subtitle: 'Capturing the raw splendor, sacred rituals, and unspoken tears of your union.',
    description:
      'Our signature wedding coverage treats every Indian celebration as a cinematic masterpiece. From royal palace processions and twilight pheras to the most tender family glances, our master photographers document with an unobtrusive, timeless editorial eye.',
    highlights: [
      'Multi-camera coverage with lead master photographer',
      'High-speed medium-format digital & 35mm film aesthetics',
      'Artistic color-grading honoring skin tones & royal attire',
      'Private 4K master delivery & AI facial recognition discovery',
    ],
    image: '/images/service-wedding.webp',
  },
  {
    id: 'pre-wedding',
    tag: 'NARRATIVE CINEMA',
    title: 'Pre-Wedding Films',
    subtitle: 'A bespoke cinematic short film capturing your authentic romance before the whirlwind.',
    description:
      'Far beyond routine posed shoots, our pre-wedding productions are tailored narrative films. Whether in the desert dunes of Jaisalmer, heritage havelis of Jaipur, or international destination shores, we weave your personal story with atmospheric soundtracks and cinematic direction.',
    highlights: [
      'Narrative script consultation & personalized storyboard',
      'Ultra-HD cinema cameras with anamorphic lenses',
      'Aerial 4K drone cinematography by licensed operators',
      'Teaser release formatted for wedding invitation distribution',
    ],
    image: '/images/service-prewedding.webp',
  },
  {
    id: 'films',
    tag: 'THEATRICAL PRODUCTION',
    title: 'Cinematic Wedding Films',
    subtitle: 'Where emotion meets silver-screen poetry.',
    description:
      'We treat wedding cinematography as feature filmmaking. Using industry-standard cinema rigs, delicate sound recording of ancestral mantras and heartfelt speeches, our films become treasured heirlooms that make generations weep with joy.',
    highlights: [
      'Comprehensive multi-day feature film (30–60 minutes)',
      'High-energy trailer & Instagram reels delivered in 7 days',
      'Professional audio mastering of vows, blessings, and live music',
      'Color graded in studio-calibrated cinematic color spaces',
    ],
    image: '/images/service-films.webp',
  },
  {
    id: 'corporate',
    tag: 'EXECUTIVE COVERAGE',
    title: 'Corporate & Gala Events',
    subtitle: 'Uncompromising professionalism for high-profile business milestones.',
    description:
      'Sidana Studios provides discreet, high-calibre visual documentation for luxury galas, international brand launches, and global summits. We understand protocol, VIP discretion, and immediate PR-ready turnaround times.',
    highlights: [
      'Live photo transmission for immediate press release',
      'Corporate step-and-repeat & keynote stage coverage',
      'Complete confidentiality and NDA compliance',
      'Executive portraiture studio setup on-site',
    ],
    image: '/images/service-corporate.webp',
  },
  {
    id: 'portraits',
    tag: 'FINE ART',
    title: 'Portrait Sessions',
    subtitle: 'Heirloom individual and family fine-art portraiture.',
    description:
      'In our specialized studio or on-location, we craft evocative portraits that transcend trends. Guided lighting, mindful posing, and patient direction create profound representations of character and grace.',
    highlights: [
      'Bespoke studio lighting setups tailored to facial aesthetics',
      'Styling and wardrobe direction consultation',
      'Hand-retouched master prints on museum-grade cotton rag',
      'Private digital archive with lifelong preservation',
    ],
    image: '/images/service-portraits.webp',
  },
];

export default function ServicesPage() {
  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] selection:bg-[#B95F2C] selection:text-white">
      <Navbar />

      {/* Hero Header */}
      <section className="pt-32 pb-16 px-6 lg:px-16 border-b border-[#D9CEC2]/70 text-center max-w-4xl mx-auto">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#B95F2C]" />
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#766B60] uppercase">
            SERVICES & DISCIPLINES
          </span>
        </div>
        <h1 className="font-cormorant text-[48px] sm:text-[60px] lg:text-[68px] leading-[1.05] font-semibold text-[#29241F] tracking-tight mb-5">
          Cinematic Artistry.<br />Tailored for Royalty.
        </h1>
        <p className="font-jost text-[15px] sm:text-[16px] text-[#766B60] max-w-xl mx-auto font-light leading-relaxed">
          From multi-day grand palace celebrations to intimate vows, discover our five specialized photography and film disciplines.
        </p>
      </section>

      {/* Detailed Alternating Service Sections */}
      <section className="max-w-7xl mx-auto px-6 lg:px-16 py-16 space-y-24">
        {SERVICES_DETAIL.map((service, index) => {
          const isEven = index % 2 === 1;
          return (
            <div
              key={service.id}
              id={service.id}
              className={`grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center ${
                isEven ? 'lg:flex-row-reverse' : ''
              }`}
            >
              {/* Text Column */}
              <div className={`lg:col-span-6 space-y-6 ${isEven ? 'lg:order-2' : 'lg:order-1'}`}>
                <div className="flex items-center gap-3">
                  <span className="font-jost text-[10px] font-bold tracking-[0.22em] text-[#B95F2C] uppercase bg-[#B95F2C]/10 px-3 py-1 rounded-full">
                    {service.tag}
                  </span>
                  <span className="font-jost text-[11px] text-[#766B60]">
                    0{index + 1} / 05
                  </span>
                </div>

                <h2 className="font-cormorant text-[36px] sm:text-[44px] leading-[1.1] text-[#29241F] font-semibold tracking-tight">
                  {service.title}
                </h2>

                <p className="font-cormorant italic text-[18px] text-[#B95F2C] leading-snug">
                  {service.subtitle}
                </p>

                <p className="font-jost text-[14px] text-[#766B60] font-light leading-relaxed">
                  {service.description}
                </p>

                {/* Highlights List */}
                <div className="pt-2 space-y-2.5">
                  {service.highlights.map((item) => (
                    <div key={item} className="flex items-start gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-[#B95F2C]/15 flex items-center justify-center text-[#B95F2C] flex-shrink-0 mt-0.5">
                        <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                      </div>
                      <span className="font-jost text-[13px] text-[#29241F] font-normal">
                        {item}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-4">
                  <Link
                    href={`/contact?service=${encodeURIComponent(service.title)}`}
                    className="inline-flex items-center gap-2 bg-[#29241F] hover:bg-[#B95F2C] text-white px-7 py-3 rounded-md font-jost text-[13px] font-medium tracking-wide transition-all duration-300 shadow-sm"
                  >
                    <span>Inquire for This Service</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              {/* Photo Column */}
              <div className={`lg:col-span-6 ${isEven ? 'lg:order-1' : 'lg:order-2'}`}>
                <div className="relative aspect-[4/5] sm:aspect-[3/4] w-full rounded-sm overflow-hidden bg-white p-2.5 border border-[#D9CEC2] shadow-md group">
                  <div className="relative w-full h-full overflow-hidden">
                    <Image
                      src={service.image}
                      alt={service.title}
                      fill
                      loading="lazy"
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Bottom Consultation Banner */}
      <section className="bg-[#F2E9DF] py-20 px-6 lg:px-16 border-t border-[#D9CEC2]">
        <div className="max-w-4xl mx-auto text-center space-y-6">
          <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#B95F2C] uppercase block">
            CUSTOM COMMISSIONS
          </span>
          <h2 className="font-cormorant text-[36px] sm:text-[46px] text-[#29241F] font-semibold leading-tight">
            Planning a Wedding in India or Abroad?
          </h2>
          <p className="font-jost text-[15px] text-[#766B60] font-light max-w-xl mx-auto leading-relaxed">
            Our team travels internationally to document luxury weddings and destination celebrations. Dates are limited to ensure our uncompromising standards.
          </p>
          <div className="pt-2">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 bg-[#B95F2C] hover:bg-[#9F4D23] text-white px-8 py-3.5 rounded-full font-jost text-[13px] font-medium tracking-wide transition-all shadow-md"
            >
              <span>Schedule a Consultation</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
