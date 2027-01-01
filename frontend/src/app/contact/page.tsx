'use client';

import { useState } from 'react';
import { MapPin, Phone, Clock, Send, CheckCircle2, Sparkles, Loader2, ExternalLink } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import api from '@/lib/api';
import { businessInfo, getMapsUrl } from '@/config/business';

export default function ContactPage() {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    eventDate: '',
    eventCity: '',
    guestCount: '',
    service: businessInfo.services[0] as string,
    message: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await api.post('/contact', form);
      setSubmitted(true);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Unable to submit your inquiry right now. Please try again or reach out by phone.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#100E0D] text-[#F6EAD7] selection:bg-[#C9A56C] selection:text-[#16100B]">
      <Navbar />

      {/* Hero Header */}
      <section className="pt-32 pb-16 px-6 lg:px-16 border-b border-[#3A3024]/70 text-center max-w-4xl mx-auto">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#C9A56C]" />
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#A99C8B] uppercase">
            COMMISSIONS & INQUIRIES
          </span>
        </div>
        <h1 className="font-cormorant text-[48px] sm:text-[60px] lg:text-[68px] leading-[1.05] font-semibold text-[#F6EAD7] tracking-tight mb-5">
          Let&apos;s Create Timeless Memories.
        </h1>
        <p className="font-jost text-[15px] sm:text-[16px] text-[#A99C8B] max-w-xl mx-auto font-light leading-relaxed">
          Tell us about your upcoming celebration. We review every inquiry personally and respond within 24 to 48 hours.
        </p>
      </section>

      {/* Main Form & Contact Information Grid */}
      <section className="max-w-7xl mx-auto px-6 lg:px-16 py-16 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16">
          
          {/* Left Column: Contact Details (Span 5) */}
          <div className="lg:col-span-5 space-y-10">
            <div>
              <span className="font-jost text-[11px] font-semibold tracking-[0.2em] text-[#C9A56C] uppercase block mb-2">
                {businessInfo.address.city.toUpperCase()}, {businessInfo.address.state.toUpperCase()}
              </span>
              <h2 className="font-cormorant text-[36px] font-semibold text-[#F6EAD7] leading-tight">
                {businessInfo.name}
              </h2>
              <p className="font-jost text-[14px] text-[#A99C8B] font-light leading-relaxed mt-3">
                Visit our studio during business hours or call us to discuss your wedding, portrait, film, or printing requirements.
              </p>
            </div>

            <div className="space-y-6 pt-4 border-t border-[#3A3024]">
              <div className="flex items-start gap-3.5">
                <MapPin className="w-5 h-5 text-[#C9A56C] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#F6EAD7] uppercase tracking-wide">Studio Address</h4>
                  <a
                    href={getMapsUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-jost text-[13px] text-[#A99C8B] hover:text-[#C9A56C] transition-colors font-light mt-0.5 leading-relaxed block"
                  >
                    {businessInfo.address.street},<br />
                    {businessInfo.address.city}, {businessInfo.address.district},<br />
                    {businessInfo.address.state} – {businessInfo.address.postalCode}, {businessInfo.address.country}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Phone className="w-5 h-5 text-[#C9A56C] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#F6EAD7] uppercase tracking-wide">Direct Telephone</h4>
                  <div className="font-jost text-[13px] text-[#A99C8B] font-light mt-0.5 flex flex-col gap-1">
                    <a
                      href={businessInfo.contact.primary.href}
                      className="hover:text-[#C9A56C] transition-colors"
                    >
                      {businessInfo.contact.primary.display}
                    </a>
                    <a
                      href={businessInfo.contact.secondary.href}
                      className="hover:text-[#C9A56C] transition-colors"
                    >
                      {businessInfo.contact.secondary.display}
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Clock className="w-5 h-5 text-[#C9A56C] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#F6EAD7] uppercase tracking-wide">Business Hours</h4>
                  <p className="font-jost text-[13px] text-[#A99C8B] font-light mt-0.5">
                    {businessInfo.businessHours.days}: {businessInfo.businessHours.opening} – {businessInfo.businessHours.closing}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <ExternalLink className="w-5 h-5 text-[#C9A56C] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#F6EAD7] uppercase tracking-wide">Connect Online</h4>
                  <div className="font-jost text-[13px] text-[#A99C8B] font-light mt-1 flex flex-wrap gap-4">
                    <a
                      href={businessInfo.social.instagram}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#C9A56C] transition-colors underline underline-offset-4 decoration-[#3A3024]"
                    >
                      Instagram
                    </a>
                    <a
                      href={businessInfo.social.youtube}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#C9A56C] transition-colors underline underline-offset-4 decoration-[#3A3024]"
                    >
                      YouTube
                    </a>
                    <a
                      href={businessInfo.social.justdial}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#C9A56C] transition-colors underline underline-offset-4 decoration-[#3A3024]"
                    >
                      Justdial
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Inquiry Form (Span 7) */}
          <div className="lg:col-span-7 bg-[#16120F] border border-[#3A3024] rounded-2xl p-8 sm:p-10 shadow-sm">
            {submitted ? (
              <div className="py-16 text-center space-y-4">
                <CheckCircle2 className="w-14 h-14 text-[#C9A56C] mx-auto" />
                <h3 className="font-cormorant text-[32px] font-semibold text-[#F6EAD7]">
                  Inquiry Received with Gratitude
                </h3>
                <p className="font-jost text-[14px] text-[#A99C8B] max-w-md mx-auto leading-relaxed">
                  Thank you, {form.name}. Our studio director will review your event details and contact you via phone and email within 24 hours.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                <div>
                  <h3 className="font-cormorant text-[28px] font-semibold text-[#F6EAD7] mb-1">
                    Tell Us About Your Celebration
                  </h3>
                  <p className="font-jost text-[12px] text-[#A99C8B] font-light">
                    Fields marked with an asterisk (*) are required.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-name" className="font-jost text-[11px] font-medium text-[#A99C8B] block mb-1.5 uppercase tracking-wide">
                      Your Full Name *
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      placeholder="e.g. Meera Kapoor"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#3A3024] bg-[#100E0D] font-jost text-[13px] focus:border-[#C9A56C] outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="contact-phone" className="font-jost text-[11px] font-medium text-[#A99C8B] block mb-1.5 uppercase tracking-wide">
                      Mobile Number *
                    </label>
                    <input
                      id="contact-phone"
                      type="tel"
                      required
                      placeholder="+91 98XXX XXXXX"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#3A3024] bg-[#100E0D] font-jost text-[13px] focus:border-[#C9A56C] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-email" className="font-jost text-[11px] font-medium text-[#A99C8B] block mb-1.5 uppercase tracking-wide">
                      Email Address *
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      placeholder="meera@example.com"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#3A3024] bg-[#100E0D] font-jost text-[13px] focus:border-[#C9A56C] outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="contact-date" className="font-jost text-[11px] font-medium text-[#A99C8B] block mb-1.5 uppercase tracking-wide">
                      Tentative Date
                    </label>
                    <input
                      id="contact-date"
                      type="date"
                      value={form.eventDate}
                      onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#3A3024] bg-[#100E0D] font-jost text-[13px] focus:border-[#C9A56C] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-city" className="font-jost text-[11px] font-medium text-[#A99C8B] block mb-1.5 uppercase tracking-wide">
                      City / Destination
                    </label>
                    <input
                      id="contact-city"
                      type="text"
                      placeholder="e.g. Ellenabad / Sirsa / Destination"
                      value={form.eventCity}
                      onChange={(e) => setForm({ ...form, eventCity: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#3A3024] bg-[#100E0D] font-jost text-[13px] focus:border-[#C9A56C] outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="contact-service" className="font-jost text-[11px] font-medium text-[#A99C8B] block mb-1.5 uppercase tracking-wide">
                      Desired Services
                    </label>
                    <select
                      id="contact-service"
                      value={form.service}
                      onChange={(e) => setForm({ ...form, service: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#3A3024] bg-[#100E0D] font-jost text-[13px] focus:border-[#C9A56C] outline-none text-[#F6EAD7]"
                    >
                      {businessInfo.services.map((service) => (
                        <option key={service} value={service}>
                          {service}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="contact-message" className="font-jost text-[11px] font-medium text-[#A99C8B] block mb-1.5 uppercase tracking-wide">
                    Share Your Vision or Event Details
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    placeholder="Tell us about the venue, estimated guests, ceremonies, or unique family traditions..."
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    className="w-full px-4 py-3 rounded-lg border border-[#3A3024] bg-[#100E0D] font-jost text-[13px] focus:border-[#C9A56C] outline-none resize-none"
                  />
                </div>

                {errorMsg && (
                  <p role="alert" className="font-jost text-[12px] text-red-300 bg-red-950/55 border border-red-700/50 rounded-lg px-4 py-2.5">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#C9A56C] hover:bg-[#F1D39C] disabled:opacity-60 text-[#16100B] py-3.5 rounded-lg font-jost font-medium text-[13px] transition-all shadow-sm uppercase tracking-wider flex items-center justify-center gap-2"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{submitting ? 'Submitting Inquiry...' : 'Transmit Inquiry to Studio'}</span>
                </button>
              </form>
            )}
          </div>

        </div>
      </section>

      <Footer />
    </main>
  );
}
