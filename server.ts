import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FunctionDeclaration, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  BusRoute,
  CampusEvent,
  Club,
  College,
  CommunityPost,
  LumiPendingAction,
  LumiToolTraceItem,
  UserReminder,
  UserRole,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'))
  : null;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const app = express();
app.use(express.json({ limit: '2mb' }));

interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
}

async function verifyFirebaseCaller(authHeader: string | undefined): Promise<VerifiedCaller | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || !firebaseConfig?.apiKey) return null;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) return null;
    const lookupData = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = lookupData.users?.[0];
    if (!user?.localId || !user.email) return null;

    let role: UserRole = 'student';
    if (user.email === 'shajiagees@gmail.com' && user.emailVerified) {
      role = 'college_admin';
    } else if (firebaseConfig.projectId && firebaseConfig.firestoreDatabaseId) {
      try {
        const adminDocRes = await fetch(
          `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(user.localId)}`,
          {
            headers: { Authorization: `Bearer ${idToken}` },
          }
        );
        if (adminDocRes.ok) {
          const adminDoc = (await adminDocRes.json()) as {
            fields?: { role?: { stringValue?: string } };
          };
          const docRole = adminDoc.fields?.role?.stringValue;
          if (
            docRole === 'staff' ||
            docRole === 'college_admin' ||
            docRole === 'club_coordinator' ||
            docRole === 'transport_admin'
          ) {
            role = docRole;
          }
        }
      } catch {
        // Fallback to student if no admin record is readable
      }
    }

    return {
      uid: user.localId,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      role,
    };
  } catch {
    return null;
  }
}

const MUTATING_TOOLS = new Set([
  'save_event',
  'create_reminder',
  'update_reminder',
  'delete_reminder',
  'follow_club',
  'unfollow_club',
  'draft_community_post',
  'admin_approve_event',
  'transport_update_bus_status',
]);

