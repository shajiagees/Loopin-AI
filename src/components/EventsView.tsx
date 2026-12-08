import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import {
  BadgeCheck,
  BellPlus,
  Bookmark,
  ExternalLink,
  Heart,
  Plus,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import { COLLEGE_ID, COLLEGE_NAME } from '../seedData';
import { createReminderDoc, submitCampusEvent, updatePrivateProfile } from '../services/campusDb';
import type {
  CampusEvent,
  EventCategory,
  UserPrivateProfile,
  UserPublicProfile,
  UserRole,
} from '../types';

const EVENT_CATEGORIES: Array<'All' | EventCategory> = [
  'All',
  'Hackathons',
  'Symposiums',
  'Workshops',
  'Seminars',
  'Technical',
  'Cultural',
  'Sports',
  'Competitions',
];

interface EventsViewProps {
  user: User;
  role: UserRole;
  publicProfile: UserPublicProfile;
  privateProfile: UserPrivateProfile;
  events: CampusEvent[];
}

export const EventsView: React.FC<EventsViewProps> = ({
  user,
  role,
  publicProfile,
  privateProfile,
  events,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | EventCategory>('All');
  const [dateFilter, setDateFilter] = useState('');
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Submission form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<EventCategory>('Hackathons');
  const [date, setDate] = useState('2026-12-08');
  const [time, setTime] = useState('10:00');
  const [venue, setVenue] = useState('');
  const [description, setDescription] = useState('');
  const [registrationLink, setRegistrationLink] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const visibleEvents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return events.filter((e) => {
      const canSeePending = role === 'college_admin' || e.organizerUid === user.uid;
      if (e.approvalStatus !== 'approved' && !canSeePending) return false;
      if (showSavedOnly && !privateProfile.savedEventIds.includes(e.id)) return false;
      if (selectedCategory !== 'All' && e.category !== selectedCategory) return false;
      if (dateFilter && e.date !== dateFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.venue.toLowerCase().includes(q) ||
        e.organizerName.toLowerCase().includes(q)
      );
    });
  }, [
    events,
    role,
    user.uid,
    showSavedOnly,
    privateProfile.savedEventIds,
    selectedCategory,
    dateFilter,
    searchQuery,
  ]);

  function notifyUser(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  }

  async function toggleSave(eventId: string) {
    const exists = privateProfile.savedEventIds.includes(eventId);
    const next = exists
      ? privateProfile.savedEventIds.filter((id) => id !== eventId)
      : [...privateProfile.savedEventIds, eventId];
    await updatePrivateProfile(user.uid, { savedEventIds: next });
    notifyUser(exists ? 'Removed from saved events.' : 'Event saved to your schedule.');
  }

  async function toggleLike(ev: CampusEvent) {
    const liked = privateProfile.likedEventIds.includes(ev.id);
    const nextLiked = liked
      ? privateProfile.likedEventIds.filter((id) => id !== ev.id)
      : [...privateProfile.likedEventIds, ev.id];
    await updatePrivateProfile(user.uid, { likedEventIds: nextLiked });
    await updateDoc(doc(db, 'events', ev.id), {
      likesCount: Math.max(0, ev.likesCount + (liked ? -1 : 1)),
      updatedAt: new Date().toISOString(),
    });
  }

  async function setEventReminder(ev: CampusEvent) {
    const d = new Date(`${ev.date}T${ev.time}:00`);
    d.setDate(d.getDate() - 1);
    const remindAt = `${d.toISOString().slice(0, 10)} 09:00`;
    await createReminderDoc(user.uid, {
      title: `Reminder: ${ev.title} (${ev.collegeName})`,
      type: 'event',
      targetId: ev.id,
      remindAt,
      priority: 'high',
      completed: false,
      createdByLumi: false,
    });
    notifyUser(`Reminder set for ${remindAt} (1 day before "${ev.title}").`);
  }

  async function shareEvent(ev: CampusEvent) {
    const shareText = `${ev.title} at ${ev.collegeName} on ${ev.date} (${ev.time}) - ${ev.venue}`;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareText);
      notifyUser('Event details copied to clipboard.');
    }
  }

  async function handleSubmitEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !venue.trim() || !description.trim()) return;
    setSubmitting(true);
    try {
      const created = await submitCampusEvent({
        title: title.trim(),
        collegeId: COLLEGE_ID,
        collegeName: COLLEGE_NAME,
        category,
        date,
        time,
        venue: venue.trim(),
        description: description.trim(),
        organizerName: publicProfile.displayName,
        organizerUid: user.uid,
        registrationLink: registrationLink.trim() || undefined,
        approvalStatus:
          role === 'college_admin' || role === 'staff' || role === 'club_coordinator'
            ? 'approved'
            : 'pending',
      });
      setShowCreateModal(false);
      setTitle('');
      setVenue('');
      setDescription('');
      setRegistrationLink('');
      notifyUser(
        created.approvalStatus === 'approved'
          ? 'Verified DCCE event published.'
          : 'Event submitted for DCCE College Administrator approval.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            DCCE Campus Events
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Discover verified hackathons, workshops, symposiums, and cultural events at {COLLEGE_NAME}.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Submit Event
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search DCCE events, venues, or organizers..."
              aria-label="Search events"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="md:col-span-3">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by date"
              className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setShowSavedOnly(!showSavedOnly)}
              className={`w-full px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                showSavedOnly
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
              }`}
            >
              Saved Only ({privateProfile.savedEventIds.length})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {EVENT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Event Grid */}
      {visibleEvents.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No events match your filters</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Try clearing the date filter or switching to All Categories.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {visibleEvents.map((ev) => {
            const isSaved = privateProfile.savedEventIds.includes(ev.id);
            const isLiked = privateProfile.likedEventIds.includes(ev.id);
            const isVerified = ev.approvalStatus === 'approved';
            return (
              <article
                key={ev.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800 relative overflow-hidden">
                    {ev.posterUrl ? (
                      <img
                        src={ev.posterUrl}
                        alt={ev.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-700 to-indigo-900 flex items-center justify-center p-4 text-white text-sm font-medium text-center">
                        {ev.title}
                      </div>
                    )}
                  </div>
                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {ev.category} · {ev.collegeName}
                      </span>
                      {isVerified ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                          <BadgeCheck className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-medium shrink-0 capitalize">
                          {ev.approvalStatus}
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {ev.title}
                    </h2>

                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {ev.date} · {ev.time}
                      {ev.endTime ? `–${ev.endTime}` : ''} · {ev.venue}
                    </p>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                      {ev.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Organizer: {ev.organizerName}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void toggleLike(ev)}
                      aria-label="Like event"
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        isLiked
                          ? 'text-rose-600 border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800'
                          : 'text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Heart className="w-3.5 h-3.5" fill={isLiked ? 'currentColor' : 'none'} />
                      <span className="font-mono tabular-nums">{ev.likesCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleSave(ev.id)}
                      aria-label={isSaved ? 'Unsave event' : 'Save event'}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        isSaved
                          ? 'text-indigo-600 border-indigo-200 bg-indigo-50 dark:bg-indigo-950/40 dark:border-indigo-800'
                          : 'text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" fill={isSaved ? 'currentColor' : 'none'} />
                      <span>{isSaved ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void setEventReminder(ev)}
                      aria-label="Set reminder"
                      title="Remind 1 day before"
                      className="p-1.5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <BellPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void shareEvent(ev)}
                      aria-label="Share event"
                      className="p-1.5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {ev.registrationLink && (
                    <a
                      href={ev.registrationLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Register <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Submit Event Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Submit Campus Event
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmitEvent(e)} className="space-y-3">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  disabled
                  value={COLLEGE_NAME}
                  className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg truncate"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                  className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {EVENT_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="time"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <input
                type="text"
                required
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="Venue (e.g. Auditorium Block B)"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Event description and eligibility..."
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <input
                type="url"
                value={registrationLink}
                onChange={(e) => setRegistrationLink(e.target.value)}
                placeholder="Registration URL (optional)"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {role === 'college_admin' || role === 'staff' || role === 'club_coordinator'
                  ? 'Published immediately as verified DCCE event.'
                  : 'Submitted as Pending until verified by Admin or Staff.'}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                >
                  {submitting ? 'Submitting...' : 'Submit Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
