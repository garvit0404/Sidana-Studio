'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Sparkles, Shield, Heart, Film } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

const MILESTONES = [
  {
    year: '1970',
    title: 'The Foundation',
    desc: 'Master portraitist O.P. Sidana establishes the studio in New Delhi, specializing in large-format black & white darkroom portraiture.',
  },
  {
    year: '1985',
    title: 'Royal Indian Ceremonies',
    desc: 'The studio pioneers multi-day wedding commissions across heritage estates and havelis throughout Punjab, Rajasthan, and Delhi.',
  },
  {
    year: '2002',
    title: 'The Digital Cinema Transition',
    desc: 'Transitioning to high-definition cinematography, introducing theatrical documentary narrative edits to Indian wedding films.',
  },
  {
    year: '2018',
    title: 'International Destinations',
    desc: 'Expanding our signature style across royal palaces in Udaipur, Jodhpur, and destination celebrations in Italy and Dubai.',
  },
  {
    year: '2026',
    title: 'AI Facial Recognition Era',
    desc: 'Pioneering private, privacy-first biometric discovery allowing thousands of wedding guests to find their moments in seconds.',
  },
];

const FAQS = [
  {
    q: 'How far in advance should we reserve our wedding dates?',
    a: 'Due to our commitment to lead photographer presence and bespoke post-production, we accept a limited number of commissions each season. We recommend reserving 6 to 12 months in advance.',
  },
  {
    q: 'How does the guest facial recognition discovery work?',
    a: 'When an event gallery is published, authorized guests receive a private invitation code. By uploading a single verification selfie, our server-side neural network indexes matches strictly within that event. Facial embeddings are protected by an automated 30-day auto-purge policy.',
  },
  {
    q: 'Do you travel for destination weddings across India and internationally?',
    a: 'Yes. Over 60% of our commissions take place in destination locations, including Udaipur, Jaipur, Goa, Kerala, Europe, and the Middle East. Our team travels fully equipped with mobile backup stations.',
  },
  {
    q: 'What is your turnaround time for final master photographs and films?',
    a: 'A curated highlight preview teaser is delivered within 7 to 10 days of your ceremony. The complete 4K master gallery and cinematic feature film are meticulously graded and delivered within 8 to 12 weeks.',
  },
];

