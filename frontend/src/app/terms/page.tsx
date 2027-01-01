'use client';

import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { businessInfo } from '@/config/business';

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#100E0D] text-[#F6EAD7] selection:bg-[#C9A56C] selection:text-[#16100B]">
      <Navbar />

      <section className="pt-32 pb-14 px-6 lg:px-16 border-b border-[#3A3024]/70 text-center max-w-4xl mx-auto">
        <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#C9A56C] uppercase block mb-3">
          TERMS OF ENGAGEMENT & USAGE
        </span>
        <h1 className="font-cormorant text-[44px] sm:text-[54px] font-semibold text-[#F6EAD7] tracking-tight mb-4">
          Terms & Conditions
        </h1>
        <p className="font-jost text-[14px] text-[#A99C8B] max-w-lg mx-auto font-light leading-relaxed">
          Please review the terms governing photography commissions, private digital gallery access, and image licensing.
        </p>
      </section>

      <section className="max-w-4xl mx-auto px-6 lg:px-16 py-16 space-y-10 font-jost text-[14px] text-[#A99C8B] font-light leading-relaxed">
        <div className="space-y-3">
          <h2 className="font-cormorant text-[26px] font-semibold text-[#F6EAD7]">
            1. Commission Booking & Retainers
          </h2>
          <p>
            Dates for wedding and cinematic commissions are reserved solely upon execution of a formal commission agreement and receipt of an initial non-refundable booking deposit (typically 50%). Dates are not held on tentative inquiries.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="font-cormorant text-[26px] font-semibold text-[#F6EAD7]">
            2. Delivery Timelines & Revisions
          </h2>
          <p>
            Teaser highlights are delivered within 7 to 10 days post-event. Full-resolution master collections and feature-length cinematic edits undergo meticulous color grading and are typically delivered via the private online gallery within 8 to 12 weeks.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="font-cormorant text-[26px] font-semibold text-[#F6EAD7]">
            3. Private Guest Access & Invitation Conduct
          </h2>
          <p>
            Guests entering private event galleries agree to utilize invitation tokens solely for personal, non-commercial retrieval of photographs in which they appear. Sharing invitation credentials publicly or attempting to tamper with similarity thresholds is strictly prohibited.
          </p>
        </div>

        <div className="space-y-3" id="refund">
          <h2 className="font-cormorant text-[26px] font-semibold text-[#F6EAD7]">
            4. Rescheduling & Refund Policy
          </h2>
          <p>
            In the event of a postponement announced at least 90 days prior to the reserved date, booking retainers may be transferred to an alternate mutually agreeable date within 12 months, subject to studio availability. Cancellations without rescheduling result in forfeiture of the deposit.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="font-cormorant text-[26px] font-semibold text-[#F6EAD7]">
            5. Copyright & Licensing
          </h2>
          <p>
            {businessInfo.name} retains worldwide copyright in all master photographs and films created. Clients receive a perpetual, non-exclusive license for personal printing, digital sharing, and archiving. Commercial resale or commercial advertising use requires prior written authorization.
          </p>
        </div>
      </section>

      <Footer />
    </main>
  );
}
