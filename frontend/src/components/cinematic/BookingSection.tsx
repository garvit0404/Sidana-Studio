'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { businessInfo } from '@/config/business';
import api from '@/lib/api';
import styles from '@/styles/cinematic.module.css';

interface BookingFormState {
  name: string;
  email: string;
  phone: string;
  eventDate: string;
  eventCity: string;
  guestCount: string;
  service: string;
  message: string;
}

const INITIAL_FORM: BookingFormState = {
  name: '',
  email: '',
  phone: '',
  eventDate: '',
  eventCity: '',
  guestCount: '',
  service: businessInfo.services[0],
  message: '',
};

export default function BookingSection() {
  const [form, setForm] = useState<BookingFormState>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    if (!form.name.trim() || !form.email.trim() || !form.phone.trim()) {
      setErrorMsg('Please fill in your name, email address, and phone number.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/contact', form);
      setSubmitted(true);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(
        msg ||
          `Unable to submit your enquiry right now. Please try again or call ${businessInfo.contact.primary.display}.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="booking" className={styles.booking}>
      <div className={styles.bookingInner}>
        <div>
          <p className={styles.eyebrow}>Let&apos;s make memories</p>
          <h2 className={styles.headingLG}>
            Your story
            <br />
            begins <em>here.</em>
          </h2>
          <p className={`${styles.bodyCopy} mt-5`}>
            Tell us about your celebration, preferred dates, and coverage needs. Our studio team responds personally during business hours.
          </p>
          <div className="mt-8 space-y-2 text-[13px] text-[#C8B8A4] font-light">
            <p>{businessInfo.address.full}</p>
            <p>{businessInfo.businessHours.display}</p>
            <p>
              <a href={businessInfo.contact.primary.href} className="text-[#C9A56C] hover:underline">
                {businessInfo.contact.primary.display}
              </a>
              {' · '}
              <a href={businessInfo.contact.secondary.href} className="text-[#C9A56C] hover:underline">
                {businessInfo.contact.secondary.display}
              </a>
            </p>
          </div>
        </div>

        {submitted ? (
          <div className={styles.accessCard} style={{ textAlign: 'center', padding: '56px 36px' }}>
            <CheckCircle2 className="w-14 h-14 text-[#C9A56C] mx-auto mb-4" />
            <h3 className="font-cormorant text-[34px] text-[#F6EAD7]">
              Enquiry Received with Gratitude
            </h3>
            <p className="text-[14px] text-[#C8B8A4] font-light mt-3 max-w-md mx-auto leading-relaxed">
              Thank you, {form.name}. Your enquiry has been saved with {businessInfo.name}, and our team will reach out shortly.
            </p>
            <button
              type="button"
              onClick={() => {
                setForm(INITIAL_FORM);
                setSubmitted(false);
              }}
              className={`${styles.btnOutline} mt-8`}
            >
              Send Another Enquiry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className={styles.formGrid}>
            <label className={styles.field}>
              <span>Full Name *</span>
              <input
                type="text"
                required
                placeholder="Your full name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={styles.input}
              />
            </label>

            <label className={styles.field}>
              <span>Phone Number *</span>
              <input
                type="tel"
                required
                placeholder="+91 98XXX XXXXX"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={styles.input}
              />
            </label>

            <label className={styles.field}>
              <span>Email Address *</span>
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={styles.input}
              />
            </label>

            <label className={styles.field}>
              <span>Event Date</span>
              <input
                type="date"
                value={form.eventDate}
                onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                className={styles.input}
              />
            </label>

            <label className={styles.field}>
              <span>City / Venue</span>
              <input
                type="text"
                placeholder="e.g. Ellenabad / Sirsa / Destination"
                value={form.eventCity}
                onChange={(e) => setForm({ ...form, eventCity: e.target.value })}
                className={styles.input}
              />
            </label>

            <label className={styles.field}>
              <span>Estimated Guests</span>
              <input
                type="text"
                placeholder="e.g. 250"
                value={form.guestCount}
                onChange={(e) => setForm({ ...form, guestCount: e.target.value })}
                className={styles.input}
              />
            </label>

            <label className={`${styles.field} ${styles.fieldWide}`}>
              <span>Service</span>
              <select
                value={form.service}
                onChange={(e) => setForm({ ...form, service: e.target.value })}
                className={styles.input}
              >
                {businessInfo.services.map((service) => (
                  <option key={service} value={service}>
                    {service}
                  </option>
                ))}
              </select>
            </label>

            <label className={`${styles.field} ${styles.fieldWide}`}>
              <span>Tell Us About Your Celebration</span>
              <textarea
                rows={4}
                placeholder="Share your venue, ceremonies, or photography wishes..."
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                className={styles.input}
              />
            </label>

            {errorMsg && (
              <p
                role="alert"
                className={`${styles.fieldWide} rounded-[7px] text-[13px] text-red-300 bg-red-950/50 border border-red-700/50 px-4 py-3`}
              >
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`${styles.btnGold} ${styles.fieldWide}`}
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{submitting ? 'Submitting Enquiry...' : 'Send Enquiry'}</span>
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
