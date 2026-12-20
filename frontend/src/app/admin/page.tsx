'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Upload,
  Image as ImageIcon,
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
  Copy,
  Check,
  Shield,
  LogOut,
  Archive,
  UserX,
  Eye,
  EyeOff,
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

interface InvitationItem {
  _id: string;
  code: string;
  guestName?: string;
  role: string;
  pinType?: 'numeric' | 'alphanumeric';
  usedCount: number;
  maxUses: number | null;
  revoked: boolean;
  expiresAt: string;
  lockoutUntil?: string;
  createdAt: string;
}

interface MembershipItem {
  _id: string;
  user?: {
    _id: string;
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
    filename: string;
    processingError: string;
    processingAttempts: number;
    updatedAt: string;
  }>;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

const CHUNK_SIZE = 5 * 1024 * 1024; // 5MB chunks
const MAX_CONCURRENT_UPLOADS = 2; // Bounded concurrency for stability
const MAX_SPEED_SAMPLES = 10;

export default function AdminDashboard() {
  const [events, setEvents] = useState<EventData[]>([]);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [showAdminKey, setShowAdminKey] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [newEvent, setNewEvent] = useState({ name: '', date: '', description: '' });
  const [selectedEventId, setSelectedEventId] = useState('');
  const [selectedEventStatus, setSelectedEventStatus] = useState<IngestionStatus | null>(null);

  // Resumable Upload Queue State
  const [uploadQueue, setUploadQueue] = useState<FileUploadItem[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [uploadSpeed, setUploadSpeed] = useState<number>(0);
  const [estimatedTimeRemaining, setEstimatedTimeRemaining] = useState<string>('');

  // Modals & Panels
  const [showFailedModal, setShowFailedModal] = useState(false);
  const [showInvitationsModal, setShowInvitationsModal] = useState(false);
  const [pinDialogInvite, setPinDialogInvite] = useState<InvitationItem | null>(null);
  const [customPinInput, setCustomPinInput] = useState('');
  const [isUpdatingPin, setIsUpdatingPin] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [memberships, setMemberships] = useState<MembershipItem[]>([]);
  const [isLoadingInvites, setIsLoadingInvites] = useState(false);
  const [newInvite, setNewInvite] = useState({
    guestName: '',
    role: 'guest',
    maxUses: '1',
    expiresInDays: 30,
    pin: '',
    alphanumericPin: false,
  });
  const [isGeneratingInvite, setIsGeneratingInvite] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');
  const [generatedPin, setGeneratedPin] = useState('');
  const [generatedLabel, setGeneratedLabel] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);

  const [isReconciling, setIsReconciling] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);

  const isPausedRef = useRef(false);
  const inFlightIdsRef = useRef<Set<string>>(new Set());
  const bytesUploadedWindowRef = useRef<{ bytes: number; timestamp: number }[]>([]);

  const updatePaused = useCallback((value: boolean) => {
    isPausedRef.current = value;
    setIsPaused(value);
  }, []);

