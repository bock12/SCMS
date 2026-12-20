import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, Edit, Plus, RefreshCw, Send, Archive, Trash2, AlertCircle, Globe, Building2, X } from 'lucide-react';
import type { ChurchBranch, Profile } from './types';
import { supabase } from './supabaseClient';
import { resolveDataClient } from './supabaseIntegration';
import {
  deleteDraftNotification,
  listManageableNotifications,
  publishNotification,
  saveNotification,
  type ChurchNotificationRecord,
  type NotificationStatus,
  type NotificationType
} from './notificationsAdminService';

interface NotificationsAdminTabProps {
  profile: Profile | null;
}

const TYPE_OPTIONS: Array<{ value: NotificationType; label: string }> = [
  { value: 'announcement', label: 'Announcement' },
  { value: 'reminder', label: 'Reminder' },
  { value: 'event', label: 'Event Notice' },
  { value: 'alert', label: 'Urgent Alert' }
];

const STATUS_BADGES: Record<NotificationStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  archived: 'bg-amber-50 text-amber-700 border-amber-200'
};

export const NotificationsAdminTab: React.FC<NotificationsAdminTabProps> = ({ profile }) => {
  const [items, setItems] = useState<ChurchNotificationRecord[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [canManageChurchWide, setCanManageChurchWide] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | NotificationStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<NotificationStatus>('draft');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [notificationType, setNotificationType] = useState<NotificationType>('announcement');
  const [branchId, setBranchId] = useState<string>('church');
  const [formOpen, setFormOpen] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const client = resolveDataClient(supabase);
      const [rows, branchesRes, assignmentsRes, rolesRes, permsRes, linksRes] = await Promise.all([
        listManageableNotifications(),
        client.from('church_branches').select('*').order('name', { ascending: true }),
        profile?.id
          ? client.from('profile_role_assignments').select('*').eq('profile_id', profile.id).eq('is_active', true)
          : Promise.resolve({ data: [], error: null }),
        client.from('roles').select('id,name,is_active').eq('is_active', true),
        client.from('permissions').select('id,key'),
        client.from('role_permissions').select('role_id,permission_id')
      ]);

      setItems(rows);
      const activeBranches = ((branchesRes.data || []) as ChurchBranch[]).filter(b => (b.status || 'active') === 'active');
      setBranches(activeBranches);

      const manageNotifPerm = (permsRes.data || []).find((p: any) => p.key === 'manage_notifications');
      const roleIdsWithPerm = new Set(
        (linksRes.data || [])
          .filter((l: any) => l.permission_id === manageNotifPerm?.id)
          .map((l: any) => l.role_id)
      );
      const activeRoleIds = new Set((rolesRes.data || []).map((r: any) => r.id));
      const hasChurch = (assignmentsRes.data || []).some((a: any) => {
        if (!a.is_active || a.scope_type !== 'church' || a.branch_id || a.district_id) return false;
        if (!activeRoleIds.has(a.role_id) || !roleIdsWithPerm.has(a.role_id)) return false;
        if (a.assigned_at && Date.parse(a.assigned_at) > Date.now()) return false;
        if (a.expires_at && Date.parse(a.expires_at) <= Date.now()) return false;
        return true;
      });
      setCanManageChurchWide(hasChurch);
      if (!hasChurch && profile?.branch_id) {
        setBranchId(profile.branch_id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [profile?.id]);

  const branchNameById = useMemo(() => {
    const map = new Map<string, string>();
    branches.forEach(b => map.set(b.id, b.name));
    return map;
  }, [branches]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return items;
    return items.filter(item => item.status === statusFilter);
  }, [items, statusFilter]);

  const resetForm = () => {
    setEditingId(null);
    setEditingStatus('draft');
    setTitle('');
    setMessage('');
    setNotificationType('announcement');
    setBranchId(canManageChurchWide ? 'church' : (profile?.branch_id || branches[0]?.id || 'church'));
    setFormOpen(false);
  };

  const openCreateForm = () => {
    resetForm();
    setNotice(null);
    setError(null);
    setFormOpen(true);
  };

  const openEditForm = (record: ChurchNotificationRecord) => {
    setEditingId(record.id);
    setEditingStatus(record.status);
    setTitle(record.title);
    setMessage(record.message);
    setNotificationType(record.notification_type);
    setBranchId(record.branch_id ?? 'church');
    setNotice(null);
    setError(null);
    setFormOpen(true);
  };

  const handleSave = async (targetStatus: NotificationStatus) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const resolvedBranchId = branchId === 'church' ? null : branchId;
      if (targetStatus === 'published') {
        const result = await publishNotification({
          id: editingId,
          branchId: resolvedBranchId,
          audienceScope: resolvedBranchId ? 'branch' : 'church',
          title,
          message,
          notificationType
        });
        setNotice(
          `Published "${result.notification.title}" to ${result.recipient_count} active recipient${result.recipient_count === 1 ? '' : 's'}.`
        );
      } else {
        const saved = await saveNotification({
          id: editingId,
          branchId: resolvedBranchId,
          title,
          message,
          notificationType,
          status: targetStatus
        });
        setNotice(
          targetStatus === 'archived'
            ? `Archived "${saved.title}".`
            : `Saved draft "${saved.title}".`
        );
      }
      resetForm();
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to save announcement.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (record: ChurchNotificationRecord, targetStatus: NotificationStatus) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (targetStatus === 'published') {
        const result = await publishNotification({
          id: record.id,
          branchId: record.branch_id,
          audienceScope: record.audience_scope || (record.branch_id ? 'branch' : 'church'),
          title: record.title,
          message: record.message,
          notificationType: record.notification_type
        });
        setNotice(
          `Published "${record.title}" to ${result.recipient_count} active recipient${result.recipient_count === 1 ? '' : 's'}.`
        );
      } else {
        await saveNotification({
          id: record.id,
          branchId: record.branch_id,
          title: record.title,
          message: record.message,
          notificationType: record.notification_type,
          status: targetStatus
        });
        setNotice(`Archived "${record.title}".`);
      }
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to update announcement status.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDraft = async (record: ChurchNotificationRecord) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await deleteDraftNotification(record.id);
      setConfirmDeleteId(null);
      setNotice(`Deleted draft "${record.title}".`);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete draft announcement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Bell size={22} />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900">Church Announcements & Notifications</h2>
            <p className="text-sm text-slate-500">
              Draft, publish, and archive congregation notices within your assigned scope.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors disabled:opacity-60"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors shadow-xs"
          >
            <Plus size={14} />
            New Announcement
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-rose-800 text-sm">
          <AlertCircle size={18} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3 text-emerald-800 text-sm">
          <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {formOpen && (
        <div className="bg-white rounded-3xl border border-indigo-200 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-black text-slate-900">
              {editingId ? 'Edit Announcement' : 'Create Announcement'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              aria-label="Close announcement editor"
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs font-bold text-slate-700 md:col-span-2">
              Title
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                maxLength={160}
                placeholder="e.g., Sunday Thanksgiving Service Reminder"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </label>

            <label className="space-y-1.5 text-xs font-bold text-slate-700">
              Type
              <select
                value={notificationType}
                onChange={e => setNotificationType(e.target.value as NotificationType)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {TYPE_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs font-bold text-slate-700">
              Audience Scope
              <select
                value={branchId}
                onChange={e => setBranchId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {canManageChurchWide && <option value="church">All branches (Church-wide)</option>}
                {branches.map(branch => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs font-bold text-slate-700 md:col-span-2">
              Message
              <textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                maxLength={4000}
                rows={4}
                placeholder="Write a clear message for members..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={resetForm}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            {editingStatus !== 'published' && (
              <button
                type="button"
                onClick={() => void handleSave('draft')}
                disabled={saving || !title.trim() || !message.trim()}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 disabled:opacity-50"
              >
                Save Draft
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSave('published')}
              disabled={saving || !title.trim() || !message.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send size={13} />
              {editingStatus === 'published' ? 'Save Changes' : 'Publish Now'}
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'draft', 'published', 'archived'] as const).map(status => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize border transition-colors ${
                statusFilter === status
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading announcements…</div>
        ) : filteredItems.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No announcements match this filter yet.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredItems.map(record => (
              <div
                key={record.id}
                className="rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-slate-900 text-sm">{record.title}</h4>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border capitalize ${STATUS_BADGES[record.status]}`}>
                      {record.status}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                      {record.branch_id ? <Building2 size={12} /> : <Globe size={12} />}
                      {record.branch_id ? (branchNameById.get(record.branch_id) || 'Branch') : 'Church-wide'}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400 capitalize">
                      {record.notification_type}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 whitespace-pre-wrap break-words">{record.message}</p>
                  <p className="text-[11px] text-slate-400">
                    {record.published_at
                      ? `Published ${new Date(record.published_at).toLocaleString()}`
                      : `Created ${new Date(record.created_at).toLocaleString()}`}
                    {typeof record.recipient_count === 'number' && record.status !== 'draft'
                      ? ` · ${record.recipient_count} recipient${record.recipient_count === 1 ? '' : 's'}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditForm(record)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50"
                  >
                    <Edit size={12} />
                    Edit
                  </button>
                  {record.status !== 'published' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQuickStatus(record, 'published')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Send size={12} />
                      Publish
                    </button>
                  )}
                  {record.status === 'published' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQuickStatus(record, 'archived')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-bold hover:bg-amber-100 disabled:opacity-50"
                    >
                      <Archive size={12} />
                      Archive
                    </button>
                  )}
                  {record.status === 'draft' && (
                    confirmDeleteId === record.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteDraft(record)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(record.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-50"
                      >
                        <Trash2 size={12} />
                        Delete
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