const LUMI_TOOLS: FunctionDeclaration[] = [
  {
    name: 'search_bus_routes',
    description: 'Search Dhaanish Chennai College of Engineering (DCCE) Transport Department bus routes by route number, stop name, origin, destination, or timing. Returns departure/arrival times, individual stop timings, and tracking mode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Route number (e.g. D1, D2), stop name, timing, or destination keyword.' },
        collegeId: { type: Type.STRING, description: 'Optional college ID filter (defaults to col_dcce).' },
      },
    },
  },
  {
    name: 'get_bus_status',
    description: 'Get departure time, arrival time, individual bus stop timings, daily schedule, delay status, GPS tracking mode, location, and alternative route for a specific DCCE Transport Department bus route.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        routeNumber: { type: Type.STRING, description: 'The bus route number, e.g. D1, D2, D3, D4.' },
      },
      required: ['routeNumber'],
    },
  },
  {
    name: 'search_events',
    description: 'Search verified Dhaanish Chennai College of Engineering campus events by keyword, category, or month.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Keyword like hackathon, robotics, music, workshop.' },
        category: { type: Type.STRING, description: 'Event category such as Hackathons, Symposiums, Workshops, Cultural.' },
        month: { type: Type.STRING, description: 'Optional YYYY-MM filter or month name.' },
        collegeId: { type: Type.STRING, description: 'Optional college ID (defaults to col_dcce).' },
      },
    },
  },
  {
    name: 'get_event_details',
    description: 'Retrieve full verified details of a specific campus event including date, time, venue, organizer, and registration link.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        eventId: { type: Type.STRING, description: 'The event ID.' },
      },
      required: ['eventId'],
    },
  },
  {
    name: 'check_schedule_conflicts',
    description: 'Check if a candidate event conflicts with the student saved events or upcoming reminders on the same date/time.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        eventId: { type: Type.STRING, description: 'The event ID to check against saved events and reminders.' },
      },
      required: ['eventId'],
    },
  },
  {
    name: 'save_event',
    description: 'Save an event to the student bookmark list. Mutating action that requires user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        eventId: { type: Type.STRING, description: 'The ID of the event to save.' },
      },
      required: ['eventId'],
    },
  },
  {
    name: 'list_reminders',
    description: 'Retrieve the student current reminders and scheduled alerts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeCompleted: { type: Type.BOOLEAN, description: 'Whether to include completed reminders.' },
      },
    },
  },
  {
    name: 'create_reminder',
    description: 'Create and schedule a reminder for an event, bus arrival, club update, or custom task that triggers pop-up and background notifications at the scheduled time. Mutating action requiring user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Clear reminder title.' },
        type: { type: Type.STRING, description: 'One of: event, bus, club, custom, lumi.' },
        targetId: { type: Type.STRING, description: 'Optional ID of related event, route, or club.' },
        remindAt: { type: Type.STRING, description: 'Local date and time formatted strictly as YYYY-MM-DD HH:mm (24-hour).' },
        priority: { type: Type.STRING, description: 'low, medium, or high.' },
      },
      required: ['title', 'type', 'remindAt', 'priority'],
    },
  },
  {
    name: 'update_reminder',
    description: 'Update an existing reminder (mark completed, reschedule local YYYY-MM-DD HH:mm time, or rename). Mutating action requiring confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reminderId: { type: Type.STRING, description: 'ID of the reminder to update.' },
        completed: { type: Type.BOOLEAN, description: 'Mark completed or active.' },
        remindAt: { type: Type.STRING, description: 'New local reminder date/time as YYYY-MM-DD HH:mm.' },
        title: { type: Type.STRING, description: 'Updated reminder title.' },
      },
      required: ['reminderId'],
    },
  },
  {
    name: 'delete_reminder',
    description: 'Delete a reminder by ID. Mutating action requiring confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reminderId: { type: Type.STRING, description: 'ID of the reminder to delete.' },
      },
      required: ['reminderId'],
    },
  },
  {
    name: 'search_clubs',
    description: 'Search Dhaanish Chennai College of Engineering clubs by keyword or category.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Search keyword.' },
        category: { type: Type.STRING, description: 'Club category such as Coding, Robotics, Music, Environment.' },
      },
    },
  },
  {
    name: 'follow_club',
    description: 'Follow a campus club to receive updates. Mutating action requiring confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        clubId: { type: Type.STRING, description: 'Club ID to follow.' },
      },
      required: ['clubId'],
    },
  },
  {
    name: 'unfollow_club',
    description: 'Unfollow a campus club. Mutating action requiring confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        clubId: { type: Type.STRING, description: 'Club ID to unfollow.' },
      },
      required: ['clubId'],
    },
  },
  {
    name: 'list_community_posts',
    description: 'Retrieve campus community discussions and announcements.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        postType: { type: Type.STRING, description: 'Filter by discussion, announcement, or event_share.' },
        query: { type: Type.STRING, description: 'Keyword filter.' },
      },
    },
  },
  {
    name: 'summarize_announcements',
    description: 'Retrieve verified official college announcements for summarization.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER, description: 'Number of recent announcements to retrieve.' },
      },
    },
  },
  {
    name: 'draft_community_post',
    description: 'Publish a community post or submit an announcement draft. Mutating action requiring confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Post headline.' },
        content: { type: Type.STRING, description: 'Post body.' },
        postType: { type: Type.STRING, description: 'discussion, announcement, or event_share.' },
        isOfficial: { type: Type.BOOLEAN, description: 'True only for official announcements (requires admin approval).' },
      },
      required: ['title', 'content', 'postType'],
    },
  },
  {
    name: 'admin_approve_event',
    description: 'Approve or reject a pending event. Strictly restricted to College Administrators.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        eventId: { type: Type.STRING, description: 'Event ID.' },
        status: { type: Type.STRING, description: 'approved or rejected.' },
      },
      required: ['eventId', 'status'],
    },
  },
  {
    name: 'transport_update_bus_status',
    description: 'Update a campus bus route status, delay minutes, and current location. Strictly restricted to Transport or College Administrators.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        routeId: { type: Type.STRING, description: 'Bus route ID.' },
        status: { type: Type.STRING, description: 'on_time, delayed, or rerouted.' },
        delayMinutes: { type: Type.NUMBER, description: 'Delay in minutes.' },
        currentLocationLabel: { type: Type.STRING, description: 'Current stop or location description.' },
      },
      required: ['routeId', 'status', 'delayMinutes'],
    },
  },
];

