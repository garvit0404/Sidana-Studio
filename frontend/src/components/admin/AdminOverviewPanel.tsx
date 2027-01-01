'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  FolderOpen,
  Image as ImageIcon,
  Users,
  Key,
  HardDrive,
  Activity,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Cpu,
} from 'lucide-react';
import api from '@/lib/api';

interface OverviewData {
  events: { total: number; published: number; archived: number; deleted: number };
  photos: { total: number; queued: number; processing: number; completed: number; failed: number; totalBytes: number };
  users: { total: number; activeMemberships: number };
  invitations: { active: number; expiredOrRevoked: number };
  inquiries: number;
  storage: {
    originals: { bytes: number; files: number };
    thumbnails: { bytes: number; files: number };
    previews: { bytes: number; files: number };
    temp: { bytes: number; files: number };
    totalBytes: number;
  };
  health: {
    database: string;
    modelsLoaded: boolean;
    workerMode: string;
    workerPaused: boolean;
    memory: { rssMb: number; heapUsedMb: number };
    uptimeSeconds: number;
  };
  recentActivity: Array<{
    _id: string;
    action: string;
    targetType: string;
    targetId?: string;
    result: string;
    createdAt: string;
  }>;
}

const formatBytes = (bytes: number) => {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i > 1 ? 2 : 0)} ${sizes[i]}`;
};

export default function AdminOverviewPanel() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const res = await api.get('/admin/overview');
      setData(res.data);
    } catch {
      setError('Unable to load overview statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/admin/overview')
      .then((res) => { if (active) setData(res.data); })
      .catch(() => { if (active) setError('Unable to load overview statistics.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#C9A56C]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-2xl bg-red-950/55 border border-red-700/50 text-sm text-red-300">
        {error || 'No overview data available.'}
      </div>
    );
  }

  const statCards = [
    {
      label: 'Events',
      value: data.events.total,
      sub: `${data.events.published} published • ${data.events.archived} archived`,
      icon: FolderOpen,
    },
    {
      label: 'Photographs',
      value: data.photos.total,
      sub: `${data.photos.completed} indexed • ${data.photos.queued} queued`,
      icon: ImageIcon,
    },
    {
      label: 'Failed AI Jobs',
      value: data.photos.failed,
      sub: data.photos.processing > 0 ? `${data.photos.processing} processing` : 'Idle',
      icon: AlertTriangle,
      warn: data.photos.failed > 0,
    },
    {
      label: 'Users & Guests',
      value: data.users.total,
      sub: `${data.users.activeMemberships} active memberships`,
      icon: Users,
    },
    {
      label: 'Active Invites',
      value: data.invitations.active,
      sub: `${data.invitations.expiredOrRevoked} expired/revoked`,
      icon: Key,
    },
    {
      label: 'Storage Used',
      value: formatBytes(data.storage.totalBytes),
      sub: `${data.storage.originals.files} originals on disk`,
      icon: HardDrive,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7]">Studio Overview</h2>
          <p className="text-xs text-[#A99C8B]">Live database-backed metrics and system health</p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-4 py-2 rounded-full border border-[#3A3024] bg-[#100E0D] hover:bg-[#211A15] text-xs font-medium uppercase tracking-wider flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="p-5 rounded-2xl bg-[#1A1410] border border-[#3A3024] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A99C8B]">{c.label}</span>
                <Icon className={`w-4 h-4 ${c.warn ? 'text-red-300' : 'text-[#C9A56C]'}`} />
              </div>
              <div className={`text-2xl font-bold font-mono ${c.warn ? 'text-red-300' : 'text-[#F6EAD7]'}`}>
                {c.value}
              </div>
              <div className="text-[11px] text-[#A99C8B]">{c.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Health & Storage Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-6 rounded-2xl bg-[#16120F] border border-[#3A3024] space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F6EAD7]">
            <Cpu className="w-4 h-4 text-[#C9A56C]" />
            <span>Runtime Health</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[#100E0D] border border-[#3A3024]">
              <div className="text-[10px] text-[#A99C8B] uppercase">MongoDB</div>
              <div className="font-semibold flex items-center gap-1.5 mt-0.5 text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {data.health.database}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#100E0D] border border-[#3A3024]">
              <div className="text-[10px] text-[#A99C8B] uppercase">AI Models</div>
              <div className="font-semibold mt-0.5 text-[#F6EAD7]">
                {data.health.modelsLoaded ? 'Loaded' : 'Worker / Lazy'} ({data.health.workerMode})
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#100E0D] border border-[#3A3024]">
              <div className="text-[10px] text-[#A99C8B] uppercase">API Memory</div>
              <div className="font-mono font-semibold mt-0.5">
                {data.health.memory.rssMb} MB RSS
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#100E0D] border border-[#3A3024]">
              <div className="text-[10px] text-[#A99C8B] uppercase">Inquiries</div>
              <div className="font-mono font-semibold mt-0.5">{data.inquiries}</div>
            </div>
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-[#16120F] border border-[#3A3024] space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F6EAD7]">
            <Activity className="w-4 h-4 text-[#C9A56C]" />
            <span>Recent Admin Activity</span>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="text-xs text-[#A99C8B] py-4">No recorded activity yet.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {data.recentActivity.map((log) => (
                <div key={log._id} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[#100E0D] border border-[#3A3024]/70">
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-[#F6EAD7]">{log.action}</span>
                    <span className="text-[#A99C8B] ml-2 text-[11px]">{log.targetType}</span>
                  </div>
                  <span className="text-[10px] text-[#A99C8B] shrink-0">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
