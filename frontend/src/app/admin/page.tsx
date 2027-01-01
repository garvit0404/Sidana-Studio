'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { businessInfo } from '@/config/business';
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
  AlertTriangle,
  Globe,
  Clock,
  Sparkles,
  RefreshCw,
  FolderUp,
  Key,
  Copy,
  Check,
  Share2,
  Shield,
  LogOut,
  Archive,
  UserX,
  Eye,
  EyeOff,
  LayoutDashboard,
  FolderOpen,
  Users,
  Cpu,
  ScrollText,
  Settings,
  Menu,
} from 'lucide-react';
import api from '@/lib/api';
import { buildInvitationUrl, getAlternatePublicInviteUrl } from '@/lib/invitationUrl';
import toast from 'react-hot-toast';
import AdminOverviewPanel from '@/components/admin/AdminOverviewPanel';
import FoldersPanel, { type FolderRow } from '@/components/admin/FoldersPanel';
import PhotoLibraryPanel from '@/components/admin/PhotoLibraryPanel';
import UsersPanel from '@/components/admin/UsersPanel';
import GalleriesPanel from '@/components/admin/GalleriesPanel';
import {
  AiProcessingPanel,
  DatabaseStoragePanel,
  ActivityLogsPanel,
  SettingsPanel,
} from '@/components/admin/AiAndOpsPanels';

type AdminTab =
  | 'overview'
  | 'events'
  | 'photos'
  | 'galleries'
  | 'invitations'
  | 'users'
  | 'ai'
  | 'database'
  | 'logs'
  | 'settings';

const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'events', label: 'Events & Folders', icon: FolderOpen },
  { id: 'photos', label: 'Photo Library', icon: ImageIcon },
  { id: 'galleries', label: 'Galleries', icon: Sparkles },
  { id: 'invitations', label: 'Invitations', icon: Key },
  { id: 'users', label: 'Users & Guests', icon: Users },
  { id: 'ai', label: 'AI Processing', icon: Cpu },
  { id: 'database', label: 'Database & Storage', icon: Database },
  { id: 'logs', label: 'Activity Logs', icon: ScrollText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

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
  createdAt: string;
}

interface MembershipItem {
  _id: string;
  user?: { _id: string; name?: string };
  role: string;
  status: string;
  verifiedAt: string;
}

interface EventData {
  _id: string;
  name: string;
  date: string;
  description?: string;
  photoCount: number;
  processedCount: number;
  status: 'draft' | 'processing' | 'ready' | 'published' | 'archived' | 'deleted';
  isPublished?: boolean;
}

interface FileUploadItem {
  id: string;
  file: File;
  name: string;
  size: number;
  uploadId?: string;
  folderId?: string;
  status: 'pending' | 'uploading' | 'assembling' | 'completed' | 'failed' | 'paused' | 'duplicate';
  progress: number;
  error?: string;
  chunkSize: number;
  totalChunks: number;
  chunksUploaded: number;
}

interface IngestionStatus {
  event: { id: string; name: string; status: string; isPublished: boolean; publishedAt?: string };
  counts: { total: number; queued: number; processing: number; completed: number; failed: number };
  progress: { uploadProgress: number; processingProgress: number };
  canPublish: boolean;
  failedPhotos: Array<{ _id: string; filename: string; processingError: string; processingAttempts: number; updatedAt: string }>;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface EventDeletePreview {
  eventId: string;
  name: string;
  requiredConfirmText: string;
  impact: { folders: number; photos: number; estimatedBytes: number; memberships: number; invitations: number; galleries: number };
}

const CHUNK_SIZE = 5 * 1024 * 1024;
const MAX_CONCURRENT_UPLOADS = 2;

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState<AdminTab>('events');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [events, setEvents] = useState<EventData[]>([]);
  const [showTrashEvents, setShowTrashEvents] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [showAdminKey, setShowAdminKey] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [newEvent, setNewEvent] = useState({ name: '', date: '', description: '' });
  const [editingEvent, setEditingEvent] = useState<{ id: string; name: string; date: string; description: string } | null>(null);
  const [deleteEventPreview, setDeleteEventPreview] = useState<EventDeletePreview | null>(null);
  const [deleteEventConfirmText, setDeleteEventConfirmText] = useState('');

  const [selectedEventId, setSelectedEventId] = useState('');
  const [selectedEventStatus, setSelectedEventStatus] = useState<IngestionStatus | null>(null);
  const [eventFolders, setEventFolders] = useState<FolderRow[]>([]);
  const [selectedUploadFolderId, setSelectedUploadFolderId] = useState('');

