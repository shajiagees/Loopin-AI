import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { deleteDoc, deleteField, doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  Building2,
  Bus,
  CheckCircle2,
  ClipboardList,
  LocateFixed,
  Megaphone,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { COLLEGE_CITY, COLLEGE_ID, COLLEGE_NAME, COLLEGE_SHORT_NAME } from '../seedData';
import {
  createCommunityPostDoc,
  makeSafeId,
  recordAuditLog,
  submitCampusEvent,
} from '../services/campusDb';
import { deriveStopTimings } from './BusRouteMap';
import {
  formatRoleLabel,
  type AuditLog,
  type BusRoute,
  type BusStopTiming,
  type CampusEvent,
  type Club,
  type ClubCategory,
  type College,
  type CommunityPost,
  type ContentReport,
  type EventCategory,
  type UserPublicProfile,
  type UserRole,
} from '../types';

const DCCE_LAT = 12.8855;
const DCCE_LNG = 80.021;

interface AdminDashboardsViewProps {
  user: User;
  authenticatedRole: UserRole;
  activeViewRole: UserRole;
  forcedConsoleTab?: UserRole | null;
  onClearForcedConsoleTab?: () => void;
  colleges: College[];
  events: CampusEvent[];
  clubs: Club[];
  busRoutes: BusRoute[];
  posts: CommunityPost[];
  reports: ContentReport[];
  auditLogs: AuditLog[];
  usersPublic: UserPublicProfile[];
}

export const AdminDashboardsView: React.FC<AdminDashboardsViewProps> = ({
  user,
  authenticatedRole,
  activeViewRole,
  forcedConsoleTab,
  onClearForcedConsoleTab,
  colleges,
  events,
  clubs,
  busRoutes,
  posts,
  reports,
  auditLogs,
  usersPublic,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedConsoleTab, setSelectedConsoleTab] = useState<UserRole>(
    forcedConsoleTab || activeViewRole || authenticatedRole
  );

  useEffect(() => {
    if (forcedConsoleTab) {
      setSelectedConsoleTab(forcedConsoleTab);
      onClearForcedConsoleTab?.();
    }
  }, [forcedConsoleTab, onClearForcedConsoleTab]);

  useEffect(() => {
    if (!forcedConsoleTab) {
      setSelectedConsoleTab(
        activeViewRole === 'club_coordinator' ||
          activeViewRole === 'transport_admin' ||
          activeViewRole === 'staff'
          ? activeViewRole
          : authenticatedRole
      );
    }
  }, [activeViewRole, authenticatedRole, forcedConsoleTab]);

  // Staff Console state (notices & department events)
  const [staffNoticeTitle, setStaffNoticeTitle] = useState('');
  const [staffNoticeContent, setStaffNoticeContent] = useState('');
  const [staffEventTitle, setStaffEventTitle] = useState('');
  const [staffEventCategory, setStaffEventCategory] = useState<EventCategory>('Seminars');
  const [staffEventDate, setStaffEventDate] = useState('2026-12-10');
  const [staffEventTime, setStaffEventTime] = useState('10:00');
  const [staffEventVenue, setStaffEventVenue] = useState('DCCE Seminar Hall');
  const [staffEventDesc, setStaffEventDesc] = useState('');

  // Club Staff manage/create state
  const myClubs = clubs;
  const [selectedClubId, setSelectedClubId] = useState(myClubs[0]?.id || '');
  const activeClub = clubs.find((c) => c.id === selectedClubId) || myClubs[0];
  const [clubAnnouncement, setClubAnnouncement] = useState('');
  const [clubDescription, setClubDescription] = useState('');
  const [clubActivitiesInput, setClubActivitiesInput] = useState('');
  const [newClubName, setNewClubName] = useState('');
  const [newClubCategory, setNewClubCategory] = useState<ClubCategory>('Coding');
  const [newClubDesc, setNewClubDesc] = useState('');

  // Transport Department route state (edit existing OR create new)
  const [isCreatingRoute, setIsCreatingRoute] = useState(false);
  const [confirmDeleteRoute, setConfirmDeleteRoute] = useState(false);
  const [selectedRouteId, setSelectedRouteId] = useState(busRoutes[0]?.id || '');
  const activeRoute = busRoutes.find((r) => r.id === selectedRouteId) || busRoutes[0];

  const [routeNumber, setRouteNumber] = useState(activeRoute?.routeNumber || 'D1');
  const [routeName, setRouteName] = useState(activeRoute?.name || '');
  const [distanceKm, setDistanceKm] = useState<number>(activeRoute?.distanceKm || 15);
  const [routeStatus, setRouteStatus] = useState<BusRoute['status']>(activeRoute?.status || 'on_time');
  const [delayMinutes, setDelayMinutes] = useState<number>(activeRoute?.delayMinutes || 0);
  const [nextEta, setNextEta] = useState<number>(activeRoute?.nextArrivalMinutes || 5);
  const [departureTime, setDepartureTime] = useState(activeRoute?.departureTime || '07:20');
  const [arrivalTime, setArrivalTime] = useState(activeRoute?.arrivalTime || '08:10');
  const [locationLabel, setLocationLabel] = useState(activeRoute?.currentLocationLabel || '');
  const [scheduleInput, setScheduleInput] = useState(activeRoute?.scheduleTimes.join(', ') || '');
  const [stopTimingsDraft, setStopTimingsDraft] = useState<BusStopTiming[]>(() =>
    activeRoute ? deriveStopTimings(activeRoute) : []
  );
  const [gpsTrackingMode, setGpsTrackingMode] = useState<'simulated' | 'device_gps'>(
    activeRoute?.gpsTrackingMode || (activeRoute?.isSimulated === false ? 'device_gps' : 'simulated')
  );
  const [busLat, setBusLat] = useState<number>(activeRoute?.lat ?? DCCE_LAT);
  const [busLng, setBusLng] = useState<number>(activeRoute?.lng ?? DCCE_LNG);
  const [gpsLoading, setGpsLoading] = useState(false);

  function syncRouteForm(route: BusRoute | undefined) {
    if (!route) return;
    setIsCreatingRoute(false);
    setConfirmDeleteRoute(false);
    setRouteNumber(route.routeNumber);
    setRouteName(route.name);
    setDistanceKm(route.distanceKm);
    setRouteStatus(route.status);
    setDelayMinutes(route.delayMinutes);
    setNextEta(route.nextArrivalMinutes);
    setDepartureTime(route.departureTime || route.scheduleTimes[0] || '07:20');
    setArrivalTime(route.arrivalTime || '08:10');
    setLocationLabel(route.currentLocationLabel);
    setScheduleInput(route.scheduleTimes.join(', '));
    setStopTimingsDraft(deriveStopTimings(route));
    setGpsTrackingMode(
      route.gpsTrackingMode || (route.isSimulated === false ? 'device_gps' : 'simulated')
    );
    setBusLat(route.lat ?? DCCE_LAT);
    setBusLng(route.lng ?? DCCE_LNG);
  }

  function startNewRouteDraft() {
    setIsCreatingRoute(true);
    setConfirmDeleteRoute(false);
    const nextNum = `D${busRoutes.length + 1}`;
    setRouteNumber(nextNum);
    setRouteName(`Route ${nextNum} – DCCE Express`);
    setDistanceKm(16);
    setRouteStatus('on_time');
    setDelayMinutes(0);
    setNextEta(10);
    setDepartureTime('07:15');
    setArrivalTime('08:10');
    setLocationLabel('Scheduled at Starting Point (Simulated GPS)');
    setScheduleInput('07:15, 16:30, 17:30');
    setGpsTrackingMode('simulated');
    setBusLat(12.9249);
    setBusLng(80.118);
    setStopTimingsDraft([
      { name: 'Starting Point Stop', time: '07:15', lat: 12.9249, lng: 80.118 },
      { name: 'DCCE Campus Main Gate', time: '08:10', lat: DCCE_LAT, lng: DCCE_LNG },
    ]);
  }

  useEffect(() => {
    if (!isCreatingRoute && activeRoute) {
      if (!selectedRouteId) setSelectedRouteId(activeRoute.id);
      syncRouteForm(activeRoute);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoute?.id]);

  function notify(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  }

  const effectiveTab: UserRole =
    authenticatedRole === 'college_admin'
      ? selectedConsoleTab === 'club_coordinator' ||
        selectedConsoleTab === 'transport_admin' ||
        selectedConsoleTab === 'staff'
        ? selectedConsoleTab
        : 'college_admin'
      : authenticatedRole;

  if (authenticatedRole === 'student') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Administrator Console Restricted
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Your verified role is <strong>Student</strong>. Role-based administrative consoles are enforced on both the backend and Firestore Security Rules.
        </p>
      </div>
    );
  }

  async function handleEventDecision(ev: CampusEvent, status: 'approved' | 'rejected') {
    try {
      await updateDoc(doc(db, 'events', ev.id), {
        approvalStatus: status,
        updatedAt: new Date().toISOString(),
      });
      await recordAuditLog({
        actorUid: user.uid,
        actorRole: authenticatedRole,
        action: `event_${status}`,
        targetType: 'event',
        targetId: ev.id,
        details: `${status} event "${ev.title}"`,
        source: 'ui',
      });
      notify(`Event "${ev.title}" marked ${status}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `events/${ev.id}`);
    }
  }

  async function handlePostDecision(post: CommunityPost, status: 'approved' | 'removed') {
    try {
      await updateDoc(doc(db, 'community_posts', post.id), {
        approvalStatus: status,
        updatedAt: new Date().toISOString(),
      });
      await recordAuditLog({
        actorUid: user.uid,
        actorRole: authenticatedRole,
        action: `community_post_${status}`,
        targetType: 'community_post',
        targetId: post.id,
        details: `${status} post "${post.title}"`,
        source: 'ui',
      });
      notify(`Post "${post.title}" marked ${status}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `community_posts/${post.id}`);
    }
  }

  async function handleResolveReport(rep: ContentReport, status: 'resolved' | 'dismissed') {
    try {
      await updateDoc(doc(db, 'reports', rep.id), { status });
      await recordAuditLog({
        actorUid: user.uid,
        actorRole: authenticatedRole,
        action: `report_${status}`,
        targetType: 'report',
        targetId: rep.id,
        source: 'ui',
      });
      notify(`Report ${rep.id} marked ${status}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reports/${rep.id}`);
    }
  }

  async function handleAssignRole(targetUser: UserPublicProfile, newRole: UserRole) {
    try {
      await updateDoc(doc(db, 'users_public', targetUser.uid), {
        role: newRole,
        verificationStatus: 'verified',
        requestedRole: deleteField(),
        updatedAt: new Date().toISOString(),
      });
      if (newRole !== 'student') {
        await setDoc(doc(db, 'admins', targetUser.uid), {
          uid: targetUser.uid,
          email: `${targetUser.uid}@verified-campus`,
          role: newRole,
          assignedByUid: user.uid,
          createdAt: new Date().toISOString(),
        });
      } else {
        try {
          await deleteDoc(doc(db, 'admins', targetUser.uid));
        } catch {
          // Ignore if no admin doc existed
        }
      }
      await recordAuditLog({
        actorUid: user.uid,
        actorRole: authenticatedRole,
        action: 'verify_and_assign_role',
        targetType: 'user',
        targetId: targetUser.uid,
        details: `Verified ${targetUser.displayName} (${targetUser.registerNumber || 'No ID'}) as ${formatRoleLabel(newRole)}`,
        source: 'ui',
      });
      notify(`Verified & updated ${targetUser.displayName} as ${formatRoleLabel(newRole)}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users_public/${targetUser.uid}`);
    }
  }

  async function handleSaveClubUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeClub) return;
    const activitiesList = clubActivitiesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    try {
      await updateDoc(doc(db, 'clubs', activeClub.id), {
        ...(clubDescription.trim() ? { description: clubDescription.trim() } : {}),
        ...(clubAnnouncement.trim() ? { latestAnnouncement: clubAnnouncement.trim() } : {}),
        ...(activitiesList.length > 0 ? { activities: activitiesList } : {}),
        updatedAt: new Date().toISOString(),
      });
      await recordAuditLog({
        actorUid: user.uid,
        actorRole: authenticatedRole,
        action: 'update_club_content',
        targetType: 'club',
        targetId: activeClub.id,
        source: 'ui',
      });
      setClubAnnouncement('');
      setClubDescription('');
      setClubActivitiesInput('');
      notify(`Updated ${activeClub.name}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clubs/${activeClub.id}`);
    }
  }

  async function handleCreateClub(e: React.FormEvent) {
    e.preventDefault();
    if (newClubName.trim().length < 2 || newClubDesc.trim().length < 10) {
      notify('Enter a club name and a description of at least 10 characters.');
      return;
    }
    const id = makeSafeId('club');
    const payload: Club = {
      id,
      name: newClubName.trim().slice(0, 120),
      collegeId: COLLEGE_ID,
      collegeName: COLLEGE_NAME,
      category: newClubCategory,
      description: newClubDesc.trim().slice(0, 1500),
      coordinatorName: user.displayName || 'DCCE Club Staff',
      coordinatorUid: user.uid,
      memberCount: 1,
      latestAnnouncement: 'Club launched on Loopin AI.',
      activities: ['Weekly Club Meetup'],
      verified: true,
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'clubs', id), payload);
      await recordAuditLog({
        actorUid: user.uid,
        actorRole: authenticatedRole,
        action: 'create_club',
        targetType: 'club',
        targetId: id,
        details: `Created DCCE club ${payload.name}`,
        source: 'ui',
      });
      setSelectedClubId(id);
      setNewClubName('');
      setNewClubDesc('');
      notify(`Created DCCE club "${payload.name}".`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `clubs/${id}`);
    }
  }

  async function handleStaffPublishNotice(e: React.FormEvent) {
    e.preventDefault();
    if (staffNoticeTitle.trim().length < 3 || staffNoticeContent.trim().length < 4) return;
    const post = await createCommunityPostDoc({
      authorUid: user.uid,
      authorName: user.displayName || 'DCCE Staff',
      authorRole: authenticatedRole,
      collegeName: COLLEGE_NAME,
      title: staffNoticeTitle.trim(),
      content: staffNoticeContent.trim(),
      postType: 'announcement',
      isOfficial: true,
      approvalStatus: 'approved',
    });
    await recordAuditLog({
      actorUid: user.uid,
      actorRole: authenticatedRole,
      action: 'staff_publish_notice',
      targetType: 'community_post',
      targetId: post.id,
      details: `Published official notice "${post.title}"`,
      source: 'ui',
    });
    setStaffNoticeTitle('');
    setStaffNoticeContent('');
    notify(`Official notice "${post.title}" published to DCCE Community Feed.`);
  }

  async function handleStaffPublishEvent(e: React.FormEvent) {
    e.preventDefault();
    if (
      staffEventTitle.trim().length < 3 ||
      staffEventVenue.trim().length < 2 ||
      staffEventDesc.trim().length < 10
    ) {
      notify('Enter an event title, venue, and description (at least 10 characters).');
      return;
    }
    const created = await submitCampusEvent({
      title: staffEventTitle.trim(),
      collegeId: COLLEGE_ID,
      collegeName: COLLEGE_NAME,
      category: staffEventCategory,
      date: staffEventDate,
      time: staffEventTime,
      venue: staffEventVenue.trim(),
      description: staffEventDesc.trim(),
      organizerName: user.displayName || 'DCCE Department Staff',
      organizerUid: user.uid,
      approvalStatus: 'approved',
    });
    await recordAuditLog({
      actorUid: user.uid,
      actorRole: authenticatedRole,
      action: 'staff_publish_event',
      targetType: 'event',
      targetId: created.id,
      details: `Published DCCE event "${created.title}"`,
      source: 'ui',
    });
    setStaffEventTitle('');
    setStaffEventDesc('');
    notify(`Verified event "${created.title}" published to DCCE Events.`);
  }

  function handleAddStop() {
    if (stopTimingsDraft.length >= 25) return;
    const last = stopTimingsDraft[stopTimingsDraft.length - 1];
    const [hh, mm] = (last?.time || departureTime || '08:00').split(':').map((n) => Number(n) || 0);
    const totalMins = hh * 60 + mm + 8;
    const nextTime = `${String(Math.floor(totalMins / 60) % 24).padStart(2, '0')}:${String(totalMins % 60).padStart(2, '0')}`;
    setStopTimingsDraft((prev) => [
      ...prev,
      {
        name: `DCCE Stop ${prev.length + 1}`,
        time: nextTime,
        lat: Number(((last?.lat ?? busLat) + 0.0025).toFixed(5)),
        lng: Number(((last?.lng ?? busLng) + 0.0028).toFixed(5)),
      },
    ]);
  }

  function handleUpdateStopField(idx: number, field: 'name' | 'time', value: string) {
    setStopTimingsDraft((prev) =>
      prev.map((stop, i) => (i === idx ? { ...stop, [field]: value } : stop))
    );
  }

  function handleRemoveStop(idx: number) {
    if (stopTimingsDraft.length <= 2) return;
    setStopTimingsDraft((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleCaptureLiveGps() {
    if (!navigator.geolocation) {
      notify('Browser geolocation unavailable. Retaining simulated coordinates.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusLat(Number(pos.coords.latitude.toFixed(5)));
        setBusLng(Number(pos.coords.longitude.toFixed(5)));
        setGpsTrackingMode('device_gps');
        if (!locationLabel || locationLabel.includes('Simulated')) {
          setLocationLabel('Live Device GPS Broadcast');
        }
        setGpsLoading(false);
        notify('Captured live device GPS coordinates. Save route to broadcast to students.');
      },
      () => {
        setGpsLoading(false);
        notify('Location permission denied or unavailable. Using simulated coordinates.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleSaveRoute(e: React.FormEvent) {
    e.preventDefault();
    if (!isCreatingRoute && !activeRoute) return;

    const cleanStops = stopTimingsDraft
      .map((s) => ({
        name: s.name.trim(),
        time: s.time.trim() || '08:00',
        lat: Number(s.lat) || busLat,
        lng: Number(s.lng) || busLng,
      }))
      .filter((s) => s.name.length > 0);

    if (cleanStops.length < 2) {
      notify('A bus route requires at least 2 named stops.');
      return;
    }

    const cleanNum = routeNumber.trim().slice(0, 24);
    const cleanName = routeName.trim().slice(0, 120);
    if (!cleanNum || cleanName.length < 3) {
      notify('Enter a valid route number and route name (at least 3 characters).');
      return;
    }

    const parsedSchedule = scheduleInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const nextDeparture = departureTime.trim() || cleanStops[0].time;
    const nextArrival = arrivalTime.trim() || cleanStops[cleanStops.length - 1].time;
    const nextSchedule =
      parsedSchedule.length > 0 ? parsedSchedule : [nextDeparture];

    const isSimulated = gpsTrackingMode !== 'device_gps';
    const clampedDistance = Math.min(200, Math.max(1, Number(distanceKm) || 12));
    const nowIso = new Date().toISOString();

    if (isCreatingRoute) {
      const newId = makeSafeId('bus');
      const payload: BusRoute = {
        id: newId,
        routeNumber: cleanNum,
        name: cleanName,
        collegeId: COLLEGE_ID,
        origin: cleanStops[0].name,
        destination: cleanStops[cleanStops.length - 1].name,
        departureTime: nextDeparture,
        arrivalTime: nextArrival,
        stops: cleanStops.map((s) => s.name),
        stopTimings: cleanStops,
        scheduleTimes: nextSchedule,
        nextArrivalMinutes: Math.min(360, Math.max(0, Number(nextEta) || 0)),
        status: routeStatus,
        delayMinutes: Math.min(240, Math.max(0, Number(delayMinutes) || 0)),
        currentLocationLabel:
          locationLabel.trim() || `Scheduled from ${cleanStops[0].name}`,
        distanceKm: clampedDistance,
        lat: Number(busLat),
        lng: Number(busLng),
        isSimulated,
        gpsTrackingMode,
        updatedByUid: user.uid,
        updatedAt: nowIso,
      };
      try {
        await setDoc(doc(db, 'bus_routes', newId), payload);
        await recordAuditLog({
          actorUid: user.uid,
          actorRole: authenticatedRole,
          action: 'create_bus_route',
          targetType: 'bus_route',
          targetId: newId,
          details: `Created DCCE Route ${cleanNum} (${nextDeparture}-${nextArrival}, ${cleanStops.length} stops)`,
          source: 'ui',
        });
        setSelectedRouteId(newId);
        setIsCreatingRoute(false);
        notify(`Route ${cleanNum} created by Transport Department and published live.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `bus_routes/${newId}`);
      }
      return;
    }

    if (!activeRoute) return;
    try {
      await updateDoc(doc(db, 'bus_routes', activeRoute.id), {
        routeNumber: cleanNum,
        name: cleanName,
        collegeId: COLLEGE_ID,
        distanceKm: clampedDistance,
        status: routeStatus,
        delayMinutes: Math.min(240, Math.max(0, Number(delayMinutes) || 0)),
        nextArrivalMinutes: Math.min(360, Math.max(0, Number(nextEta) || 0)),
        departureTime: nextDeparture,
        arrivalTime: nextArrival,
        origin: cleanStops[0].name,
        destination: cleanStops[cleanStops.length - 1].name,
        stops: cleanStops.map((s) => s.name),
        stopTimings: cleanStops,
        currentLocationLabel: locationLabel.trim() || activeRoute.currentLocationLabel,
        scheduleTimes: nextSchedule,
        lat: Number(busLat),
        lng: Number(busLng),
        isSimulated,
        gpsTrackingMode,
        updatedByUid: user.uid,
        updatedAt: nowIso,
      });
      await recordAuditLog({
        actorUid: user.uid,
        actorRole: authenticatedRole,
        action: 'update_bus_route',
        targetType: 'bus_route',
        targetId: activeRoute.id,
        details: `Updated Route ${cleanNum} (${nextDeparture}-${nextArrival}, ${cleanStops.length} stops, ${routeStatus} +${delayMinutes}m)`,
        source: 'ui',
      });
      notify(`Route ${cleanNum} timings & status saved. Student dashboards updated.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bus_routes/${activeRoute.id}`);
    }
  }

  async function handleDeleteRoute() {
    if (!activeRoute) return;
    try {
      await deleteDoc(doc(db, 'bus_routes', activeRoute.id));
      await recordAuditLog({
        actorUid: user.uid,
        actorRole: authenticatedRole,
        action: 'delete_bus_route',
        targetType: 'bus_route',
        targetId: activeRoute.id,
        details: `Deleted Route ${activeRoute.routeNumber} (${activeRoute.name})`,
        source: 'ui',
      });
      setConfirmDeleteRoute(false);
      const remaining = busRoutes.filter((r) => r.id !== activeRoute.id);
      setSelectedRouteId(remaining[0]?.id || '');
      notify(`Route ${activeRoute.routeNumber} removed.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `bus_routes/${activeRoute.id}`);
    }
  }

  const pendingEvents = events.filter((e) => e.approvalStatus === 'pending');
  const pendingPosts = posts.filter((p) => p.approvalStatus === 'pending' || p.reportedByCount > 0);
  const openReports = reports.filter((r) => r.status === 'open');
  const dcceCollege = colleges.find((c) => c.id === COLLEGE_ID) || colleges[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {effectiveTab === 'college_admin'
              ? 'DCCE Admin Console'
              : effectiveTab === 'staff'
              ? 'DCCE Staff Console'
              : effectiveTab === 'club_coordinator'
              ? 'DCCE Club Staff Console'
              : 'DCCE Transport Department — Bus Timings'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {COLLEGE_NAME} ({COLLEGE_SHORT_NAME}) · Role-verified operations backed by Firestore Security Rules and audit logs.
          </p>
        </div>

        {authenticatedRole === 'college_admin' && (
          <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 rounded-xl shrink-0">
            {[
              { id: 'college_admin' as UserRole, label: 'Admin' },
              { id: 'transport_admin' as UserRole, label: 'Transport Dept' },
              { id: 'staff' as UserRole, label: 'Staff' },
              { id: 'club_coordinator' as UserRole, label: 'Club Staff' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedConsoleTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  effectiveTab === tab.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      {/* College Administrator Console */}
      {effectiveTab === 'college_admin' && (
        <div className="space-y-6">
          {/* Approval Queue */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                Pending Event Approvals ({pendingEvents.length})
              </h2>
              {pendingEvents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  No pending event submissions.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pendingEvents.map((ev) => (
                    <div key={ev.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {ev.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {ev.date} · by {ev.organizerName}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleEventDecision(ev, 'approved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleEventDecision(ev, 'rejected')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Announcements & Content Moderation ({pendingPosts.length + openReports.length})
              </h2>
              {pendingPosts.length === 0 && openReports.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  No pending official notices or flagged reports.
                </p>
              ) : (
                <div className="space-y-3">
                  {pendingPosts.map((post) => (
                    <div
                      key={post.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {post.approvalStatus} · Reports: {post.reportedByCount}
                        </p>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {post.title}
                        </p>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        {post.approvalStatus !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => void handlePostDecision(post, 'approved')}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-emerald-600 rounded-md"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handlePostDecision(post, 'removed')}
                          className="px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                  {openReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 flex items-center justify-between gap-3 text-xs"
                    >
                      <span>
                        Report on {rep.postId}: {rep.reason}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(rep, 'resolved')}
                        className="px-2.5 py-1 font-medium text-indigo-700 bg-white border border-slate-200 rounded-md shrink-0"
                      >
                        Resolve
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Role Management & Single-Campus Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" />
                Campus Member Verification & Role Management ({usersPublic.length})
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {usersPublic.map((u) => {
                  const hasPendingReq = u.requestedRole && u.requestedRole !== u.role;
                  const isPending = u.verificationStatus === 'pending' || hasPendingReq;
                  return (
                    <div key={u.uid} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {u.displayName}
                          </p>
                          {u.registerNumber && (
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {u.registerNumber}
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-semibold ${
                              isPending ? 'text-orange-600 dark:text-orange-400' : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isPending ? 'Pending Verification' : 'Verified'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {u.designation || formatRoleLabel(u.role)} · {u.department || COLLEGE_NAME}
                        </p>
                        {hasPendingReq && (
                          <p className="text-[11px] font-medium text-orange-600 dark:text-orange-400 mt-0.5">
                            Requested Role: {formatRoleLabel(u.requestedRole!)} ({u.designation || 'Staff / Dept'})
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {hasPendingReq && u.uid !== user.uid && (
                          <button
                            type="button"
                            onClick={() => void handleAssignRole(u, u.requestedRole!)}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                          >
                            Verify & Approve {formatRoleLabel(u.requestedRole!)}
                          </button>
                        )}
                        <select
                          value={u.role}
                          disabled={u.uid === user.uid}
                          onChange={(e) => void handleAssignRole(u, e.target.value as UserRole)}
                          className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="student">Student</option>
                          <option value="staff">Staff</option>
                          <option value="club_coordinator">Club Staff</option>
                          <option value="transport_admin">Transport Department</option>
                          <option value="college_admin">Admin (HOD / Dean)</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-600" />
                Campus Configuration
              </h2>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {dcceCollege?.name || COLLEGE_NAME}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Code: <span className="font-mono">{dcceCollege?.shortName || COLLEGE_SHORT_NAME}</span> · City: {dcceCollege?.city || COLLEGE_CITY}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mode: Single-Institution Dedicated Campus Platform
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {busRoutes.length}
                  </p>
                  <p className="text-[11px] text-slate-500">Bus Routes</p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {clubs.length}
                  </p>
                  <p className="text-[11px] text-slate-500">DCCE Clubs</p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {events.length}
                  </p>
                  <p className="text-[11px] text-slate-500">Events</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedConsoleTab('transport_admin')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
              >
                <Bus className="w-3.5 h-3.5" />
                Open Transport Department Bus Timings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff Console */}
      {effectiveTab === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleStaffPublishNotice(e)}
            className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-indigo-600" />
              Publish Official Staff / Dept Notice
            </h2>
            <input
              type="text"
              required
              value={staffNoticeTitle}
              onChange={(e) => setStaffNoticeTitle(e.target.value)}
              placeholder="Notice headline (e.g. Exam Seating / Lab Schedule Update)..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <textarea
              rows={4}
              required
              value={staffNoticeContent}
              onChange={(e) => setStaffNoticeContent(e.target.value)}
              placeholder="Enter official announcement details for DCCE students and faculty..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
            >
              Publish Official Notice
            </button>
          </form>

          <form
            onSubmit={(e) => void handleStaffPublishEvent(e)}
            className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Publish Department Seminar / Workshop
            </h2>
            <input
              type="text"
              required
              value={staffEventTitle}
              onChange={(e) => setStaffEventTitle(e.target.value)}
              placeholder="Event title..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={staffEventCategory}
                onChange={(e) => setStaffEventCategory(e.target.value as EventCategory)}
                className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {(['Seminars', 'Workshops', 'Symposiums', 'Technical', 'Hackathons', 'Cultural', 'Sports'] as EventCategory[]).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="date"
                required
                value={staffEventDate}
                onChange={(e) => setStaffEventDate(e.target.value)}
                className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <input
                type="time"
                required
                value={staffEventTime}
                onChange={(e) => setStaffEventTime(e.target.value)}
                className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <input
              type="text"
              required
              value={staffEventVenue}
              onChange={(e) => setStaffEventVenue(e.target.value)}
              placeholder="Campus venue..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <textarea
              rows={2}
              required
              value={staffEventDesc}
              onChange={(e) => setStaffEventDesc(e.target.value)}
              placeholder="Event details and eligibility..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
            >
              Publish Verified Event
            </button>
          </form>

          <div className="lg:col-span-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Bus className="w-4 h-4 text-indigo-600" />
              DCCE Transport Department Bus Schedule Summary
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {busRoutes.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-xs space-y-1"
                >
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Route {r.routeNumber} · {r.origin}
                  </p>
                  <p className="font-mono text-slate-600 dark:text-slate-300">
                    Dep {r.departureTime || r.scheduleTimes[0]} · Arr {r.arrivalTime || '—'}
                  </p>
                  <p className="text-slate-500 capitalize">
                    {r.status.replace('_', ' ')} ({r.delayMinutes > 0 ? `+${r.delayMinutes}m` : 'On Schedule'})
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Club Staff Console */}
      {effectiveTab === 'club_coordinator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleSaveClubUpdate(e)}
            className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Manage DCCE Club Details & Announcements
            </h2>
            {myClubs.length === 0 ? (
              <p className="text-xs text-slate-500">No DCCE clubs available yet.</p>
            ) : (
              <>
                <select
                  value={selectedClubId}
                  onChange={(e) => setSelectedClubId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {myClubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.category})
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  value={clubDescription}
                  onChange={(e) => setClubDescription(e.target.value)}
                  placeholder={activeClub?.description || 'Update club description...'}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="text"
                  value={clubAnnouncement}
                  onChange={(e) => setClubAnnouncement(e.target.value)}
                  placeholder={activeClub?.latestAnnouncement || 'Publish new club announcement...'}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="text"
                  value={clubActivitiesInput}
                  onChange={(e) => setClubActivitiesInput(e.target.value)}
                  placeholder="Regular activities (comma-separated, optional)..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                >
                  Save Club Update
                </button>
              </>
            )}
          </form>

          <form
            onSubmit={(e) => void handleCreateClub(e)}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Plus className="w-4 h-4 text-indigo-600" />
              Create New DCCE Club
            </h2>
            <input
              type="text"
              required
              value={newClubName}
              onChange={(e) => setNewClubName(e.target.value)}
              placeholder="Club name (e.g. DCCE AI Society)"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <select
              value={newClubCategory}
              onChange={(e) => setNewClubCategory(e.target.value as ClubCategory)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              {(['Coding', 'Robotics', 'Photography', 'Music', 'Dance', 'Sports', 'Environment', 'Entrepreneurship'] as ClubCategory[]).map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <textarea
              rows={3}
              required
              value={newClubDesc}
              onChange={(e) => setNewClubDesc(e.target.value)}
              placeholder="Club mission and student activities..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
            <button
              type="submit"
              className="w-full py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
            >
              Launch DCCE Club
            </button>
          </form>
        </div>
      )}

      {/* Transport Department Console */}
      {effectiveTab === 'transport_admin' && (
        <form
          onSubmit={(e) => void handleSaveRoute(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 max-w-3xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Bus className="w-4 h-4 text-indigo-600" />
                {isCreatingRoute
                  ? 'Add New DCCE Bus Route & Schedule'
                  : 'Set Bus Departure, Arrival & Stop Timings'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Changes saved by the Transport Department update student schedules and Lumi AI immediately.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!isCreatingRoute ? (
                <button
                  type="button"
                  onClick={startNewRouteDraft}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add New Bus Route
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => syncRouteForm(activeRoute)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Cancel New Route
                </button>
              )}
            </div>
          </div>

          {!isCreatingRoute && busRoutes.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={selectedRouteId}
                onChange={(e) => {
                  const r = busRoutes.find((b) => b.id === e.target.value);
                  setSelectedRouteId(e.target.value);
                  syncRouteForm(r);
                }}
                className="flex-1 px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {busRoutes.map((r) => (
                  <option key={r.id} value={r.id}>
                    Route {r.routeNumber} · {r.name} ({r.departureTime || r.scheduleTimes[0]}–{r.arrivalTime || '—'})
                  </option>
                ))}
              </select>

              {busRoutes.length > 1 && !confirmDeleteRoute && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteRoute(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Route
                </button>
              )}
              {confirmDeleteRoute && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleDeleteRoute()}
                    className="px-3 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRoute(false)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    Keep
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-500 mb-1">Route Number</label>
              <input
                type="text"
                required
                value={routeNumber}
                onChange={(e) => setRouteNumber(e.target.value)}
                placeholder="D1"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="sm:col-span-6">
              <label className="block text-xs text-slate-500 mb-1">Route Name</label>
              <input
                type="text"
                required
                value={routeName}
                onChange={(e) => setRouteName(e.target.value)}
                placeholder="Tambaram – Padappai DCCE Express"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-500 mb-1">Distance (km)</label>
              <input
                type="number"
                required
                min={1}
                max={200}
                step="0.5"
                value={distanceKm}
                onChange={(e) => setDistanceKm(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Status</label>
              <select
                value={routeStatus}
                onChange={(e) => setRouteStatus(e.target.value as BusRoute['status'])}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="on_time">On Time</option>
                <option value="delayed">Delayed</option>
                <option value="rerouted">Rerouted</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Delay (min)</label>
              <input
                type="number"
                min={0}
                max={180}
                value={delayMinutes}
                onChange={(e) => setDelayMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Next Arrival (min)</label>
              <input
                type="number"
                min={0}
                max={180}
                value={nextEta}
                onChange={(e) => setNextEta(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Morning Departure Time</label>
              <input
                type="time"
                required
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">DCCE Campus Arrival Time</label>
              <input
                type="time"
                required
                value={arrivalTime}
                onChange={(e) => setArrivalTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Current Location Label</label>
              <input
                type="text"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="Approaching Padappai Bazaar (Simulated)"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Daily Departure Cycles (comma-separated)
              </label>
              <input
                type="text"
                value={scheduleInput}
                onChange={(e) => setScheduleInput(e.target.value)}
                placeholder="07:20, 08:15, 16:30, 17:30"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {/* Individual Stop Timings Editor */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Individual Bus Stop Timings ({stopTimingsDraft.length})
              </label>
              <button
                type="button"
                onClick={handleAddStop}
                disabled={stopTimingsDraft.length >= 25}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 rounded-md hover:bg-indigo-100 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Stop
              </button>
            </div>
            <div className="space-y-2">
              {stopTimingsDraft.map((stop, idx) => (
                <div key={`stop_${idx}`} className="flex items-center gap-2">
                  <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    required
                    value={stop.name}
                    onChange={(e) => handleUpdateStopField(idx, 'name', e.target.value)}
                    placeholder="Stop name"
                    className="flex-1 min-w-0 px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="time"
                    required
                    value={stop.time}
                    onChange={(e) => handleUpdateStopField(idx, 'time', e.target.value)}
                    className="w-32 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0"
                  />
                  <button
                    type="button"
                    disabled={stopTimingsDraft.length <= 2}
                    onClick={() => handleRemoveStop(idx)}
                    aria-label={`Remove stop ${stop.name}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 rounded-lg shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* GPS Tracking Source Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={gpsLoading}
                onClick={handleCaptureLiveGps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                {gpsLoading ? 'Reading Device GPS...' : 'Use Live Device GPS'}
              </button>
              {gpsTrackingMode === 'device_gps' && (
                <button
                  type="button"
                  onClick={() => setGpsTrackingMode('simulated')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Switch to Simulated DEMO
                </button>
              )}
              <span className="text-[11px] font-mono text-slate-500">
                {gpsTrackingMode === 'device_gps' ? 'LIVE GPS' : 'SIMULATED'} ({busLat.toFixed(4)}, {busLng.toFixed(4)})
              </span>
            </div>

            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shrink-0"
            >
              {isCreatingRoute ? 'Create Bus Route & Publish' : 'Save Bus Timings & Broadcast'}
            </button>
          </div>
        </form>
      )}

      {/* Audit Logs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-indigo-600" />
          Administrative & Lumi Audit Trail
        </h2>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No audit entries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Source</th>
                  <th className="py-2 pr-4 font-medium">Action</th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.slice(0, 12).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">{log.actorRole}</td>
                    <td className="py-2 pr-4 font-mono whitespace-nowrap">{log.source}</td>
                    <td className="py-2 pr-4 font-medium whitespace-nowrap">{log.action}</td>
                    <td className="py-2 text-slate-600 dark:text-slate-300">
                      {log.details || log.targetId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
