'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Download,
  Loader2,
  X,
  Heart,
  Key,
  ShieldCheck,
  Trash2,
  Sparkles,
  Calendar,
  RefreshCw,
  LogOut,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import api, { getApiBaseUrl } from '@/lib/api';
import toast from 'react-hot-toast';
import { businessInfo } from '@/config/business';
import CameraSelfieCapture from '@/components/guest/CameraSelfieCapture';

const resolveMediaUrl = (url?: string) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  const apiBase = getApiBaseUrl().replace(/\/+$/, ''); // typically ".../api" or "/api"
  const originBase = apiBase.endsWith('/api') ? apiBase.slice(0, -4) : apiBase;
  const normalizedPath = url.startsWith('/') ? url : `/${url}`;
  if (normalizedPath.startsWith('/api/')) {
    return `${originBase}${normalizedPath}`;
  }
  return `${apiBase}${normalizedPath}`;
};

interface PhotoData {
  id: string;
  thumbnail: string;
  preview: string;
  downloadUrl?: string;
  eventId: string;
}

interface GuestEvent {
  membershipId: string;
  role: string;
  verifiedAt: string;
  event: {
    _id: string;
    name: string;
    date: string;
    description?: string;
    coverImage?: string;
    isPublished: boolean;
    status: string;
    photoCount: number;
  };
}

interface BiometricStatus {
  hasFace: boolean;
  consentDate: string | null;
  expiryDate: string | null;
  daysRemaining: number;
  isExpired: boolean;
}