export default function AboutPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] selection:bg-[#B95F2C] selection:text-white">
      <Navbar />

      {/* Hero Header */}
      <section className="pt-32 pb-16 px-6 lg:px-16 border-b border-[#D9CEC2]/70 text-center max-w-4xl mx-auto">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#B95F2C]" />
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#766B60] uppercase">
            HERITAGE & PHILOSOPHY
          </span>
        </div>
        <h1 className="font-cormorant text-[48px] sm:text-[60px] lg:text-[68px] leading-[1.05] font-semibold text-[#29241F] tracking-tight mb-5">
          Fifty-Five Years of<br />Timeless Storytelling.
        </h1>
        <p className="font-jost text-[15px] sm:text-[16px] text-[#766B60] max-w-xl mx-auto font-light leading-relaxed">
          Founded in 1970, Sidana Studios has documented India&apos;s grandest wedding dynasties with reverence, poetic realism, and technological innovation.
        </p>
      </section>

      {/* Heritage Narrative & Archival Imagery */}
      <section className="max-w-7xl mx-auto px-6 lg:px-16 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          <div className="lg:col-span-6 space-y-6">
            <span className="font-jost text-[11px] font-semibold tracking-[0.2em] text-[#B95F2C] uppercase block">
              EST. 1970 &middot; NEW DELHI
            </span>
            <h2 className="font-cormorant text-[36px] sm:text-[44px] text-[#29241F] font-semibold leading-[1.1]">
              A Camera, a Darkroom, and an Obsession with Emotion.
            </h2>
            <p className="font-jost text-[14px] text-[#766B60] font-light leading-relaxed">
              When our studio opened its doors over five decades ago, photography was an act of deliberate patience. Each exposure was measured, each print crafted by hand under the amber glow of the darkroom.
            </p>
            <p className="font-jost text-[14px] text-[#766B60] font-light leading-relaxed">
              Today, while our technology has evolved from silver gelatin plates to 4K cinematic cameras and facial vector indexing, our guiding philosophy remains unchanged: we capture memories so that fifty years from now, you can feel the exact heartbeat of that fleeting second.
            </p>
          </div>

          <div className="lg:col-span-6 relative">
            <div className="relative aspect-[4/3] rounded-sm overflow-hidden bg-white p-2.5 border border-[#D9CEC2] shadow-xl">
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
      <section className="bg-[#F2E9DF] py-24 px-6 lg:px-16 border-y border-[#D9CEC2]">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#766B60] uppercase block mb-2">
              OUR CHRONICLE
            </span>
            <h2 className="font-cormorant text-[38px] sm:text-[46px] text-[#29241F] font-semibold">
              Milestones Across Decades
            </h2>
          </div>

          <div className="relative border-l border-[#B95F2C]/40 ml-4 md:ml-32 space-y-12">
            {MILESTONES.map((m) => (
              <div key={m.year} className="relative pl-8 md:pl-12">
                {/* Timeline Dot */}
                <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#B95F2C]" />

                {/* Year Label */}
                <span className="font-cormorant text-[26px] md:text-[30px] font-bold text-[#B95F2C] leading-none block md:absolute md:-left-28 md:top-0">
                  {m.year}
                </span>

                <h3 className="font-cormorant text-[22px] font-semibold text-[#29241F] mt-1">
                  {m.title}
                </h3>
                <p className="font-jost text-[13px] text-[#766B60] font-light leading-relaxed mt-1 max-w-xl">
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
          <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#766B60] uppercase block mb-2">
            WHAT GUIDES US
          </span>
          <h2 className="font-cormorant text-[38px] sm:text-[46px] text-[#29241F] font-semibold">
            The Sidana Philosophy
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="p-8 rounded-xl bg-white border border-[#D9CEC2] space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-[#FAF7F2] border border-[#D9CEC2] flex items-center justify-center text-[#B95F2C]">
              <Heart className="w-5 h-5 stroke-[1.5]" />
            </div>
            <h3 className="font-cormorant text-[24px] font-semibold text-[#29241F]">
              Unobtrusive Reverence
            </h3>
            <p className="font-jost text-[13px] text-[#766B60] font-light leading-relaxed">
              We never fabricate artificial drama or interrupt sacred traditions. Our lenses document the quiet tears of parents and unscripted laughter as they naturally unfold.
            </p>
          </div>

          <div className="p-8 rounded-xl bg-white border border-[#D9CEC2] space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-[#FAF7F2] border border-[#D9CEC2] flex items-center justify-center text-[#B95F2C]">
              <Film className="w-5 h-5 stroke-[1.5]" />
            </div>
            <h3 className="font-cormorant text-[24px] font-semibold text-[#29241F]">
              True-To-Life Color
            </h3>
            <p className="font-jost text-[13px] text-[#766B60] font-light leading-relaxed">
              We reject transient Instagram filters. We preserve the authentic warmth of Indian skin tones, sacred marigolds, and the true red vermilion of bridal heritage.
            </p>
          </div>

          <div className="p-8 rounded-xl bg-white border border-[#D9CEC2] space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-[#FAF7F2] border border-[#D9CEC2] flex items-center justify-center text-[#B95F2C]">
              <Shield className="w-5 h-5 stroke-[1.5]" />
            </div>
            <h3 className="font-cormorant text-[24px] font-semibold text-[#29241F]">
              Ethical AI Privacy
            </h3>
            <p className="font-jost text-[13px] text-[#766B60] font-light leading-relaxed">
              Every guest biometric vector is event-scoped and destroyed within 30 days. We respect privacy as deeply as we respect photographic artistry.
            </p>
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions */}
      <section id="faqs" className="bg-[#FAF7F2] pb-24 px-6 lg:px-16 scroll-mt-24">
        <div className="max-w-3xl mx-auto border-t border-[#D9CEC2] pt-20">
          <div className="text-center mb-12">
            <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#766B60] uppercase block mb-2">
              COMMON INQUIRIES
            </span>
            <h2 className="font-cormorant text-[36px] sm:text-[42px] text-[#29241F] font-semibold">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-4">
            {FAQS.map((faq, idx) => (
              <div
                key={faq.q}
                className="border border-[#D9CEC2] rounded-lg bg-white overflow-hidden transition-all"
              >
                <button
                  type="button"
                  aria-expanded={openFaq === idx}
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="w-full p-5 text-left flex items-center justify-between gap-4 font-jost text-[14px] font-medium text-[#29241F]"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#B95F2C] transition-transform duration-300 ${
                      openFaq === idx ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openFaq === idx && (
                  <div className="px-5 pb-5 text-[13px] font-jost text-[#766B60] font-light leading-relaxed border-t border-[#D9CEC2]/40 pt-3">
                    {faq.a}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="text-center mt-12">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 text-[#B95F2C] hover:text-[#9F4D23] font-jost text-[13px] font-medium tracking-wide uppercase"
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
