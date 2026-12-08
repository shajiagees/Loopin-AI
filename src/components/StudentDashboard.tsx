import React, { useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Bus,
  Calendar,
  Megaphone,
  Shield,
  Users,
} from 'lucide-react';
import { CAMPUS_HERO_URL } from '../seedData';
import { deriveStopTimings } from './BusRouteMap';
import {
  formatRoleLabel,
  type BusRoute,
  type CampusEvent,
  type Club,
  type CommunityPost,
  type NavSection,
  type UserPrivateProfile,
  type UserPublicProfile,
  type UserReminder,
  type UserRole,
} from '../types';

interface StudentDashboardProps {
  publicProfile: UserPublicProfile;
  privateProfile: UserPrivateProfile;
  activeViewRole: UserRole;
  events: CampusEvent[];
  busRoutes: BusRoute[];
  clubs: Club[];
  posts: CommunityPost[];
  reminders: UserReminder[];
  onNavigate: (tab: NavSection) => void;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  publicProfile,
  privateProfile,
  activeViewRole,
  events,
  busRoutes,
  clubs,
  posts,
  reminders,
  onNavigate,
}) => {
  const [heroError, setHeroError] = useState(false);

  const savedEvents = events.filter(
    (e) => e.approvalStatus === 'approved' && privateProfile.savedEventIds.includes(e.id)
  );
  const upcomingEvents = events.filter((e) => e.approvalStatus === 'approved').slice(0, 4);
  const favoriteRoutes = busRoutes.filter((r) => privateProfile.favoriteBusRouteIds.includes(r.id));
  const nextBus = favoriteRoutes[0] || busRoutes[0];
  const followedClubs = clubs.filter((c) => privateProfile.followedClubIds.includes(c.id));
  const announcements = posts
    .filter((p) => p.approvalStatus === 'approved' && (p.isOfficial || p.postType === 'announcement'))
    .slice(0, 3);
  const activeReminders = reminders.filter((r) => !r.completed).slice(0, 4);

  const isCommuteFirst = privateProfile.homeLayout === 'commute_first';
  const isVerifiedAccount = publicProfile.verificationStatus !== 'pending';

  return (
    <div className="space-y-6">
      {/* Hero & Direct Workspace Navigation */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>
                {publicProfile.collegeName} · {publicProfile.designation || formatRoleLabel(activeViewRole)} ·{' '}
                {publicProfile.department || 'Campus Member'}
              </span>
              {publicProfile.registerNumber && (
                <span className="font-mono text-slate-600 dark:text-slate-300">
                  ID: {publicProfile.registerNumber}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  isVerifiedAccount
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-orange-600 dark:text-orange-400'
                }`}
              >
                <BadgeCheck className="w-3.5 h-3.5" />
                {isVerifiedAccount ? 'Verified Profile' : 'Pending Verification'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
              Welcome back, {publicProfile.displayName}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
              Your campus. Your community. Your AI. Manage DCCE Transport Department bus timings, campus events, clubs, and scheduled reminders from one workspace.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('bus')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
            >
              <Bus className="w-3.5 h-3.5" />
              Bus Timings & Map
            </button>
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <Calendar className="w-3.5 h-3.5" />
              Campus Events
            </button>
            {activeViewRole !== 'student' && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 rounded-lg transition-colors"
              >
                <Shield className="w-3.5 h-3.5" />
                Open {formatRoleLabel(activeViewRole)} Console
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[220px]">
          {!heroError ? (
            <img
              src={CAMPUS_HERO_URL}
              alt="Smart Campus Plaza"
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-800 to-indigo-950 flex items-center justify-center p-6 text-white">
              <span className="text-sm font-medium">Dhaanish Chennai College of Engineering</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex flex-col justify-end p-5 text-white">
            <p className="text-xs font-medium text-slate-200">
              Dhaanish Chennai College of Engineering
            </p>
            <p className="text-base font-semibold mt-0.5">
              Transport Dept Bus Timings · Verified Events & Campus Clubs
            </p>
          </div>
        </div>
      </section>

      {/* Summary Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('events')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Saved Events</span>
            <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {savedEvents.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {upcomingEvents.length} verified upcoming
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('bus')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Next Bus ETA ({nextBus?.isSimulated === false && nextBus?.gpsTrackingMode === 'device_gps' ? 'GPS' : 'Sim'})
            </span>
            <Bus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {nextBus ? `${nextBus.nextArrivalMinutes} min` : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            {nextBus
              ? `Route ${nextBus.routeNumber} · ${nextBus.departureTime || nextBus.scheduleTimes[0]}–${nextBus.arrivalTime || '—'} · ${nextBus.status.replace('_', ' ')}`
              : 'No route selected'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notifications')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Active Reminders</span>
            <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {activeReminders.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Synced with Lumi AI
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('clubs')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Followed Clubs</span>
            <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {followedClubs.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {clubs.length} verified DCCE clubs
          </p>
        </button>
      </section>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Bus + Announcements or Events */}
        <div className="lg:col-span-7 space-y-6">
          {isCommuteFirst && nextBus && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Favorite Bus Routes (Simulated DEMO)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('bus')}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Open Bus Tracker <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(favoriteRoutes.length > 0 ? favoriteRoutes : busRoutes.slice(0, 2)).map((route) => {
                  const stops = deriveStopTimings(route);
                  return (
                    <div key={route.id} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          Route {route.routeNumber} · {route.name}
                        </p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          Dep {route.departureTime || route.scheduleTimes[0]} · Arr {route.arrivalTime || stops[stops.length - 1]?.time} ·{' '}
                          {route.isSimulated || route.gpsTrackingMode !== 'device_gps' ? 'SIMULATED' : 'LIVE GPS'}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {stops.slice(0, 3).map((s) => `${s.name} (${s.time})`).join(' -> ')}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                        {route.nextArrivalMinutes}m
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Upcoming & Saved Events */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Upcoming & Saved Campus Events
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                Explore all <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingEvents.map((ev) => {
                const isSaved = privateProfile.savedEventIds.includes(ev.id);
                return (
                  <div key={ev.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ev.category} · {ev.collegeName} · {isSaved ? 'Saved' : 'Verified'}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ev.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {ev.date} · {ev.time} · {ev.venue}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('events')}
                      className="px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      View Event
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Official Announcements */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Campus Announcements
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('community')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
              >
                Open Feed
              </button>
            </div>
            <div className="space-y-3">
              {announcements.map((post) => (
                <div
                  key={post.id}
                  className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1"
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {post.collegeName} · Official Notice
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {post.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {post.content}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Transit, Reminders, Followed Clubs */}
        <div className="lg:col-span-5 space-y-6">
          {!isCommuteFirst && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Favorite Bus Routes (SIMULATED)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('bus')}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Live Map
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(favoriteRoutes.length > 0 ? favoriteRoutes : busRoutes.slice(0, 2)).map((route) => {
                  const stops = deriveStopTimings(route);
                  return (
                    <div key={route.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {route.routeNumber} · {route.origin} to {route.destination}
                        </p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          Dep {route.departureTime || route.scheduleTimes[0]} · Arr {route.arrivalTime || stops[stops.length - 1]?.time} ·{' '}
                          {route.status.replace('_', ' ')}
                          {route.delayMinutes > 0 ? ` (+${route.delayMinutes}m)` : ''} ·{' '}
                          {route.isSimulated || route.gpsTrackingMode !== 'device_gps' ? 'DEMO' : 'GPS'}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {stops.map((s) => `${s.name} ${s.time}`).join(' · ')}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                        {route.nextArrivalMinutes}m
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Upcoming Reminders */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Upcoming Reminders
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
              >
                Manage
              </button>
            </div>
            {activeReminders.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                No active reminders. Schedule one under Notifications.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeReminders.map((rem) => (
                  <div key={rem.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {rem.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        {rem.remindAt} · {rem.createdByLumi ? 'Created by Lumi' : rem.type}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Followed Clubs */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Followed Clubs
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('clubs')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
              >
                Discover
              </button>
            </div>
            {followedClubs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                You are not following any clubs yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {followedClubs.map((club) => (
                  <div
                    key={club.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1"
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {club.category} · {club.collegeName}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {club.name}
                    </p>
                    {club.latestAnnouncement && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {club.latestAnnouncement}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
