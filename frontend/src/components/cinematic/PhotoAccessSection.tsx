'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Fingerprint,
  Image as ImageIcon,
  Lock,
  ArrowRight,
  Loader2,
  CheckCircle2,
  Key,
  Ticket,
  Eye,
  EyeOff,
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import styles from '@/styles/cinematic.module.css';

const STEPS = [
  { num: '01', icon: Camera, title: 'Identity', desc: 'Take or upload a clear verification selfie.' },
  { num: '02', icon: Fingerprint, title: 'Biometrics', desc: 'Matches your face strictly inside your event.' },
  { num: '03', icon: ImageIcon, title: 'Delivery', desc: 'Only your authorized photos, private to you.' },
];

function extractInviteToken(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed.includes('token=')) {
    try {
      const urlObj = new URL(
        trimmed,
        typeof window !== 'undefined' ? window.location.origin : 'https://localhost'
      );
      return urlObj.searchParams.get('token')?.trim() || '';
    } catch {
      const m = trimmed.match(/[?&]token=([^&#]+)/);
      return m ? decodeURIComponent(m[1]).trim() : '';
    }
  }
  return trimmed;
}

export default function PhotoAccessSection() {
  const router = useRouter();
  const [inviteInput, setInviteInput] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const handleAccessGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg('');

    const token = extractInviteToken(inviteInput);
    if (!token || token.length < 16) {
      setErrorMsg('Please paste your full private invitation link containing the access token.');
      return;
    }

    if (!pin.trim() || pin.trim().length < 6) {
      setErrorMsg('Please enter your 6+ character access PIN.');
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post('/auth/guest-login', {
        token,
        pin: pin.trim(),
      });

      if (data.user) {
        localStorage.setItem('user', JSON.stringify(data.user));
      }
      const eventId = data.eventId;
      if (eventId) {
        localStorage.setItem('currentEventId', eventId);
      }

      toast.success('Access verified! Welcome to the gallery.');
      setIsSuccess(true);

      redirectTimerRef.current = setTimeout(() => {
        router.push(eventId ? `/dashboard?eventId=${encodeURIComponent(eventId)}` : '/dashboard');
      }, 900);
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string } } })?.response;
      const msg = resp?.data?.message || 'Invalid invitation link or security PIN';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="find-photos" className={styles.accessSection}>
      <div className={styles.accessInner}>
        <div>
          <p className={styles.eyebrow}>Private AI Photo Discovery</p>
          <h2 className={styles.headingLG}>
            Your face finds
            <br />
            <em>your photos.</em>
          </h2>
          <p className={`${styles.bodyCopy} mt-5`}>
            Attended a recent celebration covered by Sidana Studio? Unlock your private event gallery using your invitation link, security PIN, and consent-based selfie matching.
          </p>

          <div className={styles.accessSteps}>
            {STEPS.map((st) => {
              const Icon = st.icon;
              return (
                <div key={st.num} className={styles.accessStep}>
                  <div className="flex items-center gap-2 text-[#C9A56C] mb-2">
                    <Icon className="w-4 h-4" />
                    <span className="text-[11px] tracking-[0.2em]">{st.num}</span>
                  </div>
                  <h3 className="font-cormorant text-[22px] text-[#F6EAD7]">{st.title}</h3>
                  <p className="text-[12px] text-[#A99C8B] font-light leading-relaxed mt-1">
                    {st.desc}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="lg:hidden">
            <Link
              href="/access-photos"
              className={`${styles.btnGold} w-full sm:w-auto`}
            >
              <span>Find My Photos</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="hidden lg:block">
            <Link href="/access-photos" className={styles.btnOutline}>
              <span>Open Full Access Page</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className={`${styles.accessCard} hidden lg:block`}>
          <div className="mb-6">
            <p className="text-[11px] uppercase tracking-[0.24em] text-[#C9A56C] font-medium">
              Find My Photos
            </p>
            <h3 className="font-cormorant text-[30px] text-[#F6EAD7] mt-1">
              Guest Gallery Access
            </h3>
            <p className="text-[13px] text-[#A99C8B] font-light mt-1">
              Paste your private invitation link and enter your access PIN.
            </p>
          </div>

          {!isSuccess ? (
            <form onSubmit={handleAccessGallery} className="space-y-4">
              <label className={styles.field}>
                <span>Private Invite Link</span>
                <div className="flex items-center rounded-[7px] border border-[#C9A56C]/35 bg-[#120e0c] px-3 focus-within:border-[#C9A56C]">
                  <Ticket className="w-4 h-4 text-[#C9A56C] shrink-0 mr-2" />
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    placeholder="Paste full invitation link"
                    value={inviteInput}
                    onChange={(e) => setInviteInput(e.target.value)}
                    className="w-full bg-transparent border-none outline-none py-3 text-[14px] text-[#F6EAD7] normal-case tracking-normal placeholder:text-[#A99C8B]/55"
                  />
                </div>
              </label>

              <label className={styles.field}>
                <span>Access PIN</span>
                <div className="flex items-center rounded-[7px] border border-[#C9A56C]/35 bg-[#120e0c] px-3 focus-within:border-[#C9A56C]">
                  <Key className="w-4 h-4 text-[#C9A56C] shrink-0 mr-2" />
                  <input
                    type={showPin ? 'text' : 'password'}
                    required
                    autoComplete="off"
                    maxLength={16}
                    placeholder="Enter PIN"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-full bg-transparent border-none outline-none py-3 font-mono text-[14px] tracking-widest text-[#F6EAD7] placeholder:text-[#A99C8B]/55 placeholder:font-sans placeholder:tracking-normal"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    className="p-1 text-[#A99C8B] hover:text-[#F6EAD7]"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              {errorMsg && (
                <p role="alert" className="rounded-[7px] text-[12px] text-red-300 bg-red-950/50 border border-red-700/50 px-3 py-2">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={loading || !inviteInput.trim() || !pin.trim()}
                className={`${styles.btnGold} w-full`}
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Access Gallery'}
              </button>

              <div className="flex items-center justify-center gap-2 text-[11px] text-[#A99C8B] pt-2">
                <Lock className="w-3 h-3 text-[#C9A56C]" />
                <span>Explicit consent &amp; 30-day biometric retention</span>
              </div>
            </form>
          ) : (
            <div className="py-10 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-[#C9A56C] mx-auto" />
              <h4 className="font-cormorant text-[28px] text-[#F6EAD7]">Access Granted</h4>
              <p className="text-[13px] text-[#A99C8B]">Entering your private gallery...</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