interface CampusContextPayload {
  colleges: College[];
  events: CampusEvent[];
  clubs: Club[];
  busRoutes: BusRoute[];
  posts: CommunityPost[];
  reminders: UserReminder[];
  savedEventIds: string[];
  followedClubIds: string[];
  currentDate?: string;
}

function executeReadOnlyTool(
  name: string,
  args: Record<string, unknown>,
  ctx: CampusContextPayload
): Record<string, unknown> {
  switch (name) {
    case 'search_bus_routes': {
      const q = String(args.query || '').toLowerCase().trim();
      const cid = String(args.collegeId || '').trim();
      const matches = (ctx.busRoutes || []).filter((r) => {
        if (cid && r.collegeId !== cid) return false;
        if (!q) return true;
        return (
          r.routeNumber.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          r.origin.toLowerCase().includes(q) ||
          r.destination.toLowerCase().includes(q) ||
          (r.departureTime || '').toLowerCase().includes(q) ||
          (r.arrivalTime || '').toLowerCase().includes(q) ||
          r.stops.some((s) => s.toLowerCase().includes(q)) ||
          (r.stopTimings || []).some(
            (st) => st.name.toLowerCase().includes(q) || st.time.toLowerCase().includes(q)
          )
        );
      });
      return {
        dataSourceNote: 'Campus shuttle schedule & status (check each route isSimulated / gpsTrackingMode)',
        count: matches.length,
        routes: matches.slice(0, 8).map((r) => ({
          id: r.id,
          routeNumber: r.routeNumber,
          name: r.name,
          origin: r.origin,
          destination: r.destination,
          departureTime: r.departureTime || r.scheduleTimes[0],
          arrivalTime: r.arrivalTime,
          stopTimings: r.stopTimings,
          stops: r.stops,
          scheduleTimes: r.scheduleTimes,
          nextArrivalMinutes: r.nextArrivalMinutes,
          status: r.status,
          delayMinutes: r.delayMinutes,
          currentLocationLabel: r.currentLocationLabel,
          alternativeRouteNumber: r.alternativeRouteNumber,
          isSimulated: r.isSimulated,
          gpsTrackingMode: r.gpsTrackingMode || (r.isSimulated ? 'simulated' : 'device_gps'),
        })),
      };
    }
    case 'get_bus_status': {
      const rn = String(args.routeNumber || '').toLowerCase().trim();
      const route = (ctx.busRoutes || []).find(
        (r) => r.routeNumber.toLowerCase() === rn || r.id.toLowerCase() === rn
      );
      if (!route) return { found: false, error: `No bus route found matching "${args.routeNumber}".` };
      return {
        found: true,
        isSimulated: route.isSimulated,
        gpsTrackingMode: route.gpsTrackingMode || (route.isSimulated ? 'simulated' : 'device_gps'),
        departureTime: route.departureTime || route.scheduleTimes[0],
        arrivalTime: route.arrivalTime,
        stopTimings: route.stopTimings,
        route,
      };
    }
    case 'search_events': {
      const q = String(args.query || '').toLowerCase().trim();
      const cat = String(args.category || '').toLowerCase().trim();
      const month = String(args.month || '').toLowerCase().trim();
      const cid = String(args.collegeId || '').trim();

      const approvedEvents = (ctx.events || []).filter((e) => e.approvalStatus === 'approved');
      const matches = approvedEvents.filter((e) => {
        if (cid && e.collegeId !== cid) return false;
        if (cat && e.category.toLowerCase() !== cat) return false;
        if (month) {
          const monthMap: Record<string, string> = {
            november: '-11-',
            nov: '-11-',
            december: '-12-',
            dec: '-12-',
            january: '-01-',
            jan: '-01-',
          };
          const needle = monthMap[month] || month;
          if (!e.date.toLowerCase().includes(needle)) return false;
        }
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          e.collegeName.toLowerCase().includes(q) ||
          e.venue.toLowerCase().includes(q)
        );
      });
      return { count: matches.length, events: matches.slice(0, 10) };
    }
    case 'get_event_details': {
      const ev = (ctx.events || []).find((e) => e.id === args.eventId);
      if (!ev) return { found: false, error: 'Event not found in verified campus catalog.' };
      return { found: true, event: ev, isSaved: (ctx.savedEventIds || []).includes(ev.id) };
    }
    case 'check_schedule_conflicts': {
      const target = (ctx.events || []).find((e) => e.id === args.eventId);
      if (!target) return { found: false, error: 'Event not found.' };
      const savedEvents = (ctx.events || []).filter(
        (e) => (ctx.savedEventIds || []).includes(e.id) && e.id !== target.id
      );
      const sameDateEvents = savedEvents.filter((e) => e.date === target.date);
      const sameDateReminders = (ctx.reminders || []).filter(
        (r) => !r.completed && r.remindAt.startsWith(target.date)
      );
      return {
        eventId: target.id,
        eventTitle: target.title,
        eventDate: target.date,
        eventTime: target.time,
        hasConflict: sameDateEvents.length > 0 || sameDateReminders.length > 0,
        conflictingSavedEvents: sameDateEvents.map((e) => ({
          id: e.id,
          title: e.title,
          date: e.date,
          time: e.time,
          venue: e.venue,
        })),
        sameDayReminders: sameDateReminders.map((r) => ({
          id: r.id,
          title: r.title,
          remindAt: r.remindAt,
        })),
      };
    }
    case 'list_reminders': {
      const inc = Boolean(args.includeCompleted);
      const items = (ctx.reminders || []).filter((r) => inc || !r.completed);
      return { count: items.length, reminders: items };
    }
    case 'search_clubs': {
      const q = String(args.query || '').toLowerCase().trim();
      const cat = String(args.category || '').toLowerCase().trim();
      const matches = (ctx.clubs || []).filter((c) => {
        if (cat && c.category.toLowerCase() !== cat) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.collegeName.toLowerCase().includes(q)
        );
      });
      return {
        count: matches.length,
        clubs: matches.map((c) => ({
          ...c,
          isFollowed: (ctx.followedClubIds || []).includes(c.id),
        })),
      };
    }
    case 'list_community_posts': {
      const pt = String(args.postType || '').toLowerCase().trim();
      const q = String(args.query || '').toLowerCase().trim();
      const matches = (ctx.posts || []).filter((p) => {
        if (p.approvalStatus !== 'approved') return false;
        if (pt && p.postType.toLowerCase() !== pt) return false;
        if (!q) return true;
        return p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q);
      });
      return { count: matches.length, posts: matches.slice(0, 8) };
    }
    case 'summarize_announcements': {
      const limit = Number(args.limit) || 5;
      const official = (ctx.posts || [])
        .filter((p) => p.approvalStatus === 'approved' && (p.isOfficial || p.postType === 'announcement'))
        .slice(0, limit);
      return { count: official.length, announcements: official };
    }
    default:
      return { error: `Unknown read tool: ${name}` };
  }
}

