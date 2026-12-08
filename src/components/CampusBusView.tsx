import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  BellPlus,
  CheckCircle2,
  Clock,
  Navigation,
  Search,
  Settings2,
  Star,
} from 'lucide-react';
import { COLLEGE_NAME } from '../seedData';
import { createReminderDoc, updatePrivateProfile } from '../services/campusDb';
import type { BusRoute, UserPrivateProfile } from '../types';
import { BusRouteMap, deriveStopTimings } from './BusRouteMap';

interface CampusBusViewProps {
  user: User;
  privateProfile: UserPrivateProfile;
  busRoutes: BusRoute[];
  canManageTransport?: boolean;
  onOpenTransportDept?: () => void;
}

export const CampusBusView: React.FC<CampusBusViewProps> = ({
  user,
  privateProfile,
  busRoutes,
  canManageTransport = false,
  onOpenTransportDept,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState<string>(busRoutes[0]?.id || '');
  const [selectedStop, setSelectedStop] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);

  const filteredRoutes = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return busRoutes.filter((r) => {
      if (!q) return true;
      return (
        r.routeNumber.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.origin.toLowerCase().includes(q) ||
        r.destination.toLowerCase().includes(q) ||
        r.stops.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [busRoutes, searchQuery]);

  const activeRoute =
    filteredRoutes.find((r) => r.id === selectedRouteId) || filteredRoutes[0] || busRoutes[0];

  const stopTimings = useMemo(
    () => (activeRoute ? deriveStopTimings(activeRoute) : []),
    [activeRoute]
  );

  const activeStop =
    activeRoute && activeRoute.stops.includes(selectedStop)
      ? selectedStop
      : activeRoute?.stops[0] || '';

  async function toggleFavorite(routeId: string) {
    const exists = privateProfile.favoriteBusRouteIds.includes(routeId);
    const next = exists
      ? privateProfile.favoriteBusRouteIds.filter((id) => id !== routeId)
      : [...privateProfile.favoriteBusRouteIds, routeId];
    await updatePrivateProfile(user.uid, { favoriteBusRouteIds: next });
  }

  async function scheduleBusReminder(route: BusRoute) {
    const d = new Date(Date.now() + Math.max(1, route.nextArrivalMinutes - 5) * 60000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const remindAt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;

    await createReminderDoc(user.uid, {
      title: `Board Bus ${route.routeNumber} at ${activeStop || route.origin}`,
      type: 'bus',
      targetId: route.id,
      remindAt,
      priority: route.status === 'delayed' ? 'high' : 'medium',
      completed: false,
      triggered: false,
      createdByLumi: false,
    });
    setToast(
      `Reminder scheduled for ${remindAt} before Bus ${route.routeNumber} arrives at ${activeStop || route.origin}.`
    );
    setTimeout(() => setToast(null), 4000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            DCCE Campus Bus & Live Route Map
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {COLLEGE_NAME} Transport Department fleet schedules, stop timings, and OpenStreetMap routes. Clearly labeled SIMULATED when live GPS is offline.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
          {canManageTransport && onOpenTransportDept && (
            <button
              type="button"
              onClick={onOpenTransportDept}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 border border-indigo-200 dark:border-indigo-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Transport Dept: Set Bus Timings
            </button>
          )}
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
          {toast}
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search DCCE bus route number, stop (e.g. Tambaram, Padappai, Guindy), or timing..."
          aria-label="Search bus routes"
          className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Route List */}
        <div className="lg:col-span-4 space-y-3">
          {filteredRoutes.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No bus routes match your filter.
            </div>
          ) : (
            filteredRoutes.map((route) => {
              const isSelected = activeRoute?.id === route.id;
              const isFav = privateProfile.favoriteBusRouteIds.includes(route.id);
              const dep = route.departureTime || route.scheduleTimes[0] || '08:00';
              const arr = route.arrivalTime || '—';
              return (
                <div
                  key={route.id}
                  onClick={() => {
                    setSelectedRouteId(route.id);
                    setSelectedStop(route.stops[0] || '');
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedRouteId(route.id);
                    }
                  }}
                  className={`cursor-pointer bg-white dark:bg-slate-900 border rounded-xl p-4 transition-colors space-y-2.5 ${
                    isSelected
                      ? 'border-indigo-600 dark:border-indigo-500 ring-1 ring-indigo-600/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Route {route.routeNumber} ·{' '}
                        {route.isSimulated || route.gpsTrackingMode !== 'device_gps'
                          ? 'SIMULATED'
                          : 'LIVE GPS'}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {route.name}
                      </h3>
                      <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        Dep {dep} · Arr {arr}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFavorite(route.id);
                      }}
                      aria-label={isFav ? 'Remove favorite route' : 'Favorite route'}
                      className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                        isFav
                          ? 'text-amber-600 border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800'
                          : 'text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-600'
                      }`}
                    >
                      <Star className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      {route.status === 'on_time' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      )}
                      <span
                        className={
                          route.status === 'on_time'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {route.status === 'on_time'
                          ? 'On Time'
                          : `${route.status.toUpperCase()} (+${route.delayMinutes}m)`}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 font-semibold">
                      ETA {route.nextArrivalMinutes} min
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Route Details, OpenStreetMap & Stop Timings */}
        {activeRoute && (
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Route {activeRoute.routeNumber} · {activeRoute.distanceKm} km ·{' '}
                  {activeRoute.isSimulated || activeRoute.gpsTrackingMode !== 'device_gps'
                    ? 'SIMULATED TRACKING (DEMO)'
                    : 'LIVE DEVICE GPS'}
                </p>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {activeRoute.origin} to {activeRoute.destination}
                </h2>
                <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-1">
                  Departure: {activeRoute.departureTime || activeRoute.scheduleTimes[0] || '08:00'} ·
                  Arrival: {activeRoute.arrivalTime || '—'} · Next ETA: {activeRoute.nextArrivalMinutes} min
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>{activeRoute.currentLocationLabel}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void scheduleBusReminder(activeRoute)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <BellPlus className="w-3.5 h-3.5" />
                Remind Before Arrival
              </button>
            </div>

            {activeRoute.status !== 'on_time' && activeRoute.alternativeRouteNumber && (
              <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
                <span>
                  Delay notice (+{activeRoute.delayMinutes} min). Suggested alternative route:{' '}
                  <strong>Route {activeRoute.alternativeRouteNumber}</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const alt = busRoutes.find(
                      (r) =>
                        r.routeNumber.toLowerCase() ===
                        activeRoute.alternativeRouteNumber?.toLowerCase()
                    );
                    if (alt) {
                      setSelectedRouteId(alt.id);
                      setSelectedStop(alt.stops[0] || '');
                    }
                  }}
                  className="font-semibold underline whitespace-nowrap shrink-0"
                >
                  View Route {activeRoute.alternativeRouteNumber}
                </button>
              </div>
            )}

            {/* Interactive OpenStreetMap */}
            <BusRouteMap
              route={activeRoute}
              selectedStop={activeStop}
              onSelectStop={(stopName) => setSelectedStop(stopName)}
            />

            {/* Individual Stop Timings Table */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Individual Stop Timings
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Click any stop to inspect on map
                </span>
              </div>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 px-3 font-medium">#</th>
                      <th className="py-2 px-3 font-medium">Stop Name</th>
                      <th className="py-2 px-3 font-medium text-right">Scheduled Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {stopTimings.map((st, idx) => {
                      const isSelected = st.name === activeStop;
                      return (
                        <tr
                          key={`${st.name}_${idx}`}
                          onClick={() => setSelectedStop(st.name)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                            {st.name}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {st.time}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Departure Cycles */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                All Daily Departures from {activeRoute.origin}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {activeRoute.scheduleTimes.map((time) => (
                  <span
                    key={time}
                    className="px-2.5 py-1 text-xs font-mono tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-md"
                  >
                    {time}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Last updated: <span className="font-mono">{new Date(activeRoute.updatedAt).toLocaleString()}</span>
              </span>
              <span>
                {activeRoute.isSimulated || activeRoute.gpsTrackingMode !== 'device_gps'
                  ? 'Simulated Data (DEMO)'
                  : 'Live GPS'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
