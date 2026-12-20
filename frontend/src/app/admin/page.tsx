'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Upload,
  Image as ImageIcon,
  CheckCircle2,
  Loader2,
  X,
  BarChart3,
  Database,
  Pause,
  Play,
  RotateCcw,
  AlertTriangle,
  Globe,
  Clock,
  Sparkles,
  RefreshCw,
  FolderUp,
  Key,
  Users,
  Copy,
  Check,
  Shield,
  ArrowRight,
} from 'lucide-react';
import api from '@/lib/api';
import toast, { Toaster } from 'react-hot-toast';

interface InvitationItem {
  _id: string;
  code: string;
  guestName?: string;
  role: string;
  phone?: string;
  pin?: string;
  usedCount: number;
  maxUses: number;
  revoked: boolean;
  expiresAt: string;
  lockoutUntil?: string;
  createdAt: string;
}

interface MembershipItem {
  _id: string;
  user: {
    _id: string;
    phone: string;
    name?: string;
  };
  role: string;
  status: string;
  verifiedAt: string;
}

interface EventData {
  _id: string;
  name: string;
  date: string;
  description: string;
  photoCount: number;
  processedCount: number;
  queuedCount?: number;
  processingCount?: number;
  completedCount?: number;
  failedCount?: number;
  status: 'draft' | 'processing' | 'ready' | 'published' | 'archived';
  isPublished?: boolean;
}

interface FileUploadItem {
  id: string;
  file: File;
  name: string;
  size: number;
  uploadId?: string;
  status: 'pending' | 'uploading' | 'assembling' | 'completed' | 'failed' | 'paused' | 'duplicate';
  progress: number;
  error?: string;
  chunkSize: number;
  totalChunks: number;
  chunksUploaded: number;
}

interface IngestionStatus {
  event: {
    id: string;
    name: string;
    status: string;
    isPublished: boolean;
    publishedAt?: string;
  };
  counts: {
    total: number;
    queued: number;
    processing: number;
    completed: number;
    failed: number;
  };
  progress: {
    uploadProgress: number;
    processingProgress: number;
  };
  canPublish: boolean;
  failedPhotos: Array<{
    _id: string;
    originalPath: string;
    processingError: string;
    processingAttempts: number;
    updatedAt: string;
  }>;
}

const CHUNK_SIZE = 5 * 1024 * 1024; // 5MB chunks
const MAX_CONCURRENT_UPLOADS = 3;

