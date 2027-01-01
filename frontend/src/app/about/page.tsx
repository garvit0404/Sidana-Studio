'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Sparkles, Shield, Heart, Film } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { businessInfo } from '@/config/business';

const MILESTONES = [
  {
    year: 'c. 1970',
    title: 'The Foundation',
    desc: 'Sidana Studio begins its journey in Ellenabad, Haryana, building a lasting commitment to careful portraiture and event photography.',
  },
  {
    year: '1990s',
    title: 'Weddings & Videography',
    desc: 'Expanding across weddings, family celebrations, and videography to preserve complete memories for generations.',
  },
  {
    year: '2000s',
    title: 'Digital & Cinematic Craft',
    desc: 'Adopting modern digital photography, cinematic wedding films, and contemporary editing while staying true to timeless storytelling.',
  },
  {
    year: 'Today',
    title: 'Private AI Photo Discovery',
    desc: 'Pairing decades of studio experience with privacy-first facial matching so invited guests can find their event photos with ease.',
  },
];

const FAQS = [
  {
    q: 'How far in advance should we reserve our wedding dates?',
    a: 'To ensure dedicated attention and timely post-production, we recommend getting in touch as early as possible once your wedding dates are finalized.',
  },
  {
    q: 'How does the guest facial recognition discovery work?',
    a: 'When an event gallery is published, authorized guests receive a private invitation link and PIN. After explicit consent and a verification selfie, our system matches photographs strictly within that event. Facial embeddings are protected by an automated 30-day retention policy.',
  },
  {
    q: 'Where is Sidana Studio located and what are your hours?',
    a: `We are located at ${businessInfo.address.full}. The studio is open ${businessInfo.businessHours.days}, from ${businessInfo.businessHours.opening} to ${businessInfo.businessHours.closing}.`,
  },
  {
    q: 'What photography and videography services do you offer?',
    a: `Our services include ${businessInfo.services.join(', ')}. Contact us directly to discuss your requirements.`,
  },
];