function checkToolPermission(name: string, role: UserRole): { allowed: boolean; reason?: string } {
  if (name === 'admin_approve_event') {
    if (role !== 'college_admin') {
      return {
        allowed: false,
        reason: `PERMISSION_DENIED: Your verified account role is "${role}". Only College Administrators can approve or reject events.`,
      };
    }
  }
  if (name === 'transport_update_bus_status') {
    if (role !== 'transport_admin' && role !== 'college_admin') {
      return {
        allowed: false,
        reason: `PERMISSION_DENIED: Your verified account role is "${role}". Only Transport Administrators or College Administrators can update bus routes and delays.`,
      };
    }
  }
  return { allowed: true };
}

function describePendingAction(
  name: string,
  args: Record<string, unknown>,
  ctx: CampusContextPayload
): string {
  switch (name) {
    case 'save_event': {
      const ev = (ctx.events || []).find((e) => e.id === args.eventId);
      return ev ? `Save event "${ev.title}" (${ev.date} at ${ev.time})` : `Save event (${args.eventId})`;
    }
    case 'create_reminder':
      return `Create ${args.priority || 'medium'} reminder: "${args.title}" for ${args.remindAt}`;
    case 'update_reminder':
      return `Update reminder (${args.reminderId})`;
    case 'delete_reminder':
      return `Delete reminder (${args.reminderId})`;
    case 'follow_club': {
      const club = (ctx.clubs || []).find((c) => c.id === args.clubId);
      return club ? `Follow club "${club.name}"` : `Follow club (${args.clubId})`;
    }
    case 'unfollow_club': {
      const club = (ctx.clubs || []).find((c) => c.id === args.clubId);
      return club ? `Unfollow club "${club.name}"` : `Unfollow club (${args.clubId})`;
    }
    case 'draft_community_post':
      return `Publish community ${args.isOfficial ? 'official announcement (pending approval)' : 'post'}: "${args.title}"`;
    case 'admin_approve_event':
      return `Admin action: Set event (${args.eventId}) status to "${args.status}"`;
    case 'transport_update_bus_status':
      return `Transport action: Update route (${args.routeId}) to ${args.status} (${args.delayMinutes} min delay)`;
    default:
      return `Execute ${name}`;
  }
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'Loopin AI Backend' });
});