export default function UserDashboard() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [photos, setPhotos] = useState<PhotoData[]>([]);
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<GuestEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [currentEvent, setCurrentEvent] = useState<GuestEvent['event'] | null>(null);

  // Biometric state
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatus | null>(null);
  const [showEnrollStep, setShowEnrollStep] = useState(true);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [isRevokingConsent, setIsRevokingConsent] = useState(false);

  // Verification & Camera capture state
  const multiFrameEnabled = process.env.NEXT_PUBLIC_ENABLE_MULTIFRAME_SELFIE === 'true';
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedBurstFiles, setSelectedBurstFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<string[]>([]);
  const [isUploadingFace, setIsUploadingFace] = useState(false);

  // Gallery & Matching state
  // 'matching' prevents flashing "No results found" before the CURRENT session's match response arrives.
  const [status, setStatus] = useState<'matching' | 'ready' | 'processing' | 'error'>('matching');
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoData | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [inviteLink, setInviteLink] = useState('');
  const [invitePin, setInvitePin] = useState('');
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [isDownloadingBulk, setIsDownloadingBulk] = useState(false);

  const matchRequestIdRef = useRef(0);
  const matchAbortRef = useRef<AbortController | null>(null);

  const cancelInFlightMatch = useCallback(() => {
    matchRequestIdRef.current += 1;
    if (matchAbortRef.current) {
      matchAbortRef.current.abort();
      matchAbortRef.current = null;
    }
  }, []);

  const hasEnrolledFace = Boolean(biometricStatus?.hasFace);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const fetchGuestEvents = useCallback(async () => {
    try {
      const { data } = await api.get('/user/events');
      const list: GuestEvent[] = data.events || [];
      setEvents(list);

      if (list.length > 0) {
        const urlParams = new URLSearchParams(window.location.search);
        const queryEventId = urlParams.get('eventId');
        const storedEventId = localStorage.getItem('currentEventId');
        const activeId = queryEventId || storedEventId || list[0].event._id;
        const found = list.find((e) => e.event._id === activeId) || list[0];
        setSelectedEventId(found.event._id);
        setCurrentEvent(found.event);
      } else {
        setSelectedEventId('');
        setCurrentEvent(null);
      }
    } catch {
      // Handled by auth check
    }
  }, []);

  const fetchBiometricStatus = useCallback(async () => {
    try {
      const { data } = await api.get('/user/biometrics/status');
      setBiometricStatus(data);
      setShowEnrollStep(!data.hasFace);
      return Boolean(data.hasFace);
    } catch {
      setBiometricStatus(null);
      setShowEnrollStep(true);
      return false;
    }
  }, []);

  const fetchMyPhotos = useCallback(async (showToast = false, clearExisting = false) => {
    if (!selectedEventId) {
      setLoading(false);
      return;
    }

    // Cancel any prior overlapping request so delayed responses can NEVER overwrite newer results
    cancelInFlightMatch();
    const reqId = matchRequestIdRef.current;
    const controller = new AbortController();
    matchAbortRef.current = controller;

    if (clearExisting) {
      setPhotos([]);
      setSelectedPhoto(null);
      setStatus('matching');
    }

    try {
      const { data } = await api.get('/user/my-photos', {
        params: { eventId: selectedEventId },
        signal: controller.signal,
      });
      if (reqId !== matchRequestIdRef.current) return;
      const nextPhotos: PhotoData[] = Array.isArray(data.photos) ? data.photos : [];
      const nextStatus: 'ready' | 'processing' = data.status === 'processing' ? 'processing' : 'ready';
      setPhotos(nextPhotos);
      setStatus(nextStatus);
      if (showToast && nextStatus === 'ready') {
        toast.success(
          nextPhotos.length === 0
            ? 'No matching moments found for this scan'
            : `Found ${nextPhotos.length} matched moments`
        );
      }
    } catch (err: unknown) {
      if (reqId !== matchRequestIdRef.current) return;
      const eObj = err as { name?: string; code?: string; response?: { data?: { message?: string } } };
      if (eObj?.name === 'CanceledError' || eObj?.code === 'ERR_CANCELED') return;
      setPhotos([]);
      setStatus('error');
      const msg = eObj?.response?.data?.message;
      if (showToast && msg) toast.error(msg);
    } finally {
      if (reqId === matchRequestIdRef.current) {
        matchAbortRef.current = null;
        setLoading(false);
      }
    }
  }, [selectedEventId, cancelInFlightMatch]);

  // Verify session before rendering authenticated dashboard
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const { data } = await api.get('/auth/me');
        if (!active) return;
        if (!data?.user) {
          router.replace('/access-photos');
          return;
        }
        setIsAuthenticated(true);
        setAuthChecked(true);
        await Promise.all([fetchGuestEvents(), fetchBiometricStatus()]);
      } catch {
        if (active) {
          setAuthChecked(true);
          setIsAuthenticated(false);
          router.replace('/access-photos');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [router, fetchGuestEvents, fetchBiometricStatus]);

  // Load matched photos when enrolled and event selected (abort/sequence protected, no sync setState in effect)
  useEffect(() => {
    if (!isAuthenticated || !hasEnrolledFace || !selectedEventId || showEnrollStep) return;
    cancelInFlightMatch();
    const reqId = matchRequestIdRef.current;
    const controller = new AbortController();
    matchAbortRef.current = controller;

    api
      .get('/user/my-photos', {
        params: { eventId: selectedEventId },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (reqId !== matchRequestIdRef.current) return;
        setPhotos(Array.isArray(data.photos) ? data.photos : []);
        setStatus(data.status === 'processing' ? 'processing' : 'ready');
      })
      .catch((err: unknown) => {
        if (reqId !== matchRequestIdRef.current) return;
        const eObj = err as { name?: string; code?: string };
        if (eObj?.name === 'CanceledError' || eObj?.code === 'ERR_CANCELED') return;
        setPhotos([]);
        setStatus('error');
      })
      .finally(() => {
        if (reqId === matchRequestIdRef.current) {
          matchAbortRef.current = null;
          setLoading(false);
        }
      });

    return () => {
      cancelInFlightMatch();
    };
  }, [isAuthenticated, hasEnrolledFace, selectedEventId, showEnrollStep, cancelInFlightMatch]);

  // Auto-poll if event is still processing
  useEffect(() => {
    if (!isAuthenticated || !hasEnrolledFace || status !== 'processing' || !selectedEventId) return;
    const interval = setInterval(() => {
      fetchMyPhotos();
    }, 4000);
    return () => clearInterval(interval);
  }, [isAuthenticated, hasEnrolledFace, status, selectedEventId, fetchMyPhotos]);

  // Lightbox & consent modal keyboard/scroll lock
  useEffect(() => {
    if (!selectedPhoto && !showConsentModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPhoto(null);
        setShowConsentModal(false);
      }
      if (selectedPhoto && photos.length > 1) {
        const idx = photos.findIndex((p) => p.id === selectedPhoto.id);
        if (e.key === 'ArrowRight') {
          setSelectedPhoto(photos[(idx + 1) % photos.length]);
        } else if (e.key === 'ArrowLeft') {
          setSelectedPhoto(photos[(idx - 1 + photos.length) % photos.length]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedPhoto, showConsentModal, photos]);

  const handleFaceUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    if (!consentAccepted) {
      toast.error('Please confirm explicit biometric consent before continuing.');
      return;
    }
    if (!selectedEventId) {
      toast.error('No active event membership found. Please open your invitation link first.');
      return;
    }

    const formData = new FormData();
    if (multiFrameEnabled && selectedBurstFiles.length > 1) {
      for (const frame of selectedBurstFiles) {
        formData.append('selfies', frame);
      }
    } else {
      formData.append('selfie', selectedFile);
    }
    formData.append('eventId', selectedEventId);
    formData.append('consentGiven', 'true');

    // Clear previous session results immediately BEFORE uploading the new selfie
    cancelInFlightMatch();
    setPhotos([]);
    setFailedThumbIds([]);
    setSelectedPhoto(null);
    setStatus('matching');
    setIsUploadingFace(true);
    try {
      await api.post('/user/upload-selfie', formData);
      toast.success('Identity verified with 30-day biometric retention');
      setConsentAccepted(false);
      setSelectedFile(null);
      setSelectedBurstFiles([]);
      setPreviewUrl(null);
      await fetchBiometricStatus();
      // Switching showEnrollStep -> false triggers the single guarded useEffect fetchMyPhotos(false, true)
      setShowEnrollStep(false);
    } catch (error: unknown) {
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Verification failed';
      setStatus('error');
      toast.error(message);
    } finally {
      setIsUploadingFace(false);
    }
  };

  const handleRedeemInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inviteLink.trim();
    if (!raw || !invitePin.trim()) return;

    let token = '';
    try {
      const urlObj = new URL(raw, window.location.origin);
      token = urlObj.searchParams.get('token') || '';
    } catch {
      token = '';
    }

    if (!token || token.length < 16) {
      toast.error('Please paste the full private invitation link containing ?token=...');
      return;
    }

    setIsRedeeming(true);
    try {
      const { data } = await api.post('/user/invitations/redeem', {
        token,
        pin: invitePin.trim(),
      });
      toast.success(data.message || 'Invitation verified');
      setInviteLink('');
      setInvitePin('');
      await fetchGuestEvents();
      if (hasEnrolledFace) fetchMyPhotos(true);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Redemption failed';
      toast.error(msg);
    } finally {
      setIsRedeeming(false);
    }
  };

  const handleRevokeBiometrics = async () => {
    setIsRevokingConsent(true);
    try {
      await api.delete('/user/biometrics');
      toast.success('Biometric data permanently purged and consent revoked.');
      setShowConsentModal(false);
      setBiometricStatus({ hasFace: false, consentDate: null, expiryDate: null, daysRemaining: 0, isExpired: false });
      cancelInFlightMatch();
      setStatus('matching');
      setShowEnrollStep(true);
      setConsentAccepted(false);
      setPhotos([]);
      setFailedThumbIds([]);
      setSelectedPhoto(null);
      setSelectedFile(null);
      setSelectedBurstFiles([]);
      setPreviewUrl(null);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to revoke biometrics';
      toast.error(msg);
    } finally {
      setIsRevokingConsent(false);
    }
  };

  const handleBulkDownload = async () => {
    if (photos.length === 0 || !selectedEventId) return;

    setIsDownloadingBulk(true);
    try {
      toast.loading('Preparing master ZIP archive...', { id: 'bulk-download' });
      const response = await api.get(`/user/download/bulk/${selectedEventId}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${(currentEvent?.name || 'Sidana_Studios').replace(/[^\w-]+/g, '_')}_master_originals.zip`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      toast.success('Download started', { id: 'bulk-download' });
    } catch {
      toast.error('Download failed', { id: 'bulk-download' });
    } finally {
      setIsDownloadingBulk(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Proceed with local cleanup
    }
    localStorage.clear();
    if (typeof window !== 'undefined' && 'caches' in window) {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch {
        // Ignore cache API errors
      }
    }
    router.push('/');
  };

  const toggleFavorite = (id: string) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]
    );
  };

  const getDownloadHref = (photo: PhotoData) =>
    resolveMediaUrl(photo.downloadUrl || `/api/user/download/${photo.id}?eventId=${encodeURIComponent(photo.eventId || selectedEventId)}`);

  if (!authChecked || !isAuthenticated) {
    return (
      <main className="min-h-screen bg-[#100E0D] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-[#C9A56C] animate-spin" />
          <p className="text-xs uppercase tracking-widest text-[#A99C8B] font-sans">Verifying session...</p>
        </div>
      </main>
    );
  }

  // STEP 1: Biometric Enrollment View
  if (showEnrollStep || !hasEnrolledFace) {
    return (
      <main className="min-h-screen bg-[#100E0D] flex flex-col items-center justify-center p-6 relative">
        <div className="absolute top-5 right-5 flex items-center gap-2">
          {hasEnrolledFace && (
            <button
              type="button"
              onClick={() => {
                setShowEnrollStep(false);
              }}
              className="px-4 py-2 rounded-full bg-[#1A1410] border border-[#3A3024] hover:bg-[#211A15] text-[#F6EAD7] text-xs font-medium uppercase tracking-wider transition-all"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-10 h-10 flex items-center justify-center rounded-full bg-[#1A1410] border border-[#3A3024] hover:bg-[#211A15] text-[#A99C8B] hover:text-[#F6EAD7] transition-all"
            aria-label="Log out"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        <div className="max-w-lg w-full relative z-10">
          {/* Header */}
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

            <div className="mb-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1A1410] border border-[#3A3024]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#C9A56C]" />
                <span className="text-[10px] font-medium uppercase tracking-widest text-[#C9A56C]">Biometric Privacy Guard</span>
              </div>
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif tracking-tight text-[#F6EAD7] mb-2">Facial Verification</h1>
            <p className="text-xs text-[#A99C8B] max-w-sm mx-auto leading-relaxed font-sans">
              Take or upload a clear portrait to locate your photographs from{' '}
              <span className="text-[#F6EAD7] font-semibold">{currentEvent?.name || 'your event'}</span>.
            </p>
          </div>

          {/* Capture Box */}
          <form onSubmit={handleFaceUpload} className="space-y-5">
            <CameraSelfieCapture
              selectedFile={selectedFile}
              previewUrl={previewUrl}
              multiFrameEnabled={multiFrameEnabled}
              onCapture={(file) => {
                setSelectedBurstFiles([]);
                setSelectedFile(file);
                setPreviewUrl(URL.createObjectURL(file));
              }}
              onCaptureBurst={(files) => {
                setSelectedBurstFiles(files);
                setSelectedFile(files[0] || null);
                setPreviewUrl(files[0] ? URL.createObjectURL(files[0]) : null);
              }}
              onClear={() => {
                setSelectedBurstFiles([]);
                setSelectedFile(null);
                setPreviewUrl(null);
              }}
              onError={(msg) => toast.error(msg)}
            />

            {/* Explicit Biometric Consent Checkbox */}
            <div className="p-4 rounded-xl bg-[#1A1410] border border-[#3A3024] text-[11px] text-[#A99C8B] leading-relaxed space-y-2.5 font-sans">
              <div className="flex items-center gap-2 text-[#F6EAD7] font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-[#C9A56C]" />
                <span>30-Day Biometric Retention Policy</span>
              </div>
              <p>
                Your portrait is converted into a 512-dimensional mathematical facial vector used strictly to match your
                photos within this event. The raw selfie file is deleted immediately after processing, and active vectors
                auto-expire after 30 days.{' '}
                <Link href="/privacy-policy" className="text-[#C9A56C] underline">
                  Read Privacy Policy
                </Link>
                .
              </p>
              <label htmlFor="biometric-consent-checkbox" className="flex items-start gap-2.5 pt-1 cursor-pointer text-[#F6EAD7]">
                <input
                  id="biometric-consent-checkbox"
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#3A3024] accent-[#C9A56C] shrink-0"
                />
                <span className="text-[11px] font-medium">
                  I explicitly consent to {businessInfo.name} processing my selfie for facial matching within this event
                  (Policy v1.0), and I understand I may withdraw consent and delete my biometric data at any time.
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!selectedFile || !consentAccepted || !selectedEventId || isUploadingFace}
              className="w-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] py-3.5 rounded-full font-medium uppercase tracking-wider transition-all disabled:opacity-50 flex items-center justify-center gap-2 text-xs shadow-sm"
            >
              {isUploadingFace ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Matching Your Photographs...</span>
                </>
              ) : (
                <>
                  <span>Consent &amp; Discover Moments</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // STEP 2: Authenticated Private Gallery View
  return (
    <main className="min-h-screen bg-[#100E0D]">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 bg-[#100E0D]/90 backdrop-blur-md border-b border-[#3A3024]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 sm:gap-6 min-w-0">
            <Link href="/" className="inline-block group shrink-0">
              <span className="font-serif text-lg sm:text-xl font-semibold tracking-wider text-[#F6EAD7]">
                {businessInfo.name.toUpperCase()}
              </span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="h-px w-4 bg-[#3A3024]" />
                <span className="text-[9px] tracking-widest uppercase text-[#A99C8B]">Est. 1970</span>
              </div>
            </Link>

            <div className="hidden md:block h-6 w-px bg-[#3A3024]" />

            <div className="hidden sm:block min-w-0">
              <div className="text-sm font-serif font-semibold text-[#F6EAD7] truncate">
                {currentEvent?.name || 'Private Gallery'}
              </div>
              {currentEvent?.date && (
                <div className="text-[10px] uppercase tracking-wider text-[#A99C8B] flex items-center gap-1.5 mt-0.5 font-sans">
                  <Calendar className="w-3 h-3 text-[#C9A56C]" />
                  <span>{new Date(currentEvent.date).toLocaleDateString()}</span>
                </div>
              )}
            </div>

            {status === 'processing' && (
              <div className="hidden lg:flex items-center gap-1.5 px-3 py-1 bg-[#1A1410] border border-[#3A3024] rounded-full shrink-0">
                <Loader2 className="w-3 h-3 text-[#C9A56C] animate-spin" />
                <span className="text-[10px] font-medium uppercase tracking-widest text-[#C9A56C]">Indexing</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {events.length > 1 && (
              <select
                aria-label="Select event gallery"
                value={selectedEventId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedEventId(id);
                  const found = events.find((ev) => ev.event._id === id);
                  if (found) setCurrentEvent(found.event);
                  localStorage.setItem('currentEventId', id);
                }}
                className="px-3 py-1.5 rounded-full bg-[#1A1410] border border-[#3A3024] text-[11px] font-medium text-[#F6EAD7] outline-none cursor-pointer max-w-[140px] sm:max-w-none"
              >
                {events.map((ev) => (
                  <option key={ev.event._id} value={ev.event._id}>
                    {ev.event.name}
                  </option>
                ))}
              </select>
            )}

            {biometricStatus && (
              <button
                type="button"
                onClick={() => setShowConsentModal(true)}
                className="hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1A1410] border border-[#3A3024] hover:border-[#C9A56C] text-[11px] text-[#F6EAD7] transition-all"
                title="View Biometric Retention Details"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#C9A56C]" />
                <span className="font-sans font-medium">{biometricStatus.daysRemaining}d Retention Active</span>
              </button>
            )}

            {photos.length > 0 && (
              <button
                type="button"
                onClick={handleBulkDownload}
                disabled={isDownloadingBulk}
                className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] px-4 sm:px-5 py-2.5 rounded-full transition-all disabled:opacity-50 shadow-sm"
              >
                {isDownloadingBulk ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Download Masters</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="w-10 h-10 flex items-center justify-center rounded-full bg-[#1A1410] border border-[#3A3024] hover:bg-[#211A15] text-[#A99C8B] hover:text-[#F6EAD7] transition-all"
              aria-label="Log out"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Gallery Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        {!selectedEventId ? (
          <div className="max-w-md mx-auto text-center py-16 space-y-6">
            <div className="w-14 h-14 bg-[#1A1410] border border-[#3A3024] rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Key className="w-7 h-7 text-[#C9A56C]" />
            </div>
            <h2 className="text-2xl font-serif text-[#F6EAD7]">Redeem Private Invitation</h2>
            <p className="text-[#A99C8B] text-xs leading-relaxed font-sans">
              Events are private and invitation-only. Paste the full invitation link (with token) and enter your private PIN.
            </p>
            <form onSubmit={handleRedeemInvite} className="space-y-4">
              <input
                aria-label="Private invitation link"
                type="text"
                placeholder="Paste full link containing ?token=..."
                value={inviteLink}
                onChange={(e) => setInviteLink(e.target.value)}
                className="w-full px-4 py-3.5 rounded-xl bg-[#1A1410] border border-[#3A3024] text-sm focus:border-[#C9A56C] outline-none text-[#F6EAD7]"
                required
              />
              <input
                aria-label="Private access PIN"
                type="password"
                placeholder="Private access PIN"
                value={invitePin}
                onChange={(e) => setInvitePin(e.target.value)}
                className="w-full px-4 py-3.5 rounded-xl bg-[#1A1410] border border-[#3A3024] text-center font-mono tracking-widest text-sm focus:border-[#C9A56C] outline-none text-[#F6EAD7]"
                required
              />
              <button
                type="submit"
                disabled={isRedeeming}
                className="w-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] py-3.5 rounded-full font-medium uppercase tracking-wider transition-all text-xs shadow-sm"
              >
                {isRedeeming ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Redeem Invitation'}
              </button>
            </form>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="aspect-[3/4] rounded-2xl bg-[#1A1410] animate-pulse border border-[#3A3024]" />
            ))}
          </div>
        ) : photos.length === 0 ? (
          <div className="min-h-[50vh] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-6">
            {status === 'processing' ? (
              <>
                <Loader2 className="w-10 h-10 text-[#C9A56C] animate-spin" />
                <h2 className="text-2xl font-serif text-[#F6EAD7]">Scanning Event Photographs</h2>
                <p className="text-xs text-[#A99C8B] leading-relaxed font-sans">
                  Our facial recognition pipeline is currently indexing high-resolution moments from this event. New
                  matches will appear automatically.
                </p>
              </>
            ) : (
              <>
                <div className="w-14 h-14 bg-[#1A1410] border border-[#3A3024] rounded-2xl flex items-center justify-center text-[#A99C8B]">
                  {status === 'matching' ? (
                    <Loader2 className="w-7 h-7 text-[#C9A56C] animate-spin" />
                  ) : (
                    <Sparkles className="w-7 h-7 text-[#C9A56C]" />
                  )}
                </div>
                {status === 'matching' ? (
                  <>
                    <h2 className="text-2xl font-serif text-[#F6EAD7]">Matching Your Moments…</h2>
                    <p className="text-xs text-[#A99C8B] leading-relaxed font-sans">
                      Scanning the current event photographs securely against your fresh selfie. Please wait until matching completes.
                    </p>
                  </>
                ) : status === 'error' ? (
                  <>
                    <h2 className="text-2xl font-serif text-[#F6EAD7]">Unable to Complete Match</h2>
                    <p className="text-xs text-[#A99C8B] leading-relaxed font-sans">
                      We could not verify matches right now. Please try scanning again or contact the studio.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        cancelInFlightMatch();
                        setPhotos([]);
                        setSelectedPhoto(null);
                        setStatus('matching');
                        setShowEnrollStep(true);
                      }}
                      className="px-6 py-3 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-xs font-medium uppercase tracking-wider transition-all shadow-sm"
                    >
                      Try Again
                    </button>
                  </>
                ) : (
                  <>
                    <h2 className="text-2xl font-serif text-[#F6EAD7]">No Matching Moments Found</h2>
                    <p className="text-xs text-[#A99C8B] leading-relaxed font-sans">
                      We scanned the published event photographs but could not match your facial profile with sufficient confidence.
                      Try updating your portrait under clear lighting.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        cancelInFlightMatch();
                        setPhotos([]);
                        setSelectedPhoto(null);
                        setStatus('matching');
                        setShowEnrollStep(true);
                      }}
                      className="px-6 py-3 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-xs font-medium uppercase tracking-wider transition-all shadow-sm"
                    >
                      Update My Portrait
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-8 pb-4 border-b border-[#3A3024]">
              <div className="text-xs uppercase tracking-wider text-[#A99C8B] font-sans">
                Showing <span className="text-[#F6EAD7] font-semibold">{photos.length}</span> Personalized Moments
                {failedThumbIds.length > 0 && (
                  <span className="ml-2 text-amber-300 font-medium normal-case">
                    ({failedThumbIds.length} preview{failedThumbIds.length === 1 ? '' : 's'} retrying/unavailable — tap tile to open)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowConsentModal(true)}
                  className="sm:hidden text-xs text-[#A99C8B] hover:text-[#F6EAD7] flex items-center gap-1 font-sans"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#C9A56C]" />
                  <span>Privacy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cancelInFlightMatch();
                    setPhotos([]);
                    setSelectedPhoto(null);
                    setStatus('matching');
                    setShowEnrollStep(true);
                  }}
                  className="text-xs text-[#C9A56C] hover:underline flex items-center gap-1.5 font-sans"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Re-scan Portrait</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              <AnimatePresence>
                {photos.map((photo, i) => (
                  <motion.div
                    key={photo.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.03, 0.3) }}
                    className="group relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#1A1410] border border-[#3A3024] cursor-pointer shadow-sm hover:shadow-md transition-shadow"
                    onClick={() => setSelectedPhoto(photo)}
                  >
                    {failedThumbIds.includes(photo.id) ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-[11px] text-[#A99C8B] bg-[#1A1410]">
                        <span>Preview failed to load</span>
                        <span className="text-[10px] mt-1 opacity-75">Tap to open</span>
                      </div>
                    ) : (
                      <Image
                        src={resolveMediaUrl(photo.thumbnail)}
                        alt="Wedding moment"
                        fill
                        sizes="(max-width: 768px) 50vw, 25vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                        unoptimized
                        onError={() =>
                          setFailedThumbIds((prev) => (prev.includes(photo.id) ? prev : [...prev, photo.id]))
                        }
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-3 sm:p-4">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          aria-label={favorites.includes(photo.id) ? 'Remove from favorites' : 'Add to favorites'}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(photo.id);
                          }}
                          className="w-9 h-9 rounded-full bg-white/25 backdrop-blur flex items-center justify-center hover:bg-white/40 transition-all"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              favorites.includes(photo.id) ? 'text-red-500 fill-red-500' : 'text-white'
                            }`}
                          />
                        </button>
                        <a
                          href={getDownloadHref(photo)}
                          onClick={(e) => e.stopPropagation()}
                          className="w-9 h-9 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] flex items-center justify-center text-[#16100B] transition-all shadow-sm"
                          aria-label="Download original photograph"
                          title="Download 4K Master Original"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        )}
      </section>

      {/* Lightbox Modal */}
      <AnimatePresence>
        {selectedPhoto && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Photo preview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8 bg-black/90 backdrop-blur-md"
            onClick={() => setSelectedPhoto(null)}
          >
            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={(e) => {
                    e.stopPropagation();
                    const cur = photos.findIndex((p) => p.id === selectedPhoto.id);
                    setSelectedPhoto(photos[(cur - 1 + photos.length) % photos.length]);
                  }}
                  className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white z-50 transition-colors"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={(e) => {
                    e.stopPropagation();
                    const cur = photos.findIndex((p) => p.id === selectedPhoto.id);
                    setSelectedPhoto(photos[(cur + 1) % photos.length]);
                  }}
                  className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white z-50 transition-colors"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}

            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative max-w-6xl w-full h-full max-h-[90vh] flex flex-col items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative w-full h-full rounded-2xl overflow-hidden">
                <Image
                  src={resolveMediaUrl(selectedPhoto.preview)}
                  alt="High-resolution preview"
                  fill
                  className="object-contain"
                  unoptimized
                />
              </div>

              <div className="absolute top-4 right-4">
                <button
                  type="button"
                  aria-label="Close photo preview"
                  onClick={() => setSelectedPhoto(null)}
                  className="w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/80 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="absolute bottom-6 flex items-center gap-4">
                <a
                  href={getDownloadHref(selectedPhoto)}
                  className="bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] px-6 py-3 rounded-full font-medium uppercase tracking-wider text-xs shadow-lg transition-all flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Download 4K Master Original</span>
                </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Biometric Privacy & Consent Management Modal */}
      <AnimatePresence>
        {showConsentModal && biometricStatus && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Biometric privacy record"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm"
            onClick={() => setShowConsentModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative max-w-md w-full bg-[#100E0D] border border-[#3A3024] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center pb-3 border-b border-[#3A3024]">
                <div className="flex items-center gap-2 text-[#C9A56C]">
                  <ShieldCheck className="w-5 h-5" />
                  <span className="text-xs font-semibold uppercase tracking-wider font-sans">Biometric Privacy Record</span>
                </div>
                <button
                  type="button"
                  aria-label="Close privacy dialog"
                  onClick={() => setShowConsentModal(false)}
                  className="text-[#A99C8B] hover:text-[#F6EAD7]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4 text-xs font-sans">
                <div className="p-4 rounded-xl bg-[#1A1410] border border-[#3A3024] space-y-2">
                  <div className="flex justify-between text-[#A99C8B]">
                    <span>Consent Status:</span>
                    <span className="text-emerald-300 font-semibold uppercase">Active (v1.0)</span>
                  </div>
                  <div className="flex justify-between text-[#A99C8B]">
                    <span>Enrolled On:</span>
                    <span className="text-[#F6EAD7] font-mono">
                      {biometricStatus.consentDate ? new Date(biometricStatus.consentDate).toLocaleDateString() : 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#A99C8B]">
                    <span>Auto-Purge Expiry:</span>
                    <span className="text-[#F6EAD7] font-mono">
                      {biometricStatus.expiryDate ? new Date(biometricStatus.expiryDate).toLocaleDateString() : 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#A99C8B]">
                    <span>Retention Window:</span>
                    <span className="text-[#C9A56C] font-semibold">{biometricStatus.daysRemaining} days remaining</span>
                  </div>
                </div>

                <p className="text-[11px] text-[#A99C8B] leading-relaxed">
                  In compliance with data protection guidelines, your facial biometric embedding is isolated strictly
                  for this event. You can withdraw consent and purge your active biometric data at any time.
                </p>
              </div>

              <div className="pt-2 border-t border-[#3A3024] space-y-3">
                <button
                  type="button"
                  onClick={handleRevokeBiometrics}
                  disabled={isRevokingConsent}
                  className="w-full py-3 rounded-full bg-red-950/55 border border-red-700/50 text-red-300 font-medium uppercase tracking-wider text-xs hover:bg-red-950/75 transition-all flex items-center justify-center gap-2"
                >
                  {isRevokingConsent ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      <span>Permanently Delete My Biometric Data</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowConsentModal(false)}
                  className="w-full py-2.5 rounded-full border border-[#3A3024] text-xs font-medium uppercase tracking-wider hover:bg-[#1A1410] text-[#A99C8B]"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