export default function AboutPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <main className="min-h-screen bg-[#100E0D] text-[#F6EAD7] selection:bg-[#C9A56C] selection:text-[#16100B]">
      <Navbar />

      {/* Hero Header */}
      <section className="pt-32 pb-16 px-6 lg:px-16 border-b border-[#3A3024]/70 text-center max-w-4xl mx-auto">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#C9A56C]" />
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#A99C8B] uppercase">
            HERITAGE & PHILOSOPHY
          </span>
        </div>
        <h1 className="font-cormorant text-[48px] sm:text-[60px] lg:text-[68px] leading-[1.05] font-semibold text-[#F6EAD7] tracking-tight mb-5">
          Over 50 Years of<br />Timeless Storytelling.
        </h1>
        <p className="font-jost text-[15px] sm:text-[16px] text-[#A99C8B] max-w-xl mx-auto font-light leading-relaxed">
          Established around {businessInfo.established} in {businessInfo.address.city}, {businessInfo.address.state}, {businessInfo.name} preserves life&apos;s most meaningful celebrations with care and modern craft.
        </p>
      </section>

      {/* Heritage Narrative & Archival Imagery */}
      <section className="max-w-7xl mx-auto px-6 lg:px-16 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          <div className="lg:col-span-6 space-y-6">
            <span className="font-jost text-[11px] font-semibold tracking-[0.2em] text-[#C9A56C] uppercase block">
              {businessInfo.establishedLabel.toUpperCase()} &middot; {businessInfo.address.city.toUpperCase()}, {businessInfo.address.state.toUpperCase()}
            </span>
            <h2 className="font-cormorant text-[36px] sm:text-[44px] text-[#F6EAD7] font-semibold leading-[1.1]">
              A Legacy of Photography &amp; Videography.
            </h2>
            {businessInfo.about.paragraphs.map((paragraph) => (
              <p key={paragraph} className="font-jost text-[14px] text-[#A99C8B] font-light leading-relaxed">
                {paragraph}
              </p>
            ))}
          </div>

          <div className="lg:col-span-6 relative">
            <div className="relative aspect-[4/3] rounded-sm overflow-hidden bg-[#16120F] p-2.5 border border-[#3A3024] shadow-xl">
              <Image
                src="/images/about-archive.webp"
                alt="Heritage wedding archive celebration"
                fill
                loading="lazy"
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Timeline Section */}
      <section className="bg-[#1A1410] py-24 px-6 lg:px-16 border-y border-[#3A3024]">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#A99C8B] uppercase block mb-2">
              OUR CHRONICLE
            </span>
            <h2 className="font-cormorant text-[38px] sm:text-[46px] text-[#F6EAD7] font-semibold">
              Milestones Across Decades
            </h2>
          </div>

          <div className="relative border-l border-[#C9A56C]/40 ml-4 md:ml-32 space-y-12">
            {MILESTONES.map((m) => (
              <div key={m.year} className="relative pl-8 md:pl-12">
                {/* Timeline Dot */}
                <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#C9A56C]" />

                {/* Year Label */}
                <span className="font-cormorant text-[26px] md:text-[30px] font-bold text-[#C9A56C] leading-none block md:absolute md:-left-28 md:top-0">
                  {m.year}
                </span>

                <h3 className="font-cormorant text-[22px] font-semibold text-[#F6EAD7] mt-1">
                  {m.title}
                </h3>
                <p className="font-jost text-[13px] text-[#A99C8B] font-light leading-relaxed mt-1 max-w-xl">
                  {m.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Philosophy Pillars */}
      <section className="max-w-7xl mx-auto px-6 lg:px-16 py-24">
        <div className="text-center mb-16 max-w-2xl mx-auto">
          <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#A99C8B] uppercase block mb-2">
            WHAT GUIDES US
          </span>
          <h2 className="font-cormorant text-[38px] sm:text-[46px] text-[#F6EAD7] font-semibold">
            The Sidana Philosophy
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="p-8 rounded-xl bg-[#16120F] border border-[#3A3024] space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-[#100E0D] border border-[#3A3024] flex items-center justify-center text-[#C9A56C]">
              <Heart className="w-5 h-5 stroke-[1.5]" />
            </div>
            <h3 className="font-cormorant text-[24px] font-semibold text-[#F6EAD7]">
              Unobtrusive Reverence
            </h3>
            <p className="font-jost text-[13px] text-[#A99C8B] font-light leading-relaxed">
              We never fabricate artificial drama or interrupt sacred traditions. Our lenses document the quiet tears of parents and unscripted laughter as they naturally unfold.
            </p>
          </div>

          <div className="p-8 rounded-xl bg-[#16120F] border border-[#3A3024] space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-[#100E0D] border border-[#3A3024] flex items-center justify-center text-[#C9A56C]">
              <Film className="w-5 h-5 stroke-[1.5]" />
            </div>
            <h3 className="font-cormorant text-[24px] font-semibold text-[#F6EAD7]">
              True-To-Life Color
            </h3>
            <p className="font-jost text-[13px] text-[#A99C8B] font-light leading-relaxed">
              We reject transient Instagram filters. We preserve the authentic warmth of Indian skin tones, sacred marigolds, and the true red vermilion of bridal heritage.
            </p>
          </div>

          <div className="p-8 rounded-xl bg-[#16120F] border border-[#3A3024] space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-[#100E0D] border border-[#3A3024] flex items-center justify-center text-[#C9A56C]">
              <Shield className="w-5 h-5 stroke-[1.5]" />
            </div>
            <h3 className="font-cormorant text-[24px] font-semibold text-[#F6EAD7]">
              Ethical AI Privacy
            </h3>
            <p className="font-jost text-[13px] text-[#A99C8B] font-light leading-relaxed">
              Every guest biometric vector is event-scoped and destroyed within 30 days. We respect privacy as deeply as we respect photographic artistry.
            </p>
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions */}
      <section id="faqs" className="bg-[#100E0D] pb-24 px-6 lg:px-16 scroll-mt-24">
        <div className="max-w-3xl mx-auto border-t border-[#3A3024] pt-20">
          <div className="text-center mb-12">
            <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#A99C8B] uppercase block mb-2">
              COMMON INQUIRIES
            </span>
            <h2 className="font-cormorant text-[36px] sm:text-[42px] text-[#F6EAD7] font-semibold">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-4">
            {FAQS.map((faq, idx) => (
              <div
                key={faq.q}
                className="border border-[#3A3024] rounded-lg bg-[#16120F] overflow-hidden transition-all"
              >
                <button
                  type="button"
                  aria-expanded={openFaq === idx}
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="w-full p-5 text-left flex items-center justify-between gap-4 font-jost text-[14px] font-medium text-[#F6EAD7]"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#C9A56C] transition-transform duration-300 ${
                      openFaq === idx ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openFaq === idx && (
                  <div className="px-5 pb-5 text-[13px] font-jost text-[#A99C8B] font-light leading-relaxed border-t border-[#3A3024]/40 pt-3">
                    {faq.a}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="text-center mt-12">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 text-[#C9A56C] hover:text-[#F1D39C] font-jost text-[13px] font-medium tracking-wide uppercase"
            >
              <span>Have More Questions? Speak With Our Studio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
