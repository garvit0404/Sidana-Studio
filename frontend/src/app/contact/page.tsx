'use client';

import { useState } from 'react';
import { MapPin, Phone, Mail, Clock, Send, CheckCircle2, Sparkles, Loader2 } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import api from '@/lib/api';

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
    service: 'Wedding Photography & Cinema',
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
      setErrorMsg(msg || 'Unable to submit your inquiry right now. Please try again or reach out by phone or email.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] selection:bg-[#B95F2C] selection:text-white">
      <Navbar />

      {/* Hero Header */}
      <section className="pt-32 pb-16 px-6 lg:px-16 border-b border-[#D9CEC2]/70 text-center max-w-4xl mx-auto">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#B95F2C]" />
          <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#766B60] uppercase">
            COMMISSIONS & INQUIRIES
          </span>
        </div>
        <h1 className="font-cormorant text-[48px] sm:text-[60px] lg:text-[68px] leading-[1.05] font-semibold text-[#29241F] tracking-tight mb-5">
          Let&apos;s Create Timeless Memories.
        </h1>
        <p className="font-jost text-[15px] sm:text-[16px] text-[#766B60] max-w-xl mx-auto font-light leading-relaxed">
          Tell us about your upcoming celebration. We review every inquiry personally and respond within 24 to 48 hours.
        </p>
      </section>

      {/* Main Form & Contact Information Grid */}
      <section className="max-w-7xl mx-auto px-6 lg:px-16 py-16 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16">
          
          {/* Left Column: Contact Details (Span 5) */}
          <div className="lg:col-span-5 space-y-10">
            <div>
              <span className="font-jost text-[11px] font-semibold tracking-[0.2em] text-[#B95F2C] uppercase block mb-2">
                NEW DELHI FLAGSHIP STUDIO
              </span>
              <h2 className="font-cormorant text-[36px] font-semibold text-[#29241F] leading-tight">
                Sidana Studios Heritage Atelier
              </h2>
              <p className="font-jost text-[14px] text-[#766B60] font-light leading-relaxed mt-3">
                Appointments are held by prior reservation in our gallery salon for in-person album previews and wedding cinema screenings.
              </p>
            </div>

            <div className="space-y-6 pt-4 border-t border-[#D9CEC2]">
              <div className="flex items-start gap-3.5">
                <MapPin className="w-5 h-5 text-[#B95F2C] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#29241F] uppercase tracking-wide">Studio Address</h4>
                  <p className="font-jost text-[13px] text-[#766B60] font-light mt-0.5 leading-relaxed">
                    Sidana Studios, Ring Road, Lajpat Nagar III,<br />New Delhi, 110024, India
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Phone className="w-5 h-5 text-[#B95F2C] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#29241F] uppercase tracking-wide">Direct Telephone</h4>
                  <p className="font-jost text-[13px] text-[#766B60] font-light mt-0.5">
                    +91 98765 43210 &middot; +91 (011) 4123 4567
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Mail className="w-5 h-5 text-[#B95F2C] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#29241F] uppercase tracking-wide">Electronic Mail</h4>
                  <p className="font-jost text-[13px] text-[#766B60] font-light mt-0.5">
                    hello@sidanastudios.com &middot; weddings@sidanastudios.com
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Clock className="w-5 h-5 text-[#B95F2C] flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-jost font-semibold text-[13px] text-[#29241F] uppercase tracking-wide">Studio Hours</h4>
                  <p className="font-jost text-[13px] text-[#766B60] font-light mt-0.5">
                    Tuesday – Sunday: 10:30 AM – 7:30 PM (Mondays Closed)
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Inquiry Form (Span 7) */}
          <div className="lg:col-span-7 bg-white border border-[#D9CEC2] rounded-2xl p-8 sm:p-10 shadow-sm">
            {submitted ? (
              <div className="py-16 text-center space-y-4">
                <CheckCircle2 className="w-14 h-14 text-[#B95F2C] mx-auto" />
                <h3 className="font-cormorant text-[32px] font-semibold text-[#29241F]">
                  Inquiry Received with Gratitude
                </h3>
                <p className="font-jost text-[14px] text-[#766B60] max-w-md mx-auto leading-relaxed">
                  Thank you, {form.name}. Our studio director will review your event details and contact you via phone and email within 24 hours.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                <div>
                  <h3 className="font-cormorant text-[28px] font-semibold text-[#29241F] mb-1">
                    Tell Us About Your Celebration
                  </h3>
                  <p className="font-jost text-[12px] text-[#766B60] font-light">
                    Fields marked with an asterisk (*) are required.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-name" className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide">
                      Your Full Name *
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      placeholder="e.g. Meera Kapoor"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#D9CEC2] bg-[#FAF7F2] font-jost text-[13px] focus:border-[#B95F2C] outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="contact-phone" className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide">
                      Mobile Number *
                    </label>
                    <input
                      id="contact-phone"
                      type="tel"
                      required
                      placeholder="+91 98765 43210"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#D9CEC2] bg-[#FAF7F2] font-jost text-[13px] focus:border-[#B95F2C] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-email" className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide">
                      Email Address *
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      placeholder="meera@example.com"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#D9CEC2] bg-[#FAF7F2] font-jost text-[13px] focus:border-[#B95F2C] outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="contact-date" className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide">
                      Tentative Date
                    </label>
                    <input
                      id="contact-date"
                      type="date"
                      value={form.eventDate}
                      onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#D9CEC2] bg-[#FAF7F2] font-jost text-[13px] focus:border-[#B95F2C] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="contact-city" className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide">
                      City / Destination
                    </label>
                    <input
                      id="contact-city"
                      type="text"
                      placeholder="e.g. Udaipur / Jaipur / New Delhi"
                      value={form.eventCity}
                      onChange={(e) => setForm({ ...form, eventCity: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#D9CEC2] bg-[#FAF7F2] font-jost text-[13px] focus:border-[#B95F2C] outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="contact-service" className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide">
                      Desired Services
                    </label>
                    <select
                      id="contact-service"
                      value={form.service}
                      onChange={(e) => setForm({ ...form, service: e.target.value })}
                      className="w-full px-4 py-3 rounded-lg border border-[#D9CEC2] bg-[#FAF7F2] font-jost text-[13px] focus:border-[#B95F2C] outline-none text-[#29241F]"
                    >
                      <option>Wedding Photography & Cinema</option>
                      <option>Wedding Photography Only</option>
                      <option>Cinematic Wedding Films</option>
                      <option>Pre-Wedding Narrative Shoot</option>
                      <option>Corporate & Gala Coverage</option>
                      <option>Fine-Art Portrait Session</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="contact-message" className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide">
                    Share Your Vision or Event Details
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    placeholder="Tell us about the venue, estimated guests, ceremonies, or unique family traditions..."
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    className="w-full px-4 py-3 rounded-lg border border-[#D9CEC2] bg-[#FAF7F2] font-jost text-[13px] focus:border-[#B95F2C] outline-none resize-none"
                  />
                </div>

                {errorMsg && (
                  <p role="alert" className="font-jost text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#B95F2C] hover:bg-[#9F4D23] disabled:opacity-60 text-white py-3.5 rounded-lg font-jost font-medium text-[13px] transition-all shadow-sm uppercase tracking-wider flex items-center justify-center gap-2"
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
