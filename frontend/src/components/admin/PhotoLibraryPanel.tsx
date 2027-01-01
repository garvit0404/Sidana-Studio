'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Trash2,
  RotateCcw,
  FolderInput,
  Download,
  RefreshCw,
  Edit3,
  Loader2,
  ChevronLeft,
  ChevronRight,
  X,
  CheckSquare,
  Square,
} from 'lucide-react';
import api, { getApiBaseUrl } from '@/lib/api';
import toast from 'react-hot-toast';

interface FolderOption {
  _id: string;
  name: string;
}

interface PhotoRow {
  _id: string;
  event: string;
  folderId: string | null;
  folderName: string | null;
  displayName: string;
  facesCount: number;
  status: string;
  processingError: string | null;
  size: number;
  isDeleted: boolean;
  thumbnailUrl: string;
  previewUrl: string;
  originalUrl: string;
}

interface Props {
  eventId: string;
  eventName: string;
  onChanged?: () => void;
}

const resolveUrl = (url: string) => {
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const origin = base.endsWith('/api') ? base.slice(0, -4) : base;
  return `${origin}${url.startsWith('/') ? url : `/${url}`}`;
};

export default function PhotoLibraryPanel({ eventId, eventName, onChanged }: Props) {
  const [photos, setPhotos] = useState<PhotoRow[]>([]);
  const [folders, setFolders] = useState<FolderOption[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [folderFilter, setFolderFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [loading, setLoading] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [moveTargetFolder, setMoveTargetFolder] = useState('');
  const [confirmPermanent, setConfirmPermanent] = useState('');
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<PhotoRow | null>(null);
  const [renamePhoto, setRenamePhoto] = useState<PhotoRow | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const loadPhotos = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/admin/events/${eventId}/photos`, {
        params: {
          page,
          limit: 24,
          folderId: folderFilter || undefined,
          status: statusFilter || undefined,
          search: search.trim() || undefined,
          includeDeleted: includeDeleted ? 'true' : 'false',
        },
      });
      setPhotos(data.photos || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
      setSelectedIds(new Set());
    } catch {
      toast.error('Failed to load photo library');
    } finally {
      setLoading(false);
    }
  }, [eventId, page, folderFilter, statusFilter, search, includeDeleted]);

  useEffect(() => {
    if (!eventId) return;
    let active = true;
    api.get(`/admin/events/${eventId}/folders`)
      .then(({ data }) => { if (active) setFolders(data.folders || []); })
      .catch(() => {});
    return () => { active = false; };
  }, [eventId]);

  useEffect(() => {
    if (!eventId) return;
    let active = true;
    api.get(`/admin/events/${eventId}/photos`, {
      params: {
        page,
        limit: 24,
        folderId: folderFilter || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        includeDeleted: includeDeleted ? 'true' : 'false',
      },
    })
      .then(({ data }) => {
        if (!active) return;
        setPhotos(data.photos || []);
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
        setSelectedIds(new Set());
      })
      .catch(() => { if (active) toast.error('Failed to load photo library'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eventId, page, folderFilter, statusFilter, search, includeDeleted]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === photos.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(photos.map((p) => p._id)));
  };

  const runBulkAction = async (action: string, extra: Record<string, unknown> = {}) => {
    if (selectedIds.size === 0) return;
    try {
      const { data } = await api.post(`/admin/events/${eventId}/photos/bulk-action`, {
        action,
        photoIds: Array.from(selectedIds),
        ...extra,
      });
      toast.success(data.message || 'Bulk action completed');
      setShowBulkDeleteModal(false);
      setConfirmPermanent('');
      await loadPhotos();
      onChanged?.();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Bulk action failed');
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamePhoto || !renameValue.trim()) return;
    try {
      await api.patch(`/admin/events/${eventId}/photos/${renamePhoto._id}`, {
        displayName: renameValue.trim(),
      });
      toast.success('Display filename updated');
      setRenamePhoto(null);
      await loadPhotos();
    } catch {
      toast.error('Rename failed');
    }
  };

  if (!eventId) {
    return (
      <div className="p-10 rounded-2xl bg-[#1A1410] border border-[#3A3024] text-center text-sm text-[#A99C8B]">
        Select an event in Events &amp; Folders to manage its photo library.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7]">Photo Library — {eventName}</h2>
          <p className="text-xs text-[#A99C8B]">{total} photo{total === 1 ? '' : 's'} matching current filters</p>
        </div>
        <button
          type="button"
          onClick={() => void loadPhotos()}
          className="px-4 py-2 rounded-full border border-[#3A3024] bg-[#100E0D] text-xs uppercase font-medium flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-2xl bg-[#1A1410] border border-[#3A3024] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-[#A99C8B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search display filename..."
            value={search}
            onChange={(e) => { setPage(1); setSearch(e.target.value); }}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none focus:border-[#C9A56C]"
          />
        </div>
        <select
          value={folderFilter}
          onChange={(e) => { setPage(1); setFolderFilter(e.target.value); }}
          className="px-3 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none"
        >
          <option value="">All Folders</option>
          <option value="unfiled">Unfiled (Root)</option>
          {folders.map((f) => (
            <option key={f._id} value={f._id}>{f.name}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}
          className="px-3 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none"
        >
          <option value="">All AI States</option>
          <option value="completed">Indexed</option>
          <option value="queued">Queued</option>
          <option value="processing">Processing</option>
          <option value="failed">Failed</option>
        </select>
        <label className="flex items-center gap-2 text-xs text-[#F6EAD7] cursor-pointer">
          <input
            type="checkbox"
            checked={includeDeleted}
            onChange={(e) => { setPage(1); setIncludeDeleted(e.target.checked); }}
            className="accent-[#C9A56C]"
          />
          Show Trash
        </label>
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="p-3.5 rounded-xl bg-[#16120F] border border-[#C9A56C]/40 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-semibold text-[#C9A56C]">{selectedIds.size} selected</span>
          <select
            value={moveTargetFolder}
            onChange={(e) => setMoveTargetFolder(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-[#3A3024] bg-[#100E0D]"
          >
            <option value="">Root (Unfiled)</option>
            {folders.map((f) => (
              <option key={f._id} value={f._id}>{f.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void runBulkAction('move_folder', { folderId: moveTargetFolder || null })}
            className="px-3 py-1.5 rounded-lg bg-[#100E0D] border border-[#3A3024] hover:bg-[#211A15] flex items-center gap-1"
          >
            <FolderInput className="w-3.5 h-3.5" /> Move
          </button>
          <button
            type="button"
            onClick={() => void runBulkAction('reindex')}
            className="px-3 py-1.5 rounded-lg bg-[#100E0D] border border-[#3A3024] hover:bg-[#211A15] flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Re-index
          </button>
          {includeDeleted ? (
            <button
              type="button"
              onClick={() => void runBulkAction('restore')}
              className="px-3 py-1.5 rounded-lg bg-emerald-950/55 border border-emerald-700/50 text-emerald-300 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restore
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runBulkAction('soft_delete')}
              className="px-3 py-1.5 rounded-lg bg-amber-950/55 border border-amber-700/50 text-amber-300 flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> Trash
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowBulkDeleteModal(true)}
            className="px-3 py-1.5 rounded-lg bg-red-950/55 border border-red-700/50 text-red-300 flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Forever
          </button>
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#C9A56C]" /></div>
      ) : photos.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#1A1410] border border-dashed border-[#3A3024] text-center text-xs text-[#A99C8B]">
          No photographs found for this filter.
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-xs text-[#A99C8B]">
            <button type="button" onClick={toggleSelectAll} className="flex items-center gap-1.5 hover:text-[#F6EAD7]">
              {selectedIds.size === photos.length ? <CheckSquare className="w-4 h-4 text-[#C9A56C]" /> : <Square className="w-4 h-4" />}
              <span>{selectedIds.size === photos.length ? 'Deselect page' : 'Select page'}</span>
            </button>
            <span>Page {page} of {totalPages}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
            {photos.map((p) => {
              const checked = selectedIds.has(p._id);
              return (
                <div
                  key={p._id}
                  className={`rounded-xl border overflow-hidden bg-[#16120F] transition-all ${
                    checked ? 'border-[#C9A56C] ring-2 ring-[#C9A56C]/30' : 'border-[#3A3024]'
                  } ${p.isDeleted ? 'opacity-60' : ''}`}
                >
                  <div className="relative aspect-square bg-[#211A15]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveUrl(p.thumbnailUrl)}
                      alt={p.displayName}
                      loading="lazy"
                      onClick={() => setPreviewPhoto(p)}
                      className="w-full h-full object-cover cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => toggleSelect(p._id)}
                      aria-label={`Select ${p.displayName}`}
                      className="absolute top-1.5 left-1.5 w-6 h-6 rounded bg-black/55 text-white flex items-center justify-center"
                    >
                      {checked ? <CheckSquare className="w-4 h-4 text-[#100E0D]" /> : <Square className="w-4 h-4" />}
                    </button>
                    <span className={`absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                      p.status === 'completed' ? 'bg-emerald-700/90 text-white' : p.status === 'failed' ? 'bg-red-600/90 text-white' : 'bg-amber-600/90 text-white'
                    }`}>
                      {p.status}
                    </span>
                  </div>
                  <div className="p-2 space-y-1">
                    <div className="text-[11px] font-medium truncate text-[#F6EAD7]" title={p.displayName}>
                      {p.displayName}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#A99C8B]">
                      <span className="truncate">{p.folderName || 'Root'}</span>
                      <span>{p.facesCount} face{p.facesCount === 1 ? '' : 's'}</span>
                    </div>
                    <div className="flex items-center justify-end gap-1 pt-1 border-t border-[#3A3024]/60">
                      <button
                        type="button"
                        aria-label="Rename photo"
                        onClick={() => { setRenamePhoto(p); setRenameValue(p.displayName); }}
                        className="p-1 text-[#A99C8B] hover:text-[#F6EAD7]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={resolveUrl(p.originalUrl)}
                        aria-label="Download original"
                        className="p-1 text-[#A99C8B] hover:text-[#C9A56C]"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-full border border-[#3A3024] bg-[#100E0D] disabled:opacity-40 text-xs flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <span className="text-xs font-mono text-[#A99C8B]">{page} / {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-full border border-[#3A3024] bg-[#100E0D] disabled:opacity-40 text-xs flex items-center gap-1"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      )}

      {/* Preview Modal */}
      {previewPhoto && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" onClick={() => setPreviewPhoto(null)}>
          <div className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-label="Close preview" onClick={() => setPreviewPhoto(null)} className="absolute -top-2 right-0 p-2 rounded-full bg-white/15 text-white">
              <X className="w-5 h-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={resolveUrl(previewPhoto.previewUrl)} alt={previewPhoto.displayName} className="max-h-[75vh] object-contain rounded-xl" />
            <div className="text-white text-xs flex items-center gap-4">
              <span>{previewPhoto.displayName}</span>
              <a href={resolveUrl(previewPhoto.originalUrl)} className="px-4 py-2 rounded-full bg-[#C9A56C] text-[#16100B] flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" /> Original Master
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renamePhoto && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setRenamePhoto(null)}>
          <form onSubmit={handleRenameSubmit} className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-serif text-xl text-[#F6EAD7]">Rename Display Filename</h3>
            <input
              type="text"
              required
              maxLength={180}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs outline-none focus:border-[#C9A56C]"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setRenamePhoto(null)} className="flex-1 py-2 rounded-full border border-[#3A3024] text-xs">Cancel</button>
              <button type="submit" className="flex-1 py-2 rounded-full bg-[#C9A56C] text-[#16100B] text-xs font-medium">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Typed Permanent Bulk Delete Modal */}
      {showBulkDeleteModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setShowBulkDeleteModal(false)}>
          <div className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-serif text-xl text-red-300">Permanently Delete {selectedIds.size} Photo(s)?</h3>
            <p className="text-xs text-[#A99C8B]">
              This removes database records, face descriptors, and unshared physical files. Type <strong>DELETE</strong> to confirm.
            </p>
            <input
              type="text"
              value={confirmPermanent}
              onChange={(e) => setConfirmPermanent(e.target.value)}
              placeholder="Type DELETE"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#16120F] border border-red-600/50 text-xs font-mono outline-none"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowBulkDeleteModal(false)} className="flex-1 py-2 rounded-full border border-[#3A3024] text-xs">Cancel</button>
              <button
                type="button"
                disabled={confirmPermanent.trim() !== 'DELETE'}
                onClick={() => void runBulkAction('permanent_delete', { confirmText: confirmPermanent.trim() })}
                className="flex-1 py-2 rounded-full bg-red-600 text-white text-xs font-medium disabled:opacity-40"
              >
                Delete Forever
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
