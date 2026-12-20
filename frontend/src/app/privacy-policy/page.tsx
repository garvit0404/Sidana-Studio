'use client';

import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { Lock, Clock, Trash2 } from 'lucide-react';

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] selection:bg-[#B95F2C] selection:text-white">
      <Navbar />

      <section className="pt-32 pb-14 px-6 lg:px-16 border-b border-[#D9CEC2]/70 text-center max-w-4xl mx-auto">
        <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#B95F2C] uppercase block mb-3">
          LEGAL & COMPLIANCE &middot; POLICY V1.0
        </span>
        <h1 className="font-cormorant text-[44px] sm:text-[54px] font-semibold text-[#29241F] tracking-tight mb-4">
          Biometric & Data Privacy Policy
        </h1>
        <p className="font-jost text-[14px] text-[#766B60] max-w-lg mx-auto font-light leading-relaxed">
          Sidana Studios is committed to the highest standards of photographic integrity and biometric data privacy under Indian and international regulations.
        </p>
      </section>

      <section className="max-w-4xl mx-auto px-6 lg:px-16 py-16 space-y-12">
        {/* Core Guarantees Banner */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 p-6 rounded-2xl bg-[#F2E9DF] border border-[#D9CEC2]">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-[#B95F2C] flex-shrink-0 mt-0.5" />
            <div>
              <h4 className="font-jost font-semibold text-[13px] text-[#29241F]">30-Day Auto-Purge</h4>
              <p className="font-jost text-[12px] text-[#766B60] font-light mt-0.5">Biometric vectors automatically expire and are deleted after 30 days.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#B95F2C] flex-shrink-0 mt-0.5" />
            <div>
              <h4 className="font-jost font-semibold text-[13px] text-[#29241F]">Event-Scoped Isolation</h4>
              <p className="font-jost text-[12px] text-[#766B60] font-light mt-0.5">Your face is matched exclusively within the event you were invited to.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Trash2 className="w-5 h-5 text-[#B95F2C] flex-shrink-0 mt-0.5" />
            <div>
              <h4 className="font-jost font-semibold text-[13px] text-[#29241F]">Instant Right to Delete</h4>
              <p className="font-jost text-[12px] text-[#766B60] font-light mt-0.5">One-click immediate revocation purges all facial data on demand.</p>
            </div>
          </div>
        </div>

        {/* Policy Content */}
        <div className="space-y-8 font-jost text-[14px] text-[#766B60] font-light leading-relaxed">
          <div className="space-y-3">
            <h2 className="font-cormorant text-[26px] font-semibold text-[#29241F]">
              1. Scope & Purpose of Biometric Processing
            </h2>
            <p>
              Sidana Studios operates an AI-assisted photo discovery platform designed to allow event guests to quickly locate photographs featuring their likeness among thousands of wedding images.
            </p>
            <p>
              Biometric processing is strictly optional. No guest is required to participate in biometric matching to attend an event or request photographs manually from the host.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-cormorant text-[26px] font-semibold text-[#29241F]">
              2. Strict 30-Day Biometric Retention Guarantee
            </h2>
            <p>
              When an authorized guest uploads a verification portrait or captures a camera selfie, our server computes a 128-dimensional mathematical vector (embedding). 
            </p>
            <p className="p-4 rounded-xl bg-white border border-[#D9CEC2] text-[#29241F] font-normal">
              <strong>Mandatory Expiry &amp; Backups:</strong> All guest biometric face embeddings and active guest match sessions are assigned a non-extendable 30-day expiration window. Database TTL indexes and scheduled daily/hourly cleanup jobs purge expired active vectors. Encrypted database backups rotate on a 7–14 day schedule, after which deleted records are physically overwritten.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-cormorant text-[26px] font-semibold text-[#29241F]">
              3. Immediate Temporary Selfie Deletion
            </h2>
            <p>
              The raw selfie photograph uploaded by the guest is deleted from the filesystem immediately upon vector extraction. The studio does NOT maintain, store, or archive the guest&apos;s personal selfie photograph in long-term storage.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-cormorant text-[26px] font-semibold text-[#29241F]">
              4. Event Isolation & No Cross-Event Queries
            </h2>
            <p>
              Guest biometric vectors are strictly isolated to the event for which the guest holds an active invitation. The system strictly forbids unscoped or cross-event database queries. Your facial profile is never searched against other client events.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-cormorant text-[26px] font-semibold text-[#29241F]">
              5. Right to Withdraw Consent & Immediate Deletion
            </h2>
            <p>
              Guests maintain the unconditional right to withdraw consent at any time. Clicking &quot;Permanently Delete My Biometric Data&quot; in the gallery instantly revokes all consent records, deletes the facial embedding from the user record, and invalidates all active matching sessions.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-cormorant text-[26px] font-semibold text-[#29241F]">
              6. Protection of Original 4K Photographs
            </h2>
            <p>
              Master high-resolution photographs are preserved in private, access-controlled storage. Originals are never served through public static web directories. Every preview, thumbnail, and original master download enforces authenticated event membership and face-match authorization (with optional short-lived signed download grants where issued).
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-cormorant text-[26px] font-semibold text-[#29241F]">
              7. Contact Our Data Protection Officer
            </h2>
            <p>
              For privacy inquiries, audit requests, or data deletion verification, contact our Data Protection Officer at:
              <br />
              <strong className="text-[#29241F]">privacy@sidanastudios.com</strong> &middot; Sidana Studios, Ring Road, Lajpat Nagar III, New Delhi, India.
            </p>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