  // Upload queue
  const [uploadQueue, setUploadQueue] = useState<FileUploadItem[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [uploadSpeed, setUploadSpeed] = useState<number>(0);
  const [estimatedTimeRemaining, setEstimatedTimeRemaining] = useState('');

  // Modals
  const [showFailedModal, setShowFailedModal] = useState(false);
  const [pinDialogInvite, setPinDialogInvite] = useState<InvitationItem | null>(null);
  const [customPinInput, setCustomPinInput] = useState('');
  const [isUpdatingPin, setIsUpdatingPin] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // Invitations state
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
  const [generatedPublicLink, setGeneratedPublicLink] = useState('');
  const [generatedPin, setGeneratedPin] = useState('');
  const [generatedLabel, setGeneratedLabel] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPublicLink, setCopiedPublicLink] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);

  const [isReconciling, setIsReconciling] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);

  const isPausedRef = useRef(false);
  const inFlightIdsRef = useRef<Set<string>>(new Set());

  const selectedEvent = events.find((e) => e._id === selectedEventId) || null;

  const updatePaused = useCallback((value: boolean) => {
    isPausedRef.current = value;
    setIsPaused(value);
  }, []);

  const fetchEvents = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/events', {
        params: showTrashEvents ? { includeDeleted: 'true' } : undefined,
      });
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
  }, [showTrashEvents]);

  const fetchEventIngestionStatus = useCallback(async (eventId: string) => {
    if (!eventId) return;
    try {
      const { data } = await api.get(`/admin/events/${eventId}/ingestion-status`);
      setSelectedEventStatus(data);
    } catch {}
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

  // Verify admin session strictly before rendering console
  useEffect(() => {
    let active = true;
    const verify = async () => {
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
    verify();
    return () => { active = false; };
  }, [fetchEvents]);

  // Visibility-aware polling (15s events, 5s status)
  useEffect(() => {
    if (!isAdminLoggedIn) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchEvents();
    }, 15000);
    return () => clearInterval(interval);
  }, [isAdminLoggedIn, fetchEvents]);

  useEffect(() => {
    if (!isAdminLoggedIn || !selectedEventId) return;
    let active = true;
    const loadStatus = async () => {
      try {
        const { data } = await api.get(`/admin/events/${selectedEventId}/ingestion-status`);
        if (active) setSelectedEventStatus(data);
      } catch {}
    };
    void loadStatus();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void loadStatus();
    }, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [isAdminLoggedIn, selectedEventId]);

  useEffect(() => {
    if (!isAdminLoggedIn || activeTab !== 'invitations' || !selectedEventId) return;
    let active = true;
    Promise.all([
      api.get(`/admin/events/${selectedEventId}/invitations`),
      api.get(`/admin/events/${selectedEventId}/memberships`),
    ])
      .then(([invRes, memRes]) => {
        if (!active) return;
        setInvitations(invRes.data.invitations || []);
        setMemberships(memRes.data.memberships || []);
      })
      .catch(() => {
        if (active) toast.error('Failed to load invitations or memberships');
      });
    return () => { active = false; };
  }, [isAdminLoggedIn, activeTab, selectedEventId]);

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
    try { await api.post('/auth/logout'); } catch {}
    setIsAdminLoggedIn(false);
    setEvents([]);
    setSelectedEventId('');
    setSelectedEventStatus(null);
    setUploadQueue([]);
    setGeneratedLink('');
    setGeneratedPublicLink('');
    setGeneratedPin('');
    toast.success('Signed out');
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/admin/create-event', newEvent);
      toast.success('Event initialized');
      setIsCreating(false);
      setNewEvent({ name: '', date: '', description: '' });
      await fetchEvents();
      if (data?._id) setSelectedEventId(data._id);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Creation failed');
    }
  };

  const handleUpdateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;
    try {
      await api.patch(`/admin/events/${editingEvent.id}`, {
        name: editingEvent.name,
        date: editingEvent.date,
        description: editingEvent.description,
      });
      toast.success('Event updated (invitation URLs & photos preserved)');
      setEditingEvent(null);
      await fetchEvents();
      await fetchEventIngestionStatus(editingEvent.id);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Update failed');
    }
  };

  const openDeleteEventModal = async () => {
    if (!selectedEventId) return;
    try {
      const { data } = await api.post(`/admin/events/${selectedEventId}/delete-preview`);
      setDeleteEventPreview(data);
      setDeleteEventConfirmText('');
    } catch {
      toast.error('Failed to load delete impact preview');
    }
  };

  const handleDeleteEvent = async (permanent: boolean) => {
    if (!deleteEventPreview) return;
    try {
      await api.delete(`/admin/events/${deleteEventPreview.eventId}${permanent ? '?permanent=true' : ''}`, {
        data: permanent ? { confirmText: deleteEventConfirmText.trim() } : undefined,
      });
      toast.success(permanent ? 'Event permanently deleted' : 'Event moved to trash');
      setDeleteEventPreview(null);
      setSelectedEventId('');
      setSelectedEventStatus(null);
      await fetchEvents();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Delete failed');
    }
  };

  const handleRestoreEvent = async () => {
    if (!selectedEventId) return;
    try {
      await api.patch(`/admin/events/${selectedEventId}/restore`);
      toast.success('Event restored to draft');
      await fetchEvents();
      await fetchEventIngestionStatus(selectedEventId);
    } catch {
      toast.error('Restore failed');
    }
  };

  const handleArchiveEvent = () => {
    if (!selectedEventId || !selectedEventStatus) return;
    setConfirmDialog({
      title: 'Archive Event Gallery',
      message: `Archive "${selectedEventStatus.event.name}"? Guest access is disabled until re-published.`,
      confirmLabel: 'Archive Event',
      danger: true,
      onConfirm: async () => {
        setIsArchiving(true);
        try {
          await api.patch(`/admin/events/${selectedEventId}/archive`);
          toast.success('Event archived');
          await fetchEventIngestionStatus(selectedEventId);
          await fetchEvents();
        } catch {
          toast.error('Archive failed');
        } finally {
          setIsArchiving(false);
        }
      },
    });
  };

  const handlePublishOrUnpublish = async () => {
    if (!selectedEventId || !selectedEventStatus) return;
    setIsPublishing(true);
    try {
      const endpoint = selectedEventStatus.event.isPublished ? 'unpublish' : 'publish';
      await api.patch(`/admin/events/${selectedEventId}/${endpoint}`);
      toast.success(endpoint === 'publish' ? 'Event published!' : 'Event unpublished');
      await fetchEventIngestionStatus(selectedEventId);
      await fetchEvents();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Action failed');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleReconcile = async () => {
    if (!selectedEventId) return;
    setIsReconciling(true);
    try {
      await api.post(`/admin/events/${selectedEventId}/reconcile`);
      toast.success('Database counts reconciled');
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
      toast.success(`Enqueued ${data.retriedCount || 0} failed photo(s)`);
      await fetchEventIngestionStatus(selectedEventId);
      await fetchEvents();
    } catch {
      toast.error('Retry failed');
    } finally {
      setIsRetrying(false);
    }
  };

  // Resumable upload queue
  const handleFileSelect = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const existingKeys = new Set(uploadQueue.map((i) => `${i.name}:${i.size}:${i.file.lastModified}`));
    const newItems: FileUploadItem[] = [];
    Array.from(files).forEach((file) => {
      const key = `${file.name}:${file.size}:${file.lastModified}`;
      if (existingKeys.has(key)) return;
      existingKeys.add(key);
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
      newItems.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        size: file.size,
        folderId: selectedUploadFolderId || undefined,
        status: 'pending',
        progress: 0,
        chunkSize: CHUNK_SIZE,
        totalChunks: totalChunks === 0 ? 1 : totalChunks,
        chunksUploaded: 0,
      });
    });
    if (newItems.length > 0) {
      setUploadQueue((prev) => [...prev, ...newItems]);
      toast.success(`${newItems.length} photo(s) queued`);
    }
  };

  const uploadSingleFile = useCallback(async (item: FileUploadItem, eventId: string) => {
    try {
      setUploadQueue((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: 'uploading', error: undefined } : i)));
      let uploadId = item.uploadId;
      let receivedChunks: number[] = [];

      if (uploadId) {
        try {
          const s = await api.get(`/admin/events/${eventId}/uploads/${uploadId}/status`);
          receivedChunks = Array.isArray(s.data.receivedChunks) ? [...s.data.receivedChunks] : [];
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
          folderId: item.folderId || undefined,
        });
        if (initRes.data.duplicate) {
          setUploadQueue((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: 'duplicate', progress: 100 } : i)));
          return;
        }
        uploadId = initRes.data.uploadId;
        receivedChunks = Array.isArray(initRes.data.receivedChunks) ? [...initRes.data.receivedChunks] : [];
      }

      const receivedSet = new Set(receivedChunks);
      for (let idx = 0; idx < item.totalChunks; idx++) {
        if (isPausedRef.current) {
          setUploadQueue((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: 'paused', uploadId } : i)));
          return;
        }
        if (receivedSet.has(idx)) continue;
        const start = idx * item.chunkSize;
        const end = Math.min(start + item.chunkSize, item.size);
        const t0 = Date.now();
        await api.patch(`/admin/events/${eventId}/uploads/${uploadId}/chunk`, item.file.slice(start, end), {
          headers: { 'Content-Type': 'application/octet-stream', 'X-Chunk-Index': String(idx) },
        });
        const dt = (Date.now() - t0) / 1000;
        if (dt > 0) setUploadSpeed((prev) => (prev > 0 ? prev * 0.6 + ((end - start) / dt) * 0.4 : (end - start) / dt));
        receivedSet.add(idx);
        setUploadQueue((prev) =>
          prev.map((i) =>
            i.id === item.id ? { ...i, uploadId, chunksUploaded: receivedSet.size, progress: Math.round((receivedSet.size / item.totalChunks) * 100) } : i
          )
        );
      }

      setUploadQueue((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: 'assembling', progress: 99, uploadId } : i)));
      const doneRes = await api.post(`/admin/events/${eventId}/uploads/${uploadId}/complete`);
      setUploadQueue((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: doneRes.data.duplicate ? 'duplicate' : 'completed', progress: 100 } : i))
      );
      void fetchEventIngestionStatus(eventId);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Upload failed';
      setUploadQueue((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: 'failed', error: msg } : i)));
    } finally {
      inFlightIdsRef.current.delete(item.id);
    }
  }, [fetchEventIngestionStatus]);

  useEffect(() => {
    if (!isAdminLoggedIn || isPaused || !selectedEventId) return;
    const pending = uploadQueue.filter((i) => i.status === 'pending' && !inFlightIdsRef.current.has(i.id));
    const slots = MAX_CONCURRENT_UPLOADS - inFlightIdsRef.current.size;
    if (slots > 0 && pending.length > 0) {
      pending.slice(0, slots).forEach((item) => {
        inFlightIdsRef.current.add(item.id);
        void uploadSingleFile(item, selectedEventId);
      });
    }
  }, [uploadQueue, isPaused, isAdminLoggedIn, selectedEventId, uploadSingleFile]);

  useEffect(() => {
    const remaining = uploadQueue
      .filter((i) => i.status === 'pending' || i.status === 'uploading')
      .reduce((s, i) => s + Math.max(0, i.size - i.chunksUploaded * i.chunkSize), 0);
    const frame = requestAnimationFrame(() => {
      if (uploadSpeed > 0 && remaining > 0) {
        const sec = Math.round(remaining / uploadSpeed);
        setEstimatedTimeRemaining(sec < 60 ? `~${sec}s remaining` : `~${Math.floor(sec / 60)}m ${sec % 60}s remaining`);
      } else {
        setEstimatedTimeRemaining('');
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [uploadQueue, uploadSpeed]);

  // Invitations actions
  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId) return;
    const trimmedPin = newInvite.pin.trim();
    if (trimmedPin && (trimmedPin.length < 6 || trimmedPin.length > 16)) {
      toast.error('Custom PIN must be 6–16 characters');
      return;
    }
    setIsGeneratingInvite(true);
    try {
      const maxUses = newInvite.maxUses.trim() === '' ? null : Math.max(1, parseInt(newInvite.maxUses, 10) || 1);
      const { data } = await api.post(`/admin/events/${selectedEventId}/invitations`, {
        guestName: newInvite.guestName.trim() || undefined,
        role: newInvite.role,
        maxUses,
        expiresInDays: newInvite.expiresInDays,
        pin: trimmedPin || undefined,
        alphanumericPin: newInvite.alphanumericPin,
      });
      const serverUrl = data.inviteUrl || data.invitation?.inviteUrl || '';
      const inviteCode = data.invitation?.code || '';
      const inviteToken = data.rawToken || data.invitation?.token || '';
      setGeneratedLink(buildInvitationUrl({ code: inviteCode, token: inviteToken, serverInviteUrl: serverUrl }));
      setGeneratedPublicLink(getAlternatePublicInviteUrl({ code: inviteCode, token: inviteToken, serverInviteUrl: serverUrl }));
      setGeneratedPin(data.rawPin || data.invitation?.pin || '');
      setGeneratedLabel(`New invitation ${inviteCode} — copy now (shown once)`);
      toast.success('Invitation generated');
      await fetchInvitationsAndMemberships(selectedEventId);
      setNewInvite({ guestName: '', role: 'guest', maxUses: '1', expiresInDays: 30, pin: '', alphanumericPin: false });
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Generation failed');
    } finally {
      setIsGeneratingInvite(false);
    }
  };

  const handleSubmitChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinDialogInvite) return;
    setIsUpdatingPin(true);
    try {
      const { data } = await api.patch(`/admin/invitations/${pinDialogInvite._id}/pin`, { pin: customPinInput.trim() || undefined });
      setGeneratedLink('');
      setGeneratedPublicLink('');
      setGeneratedPin(data.pin || data.rawPin || '');
      setGeneratedLabel(`Updated PIN for ${pinDialogInvite.code} — copy now`);
      setPinDialogInvite(null);
      setCustomPinInput('');
      toast.success('PIN updated');
      if (selectedEventId) await fetchInvitationsAndMemberships(selectedEventId);
    } catch {
      toast.error('Failed to update PIN');
    } finally {
      setIsUpdatingPin(false);
    }
  };

  const uploadedCount = uploadQueue.filter((i) => i.status === 'completed' || i.status === 'duplicate').length;
  const failedUploadCount = uploadQueue.filter((i) => i.status === 'failed').length;
  const overallPct = uploadQueue.length > 0 ? Math.round((uploadedCount / uploadQueue.length) * 100) : 0;

  if (checkingAuth) {
    return (
      <main className="min-h-screen bg-[#100E0D] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#C9A56C]" />
          <p className="text-xs uppercase tracking-widest text-[#A99C8B] font-sans">Verifying admin session...</p>
        </div>
      </main>
    );
  }

  if (!isAdminLoggedIn) {
    return (
      <main className="min-h-screen bg-[#100E0D] text-[#F6EAD7] flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-[#16120F] border border-[#3A3024] rounded-2xl p-8 sm:p-10 shadow-xl space-y-6">
          <div className="text-center space-y-2">
            <Link href="/" className="inline-block mb-2">
              <span className="font-serif text-xl font-semibold tracking-wider text-[#F6EAD7]">{businessInfo.name.toUpperCase()}</span>
            </Link>
            <div className="w-12 h-12 rounded-full bg-[#1A1410] border border-[#3A3024] flex items-center justify-center mx-auto text-[#C9A56C]">
              <Shield className="w-6 h-6" />
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl text-[#F6EAD7]">Studio Admin Access</h1>
            <p className="text-xs text-[#A99C8B]">Enter your studio master key to manage events, folders, guests, and AI processing.</p>
          </div>
          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-secret-key" className="text-[10px] font-semibold uppercase tracking-wider text-[#A99C8B] block mb-1.5">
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
                  className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#100E0D] border border-[#3A3024] text-sm font-mono outline-none focus:border-[#C9A56C]"
                />
                <button type="button" onClick={() => setShowAdminKey((v) => !v)} aria-label="Toggle key visibility" className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#A99C8B]">
                  {showAdminKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {loginError && <p role="alert" className="text-xs text-red-300 bg-red-950/55 border border-red-700/50 rounded-lg px-3.5 py-2.5">{loginError}</p>}
            <button type="submit" disabled={isLoggingIn || !adminKey.trim()} className="w-full py-3.5 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-xs font-medium uppercase tracking-wider disabled:opacity-50 flex items-center justify-center gap-2">
              {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Sign In as Administrator'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#100E0D] text-[#F6EAD7] font-sans flex flex-col">
      {/* Sticky Top Header */}
      <header className="border-b border-[#3A3024] h-16 flex items-center bg-[#100E0D]/95 backdrop-blur-md sticky top-0 z-40 px-4 sm:px-6 justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label="Toggle admin menu"
            className="lg:hidden w-10 h-10 rounded-full border border-[#3A3024] bg-[#16120F] flex items-center justify-center"
          >
            <Menu className="w-4 h-4" />
          </button>
          <Link href="/" className="shrink-0">
            <span className="font-serif text-lg font-semibold tracking-wider text-[#F6EAD7]">{businessInfo.name.toUpperCase()}</span>
          </Link>
          <span className="hidden sm:inline text-[#3A3024]">|</span>
          <span className="hidden sm:inline text-[11px] font-semibold uppercase tracking-widest text-[#C9A56C]">
            Studio Console
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {events.length > 0 && (
            <select
              aria-label="Active event"
              value={selectedEventId}
              onChange={(e) => {
                setSelectedEventId(e.target.value);
                setSelectedUploadFolderId('');
              }}
              className="hidden sm:block max-w-[200px] px-3 py-1.5 rounded-full bg-[#1A1410] border border-[#3A3024] text-xs font-medium outline-none"
            >
              <option value="">Select event…</option>
              {events.map((e) => (
                <option key={e._id} value={e._id}>{e.name}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] px-4 py-2 rounded-full text-xs font-medium uppercase tracking-wider flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> <span className="hidden sm:inline">New Event</span>
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            aria-label="Sign out"
            className="w-10 h-10 rounded-full bg-[#1A1410] border border-[#3A3024] hover:bg-[#211A15] flex items-center justify-center text-[#A99C8B]"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex flex-1 max-w-[1600px] w-full mx-auto">
        {/* Sidebar Navigation (desktop sticky + mobile drawer) */}
        <aside
          className={`${
            mobileNavOpen ? 'fixed inset-y-0 left-0 z-50 w-64 shadow-2xl pt-20' : 'hidden'
          } lg:block lg:static lg:w-60 lg:pt-6 shrink-0 bg-[#100E0D] border-r border-[#3A3024] p-4 space-y-1`}
        >
          {mobileNavOpen && (
            <button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close menu" className="absolute top-4 right-4 p-2 rounded-full border border-[#3A3024] lg:hidden">
              <X className="w-4 h-4" />
            </button>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all ${
                  active
                    ? 'bg-[#C9A56C] text-[#16100B] shadow-sm'
                    : 'text-[#F6EAD7] hover:bg-[#1A1410]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </aside>
        {mobileNavOpen && <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={() => setMobileNavOpen(false)} />}

        {/* Main Panel Content */}
        <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6 pb-20">
          {activeTab === 'overview' && <AdminOverviewPanel />}
          {activeTab === 'users' && <UsersPanel />}
          {activeTab === 'ai' && <AiProcessingPanel />}
          {activeTab === 'database' && <DatabaseStoragePanel />}
          {activeTab === 'logs' && <ActivityLogsPanel />}
          {activeTab === 'settings' && <SettingsPanel />}

          {activeTab === 'photos' && (
            <PhotoLibraryPanel
              eventId={selectedEventId}
              eventName={selectedEvent?.name || 'Event'}
              onChanged={() => {
                void fetchEvents();
                if (selectedEventId) void fetchEventIngestionStatus(selectedEventId);
              }}
            />
          )}

          {activeTab === 'galleries' && (
            <GalleriesPanel eventId={selectedEventId} eventName={selectedEvent?.name || 'Event'} />
          )}

          {activeTab === 'events' && (
            <div className="space-y-6">
              {/* Event Cards + Live Monitor + Folder Manager + Uploader */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7] flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-[#C9A56C]" /> Event Galleries
                </h2>
                <label className="flex items-center gap-2 text-xs text-[#A99C8B] cursor-pointer">
                  <input type="checkbox" checked={showTrashEvents} onChange={(e) => setShowTrashEvents(e.target.checked)} className="accent-[#C9A56C]" />
                  Show Trashed Events
                </label>
              </div>

              {events.length === 0 ? (
                <div className="p-12 rounded-2xl border border-dashed border-[#3A3024] text-center bg-[#1A1410]">
                  <Database className="w-9 h-9 text-[#A99C8B]/40 mx-auto mb-3" />
                  <p className="text-sm text-[#A99C8B]">No events yet. Click &ldquo;New Event&rdquo; to begin.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {events.map((event) => {
                    const isSelected = selectedEventId === event._id;
                    return (
                      <button
                        type="button"
                        key={event._id}
                        onClick={() => {
                          setSelectedEventId(event._id);
                          setSelectedUploadFolderId('');
                        }}
                        className={`text-left p-5 rounded-2xl bg-[#1A1410] border transition-all ${
                          isSelected ? 'border-[#C9A56C] ring-1 ring-[#C9A56C] shadow-md' : 'border-[#3A3024] hover:border-[#A99C8B]'
                        } ${event.status === 'deleted' ? 'opacity-65' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <h3 className="font-serif text-lg font-semibold truncate">{event.name}</h3>
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase shrink-0 ${
                            event.status === 'deleted' ? 'bg-red-950/75 text-red-300' : event.status === 'archived' ? 'bg-neutral-200 text-neutral-700' : event.isPublished ? 'bg-emerald-950/55 text-emerald-300' : 'bg-amber-950/55 text-amber-300'
                          }`}>
                            {event.status === 'deleted' ? 'Trash' : event.isPublished ? 'Published' : event.status}
                          </span>
                        </div>
                        <div className="space-y-1.5 mb-3">
                          <div className="flex justify-between text-[10px] uppercase text-[#A99C8B]">
                            <span>Indexed</span>
                            <span className="font-mono text-[#F6EAD7]">{event.processedCount} / {event.photoCount}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#100E0D] border border-[#3A3024] overflow-hidden">
                            <div style={{ width: `${(event.processedCount / (event.photoCount || 1)) * 100}%` }} className="h-full bg-[#C9A56C]" />
                          </div>
                        </div>
                        <div className="text-[11px] text-[#A99C8B] flex justify-between">
                          <span>{new Date(event.date).toLocaleDateString()}</span>
                          <span className="font-semibold text-[#C9A56C]">{isSelected ? 'Selected' : 'Select'}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedEventStatus && (
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                  <div className="xl:col-span-2 space-y-6">
                    {/* Ingestion status strip */}
                    <div className="p-5 rounded-2xl bg-[#1A1410] border border-[#3A3024] space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-serif text-xl font-semibold">{selectedEventStatus.event.name}</h3>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={handleReconcile} disabled={isReconciling} className="px-3 py-1.5 rounded-full border border-[#3A3024] bg-[#100E0D] text-[11px] flex items-center gap-1">
                            <RefreshCw className={`w-3 h-3 ${isReconciling ? 'animate-spin' : ''}`} /> Reconcile
                          </button>
                          {selectedEventStatus.counts.failed > 0 && (
                            <>
                              <button type="button" onClick={() => setShowFailedModal(true)} className="px-3 py-1.5 rounded-full bg-red-950/55 border border-red-700/50 text-red-300 text-[11px]">
                                Failed ({selectedEventStatus.counts.failed})
                              </button>
                              <button type="button" onClick={handleRetryFailedProcessing} disabled={isRetrying} className="px-3 py-1.5 rounded-full bg-[#C9A56C]/15 text-[#C9A56C] text-[11px]">
                                Retry AI
                              </button>
                            </>
                          )}
                          {selectedEventStatus.event.status !== 'archived' && selectedEventStatus.event.status !== 'deleted' && (
                            <button type="button" onClick={handleArchiveEvent} disabled={isArchiving} className="px-3 py-1.5 rounded-full border border-[#3A3024] bg-[#100E0D] text-[11px] flex items-center gap-1">
                              <Archive className="w-3 h-3" /> Archive
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handlePublishOrUnpublish()}
                            disabled={isPublishing || (!selectedEventStatus.event.isPublished && !selectedEventStatus.canPublish)}
                            className="px-4 py-1.5 rounded-full bg-[#C9A56C] text-[#16100B] text-[11px] font-medium flex items-center gap-1 disabled:opacity-45"
                          >
                            <Globe className="w-3 h-3" /> {selectedEventStatus.event.isPublished ? 'Unpublish' : 'Publish'}
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                        {[
                          { label: 'Total', v: selectedEventStatus.counts.total },
                          { label: 'Queued', v: selectedEventStatus.counts.queued },
                          { label: 'Processing', v: selectedEventStatus.counts.processing },
                          { label: 'Indexed', v: selectedEventStatus.counts.completed },
                          { label: 'Failed', v: selectedEventStatus.counts.failed },
                        ].map((s) => (
                          <div key={s.label} className="p-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024]">
                            <div className="text-[10px] uppercase text-[#A99C8B]">{s.label}</div>
                            <div className="text-lg font-mono font-bold">{s.v}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Function Folders */}
                    <FoldersPanel
                      eventId={selectedEventId}
                      eventName={selectedEventStatus.event.name}
                      eventStatus={selectedEventStatus.event.status}
                      selectedUploadFolderId={selectedUploadFolderId}
                      onSelectUploadFolder={setSelectedUploadFolderId}
                      onFoldersChanged={setEventFolders}
                      onRenameEvent={() => {
                        if (!selectedEvent) return;
                        setEditingEvent({
                          id: selectedEvent._id,
                          name: selectedEvent.name,
                          date: selectedEvent.date ? new Date(selectedEvent.date).toISOString().slice(0, 10) : '',
                          description: selectedEvent.description || '',
                        });
                      }}
                      onDeleteEvent={() => void openDeleteEventModal()}
                      onRestoreEvent={() => void handleRestoreEvent()}
                    />
                  </div>

                  {/* Resumable Uploader */}
                  <div className="p-6 rounded-2xl bg-[#1A1410] border border-[#3A3024] space-y-4 h-fit">
                    <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2">
                      <Upload className="w-4 h-4 text-[#C9A56C]" /> Resumable Upload Pipeline
                    </h3>
                    <div>
                      <label htmlFor="upload-folder-select" className="text-[10px] font-semibold uppercase text-[#A99C8B] block mb-1">
                        Destination Folder
                      </label>
                      <select
                        id="upload-folder-select"
                        value={selectedUploadFolderId}
                        onChange={(e) => setSelectedUploadFolderId(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none"
                      >
                        <option value="">Root (Unfiled)</option>
                        {eventFolders.filter((f) => f.status === 'active').map((f) => (
                          <option key={f._id} value={f._id}>{f.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="relative cursor-pointer aspect-video rounded-xl border-2 border-dashed border-[#3A3024] hover:border-[#C9A56C] flex flex-col items-center justify-center bg-[#100E0D]">
                      <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => handleFileSelect(e.target.files)} className="absolute inset-0 opacity-0 cursor-pointer" />
                      <FolderUp className="w-8 h-8 text-[#A99C8B] mb-1.5" />
                      <span className="text-[11px] font-semibold uppercase">Drop or select photos</span>
                      <span className="text-[10px] text-[#A99C8B] font-mono">5MB chunks • SHA-256 dedup</span>
                    </div>
                    {uploadQueue.length > 0 && (
                      <div className="p-4 rounded-xl bg-[#100E0D] border border-[#3A3024] space-y-3 text-xs">
                        <div className="flex justify-between font-semibold">
                          <span>Progress</span><span className="font-mono text-[#C9A56C]">{overallPct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-[#1A1410] overflow-hidden">
                          <div style={{ width: `${overallPct}%` }} className="h-full bg-[#C9A56C]" />
                        </div>
                        <div className="flex justify-between text-[10px] text-[#A99C8B]">
                          <span>Done: {uploadedCount}/{uploadQueue.length}</span>
                          <span>Failed: {failedUploadCount}</span>
                        </div>
                        {estimatedTimeRemaining && (
                          <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#A99C8B]">
                            <Clock className="w-3 h-3 text-[#C9A56C]" /> {estimatedTimeRemaining}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <button type="button" onClick={() => { updatePaused(!isPaused); if (isPaused) setUploadQueue((p) => p.map((i) => (i.status === 'paused' ? { ...i, status: 'pending' } : i))); }} className="flex-1 py-1.5 rounded-lg border border-[#3A3024] text-[10px] uppercase font-semibold flex items-center justify-center gap-1">
                            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />} {isPaused ? 'Resume' : 'Pause'}
                          </button>
                          <button type="button" onClick={() => setUploadQueue((p) => p.filter((i) => i.status !== 'completed' && i.status !== 'duplicate'))} className="px-3 py-1.5 rounded-lg border border-[#3A3024] text-[10px] uppercase">
                            Clear
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'invitations' && (
            <div className="space-y-6">
              {!selectedEventId ? (
                <div className="p-10 rounded-2xl bg-[#1A1410] border border-[#3A3024] text-center text-sm text-[#A99C8B]">
                  Select an event first to manage invitations &amp; guest access.
                </div>
              ) : (
                <>
                  <div className="p-6 rounded-2xl bg-[#1A1410] border border-[#3A3024] space-y-4">
                    <h2 className="font-serif text-2xl font-semibold">Invitations — {selectedEvent?.name}</h2>
                    <form onSubmit={handleCreateInvitation} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <input type="text" placeholder="Guest / Group label" value={newInvite.guestName} onChange={(e) => setNewInvite({ ...newInvite, guestName: e.target.value })} className="px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs" />
                      <select value={newInvite.role} onChange={(e) => setNewInvite({ ...newInvite, role: e.target.value })} className="px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs">
                        <option value="guest">Guest</option>
                        <option value="vip">VIP</option>
                        <option value="family">Family</option>
                      </select>
                      <input type="number" min={1} max={1000} placeholder="Max uses (blank=unlimited)" value={newInvite.maxUses} onChange={(e) => setNewInvite({ ...newInvite, maxUses: e.target.value })} className="px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs font-mono" />
                      <input type="number" min={1} max={365} value={newInvite.expiresInDays} onChange={(e) => setNewInvite({ ...newInvite, expiresInDays: Number(e.target.value) || 30 })} className="px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs font-mono" />
                      <input type="text" maxLength={16} placeholder="Custom PIN (optional)" value={newInvite.pin} onChange={(e) => setNewInvite({ ...newInvite, pin: e.target.value })} className="px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs font-mono" />
                      <button type="submit" disabled={isGeneratingInvite} className="py-2.5 rounded-full bg-[#C9A56C] text-[#16100B] text-xs font-medium uppercase tracking-wider flex items-center justify-center gap-1.5">
                        {isGeneratingInvite ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Generate Link
                      </button>
                    </form>
                    {(generatedLink || generatedPin) && (
                      <div className="p-4 rounded-xl bg-[#100E0D] border border-[#C9A56C]/40 space-y-2 text-xs">
                        <div className="font-semibold text-[#C9A56C] uppercase text-[10px]">{generatedLabel}</div>
                        {generatedLink && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono break-all text-[#C9A56C] flex-1 min-w-[180px]">{generatedLink}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(generatedLink);
                                      setCopiedLink(true);
                                      setTimeout(() => setCopiedLink(false), 2000);
                                    } catch {
                                      toast.error('Copy failed — select link manually');
                                    }
                                  }}
                                  className="px-3 py-1 rounded-full bg-[#C9A56C] text-[#16100B] flex items-center gap-1"
                                >
                                  {copiedLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} Copy URL
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const shareUrl = generatedPublicLink || generatedLink;
                                    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                                      try {
                                        await navigator.share({
                                          title: `${selectedEvent?.name || businessInfo.name} — Private Gallery`,
                                          text: generatedPin
                                            ? `Open your private gallery link and enter PIN: ${generatedPin}`
                                            : 'Open your private gallery link',
                                          url: shareUrl,
                                        });
                                        return;
                                      } catch (err) {
                                        if ((err as { name?: string })?.name === 'AbortError') return;
                                      }
                                    }
                                    try {
                                      await navigator.clipboard.writeText(shareUrl);
                                      toast.success('Share link copied');
                                    } catch {
                                      toast.error('Copy failed — select link manually');
                                    }
                                  }}
                                  className="px-3 py-1 rounded-full border border-[#3A3024] bg-[#16120F] flex items-center gap-1"
                                >
                                  <Share2 className="w-3 h-3" /> Share
                                </button>
                              </div>
                            </div>
                            {generatedPublicLink && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-dashed border-[#3A3024] text-[11px] text-[#A99C8B]">
                                <span className="font-mono break-all flex-1 min-w-[180px]">Public URL: {generatedPublicLink}</span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(generatedPublicLink);
                                      setCopiedPublicLink(true);
                                      setTimeout(() => setCopiedPublicLink(false), 2000);
                                    } catch {
                                      toast.error('Copy failed — select link manually');
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-full border border-[#3A3024] bg-[#16120F] text-[#F6EAD7] shrink-0 flex items-center gap-1"
                                >
                                  {copiedPublicLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} Copy Public
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                        {generatedPin && (
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#3A3024]">
                            <span className="font-mono text-lg font-bold tracking-widest">{generatedPin}</span>
                            <button type="button" onClick={() => { navigator.clipboard.writeText(generatedPin); setCopiedPin(true); setTimeout(() => setCopiedPin(false), 2000); }} className="px-3 py-1 rounded-full border border-[#3A3024] bg-[#16120F] shrink-0 flex items-center gap-1">
                              {copiedPin ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} Copy PIN
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {isLoadingInvites ? (
                    <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#C9A56C]" /></div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider">Invitations ({invitations.length})</h3>
                        {invitations.map((inv) => (
                          <div key={inv._id} className="p-3.5 rounded-xl bg-[#16120F] border border-[#3A3024] flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div>
                              <span className="font-mono font-bold text-[#C9A56C]">{inv.code}</span> {inv.guestName && `(${inv.guestName})`}
                              <div className="text-[11px] text-[#A99C8B]">Used {inv.usedCount}/{inv.maxUses ?? '∞'} • Exp {new Date(inv.expiresAt).toLocaleDateString()}</div>
                            </div>
                            {!inv.revoked ? (
                              <div className="flex gap-1.5">
                                <button type="button" onClick={() => { setPinDialogInvite(inv); setCustomPinInput(''); }} className="px-2.5 py-1 rounded-full border border-[#3A3024] text-[10px] uppercase">PIN</button>
                                <button type="button" onClick={() => setConfirmDialog({ title: 'Regenerate Link', message: `Regenerate URL for ${inv.code}? Old link stops working.`, confirmLabel: 'Regenerate', danger: true, onConfirm: async () => { const r = await api.patch(`/admin/invitations/${inv._id}/regenerate`); const serverUrl = r.data.inviteUrl || ''; const code = r.data.code || inv.code; const token = r.data.token || ''; setGeneratedLink(buildInvitationUrl({ code, token, serverInviteUrl: serverUrl })); setGeneratedPublicLink(getAlternatePublicInviteUrl({ code, token, serverInviteUrl: serverUrl })); setGeneratedPin(''); setGeneratedLabel(`Regenerated ${code}`); await fetchInvitationsAndMemberships(selectedEventId); } })} className="px-2.5 py-1 rounded-full border border-[#3A3024] text-[10px] uppercase">Regen</button>
                                <button type="button" onClick={() => setConfirmDialog({ title: 'Revoke Invitation', message: `Revoke ${inv.code}?`, confirmLabel: 'Revoke', danger: true, onConfirm: async () => { await api.patch(`/admin/invitations/${inv._id}/revoke`); await fetchInvitationsAndMemberships(selectedEventId); } })} className="px-2.5 py-1 rounded-full bg-red-950/55 text-red-300 text-[10px] uppercase">Revoke</button>
                              </div>
                            ) : <span className="text-[10px] font-bold text-red-300 uppercase">Revoked</span>}
                          </div>
                        ))}
                      </div>
                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider">Enrolled Guests ({memberships.length})</h3>
                        {memberships.map((m) => (
                          <div key={m._id} className="p-3.5 rounded-xl bg-[#16120F] border border-[#3A3024] flex items-center justify-between text-xs">
                            <div>
                              <div className="font-semibold">{m.user?.name || 'Guest'}</div>
                              <div className="text-[10px] text-[#A99C8B]">{m.role} • {m.status}</div>
                            </div>
                            {m.status === 'active' && (
                              <button type="button" onClick={() => setConfirmDialog({ title: 'Revoke Access', message: `Revoke access for ${m.user?.name || 'Guest'}?`, confirmLabel: 'Revoke', danger: true, onConfirm: async () => { await api.patch(`/admin/memberships/${m._id}/revoke`); await fetchInvitationsAndMemberships(selectedEventId); } })} className="p-1.5 rounded-full bg-red-950/55 text-red-300" aria-label="Revoke access">
                                <UserX className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Create Event Modal */}
      <AnimatePresence>
        {isCreating && (
          <motion.div role="dialog" aria-modal="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setIsCreating(false)}>
            <form onSubmit={handleCreateEvent} className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-7 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
              <h2 className="font-serif text-2xl">New Event Gallery</h2>
              <input type="text" required placeholder="Event title" value={newEvent.name} onChange={(e) => setNewEvent({ ...newEvent, name: e.target.value })} className="w-full px-4 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs" />
              <input type="date" required value={newEvent.date} onChange={(e) => setNewEvent({ ...newEvent, date: e.target.value })} className="w-full px-4 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs" />
              <textarea rows={3} placeholder="Notes" value={newEvent.description} onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })} className="w-full px-4 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs resize-none" />
              <div className="flex gap-2">
                <button type="button" onClick={() => setIsCreating(false)} className="flex-1 py-2.5 rounded-full border border-[#3A3024] text-xs">Cancel</button>
                <button type="submit" className="flex-1 py-2.5 rounded-full bg-[#C9A56C] text-[#16100B] text-xs font-medium">Create</button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rename / Edit Event Modal */}
      {editingEvent && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setEditingEvent(null)}>
          <form onSubmit={handleUpdateEvent} className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-7 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-serif text-2xl">Rename / Edit Event</h2>
            <input type="text" required value={editingEvent.name} onChange={(e) => setEditingEvent({ ...editingEvent, name: e.target.value })} className="w-full px-4 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs" />
            <input type="date" required value={editingEvent.date} onChange={(e) => setEditingEvent({ ...editingEvent, date: e.target.value })} className="w-full px-4 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs" />
            <textarea rows={3} value={editingEvent.description} onChange={(e) => setEditingEvent({ ...editingEvent, description: e.target.value })} className="w-full px-4 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs resize-none" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditingEvent(null)} className="flex-1 py-2.5 rounded-full border border-[#3A3024] text-xs">Cancel</button>
              <button type="submit" className="flex-1 py-2.5 rounded-full bg-[#C9A56C] text-[#16100B] text-xs font-medium">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Delete Event Modal with Impact Preview & Typed Confirm */}
      {deleteEventPreview && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setDeleteEventPreview(null)}>
          <div className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-7 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-serif text-2xl text-red-300 flex items-center gap-2"><AlertTriangle className="w-5 h-5" /> Delete &ldquo;{deleteEventPreview.name}&rdquo;</h3>
            <div className="p-3.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs grid grid-cols-2 gap-1.5">
              <span>Folders: <strong>{deleteEventPreview.impact.folders}</strong></span>
              <span>Photos: <strong>{deleteEventPreview.impact.photos}</strong></span>
              <span>Memberships: <strong>{deleteEventPreview.impact.memberships}</strong></span>
              <span>Invitations: <strong>{deleteEventPreview.impact.invitations}</strong></span>
            </div>
            <button type="button" onClick={() => void handleDeleteEvent(false)} className="w-full py-2.5 rounded-full bg-amber-600 text-white text-xs font-medium uppercase">
              Move to Trash (Recoverable, Revokes Access)
            </button>
            <div className="pt-3 border-t border-[#3A3024] space-y-2">
              <input type="text" placeholder={`Type ${deleteEventPreview.requiredConfirmText}`} value={deleteEventConfirmText} onChange={(e) => setDeleteEventConfirmText(e.target.value)} className="w-full px-3.5 py-2 rounded-xl bg-[#16120F] border border-red-600/50 text-xs font-mono" />
              <button
                type="button"
                disabled={deleteEventConfirmText.trim() !== deleteEventPreview.requiredConfirmText}
                onClick={() => void handleDeleteEvent(true)}
                className="w-full py-2.5 rounded-full bg-red-600 text-white text-xs font-medium uppercase disabled:opacity-40"
              >
                Permanently Delete Everything
              </button>
            </div>
            <button type="button" onClick={() => setDeleteEventPreview(null)} className="w-full py-2 rounded-full border border-[#3A3024] text-xs">Cancel</button>
          </div>
        </div>
      )}

      {/* Failed Diagnostics Modal */}
      {showFailedModal && selectedEventStatus && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setShowFailedModal(false)}>
          <div className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-6 max-w-xl w-full max-h-[80vh] overflow-y-auto space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-serif text-xl text-red-300">Failed AI Photos ({selectedEventStatus.counts.failed})</h3>
            {selectedEventStatus.failedPhotos.map((p) => (
              <div key={p._id} className="p-3 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs">
                <div className="font-mono font-medium">{p.filename}</div>
                <div className="text-red-300">{p.processingError}</div>
              </div>
            ))}
            <button type="button" onClick={() => setShowFailedModal(false)} className="w-full py-2 rounded-full border border-[#3A3024] text-xs">Close</button>
          </div>
        </div>
      )}

      {/* Change PIN Modal */}
      {pinDialogInvite && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setPinDialogInvite(null)}>
          <form onSubmit={handleSubmitChangePin} className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-serif text-xl">Change PIN — {pinDialogInvite.code}</h3>
            <input type="text" maxLength={16} placeholder="Blank = auto-generate" value={customPinInput} onChange={(e) => setCustomPinInput(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs font-mono" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setPinDialogInvite(null)} className="flex-1 py-2 rounded-full border border-[#3A3024] text-xs">Cancel</button>
              <button type="submit" disabled={isUpdatingPin} className="flex-1 py-2 rounded-full bg-[#C9A56C] text-[#16100B] text-xs font-medium">Update PIN</button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Dialog */}
      {confirmDialog && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setConfirmDialog(null)}>
          <div className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-serif text-xl">{confirmDialog.title}</h3>
            <p className="text-xs text-[#A99C8B]">{confirmDialog.message}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmDialog(null)} className="flex-1 py-2 rounded-full border border-[#3A3024] text-xs">Cancel</button>
              <button type="button" onClick={async () => { const fn = confirmDialog.onConfirm; setConfirmDialog(null); await fn(); }} className={`flex-1 py-2 rounded-[6px] text-xs font-medium ${confirmDialog.danger ? 'bg-red-600 text-white' : 'bg-[#C9A56C] text-[#16100B]'}`}>
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