  const fetchEvents = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/events');
      setEvents(Array.isArray(data) ? data : []);
      setIsAdminLoggedIn(true);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401 || status === 403) {
        setIsAdminLoggedIn(false);
        setEvents([]);
        setSelectedEventId('');
        setSelectedEventStatus(null);
      }
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  const fetchEventIngestionStatus = useCallback(async (eventId: string) => {
    if (!eventId) return;
    try {
      const { data } = await api.get(`/admin/events/${eventId}/ingestion-status`);
      setSelectedEventStatus(data);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const fetchInvitationsAndMemberships = useCallback(async (eventId: string) => {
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
  }, []);

  // Verify admin session strictly before showing dashboard
  useEffect(() => {
    let active = true;
    const verifyAdmin = async () => {
      try {
        const { data } = await api.get('/auth/me');
        if (!active) return;
        if (data?.user?.role === 'admin') {
          setIsAdminLoggedIn(true);
          await fetchEvents();
        } else {
          setIsAdminLoggedIn(false);
          setCheckingAuth(false);
        }
      } catch {
        if (active) {
          setIsAdminLoggedIn(false);
          setCheckingAuth(false);
        }
      }
    };
    verifyAdmin();
    return () => {
      active = false;
    };
  }, [fetchEvents]);

  // Poll events ONLY while authenticated as admin and tab is visible
  useEffect(() => {
    if (!isAdminLoggedIn) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchEvents();
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [isAdminLoggedIn, fetchEvents]);

  // Poll selected event ingestion status ONLY while authenticated and tab is visible
  useEffect(() => {
    if (!isAdminLoggedIn || !selectedEventId) return;
    let active = true;
    const loadStatus = async () => {
      try {
        const { data } = await api.get(`/admin/events/${selectedEventId}/ingestion-status`);
        if (active) setSelectedEventStatus(data);
      } catch {
        // Ignore transient poll errors
      }
    };
    loadStatus();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadStatus();
      }
    }, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [isAdminLoggedIn, selectedEventId]);

  // Accessible modal Escape key & body scroll lock
  const anyModalOpen = showFailedModal || showInvitationsModal || isCreating || Boolean(pinDialogInvite) || Boolean(confirmDialog);
  useEffect(() => {
    if (!anyModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDialog) setConfirmDialog(null);
        else if (pinDialogInvite) setPinDialogInvite(null);
        else if (showFailedModal) setShowFailedModal(false);
        else if (showInvitationsModal) setShowInvitationsModal(false);
        else if (isCreating) setIsCreating(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [anyModalOpen, confirmDialog, pinDialogInvite, showFailedModal, showInvitationsModal, isCreating]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminKey.trim()) return;
    setLoginError('');
    setIsLoggingIn(true);
    try {
      await api.post('/auth/admin-login', { secretKey: adminKey.trim() });
      setAdminKey('');
      setIsAdminLoggedIn(true);
      toast.success('Studio Admin signed in');
      await fetchEvents();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Invalid admin security key';
      setLoginError(msg);
      toast.error(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminLogout = async () => {
    updatePaused(true);
    try {
      await api.post('/auth/logout');
    } catch {
      // Proceed with local state cleanup
    }
    setIsAdminLoggedIn(false);
    setEvents([]);
    setSelectedEventId('');
    setSelectedEventStatus(null);
    setUploadQueue([]);
    setGeneratedLink('');
    setGeneratedPin('');
    setGeneratedLabel('');
    setShowInvitationsModal(false);
    setShowFailedModal(false);
    toast.success('Signed out');
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId) return;
    const trimmedPin = newInvite.pin.trim();
    if (trimmedPin && (trimmedPin.length < 6 || trimmedPin.length > 16)) {
      toast.error('Custom PIN must be between 6 and 16 characters.');
      return;
    }

    setIsGeneratingInvite(true);
    try {
      const maxUsesValue = newInvite.maxUses.trim() === '' ? null : Math.max(1, parseInt(newInvite.maxUses, 10) || 1);
      const { data } = await api.post(`/admin/events/${selectedEventId}/invitations`, {
        guestName: newInvite.guestName.trim() || undefined,
        role: newInvite.role,
        maxUses: maxUsesValue,
        expiresInDays: newInvite.expiresInDays,
        pin: trimmedPin || undefined,
        alphanumericPin: newInvite.alphanumericPin,
      });

      const inviteUrl = data.inviteUrl || data.invitation?.inviteUrl || '';
      const rawPin = data.rawPin || data.invitation?.pin || '';
      setGeneratedLink(inviteUrl);
      setGeneratedPin(rawPin);
      setGeneratedLabel(`New invitation ${data.invitation?.code || ''} — copy now (shown once)`);
      toast.success('Invitation generated');
      await fetchInvitationsAndMemberships(selectedEventId);
      setNewInvite({ guestName: '', role: 'guest', maxUses: '1', expiresInDays: 30, pin: '', alphanumericPin: false });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to generate invitation';
      toast.error(msg);
    } finally {
      setIsGeneratingInvite(false);
    }
  };

  const handleRevokeInvitation = (inv: InvitationItem) => {
    setConfirmDialog({
      title: 'Revoke Invitation',
      message: `Revoke invitation ${inv.code}${inv.guestName ? ` (${inv.guestName})` : ''}? Existing guest sessions using this link will stop working immediately.`,
      confirmLabel: 'Revoke Invitation',
      danger: true,
      onConfirm: async () => {
        try {
          await api.patch(`/admin/invitations/${inv._id}/revoke`);
          toast.success('Invitation revoked');
          if (selectedEventId) await fetchInvitationsAndMemberships(selectedEventId);
        } catch {
          toast.error('Failed to revoke invitation');
        }
      },
    });
  };

  const handleSubmitChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinDialogInvite) return;
    const trimmed = customPinInput.trim();
    if (trimmed && (trimmed.length < 6 || trimmed.length > 16)) {
      toast.error('PIN must be 6 to 16 characters, or leave blank to auto-generate.');
      return;
    }

    setIsUpdatingPin(true);
    try {
      const { data } = await api.patch(`/admin/invitations/${pinDialogInvite._id}/pin`, {
        pin: trimmed || undefined,
      });
      setGeneratedLink('');
      setGeneratedPin(data.pin || data.rawPin || '');
      setGeneratedLabel(`Updated PIN for ${pinDialogInvite.code} — copy now (shown once)`);
      setPinDialogInvite(null);
      setCustomPinInput('');
      toast.success('PIN updated — copy it from the highlighted panel.');
      if (selectedEventId) await fetchInvitationsAndMemberships(selectedEventId);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to update PIN';
      toast.error(msg);
    } finally {
      setIsUpdatingPin(false);
    }
  };

  const handleRegenerateLink = (inv: InvitationItem) => {
    setConfirmDialog({
      title: 'Regenerate Invitation Link',
      message: `Regenerate the private URL for ${inv.code}? The previous link and active memberships tied to this invitation will be invalidated.`,
      confirmLabel: 'Regenerate Link',
      danger: true,
      onConfirm: async () => {
        try {
          const { data } = await api.patch(`/admin/invitations/${inv._id}/regenerate`);
          setGeneratedLink(data.inviteUrl || '');
          setGeneratedPin('');
          setGeneratedLabel(`Regenerated link for ${inv.code} — copy now (shown once)`);
          toast.success('Link regenerated');
          if (selectedEventId) await fetchInvitationsAndMemberships(selectedEventId);
        } catch {
          toast.error('Failed to regenerate link');
        }
      },
    });
  };

  const handleRevokeMembership = (membership: MembershipItem) => {
    setConfirmDialog({
      title: 'Revoke Guest Access',
      message: `Revoke event access for ${membership.user?.name || 'this guest'}? They will no longer be able to view or download photos from this event.`,
      confirmLabel: 'Revoke Access',
      danger: true,
      onConfirm: async () => {
        try {
          await api.patch(`/admin/memberships/${membership._id}/revoke`);
          toast.success('Guest access revoked');
          if (selectedEventId) await fetchInvitationsAndMemberships(selectedEventId);
        } catch {
          toast.error('Failed to revoke guest access');
        }
      },
    });
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/create-event', newEvent);
      toast.success('Event initialized in draft status');
      setIsCreating(false);
      setNewEvent({ name: '', date: '', description: '' });
      await fetchEvents();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Creation failed';
      toast.error(msg);
    }
  };

  const handleArchiveEvent = () => {
    if (!selectedEventId || !selectedEventStatus) return;
    setConfirmDialog({
      title: 'Archive Event Gallery',
      message: `Archive "${selectedEventStatus.event.name}"? Guest access to this published gallery will be disabled until re-published.`,
      confirmLabel: 'Archive Event',
      danger: true,
      onConfirm: async () => {
        setIsArchiving(true);
        try {
          await api.patch(`/admin/events/${selectedEventId}/archive`);
          toast.success('Event archived');
          await fetchEventIngestionStatus(selectedEventId);
          await fetchEvents();
        } catch (err: unknown) {
          const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Archive failed';
          toast.error(msg);
        } finally {
          setIsArchiving(false);
        }
      },
    });
  };

  // Handle multi-file selection
  const handleFileSelect = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const existingKeys = new Set(uploadQueue.map((i) => `${i.name}:${i.size}:${i.file.lastModified}`));
    const newItems: FileUploadItem[] = [];
    let skipped = 0;

    Array.from(files).forEach((file) => {
      const key = `${file.name}:${file.size}:${file.lastModified}`;
      if (existingKeys.has(key)) {
        skipped += 1;
        return;
      }
      existingKeys.add(key);
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
      newItems.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        size: file.size,
        status: 'pending',
        progress: 0,
        chunkSize: CHUNK_SIZE,
        totalChunks: totalChunks === 0 ? 1 : totalChunks,
        chunksUploaded: 0,
      });
    });

    if (newItems.length > 0) {
      setUploadQueue((prev) => [...prev, ...newItems]);
      toast.success(`${newItems.length} photo${newItems.length === 1 ? '' : 's'} queued${skipped ? ` (${skipped} duplicates skipped)` : ''}`);
    } else if (skipped > 0) {
      toast('Selected files are already in the queue.');
    }
  };

  // Process a single file upload with true resume support
  const uploadSingleFile = useCallback(async (item: FileUploadItem, eventId: string) => {
    try {
      setUploadQueue((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'uploading', error: undefined } : i))
      );

      let uploadId = item.uploadId;
      let receivedChunks: number[] = [];

      if (uploadId) {
        try {
          const statusRes = await api.get(`/admin/events/${eventId}/uploads/${uploadId}/status`);
          receivedChunks = Array.isArray(statusRes.data.receivedChunks) ? [...statusRes.data.receivedChunks] : [];
        } catch {
          uploadId = undefined;
        }
      }

      if (!uploadId) {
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
                ? { ...i, status: 'duplicate', progress: 100, error: 'Already uploaded' }
                : i
            )
          );
          return;
        }

        uploadId = initRes.data.uploadId;
        receivedChunks = Array.isArray(initRes.data.receivedChunks) ? [...initRes.data.receivedChunks] : [];
      }

      setUploadQueue((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                uploadId,
                chunksUploaded: receivedChunks.length,
                progress: Math.round((receivedChunks.length / item.totalChunks) * 100),
              }
            : i
        )
      );

      const receivedSet = new Set(receivedChunks);

      for (let chunkIdx = 0; chunkIdx < item.totalChunks; chunkIdx++) {
        if (isPausedRef.current) {
          setUploadQueue((prev) =>
            prev.map((i) => (i.id === item.id ? { ...i, status: 'paused', uploadId } : i))
          );
          return;
        }

        if (receivedSet.has(chunkIdx)) {
          continue;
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

        const durationSec = (Date.now() - startTime) / 1000;
        const bytes = end - start;
        if (durationSec > 0) {
          const sample = { bytes, timestamp: Date.now() };
          const win = bytesUploadedWindowRef.current;
          win.push(sample);
          if (win.length > MAX_SPEED_SAMPLES) win.shift();
          const avgSpeed = bytes / durationSec;
          setUploadSpeed((prev) => (prev > 0 ? prev * 0.6 + avgSpeed * 0.4 : avgSpeed));
        }

        receivedSet.add(chunkIdx);
        const currentProgress = Math.round((receivedSet.size / item.totalChunks) * 100);

        setUploadQueue((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? {
                  ...i,
                  uploadId,
                  chunksUploaded: receivedSet.size,
                  progress: currentProgress,
                }
              : i
          )
        );
      }

      setUploadQueue((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'assembling', progress: 99, uploadId } : i))
      );

      const completeRes = await api.post(`/admin/events/${eventId}/uploads/${uploadId}/complete`);

      setUploadQueue((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                status: completeRes.data.duplicate ? 'duplicate' : 'completed',
                progress: 100,
                error: completeRes.data.duplicate ? 'Already uploaded' : undefined,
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
    } finally {
      inFlightIdsRef.current.delete(item.id);
    }
  }, [fetchEventIngestionStatus]);

  // Ref-locked Queue Controller (prevents duplicate launches)
  useEffect(() => {
    if (!isAdminLoggedIn || isPaused || !selectedEventId) return;

    const pendingItems = uploadQueue.filter(
      (i) => i.status === 'pending' && !inFlightIdsRef.current.has(i.id)
    );
    const availableSlots = MAX_CONCURRENT_UPLOADS - inFlightIdsRef.current.size;

    if (availableSlots > 0 && pendingItems.length > 0) {
      const nextBatch = pendingItems.slice(0, availableSlots);
      nextBatch.forEach((item) => {
        inFlightIdsRef.current.add(item.id);
        void uploadSingleFile(item, selectedEventId);
      });
    }
  }, [uploadQueue, isPaused, isAdminLoggedIn, selectedEventId, uploadSingleFile]);

  // Derive ETA cleanly when throughput changes
  useEffect(() => {
    const totalPendingBytes = uploadQueue
      .filter((i) => i.status === 'pending' || i.status === 'uploading')
      .reduce((sum, i) => sum + Math.max(0, i.size - i.chunksUploaded * i.chunkSize), 0);

    const frame = requestAnimationFrame(() => {
      if (uploadSpeed > 0 && totalPendingBytes > 0) {
        const secondsRemaining = Math.round(totalPendingBytes / uploadSpeed);
        if (secondsRemaining < 60) {
          setEstimatedTimeRemaining(`~${secondsRemaining}s remaining`);
        } else {
          const mins = Math.floor(secondsRemaining / 60);
          const secs = secondsRemaining % 60;
          setEstimatedTimeRemaining(`~${mins}m ${secs}s remaining`);
        }
      } else {
        setEstimatedTimeRemaining('');
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [uploadQueue, uploadSpeed]);

  const handlePauseResume = () => {
    if (!isPaused) {
      updatePaused(true);
      toast('Upload queue paused');
    } else {
      updatePaused(false);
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
      await api.post(`/admin/events/${selectedEventId}/reconcile`);
      toast.success('Database photo counts reconciled');
      await fetchEventIngestionStatus(selectedEventId);
      await fetchEvents();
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
      await fetchEventIngestionStatus(selectedEventId);
      await fetchEvents();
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
      await fetchEventIngestionStatus(selectedEventId);
      await fetchEvents();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Publishing failed';
      toast.error(msg);
    } finally {
      setIsPublishing(false);
    }
  };

  const totalSelected = uploadQueue.length;
  const uploadedCount = uploadQueue.filter((i) => i.status === 'completed' || i.status === 'duplicate').length;
  const uploadingCount = uploadQueue.filter((i) => i.status === 'uploading' || i.status === 'assembling').length;
  const failedUploadCount = uploadQueue.filter((i) => i.status === 'failed').length;
  const overallUploadProgress = totalSelected > 0 ? Math.round((uploadedCount / totalSelected) * 100) : 0;

  // Loading state while verifying session
  if (checkingAuth) {
    return (
      <main className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#B95F2C]" />
          <p className="text-xs uppercase tracking-widest text-[#766B60] font-sans">Verifying admin session...</p>
        </div>
      </main>
    );
  }

  // Dedicated Sign-In View (ZERO flash of authenticated admin dashboard)
  if (!isAdminLoggedIn) {
    return (
      <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white border border-[#D9CEC2] rounded-2xl p-8 sm:p-10 shadow-xl space-y-6">
          <div className="text-center space-y-2">
            <Link href="/" className="inline-block mb-2">
              <span className="font-serif text-xl font-semibold tracking-wider text-[#29241F]">
                SIDANA STUDIOS
              </span>
            </Link>
            <div className="w-12 h-12 rounded-full bg-[#F2E9DF] border border-[#D9CEC2] flex items-center justify-center mx-auto text-[#B95F2C]">
              <Shield className="w-6 h-6" />
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl text-[#29241F]">Studio Admin Access</h1>
            <p className="text-xs text-[#766B60]">
              Enter your studio master key to authenticate and manage private events.
            </p>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-secret-key" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1.5">
                Master Security Key
              </label>
              <div className="relative">
                <input
                  id="admin-secret-key"
                  type={showAdminKey ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="Enter security key"
                  value={adminKey}
                  onChange={(e) => setAdminKey(e.target.value)}
                  className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] text-sm text-[#29241F] focus:border-[#B95F2C] outline-none font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminKey((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#766B60] hover:text-[#29241F]"
                  aria-label={showAdminKey ? 'Hide security key' : 'Show security key'}
                >
                  {showAdminKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <p role="alert" className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={isLoggingIn || !adminKey.trim()}
              className="w-full py-3.5 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white text-xs font-medium uppercase tracking-wider transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
            >
              {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Sign In as Administrator'}
            </button>
          </form>

          <div className="text-center">
            <Link href="/" className="text-[11px] text-[#766B60] hover:text-[#29241F] underline">
              Return to homepage
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#29241F] pb-24 font-sans">
      {/* Header */}
      <header className="border-b border-[#D9CEC2] h-20 flex items-center bg-[#FAF7F2]/90 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 flex justify-between items-center gap-3">
          <div className="flex items-center gap-4 sm:gap-6 min-w-0">
            <Link href="/" className="inline-block group shrink-0">
              <span className="font-serif text-lg sm:text-xl font-semibold tracking-wider text-[#29241F]">
                SIDANA STUDIOS
              </span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="h-px w-4 bg-[#D9CEC2]" />
                <span className="text-[9px] tracking-widest uppercase text-[#766B60]">Est. 1970</span>
              </div>
            </Link>
            <div className="hidden sm:block h-6 w-px bg-[#D9CEC2]" />
            <div className="hidden sm:flex items-center gap-2 text-xs uppercase tracking-wider text-[#766B60]">
              <Sparkles className="w-4 h-4 text-[#B95F2C]" />
              <span className="font-semibold text-[#29241F]">Ingestion Command</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="bg-[#B95F2C] hover:bg-[#9F4D23] text-white px-4 sm:px-5 py-2.5 rounded-full text-xs font-medium uppercase tracking-wider transition-all flex items-center gap-2 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">New Event</span>
            </button>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="w-10 h-10 flex items-center justify-center rounded-full bg-[#F2E9DF] border border-[#D9CEC2] hover:bg-[#EAE0D4] text-[#766B60] hover:text-[#29241F] transition-all"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Selected Event Live Ingestion Monitor */}
        {selectedEventStatus && (
          <div className="p-6 sm:p-8 rounded-2xl bg-[#F2E9DF] border border-[#D9CEC2] shadow-sm relative overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-6 mb-8">
              <div>
                <div className="flex flex-wrap items-center gap-3 mb-1.5">
                  <h2 className="text-2xl font-serif font-semibold text-[#29241F]">{selectedEventStatus.event.name}</h2>
                  <span
                    className={`px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                      selectedEventStatus.event.status === 'archived'
                        ? 'bg-neutral-200 text-neutral-700 border border-neutral-300'
                        : selectedEventStatus.event.isPublished
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : selectedEventStatus.canPublish
                        ? 'bg-[#B95F2C]/10 text-[#B95F2C] border border-[#B95F2C]/30'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {selectedEventStatus.event.status === 'archived'
                      ? 'Archived'
                      : selectedEventStatus.event.isPublished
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

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    fetchInvitationsAndMemberships(selectedEventStatus.event.id);
                    setShowInvitationsModal(true);
                  }}
                  className="px-4 py-2 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-[#29241F] text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 transition-all"
                >
                  <Key className="w-3.5 h-3.5 text-[#B95F2C]" />
                  Invitations &amp; Guests
                </button>

                <button
                  type="button"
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
                      type="button"
                      onClick={() => setShowFailedModal(true)}
                      className="px-4 py-2 rounded-full bg-red-50 border border-red-200 text-red-600 text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 hover:bg-red-100 transition-all"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Inspect Failed ({selectedEventStatus.counts.failed})
                    </button>
                    <button
                      type="button"
                      onClick={handleRetryFailedProcessing}
                      disabled={isRetrying}
                      className="px-4 py-2 rounded-full bg-[#B95F2C]/10 border border-[#B95F2C]/30 text-[#B95F2C] text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 hover:bg-[#B95F2C]/20 transition-all"
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                      Retry Failed AI
                    </button>
                  </>
                )}

                {selectedEventStatus.event.status !== 'archived' && (
                  <button
                    type="button"
                    onClick={handleArchiveEvent}
                    disabled={isArchiving}
                    className="px-4 py-2 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 text-[#766B60] transition-all"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Archive
                  </button>
                )}

                <button
                  type="button"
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
                <div className="text-2xl font-bold font-mono text-[#B95F2C]">{selectedEventStatus.counts.processing}</div>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] mb-1">Completed &amp; Indexed</div>
                <div className="text-2xl font-bold font-mono text-emerald-700">{selectedEventStatus.counts.completed}</div>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] mb-1">Failed Items</div>
                <div className="text-2xl font-bold font-mono text-red-600">{selectedEventStatus.counts.failed}</div>
              </div>
            </div>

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

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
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
                    <button
                      type="button"
                      key={event._id}
                      onClick={() => setSelectedEventId(event._id)}
                      className={`text-left p-6 rounded-2xl bg-[#F2E9DF] border transition-all duration-300 ${
                        isSelected
                          ? 'border-[#B95F2C] shadow-md ring-1 ring-[#B95F2C]'
                          : 'border-[#D9CEC2] hover:border-[#766B60]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-4 gap-2">
                        <h3 className="text-base font-serif font-semibold text-[#29241F] truncate">{event.name}</h3>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wider shrink-0 ${
                            event.status === 'archived'
                              ? 'bg-neutral-200 text-neutral-700'
                              : event.isPublished
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : event.status === 'ready'
                              ? 'bg-[#B95F2C]/10 text-[#B95F2C] border border-[#B95F2C]/30'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {event.status === 'archived' ? 'Archived' : event.isPublished ? 'Published' : event.status}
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
                        <span className={`font-semibold uppercase tracking-wider ${isSelected ? 'text-[#B95F2C]' : ''}`}>
                          {isSelected ? 'Selected' : 'Select'}
                        </span>
                      </div>
                    </button>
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
                <div className="space-y-1.5">
                  <label htmlFor="admin-target-event" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">
                    Destination Event Gallery
                  </label>
                  <select
                    id="admin-target-event"
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] focus:border-[#B95F2C] outline-none text-xs text-[#29241F] font-medium"
                  >
                    <option value="">Select target event gallery...</option>
                    {events.map((e) => (
                      <option key={e._id} value={e._id}>
                        {e.name} ({e.photoCount} photos)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-photo-input" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">
                    Select Event Photographs
                  </label>
                  <div className="relative group cursor-pointer aspect-video rounded-xl border-2 border-dashed border-[#D9CEC2] hover:border-[#B95F2C] flex flex-col items-center justify-center transition-all bg-[#FAF7F2] hover:bg-[#EAE0D4]">
                    <input
                      id="admin-photo-input"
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
                          <span className="ml-auto">
                            {(uploadSpeed / (1024 * 1024)).toFixed(1)} MB/s
                          </span>
                        )}
                      </div>
                    )}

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
            role="dialog"
            aria-modal="true"
            aria-label="Failed items diagnostic"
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
              className="relative w-full max-w-2xl bg-[#FAF7F2] border border-[#D9CEC2] rounded-2xl p-6 sm:p-8 max-h-[85vh] flex flex-col shadow-xl"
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
                  type="button"
                  aria-label="Close diagnostics"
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
                    <div className="space-y-1 max-w-full">
                      <div className="font-mono text-[#29241F] truncate">{photo.filename}</div>
                      <div className="text-red-600 font-mono text-[11px]">{photo.processingError || 'Unknown processing error'}</div>
                      <div className="text-[10px] text-[#766B60]">Attempts: {photo.processingAttempts}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-6 border-t border-[#D9CEC2] flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowFailedModal(false)}
                  className="flex-1 py-3 rounded-full border border-[#D9CEC2] text-xs font-medium uppercase tracking-wider text-[#766B60] hover:bg-[#F2E9DF]"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleRetryFailedProcessing();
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
            role="dialog"
            aria-modal="true"
            aria-label="Invitations and guest access"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/50 backdrop-blur-sm"
            onClick={() => setShowInvitationsModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative max-w-4xl w-full max-h-[88vh] bg-[#FAF7F2] border border-[#D9CEC2] rounded-2xl p-6 sm:p-8 shadow-xl flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center pb-4 border-b border-[#D9CEC2] mb-6">
                <div>
                  <h3 className="text-xl font-serif text-[#29241F] flex items-center gap-2">
                    <Key className="w-5 h-5 text-[#B95F2C]" />
                    Invitations &amp; Guest Access
                  </h3>
                  <p className="text-xs text-[#766B60] mt-1">
                    Manage private access passes and enrolled guests for {selectedEventStatus?.event.name}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close invitations modal"
                  onClick={() => setShowInvitationsModal(false)}
                  className="p-1.5 rounded-full border border-[#D9CEC2] text-[#766B60] hover:text-[#29241F]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-8 flex-1 pr-2">
                {/* 1. Generate Invitation Form */}
                <div className="p-5 sm:p-6 rounded-xl bg-[#F2E9DF] border border-[#D9CEC2] space-y-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#B95F2C]">Create Private Access Link</h4>
                  <form onSubmit={handleCreateInvitation} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="inv-label" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                        Guest / Group Label
                      </label>
                      <input
                        id="inv-label"
                        type="text"
                        placeholder="e.g. Sharma Family"
                        value={newInvite.guestName}
                        onChange={(e) => setNewInvite({ ...newInvite, guestName: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] text-xs text-[#29241F] focus:border-[#B95F2C] outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="inv-role" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                        Role
                      </label>
                      <select
                        id="inv-role"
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
                      <label htmlFor="inv-max-uses" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                        Max Uses (blank = unlimited)
                      </label>
                      <input
                        id="inv-max-uses"
                        type="number"
                        min={1}
                        max={1000}
                        placeholder="e.g. 1"
                        value={newInvite.maxUses}
                        onChange={(e) => setNewInvite({ ...newInvite, maxUses: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] text-xs text-[#29241F] focus:border-[#B95F2C] outline-none font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="inv-expiry" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                        Expires In (Days)
                      </label>
                      <input
                        id="inv-expiry"
                        type="number"
                        min={1}
                        max={365}
                        value={newInvite.expiresInDays}
                        onChange={(e) => setNewInvite({ ...newInvite, expiresInDays: Math.min(365, Math.max(1, parseInt(e.target.value, 10) || 30)) })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] text-xs text-[#29241F] focus:border-[#B95F2C] outline-none font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="inv-pin" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1">
                        Custom PIN (Optional, 6–16 chars)
                      </label>
                      <input
                        id="inv-pin"
                        type="text"
                        maxLength={16}
                        placeholder="Auto-generate if blank"
                        value={newInvite.pin}
                        onChange={(e) => setNewInvite({ ...newInvite, pin: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] text-xs text-[#29241F] focus:border-[#B95F2C] outline-none font-mono"
                      />
                    </div>
                    <div className="flex flex-col justify-end gap-2">
                      <label htmlFor="inv-alpha" className="flex items-center gap-2 text-[11px] text-[#29241F] cursor-pointer">
                        <input
                          id="inv-alpha"
                          type="checkbox"
                          checked={newInvite.alphanumericPin}
                          onChange={(e) => setNewInvite({ ...newInvite, alphanumericPin: e.target.checked })}
                          className="h-3.5 w-3.5 accent-[#B95F2C]"
                        />
                        <span>Alphanumeric PIN</span>
                      </label>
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

                  {/* Persistent one-time credential box */}
                  {(generatedLink || generatedPin) && (
                    <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#B95F2C]/50 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B95F2C]">
                          {generatedLabel || 'One-time credentials — copy now'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setGeneratedLink('');
                            setGeneratedPin('');
                            setGeneratedLabel('');
                          }}
                          className="text-[10px] text-[#766B60] hover:text-[#29241F] underline"
                        >
                          Dismiss
                        </button>
                      </div>

                      {generatedLink && (
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-[10px] font-semibold uppercase text-[#766B60] block">Private Invite URL</span>
                            <span className="font-mono text-[#B95F2C] break-all font-medium block">{generatedLink}</span>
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
                      )}

                      {generatedPin && (
                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#D9CEC2]/60">
                          <div>
                            <span className="text-[10px] font-semibold uppercase text-[#766B60] block">Access PIN (Share separately)</span>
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

                {/* 2. Existing Invitations */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#29241F]">
                      Active Invitations ({invitations.length})
                    </h4>
                    <span className="text-[10px] text-[#766B60]">
                      Tokens &amp; PINs are hashed and shown only once at creation. Use Regen Link to issue a new URL.
                    </span>
                  </div>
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
                            <div className="flex flex-wrap items-center gap-2">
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
                              Used: <span className="text-[#29241F] font-semibold">{inv.usedCount}</span> of{' '}
                              {inv.maxUses === null ? 'Unlimited' : inv.maxUses} | Expires:{' '}
                              {new Date(inv.expiresAt).toLocaleDateString()}
                            </div>
                          </div>
                          {!inv.revoked && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPinDialogInvite(inv);
                                  setCustomPinInput('');
                                }}
                                className="px-2.5 py-1 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-[10px] font-medium uppercase text-[#766B60]"
                              >
                                Change PIN
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRegenerateLink(inv)}
                                className="px-2.5 py-1 rounded-full border border-[#D9CEC2] bg-[#FAF7F2] hover:bg-[#EAE0D4] text-[10px] font-medium uppercase text-[#766B60]"
                              >
                                Regen Link
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRevokeInvitation(inv)}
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
                          className="p-3.5 rounded-xl bg-[#F2E9DF] border border-[#D9CEC2] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="text-[#29241F] font-semibold truncate">{m.user?.name || 'Guest'}</div>
                            <div className="text-[10px] text-[#766B60]">
                              Verified: {new Date(m.verifiedAt).toLocaleDateString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                                m.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                              }`}
                            >
                              {m.status}
                            </span>
                            {m.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => handleRevokeMembership(m)}
                                className="p-1.5 rounded-full bg-red-50 hover:bg-red-100 text-red-600 transition-colors"
                                aria-label="Revoke guest access"
                                title="Revoke access"
                              >
                                <UserX className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-[#D9CEC2] flex justify-end mt-6">
                <button
                  type="button"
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

      {/* Change PIN Modal */}
      <AnimatePresence>
        {pinDialogInvite && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Change invitation PIN"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-6 bg-black/55 backdrop-blur-sm"
            onClick={() => setPinDialogInvite(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-[#FAF7F2] border border-[#D9CEC2] rounded-2xl p-7 shadow-xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-serif text-[#29241F]">
                Change PIN — <span className="font-mono text-[#B95F2C]">{pinDialogInvite.code}</span>
              </h3>
              <form onSubmit={handleSubmitChangePin} className="space-y-4">
                <div>
                  <label htmlFor="modal-custom-pin" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block mb-1.5">
                    New PIN (6–16 chars, leave blank to auto-generate)
                  </label>
                  <input
                    id="modal-custom-pin"
                    type="text"
                    maxLength={16}
                    value={customPinInput}
                    onChange={(e) => setCustomPinInput(e.target.value)}
                    placeholder="Auto-generate secure PIN"
                    className="w-full px-4 py-3 rounded-xl bg-white border border-[#D9CEC2] text-sm font-mono focus:border-[#B95F2C] outline-none"
                  />
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setPinDialogInvite(null)}
                    className="flex-1 py-2.5 rounded-full border border-[#D9CEC2] text-xs uppercase font-medium text-[#766B60]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdatingPin}
                    className="flex-1 py-2.5 rounded-full bg-[#B95F2C] hover:bg-[#9F4D23] text-white text-xs uppercase font-medium disabled:opacity-50"
                  >
                    {isUpdatingPin ? 'Updating...' : 'Update PIN'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reusable In-App Confirmation Modal */}
      <AnimatePresence>
        {confirmDialog && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={confirmDialog.title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center p-6 bg-black/55 backdrop-blur-sm"
            onClick={() => setConfirmDialog(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-[#FAF7F2] border border-[#D9CEC2] rounded-2xl p-7 shadow-xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-serif text-[#29241F]">{confirmDialog.title}</h3>
              <p className="text-xs text-[#766B60] leading-relaxed">{confirmDialog.message}</p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmDialog(null)}
                  className="flex-1 py-2.5 rounded-full border border-[#D9CEC2] text-xs uppercase font-medium text-[#766B60]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = confirmDialog.onConfirm;
                    setConfirmDialog(null);
                    await action();
                  }}
                  className={`flex-1 py-2.5 rounded-full text-xs uppercase font-medium text-white ${
                    confirmDialog.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#B95F2C] hover:bg-[#9F4D23]'
                  }`}
                >
                  {confirmDialog.confirmLabel}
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
            role="dialog"
            aria-modal="true"
            aria-label="Create new event gallery"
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
                  <label htmlFor="event-title" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">
                    Event Title
                  </label>
                  <input
                    id="event-title"
                    type="text"
                    required
                    value={newEvent.name}
                    onChange={(e) => setNewEvent({ ...newEvent, name: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] focus:border-[#B95F2C] outline-none text-xs text-[#29241F]"
                    placeholder="e.g. Udaipur Palace Wedding 2026"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="event-date" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">
                    Date
                  </label>
                  <input
                    id="event-date"
                    type="date"
                    required
                    value={newEvent.date}
                    onChange={(e) => setNewEvent({ ...newEvent, date: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#D9CEC2] focus:border-[#B95F2C] outline-none text-xs text-[#29241F]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="event-notes" className="text-[10px] font-semibold uppercase tracking-wider text-[#766B60] block">
                    Notes
                  </label>
                  <textarea
                    id="event-notes"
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
    </main>
  );
}
