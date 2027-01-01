'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { businessInfo } from '@/config/business';

const SERVICES_DETAIL = [
  {
    id: 'wedding',
    tag: 'SIGNATURE CRAFT',
    title: 'Wedding Photography',
    subtitle: 'Capturing the joy, sacred rituals, and heartfelt emotions of your union.',
    description:
      'Our wedding photography preserves every chapter of your celebration with care and attention to detail. From traditional ceremonies to candid family moments, we focus on timeless frames you will treasure for generations.',
    highlights: [
      'Complete coverage of wedding rituals and family gatherings',
      'Balanced candid and traditional portrait storytelling',
      'Natural color grading honoring skin tones and attire',
      'Private digital delivery with optional AI photo discovery',
    ],
    image: '/images/service-wedding.webp',
  },
  {
    id: 'pre-wedding',
    tag: 'COUPLE STORIES',
    title: 'Pre-Wedding Photography',
    subtitle: 'Thoughtful portraits and couple sessions before the wedding day.',
    description:
      'Before the ceremonies begin, our pre-wedding photography captures your chemistry in a relaxed, natural setting. We guide locations, light, and framing to create images that reflect your story.',
    highlights: [
      'Personalized session planning and location guidance',
      'Natural candid moments alongside classic portraits',
      'Coordinated color and print-ready editing',
      'Ideal for invitations, displays, and keepsake albums',
    ],
    image: '/images/service-prewedding.webp',
  },
  {
    id: 'films',
    tag: 'CINEMA & VIDEO',
    title: 'Cinematic Wedding Films',
    subtitle: 'Where emotion meets timeless motion storytelling.',
    description:
      'From vows and blessings to music and laughter, our cinematic wedding films weave your celebration into a cohesive story crafted with care, clarity, and enduring warmth.',
    highlights: [
      'Highlight edits and complete wedding film storytelling',
      'Thoughtful audio capture of rituals and family moments',
      'Warm, consistent color grading across every scene',
      'Delivered in high quality for easy family viewing',
    ],
    image: '/images/service-films.webp',
  },
  {
    id: 'commercial',
    tag: 'BUSINESS & BRANDS',
    title: 'Commercial Photography',
    subtitle: 'Clean, dependable photography for businesses and local brands.',
    description:
      `${businessInfo.name} provides professional commercial photography tailored for businesses, products, interiors, and events requiring crisp visual presentation and reliable turnaround.`,
    highlights: [
      'Clear product, storefront, and workspace coverage',
      'Consistent lighting and color-accurate editing',
      'Event and promotional photography for businesses',
      'High-resolution files ready for print and digital use',
    ],
    image: '/images/service-corporate.webp',
  },
  {
    id: 'portraits',
    tag: 'STUDIO & FAMILY',
    title: 'Portrait Photography',
    subtitle: 'Individual, couple, and family portraits crafted with patience.',
    description:
      'In our studio in Ellenabad or on location, we craft expressive portraits designed to last. Thoughtful lighting and calm direction bring out natural character in every frame.',
    highlights: [
      'Studio and on-location portrait sessions',
      'Individual, family, and milestone portraits',
      'Careful retouching preserving natural expressions',
      'Available as digital images or professional prints',
    ],
    image: '/images/service-portraits.webp',
  },
];

const ADDITIONAL_SERVICES = [
  {
    id: 'wedding-videography',
    title: 'Wedding Videography',
    description: 'Comprehensive video documentation of every ceremony, speech, and family celebration.',
  },
  {
    id: 'post-wedding',
    title: 'Post-Wedding Photography',
    description: 'Relaxed portrait sessions after the festivities to capture timeless memories together.',
  },
  {
    id: 'maternity',
    title: 'Maternity Photography',
    description: 'Warm, comfortable sessions celebrating the anticipation of welcoming a new life.',
  },
  {
    id: 'printing',
    title: 'Professional Printing Services',
    description: 'Reliable studio printing for portraits, wedding albums, framed keepsakes, and prints.',
  },
];

