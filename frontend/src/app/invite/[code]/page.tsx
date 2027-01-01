'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Loader2, Sparkles, CheckCircle2, AlertCircle, ArrowRight, Key, User, Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { businessInfo } from '@/config/business';

interface EventPreview {
  id: string;
  name: string;
  date: string;
  description?: string;
  coverImage?: string;
  isPublished: boolean;
}

export default function InvitationPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();

  const codeParam = typeof params?.code === 'string' ? params.code : '';
  const tokenParam = (searchParams.get('token') || '').trim();
  const hasValidTokenParam = tokenParam.length >= 16;

  const [loading, setLoading] = useState(hasValidTokenParam);
  const [invitationValid, setInvitationValid] = useState<boolean | null>(hasValidTokenParam ? null : false);
  const [errorMessage, setErrorMessage] = useState(
    hasValidTokenParam
      ? ''
      : 'This invitation link is incomplete or missing its security token. Please open the full private link shared by the studio.'
  );
  const [eventData, setEventData] = useState<EventPreview | null>(null);
  const [guestName, setGuestName] = useState<string>('');
  const [pinType, setPinType] = useState<'numeric' | 'alphanumeric'>('numeric');

  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!hasValidTokenParam) return;
    let active = true;

    const fetchInvitation = async () => {
      try {
        const query = `token=${encodeURIComponent(tokenParam)}`;
        const { data } = await api.get(`/user/invitations/preview?${query}`);
        if (!active) return;

        if (data.valid) {
          setInvitationValid(true);
          setEventData(data.event);
          if (data.guestName) {
            setGuestName(data.guestName);
            setNameInput(data.guestName);
          }
          if (data.pinType) {
            setPinType(data.pinType);
          }
        } else {
          setInvitationValid(false);
          setErrorMessage(data.message || 'Invitation is invalid or has expired.');
        }
      } catch (err: unknown) {
        if (!active) return;
        setInvitationValid(false);
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        setErrorMessage(msg || 'This invitation could not be verified. It may have expired or reached its usage limit.');
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchInvitation();
    return () => {
      active = false;
    };
  }, [hasValidTokenParam, tokenParam]);

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || !hasValidTokenParam) return;

    setIsSubmitting(true);
    try {
      const payload: { code?: string; token: string; pin: string; guestName?: string } = {
        token: tokenParam,
        pin: pin.trim(),
        guestName: nameInput.trim() || guestName || undefined,
      };
      if (codeParam) payload.code = codeParam;

      const { data } = await api.post('/auth/guest-login', payload);

      if (data.user) {
        localStorage.setItem('user', JSON.stringify({
          id: data.user.id,
          name: data.user.name,
          role: data.user.role,
        }));
      }

      toast.success('Access verified! Welcome to the gallery.');
      setIsSuccess(true);

      const targetEventId = data.eventId || eventData?.id;
      if (targetEventId) {
        localStorage.setItem('currentEventId', targetEventId);
      }

      redirectTimerRef.current = setTimeout(() => {
        router.push(targetEventId ? `/dashboard?eventId=${targetEventId}` : '/dashboard');
      }, 1200);
    } catch (err: unknown) {
      const response = (err as { response?: { status?: number; data?: { message?: string; attemptsRemaining?: number } } })?.response;
      const msg = response?.data?.message || 'Verification failed. Please check your PIN.';
      toast.error(msg);
      if (typeof response?.data?.attemptsRemaining === 'number') {
        setAttemptsRemaining(response.data.attemptsRemaining);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[#100E0D] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 text-[#C9A56C] animate-spin" />
          <p className="text-xs uppercase tracking-widest text-[#A99C8B] font-sans">Validating Invitation...</p>
        </div>
      </main>
    );
  }

  if (invitationValid === false) {
    return (
      <main className="min-h-screen bg-[#100E0D] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-2xl bg-[#1A1410] border border-[#3A3024] text-center space-y-6 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-red-950/55 border border-red-700/50 flex items-center justify-center mx-auto text-red-300">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-serif text-[#F6EAD7]">Invitation Unavailable</h1>
          <p className="text-xs text-[#A99C8B] leading-relaxed font-sans">{errorMessage}</p>
          <button
            onClick={() => router.push('/')}
            className="w-full py-3.5 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-xs font-medium uppercase tracking-wider transition-all"
          >
            Return to Homepage
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#100E0D] flex flex-col items-center justify-center p-6 relative">
      <div className="max-w-md w-full relative z-10">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-block group mb-3">
            <span className="font-serif text-2xl font-semibold tracking-wider text-[#F6EAD7]">
              {businessInfo.name.toUpperCase()}
            </span>
            <div className="flex items-center justify-center gap-2 mt-0.5">
              <span className="h-px w-6 bg-[#3A3024]" />
              <span className="text-[10px] tracking-widest uppercase text-[#A99C8B]">Est. 1970</span>
              <span className="h-px w-6 bg-[#3A3024]" />
            </div>
          </Link>

          <div className="mt-2 mb-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#100E0D] border border-[#3A3024]">
              <Sparkles className="w-3.5 h-3.5 text-[#C9A56C]" />
              <span className="text-[10px] font-medium uppercase tracking-widest text-[#C9A56C]">Private Event Pass</span>
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl font-serif tracking-tight text-[#F6EAD7] mb-1">
            {eventData?.name}
          </h1>
          {eventData?.date && (
            <p className="text-xs uppercase tracking-widest text-[#A99C8B] font-sans">
              {new Date(eventData.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
            </p>
          )}
          {guestName && (
            <p className="text-sm text-[#C9A56C] mt-2 font-serif italic">Invitation for {guestName}</p>
          )}
        </div>

        {/* PIN Entry Card */}
        <div className="p-8 sm:p-10 rounded-2xl bg-[#1A1410] border border-[#3A3024] shadow-sm">
            {!isSuccess ? (
              <form
                key="pin-form"
                onSubmit={handleVerifyPin}
                className="space-y-6"
              >
                <div>
                  <label htmlFor="invite-guest-name" className="text-[11px] font-medium uppercase tracking-wider text-[#A99C8B] block mb-2 font-sans">
                    Your Name (Optional)
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#A99C8B] absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      id="invite-guest-name"
                      type="text"
                      placeholder="e.g. Pooja Sharma"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-sm text-[#F6EAD7] focus:border-[#C9A56C] focus:ring-1 focus:ring-[#C9A56C] outline-none font-sans"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="invite-pin" className="text-[11px] font-medium uppercase tracking-wider text-[#A99C8B] block mb-2 font-sans">
                    Security Access PIN
                  </label>
                  <div className="relative">
                    <Key className="w-4 h-4 text-[#A99C8B] absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      id="invite-pin"
                      type={showPin ? 'text' : 'password'}
                      inputMode={pinType === 'numeric' ? 'numeric' : 'text'}
                      required
                      maxLength={24}
                      autoComplete="one-time-code"
                      placeholder={pinType === 'numeric' ? '••••••' : 'Enter access code'}
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      className="w-full pl-12 pr-12 py-3.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-lg text-[#F6EAD7] text-center font-mono tracking-widest focus:border-[#C9A56C] focus:ring-1 focus:ring-[#C9A56C] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#A99C8B] hover:text-[#F6EAD7]"
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {attemptsRemaining !== null && (
                    <p role="alert" className="text-[11px] text-amber-300 mt-2 font-sans">
                      {attemptsRemaining} attempt{attemptsRemaining === 1 ? '' : 's'} remaining before temporary lockout.
                    </p>
                  )}
                  <p className="text-[11px] text-[#A99C8B] mt-2 font-sans leading-relaxed">
                    Please enter the private access PIN shared with your wedding invitation.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !pin.trim()}
                  className="w-full py-3.5 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-xs font-medium uppercase tracking-wider transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>Unlock My Gallery</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </form>
            ) : (
              <div
                key="success-message"
                className="text-center py-6 space-y-4"
              >
                <div className="w-14 h-14 rounded-full bg-emerald-950/55 border border-emerald-700/50 flex items-center justify-center mx-auto text-emerald-300">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-serif text-[#F6EAD7]">Access Granted</h3>
                <p className="text-xs text-[#A99C8B] font-sans">Redirecting to your private wedding gallery...</p>
              </div>
            )}
        </div>

        <p className="text-[11px] text-[#A99C8B] text-center mt-6 font-sans">
          {businessInfo.name} — Private Media Delivery
        </p>
      </div>
    </main>
  );
}
