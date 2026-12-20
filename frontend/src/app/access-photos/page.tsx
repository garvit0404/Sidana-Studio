'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Key, ShieldCheck, ArrowRight, Loader2, CheckCircle2, Ticket, User, Eye, EyeOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

export default function AccessPhotosPage() {
  const router = useRouter();
  const [inviteInput, setInviteInput] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    const checkAuth = async () => {
      try {
        const { data } = await api.get('/auth/me');
        if (!active || !data?.user) return;
        if (data.user.role === 'admin') {
          router.push('/admin');
        } else {
          router.push('/dashboard');
        }
      } catch {
        // Not signed in
      }
    };
    checkAuth();
    return () => {
      active = false;
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, [router]);

  const handleAccessGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const rawInput = inviteInput.trim();
    if (!rawInput) {
      setErrorMsg('Please paste the full private invitation link shared by the studio.');
      return;
    }

    if (!pin.trim()) {
      setErrorMsg('Please enter your private access PIN.');
      return;
    }

    let code = '';
    let token = '';

    try {
      const urlObj = new URL(rawInput, window.location.origin);
      const parts = urlObj.pathname.split('/invite/');
      if (parts[1]) code = parts[1].split('/')[0];
      token = urlObj.searchParams.get('token') || '';
    } catch {
      token = '';
    }

    if (!token || token.length < 16) {
      setErrorMsg('Please paste the full invitation link containing the ?token=... parameter. Short codes alone are no longer accepted.');
      return;
    }

    setLoading(true);
    try {
      const payload: { code?: string; token: string; pin: string; guestName?: string } = {
        token,
        pin: pin.trim(),
        guestName: guestName.trim() || undefined,
      };
      if (code) payload.code = code.toUpperCase();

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

      const eventId = data.eventId;
      if (eventId) {
        localStorage.setItem('currentEventId', eventId);
      }

      redirectTimerRef.current = setTimeout(() => {
        router.push(eventId ? `/dashboard?eventId=${eventId}` : '/dashboard');
      }, 1200);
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
    <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] selection:bg-[#B95F2C] selection:text-white flex flex-col justify-between">
      <Navbar />

      <section className="pt-32 pb-24 px-6 flex items-center justify-center relative">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-[#B95F2C]/5 rounded-full blur-[140px] pointer-events-none" />

        <div className="w-full max-w-md relative z-10">
          {/* Card Header */}
          <div className="text-center mb-8">
            <span className="font-jost text-[11px] font-semibold tracking-[0.25em] text-[#B95F2C] uppercase block mb-2">
              PRIVATE GUEST ACCESS
            </span>
            <h1 className="font-cormorant text-[42px] font-semibold text-[#29241F] tracking-tight">
              Access Your Wedding Moments
            </h1>
            <p className="font-jost text-[13px] text-[#766B60] font-light mt-2 max-w-sm mx-auto leading-relaxed">
              Paste your full private invitation link and enter your PIN to access your personal gallery.
            </p>
          </div>

          {/* Form Container */}
          <div className="bg-white border border-[#D9CEC2] rounded-2xl p-8 sm:p-9 shadow-[0_15px_35px_-5px_rgba(41,36,31,0.08)]">
            <AnimatePresence mode="wait">
              {!isSuccess ? (
                <motion.form
                  key="access-form"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  onSubmit={handleAccessGallery}
                  className="space-y-5"
                >
                  <div>
                    <label htmlFor="access-invite-link" className="font-jost text-[11px] font-medium text-[#766B60] block mb-2 uppercase tracking-wide">
                      Private Invitation Link
                    </label>
                    <div className="flex items-center border border-[#D9CEC2] rounded-xl px-4 py-3 bg-[#FAF7F2] focus-within:border-[#B95F2C] transition-colors">
                      <Ticket className="w-4 h-4 text-[#766B60] mr-2.5 shrink-0" />
                      <input
                        id="access-invite-link"
                        type="text"
                        required
                        autoComplete="off"
                        placeholder="Paste full link containing ?token=..."
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value)}
                        className="bg-transparent border-none outline-none font-jost text-[14px] text-[#29241F] w-full"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="access-pin" className="font-jost text-[11px] font-medium text-[#766B60] block mb-2 uppercase tracking-wide">
                      Security Access PIN
                    </label>
                    <div className="flex items-center border border-[#D9CEC2] rounded-xl px-4 py-3 bg-[#FAF7F2] focus-within:border-[#B95F2C] transition-colors">
                      <Key className="w-4 h-4 text-[#766B60] mr-2.5 shrink-0" />
                      <input
                        id="access-pin"
                        type={showPin ? 'text' : 'password'}
                        required
                        maxLength={24}
                        autoComplete="one-time-code"
                        placeholder="Enter your private PIN"
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        className="bg-transparent border-none outline-none font-mono text-[16px] text-[#29241F] tracking-widest w-full"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="ml-2 p-1 text-[#766B60] hover:text-[#29241F] transition-colors"
                        aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="access-guest-name" className="font-jost text-[11px] font-medium text-[#766B60] block mb-2 uppercase tracking-wide">
                      Your Name (Optional)
                    </label>
                    <div className="flex items-center border border-[#D9CEC2] rounded-xl px-4 py-3 bg-[#FAF7F2] focus-within:border-[#B95F2C] transition-colors">
                      <User className="w-4 h-4 text-[#766B60] mr-2.5 shrink-0" />
                      <input
                        id="access-guest-name"
                        type="text"
                        placeholder="e.g. Pooja Sharma"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        className="bg-transparent border-none outline-none font-jost text-[14px] text-[#29241F] w-full"
                      />
                    </div>
                  </div>

                  {errorMsg && <p role="alert" className="font-jost text-[11px] text-red-600 mt-2">{errorMsg}</p>}

                  <button
                    type="submit"
                    disabled={loading || !inviteInput.trim() || !pin.trim()}
                    className="w-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white py-3.5 rounded-xl font-jost font-medium text-[13px] transition-all shadow-sm uppercase tracking-wider disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <span>Unlock My Gallery</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="pt-2 text-center text-[#766B60] flex items-center justify-center gap-1.5 text-[11px] font-jost">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#B95F2C]" />
                    <span>Your photographs are private and access-controlled</span>
                  </div>
                </motion.form>
              ) : (
                <motion.div
                  key="success"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="text-center py-6 space-y-4"
                >
                  <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto border border-emerald-200">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h3 className="font-cormorant text-[28px] font-semibold text-[#29241F]">
                    Welcome to the Gallery
                  </h3>
                  <p className="font-jost text-[13px] text-[#766B60] max-w-xs mx-auto">
                    Loading your personalized wedding experience...
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
