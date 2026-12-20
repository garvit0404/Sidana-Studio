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

const steps = [
  {
    number: '1',
    icon: Camera,
    title: 'IDENTITY',
    description: 'You take a selfie we recognize you.',
  },
  {
    number: '2',
    icon: Fingerprint,
    title: 'BIOMETRICS',
    description: 'Our AI matches your face across thousands of photos.',
  },
  {
    number: '3',
    icon: ImageIcon,
    title: 'DELIVERY',
    description: 'Only your photos. Only you can see them.',
  },
];

function extractInviteToken(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed.includes('token=')) {
    try {
      const urlObj = new URL(trimmed, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
      return urlObj.searchParams.get('token')?.trim() || '';
    } catch {
      const m = trimmed.match(/[?&]token=([^&#]+)/);
      return m ? decodeURIComponent(m[1]).trim() : '';
    }
  }
  return trimmed;
}

export default function AIExperience() {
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

      if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
      const eventId = data.eventId;
      if (eventId) localStorage.setItem('currentEventId', eventId);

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
    <section
      id="ai-experience"
      className="w-full bg-[#FAF7F2] py-20 lg:py-28 px-6 lg:px-16 border-t border-[#D9CEC2]/80 overflow-hidden"
    >
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          {/* Left Column */}
          <div className="lg:col-span-4 space-y-6 pr-0 lg:pr-6">
            <span className="font-jost text-[11px] font-medium tracking-[0.25em] text-[#766B60] uppercase block">
              THE AI EXPERIENCE
            </span>
            <h2 className="font-cormorant text-[42px] sm:text-[48px] leading-[1.08] text-[#29241F] font-semibold tracking-tight">
              Your Face<br />
              Finds Your Photos.
            </h2>
            <p className="font-jost text-[14px] sm:text-[15px] font-light text-[#766B60] leading-relaxed max-w-sm">
              Our advanced AI technology recognizes and securely delivers your photos using just your selfie.
            </p>
            <div className="pt-2">
              <Link
                href="/access-photos"
                className="inline-flex items-center gap-2 bg-[#B95F2C] hover:bg-[#9F4D23] text-white px-7 py-3 rounded-md font-jost text-[13px] font-medium tracking-wide uppercase transition-all duration-300 shadow-sm"
              >
                <span>Access My Event Gallery</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Center Column */}
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-3 gap-6 relative">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <div key={step.number} className="flex flex-col items-center text-center space-y-3 relative">
                  <div className="relative">
                    <span className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-[#D9CEC2] text-[#29241F] font-serif text-[11px] flex items-center justify-center font-bold z-10 border border-[#FAF7F2]">
                      {step.number}
                    </span>
                    <div className="w-16 h-16 rounded-full bg-[#EAE2D7] border border-[#D9CEC2] flex items-center justify-center shadow-inner">
                      <Icon className="w-6 h-6 text-[#766B60] stroke-[1.5]" />
                    </div>
                  </div>
                  <h3 className="font-jost text-[12px] font-semibold tracking-[0.18em] text-[#29241F] uppercase pt-1">
                    {step.title}
                  </h3>
                  <p className="font-jost text-[12px] font-light text-[#766B60] leading-relaxed max-w-[130px]">
                    {step.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Right Column */}
          <div className="lg:col-span-3 w-full">
            <div className="bg-white border border-[#D9CEC2] rounded-xl p-6 sm:p-7 shadow-[0_10px_30px_rgba(41,36,31,0.06)] relative">
              <div className="text-center mb-5">
                <h3 className="font-jost text-[12px] font-semibold tracking-[0.2em] text-[#29241F] uppercase">
                  FIND YOUR PHOTOS
                </h3>
                <p className="font-jost text-[12px] text-[#766B60] font-light mt-1">
                  Paste your private invite link & PIN
                </p>
              </div>

              {!isSuccess ? (
                <form onSubmit={handleAccessGallery} className="space-y-4">
                  <div>
                    <label
                      htmlFor="home-invite-link"
                      className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide"
                    >
                      Private Invite Link
                    </label>
                    <div className="flex items-center border border-[#D9CEC2] rounded-md px-3 py-2.5 bg-[#FAF7F2] focus-within:border-[#B95F2C] transition-colors">
                      <Ticket className="w-4 h-4 text-[#766B60] mr-2 shrink-0" />
                      <input
                        id="home-invite-link"
                        type="text"
                        required
                        autoComplete="off"
                        placeholder="Paste invitation link"
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value)}
                        className="bg-transparent border-none outline-none font-jost text-[13px] text-[#29241F] w-full placeholder:text-[#766B60]/50"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="home-invite-pin"
                      className="font-jost text-[11px] font-medium text-[#766B60] block mb-1.5 uppercase tracking-wide"
                    >
                      Access PIN
                    </label>
                    <div className="flex items-center border border-[#D9CEC2] rounded-md px-3 py-2.5 bg-[#FAF7F2] focus-within:border-[#B95F2C] transition-colors">
                      <Key className="w-4 h-4 text-[#766B60] mr-2 shrink-0" />
                      <input
                        id="home-invite-pin"
                        type={showPin ? 'text' : 'password'}
                        required
                        autoComplete="off"
                        maxLength={16}
                        placeholder="Enter PIN"
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        className="bg-transparent border-none outline-none font-mono text-[14px] text-[#29241F] tracking-widest w-full placeholder:text-[#766B60]/50"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                        className="text-[#766B60] hover:text-[#29241F] p-1"
                      >
                        {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {errorMsg && (
                      <p role="alert" className="font-jost text-[11px] text-red-600 mt-1.5">{errorMsg}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !inviteInput.trim() || !pin.trim()}
                    className="w-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white py-3 rounded-md font-jost font-medium text-[13px] transition-all duration-300 shadow-sm uppercase tracking-wider disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Access Gallery'}
                  </button>

                  <div className="flex items-center justify-center gap-1.5 pt-2 text-[#766B60]">
                    <Lock className="w-3 h-3" />
                    <span className="font-jost text-[11px] font-light">We respect your privacy</span>
                  </div>
                </form>
              ) : (
                <div className="py-6 text-center space-y-3">
                  <CheckCircle2 className="w-10 h-10 text-[#B95F2C] mx-auto" />
                  <h4 className="font-cormorant text-[20px] font-bold text-[#29241F]">Access Granted</h4>
                  <p className="font-jost text-[11px] text-[#766B60]">Entering your private gallery...</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
