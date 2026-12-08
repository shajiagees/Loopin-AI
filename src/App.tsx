import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Bell,
  BellRing,
  Bus,
  Calendar,
  Compass,
  Eye,
  EyeOff,
  Home,
  Loader2,
  Lock,
  Menu,
  MessageSquare,
  Shield,
  Sparkles,
  User as UserIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AdminDashboardsView } from './components/AdminDashboardsView';
import { CampusBusView } from './components/CampusBusView';
import { ClubsView } from './components/ClubsView';
import { CommunityView } from './components/CommunityView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EventsView } from './components/EventsView';
import { LumiAssistant } from './components/LumiAssistant';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { StudentDashboard } from './components/StudentDashboard';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import {
  CAMPUS_HERO_URL,
  COLLEGE_NAME,
  LUMI_AVATAR_URL,
  SAMPLE_BUS_ROUTES,
  SAMPLE_CLUBS,
  SAMPLE_COLLEGES,
  SAMPLE_EVENTS,
  SAMPLE_POSTS,
} from './seedData';
import {
  createNotificationDoc,
  ensureUserProfile,
  makeSafeId,
  seedCampusDataIfEmpty,
  updatePublicProfile,
  updateReminderDoc,
  type RegistrationProfileMeta,
} from './services/campusDb';
import {
  getPriorityTheme,
  parseReminderTimestamp,
  playAlertTone,
  registerNotificationWorker,
  showSystemNotification,
  syncRemindersWithServiceWorker,
} from './services/notificationEngine';
import {
  formatRoleLabel,
  type AuditLog,
  type BusRoute,
  type CampusEvent,
  type Club,
  type College,
  type CommunityPost,
  type ContentReport,
  type LumiChatMessage,
  type NavSection,
  type PopupAlert,
  type UserNotification,
  type UserPrivateProfile,
  type UserPublicProfile,
  type UserReminder,
  type UserRole,
} from './types';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'lumi', label: 'Lumi AI', icon: Sparkles },
  { id: 'bus', label: 'Campus Bus', icon: Bus },
  { id: 'events', label: 'Events', icon: Calendar },
  { id: 'clubs', label: 'Clubs', icon: Users },
  { id: 'community', label: 'Community', icon: MessageSquare },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile', icon: UserIcon },
];

const PORTAL_ROLE_OPTIONS: Array<{
  role: UserRole;
  label: string;
  defaultDesignation: string;
  designations: string[];
}> = [
  {
    role: 'student',
    label: 'Student',
    defaultDesignation: 'Student',
    designations: ['Student', 'Class Representative'],
  },
  {
    role: 'staff',
    label: 'Staff',
    defaultDesignation: 'Assistant Professor',
    designations: ['Assistant Professor', 'Associate Professor', 'Professor', 'Lab Staff'],
  },
  {
    role: 'club_coordinator',
    label: 'Club Staff',
    defaultDesignation: 'Club Staff Coordinator',
    designations: ['Club Staff Coordinator', 'Faculty Advisor'],
  },
  {
    role: 'transport_admin',
    label: 'Transport Dept',
    defaultDesignation: 'Transport Officer',
    designations: ['Transport Officer', 'Bus Fleet Supervisor'],
  },
  {
    role: 'college_admin',
    label: 'Admin (HOD / Dean)',
    defaultDesignation: 'HOD',
    designations: ['HOD', 'Dean', 'Principal', 'College Admin'],
  },
];

