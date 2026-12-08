import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BatteryCharging,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Moon,
  Pencil,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  createReminderDoc,
  deleteNotificationDoc,
  deleteReminderDoc,
  markNotificationRead,
  updatePrivateProfile,
  updateReminderDoc,
} from '../services/campusDb';
import {
  getBrowserNotificationPermission,
  getPriorityTheme,
  normalizePriority,
  playAlertTone,
  requestBrowserNotificationPermission,
  showSystemNotification,
} from '../services/notificationEngine';
import type {
  Club,
  PopupAlert,
  UserNotification,
  UserPrivateProfile,
  UserReminder,
} from '../types';

interface NotificationsViewProps {
  user: User;
  privateProfile: UserPrivateProfile;
  notifications: UserNotification[];
  reminders: UserReminder[];
  clubs: Club[];
  onTriggerPopup?: (alert: Omit<PopupAlert, 'id' | 'createdAt'>) => void;
}

function defaultDateTimeLocal(offsetMinutes = 5): string {
  const d = new Date(Date.now() + offsetMinutes * 60000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  user,
  privateProfile,
  notifications,
  reminders,
  clubs,
  onTriggerPopup,
}) => {
  const [remTitle, setRemTitle] = useState('');
  const [remType, setRemType] = useState<UserReminder['type']>('custom');
  const [remDate, setRemDate] = useState(() => defaultDateTimeLocal(2));
  const [remPriority, setRemPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [catFilter, setCatFilter] = useState<'all' | UserNotification['category']>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [permState, setPermState] = useState(() => getBrowserNotificationPermission());

  // Edit reminder modal/inline state
  const [editingRem, setEditingRem] = useState<UserReminder | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState<UserReminder['type']>('custom');
  const [editDate, setEditDate] = useState('');
  const [editPriority, setEditPriority] = useState<'low' | 'medium' | 'high'>('medium');

  const mutedClubIds = privateProfile.mutedClubIds || [];

  const filteredNotifs = notifications.filter((n) => {
    if (n.clubId && mutedClubIds.includes(n.clubId)) return false;
    if (catFilter !== 'all' && n.category !== catFilter) return false;
    if (priorityFilter !== 'all' && normalizePriority(n.priority) !== priorityFilter) return false;
    return true;
  });

  const unreadCount = filteredNotifs.filter((n) => !n.read).length;

  async function handleEnableBrowserAlerts() {
    const res = await requestBrowserNotificationPermission();
    setPermState(res);
    if (res === 'granted') {
      await showSystemNotification({
        title: 'Loopin AI Notifications Enabled',
        body: 'You will receive alerts for scheduled reminders, bus delays, and campus announcements.',
        tag: 'loopin_perm_ok',
      });
    }
  }

  async function handleTestAlert(priority: 'high' | 'medium' | 'low' = 'high') {
    if (privateProfile.soundEnabled && !privateProfile.dndEnabled) {
      playAlertTone();
    }
    const labelMap = {
      high: {
        title: 'High Priority Pop-Up Alert',
        message: 'Urgent campus notice or bus delay alert (Red Priority).',
      },
      medium: {
        title: 'Medium Priority Pop-Up Alert',
        message: 'Scheduled department update or timetable alert (Orange Priority).',
      },
      low: {
        title: 'Low Priority Pop-Up Alert',
        message: 'General campus info or club reminder (Green Priority).',
      },
    };
    onTriggerPopup?.({
      title: labelMap[priority].title,
      message: labelMap[priority].message,
      category: 'lumi',
      priority,
    });
    if (permState === 'granted') {
      await showSystemNotification({
        title: `Loopin AI: ${labelMap[priority].title}`,
        body: labelMap[priority].message,
        tag: `test_${priority}_${Date.now()}`,
        priority,
      });
    }
  }

  async function handleCreateReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!remTitle.trim()) return;
    await createReminderDoc(user.uid, {
      title: remTitle.trim(),
      type: remType,
      remindAt: remDate.replace('T', ' '),
      priority: remPriority,
      completed: false,
      triggered: false,
      createdByLumi: false,
    });
    setRemTitle('');
    setRemDate(defaultDateTimeLocal(5));
  }

  function startEditing(rem: UserReminder) {
    setEditingRem(rem);
    setEditTitle(rem.title);
    setEditType(rem.type);
    setEditDate(rem.remindAt.replace(' ', 'T').slice(0, 16));
    setEditPriority(rem.priority);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRem || !editTitle.trim()) return;
    await updateReminderDoc(user.uid, editingRem.id, {
      title: editTitle.trim(),
      type: editType,
      remindAt: editDate.replace('T', ' '),
      priority: editPriority,
      triggered: false,
      completed: false,
    });
    setEditingRem(null);
  }

  async function markAllRead() {
    for (const n of notifications) {
      if (!n.read) {
        await markNotificationRead(user.uid, n.id);
      }
    }
  }

  async function toggleClubMute(clubId: string) {
    const next = mutedClubIds.includes(clubId)
      ? mutedClubIds.filter((id) => id !== clubId)
      : [...mutedClubIds, clubId];
    await updatePrivateProfile(user.uid, { mutedClubIds: next });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Notifications & Scheduled Reminders
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pop-up alerts for bus delays, events, and club updates, plus background-capable scheduled reminders.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {permState !== 'granted' && permState !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void handleEnableBrowserAlerts()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5" />
              Enable Background Alerts
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleTestAlert('high')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
          >
            Pop-Up: High
          </button>
          <button
            type="button"
            onClick={() => void handleTestAlert('medium')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-lg whitespace-nowrap"
          >
            Pop-Up: Medium
          </button>
          <button
            type="button"
            onClick={() => void handleTestAlert('low')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
          >
            Pop-Up: Low
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 rounded-lg whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              Mark All Read ({unreadCount})
            </button>
          )}
        </div>
      </div>

      {/* Daily Summary & Quick Toggles */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Daily Notification Summary
          </p>
          <p className="text-sm text-slate-900 dark:text-slate-100 font-medium">
            {unreadCount} unread alerts · {reminders.filter((r) => !r.completed).length} active reminders
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Browser Push Status: <strong className="capitalize">{permState}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void updatePrivateProfile(user.uid, { dndEnabled: !privateProfile.dndEnabled })}
          className={`text-left border rounded-xl p-4 transition-colors ${
            privateProfile.dndEnabled
              ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Do Not Disturb</span>
            <Moon className="w-4 h-4" />
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-2">
            {privateProfile.dndEnabled ? 'Active (Pop-ups Muted)' : 'Off'}
          </p>
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
          <button
            type="button"
            onClick={() => void updatePrivateProfile(user.uid, { soundEnabled: !privateProfile.soundEnabled })}
            className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            <span className="inline-flex items-center gap-1.5">
              {privateProfile.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              Alert Sound
            </span>
            <span>{privateProfile.soundEnabled ? 'On' : 'Muted'}</span>
          </button>
          <button
            type="button"
            onClick={() => void updatePrivateProfile(user.uid, { batterySaver: !privateProfile.batterySaver })}
            className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            <span className="inline-flex items-center gap-1.5">
              <BatteryCharging className="w-3.5 h-3.5" />
              Battery Saver
            </span>
            <span>{privateProfile.batterySaver ? 'On' : 'Off'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Notifications Inbox */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Alerts Feed
            </h2>
            <div className="flex gap-1 overflow-x-auto">
              {(['all', 'bus', 'event', 'club', 'announcement', 'lumi'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                    catFilter === cat
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Priority Legend & Filter (Red = High, Orange = Medium, Green = Low) */}
          <div className="flex flex-wrap items-center gap-1.5 pb-1">
            {([
              { id: 'all' as const, label: 'All Priorities', dot: '' },
              { id: 'high' as const, label: 'High (Red)', dot: 'bg-red-600' },
              { id: 'medium' as const, label: 'Medium (Orange)', dot: 'bg-orange-500' },
              { id: 'low' as const, label: 'Low (Green)', dot: 'bg-emerald-600' },
            ]).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPriorityFilter(p.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                  priorityFilter === p.id
                    ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {p.dot && <span className={`w-2 h-2 rounded-full ${p.dot}`} />}
                <span>{p.label}</span>
              </button>
            ))}
          </div>

          {filteredNotifs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              All caught up — no notifications match this filter.
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredNotifs.map((n) => {
                const theme = getPriorityTheme(n.priority);
                return (
                  <div
                    key={n.id}
                    className={`p-3.5 rounded-lg border flex items-start justify-between gap-3 transition-opacity ${
                      theme.cardClass
                    } ${n.read ? 'opacity-70' : ''}`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded ${theme.badgeClass}`}
                        >
                          {theme.shortLabel}
                        </span>
                        <span className={`font-semibold uppercase ${theme.textAccentClass}`}>
                          {n.category}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {n.createdAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-300">{n.message}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(user.uid, n.id)}
                          aria-label="Mark as read"
                          className="p-1.5 text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800 rounded-lg"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void deleteNotificationDoc(user.uid, n.id)}
                        aria-label="Clear notification"
                        className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Custom Reminders (Create, Edit, Schedule, Delete) */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Schedule & Manage Reminders
            </h2>
            <form onSubmit={(e) => void handleCreateReminder(e)} className="space-y-2.5">
              <input
                type="text"
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Reminder title (e.g. Board Bus L1 or Hackathon check-in)..."
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="datetime-local"
                  required
                  value={remDate}
                  onChange={(e) => setRemDate(e.target.value)}
                  className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <select
                  value={remType}
                  onChange={(e) => setRemType(e.target.value as UserReminder['type'])}
                  className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="custom">Custom</option>
                  <option value="bus">Bus Alert</option>
                  <option value="event">Event</option>
                  <option value="club">Club</option>
                </select>
                <select
                  value={remPriority}
                  onChange={(e) => setRemPriority(e.target.value as 'low' | 'medium' | 'high')}
                  className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="low">Low Priority (Green)</option>
                  <option value="medium">Medium Priority (Orange)</option>
                  <option value="high">High Priority (Red)</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Schedule Reminder
              </button>
            </form>

            <div className="space-y-2">
              {reminders.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  No reminders scheduled yet.
                </p>
              ) : (
                reminders.map((rem) => {
                  const rTheme = getPriorityTheme(rem.priority);
                  return (
                    <div
                      key={rem.id}
                      className={`p-3 rounded-lg border flex items-center justify-between gap-2 ${rTheme.cardClass}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void updateReminderDoc(user.uid, rem.id, { completed: !rem.completed })
                        }
                        className="flex items-start gap-2.5 text-left min-w-0"
                      >
                        <CheckCircle2
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            rem.completed ? 'text-emerald-600' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 text-[9px] font-bold uppercase rounded ${rTheme.badgeClass}`}
                            >
                              {rTheme.shortLabel}
                            </span>
                            <p
                              className={`text-sm font-medium truncate ${
                                rem.completed
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {rem.title}
                            </p>
                          </div>
                          <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                            {rem.remindAt} · {rem.createdByLumi ? 'Lumi AI' : rem.type} ·{' '}
                            {rem.completed ? 'Completed' : rem.triggered ? 'Triggered' : 'Scheduled'}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditing(rem)}
                          aria-label="Edit reminder"
                          className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteReminderDoc(user.uid, rem.id)}
                          aria-label="Delete reminder"
                          className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Per-Club Notification Preferences
            </h3>
            <div className="space-y-2">
              {clubs.slice(0, 4).map((club) => {
                const isMuted = mutedClubIds.includes(club.id);
                return (
                  <div key={club.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-700 dark:text-slate-300 truncate">{club.name}</span>
                    <button
                      type="button"
                      onClick={() => void toggleClubMute(club.id)}
                      className={`px-2.5 py-1 rounded-md border font-medium shrink-0 ${
                        isMuted
                          ? 'text-slate-500 border-slate-200 dark:border-slate-700'
                          : 'text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30'
                      }`}
                    >
                      {isMuted ? 'Muted' : 'Enabled'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Reminder Modal */}
      {editingRem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Edit Scheduled Reminder
              </h3>
              <button
                type="button"
                onClick={() => setEditingRem(null)}
                aria-label="Close edit modal"
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="datetime-local"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <select
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as 'low' | 'medium' | 'high')}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="low">Low Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="high">High Priority</option>
              </select>
            </div>
            <select
              value={editType}
              onChange={(e) => setEditType(e.target.value as UserReminder['type'])}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="custom">Custom</option>
              <option value="bus">Bus Alert</option>
              <option value="event">Event</option>
              <option value="club">Club</option>
              <option value="lumi">Lumi</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRem(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