export default function ServicesPage() {
  return (
    <main className="min-h-screen bg-[#100E0D] text-[#F6EAD7] selection:bg-[#C9A56C] selection:text-[#16100B]">
      <Navbar />

      {/* Hero Header */}
      <section className="pt-32 pb-16 px-6 lg:px-16 border-b border-[#3A3024]/70 text-center max-w-4xl mx-auto">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#C9A56C]" />
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#A99C8B] uppercase">
            SERVICES & DISCIPLINES
          </span>
        </div>
        <h1 className="font-cormorant text-[48px] sm:text-[60px] lg:text-[68px] leading-[1.05] font-semibold text-[#F6EAD7] tracking-tight mb-5">
          Timeless Artistry.<br />Over 50 Years of Craft.
        </h1>
        <p className="font-jost text-[15px] sm:text-[16px] text-[#A99C8B] max-w-xl mx-auto font-light leading-relaxed">
          From wedding photography and cinematic films to portraits and printing services, explore everything offered by {businessInfo.name}.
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
              className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center"
            >
              {/* Text Column */}
              <div className={`lg:col-span-6 space-y-6 ${isEven ? 'lg:order-2' : 'lg:order-1'}`}>
                <div className="flex items-center gap-3">
                  <span className="font-jost text-[10px] font-bold tracking-[0.22em] text-[#C9A56C] uppercase bg-[#C9A56C]/10 px-3 py-1 rounded-full">
                    {service.tag}
                  </span>
                  <span className="font-jost text-[11px] text-[#A99C8B]">
                    0{index + 1} / 05
                  </span>
                </div>

                <h2 className="font-cormorant text-[36px] sm:text-[44px] leading-[1.1] text-[#F6EAD7] font-semibold tracking-tight">
                  {service.title}
                </h2>

                <p className="font-cormorant italic text-[18px] text-[#C9A56C] leading-snug">
                  {service.subtitle}
                </p>

                <p className="font-jost text-[14px] text-[#A99C8B] font-light leading-relaxed">
                  {service.description}
                </p>

                {/* Highlights List */}
                <div className="pt-2 space-y-2.5">
                  {service.highlights.map((item) => (
                    <div key={item} className="flex items-start gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-[#C9A56C]/15 flex items-center justify-center text-[#C9A56C] flex-shrink-0 mt-0.5">
                        <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                      </div>
                      <span className="font-jost text-[13px] text-[#F6EAD7] font-normal">
                        {item}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-4">
                  <Link
                    href={`/contact?service=${encodeURIComponent(service.title)}`}
                    className="inline-flex items-center gap-2 bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] px-7 py-3 rounded-md font-jost text-[13px] font-medium tracking-wide transition-all duration-300 shadow-sm"
                  >
                    <span>Inquire for This Service</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              {/* Photo Column */}
              <div className={`lg:col-span-6 ${isEven ? 'lg:order-1' : 'lg:order-2'}`}>
                <div className="relative aspect-[4/5] sm:aspect-[3/4] w-full rounded-sm overflow-hidden bg-[#16120F] p-2.5 border border-[#3A3024] shadow-md group">
                  <div className="relative w-full h-full overflow-hidden">
                    <Image
                      src={service.image}
                      alt={service.title}
                      fill
                      priority={index === 0}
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

      {/* Additional Offerings */}
      <section className="max-w-7xl mx-auto px-6 lg:px-16 pb-20">
        <div className="border-t border-[#3A3024] pt-16">
          <div className="text-center mb-12">
            <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#C9A56C] uppercase block mb-2">
              MORE STUDIO OFFERINGS
            </span>
            <h2 className="font-cormorant text-[34px] sm:text-[42px] text-[#F6EAD7] font-semibold">
              Additional Services
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {ADDITIONAL_SERVICES.map((service) => (
              <div
                key={service.id}
                id={service.id}
                className="p-6 rounded-xl bg-[#16120F] border border-[#3A3024] flex flex-col justify-between gap-4 shadow-sm"
              >
                <div className="space-y-2">
                  <h3 className="font-cormorant text-[24px] font-semibold text-[#F6EAD7] leading-snug">
                    {service.title}
                  </h3>
                  <p className="font-jost text-[13px] text-[#A99C8B] font-light leading-relaxed">
                    {service.description}
                  </p>
                </div>
                <Link
                  href={`/contact?service=${encodeURIComponent(service.title)}`}
                  className="inline-flex items-center gap-1.5 text-[#C9A56C] hover:text-[#F1D39C] font-jost text-[12px] font-medium tracking-wide uppercase"
                >
                  <span>Inquire</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom Consultation Banner */}
      <section className="bg-[#1A1410] py-20 px-6 lg:px-16 border-t border-[#3A3024]">
        <div className="max-w-4xl mx-auto text-center space-y-6">
          <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#C9A56C] uppercase block">
            VISIT OR CALL US
          </span>
          <h2 className="font-cormorant text-[36px] sm:text-[46px] text-[#F6EAD7] font-semibold leading-tight">
            Planning a Wedding or Special Occasion?
          </h2>
          <p className="font-jost text-[15px] text-[#A99C8B] font-light max-w-xl mx-auto leading-relaxed">
            Reach out to {businessInfo.name} in {businessInfo.address.city} to discuss your dates, coverage needs, and printing requirements. Open {businessInfo.businessHours.display}.
          </p>
          <div className="pt-2">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] px-8 py-3.5 rounded-full font-jost text-[13px] font-medium tracking-wide transition-all shadow-md"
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