function normalizeLoginEmail(identifier: string): string {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) return trimmed.toLowerCase();
  const cleanReg = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${cleanReg}@dcce.loopin.edu`;
}

const ACCENT_MAP: Record<string, { primary: string; hover: string }> = {
  indigo: { primary: '#4f46e5', hover: '#4338ca' },
  emerald: { primary: '#059669', hover: '#047857' },
  amber: { primary: '#d97706', hover: '#b45309' },
  rose: { primary: '#e11d48', hover: '#be123c' },
};

function LoopinAppShell() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Login / Register state
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [portalRole, setPortalRole] = useState<UserRole>('student');
  const [designation, setDesignation] = useState('Student');
  const [fullName, setFullName] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [department, setDepartment] = useState('Computer Science & Engineering');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [personalPassword, setPersonalPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Onboarding backfill state for Google users missing registerNumber
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [onboardingRegNo, setOnboardingRegNo] = useState('');
  const [onboardingRole, setOnboardingRole] = useState<UserRole>('student');
  const [onboardingDesignation, setOnboardingDesignation] = useState('Student');
  const [onboardingDept, setOnboardingDept] = useState('Computer Science & Engineering');
  const [onboardingPassword, setOnboardingPassword] = useState('');

  const [publicProfile, setPublicProfile] = useState<UserPublicProfile | null>(null);
  const [privateProfile, setPrivateProfile] = useState<UserPrivateProfile | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);

  const [activeTab, setActiveTab] = useState<NavSection>('home');
  const [adminConsoleTab, setAdminConsoleTab] = useState<UserRole | null>(null);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const [lumiMessages, setLumiMessages] = useState<LumiChatMessage[]>([]);

  // Live Firestore collections (fall back to sample display only if Firestore is not yet seeded by an admin)
  const [colleges, setColleges] = useState<College[]>(SAMPLE_COLLEGES);
  const [events, setEvents] = useState<CampusEvent[]>(SAMPLE_EVENTS);
  const [clubs, setClubs] = useState<Club[]>(SAMPLE_CLUBS);
  const [busRoutes, setBusRoutes] = useState<BusRoute[]>(SAMPLE_BUS_ROUTES);
  const [posts, setPosts] = useState<CommunityPost[]>(SAMPLE_POSTS);
  const [reminders, setReminders] = useState<UserReminder[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [usersPublic, setUsersPublic] = useState<UserPublicProfile[]>([]);
  const [popupAlerts, setPopupAlerts] = useState<PopupAlert[]>([]);

  const privateProfileRef = useRef<UserPrivateProfile | null>(null);
  privateProfileRef.current = privateProfile;

  const pendingRegistrationRef = useRef<RegistrationProfileMeta | undefined>(undefined);
  const firedReminderIdsRef = useRef<Set<string>>(new Set());
  const initialPopupShownRef = useRef<boolean>(false);

  const dismissPopupAlert = useCallback((id: string) => {
    setPopupAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const triggerPopupAlert = useCallback(
    (alert: Omit<PopupAlert, 'id' | 'createdAt'>, forceDisplay = false) => {
      const priv = privateProfileRef.current;
      if (priv?.dndEnabled && !forceDisplay) return;
      const id = makeSafeId('pop');
      const item: PopupAlert = {
        ...alert,
        id,
        createdAt: new Date().toISOString(),
      };
      if (priv?.soundEnabled && !priv?.dndEnabled) {
        playAlertTone();
      }
      setPopupAlerts((prev) => [item, ...prev].slice(0, 3));
      setTimeout(() => {
        setPopupAlerts((prev) => prev.filter((a) => a.id !== id));
      }, 9000);
    },
    []
  );

  const triggerPopupAlertRef = useRef(triggerPopupAlert);
  triggerPopupAlertRef.current = triggerPopupAlert;

  useEffect(() => {
    void registerNotificationWorker();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (user) {
        try {
          const meta = pendingRegistrationRef.current;
          pendingRegistrationRef.current = undefined;
          const { publicProfile: pub, privateProfile: priv } = await ensureUserProfile(user, meta);
          setPublicProfile(pub);
          setPrivateProfile(priv);
          await seedCampusDataIfEmpty(user, pub.role);
        } catch (err) {
          console.error('Profile initialization error:', err);
          setSignInError(err instanceof Error ? err.message : 'Unable to initialize campus profile.');
        }
      } else {
        setPublicProfile(null);
        setPrivateProfile(null);
        setPreviewRole(null);
        initialPopupShownRef.current = false;
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Apply theme, font size, high contrast, and accent color
  useEffect(() => {
    const html = document.documentElement;
    if (privateProfile?.themeMode === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }

    html.classList.toggle('high-contrast', Boolean(privateProfile?.highContrast));
    html.classList.toggle('font-compact', privateProfile?.fontSize === 'compact');
    html.classList.toggle('font-large', privateProfile?.fontSize === 'large');

    const accent = ACCENT_MAP[privateProfile?.accentColor || 'indigo'] || ACCENT_MAP.indigo;
    html.style.setProperty('--accent-primary', accent.primary);
    html.style.setProperty('--accent-hover', accent.hover);
  }, [privateProfile]);

  // Attach Firestore listeners only when auth is ready & user is authenticated
  useEffect(() => {
    if (!authReady || !authUser) return;

    const uid = authUser.uid;
    const isBootstrapAdmin = authUser.email === 'shajiagees@gmail.com' && authUser.emailVerified;
    const isCollegeAdminUser = isBootstrapAdmin || publicProfile?.role === 'college_admin';

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(doc(db, 'users_public', uid), (snap) => {
        if (snap.exists()) setPublicProfile(snap.data() as UserPublicProfile);
      }, (err) => handleFirestoreError(err, OperationType.GET, `users_public/${uid}`))
    );

    unsubs.push(
      onSnapshot(doc(db, 'users', uid, 'private', 'info'), (snap) => {
        if (snap.exists()) setPrivateProfile(snap.data() as UserPrivateProfile);
      }, (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`))
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'colleges'), where('verified', '==', true)),
        (snap) => {
          if (!snap.empty) setColleges(snap.docs.map((d) => d.data() as College));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'colleges')
      )
    );

    let eventsInitialized = false;
    const seenEventIds = new Set<string>();
    const eventsQuery = isCollegeAdminUser
      ? query(collection(db, 'events'))
      : query(collection(db, 'events'), where('approvalStatus', '==', 'approved'));
    unsubs.push(
      onSnapshot(
        eventsQuery,
        (snap) => {
          if (!snap.empty) {
            const list = snap.docs.map((d) => d.data() as CampusEvent);
            setEvents(list);
            if (!eventsInitialized) {
              list.forEach((ev) => seenEventIds.add(ev.id));
              eventsInitialized = true;
            } else {
              for (const ev of list) {
                if (ev.approvalStatus === 'approved' && !seenEventIds.has(ev.id)) {
                  seenEventIds.add(ev.id);
                  const title = `New Upcoming Event: ${ev.title}`;
                  const msg = `${ev.collegeName} · ${ev.date} at ${ev.time} (${ev.venue})`;
                  triggerPopupAlertRef.current({
                    title,
                    message: msg,
                    category: 'event',
                    priority: 'normal',
                  });
                  void createNotificationDoc(uid, {
                    title,
                    message: msg,
                    category: 'event',
                    priority: 'normal',
                    read: false,
                  });
                  if (!privateProfileRef.current?.dndEnabled) {
                    void showSystemNotification({ title, body: msg, tag: `evt_${ev.id}` });
                  }
                }
              }
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'events')
      )
    );

    let clubsInitialized = false;
    const prevClubAnnouncements = new Map<string, string>();
    unsubs.push(
      onSnapshot(
        query(collection(db, 'clubs'), where('verified', '==', true)),
        (snap) => {
          if (!snap.empty) {
            const list = snap.docs.map((d) => d.data() as Club);
            setClubs(list);
            if (!clubsInitialized) {
              list.forEach((c) => prevClubAnnouncements.set(c.id, c.latestAnnouncement || ''));
              clubsInitialized = true;
            } else {
              const priv = privateProfileRef.current;
              const followed = priv?.followedClubIds || [];
              const muted = priv?.mutedClubIds || [];
              for (const c of list) {
                const prevAnn = prevClubAnnouncements.get(c.id) || '';
                const nextAnn = c.latestAnnouncement || '';
                prevClubAnnouncements.set(c.id, nextAnn);
                if (
                  nextAnn &&
                  nextAnn !== prevAnn &&
                  followed.includes(c.id) &&
                  !muted.includes(c.id)
                ) {
                  const title = `Club Update: ${c.name}`;
                  triggerPopupAlertRef.current({
                    title,
                    message: nextAnn,
                    category: 'club',
                    priority: 'normal',
                  });
                  void createNotificationDoc(uid, {
                    title,
                    message: nextAnn,
                    category: 'club',
                    clubId: c.id,
                    priority: 'normal',
                    read: false,
                  });
                  if (!priv?.dndEnabled) {
                    void showSystemNotification({ title, body: nextAnn, tag: `club_${c.id}` });
                  }
                }
              }
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clubs')
      )
    );

    let busesInitialized = false;
    const prevBusState = new Map<string, { status: string; delayMinutes: number }>();
    unsubs.push(
      onSnapshot(
        query(collection(db, 'bus_routes'), where('isSimulated', 'in', [true, false])),
        (snap) => {
          if (!snap.empty) {
            const list = snap.docs.map((d) => d.data() as BusRoute);
            setBusRoutes(list);
            if (!busesInitialized) {
              list.forEach((b) =>
                prevBusState.set(b.id, { status: b.status, delayMinutes: b.delayMinutes })
              );
              busesInitialized = true;
            } else {
              for (const b of list) {
                const prev = prevBusState.get(b.id);
                prevBusState.set(b.id, { status: b.status, delayMinutes: b.delayMinutes });
                const becameDelayedOrRerouted =
                  prev &&
                  ((b.status !== 'on_time' && prev.status === 'on_time') ||
                    (b.status === 'delayed' && b.delayMinutes > prev.delayMinutes));
                if (becameDelayedOrRerouted) {
                  const title = `Bus Alert: Route ${b.routeNumber} ${b.status.replace('_', ' ')}`;
                  const msg = `${b.name}${b.delayMinutes > 0 ? ` (+${b.delayMinutes} min delay)` : ''}. ${b.currentLocationLabel}`;
                  triggerPopupAlertRef.current({
                    title,
                    message: msg,
                    category: 'bus',
                    priority: 'high',
                  });
                  void createNotificationDoc(uid, {
                    title,
                    message: msg,
                    category: 'bus',
                    priority: 'high',
                    read: false,
                  });
                  if (!privateProfileRef.current?.dndEnabled) {
                    void showSystemNotification({
                      title,
                      body: msg,
                      tag: `bus_${b.id}`,
                      priority: 'high',
                    });
                  }
                }
              }
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bus_routes')
      )
    );

    const postsQuery = isCollegeAdminUser
      ? query(collection(db, 'community_posts'))
      : query(collection(db, 'community_posts'), where('approvalStatus', '==', 'approved'));
    unsubs.push(
      onSnapshot(
        postsQuery,
        (snap) => {
          if (!snap.empty) setPosts(snap.docs.map((d) => d.data() as CommunityPost));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'community_posts')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'reminders'), where('userId', '==', uid)),
        (snap) => setReminders(snap.docs.map((d) => d.data() as UserReminder)),
        (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/reminders`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'notifications'), where('userId', '==', uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as UserNotification)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setNotifications(list);
          if (!initialPopupShownRef.current && list.length > 0) {
            initialPopupShownRef.current = true;
            const unread = list.filter((n) => !n.read);
            const sortedUnread = [...unread].sort((a, b) => {
              const rank = { high: 3, medium: 2, normal: 2, low: 1 };
              return (rank[b.priority] || 1) - (rank[a.priority] || 1);
            });
            sortedUnread.slice(0, 2).forEach((item) => {
              triggerPopupAlertRef.current({
                title: item.title,
                message: item.message,
                category: item.category,
                priority: item.priority,
              });
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notifications`)
      )
    );

    if (isCollegeAdminUser) {
      unsubs.push(
        onSnapshot(
          collection(db, 'reports'),
          (snap) => setReports(snap.docs.map((d) => d.data() as ContentReport)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'reports')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc')),
          (snap) => setAuditLogs(snap.docs.map((d) => d.data() as AuditLog)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'users_public'),
          (snap) => setUsersPublic(snap.docs.map((d) => d.data() as UserPublicProfile)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'users_public')
        )
      );
    } else {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'audit_logs'), where('actorUid', '==', uid)),
          (snap) => setAuditLogs(snap.docs.map((d) => d.data() as AuditLog)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
        )
      );
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, authUser, publicProfile?.role]);

  // Scheduled Reminder Engine (foreground interval + background SW sync + visibility catch-up)
  useEffect(() => {
    if (!authUser) return;
    syncRemindersWithServiceWorker(reminders, Boolean(privateProfile?.dndEnabled));

    function checkDueReminders() {
      if (!authUser) return;
      const now = Date.now();
      for (const rem of reminders) {
        if (rem.completed || rem.triggered || firedReminderIdsRef.current.has(rem.id)) {
          continue;
        }
        const dueMs = parseReminderTimestamp(rem.remindAt);
        if (dueMs !== Number.MAX_SAFE_INTEGER && dueMs <= now) {
          firedReminderIdsRef.current.add(rem.id);
          void updateReminderDoc(authUser.uid, rem.id, { triggered: true });
          const title = `Reminder: ${rem.title}`;
          const message = `Scheduled for ${rem.remindAt} (${rem.type})`;
          const notifPriority = rem.priority === 'high' ? 'high' : 'normal';

          void createNotificationDoc(authUser.uid, {
            title,
            message,
            category: rem.type === 'bus' ? 'bus' : rem.type === 'event' ? 'event' : rem.type === 'club' ? 'club' : 'lumi',
            priority: notifPriority,
            read: false,
          });

          if (!privateProfileRef.current?.dndEnabled) {
            triggerPopupAlertRef.current({
              title,
              message,
              category: 'reminder',
              priority: notifPriority,
            });
            void showSystemNotification({
              title: `Loopin AI ${title}`,
              body: message,
              tag: `rem_${rem.id}`,
              priority: notifPriority,
            });
          }
        }
      }
    }

    checkDueReminders();
    const intervalMs = privateProfile?.batterySaver ? 15000 : 5000;
    const timer = window.setInterval(checkDueReminders, intervalMs);
    const onResume = () => {
      if (document.visibilityState === 'visible') checkDueReminders();
    };
    window.addEventListener('focus', checkDueReminders);
    document.addEventListener('visibilitychange', onResume);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkDueReminders);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [authUser, reminders, privateProfile?.dndEnabled, privateProfile?.batterySaver]);

  async function handleGoogleSignIn() {
    setSigningIn(true);
    setSignInError(null);
    pendingRegistrationRef.current = {
      requestedRole: portalRole,
      designation,
      department,
    };
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      pendingRegistrationRef.current = undefined;
      setSignInError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleCredentialSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!loginIdentifier.trim() || personalPassword.length < 6) {
      setSignInError('Enter your College Register Number (or Email) and Personal Password (min 6 chars).');
      return;
    }
    setSigningIn(true);
    setSignInError(null);
    try {
      const authEmail = normalizeLoginEmail(loginIdentifier);
      await signInWithEmailAndPassword(auth, authEmail, personalPassword);
    } catch (err) {
      setSignInError(
        err instanceof Error
          ? err.message
          : 'Invalid Register Number / Email or Personal Password.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleRegisterProfile(e: React.FormEvent) {
    e.preventDefault();
    const cleanReg = registerNumber.trim();
    const cleanName = fullName.trim();
    if (!cleanName || cleanReg.length < 3 || personalPassword.length < 6) {
      setSignInError(
        'Enter your Full Name, College Register Number / Staff ID, and a Personal Password (min 6 characters).'
      );
      return;
    }
    setSigningIn(true);
    setSignInError(null);
    const meta: RegistrationProfileMeta = {
      displayName: cleanName,
      registerNumber: cleanReg,
      designation: designation.trim() || formatRoleLabel(portalRole),
      requestedRole: portalRole,
      department: department.trim() || 'Computer Science & Engineering',
      contactEmail: contactEmail.trim() || normalizeLoginEmail(cleanReg),
    };
    pendingRegistrationRef.current = meta;
    try {
      const authEmail = normalizeLoginEmail(cleanReg);
      const cred = await createUserWithEmailAndPassword(auth, authEmail, personalPassword);
      await updateProfile(cred.user, { displayName: cleanName });
      const { publicProfile: pub, privateProfile: priv } = await ensureUserProfile(cred.user, meta);
      setPublicProfile(pub);
      setPrivateProfile(priv);
    } catch (err) {
      pendingRegistrationRef.current = undefined;
      setSignInError(
        err instanceof Error
          ? err.message
          : 'Registration failed. That Register Number may already be registered.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleCompleteOnboarding(e: React.FormEvent) {
    e.preventDefault();
    if (!authUser || !publicProfile || !onboardingRegNo.trim()) {
      setOnboardingError('Please enter your College Register Number / Staff ID.');
      return;
    }
    setOnboardingSaving(true);
    setOnboardingError(null);
    try {
      const needsApproval =
        onboardingRole !== publicProfile.role && publicProfile.role !== 'college_admin';
      await updatePublicProfile(authUser.uid, {
        registerNumber: onboardingRegNo.trim().slice(0, 40),
        designation: onboardingDesignation.trim() || formatRoleLabel(onboardingRole),
        department: onboardingDept.trim() || 'Computer Science & Engineering',
        ...(needsApproval
          ? { requestedRole: onboardingRole, verificationStatus: 'pending' }
          : { verificationStatus: 'verified' }),
      });

      if (onboardingPassword.length >= 6 && authUser.email) {
        const hasPwd = authUser.providerData.some((p) => p.providerId === 'password');
        if (!hasPwd) {
          try {
            await linkWithCredential(
              authUser,
              EmailAuthProvider.credential(authUser.email, onboardingPassword)
            );
          } catch {
            // Optional password link skipped if already linked or requires recent auth
          }
        }
      }
    } catch (err) {
      setOnboardingError(err instanceof Error ? err.message : 'Unable to save verified profile.');
    } finally {
      setOnboardingSaving(false);
    }
  }

  function selectPortalRolePreset(role: UserRole) {
    setPortalRole(role);
    const opt = PORTAL_ROLE_OPTIONS.find((o) => o.role === role);
    if (opt) setDesignation(opt.defaultDesignation);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          <span>Connecting to Loopin AI...</span>
        </div>
      </div>
    );
  }

  if (!authUser || !publicProfile || !privateProfile) {
    const activeRoleMeta =
      PORTAL_ROLE_OPTIONS.find((o) => o.role === portalRole) || PORTAL_ROLE_OPTIONS[0];

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="lg:col-span-7 p-6 sm:p-8 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={LUMI_AVATAR_URL}
                    alt="Loopin AI"
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <div>
                    <span className="text-xl font-bold tracking-tight font-display text-slate-900 dark:text-slate-100 block leading-none">
                      Loopin AI
                    </span>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      {COLLEGE_NAME}
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Your campus. Your community. Your AI. Verified portal for Student, Staff, Club Staff, Transport Department & Admin (HOD / Dean).
              </p>
            </div>

            {/* Role Category Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Select Your DCCE Campus Role
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {PORTAL_ROLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.role}
                    type="button"
                    onClick={() => selectPortalRolePreset(opt.role)}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-center transition-colors ${
                      portalRole === opt.role
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sign In / Register Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setSignInError(null);
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                  authMode === 'signin'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sign In with Register No.
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setSignInError(null);
                }}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                  authMode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Register Verified Profile
              </button>
            </div>

            {signInError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                {signInError}
              </div>
            )}

            {authMode === 'signin' ? (
              <form onSubmit={(e) => void handleCredentialSignIn(e)} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    College Register Number / Staff ID (or Email)
                  </label>
                  <input
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="e.g. 410722104001 or DCCE-HOD-CSE"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Personal Login Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={personalPassword}
                      onChange={(e) => setPersonalPassword(e.target.value)}
                      placeholder="Enter your personal password"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label="Toggle password visibility"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-xl transition-colors"
                >
                  {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  Sign In as {activeRoleMeta.label}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleRegisterProfile(e)} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      College Register Number / Staff ID
                    </label>
                    <input
                      type="text"
                      required
                      value={registerNumber}
                      onChange={(e) => setRegisterNumber(e.target.value)}
                      placeholder="e.g. 410722104012 or DCCE-HOD-01"
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Designation ({activeRoleMeta.label})
                    </label>
                    <select
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      {activeRoleMeta.designations.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Department
                    </label>
                    <input
                      type="text"
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="e.g. CSE, ECE, Transport Dept"
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Personal Password (min 6 chars)
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={personalPassword}
                      onChange={(e) => setPersonalPassword(e.target.value)}
                      placeholder="Create personal password"
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Contact Email (optional)
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="name@dhaanish.in"
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                {portalRole !== 'student' && (
                  <p className="text-[11px] text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800 rounded-lg px-3 py-2">
                    Your {designation} ({activeRoleMeta.label}) profile will be queued for DCCE Admin verification immediately after registration.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-xl transition-colors"
                >
                  {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  Create Verified Profile & Enter Campus
                </button>
              </form>
            )}

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-2 bg-white dark:bg-slate-900 text-slate-400">or</span>
              </div>
            </div>

            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleGoogleSignIn()}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-xl transition-colors"
            >
              <Compass className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Sign in with Google Account
            </button>
          </div>

          <div className="lg:col-span-5 relative min-h-[280px] bg-slate-900">
            <img
              src={CAMPUS_HERO_URL}
              alt="Smart Campus Courtyard"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent flex flex-col justify-end p-8 text-white space-y-2">
              <p className="text-xs font-medium text-indigo-300">
                Dhaanish Chennai College of Engineering
              </p>
              <h1 className="text-xl font-semibold leading-snug">
                Verified Campus Profiles & Transport Operations
              </h1>
              <p className="text-xs text-slate-200 leading-relaxed">
                Individual profiles with College Register Numbers, HOD/Dean & Staff verification, Transport Department bus schedules, priority alerts, and Lumi AI.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Require every signed-in campus member to have a Register Number on their profile
  if (!publicProfile.registerNumber) {
    const onboardingMeta =
      PORTAL_ROLE_OPTIONS.find((o) => o.role === onboardingRole) || PORTAL_ROLE_OPTIONS[0];
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <form
          onSubmit={(e) => void handleCompleteOnboarding(e)}
          className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {COLLEGE_NAME}
              </p>
              <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
                Complete Your Verified Campus Profile
              </h1>
            </div>
            <BadgeCheck className="w-6 h-6 text-indigo-600 shrink-0" />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Every person using Loopin AI at DCCE registers with their College Register Number / Staff ID and Campus Role.
          </p>

          {onboardingError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {onboardingError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Campus Role
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {PORTAL_ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.role}
                  type="button"
                  onClick={() => {
                    setOnboardingRole(opt.role);
                    setOnboardingDesignation(opt.defaultDesignation);
                  }}
                  className={`px-2.5 py-2 text-xs font-medium rounded-lg border ${
                    onboardingRole === opt.role
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                College Register Number / Staff ID
              </label>
              <input
                type="text"
                required
                value={onboardingRegNo}
                onChange={(e) => setOnboardingRegNo(e.target.value)}
                placeholder="e.g. 410722104001"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Designation
              </label>
              <select
                value={onboardingDesignation}
                onChange={(e) => setOnboardingDesignation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {onboardingMeta.designations.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Department
            </label>
            <input
              type="text"
              required
              value={onboardingDept}
              onChange={(e) => setOnboardingDept(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Optional Personal Login Password (min 6 chars)
            </label>
            <input
              type="password"
              minLength={6}
              value={onboardingPassword}
              onChange={(e) => setOnboardingPassword(e.target.value)}
              placeholder="Set personal password for email/password login (optional)"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Sign Out
            </button>
            <button
              type="submit"
              disabled={onboardingSaving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
            >
              {onboardingSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Verify & Save Campus Profile
            </button>
          </div>
        </form>
      </div>
    );
  }

  const authenticatedRole = publicProfile.role;
  const activeViewRole =
    authenticatedRole === 'college_admin' && previewRole ? previewRole : authenticatedRole;
  const showAdminNav = authenticatedRole !== 'student';

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        <div className="h-14 px-5 flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <img
            src={LUMI_AVATAR_URL}
            alt="Loopin AI"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-md object-cover border border-slate-200 dark:border-slate-700"
          />
          <span className="text-base font-bold tracking-tight font-display whitespace-nowrap">
            Loopin AI
          </span>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadNotificationsCount > 0 && (
                  <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            );
          })}

          {showAdminNav && (
            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === 'admin'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>
                  {authenticatedRole === 'staff'
                    ? 'Staff Console'
                    : authenticatedRole === 'club_coordinator'
                    ? 'Club Staff Console'
                    : authenticatedRole === 'transport_admin'
                    ? 'Transport Dept'
                    : 'Admin Console'}
                </span>
              </button>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
          <div className="flex items-center justify-between gap-1">
            <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
              {publicProfile.displayName}
            </p>
            <BadgeCheck
              className={`w-3.5 h-3.5 shrink-0 ${
                publicProfile.verificationStatus === 'pending'
                  ? 'text-orange-500'
                  : 'text-emerald-600'
              }`}
            />
          </div>
          <p className="truncate">
            {publicProfile.designation || formatRoleLabel(activeViewRole)} · {publicProfile.registerNumber}
          </p>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-16 lg:pb-0">
        {/* Top Bar (Strict Single Row) */}
        <header className="sticky top-0 z-20 h-13 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden text-base font-bold tracking-tight font-display whitespace-nowrap shrink-0">
              Loopin AI
            </span>
            <span className="hidden lg:inline text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label || `${formatRoleLabel(activeViewRole)} Console`}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {COLLEGE_NAME} · {publicProfile.designation || formatRoleLabel(activeViewRole)}
            </span>
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="flex-1 max-w-[1200px] w-full mx-auto p-4 sm:p-6">
          {activeTab === 'home' && (
            <StudentDashboard
              publicProfile={publicProfile}
              privateProfile={privateProfile}
              activeViewRole={activeViewRole}
              events={events}
              busRoutes={busRoutes}
              clubs={clubs}
              posts={posts}
              reminders={reminders}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'lumi' && (
            <LumiAssistant
              user={authUser}
              role={authenticatedRole}
              publicProfile={publicProfile}
              privateProfile={privateProfile}
              colleges={colleges}
              events={events}
              clubs={clubs}
              busRoutes={busRoutes}
              posts={posts}
              reminders={reminders}
              messages={lumiMessages}
              setMessages={setLumiMessages}
            />
          )}

          {activeTab === 'bus' && (
            <CampusBusView
              user={authUser}
              privateProfile={privateProfile}
              busRoutes={busRoutes}
              canManageTransport={
                authenticatedRole === 'transport_admin' || authenticatedRole === 'college_admin'
              }
              onOpenTransportDept={() => {
                setAdminConsoleTab('transport_admin');
                setActiveTab('admin');
              }}
            />
          )}

          {activeTab === 'events' && (
            <EventsView
              user={authUser}
              role={authenticatedRole}
              publicProfile={publicProfile}
              privateProfile={privateProfile}
              events={events}
            />
          )}

          {activeTab === 'clubs' && (
            <ClubsView
              user={authUser}
              privateProfile={privateProfile}
              clubs={clubs}
            />
          )}

          {activeTab === 'community' && (
            <CommunityView
              user={authUser}
              role={authenticatedRole}
              publicProfile={publicProfile}
              posts={posts}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              user={authUser}
              privateProfile={privateProfile}
              notifications={notifications}
              reminders={reminders}
              clubs={clubs}
              onTriggerPopup={(alert) => triggerPopupAlert(alert, true)}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              user={authUser}
              authenticatedRole={authenticatedRole}
              activeViewRole={activeViewRole}
              onChangePreviewRole={(r) => setPreviewRole(r)}
              publicProfile={publicProfile}
              privateProfile={privateProfile}
              onSignOut={() => void signOut(auth)}
            />
          )}

          {activeTab === 'admin' && (
            <AdminDashboardsView
              user={authUser}
              authenticatedRole={authenticatedRole}
              activeViewRole={activeViewRole}
              forcedConsoleTab={adminConsoleTab}
              onClearForcedConsoleTab={() => setAdminConsoleTab(null)}
              colleges={colleges}
              events={events}
              clubs={clubs}
              busRoutes={busRoutes}
              posts={posts}
              reports={reports}
              auditLogs={auditLogs}
              usersPublic={usersPublic}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (Compact <= 56px) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5"
      >
        {[
          { id: 'home' as NavSection, label: 'Home', icon: Home },
          { id: 'lumi' as NavSection, label: 'Lumi', icon: Sparkles },
          { id: 'bus' as NavSection, label: 'Bus', icon: Bus },
          { id: 'events' as NavSection, label: 'Events', icon: Calendar },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen(!mobileMoreOpen)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400"
        >
          <Menu className="w-4 h-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Navigation Sheet */}
      {mobileMoreOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/40 flex items-end" onClick={() => setMobileMoreOpen(false)}>
          <div
            className="w-full bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-2xl p-4 pb-20 grid grid-cols-2 gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {NAV_ITEMS.filter((n) => !['home', 'lumi', 'bus', 'events'].includes(n.id)).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMoreOpen(false);
                  }}
                  className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 rounded-lg"
                >
                  <Icon className="w-4 h-4 text-indigo-600" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            {showAdminNav && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('admin');
                  setMobileMoreOpen(false);
                }}
                className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 rounded-lg col-span-2"
              >
                <Shield className="w-4 h-4 text-indigo-600" />
                <span>
                  {authenticatedRole === 'staff'
                    ? 'Staff Console'
                    : authenticatedRole === 'club_coordinator'
                    ? 'Club Staff Console'
                    : authenticatedRole === 'transport_admin'
                    ? 'Transport Dept'
                    : 'Admin Console'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Floating Pop-Up Alert Stack (Red = High, Orange = Medium, Green = Low) */}
      {popupAlerts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-16 right-4 z-50 w-80 sm:w-96 max-w-[calc(100vw-2rem)] space-y-2 pointer-events-none"
        >
          {popupAlerts.map((alert) => {
            const pTheme = getPriorityTheme(alert.priority);
            return (
              <div
                key={alert.id}
                className={`pointer-events-auto border rounded-xl p-3.5 flex items-start gap-3 ${pTheme.popupClass}`}
              >
                <div className={`p-2 rounded-lg shrink-0 ${pTheme.iconBoxClass}`}>
                  <BellRing className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded ${pTheme.badgeClass}`}
                    >
                      {pTheme.shortLabel}
                    </span>
                    <span className={`text-[11px] font-mono uppercase font-semibold ${pTheme.textAccentClass}`}>
                      {alert.category} alert
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {alert.title}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-200 mt-0.5 line-clamp-2">
                    {alert.message}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissPopupAlert(alert.id)}
                  aria-label="Dismiss alert"
                  className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LoopinAppShell />
    </ErrorBoundary>
  );
}
