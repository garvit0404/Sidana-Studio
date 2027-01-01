'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  Pause,
  Play,
  RefreshCw,
  Database,
  HardDrive,
  Loader2,
  Trash2,
  ShieldCheck,
  Save,
  ScrollText,
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

const fmtBytes = (b?: number | null) => {
  if (!b) return '0 B';
  const k = 1024;
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(b) / Math.log(k));
  return `${(b / Math.pow(k, i)).toFixed(i > 1 ? 2 : 0)} ${u[i]}`;
};

// ── 1. AI PROCESSING CONSOLE ─────────────────────────────────────────────────
export function AiProcessingPanel() {
  const [data, setData] = useState<{
    workerMode: string;
    workerPaused: boolean;
    modelsLoaded: boolean;
    modelLoadError: string | null;
    matchThreshold: number;
    minConfidence: number;
    avgProcessingTimeMs: number;
    totals: { queued: number; processing: number; completed: number; failed: number };
    perEvent: Array<{ eventId: string; name: string; queued: number; processing: number; completed: number; failed: number }>;
    recentFailures: Array<{ _id: string; eventName: string; filename: string; error: string; attempts: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/admin/ai/status');
      setData(res.data);
    } catch {
      toast.error('Failed to load AI status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/admin/ai/status')
      .then((res) => { if (active) setData(res.data); })
      .catch(() => { if (active) toast.error('Failed to load AI status'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const togglePause = async () => {
    if (!data) return;
    try {
      await api.patch('/admin/ai/pause', { paused: !data.workerPaused });
      toast.success(data.workerPaused ? 'AI worker resumed' : 'AI worker paused');
      await load();
    } catch {
      toast.error('Could not update worker state');
    }
  };

  const reindexEvent = async (eventId: string, name: string) => {
    try {
      const res = await api.post(`/admin/events/${eventId}/reindex-all`, { confirm: true });
      toast.success(`${name}: queued ${res.data.queued} photos`);
      await load();
    } catch {
      toast.error('Re-index failed');
    }
  };

  if (loading || !data) {
    return <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#C9A56C]" /></div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7]">AI Processing Console</h2>
          <p className="text-xs text-[#A99C8B]">
            Mode: <strong>{data.workerMode}</strong> • Threshold: <span className="font-mono">{data.matchThreshold}</span> • Min Conf: <span className="font-mono">{data.minConfidence}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void togglePause()} className={`px-4 py-2 rounded-full text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 ${data.workerPaused ? 'bg-emerald-600 text-white' : 'bg-amber-950/75 text-amber-300 border border-amber-600/50'}`}>
            {data.workerPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {data.workerPaused ? 'Resume Worker' : 'Pause Worker'}
          </button>
          <button type="button" onClick={() => void load()} className="px-4 py-2 rounded-full border border-[#3A3024] bg-[#100E0D] text-xs uppercase font-medium flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Queued', val: data.totals.queued },
          { label: 'Processing', val: data.totals.processing },
          { label: 'Completed', val: data.totals.completed },
          { label: 'Failed', val: data.totals.failed },
          { label: 'Avg Time', val: `${data.avgProcessingTimeMs} ms` },
        ].map((c) => (
          <div key={c.label} className="p-4 rounded-xl bg-[#1A1410] border border-[#3A3024]">
            <div className="text-[10px] uppercase text-[#A99C8B] font-semibold">{c.label}</div>
            <div className="text-xl font-bold font-mono text-[#F6EAD7] mt-1">{c.val}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-[#16120F] border border-[#3A3024] overflow-x-auto">
        <table className="w-full text-xs text-left min-w-[540px]">
          <thead className="bg-[#1A1410] text-[10px] uppercase text-[#A99C8B]">
            <tr>
              <th className="p-3">Event</th>
              <th className="p-3">Queued</th>
              <th className="p-3">Processing</th>
              <th className="p-3">Done</th>
              <th className="p-3">Failed</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#3A3024]/60">
            {data.perEvent.map((ev) => (
              <tr key={ev.eventId}>
                <td className="p-3 font-medium">{ev.name}</td>
                <td className="p-3 font-mono">{ev.queued}</td>
                <td className="p-3 font-mono">{ev.processing}</td>
                <td className="p-3 font-mono text-emerald-300">{ev.completed}</td>
                <td className="p-3 font-mono text-red-300">{ev.failed}</td>
                <td className="p-3 text-right">
                  <button type="button" onClick={() => void reindexEvent(ev.eventId, ev.name)} className="px-3 py-1 rounded-full border border-[#3A3024] bg-[#100E0D] text-[10px] uppercase font-medium">
                    Re-index All
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.recentFailures.length > 0 && (
        <div className="p-5 rounded-2xl bg-red-950/55/70 border border-red-700/50 space-y-2">
          <div className="text-xs font-semibold uppercase text-red-300 flex items-center gap-1.5">
            <Cpu className="w-4 h-4" /> Recent Sanitized Failures
          </div>
          {data.recentFailures.map((f) => (
            <div key={f._id} className="text-xs p-2.5 rounded-lg bg-[#16120F] border border-red-100">
              <div className="font-mono font-medium">{f.eventName} / {f.filename}</div>
              <div className="text-red-300 text-[11px]">{f.error} (attempts: {f.attempts})</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 2. DATABASE & STORAGE MAINTENANCE ────────────────────────────────────────
export function DatabaseStoragePanel() {
  const [stats, setStats] = useState<{
    databaseStatus: string;
    collections: Record<string, number>;
    storage: Record<string, { bytes: number; files: number }>;
    disk: { totalBytes: number; freeBytes: number; usedBytes: number } | null;
    cleanupPreview: Record<string, number>;
    backupGuidance: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [dryRunResult, setDryRunResult] = useState<string>('');
  const [trashConfirm, setTrashConfirm] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/admin/database/stats');
      setStats(res.data);
    } catch {
      toast.error('Failed to load database stats');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/admin/database/stats')
      .then((res) => { if (active) setStats(res.data); })
      .catch(() => { if (active) toast.error('Failed to load database stats'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const runCleanup = async (targets: string[], dryRun: boolean, confirmText?: string) => {
    try {
      const res = await api.post('/admin/database/cleanup', { dryRun, targets, confirmText });
      setDryRunResult(JSON.stringify(res.data.actions, null, 2));
      toast.success(dryRun ? 'Dry-run preview generated' : 'Cleanup executed');
      if (!dryRun) {
        setTrashConfirm('');
        await load();
      }
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Cleanup failed');
    }
  };

  if (loading || !stats) {
    return <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#C9A56C]" /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7]">Database &amp; Storage</h2>
          <p className="text-xs text-[#A99C8B]">Controlled read-only diagnostics and dry-run maintenance (no raw DB shell)</p>
        </div>
        <button type="button" onClick={() => void load()} className="px-4 py-2 rounded-full border border-[#3A3024] bg-[#100E0D] text-xs uppercase font-medium flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Collection counts */}
      <div className="p-5 rounded-2xl bg-[#16120F] border border-[#3A3024] space-y-3">
        <div className="text-xs font-semibold uppercase text-[#F6EAD7] flex items-center gap-2">
          <Database className="w-4 h-4 text-[#C9A56C]" /> Collections ({stats.databaseStatus})
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
          {Object.entries(stats.collections).map(([k, v]) => (
            <div key={k} className="p-3 rounded-xl bg-[#100E0D] border border-[#3A3024]">
              <div className="text-[10px] text-[#A99C8B] truncate">{k}</div>
              <div className="font-mono font-bold text-base mt-0.5">{v}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Storage breakdown */}
      <div className="p-5 rounded-2xl bg-[#16120F] border border-[#3A3024] space-y-3">
        <div className="text-xs font-semibold uppercase text-[#F6EAD7] flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-[#C9A56C]" /> Private Storage Breakdown
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          {Object.entries(stats.storage).map(([k, v]) => (
            <div key={k} className="p-3 rounded-xl bg-[#1A1410] border border-[#3A3024]">
              <div className="text-[10px] uppercase text-[#A99C8B]">{k}</div>
              <div className="font-mono font-bold mt-0.5">{fmtBytes(v.bytes)}</div>
              <div className="text-[10px] text-[#A99C8B]">{v.files} files</div>
            </div>
          ))}
        </div>
        {stats.disk && (
          <p className="text-xs text-[#A99C8B]">
            Disk free: <strong className="font-mono text-[#F6EAD7]">{fmtBytes(stats.disk.freeBytes)}</strong> of{' '}
            <span className="font-mono">{fmtBytes(stats.disk.totalBytes)}</span>
          </p>
        )}
      </div>

      {/* Safe cleanup */}
      <div className="p-5 rounded-2xl bg-[#1A1410] border border-[#3A3024] space-y-4">
        <div className="text-xs font-semibold uppercase text-[#F6EAD7] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#C9A56C]" /> Cleanup Preview &amp; Execution
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          {Object.entries(stats.cleanupPreview).map(([k, v]) => (
            <div key={k} className="p-3 rounded-xl bg-[#100E0D] border border-[#3A3024]">
              <div className="text-[10px] text-[#A99C8B] truncate">{k}</div>
              <div className="font-mono font-bold text-[#C9A56C]">{v}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void runCleanup(['expired_biometrics', 'abandoned_uploads', 'trash_photos'], true)} className="px-4 py-2 rounded-full border border-[#3A3024] bg-[#16120F] text-xs font-medium">
            Dry-Run Preview
          </button>
          <button type="button" onClick={() => void runCleanup(['expired_biometrics', 'abandoned_uploads'], false)} className="px-4 py-2 rounded-full bg-[#C9A56C] text-[#16100B] text-xs font-medium">
            Clean Expired Biometrics &amp; Temp
          </button>
        </div>
        {stats.cleanupPreview.trashPhotos > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#3A3024]">
            <input type="text" placeholder="Type EMPTY TRASH" value={trashConfirm} onChange={(e) => setTrashConfirm(e.target.value)} className="px-3 py-1.5 rounded-lg bg-[#16120F] border border-red-600/50 text-xs font-mono" />
            <button type="button" disabled={trashConfirm.trim() !== 'EMPTY TRASH'} onClick={() => void runCleanup(['trash_photos'], false, trashConfirm.trim())} className="px-4 py-1.5 rounded-full bg-red-600 text-white text-xs font-medium disabled:opacity-40 flex items-center gap-1">
              <Trash2 className="w-3.5 h-3.5" /> Empty Trash ({stats.cleanupPreview.trashPhotos})
            </button>
          </div>
        )}
        {dryRunResult && (
          <pre className="p-3 rounded-xl bg-[#16120F] border border-[#3A3024] text-[11px] font-mono overflow-x-auto">{dryRunResult}</pre>
        )}
        <p className="text-[11px] text-[#A99C8B]">{stats.backupGuidance}</p>
      </div>
    </div>
  );
}

// ── 3. ACTIVITY LOGS ─────────────────────────────────────────────────────────
export function ActivityLogsPanel() {
  const [logs, setLogs] = useState<Array<{ _id: string; action: string; targetType: string; targetId?: string; result: string; admin?: { name?: string }; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [targetFilter, setTargetFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/activity-logs', { params: { targetType: targetFilter || undefined, limit: 50 } });
      setLogs(res.data.logs || []);
    } catch {
      toast.error('Failed to load logs');
    } finally {
      setLoading(false);
    }
  }, [targetFilter]);

  useEffect(() => {
    let active = true;
    api.get('/admin/activity-logs', { params: { targetType: targetFilter || undefined, limit: 50 } })
      .then((res) => { if (active) setLogs(res.data.logs || []); })
      .catch(() => { if (active) toast.error('Failed to load logs'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [targetFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7] flex items-center gap-2">
          <ScrollText className="w-5 h-5 text-[#C9A56C]" /> Admin Activity Logs
        </h2>
        <div className="flex items-center gap-2">
          <select value={targetFilter} onChange={(e) => setTargetFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs">
            <option value="">All Targets</option>
            <option value="event">Event</option>
            <option value="folder">Folder</option>
            <option value="photo">Photo</option>
            <option value="gallery">Gallery</option>
            <option value="user">User</option>
            <option value="ai_job">AI Job</option>
            <option value="database">Database</option>
            <option value="settings">Settings</option>
          </select>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#3A3024] text-xs hover:bg-[#1A1410]"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>
      {loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#C9A56C]" /></div>
      ) : (
        <div className="rounded-2xl border border-[#3A3024] bg-[#16120F] overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[600px]">
            <thead className="bg-[#1A1410] text-[10px] uppercase text-[#A99C8B]">
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Admin</th>
                <th className="p-3">Action</th>
                <th className="p-3">Target</th>
                <th className="p-3">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3A3024]/60">
              {logs.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-[#A99C8B]">No activity logs recorded yet.</td></tr>
              ) : logs.map((l) => (
                <tr key={l._id}>
                  <td className="p-3 text-[#A99C8B]">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="p-3">{l.admin?.name || 'Admin'}</td>
                  <td className="p-3 font-mono font-semibold">{l.action}</td>
                  <td className="p-3 text-[#A99C8B]">{l.targetType}</td>
                  <td className="p-3 uppercase text-[10px] font-bold text-emerald-300">{l.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── 4. STUDIO SETTINGS ───────────────────────────────────────────────────────
export function SettingsPanel() {
  const [form, setForm] = useState({
    studioName: '',
    tagline: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    defaultBiometricRetentionDays: 30,
    defaultInviteExpiryDays: 60,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/admin/settings')
      .then((res) => {
        if (res.data?.settings) setForm((prev) => ({ ...prev, ...res.data.settings }));
      })
      .catch(() => toast.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch('/admin/settings', form);
      toast.success('Studio settings saved');
    } catch {
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#C9A56C]" /></div>;

  return (
    <form onSubmit={handleSave} className="max-w-2xl space-y-5 p-6 rounded-2xl bg-[#16120F] border border-[#3A3024]">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7]">Studio Settings</h2>
        <p className="text-xs text-[#A99C8B]">Verified studio details and operational defaults</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block text-[10px] uppercase font-semibold text-[#A99C8B] mb-1">Studio Name</label>
          <input type="text" value={form.studioName} onChange={(e) => setForm({ ...form, studioName: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024]" />
        </div>
        <div>
          <label className="block text-[10px] uppercase font-semibold text-[#A99C8B] mb-1">Tagline</label>
          <input type="text" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024]" />
        </div>
        <div>
          <label className="block text-[10px] uppercase font-semibold text-[#A99C8B] mb-1">Contact Email</label>
          <input type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024]" />
        </div>
        <div>
          <label className="block text-[10px] uppercase font-semibold text-[#A99C8B] mb-1">Contact Phone</label>
          <input type="text" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024]" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[10px] uppercase font-semibold text-[#A99C8B] mb-1">Studio Address</label>
          <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024]" />
        </div>
        <div>
          <label className="block text-[10px] uppercase font-semibold text-[#A99C8B] mb-1">Biometric Retention (Days)</label>
          <input type="number" min={1} max={90} value={form.defaultBiometricRetentionDays} onChange={(e) => setForm({ ...form, defaultBiometricRetentionDays: Number(e.target.value) || 30 })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] font-mono" />
        </div>
        <div>
          <label className="block text-[10px] uppercase font-semibold text-[#A99C8B] mb-1">Default Invite Expiry (Days)</label>
          <input type="number" min={1} max={365} value={form.defaultInviteExpiryDays} onChange={(e) => setForm({ ...form, defaultInviteExpiryDays: Number(e.target.value) || 60 })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#100E0D] border border-[#3A3024] font-mono" />
        </div>
      </div>
      <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-full bg-[#C9A56C] hover:bg-[#F1D39C] text-[#16100B] text-xs font-medium uppercase tracking-wider flex items-center gap-2 disabled:opacity-50">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Settings
      </button>
    </form>
  );
}
