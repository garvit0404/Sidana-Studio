'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Lock, Globe, Loader2 } from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

interface GalleryItem {
  _id: string;
  title: string;
  description?: string;
  visibility: 'private_event' | 'public_portfolio';
  isPublished: boolean;
  photos: Array<{ photo: string; order: number }>;
}

interface Props {
  eventId: string;
  eventName: string;
}

export default function GalleriesPanel({ eventId, eventName }: Props) {
  const [galleries, setGalleries] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const load = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/admin/events/${eventId}/galleries`);
      setGalleries(data.galleries || []);
    } catch {
      toast.error('Failed to load galleries');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (!eventId) return;
    let active = true;
    api.get(`/admin/events/${eventId}/galleries`)
      .then(({ data }) => { if (active) setGalleries(data.galleries || []); })
      .catch(() => { if (active) toast.error('Failed to load galleries'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eventId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.post(`/admin/events/${eventId}/galleries`, { title: title.trim(), description: description.trim() });
      setTitle('');
      setDescription('');
      toast.success('Private event gallery created');
      await load();
    } catch {
      toast.error('Could not create gallery');
    }
  };

  const togglePublish = async (g: GalleryItem) => {
    try {
      await api.patch(`/admin/galleries/${g._id}`, { isPublished: !g.isPublished });
      toast.success(g.isPublished ? 'Gallery unpublished' : 'Gallery published');
      await load();
    } catch {
      toast.error('Update failed');
    }
  };

  const handleDelete = async (g: GalleryItem) => {
    try {
      await api.delete(`/admin/galleries/${g._id}`);
      toast.success('Gallery removed');
      await load();
    } catch {
      toast.error('Delete failed');
    }
  };

  if (!eventId) {
    return (
      <div className="p-10 rounded-2xl bg-[#1A1410] border border-[#3A3024] text-center text-sm text-[#A99C8B]">
        Select an event first to manage its curated galleries.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7]">Gallery Management — {eventName}</h2>
        <p className="text-xs text-[#A99C8B]">
          Event galleries always default to <strong>private_event</strong>. Public portfolio publishing requires explicit client consent.
        </p>
      </div>

      <form onSubmit={handleCreate} className="p-5 rounded-2xl bg-[#1A1410] border border-[#3A3024] grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          type="text"
          required
          placeholder="Gallery title (e.g. Royal Sangeet Highlights)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none"
        />
        <input
          type="text"
          placeholder="Optional description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none"
        />
        <button type="submit" className="px-5 py-2.5 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-xs font-medium uppercase tracking-wider flex items-center justify-center gap-1.5">
          <Plus className="w-4 h-4" /> Create Private Gallery
        </button>
      </form>

      {loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#C9A56C]" /></div>
      ) : galleries.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#16120F] border border-dashed border-[#3A3024] text-center text-xs text-[#A99C8B]">
          No curated galleries created for this event yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {galleries.map((g) => (
            <div key={g._id} className="p-5 rounded-2xl bg-[#16120F] border border-[#3A3024] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-[#F6EAD7]">{g.title}</h3>
                  {g.description && <p className="text-xs text-[#A99C8B] mt-0.5">{g.description}</p>}
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase font-semibold flex items-center gap-1 ${
                  g.visibility === 'public_portfolio' ? 'bg-amber-950/55 text-amber-300 border border-amber-700/50' : 'bg-[#1A1410] text-[#A99C8B] border border-[#3A3024]'
                }`}>
                  {g.visibility === 'public_portfolio' ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                  {g.visibility === 'public_portfolio' ? 'Public' : 'Private'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#3A3024]/60 text-xs">
                <span className="text-[#A99C8B]">{g.photos?.length || 0} curated photos</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => void togglePublish(g)} className="px-3 py-1 rounded-full border border-[#3A3024] bg-[#100E0D] text-[11px]">
                    {g.isPublished ? 'Unpublish' : 'Publish'}
                  </button>
                  <button type="button" onClick={() => void handleDelete(g)} className="p-1.5 rounded-full bg-red-950/55 text-red-300">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
