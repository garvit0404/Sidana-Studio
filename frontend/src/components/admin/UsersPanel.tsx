'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  Loader2,
  Shield,
  UserX,
  UserCheck,
  LogOut,
  Trash2,
  Eraser,
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

interface UserRow {
  _id: string;
  name: string;
  role: 'admin' | 'user';
  isOwner: boolean;
  isGuest: boolean;
  status: 'active' | 'suspended' | 'deleted';
  activeMemberships: number;
  hasActiveConsent: boolean;
  consentExpiry: string | null;
  lastLogin: string | null;
  createdAt: string;
}

export default function UsersPanel() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/users', {
        params: {
          page,
          limit: 20,
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          role: roleFilter || undefined,
        },
      });
      setUsers(data.users || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch {
      toast.error('Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, roleFilter]);

  useEffect(() => {
    let active = true;
    api.get('/admin/users', {
      params: {
        page,
        limit: 20,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        role: roleFilter || undefined,
      },
    })
      .then(({ data }) => {
        if (!active) return;
        setUsers(data.users || []);
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
      })
      .catch(() => { if (active) toast.error('Failed to load users'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, search, statusFilter, roleFilter]);

  const act = async (label: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
      toast.success(label);
      await loadUsers();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Action failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#F6EAD7]">Users &amp; Guests</h2>
          <p className="text-xs text-[#A99C8B]">{total} accounts • No hashes, tokens, or biometric vectors exposed</p>
        </div>
        <button type="button" onClick={() => void loadUsers()} className="px-4 py-2 rounded-full border border-[#3A3024] bg-[#100E0D] text-xs uppercase font-medium flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <div className="p-4 rounded-2xl bg-[#1A1410] border border-[#3A3024] grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#A99C8B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by display name..."
            value={search}
            onChange={(e) => { setPage(1); setSearch(e.target.value); }}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none"
          />
        </div>
        <select value={roleFilter} onChange={(e) => { setPage(1); setRoleFilter(e.target.value); }} className="px-3 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none">
          <option value="">All Roles</option>
          <option value="admin">Admin</option>
          <option value="user">Guest / User</option>
        </select>
        <select value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }} className="px-3 py-2 rounded-xl bg-[#100E0D] border border-[#3A3024] text-xs outline-none">
          <option value="">Active &amp; Suspended</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="deleted">Deleted</option>
        </select>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#C9A56C]" /></div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#3A3024] bg-[#16120F]">
          <table className="w-full text-xs text-left min-w-[700px]">
            <thead className="bg-[#1A1410] text-[10px] uppercase tracking-wider text-[#A99C8B]">
              <tr>
                <th className="p-3">User</th>
                <th className="p-3">Role</th>
                <th className="p-3">Status</th>
                <th className="p-3">Events</th>
                <th className="p-3">Biometric Consent</th>
                <th className="p-3">Last Login</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3A3024]/60">
              {users.map((u) => (
                <tr key={u._id} className="hover:bg-[#100E0D]/60">
                  <td className="p-3 font-medium text-[#F6EAD7]">
                    <div>{u.name}</div>
                    <div className="text-[10px] text-[#A99C8B]">Joined {new Date(u.createdAt).toLocaleDateString()}</div>
                  </td>
                  <td className="p-3">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1A1410] border border-[#3A3024] text-[10px] uppercase font-semibold">
                      {u.role === 'admin' && <Shield className="w-3 h-3 text-[#C9A56C]" />}
                      {u.isOwner ? 'Owner' : u.role}
                    </span>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] uppercase font-semibold ${
                      u.status === 'active' ? 'bg-emerald-950/55 text-emerald-300' : u.status === 'suspended' ? 'bg-amber-950/55 text-amber-300' : 'bg-red-950/55 text-red-300'
                    }`}>
                      {u.status}
                    </span>
                  </td>
                  <td className="p-3 font-mono">{u.activeMemberships}</td>
                  <td className="p-3">{u.hasActiveConsent ? 'Active' : 'None / Expired'}</td>
                  <td className="p-3 text-[#A99C8B]">{u.lastLogin ? new Date(u.lastLogin).toLocaleDateString() : '—'}</td>
                  <td className="p-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        title="Revoke active sessions"
                        onClick={() => void act('Sessions revoked', () => api.post(`/admin/users/${u._id}/revoke-sessions`))}
                        className="p-1.5 rounded-lg border border-[#3A3024] hover:bg-[#211A15]"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                      </button>
                      {u.hasActiveConsent && (
                        <button
                          type="button"
                          title="Erase biometric data"
                          onClick={() => void act('Biometrics erased', () => api.delete(`/admin/users/${u._id}/biometrics`))}
                          className="p-1.5 rounded-lg border border-[#3A3024] hover:bg-amber-950/55 text-amber-300"
                        >
                          <Eraser className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {u.status === 'active' ? (
                        <button
                          type="button"
                          title="Suspend account"
                          onClick={() => void act('User suspended', () => api.patch(`/admin/users/${u._id}/suspend`, {}))}
                          className="p-1.5 rounded-lg border border-[#3A3024] hover:bg-amber-950/55 text-amber-300"
                        >
                          <UserX className="w-3.5 h-3.5" />
                        </button>
                      ) : u.status === 'suspended' ? (
                        <button
                          type="button"
                          title="Reactivate account"
                          onClick={() => void act('User reactivated', () => api.patch(`/admin/users/${u._id}/reactivate`))}
                          className="p-1.5 rounded-lg border border-[#3A3024] hover:bg-emerald-950/55 text-emerald-300"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                      {!u.isOwner && u.status !== 'deleted' && (
                        <button
                          type="button"
                          title="Deactivate & delete user"
                          onClick={() => void act('User deactivated', () => api.delete(`/admin/users/${u._id}`))}
                          className="p-1.5 rounded-lg border border-red-700/50 hover:bg-red-950/55 text-red-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex justify-center items-center gap-3 text-xs">
        <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded-full border border-[#3A3024] disabled:opacity-40">Prev</button>
        <span className="font-mono text-[#A99C8B]">{page} / {totalPages}</span>
        <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded-full border border-[#3A3024] disabled:opacity-40">Next</button>
      </div>
    </div>
  );
}
