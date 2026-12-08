export type UserRole =
  | 'student'
  | 'staff'
  | 'club_coordinator'
  | 'transport_admin'
  | 'college_admin';

export const ROLE_LABELS: Record<UserRole, string> = {
  student: 'Student',
  staff: 'Staff',
  club_coordinator: 'Club Staff',
  transport_admin: 'Transport Department',
  college_admin: 'Admin',
};

export function formatRoleLabel(role: UserRole): string {
  return ROLE_LABELS[role] || role;
}

export type NavSection =
  | 'home'
  | 'lumi'
  | 'bus'
  | 'events'
  | 'clubs'
  | 'community'
  | 'notifications'
  | 'profile'
  | 'admin';

export type EventCategory =
  | 'Hackathons'
  | 'Symposiums'
  | 'Workshops'
  | 'Seminars'
  | 'Technical'
  | 'Cultural'
  | 'Sports'
  | 'Competitions';

export type ClubCategory =
  | 'Coding'
  | 'Robotics'
  | 'Photography'
  | 'Music'
  | 'Dance'
  | 'Sports'
  | 'Environment'
  | 'Entrepreneurship';

export interface College {
  id: string;
  name: string;
  shortName: string;
  city: string;
  studentCount?: number;
  verified: boolean;
  updatedAt: string;
}

export interface UserPublicProfile {
  uid: string;
  displayName: string;
  collegeId: string;
  collegeName: string;
  role: UserRole;
  requestedRole?: UserRole;
  registerNumber?: string;
  designation?: string;
  verificationStatus?: 'verified' | 'pending';
  department?: string;
  photoUrl?: string;
  updatedAt: string;
}

export interface UserPrivateProfile {
  uid: string;
  email: string;
  savedEventIds: string[];
  likedEventIds: string[];
  followedClubIds: string[];
  favoriteBusRouteIds: string[];
  themeMode: 'light' | 'dark';
  accentColor: 'indigo' | 'emerald' | 'amber' | 'rose';
  fontSize: 'compact' | 'default' | 'large';
  highContrast: boolean;
  homeLayout: 'balanced' | 'focus_lumi' | 'commute_first';
  dndEnabled: boolean;
  dndStart?: string;
  dndEnd?: string;
  soundEnabled: boolean;
  batterySaver: boolean;
  mutedClubIds?: string[];
  updatedAt: string;
}

export interface CampusEvent {
  id: string;
  title: string;
  collegeId: string;
  collegeName: string;
  category: EventCategory;
  date: string;
  time: string;
  endTime?: string;
  venue: string;
  description: string;
  posterUrl?: string;
  organizerName: string;
  organizerUid: string;
  clubId?: string;
  registrationLink?: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  likesCount: number;
  updatedAt: string;
}

export interface Club {
  id: string;
  name: string;
  collegeId: string;
  collegeName: string;
  category: ClubCategory;
  description: string;
  coordinatorName: string;
  coordinatorUid: string;
  logoUrl?: string;
  memberCount: number;
  latestAnnouncement?: string;
  activities?: string[];
  verified: boolean;
  updatedAt: string;
}

export interface BusStopTiming {
  name: string;
  time: string;
  lat: number;
  lng: number;
}

export interface BusRoute {
  id: string;
  routeNumber: string;
  name: string;
  collegeId: string;
  origin: string;
  destination: string;
  departureTime?: string;
  arrivalTime?: string;
  stops: string[];
  stopTimings?: BusStopTiming[];
  scheduleTimes: string[];
  nextArrivalMinutes: number;
  status: 'on_time' | 'delayed' | 'rerouted';
  delayMinutes: number;
  currentLocationLabel: string;
  alternativeRouteNumber?: string;
  distanceKm: number;
  lat?: number;
  lng?: number;
  isSimulated: boolean;
  gpsTrackingMode?: 'simulated' | 'device_gps';
  updatedByUid: string;
  updatedAt: string;
}

export interface CommunityPost {
  id: string;
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
  collegeName: string;
  clubId?: string;
  title: string;
  content: string;
  imageUrl?: string;
  postType: 'discussion' | 'announcement' | 'event_share';
  isOfficial: boolean;
  approvalStatus: 'pending' | 'approved' | 'flagged' | 'removed';
  likesCount: number;
  commentsCount: number;
  reportedByCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PostComment {
  id: string;
  postId: string;
  authorUid: string;
  authorName: string;
  content: string;
  parentCommentId?: string;
  createdAt: string;
}

export interface UserReminder {
  id: string;
  userId: string;
  title: string;
  type: 'event' | 'bus' | 'club' | 'custom' | 'lumi';
  targetId?: string;
  remindAt: string;
  priority: 'low' | 'medium' | 'high';
  completed: boolean;
  triggered?: boolean;
  createdByLumi: boolean;
  createdAt: string;
}

export interface UserNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'bus' | 'event' | 'club' | 'announcement' | 'community' | 'lumi';
  priority: 'low' | 'medium' | 'normal' | 'high';
  read: boolean;
  clubId?: string;
  createdAt: string;
}

export interface PopupAlert {
  id: string;
  title: string;
  message: string;
  category: 'bus' | 'event' | 'club' | 'announcement' | 'community' | 'lumi' | 'reminder';
  priority: 'low' | 'medium' | 'normal' | 'high';
  createdAt: string;
}

export interface ContentReport {
  id: string;
  postId: string;
  reporterUid: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  source: 'ui' | 'lumi_agent';
  createdAt: string;
}

export interface LumiToolTraceItem {
  toolName: string;
  args: Record<string, unknown>;
  status: 'executed' | 'awaiting_confirmation' | 'verified' | 'denied';
  summary: string;
}

export interface LumiPendingAction {
  callId: string;
  name: string;
  args: Record<string, unknown>;
  humanSummary: string;
}

export interface LumiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  trace?: LumiToolTraceItem[];
  pendingConfirmation?: {
    actions: LumiPendingAction[];
    status: 'pending' | 'confirmed' | 'cancelled';
    modelContent?: unknown;
    conversationSnapshot?: unknown[];
  };
}
