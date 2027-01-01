'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  FolderPlus,
  FolderOpen,
  Edit3,
  Trash2,
  RotateCcw,
  Archive,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

export interface FolderRow {
  _id: string;
  name: string;
  description?: string;
  status: 'active' | 'archived' | 'deleted';
  photoCount: number;
  storageBytes: number;
}

interface Props {
  eventId: string;
  eventName: string;
  selectedUploadFolderId: string;
  onSelectUploadFolder: (id: string) => void;
  onRenameEvent: () => void;
  onDeleteEvent: () => void;
  onRestoreEvent?: () => void;
  eventStatus: string;
  onFoldersChanged?: (folders: FolderRow[]) => void;
}

const formatBytes = (b: number) => {
  if (!b) return '0 B';
  const mb = b / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(b / 1024)} KB`;
};

const QUICK_FOLDERS = ['Haldi', 'Mehendi', 'Sangeet', 'Wedding', 'Reception'];

export default function FoldersPanel({
  eventId,
  eventName,
  selectedUploadFolderId,
  onSelectUploadFolder,
  onRenameEvent,
  onDeleteEvent,
  onRestoreEvent,
  eventStatus,
  onFoldersChanged,
}: Props) {
  const [folders, setFolders] = useState<FolderRow[]>([]);
  const [unfiled, setUnfiled] = useState({ count: 0, bytes: 0 });
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(false);

  const [renamingFolder, setRenamingFolder] = useState<FolderRow | null>(null);
  const [renameText, setRenameText] = useState('');

  const [deletingFolder, setDeletingFolder] = useState<FolderRow | null>(null);
  const [deleteMode, setDeleteMode] = useState<'empty_only' | 'move_to_root' | 'soft_delete_photos' | 'permanent_delete'>('move_to_root');
  const [confirmText, setConfirmText] = useState('');

  const loadFolders = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/admin/events/${eventId}/folders`, {
        params: { includeDeleted: includeDeleted ? 'true' : 'false' },
      });
      const list = data.folders || [];
      setFolders(list);
      setUnfiled(data.unfiled || { count: 0, bytes: 0 });
      onFoldersChanged?.(list);
    } catch {
      toast.error('Failed to load folders');
    } finally {
      setLoading(false);
    }
  }, [eventId, includeDeleted, onFoldersChanged]);

  useEffect(() => {
    if (!eventId) return;
    let active = true;
    api.get(`/admin/events/${eventId}/folders`, { params: { includeDeleted: includeDeleted ? 'true' : 'false' } })
      .then(({ data }) => {
        if (!active) return;
        const list = data.folders || [];
        setFolders(list);
        setUnfiled(data.unfiled || { count: 0, bytes: 0 });
        onFoldersChanged?.(list);
      })
      .catch(() => { if (active) toast.error('Failed to load folders'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eventId, includeDeleted, onFoldersChanged]);

  const createFolder = async (name: string, description = '') => {
    if (!name.trim()) return;
    try {
      await api.post(`/admin/events/${eventId}/folders`, { name: name.trim(), description: description.trim() });
      toast.success(`Folder "${name.trim()}" created`);
      setNewName('');
      setNewDesc('');
      await loadFolders();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to create folder');
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFolder || !renameText.trim()) return;
    try {
      await api.patch(`/admin/events/${eventId}/folders/${renamingFolder._id}`, { name: renameText.trim() });
      toast.success('Folder renamed (all photo references preserved)');
      setRenamingFolder(null);
      await loadFolders();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Rename failed');
    }
  };

  const toggleArchive = async (f: FolderRow) => {
    const nextStatus = f.status === 'archived' || f.status === 'deleted' ? 'active' : 'archived';
    try {
      await api.patch(`/admin/events/${eventId}/folders/${f._id}`, { status: nextStatus });
      toast.success(nextStatus === 'active' ? 'Folder restored' : 'Folder archived');
      await loadFolders();
    } catch {
      toast.error('Failed to update folder status');
    }
  };

  const confirmDeleteFolder = async () => {
    if (!deletingFolder) return;
    const mode = deletingFolder.photoCount === 0 && deleteMode === 'empty_only' ? 'empty_only' : deleteMode;
    try {
      await api.delete(`/admin/events/${eventId}/folders/${deletingFolder._id}?mode=${mode}`, {
        data: mode === 'permanent_delete' ? { confirmText: confirmText.trim() } : undefined,
      });
      toast.success('Folder deleted safely');
      if (selectedUploadFolderId === deletingFolder._id) onSelectUploadFolder('');
      setDeletingFolder(null);
      setConfirmText('');
      await loadFolders();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Delete failed');
    }
  };

  if (!eventId) return null;

  return (
    <div className="p-6 rounded-2xl bg-[#16120F] border border-[#3A3024] space-y-5">
      {/* Event rename / safe delete controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#3A3024]">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#C9A56C]">Event &amp; Function Folders</span>
          <h3 className="font-serif text-xl font-semibold text-[#F6EAD7]">{eventName}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onRenameEvent} className="px-3.5 py-1.5 rounded-full border border-[#3A3024] bg-[#100E0D] hover:bg-[#211A15] text-xs font-medium flex items-center gap-1.5">
            <Edit3 className="w-3.5 h-3.5" /> Rename / Edit Event
          </button>
          {eventStatus === 'deleted' && onRestoreEvent ? (
            <button type="button" onClick={onRestoreEvent} className="px-3.5 py-1.5 rounded-full bg-emerald-950/55 border border-emerald-700/50 text-emerald-300 text-xs font-medium flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" /> Restore Event
            </button>
          ) : (
            <button type="button" onClick={onDeleteEvent} className="px-3.5 py-1.5 rounded-full bg-red-950/55 border border-red-700/50 text-red-300 text-xs font-medium flex items-center gap-1.5">
              <Trash2 className="w-3.5 h-3.5" /> Delete Event
            </button>
          )}
        </div>
      </div>

      {/* Create folder */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void createFolder(newName, newDesc);
        }}
        className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
      >
        <input
          type="text"
          required
          placeholder="New function folder (e.g. Haldi)"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none focus:border-[#C9A56C]"
        />
        <input
          type="text"
          placeholder="Optional note"
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none"
        />
        <button type="submit" className="px-4 py-2 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-xs font-medium uppercase tracking-wider flex items-center justify-center gap-1.5">
          <FolderPlus className="w-4 h-4" /> Add Folder
        </button>
      </form>

      {/* Quick preset chips */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-[#A99C8B]">Quick create:</span>
        {QUICK_FOLDERS.filter((name) => !folders.some((f) => f.name.toLowerCase() === name.toLowerCase())).map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => void createFolder(name)}
            className="px-2.5 py-1 rounded-full bg-[#1A1410] border border-[#3A3024] hover:border-[#C9A56C] text-[#F6EAD7]"
          >
            + {name}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1.5 text-[#A99C8B] cursor-pointer">
          <input type="checkbox" checked={includeDeleted} onChange={(e) => setIncludeDeleted(e.target.checked)} className="accent-[#C9A56C]" />
          Show Trash
        </label>
      </div>

      {/* Folder list */}
      {loading ? (
        <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#C9A56C]" /></div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => onSelectUploadFolder('')}
            className={`text-left p-4 rounded-xl border transition-all ${
              selectedUploadFolderId === '' ? 'bg-[#1A1410] border-[#C9A56C]' : 'bg-[#100E0D] border-[#3A3024]'
            }`}
          >
            <div className="flex items-center gap-2 font-medium text-sm text-[#F6EAD7]">
              <FolderOpen className="w-4 h-4 text-[#C9A56C]" /> Root (Unfiled)
            </div>
            <div className="text-[11px] text-[#A99C8B] mt-1">{unfiled.count} photos • {formatBytes(unfiled.bytes)}</div>
          </button>

          {folders.map((f) => (
            <div
              key={f._id}
              onClick={() => f.status === 'active' && onSelectUploadFolder(f._id)}
              className={`p-4 rounded-xl border transition-all cursor-pointer space-y-2 ${
                selectedUploadFolderId === f._id ? 'bg-[#1A1410] border-[#C9A56C]' : 'bg-[#100E0D] border-[#3A3024]'
              } ${f.status === 'deleted' ? 'opacity-60' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-sm text-[#F6EAD7] truncate">{f.name}</span>
                {f.status !== 'active' && (
                  <span className="text-[9px] uppercase font-bold px-2 py-0.5 rounded-full bg-neutral-200 text-neutral-700">{f.status}</span>
                )}
              </div>
              <div className="text-[11px] text-[#A99C8B]">{f.photoCount} photos • {formatBytes(f.storageBytes)}</div>
              <div className="flex items-center gap-1.5 pt-2 border-t border-[#3A3024]/60" onClick={(e) => e.stopPropagation()}>
                {f.status !== 'deleted' && (
                  <button type="button" onClick={() => { setRenamingFolder(f); setRenameText(f.name); }} className="p-1.5 rounded-lg border border-[#3A3024] bg-[#16120F] hover:bg-[#211A15]" title="Rename folder">
                    <Edit3 className="w-3 h-3" />
                  </button>
                )}
                <button type="button" onClick={() => void toggleArchive(f)} className="p-1.5 rounded-lg border border-[#3A3024] bg-[#16120F] hover:bg-[#211A15]" title={f.status === 'active' ? 'Archive folder' : 'Restore folder'}>
                  {f.status === 'active' ? <Archive className="w-3 h-3" /> : <RotateCcw className="w-3 h-3 text-emerald-300" />}
                </button>
                {f.status !== 'deleted' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingFolder(f);
                      setDeleteMode(f.photoCount === 0 ? 'empty_only' : 'move_to_root');
                      setConfirmText('');
                    }}
                    className="p-1.5 rounded-lg border border-red-700/50 bg-red-950/55 text-red-300 ml-auto"
                    title="Delete folder"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Rename Folder Modal */}
      {renamingFolder && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setRenamingFolder(null)}>
          <form onSubmit={handleRenameSubmit} className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-serif text-xl text-[#F6EAD7]">Rename Folder</h3>
            <p className="text-xs text-[#A99C8B]">Renaming only updates the display name — storage paths and photo links stay intact.</p>
            <input type="text" required maxLength={80} value={renameText} onChange={(e) => setRenameText(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-[#16120F] border border-[#3A3024] text-xs outline-none focus:border-[#C9A56C]" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setRenamingFolder(null)} className="flex-1 py-2 rounded-full border border-[#3A3024] text-xs">Cancel</button>
              <button type="submit" className="flex-1 py-2 rounded-full bg-[#C9A56C] text-[#16100B] text-xs font-medium">Rename</button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Folder Delete Modal */}
      {deletingFolder && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setDeletingFolder(null)}>
          <div className="bg-[#100E0D] border border-[#3A3024] rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-serif text-xl text-[#F6EAD7] flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-300" />
              Delete Folder &ldquo;{deletingFolder.name}&rdquo;
            </h3>
            <p className="text-xs text-[#A99C8B]">
              Contains <strong>{deletingFolder.photoCount}</strong> active photo(s).
            </p>
            {deletingFolder.photoCount > 0 && (
              <div className="space-y-2 text-xs">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input type="radio" checked={deleteMode === 'move_to_root'} onChange={() => setDeleteMode('move_to_root')} className="mt-0.5 accent-[#C9A56C]" />
                  <span>Move photos safely to Root (Unfiled) and trash folder</span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input type="radio" checked={deleteMode === 'soft_delete_photos'} onChange={() => setDeleteMode('soft_delete_photos')} className="mt-0.5 accent-[#C9A56C]" />
                  <span>Move folder and its photos to Trash (recoverable)</span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer text-red-300">
                  <input type="radio" checked={deleteMode === 'permanent_delete'} onChange={() => setDeleteMode('permanent_delete')} className="mt-0.5 accent-red-600" />
                  <span>Permanently delete folder &amp; all contained photos</span>
                </label>
                {deleteMode === 'permanent_delete' && (
                  <input
                    type="text"
                    placeholder={`Type DELETE ${deletingFolder.name}`}
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#16120F] border border-red-600/50 text-xs font-mono"
                  />
                )}
              </div>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => setDeletingFolder(null)} className="flex-1 py-2 rounded-full border border-[#3A3024] text-xs">Cancel</button>
              <button
                type="button"
                disabled={deleteMode === 'permanent_delete' && confirmText.trim() !== `DELETE ${deletingFolder.name}`}
                onClick={() => void confirmDeleteFolder()}
                className="flex-1 py-2 rounded-full bg-red-600 text-white text-xs font-medium disabled:opacity-40"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