app.post('/api/lumi/chat', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const caller = await verifyFirebaseCaller(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google to use Lumi AI.' });
      return;
    }

    const body = req.body as {
      message?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      context?: CampusContextPayload;
      confirmationPayload?: {
        conversationSnapshot: unknown[];
        toolResponses: Array<{ id?: string; name: string; response: Record<string, unknown> }>;
      };
    };

    const ctx: CampusContextPayload = body.context || {
      colleges: [],
      events: [],
      clubs: [],
      busRoutes: [],
      posts: [],
      reminders: [],
      savedEventIds: [],
      followedClubIds: [],
    };

    const systemInstruction = `You are Lumi, the central intelligent campus agent for Loopin AI at Dhaanish Chennai College of Engineering (DCCE Chennai) — "Your campus. Your community. Your AI."
Current local date/time: ${ctx.currentDate || new Date().toISOString()}.
Authenticated User: ${caller.email} (Verified Role: ${caller.role}).

CORE WORKFLOW (STRICT):
1. Understand request -> Plan -> Retrieve information -> Validate -> Ask for confirmation -> Execute -> Verify -> Respond.
2. You serve Dhaanish Chennai College of Engineering exclusively, including its Transport Department bus fleet (Routes D1-D4 and any newly scheduled Transport Department routes), DCCE clubs, DCCE events, and DCCE campus announcements for Students, Staff, Club Staff, Transport Department, and Admin users.
3. You understand English and Tamil-English (Tanglish, e.g., "intha month hackathon irukka?", "bus eppo varum?", "save panni remind pannu"). Reply clearly in natural English (and warm Tamil-English touch if the user wrote in Tanglish).
4. NEVER invent bus locations, timings, event dates, registration links, or tool outcomes. Always call the read tools first to inspect real data!
5. BUS TIMINGS & ROUTES: When a user asks about bus timings, stops, departure/arrival times, delays, or finding a bus route to DCCE Campus Main Gate or any Chennai stop, ALWAYS call 'search_bus_routes' or 'get_bus_status'. Quote exact 'departureTime', 'arrivalTime', individual 'stopTimings' (stop name + time), daily 'scheduleTimes', and clearly label whether tracking is 'SIMULATED (DEMO)' or 'LIVE DEVICE GPS'.
6. REMINDERS & SCHEDULING: When creating or updating reminders ('create_reminder', 'update_reminder'), ALWAYS format 'remindAt' strictly in local 24-hour 'YYYY-MM-DD HH:mm' format derived from Current local date/time above so the browser & Service Worker alert scheduler triggers notifications at the exact scheduled time.
7. When a user asks to save an event or add a reminder, ALWAYS first search events/buses, check schedule conflicts ('check_schedule_conflicts'), and inspect existing reminders ('list_reminders').
8. When ready to perform mutating actions ('save_event', 'create_reminder', 'follow_club', 'unfollow_club', 'update_reminder', 'delete_reminder', 'draft_community_post', 'admin_approve_event', 'transport_update_bus_status'), call the appropriate tool(s). Our confirmation gate will ask the user to confirm before Firestore execution.
9. SECURITY BOUNDARY: Never bypass role permissions. If a Student, Staff, or Club Staff asks to approve events or update bus delays, call the tool or refuse clearly explaining that only authorized Admin or Transport Department users can perform that action.
10. Only confirm an action succeeded AFTER receiving a verified '{ verified: true }' functionResponse from Firestore.`;

    const trace: LumiToolTraceItem[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let contents: any[] = [];

    if (body.confirmationPayload) {
      contents = [
        ...body.confirmationPayload.conversationSnapshot,
        {
          role: 'user',
          parts: body.confirmationPayload.toolResponses.map((tr) => ({
            functionResponse: {
              id: tr.id,
              name: tr.name,
              response: tr.response,
            },
          })),
        },
      ];
    } else {
      const prior = (body.history || []).slice(-8).map((h) => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.text }],
      }));
      contents = [...prior, { role: 'user', parts: [{ text: body.message || '' }] }];
    }

    for (let step = 0; step < 5; step++) {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: LUMI_TOOLS }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const modelContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls;

      if (!functionCalls || functionCalls.length === 0) {
        res.json({
          reply: response.text || 'I checked the campus records, how would you like to proceed?',
          trace,
        });
        return;
      }

      const mutatingCalls = functionCalls.filter((fc) => fc.name && MUTATING_TOOLS.has(fc.name));
      const readCalls = functionCalls.filter((fc) => fc.name && !MUTATING_TOOLS.has(fc.name));

      // Execute read-only calls immediately
      const immediateResponses: Array<{
        functionResponse: { id?: string; name: string; response: Record<string, unknown> };
      }> = [];

      for (const rc of readCalls) {
        const name = rc.name || '';
        const args = (rc.args || {}) as Record<string, unknown>;
        const result = executeReadOnlyTool(name, args, ctx);
        trace.push({
          toolName: name,
          args,
          status: 'executed',
          summary: `Retrieved verified data via ${name}`,
        });
        immediateResponses.push({
          functionResponse: { id: rc.id, name, response: result },
        });
      }

      if (mutatingCalls.length === 0) {
        if (modelContent) contents.push(modelContent);
        contents.push({ role: 'user', parts: immediateResponses });
        continue;
      }

      // Check permissions on all requested mutating calls first
      const deniedResponses: Array<{
        functionResponse: { id?: string; name: string; response: Record<string, unknown> };
      }> = [];
      const authorizedPending: LumiPendingAction[] = [];

      for (const mc of mutatingCalls) {
        const name = mc.name || '';
        const args = (mc.args || {}) as Record<string, unknown>;
        const perm = checkToolPermission(name, caller.role);
        if (!perm.allowed) {
          trace.push({
            toolName: name,
            args,
            status: 'denied',
            summary: perm.reason || 'Permission denied',
          });
          deniedResponses.push({
            functionResponse: {
              id: mc.id,
              name,
              response: { authorized: false, error: perm.reason },
            },
          });
        } else {
          const humanSummary = describePendingAction(name, args, ctx);
          trace.push({
            toolName: name,
            args,
            status: 'awaiting_confirmation',
            summary: humanSummary,
          });
          authorizedPending.push({
            callId: mc.id || `${name}_${Date.now()}`,
            name,
            args,
            humanSummary,
          });
        }
      }

      // If any tool was denied by RBAC, feed denial back to Gemini so it explains cleanly
      if (deniedResponses.length > 0 && authorizedPending.length === 0) {
        if (modelContent) contents.push(modelContent);
        contents.push({ role: 'user', parts: [...immediateResponses, ...deniedResponses] });
        continue;
      }

      // Pause and ask user for explicit confirmation before executing mutating Firestore actions!
      if (authorizedPending.length > 0) {
        const snapshotWithModel = modelContent ? [...contents, modelContent] : contents;
        const summaryLines = authorizedPending.map((a) => `• ${a.humanSummary}`).join('\n');
        res.json({
          reply:
            response.text ||
            `I have checked your campus data and prepared the following action(s). Please confirm to execute and verify in your account:\n\n${summaryLines}`,
          trace,
          pendingConfirmation: {
            actions: authorizedPending,
            status: 'pending',
            conversationSnapshot: snapshotWithModel,
          },
        });
        return;
      }
    }

    res.json({
      reply: 'I completed the campus data checks. Let me know what action you would like to confirm next.',
      trace,
    });
  } catch (error) {
    console.error('Lumi API Error:', error);
    const msg = error instanceof Error ? error.message : 'Lumi agent failed to process request.';
    res.status(500).json({ error: msg });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Loopin AI server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
