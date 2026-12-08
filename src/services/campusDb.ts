import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  COLLEGE_ID,
  COLLEGE_NAME,
  DEFAULT_USER_NOTIFICATIONS,
  DEFAULT_USER_REMINDERS,
  LEGACY_MULTI_COLLEGE_SEED_IDS,
  SAMPLE_BUS_ROUTES,
  SAMPLE_CLUBS,
  SAMPLE_COLLEGES,
  SAMPLE_EVENTS,
  SAMPLE_POSTS,
} from '../seedData';
import type {
  AuditLog,
  BusRoute,
  CampusEvent,
  Club,
  CommunityPost,
  LumiPendingAction,
  PostComment,
  UserNotification,
  UserPrivateProfile,
  UserPublicProfile,
  UserReminder,
  UserRole,
} from '../types';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function recordAuditLog(params: {
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  source: 'ui' | 'lumi_agent';
}): Promise<void> {
  const id = makeSafeId('aud');
  const log: AuditLog = {
    id,
    actorUid: params.actorUid,
    actorRole: params.actorRole,
    action: params.action.slice(0, 120),
    targetType: params.targetType.slice(0, 60),
    targetId: params.targetId.slice(0, 128),
    details: params.details ? params.details.slice(0, 500) : undefined,
    source: params.source,
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'audit_logs', id), log);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${id}`);
  }
}

export async function seedCampusDataIfEmpty(user: User, role: UserRole): Promise<boolean> {
  if (role !== 'college_admin') return false;
  try {
    const dcceSnap = await getDoc(doc(db, 'colleges', COLLEGE_ID));
    if (dcceSnap.exists()) return false;

    // Remove legacy multi-college sample docs if migrating from an earlier seed
    for (const id of LEGACY_MULTI_COLLEGE_SEED_IDS.colleges) {
      try {
        await deleteDoc(doc(db, 'colleges', id));
      } catch {
        // ignore if missing
      }
    }
    for (const id of LEGACY_MULTI_COLLEGE_SEED_IDS.clubs) {
      try {
        await deleteDoc(doc(db, 'clubs', id));
      } catch {
        // ignore
      }
    }
    for (const id of LEGACY_MULTI_COLLEGE_SEED_IDS.events) {
      try {
        await deleteDoc(doc(db, 'events', id));
      } catch {
        // ignore
      }
    }
    for (const id of LEGACY_MULTI_COLLEGE_SEED_IDS.bus_routes) {
      try {
        await deleteDoc(doc(db, 'bus_routes', id));
      } catch {
        // ignore
      }
    }
    for (const id of LEGACY_MULTI_COLLEGE_SEED_IDS.community_posts) {
      try {
        await deleteDoc(doc(db, 'community_posts', id));
      } catch {
        // ignore
      }
    }

    for (const c of SAMPLE_COLLEGES) {
      await setDoc(doc(db, 'colleges', c.id), c);
    }
    for (const club of SAMPLE_CLUBS) {
      await setDoc(doc(db, 'clubs', club.id), { ...club, coordinatorUid: club.coordinatorUid });
    }
    for (const ev of SAMPLE_EVENTS) {
      await setDoc(doc(db, 'events', ev.id), ev);
    }
    for (const route of SAMPLE_BUS_ROUTES) {
      await setDoc(doc(db, 'bus_routes', route.id), { ...route, updatedByUid: user.uid });
    }
    for (const post of SAMPLE_POSTS) {
      await setDoc(doc(db, 'community_posts', post.id), post);
    }
    await recordAuditLog({
      actorUid: user.uid,
      actorRole: role,
      action: 'configure_single_college_dcce',
      targetType: 'system',
      targetId: COLLEGE_ID,
      details: `Configured Loopin AI exclusively for ${COLLEGE_NAME} with Transport Department bus routes D1-D4.`,
      source: 'ui',
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'colleges');
  }
}

export interface RegistrationProfileMeta {
  displayName?: string;
  registerNumber?: string;
  designation?: string;
  requestedRole?: UserRole;
  department?: string;
  contactEmail?: string;
}

export async function ensureUserProfile(
  user: User,
  registrationMeta?: RegistrationProfileMeta
): Promise<{
  publicProfile: UserPublicProfile;
  privateProfile: UserPrivateProfile;
}> {
  const now = new Date().toISOString();
  const isBootstrap = user.email === 'shajiagees@gmail.com' && user.emailVerified;
  const pubRef = doc(db, 'users_public', user.uid);
  const privRef = doc(db, 'users', user.uid, 'private', 'info');

  let publicProfile: UserPublicProfile | null = null;
  let privateProfile: UserPrivateProfile | null = null;

  try {
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists()) {
      const existingPub = pubSnap.data() as UserPublicProfile;
      const needsCollegeFix = existingPub.collegeId !== COLLEGE_ID || existingPub.collegeName !== COLLEGE_NAME;
      const needsRegBackfill = Boolean(registrationMeta?.registerNumber && !existingPub.registerNumber);
      if (needsCollegeFix || needsRegBackfill) {
        const patch: Partial<UserPublicProfile> = {
          collegeId: COLLEGE_ID,
          collegeName: COLLEGE_NAME,
          ...(registrationMeta?.displayName ? { displayName: registrationMeta.displayName.slice(0, 100) } : {}),
          ...(registrationMeta?.registerNumber ? { registerNumber: registrationMeta.registerNumber.slice(0, 40) } : {}),
          ...(registrationMeta?.designation ? { designation: registrationMeta.designation.slice(0, 60) } : {}),
          ...(registrationMeta?.department ? { department: registrationMeta.department.slice(0, 100) } : {}),
          ...(registrationMeta?.requestedRole && registrationMeta.requestedRole !== existingPub.role
            ? { requestedRole: registrationMeta.requestedRole, verificationStatus: 'pending' as const }
            : {}),
          updatedAt: now,
        };
        publicProfile = { ...existingPub, ...patch };
        await updateDoc(pubRef, patch);
      } else {
        publicProfile = existingPub;
      }
    } else {
      // Check if an admin assignment already exists
      let role: UserRole = isBootstrap ? 'college_admin' : 'student';
      try {
        const admSnap = await getDoc(doc(db, 'admins', user.uid));
        if (admSnap.exists()) {
          const admRole = admSnap.data()?.role;
          if (
            admRole === 'staff' ||
            admRole === 'college_admin' ||
            admRole === 'club_coordinator' ||
            admRole === 'transport_admin'
          ) {
            role = admRole;
          }
        }
      } catch {
        // Ignore if no admin doc
      }

      const desiredRole = registrationMeta?.requestedRole;
      const hasPendingElevation = Boolean(desiredRole && desiredRole !== role && !isBootstrap);

      publicProfile = {
        uid: user.uid,
        displayName: (
          registrationMeta?.displayName ||
          user.displayName ||
          user.email?.split('@')[0] ||
          'Campus Member'
        ).slice(0, 100),
        collegeId: COLLEGE_ID,
        collegeName: COLLEGE_NAME,
        role,
        ...(hasPendingElevation && desiredRole ? { requestedRole: desiredRole } : {}),
        ...(registrationMeta?.registerNumber
          ? { registerNumber: registrationMeta.registerNumber.trim().slice(0, 40) }
          : isBootstrap
          ? { registerNumber: 'DCCE-ADMIN-01' }
          : {}),
        designation: (
          registrationMeta?.designation ||
          (isBootstrap ? 'College Admin' : 'Student')
        ).slice(0, 60),
        verificationStatus: hasPendingElevation ? 'pending' : 'verified',
        department: (registrationMeta?.department || 'Computer Science & Engineering').slice(0, 100),
        photoUrl: (user.photoURL || '').slice(0, 500),
        updatedAt: now,
      };
      await setDoc(pubRef, publicProfile);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users_public/${user.uid}`);
  }

  try {
    const privSnap = await getDoc(privRef);
    if (privSnap.exists()) {
      privateProfile = privSnap.data() as UserPrivateProfile;
    } else {
      privateProfile = {
        uid: user.uid,
        email: (registrationMeta?.contactEmail || user.email || 'member@dcce.loopin.edu').slice(0, 200),
        savedEventIds: ['evt_dcce_hackathon'],
        likedEventIds: [],
        followedClubIds: ['club_dcce_coding'],
        favoriteBusRouteIds: ['bus_d1'],
        themeMode: 'light',
        accentColor: 'indigo',
        fontSize: 'default',
        highContrast: false,
        homeLayout: 'balanced',
        dndEnabled: false,
        dndStart: '22:00',
        dndEnd: '07:00',
        soundEnabled: true,
        batterySaver: false,
        mutedClubIds: [],
        updatedAt: now,
      };
      await setDoc(privRef, privateProfile);

      // Seed default notifications (High/Medium/Low) and initial reminder
      for (const notif of DEFAULT_USER_NOTIFICATIONS) {
        const nDoc: UserNotification = { ...notif, userId: user.uid };
        await setDoc(doc(db, 'users', user.uid, 'notifications', notif.id), nDoc);
      }
      for (const rem of DEFAULT_USER_REMINDERS) {
        const rDoc: UserReminder = { ...rem, userId: user.uid };
        await setDoc(doc(db, 'users', user.uid, 'reminders', rem.id), rDoc);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/private/info`);
  }

  return { publicProfile: publicProfile!, privateProfile: privateProfile! };
}

export async function updatePrivateProfile(
  uid: string,
  patch: Partial<UserPrivateProfile>
): Promise<void> {
  const path = `users/${uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePublicProfile(
  uid: string,
  patch: Partial<UserPublicProfile>
): Promise<void> {
  const path = `users_public/${uid}`;
  try {
    await updateDoc(doc(db, 'users_public', uid), {
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createReminderDoc(
  uid: string,
  input: Omit<UserReminder, 'id' | 'userId' | 'createdAt'>
): Promise<UserReminder> {
  const id = makeSafeId('rem');
  const reminder: UserReminder = {
    id,
    userId: uid,
    title: input.title.slice(0, 160),
    type: input.type,
    ...(input.targetId ? { targetId: input.targetId.slice(0, 64) } : {}),
    remindAt: input.remindAt.slice(0, 40),
    priority: input.priority,
    completed: Boolean(input.completed),
    triggered: Boolean(input.triggered ?? false),
    createdByLumi: Boolean(input.createdByLumi),
    createdAt: new Date().toISOString(),
  };
  const path = `users/${uid}/reminders/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'reminders', id), reminder);
    return reminder;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReminderDoc(
  uid: string,
  reminderId: string,
  patch: Partial<Pick<UserReminder, 'title' | 'type' | 'remindAt' | 'priority' | 'completed' | 'triggered'>>
): Promise<void> {
  const path = `users/${uid}/reminders/${reminderId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'reminders', reminderId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReminderDoc(uid: string, reminderId: string): Promise<void> {
  const path = `users/${uid}/reminders/${reminderId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'reminders', reminderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createNotificationDoc(
  targetUid: string,
  input: Omit<UserNotification, 'id' | 'userId' | 'createdAt'>
): Promise<UserNotification> {
  const id = makeSafeId('notif');
  const notif: UserNotification = {
    id,
    userId: targetUid,
    title: input.title.slice(0, 140),
    message: input.message.slice(0, 500),
    category: input.category,
    priority: input.priority,
    read: Boolean(input.read),
    ...(input.clubId ? { clubId: input.clubId.slice(0, 64) } : {}),
    createdAt: new Date().toISOString(),
  };
  const path = `users/${targetUid}/notifications/${id}`;
  try {
    await setDoc(doc(db, 'users', targetUid, 'notifications', id), notif);
    return notif;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(uid: string, notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/notifications/${notifId}`);
  }
}

export async function deleteNotificationDoc(uid: string, notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'notifications', notifId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/notifications/${notifId}`);
  }
}

export async function submitCampusEvent(
  event: Omit<CampusEvent, 'id' | 'updatedAt' | 'likesCount'>
): Promise<CampusEvent> {
  const id = makeSafeId('evt');
  const payload: CampusEvent = {
    ...event,
    id,
    title: event.title.slice(0, 160),
    description: event.description.slice(0, 2000),
    venue: event.venue.slice(0, 140),
    organizerName: event.organizerName.slice(0, 120),
    likesCount: 0,
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'events', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `events/${id}`);
  }
}

export async function createCommunityPostDoc(
  post: Omit<CommunityPost, 'id' | 'likesCount' | 'commentsCount' | 'reportedByCount' | 'createdAt' | 'updatedAt'>
): Promise<CommunityPost> {
  const id = makeSafeId('post');
  const now = new Date().toISOString();
  const payload: CommunityPost = {
    ...post,
    id,
    title: post.title.slice(0, 160),
    content: post.content.slice(0, 2500),
    likesCount: 0,
    commentsCount: 0,
    reportedByCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'community_posts', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `community_posts/${id}`);
  }
}

export async function addPostCommentDoc(
  post: CommunityPost,
  uid: string,
  authorName: string,
  content: string
): Promise<PostComment> {
  const commentId = makeSafeId('cmt');
  const comment: PostComment = {
    id: commentId,
    postId: post.id,
    authorUid: uid,
    authorName: authorName.slice(0, 100),
    content: content.slice(0, 1000),
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'community_posts', post.id, 'comments', commentId), comment);
    await updateDoc(doc(db, 'community_posts', post.id), {
      commentsCount: (post.commentsCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    });
    return comment;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `community_posts/${post.id}/comments/${commentId}`);
  }
}

export async function reportCommunityPost(
  post: CommunityPost,
  reporterUid: string,
  reason: string
): Promise<void> {
  const reportId = makeSafeId('rep');
  try {
    await setDoc(doc(db, 'reports', reportId), {
      id: reportId,
      postId: post.id,
      reporterUid,
      reason: reason.slice(0, 400),
      status: 'open',
      createdAt: new Date().toISOString(),
    });
    await updateDoc(doc(db, 'community_posts', post.id), {
      reportedByCount: (post.reportedByCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }
}

/**
 * Executes confirmed Lumi agent mutations in Firestore, verifies each write
 * with getDocFromServer(), records an audit log, and returns verified evidence.
 */
export async function executeAndVerifyLumiAction(
  action: LumiPendingAction,
  params: {
    user: User;
    role: UserRole;
    privateProfile: UserPrivateProfile;
    publicProfile: UserPublicProfile;
    events: CampusEvent[];
    clubs: Club[];
    busRoutes: BusRoute[];
  }
): Promise<{ id?: string; name: string; response: Record<string, unknown> }> {
  const { user, role, privateProfile, publicProfile } = params;
  const args = action.args;

  try {
    switch (action.name) {
      case 'save_event': {
        const eventId = String(args.eventId || '');
        const ev = params.events.find((e) => e.id === eventId);
        if (!ev) {
          return {
            id: action.callId,
            name: action.name,
            response: { verified: false, error: `Event "${eventId}" not found.` },
          };
        }
        const nextSaved = Array.from(new Set([...privateProfile.savedEventIds, eventId]));
        await updatePrivateProfile(user.uid, { savedEventIds: nextSaved });
        const verifiedSnap = await getDocFromServer(doc(db, 'users', user.uid, 'private', 'info'));
        const verifiedIds = (verifiedSnap.data()?.savedEventIds || []) as string[];
        const isVerified = verifiedIds.includes(eventId);
        if (isVerified) {
          await recordAuditLog({
            actorUid: user.uid,
            actorRole: role,
            action: 'lumi_save_event',
            targetType: 'event',
            targetId: eventId,
            details: `Saved event "${ev.title}"`,
            source: 'lumi_agent',
          });
        }
        return {
          id: action.callId,
          name: action.name,
          response: {
            verified: isVerified,
            eventId,
            eventTitle: ev.title,
            savedCount: verifiedIds.length,
          },
        };
      }

      case 'create_reminder': {
        const rem = await createReminderDoc(user.uid, {
          title: String(args.title || 'Campus Reminder'),
          type: (['event', 'bus', 'club', 'custom', 'lumi'].includes(String(args.type))
            ? String(args.type)
            : 'lumi') as UserReminder['type'],
          targetId: args.targetId ? String(args.targetId) : undefined,
          remindAt: String(args.remindAt || new Date().toISOString().slice(0, 16).replace('T', ' ')),
          priority: (['low', 'medium', 'high'].includes(String(args.priority))
            ? String(args.priority)
            : 'medium') as UserReminder['priority'],
          completed: false,
          createdByLumi: true,
        });
        const verifiedSnap = await getDocFromServer(doc(db, 'users', user.uid, 'reminders', rem.id));
        const isVerified = verifiedSnap.exists();
        if (isVerified) {
          await createNotificationDoc(user.uid, {
            title: 'Lumi Reminder Scheduled',
            message: `${rem.title} (${rem.remindAt})`,
            category: 'lumi',
            priority: rem.priority,
            read: false,
          });
          await recordAuditLog({
            actorUid: user.uid,
            actorRole: role,
            action: 'lumi_create_reminder',
            targetType: 'reminder',
            targetId: rem.id,
            details: `Scheduled "${rem.title}" for ${rem.remindAt}`,
            source: 'lumi_agent',
          });
        }
        return {
          id: action.callId,
          name: action.name,
          response: {
            verified: isVerified,
            reminderId: rem.id,
            title: rem.title,
            remindAt: rem.remindAt,
          },
        };
      }

      case 'update_reminder': {
        const reminderId = String(args.reminderId || '');
        const patch: Partial<Pick<UserReminder, 'title' | 'type' | 'remindAt' | 'priority' | 'completed' | 'triggered'>> = {};
        if (typeof args.completed === 'boolean') patch.completed = args.completed;
        if (args.remindAt) {
          patch.remindAt = String(args.remindAt);
          patch.triggered = false;
        }
        if (args.title) patch.title = String(args.title);
        await updateReminderDoc(user.uid, reminderId, patch);
        const verifiedSnap = await getDocFromServer(doc(db, 'users', user.uid, 'reminders', reminderId));
        return {
          id: action.callId,
          name: action.name,
          response: { verified: verifiedSnap.exists(), reminder: verifiedSnap.data() },
        };
      }

      case 'delete_reminder': {
        const reminderId = String(args.reminderId || '');
        await deleteReminderDoc(user.uid, reminderId);
        const verifiedSnap = await getDocFromServer(doc(db, 'users', user.uid, 'reminders', reminderId));
        return {
          id: action.callId,
          name: action.name,
          response: { verified: !verifiedSnap.exists(), deletedReminderId: reminderId },
        };
      }

      case 'follow_club': {
        const clubId = String(args.clubId || '');
        const club = params.clubs.find((c) => c.id === clubId);
        if (!club) {
          return { id: action.callId, name: action.name, response: { verified: false, error: 'Club not found.' } };
        }
        const nextFollowed = Array.from(new Set([...privateProfile.followedClubIds, clubId]));
        await updatePrivateProfile(user.uid, { followedClubIds: nextFollowed });
        if (!privateProfile.followedClubIds.includes(clubId)) {
          await updateDoc(doc(db, 'clubs', clubId), {
            memberCount: club.memberCount + 1,
            updatedAt: new Date().toISOString(),
          });
        }
        const verifiedSnap = await getDocFromServer(doc(db, 'users', user.uid, 'private', 'info'));
        const isVerified = ((verifiedSnap.data()?.followedClubIds || []) as string[]).includes(clubId);
        return {
          id: action.callId,
          name: action.name,
          response: { verified: isVerified, clubId, clubName: club.name },
        };
      }

      case 'unfollow_club': {
        const clubId = String(args.clubId || '');
        const nextFollowed = privateProfile.followedClubIds.filter((id) => id !== clubId);
        await updatePrivateProfile(user.uid, { followedClubIds: nextFollowed });
        const verifiedSnap = await getDocFromServer(doc(db, 'users', user.uid, 'private', 'info'));
        const isVerified = !((verifiedSnap.data()?.followedClubIds || []) as string[]).includes(clubId);
        return {
          id: action.callId,
          name: action.name,
          response: { verified: isVerified, clubId },
        };
      }

      case 'draft_community_post': {
        const isOfficial = Boolean(args.isOfficial);
        const canPublishOfficial = role !== 'student';
        const approvalStatus = isOfficial && !canPublishOfficial ? 'pending' : 'approved';
        const post = await createCommunityPostDoc({
          authorUid: user.uid,
          authorName: publicProfile.displayName,
          authorRole: role,
          collegeName: publicProfile.collegeName,
          title: String(args.title || 'Campus Update'),
          content: String(args.content || ''),
          postType: (['discussion', 'announcement', 'event_share'].includes(
            String(args.postType)
          )
            ? String(args.postType)
            : 'discussion') as CommunityPost['postType'],
          isOfficial,
          approvalStatus,
        });
        const verifiedSnap = await getDocFromServer(doc(db, 'community_posts', post.id));
        return {
          id: action.callId,
          name: action.name,
          response: {
            verified: verifiedSnap.exists(),
            postId: post.id,
            approvalStatus: post.approvalStatus,
          },
        };
      }

      case 'admin_approve_event': {
        if (role !== 'college_admin') {
          return {
            id: action.callId,
            name: action.name,
            response: { verified: false, error: 'PERMISSION_DENIED: College Administrator required.' },
          };
        }
        const eventId = String(args.eventId || '');
        const status = args.status === 'rejected' ? 'rejected' : 'approved';
        await updateDoc(doc(db, 'events', eventId), {
          approvalStatus: status,
          updatedAt: new Date().toISOString(),
        });
        const verifiedSnap = await getDocFromServer(doc(db, 'events', eventId));
        const isVerified = verifiedSnap.data()?.approvalStatus === status;
        if (isVerified) {
          await recordAuditLog({
            actorUid: user.uid,
            actorRole: role,
            action: `admin_event_${status}`,
            targetType: 'event',
            targetId: eventId,
            source: 'lumi_agent',
          });
        }
        return {
          id: action.callId,
          name: action.name,
          response: { verified: isVerified, eventId, approvalStatus: status },
        };
      }

      case 'transport_update_bus_status': {
        if (role !== 'transport_admin' && role !== 'college_admin') {
          return {
            id: action.callId,
            name: action.name,
            response: { verified: false, error: 'PERMISSION_DENIED: Transport Administrator required.' },
          };
        }
        const routeId = String(args.routeId || '');
        const status = (['on_time', 'delayed', 'rerouted'].includes(String(args.status))
          ? String(args.status)
          : 'delayed') as BusRoute['status'];
        const delayMinutes = Math.max(0, Number(args.delayMinutes) || 0);
        const patch: Partial<BusRoute> = {
          status,
          delayMinutes,
          updatedByUid: user.uid,
          updatedAt: new Date().toISOString(),
        };
        if (args.currentLocationLabel) {
          patch.currentLocationLabel = String(args.currentLocationLabel).slice(0, 140);
        }
        await updateDoc(doc(db, 'bus_routes', routeId), patch);
        const verifiedSnap = await getDocFromServer(doc(db, 'bus_routes', routeId));
        return {
          id: action.callId,
          name: action.name,
          response: {
            verified: verifiedSnap.exists() && verifiedSnap.data()?.status === status,
            routeId,
            status,
            delayMinutes,
          },
        };
      }

      default:
        return {
          id: action.callId,
          name: action.name,
          response: { verified: false, error: `Unsupported action: ${action.name}` },
        };
    }
  } catch (error) {
    return {
      id: action.callId,
      name: action.name,
      response: {
        verified: false,
        error: error instanceof Error ? error.message : 'Firestore action failed',
      },
    };
  }
}