export default function AdminDashboard() {
  const [events, setEvents] = useState<EventData[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [newEvent, setNewEvent] = useState({ name: '', date: '', description: '' });
  const [selectedEventId, setSelectedEventId] = useState('');
  const [selectedEventStatus, setSelectedEventStatus] = useState<IngestionStatus | null>(null);

  // Resumable Upload Queue State
  const [uploadQueue, setUploadQueue] = useState<FileUploadItem[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSpeed, setUploadSpeed] = useState<number>(0); // bytes/sec
  const [estimatedTimeRemaining, setEstimatedTimeRemaining] = useState<string>('');

  // Modals & Panels
  const [showFailedModal, setShowFailedModal] = useState(false);
  const [showInvitationsModal, setShowInvitationsModal] = useState(false);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [memberships, setMemberships] = useState<MembershipItem[]>([]);
  const [isLoadingInvites, setIsLoadingInvites] = useState(false);
  const [newInvite, setNewInvite] = useState({
    guestName: '',
    role: 'guest',
    maxUses: 1,
    expiresInDays: 30,
    phone: '',
    pin: '',
  });
  const [isGeneratingInvite, setIsGeneratingInvite] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');
  const [generatedPin, setGeneratedPin] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);

  // Admin authentication check
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(true);
  const [adminKey, setAdminKey] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [isReconciling, setIsReconciling] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const fetchInvitationsAndMemberships = async (eventId: string) => {
    if (!eventId) return;
    setIsLoadingInvites(true);
    try {
      const [invRes, memRes] = await Promise.all([
        api.get(`/admin/events/${eventId}/invitations`),
        api.get(`/admin/events/${eventId}/memberships`),
      ]);
      setInvitations(invRes.data.invitations || []);
      setMemberships(memRes.data.memberships || []);
    } catch {
      toast.error('Failed to load invitations or memberships');
    } finally {
      setIsLoadingInvites(false);
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId) return;
    setIsGeneratingInvite(true);
    try {
      const { data } = await api.post(`/admin/events/${selectedEventId}/invitations`, newInvite);
      toast.success('Invitation generated');
      const inviteCode = data.invitation.code;
      const link = data.invitation.inviteUrl || `${window.location.origin}/invite/${inviteCode}`;
      setGeneratedLink(link);
      setGeneratedPin(data.invitation.pin || '');
      fetchInvitationsAndMemberships(selectedEventId);
      setNewInvite({ guestName: '', role: 'guest', maxUses: 1, expiresInDays: 30, phone: '', pin: '' });
    } catch {
      toast.error('Failed to generate invitation');
    } finally {
      setIsGeneratingInvite(false);
    }
  };

  const handleRevokeInvitation = async (invitationId: string) => {
    try {
      await api.patch(`/admin/invitations/${invitationId}/revoke`);
      toast.success('Invitation revoked');
      if (selectedEventId) fetchInvitationsAndMemberships(selectedEventId);
    } catch {
      toast.error('Failed to revoke invitation');
    }
  };

  const handleChangePin = async (invitationId: string) => {
    const customPin = window.prompt('Enter new 6-digit PIN (or leave blank to auto-generate):');
    if (customPin === null) return;
    try {
      const { data } = await api.patch(`/admin/invitations/${invitationId}/pin`, { pin: customPin.trim() || undefined });
      toast.success(`PIN updated: ${data.pin}`);
      if (selectedEventId) fetchInvitationsAndMemberships(selectedEventId);
    } catch {
      toast.error('Failed to update PIN');
    }
  };

  const handleRegenerateLink = async (invitationId: string) => {
    if (!window.confirm('Regenerate invitation link? The previous link will stop working.')) return;
    try {
      const { data } = await api.patch(`/admin/invitations/${invitationId}/regenerate`);
      toast.success('Link regenerated');
      setGeneratedLink(data.inviteUrl);
      if (selectedEventId) fetchInvitationsAndMemberships(selectedEventId);
    } catch {
      toast.error('Failed to regenerate link');
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminKey.trim()) return;
    setIsLoggingIn(true);
    try {
      const { data } = await api.post('/auth/admin-login', { secretKey: adminKey.trim() });
      // Rely on secure HttpOnly session cookie
      toast.success('Studio Admin signed in');
      setIsAdminLoggedIn(true);
      fetchEvents();
    } catch {
      toast.error('Invalid admin security key');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  const activeUploadsCountRef = useRef(0);
  const bytesUploadedWindowRef = useRef<{ bytes: number; timestamp: number }[]>([]);

  // Fetch all events
  const fetchEvents = async () => {
    try {
      const { data } = await api.get('/admin/events');
      setEvents(data);
      setIsAdminLoggedIn(true);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401 || status === 403) {
        setIsAdminLoggedIn(false);
      }
    } finally {
      setLoading(false);
    }
  };

  // Fetch detailed live ingestion status for the selected event
  const fetchEventIngestionStatus = async (eventId: string) => {
    if (!eventId) return;
    try {
      const { data } = await api.get(`/admin/events/${eventId}/ingestion-status`);
      setSelectedEventStatus(data);
    } catch {
      // Graceful poll failure
    }
  };

  useEffect(() => {
    fetchEvents();
    const interval = setInterval(fetchEvents, 6000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (selectedEventId) {
      fetchEventIngestionStatus(selectedEventId);
      const interval = setInterval(() => fetchEventIngestionStatus(selectedEventId), 3000);
      return () => clearInterval(interval);
    } else {
      setSelectedEventStatus(null);
    }
  }, [selectedEventId]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/create-event', newEvent);
      toast.success('Event initialized in draft status');
      setIsCreating(false);
      setNewEvent({ name: '', date: '', description: '' });
      fetchEvents();
    } catch {
      toast.error('Creation failed');
    }
  };

  // Handle multi-file selection
  const handleFileSelect = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const newItems: FileUploadItem[] = Array.from(files).map((file) => {
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
      return {
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        file,
        name: file.name,
        size: file.size,
        status: 'pending',
        progress: 0,
        chunkSize: CHUNK_SIZE,
        totalChunks: totalChunks === 0 ? 1 : totalChunks,
        chunksUploaded: 0,
      };
    });

    setUploadQueue((prev) => [...prev, ...newItems]);
    toast.success(`${newItems.length} photographs queued for resumable ingestion`);
  };

  // Process a single file upload through chunked API
  const uploadSingleFile = async (item: FileUploadItem, eventId: string) => {
    try {
      setUploadQueue((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'uploading' } : i))
      );

      // 1. Initiate upload session
      const initRes = await api.post(`/admin/events/${eventId}/uploads/initiate`, {
        filename: item.name,
        size: item.size,
        mimetype: item.file.type || 'image/jpeg',
        chunkSize: item.chunkSize,
        totalChunks: item.totalChunks,
      });

      if (initRes.data.duplicate) {
        setUploadQueue((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? { ...i, status: 'duplicate', progress: 100, error: 'Deduplicated (already uploaded)' }
              : i
          )
        );
        return;
      }

      const uploadId = initRes.data.uploadId;
      let receivedChunks: number[] = initRes.data.receivedChunks || [];

      // Update uploadId in queue
      setUploadQueue((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, uploadId, chunksUploaded: receivedChunks.length } : i))
      );

      // 2. Upload chunks sequentially or resuming from missing
      for (let chunkIdx = 0; chunkIdx < item.totalChunks; chunkIdx++) {
        if (isPausedRef.current) {
          setUploadQueue((prev) =>
            prev.map((i) => (i.id === item.id ? { ...i, status: 'paused' } : i))
          );
          return;
        }

        if (receivedChunks.includes(chunkIdx)) {
          continue; // Skip chunk already received
        }

        const start = chunkIdx * item.chunkSize;
        const end = Math.min(start + item.chunkSize, item.size);
        const chunkBlob = item.file.slice(start, end);

        const startTime = Date.now();
        await api.patch(
          `/admin/events/${eventId}/uploads/${uploadId}/chunk`,
          chunkBlob,
          {
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Chunk-Index': chunkIdx.toString(),
            },
          }
        );

        const duration = (Date.now() - startTime) / 1000;
        const chunkSize = end - start;
        if (duration > 0) {
          const speed = chunkSize / duration;
          bytesUploadedWindowRef.current.push({ bytes: chunkSize, timestamp: Date.now() });
          setUploadSpeed(speed);
        }

        receivedChunks.push(chunkIdx);
        const currentProgress = Math.round((receivedChunks.length / item.totalChunks) * 100);

        setUploadQueue((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? {
                  ...i,
                  chunksUploaded: receivedChunks.length,
                  progress: currentProgress,
                }
              : i
          )
        );
      }

      // 3. Complete Assembly & Enqueue AI Face Indexing
      setUploadQueue((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'assembling', progress: 99 } : i))
      );

      const completeRes = await api.post(`/admin/events/${eventId}/uploads/${uploadId}/complete`);

      setUploadQueue((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                status: completeRes.data.duplicate ? 'duplicate' : 'completed',
                progress: 100,
                error: completeRes.data.duplicate ? 'Deduplicated' : undefined,
              }
            : i
        )
      );

      fetchEventIngestionStatus(eventId);
    } catch (err: unknown) {
      const errorMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Upload failed';
      setUploadQueue((prev) =>
        prev.map((i) =>
          i.id === item.id ? { ...i, status: 'failed', error: errorMsg } : i
        )
      );
    }
  };

  // Master Queue Controller
  useEffect(() => {
    if (isPaused || !selectedEventId) return;

    const pendingItems = uploadQueue.filter((i) => i.status === 'pending');
    const uploadingItems = uploadQueue.filter((i) => i.status === 'uploading');

    if (uploadingItems.length === 0 && pendingItems.length === 0) {
      setIsUploading(false);
      setEstimatedTimeRemaining('');
      return;
    }

    setIsUploading(true);

    const availableSlots = MAX_CONCURRENT_UPLOADS - uploadingItems.length;
    if (availableSlots > 0 && pendingItems.length > 0) {
      const nextBatch = pendingItems.slice(0, availableSlots);
      nextBatch.forEach((item) => {
        uploadSingleFile(item, selectedEventId);
      });
    }

    // Calculate throughput-based ETA
    const totalPendingBytes = uploadQueue
      .filter((i) => i.status === 'pending' || i.status === 'uploading')
      .reduce((sum, i) => sum + (i.size - (i.chunksUploaded * i.chunkSize)), 0);

    if (uploadSpeed > 0 && totalPendingBytes > 0) {
      const secondsRemaining = Math.round(totalPendingBytes / uploadSpeed);
      if (secondsRemaining < 60) {
        setEstimatedTimeRemaining(`~${secondsRemaining}s remaining`);
      } else {
        const mins = Math.floor(secondsRemaining / 60);
        const secs = secondsRemaining % 60;
        setEstimatedTimeRemaining(`~${mins}m ${secs}s remaining`);
      }
    }
  }, [uploadQueue, isPaused, selectedEventId, uploadSpeed]);

  const handlePauseResume = () => {
    setIsPaused((prev) => !prev);
    if (!isPaused) {
      toast('Upload queue paused', { icon: '⏸️' });
    } else {
      toast.success('Resuming upload queue');
      setUploadQueue((prev) =>
        prev.map((i) => (i.status === 'paused' ? { ...i, status: 'pending' } : i))
      );
    }
  };

  const handleRetryFailedUploads = () => {
    setUploadQueue((prev) =>
      prev.map((i) => (i.status === 'failed' ? { ...i, status: 'pending', error: undefined } : i))
    );
    toast.success('Retrying failed upload items');
  };

  const handleClearCompleted = () => {
    setUploadQueue((prev) => prev.filter((i) => i.status !== 'completed' && i.status !== 'duplicate'));
  };

  const handleReconcile = async () => {
    if (!selectedEventId) return;
    setIsReconciling(true);
    try {
      const { data } = await api.post(`/admin/events/${selectedEventId}/reconcile`);
      toast.success('Database photo counts reconciled');
      fetchEventIngestionStatus(selectedEventId);
      fetchEvents();
    } catch {
      toast.error('Reconciliation failed');
    } finally {
      setIsReconciling(false);
    }
  };

  const handleRetryFailedProcessing = async () => {
    if (!selectedEventId) return;
    setIsRetrying(true);
    try {
      const { data } = await api.post(`/admin/events/${selectedEventId}/retry-failed`);
      toast.success(`Enqueued ${data.retriedCount || 0} failed photos for re-indexing`);
      fetchEventIngestionStatus(selectedEventId);
      fetchEvents();
    } catch {
      toast.error('Retry failed');
    } finally {
      setIsRetrying(false);
    }
  };

  const handlePublishEvent = async () => {
    if (!selectedEventId) return;
    setIsPublishing(true);
    try {
      await api.patch(`/admin/events/${selectedEventId}/publish`);
      toast.success('Event published! Guests can now access the gallery.');
      fetchEventIngestionStatus(selectedEventId);
      fetchEvents();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Publishing failed';
      toast.error(msg);
    } finally {
      setIsPublishing(false);
    }
  };

  // Upload counts summary
  const totalSelected = uploadQueue.length;
  const uploadedCount = uploadQueue.filter((i) => i.status === 'completed' || i.status === 'duplicate').length;
  const uploadingCount = uploadQueue.filter((i) => i.status === 'uploading' || i.status === 'assembling').length;
  const failedUploadCount = uploadQueue.filter((i) => i.status === 'failed').length;
  const overallUploadProgress = totalSelected > 0 ? Math.round((uploadedCount / totalSelected) * 100) : 0;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#B95F2C]" />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] pb-24 font-sans">
      <Toaster position="top-center" />

      {/* Header */}
      <header className="border-b border-[#D9CEC2] h-20 flex items-center bg-[#FAF7F2]/90 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto w-full px-6 flex justify-between items-center">
          <div className="flex items-center gap-6">
            <Link href="/" className="inline-block group">
              <span className="font-serif text-xl font-semibold tracking-wider text-[#29241F]">
                SIDANA STUDIOS
              </span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="h-px w-4 bg-[#D9CEC2]" />
                <span className="text-[9px] tracking-widest uppercase text-[#766B60]">Est. 1970</span>
              </div>
            </Link>
            <div className="hidden sm:block h-6 w-px bg-[#D9CEC2]" />
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#766B60]">
              <Sparkles className="w-4 h-4 text-[#B95F2C]" />
              <span className="font-semibold text-[#29241F]">Ingestion Command</span>
            </div>
          </div>
          <button
            onClick={() => setIsCreating(true)}
            className="bg-[#B95F2C] hover:bg-[#9F4D23] text-white px-5 py-2.5 rounded-full text-xs font-medium uppercase tracking-wider transition-all flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Event
          </button>
        </div>
      </header>

      <section className="max-w-7xl mx-auto px-6 py-10 space-y-10">
        {/* Selected Event Live Ingestion Monitor (if event selected) */}
        {selectedEventStatus && (
          <div className="p-8 rounded-2xl bg-[#F2E9DF] border border-[#D9CEC2] shadow-sm relative overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-6 mb-8">
              <div>
                <div className="flex items-center gap-3 mb-1.5">
                  <h2 className="text-2xl font-serif font-semibold text-[#29241F]">{selectedEventStatus.event.name}</h2>
                  <span
                    className={`px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                      selectedEventStatus.event.isPublished
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : selectedEventStatus.canPublish
                        ? 'bg-[#B95F2C]/10 text-[#B95F2C] border border-[#B95F2C]/30'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {selectedEventStatus.event.isPublished
                      ? 'Published'
                      : selectedEventStatus.canPublish
                      ? 'Ready to Publish'
                      : 'Indexing Active'}
                  </span>
                </div>
                <p className="text-xs text-[#766B60]">
                  Event ID: <span className="font-mono text-[#29241F]">{selectedEventStatus.event.id}</span>
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => {
                    fetchInvitationsAndMemberships(selectedEventStatus.event.id);
                    setShowInvitationsModal(true);
                  }}
                  className="px-4 py-2 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-[#29241F] text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 transition-all"
                >
                  <Key className="w-3.5 h-3.5 text-[#B95F2C]" />
                  Invitations & Guests
                </button>

                <button
                  onClick={handleReconcile}
                  disabled={isReconciling}
                  className="px-4 py-2 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 text-[#766B60] hover:text-[#29241F] transition-all"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isReconciling ? 'animate-spin text-[#B95F2C]' : ''}`} />
                  Reconcile DB
                </button>

                {selectedEventStatus.counts.failed > 0 && (
                  <>
                    <button
                      onClick={() => setShowFailedModal(true)}
                      className="px-4 py-2 rounded-full bg-red-50 border border-red-200 text-red-600 text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 hover:bg-red-100 transition-all"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Inspect Failed ({selectedEventStatus.counts.failed})
                    </button>
                    <button
                      onClick={handleRetryFailedProcessing}
                      disabled={isRetrying}
                      className="px-4 py-2 rounded-full bg-[#B95F2C]/10 border border-[#B95F2C]/30 text-[#B95F2C] text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 hover:bg-[#B95F2C]/20 transition-all"
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                      Retry Failed AI
                    </button>
                  </>
                )}

                <button
                  onClick={handlePublishEvent}
                  disabled={isPublishing || selectedEventStatus.event.isPublished || !selectedEventStatus.canPublish}
                  className={`px-5 py-2 rounded-full text-xs font-medium uppercase tracking-wider flex items-center gap-2 transition-all ${
                    selectedEventStatus.event.isPublished
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 opacity-80 cursor-not-allowed'
                      : selectedEventStatus.canPublish
                      ? 'bg-[#B95F2C] hover:bg-[#9F4D23] text-white shadow-sm'
                      : 'bg-[#FAF7F2] text-[#766B60] border border-[#D9CEC2] cursor-not-allowed'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  {selectedEventStatus.event.isPublished ? 'Live & Published' : 'Publish Gallery'}
                </button>
              </div>
            </div>

            {/* Ingestion & AI Metric Counters */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] mb-1">Total Assets</div>
                <div className="text-2xl font-bold font-mono text-[#29241F]">{selectedEventStatus.counts.total}</div>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] mb-1">AI Queued</div>
                <div className="text-2xl font-bold font-mono text-amber-700">{selectedEventStatus.counts.queued}</div>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] mb-1">In Processing</div>
                <div className="text-2xl font-bold font-mono text-[#B95F2C] animate-pulse">{selectedEventStatus.counts.processing}</div>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] mb-1">Completed & Indexed</div>
                <div className="text-2xl font-bold font-mono text-emerald-700">{selectedEventStatus.counts.completed}</div>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] mb-1">Failed Items</div>
                <div className="text-2xl font-bold font-mono text-red-600">{selectedEventStatus.counts.failed}</div>
              </div>
            </div>

            {/* AI Facial Indexing Progress Bar */}
            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs font-semibold uppercase tracking-wider">
                <span className="text-[#766B60] flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#B95F2C]" />
                  AI Face Indexing Progress
                </span>
                <span className="font-mono text-[#B95F2C]">{selectedEventStatus.progress.processingProgress}%</span>
              </div>
              <div className="w-full h-2.5 bg-[#FAF7F2] rounded-full overflow-hidden border border-[#D9CEC2]">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${selectedEventStatus.progress.processingProgress}%` }}
                  className="h-full bg-[#B95F2C] rounded-full"
                />
              </div>
            </div>
          </div>
        )}

        {/* Main Grid: Galleries & Resumable Upload Engine */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
          {/* Active Galleries Column */}
          <div className="lg:col-span-2 space-y-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#766B60] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#B95F2C]" />
              Event Galleries
            </h2>

            {events.length === 0 ? (
              <div className="p-16 rounded-2xl border border-dashed border-[#D9CEC2] text-center bg-[#F2E9DF]">
                <Database className="w-10 h-10 text-[#766B60]/40 mx-auto mb-4" />
                <p className="text-[#766B60] font-medium text-sm">No events found. Start by creating an event gallery.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {events.map((event) => {
                  const isSelected = selectedEventId === event._id;
                  return (
                    <div
                      key={event._id}
                      onClick={() => setSelectedEventId(event._id)}
                      className={`p-6 rounded-2xl bg-[#F2E9DF] border transition-all duration-300 cursor-pointer ${
                        isSelected
                          ? 'border-[#B95F2C] shadow-md ring-1 ring-[#B95F2C]'
                          : 'border-[#D9CEC2] hover:border-[#766B60]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-base font-serif font-semibold text-[#29241F] truncate mr-2">{event.name}</h3>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wider ${
                            event.isPublished
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : event.status === 'ready'
                              ? 'bg-[#B95F2C]/10 text-[#B95F2C] border border-[#B95F2C]/30'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {event.isPublished ? 'Published' : event.status}
                        </span>
                      </div>

                      <div className="space-y-2 mb-5">
                        <div className="flex justify-between text-[10px] font-semibold uppercase tracking-wider text-[#766B60]">
                          <span>Indexed</span>
                          <span className="font-mono text-[#29241F]">
                            {event.processedCount} / {event.photoCount}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#FAF7F2] rounded-full overflow-hidden border border-[#D9CEC2]">
                          <div
                            style={{ width: `${(event.processedCount / (event.photoCount || 1)) * 100}%` }}
                            className="h-full bg-[#B95F2C] transition-all duration-500"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-4 border-t border-[#D9CEC2] text-[11px] text-[#766B60]">
                        <div className="flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-[#B95F2C]" />
                          <span>{event.photoCount} assets</span>
                        </div>
                        <span className={`font-semibold uppercase tracking-wider ${isSelected ? 'text-[#B95F2C]' : 'hover:text-[#29241F]'}`}>
                          {isSelected ? '✓ Ingesting' : 'Select'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Resumable Ingestion Engine Column */}
          <div className="space-y-6">
            <div className="p-7 rounded-2xl bg-[#F2E9DF] border border-[#D9CEC2] sticky top-28 shadow-sm">
              <h2 className="text-xs font-semibold uppercase tracking-wider mb-6 flex items-center gap-2 text-[#29241F]">
                <Upload className="w-4 h-4 text-[#B95F2C]" />
                Resumable Ingest Pipeline
              </h2>

              <div className="space-y-6">
                {/* Target Event Selection */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">
                    Destination Event Gallery
                  </label>
                  <select
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] focus:border-[#B95F2C] outline-none text-xs text-[#29241F] font-medium"
                    required
                  >
                    <option value="">Select target event gallery...</option>
                    {events.map((e) => (
                      <option key={e._id} value={e._id}>
                        {e.name} ({e.photoCount} photos)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Drag & Drop File Selector */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">
                    Select 3,000–4,000 Photographs
                  </label>
                  <div className="relative group cursor-pointer aspect-video rounded-xl border-2 border-dashed border-[#D9CEC2] hover:border-[#B95F2C] flex flex-col items-center justify-center transition-all bg-[#FAF7F2] hover:bg-[#EAE0D4]">
                    <input
                      type="file"
                      multiple
                      onChange={(e) => handleFileSelect(e.target.files)}
                      className="absolute inset-0 opacity-0 cursor-pointer z-10"
                      accept="image/jpeg,image/png,image/webp"
                    />
                    <FolderUp className="w-8 h-8 text-[#766B60] mb-2 group-hover:scale-110 group-hover:text-[#B95F2C] transition-all" />
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#29241F]">
                      Drop folder or select photos
                    </p>
                    <p className="text-[10px] text-[#766B60] mt-1 font-mono">5MB chunks • SHA-256 deduplicated</p>
                  </div>
                </div>

                {/* Upload Status Card */}
                {totalSelected > 0 && (
                  <div className="p-5 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] space-y-4">
                    <div className="flex justify-between items-center text-xs font-semibold uppercase tracking-wider">
                      <span>Queue Progress</span>
                      <span className="font-mono text-[#B95F2C]">{overallUploadProgress}%</span>
                    </div>

                    <div className="w-full h-2 bg-[#F2E9DF] rounded-full overflow-hidden border border-[#D9CEC2]">
                      <div
                        style={{ width: `${overallUploadProgress}%` }}
                        className="h-full bg-[#B95F2C] transition-all duration-300"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[10px] text-[#766B60]">
                      <div>
                        Selected: <span className="font-mono text-[#29241F] font-bold">{totalSelected}</span>
                      </div>
                      <div>
                        Uploaded: <span className="font-mono text-emerald-700 font-bold">{uploadedCount}</span>
                      </div>
                      <div>
                        In Flight: <span className="font-mono text-[#B95F2C] font-bold">{uploadingCount}</span>
                      </div>
                      <div>
                        Failed: <span className="font-mono text-red-600 font-bold">{failedUploadCount}</span>
                      </div>
                    </div>

                    {estimatedTimeRemaining && (
                      <div className="flex items-center gap-2 text-[10px] text-[#766B60] font-mono pt-2 border-t border-[#D9CEC2]">
                        <Clock className="w-3 h-3 text-[#B95F2C]" />
                        <span>{estimatedTimeRemaining}</span>
                        {uploadSpeed > 0 && (
                          <span className="text-[#766B60] ml-auto">
                            {(uploadSpeed / (1024 * 1024)).toFixed(1)} MB/s
                          </span>
                        )}
                      </div>
                    )}

                    {/* Queue Controls */}
                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handlePauseResume}
                        className="flex-1 py-2 rounded-lg border border-[#D9CEC2] hover:bg-[#F2E9DF] text-[10px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all text-[#29241F]"
                      >
                        {isPaused ? <Play className="w-3 h-3 text-emerald-700" /> : <Pause className="w-3 h-3 text-amber-700" />}
                        {isPaused ? 'Resume' : 'Pause'}
                      </button>

                      {failedUploadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleRetryFailedUploads}
                          className="flex-1 py-2 rounded-lg bg-red-50 border border-red-200 text-red-600 text-[10px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 hover:bg-red-100 transition-all"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry ({failedUploadCount})
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleClearCompleted}
                        className="px-3 py-2 rounded-lg border border-[#D9CEC2] hover:bg-[#F2E9DF] text-[10px] font-semibold uppercase text-[#766B60] hover:text-[#29241F] transition-all"
                      >
                        Clear Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Inspect Failed Photos Diagnostic Modal */}
      <AnimatePresence>
        {showFailedModal && selectedEventStatus && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center px-6 bg-black/50 backdrop-blur-sm"
          >
            <div className="absolute inset-0" onClick={() => setShowFailedModal(false)} />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-2xl bg-[#FAF7F2] border border-[#D9CEC2] rounded-2xl p-8 max-h-[85vh] flex flex-col shadow-xl"
            >
              <div className="flex justify-between items-center pb-4 border-b border-[#D9CEC2] mb-6">
                <div>
                  <h3 className="text-xl font-serif text-[#29241F] flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-red-600" />
                    Failed Items Diagnostic
                  </h3>
                  <p className="text-xs text-[#766B60] mt-1">
                    {selectedEventStatus.counts.failed} photos encountered validation or processing errors
                  </p>
                </div>
                <button
                  onClick={() => setShowFailedModal(false)}
                  className="p-1.5 rounded-full border border-[#D9CEC2] text-[#766B60] hover:text-[#29241F]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-3 flex-1 pr-2">
                {selectedEventStatus.failedPhotos.map((photo) => (
                  <div
                    key={photo._id}
                    className="p-4 rounded-xl bg-[#F2E9DF] border border-[#D9CEC2] flex justify-between items-start text-xs"
                  >
                    <div className="space-y-1 max-w-[80%]">
                      <div className="font-mono text-[#29241F] truncate">{photo.originalPath}</div>
                      <div className="text-red-600 font-mono text-[11px]">{photo.processingError || 'Unknown processing error'}</div>
                      <div className="text-[10px] text-[#766B60]">Attempts: {photo.processingAttempts}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-6 border-t border-[#D9CEC2] flex gap-3 mt-6">
                <button
                  onClick={() => setShowFailedModal(false)}
                  className="flex-1 py-3 rounded-full border border-[#D9CEC2] text-xs font-medium uppercase tracking-wider text-[#766B60] hover:bg-[#F2E9DF]"
                >
                  Close
                </button>
                <button
                  onClick={() => {
                    handleRetryFailedProcessing();
                    setShowFailedModal(false);
                  }}
                  className="flex-1 py-3 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white text-xs font-medium uppercase tracking-wider transition-all shadow-sm"
                >
                  Retry All Failed
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Invitations & Guest Access Modal */}
      <AnimatePresence>
        {showInvitationsModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm"
            onClick={() => setShowInvitationsModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative max-w-4xl w-full max-h-[85vh] bg-[#FAF7F2] border border-[#D9CEC2] rounded-2xl p-8 shadow-xl flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center pb-4 border-b border-[#D9CEC2] mb-6">
                <div>
                  <h3 className="text-xl font-serif text-[#29241F] flex items-center gap-2">
                    <Key className="w-5 h-5 text-[#B95F2C]" />
                    Invitations & Guest Access
                  </h3>
                  <p className="text-xs text-[#766B60] mt-1">
                    Manage private access passes and view enrolled guests for {selectedEventStatus?.event.name}
                  </p>
                </div>
                <button
                  onClick={() => setShowInvitationsModal(false)}
                  className="p-1.5 rounded-full border border-[#D9CEC2] text-[#766B60] hover:text-[#29241F]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-8 flex-1 pr-2">
                {/* 1. Generate Invitation Form */}
                <div className="p-6 rounded-xl bg-[#F2E9DF] border border-[#D9CEC2] space-y-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#B95F2C]">Create Private Access Link</h4>
                  <form onSubmit={handleCreateInvitation} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                    <div>
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                        Guest / Group Label
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. VIP Sharma Family"
                        value={newInvite.guestName}
                        onChange={(e) => setNewInvite({ ...newInvite, guestName: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] text-xs text-[#29241F] focus:border-[#B95F2C] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                        Role
                      </label>
                      <select
                        value={newInvite.role}
                        onChange={(e) => setNewInvite({ ...newInvite, role: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] text-xs text-[#29241F] focus:border-[#B95F2C] outline-none"
                      >
                        <option value="guest">Guest</option>
                        <option value="vip">VIP</option>
                        <option value="family">Family</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                        Max Uses
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={newInvite.maxUses}
                        onChange={(e) => setNewInvite({ ...newInvite, maxUses: parseInt(e.target.value, 10) || 1 })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] text-xs text-[#29241F] focus:border-[#B95F2C] outline-none font-mono"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={isGeneratingInvite}
                        className="w-full py-2.5 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white font-medium uppercase tracking-wider text-xs transition-all disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        {isGeneratingInvite ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                        <span>Generate Link</span>
                      </button>
                    </div>
                  </form>

                  {/* Generated Link and PIN Display */}
                  {generatedLink && (
                    <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#B95F2C]/40 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[10px] font-semibold uppercase text-[#766B60] block">Private Invite URL</span>
                          <span className="font-mono text-[#B95F2C] truncate font-medium block max-w-sm sm:max-w-md">{generatedLink}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(generatedLink);
                            setCopiedLink(true);
                            setTimeout(() => setCopiedLink(false), 3000);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white font-medium uppercase tracking-wider text-[11px] shrink-0 transition-all"
                        >
                          {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedLink ? 'Copied' : 'Copy URL'}</span>
                        </button>
                      </div>

                      {generatedPin && (
                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#D9CEC2]/60">
                          <div>
                            <span className="text-[10px] font-semibold uppercase text-[#766B60] block">Access PIN (Share with guest)</span>
                            <span className="font-mono text-lg font-bold text-[#29241F] tracking-widest">{generatedPin}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(generatedPin);
                              setCopiedPin(true);
                              setTimeout(() => setCopiedPin(false), 3000);
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-[#29241F] font-medium uppercase tracking-wider text-[11px] shrink-0 transition-all"
                          >
                            {copiedPin ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedPin ? 'Copied' : 'Copy PIN'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Existing Invitations Table */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#29241F]">
                    Active Invitations ({invitations.length})
                  </h4>
                  {isLoadingInvites ? (
                    <div className="py-8 text-center text-xs text-[#766B60]">Loading invitations...</div>
                  ) : invitations.length === 0 ? (
                    <div className="p-6 rounded-xl bg-[#F2E9DF] border border-[#D9CEC2] text-center text-xs text-[#766B60]">
                      No invitations generated yet for this event.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {invitations.map((inv) => (
                        <div
                          key={inv._id}
                          className="p-3.5 rounded-xl bg-[#F2E9DF] border border-[#D9CEC2] flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-[#B95F2C]">{inv.code}</span>
                              {inv.guestName && <span className="text-[#29241F] font-medium">({inv.guestName})</span>}
                              <span className="px-2 py-0.5 rounded-full bg-[#FAF7F2] text-[10px] uppercase font-semibold text-[#766B60] border border-[#D9CEC2]">
                                {inv.role}
                              </span>
                              {inv.revoked && (
                                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] uppercase font-bold">
                                  Revoked
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#766B60]">
                              Used: <span className="text-[#29241F] font-semibold">{inv.usedCount}</span> of {inv.maxUses} | Expires:{' '}
                              {new Date(inv.expiresAt).toLocaleDateString()}
                            </div>
                          </div>
                          {!inv.revoked && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleChangePin(inv._id)}
                                className="px-2.5 py-1 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-[10px] font-medium uppercase text-[#766B60]"
                              >
                                Change PIN
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRegenerateLink(inv._id)}
                                className="px-2.5 py-1 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-[10px] font-medium uppercase text-[#766B60]"
                              >
                                Regen Link
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const link = `${window.location.origin}/invite/${inv.code}`;
                                  navigator.clipboard.writeText(link);
                                  toast.success('Link copied');
                                }}
                                className="px-2.5 py-1 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-[10px] font-medium uppercase flex items-center gap-1 text-[#29241F]"
                              >
                                <Copy className="w-3 h-3" />
                                Copy Link
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRevokeInvitation(inv._id)}
                                className="px-2.5 py-1 rounded-full bg-red-50 hover:bg-red-100 text-red-600 text-[10px] font-medium uppercase"
                              >
                                Revoke
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Enrolled Guest Memberships */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#29241F]">
                    Enrolled Guests ({memberships.length})
                  </h4>
                  {memberships.length === 0 ? (
                    <div className="p-6 rounded-xl bg-[#F2E9DF] border border-[#D9CEC2] text-center text-xs text-[#766B60]">
                      No guests have redeemed invitations for this event yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {memberships.map((m) => (
                        <div
                          key={m._id}
                          className="p-3.5 rounded-xl bg-[#F2E9DF] border border-[#D9CEC2] flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-mono text-[#29241F] font-semibold">{m.user?.phone || 'Guest'}</div>
                            <div className="text-[10px] text-[#766B60]">
                              Verified: {new Date(m.verifiedAt).toLocaleDateString()}
                            </div>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold uppercase border border-emerald-200">
                            {m.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-[#D9CEC2] flex justify-end mt-6">
                <button
                  onClick={() => setShowInvitationsModal(false)}
                  className="px-6 py-2.5 rounded-full border border-[#D9CEC2] text-xs font-medium uppercase tracking-wider hover:bg-[#F2E9DF] text-[#766B60]"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create Event Modal */}
      <AnimatePresence>
        {isCreating && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center px-6 bg-black/50 backdrop-blur-sm"
          >
            <div className="absolute inset-0" onClick={() => setIsCreating(false)} />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg bg-[#FAF7F2] border border-[#D9CEC2] rounded-2xl p-8 shadow-xl"
            >
              <h2 className="text-2xl font-serif text-[#29241F] mb-6">New Event Gallery</h2>
              <form onSubmit={handleCreateEvent} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">
                    Event Title
                  </label>
                  <input
                    type="text"
                    required
                    value={newEvent.name}
                    onChange={(e) => setNewEvent({ ...newEvent, name: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] focus:border-[#B95F2C] outline-none text-xs text-[#29241F]"
                    placeholder="e.g. Udaipur Palace Wedding 2026"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">Date</label>
                  <input
                    type="date"
                    required
                    value={newEvent.date}
                    onChange={(e) => setNewEvent({ ...newEvent, date: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] focus:border-[#B95F2C] outline-none text-xs text-[#29241F]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">Notes</label>
                  <textarea
                    rows={3}
                    value={newEvent.description}
                    onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] focus:border-[#B95F2C] outline-none text-xs text-[#29241F] resize-none"
                    placeholder="Photographer notes, camera bodies, color profile..."
                  />
                </div>
                <div className="flex gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setIsCreating(false)}
                    className="flex-1 px-5 py-3 rounded-full border border-[#D9CEC2] hover:bg-[#F2E9DF] font-medium uppercase tracking-wider text-xs transition-all text-[#766B60]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 px-5 py-3 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white font-medium uppercase tracking-wider text-xs transition-all shadow-sm"
                  >
                    Initialize Event
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Admin Sign-in Modal */}
      <AnimatePresence>
        {!isAdminLoggedIn && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center px-6 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="max-w-md w-full bg-[#FAF7F2] border border-[#D9CEC2] rounded-2xl p-8 shadow-2xl space-y-6"
            >
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-[#EAE2D7] border border-[#D9CEC2] flex items-center justify-center mx-auto text-[#B95F2C]">
                  <Shield className="w-6 h-6" />
                </div>
                <h3 className="font-serif text-2xl text-[#29241F]">Studio Admin Access</h3>
                <p className="text-xs text-[#766B60] font-sans">
                  Enter your studio master key to authenticate and manage events.
                </p>
              </div>

              <form onSubmit={handleAdminLogin} className="space-y-4">
                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                    Master Security Key
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="Enter security key"
                    value={adminKey}
                    onChange={(e) => setAdminKey(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-white border border-[#D9CEC2] text-sm text-[#29241F] focus:border-[#B95F2C] outline-none font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoggingIn || !adminKey.trim()}
                  className="w-full py-3.5 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white text-xs font-medium uppercase tracking-wider transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Sign In as Administrator'}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
