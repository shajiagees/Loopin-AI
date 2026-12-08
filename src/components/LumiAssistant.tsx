import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { LUMI_AVATAR_URL } from '../seedData';
import { executeAndVerifyLumiAction } from '../services/campusDb';
import {
  formatRoleLabel,
  type BusRoute,
  type CampusEvent,
  type Club,
  type College,
  type CommunityPost,
  type LumiChatMessage,
  type LumiPendingAction,
  type LumiToolTraceItem,
  type UserPrivateProfile,
  type UserPublicProfile,
  type UserReminder,
  type UserRole,
} from '../types';

interface LumiAssistantProps {
  user: User;
  role: UserRole;
  publicProfile: UserPublicProfile;
  privateProfile: UserPrivateProfile;
  colleges: College[];
  events: CampusEvent[];
  clubs: Club[];
  busRoutes: BusRoute[];
  posts: CommunityPost[];
  reminders: UserReminder[];
  messages: LumiChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<LumiChatMessage[]>>;
}

const SUGGESTED_PROMPTS = [
  'Lumi, find a hackathon at DCCE this month, check my schedule, save it, and remind me one day before.',
  'Intha week DCCE bus D1 departure, stop timings, and live status enna? Remind me 10 mins before.',
  'Find a bus going to DCCE Campus Main Gate via Tambaram and show all stop timings.',
  'Summarize official DCCE announcements and check my upcoming reminders.',
];

export const LumiAssistant: React.FC<LumiAssistantProps> = ({
  user,
  role,
  publicProfile,
  privateProfile,
  colleges,
  events,
  clubs,
  busRoutes,
  posts,
  reminders,
  messages,
  setMessages,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  function buildContextPayload() {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const localYmdHm = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}`;

    return {
      colleges,
      events,
      clubs,
      busRoutes,
      posts,
      reminders,
      savedEventIds: privateProfile.savedEventIds,
      followedClubIds: privateProfile.followedClubIds,
      currentDate: `${localYmdHm} (Local Browser Time) | ISO: ${now.toISOString()}`,
    };
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || loading) return;

    setErrorMsg(null);
    if (!textOverride) setInput('');

    const userMsg: LumiChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/lumi/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          message: text,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          context: buildContextPayload(),
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        trace?: LumiToolTraceItem[];
        pendingConfirmation?: {
          actions: LumiPendingAction[];
          status: 'pending';
          conversationSnapshot: unknown[];
        };
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Failed to reach Lumi AI.');
      }

      const assistantMsg: LumiChatMessage = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        text: data.reply || 'Done.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        trace: data.trace,
        pendingConfirmation: data.pendingConfirmation,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete Lumi request.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmActions(messageId: string) {
    const targetMsg = messages.find((m) => m.id === messageId);
    if (!targetMsg?.pendingConfirmation || confirmingId) return;

    setConfirmingId(messageId);
    setErrorMsg(null);

    try {
      const actions = targetMsg.pendingConfirmation.actions;
      const verifiedResponses: Array<{
        id?: string;
        name: string;
        response: Record<string, unknown>;
      }> = [];

      for (const action of actions) {
        const res = await executeAndVerifyLumiAction(action, {
          user,
          role,
          privateProfile,
          publicProfile,
          events,
          clubs,
          busRoutes,
        });
        verifiedResponses.push(res);
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.pendingConfirmation
            ? {
                ...m,
                pendingConfirmation: { ...m.pendingConfirmation, status: 'confirmed' },
              }
            : m
        )
      );

      const idToken = await user.getIdToken();
      const followUpRes = await fetch('/api/lumi/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          context: buildContextPayload(),
          confirmationPayload: {
            conversationSnapshot: targetMsg.pendingConfirmation.conversationSnapshot || [],
            toolResponses: verifiedResponses,
          },
        }),
      });

      const followData = (await followUpRes.json()) as {
        reply?: string;
        trace?: LumiToolTraceItem[];
        error?: string;
      };

      if (!followUpRes.ok) {
        throw new Error(followData.error || 'Verification response failed.');
      }

      const verifiedTrace: LumiToolTraceItem[] = verifiedResponses.map((vr) => ({
        toolName: vr.name,
        args: vr.response,
        status: vr.response.verified ? 'verified' : 'denied',
        summary: vr.response.verified
          ? `Verified in Firestore (${vr.name})`
          : `Verification failed (${String(vr.response.error || 'error')})`,
      }));

      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}_v`,
          role: 'assistant',
          text: followData.reply || 'Actions executed and verified in your account.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          trace: [...verifiedTrace, ...(followData.trace || [])],
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action execution failed.');
    } finally {
      setConfirmingId(null);
    }
  }

  function handleCancelActions(messageId: string) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.pendingConfirmation
          ? {
              ...m,
              pendingConfirmation: { ...m.pendingConfirmation, status: 'cancelled' },
            }
          : m
      )
    );
  }

  return (
    <div className="flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden h-[calc(100vh-11rem)] min-h-[540px]">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90">
        <div className="flex items-center gap-3 min-w-0">
          {!avatarFailed ? (
            <img
              src={LUMI_AVATAR_URL}
              alt="Lumi AI Assistant"
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Lumi AI Campus Agent
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Tool-verified planning · English & Tamil-English · Role: {formatRoleLabel(role)}
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear chat
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {messages.length === 0 && (
          <div className="space-y-5 max-w-2xl">
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Vanakkam {publicProfile.displayName.split(' ')[0]} — how can I coordinate your campus day?
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                I retrieve verified campus events, check schedule conflicts, inspect bus status, summarize announcements, and ask for your confirmation before saving or scheduling reminders.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="text-left px-4 py-3 text-sm text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} space-y-2`}
          >
            <div
              className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {msg.text}
            </div>

            {/* Tool Execution Trace */}
            {msg.trace && msg.trace.length > 0 && (
              <div className="max-w-[88%] w-full space-y-1 pl-1">
                {msg.trace.map((t, idx) => (
                  <div
                    key={`${msg.id}_tr_${idx}`}
                    className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400"
                  >
                    {t.status === 'verified' ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : t.status === 'denied' ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    )}
                    <span className="font-mono text-[11px]">{t.toolName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{t.summary}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Interactive Confirmation Gate */}
            {msg.pendingConfirmation && (
              <div className="max-w-[88%] w-full bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    Confirmation Required Before Execution
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {msg.pendingConfirmation.status}
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {msg.pendingConfirmation.actions.map((act) => (
                    <li key={act.callId} className="flex items-start gap-2">
                      <span className="font-mono text-indigo-600 dark:text-indigo-400 shrink-0">
                        [{act.name}]
                      </span>
                      <span>{act.humanSummary}</span>
                    </li>
                  ))}
                </ul>

                {msg.pendingConfirmation.status === 'pending' && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={confirmingId === msg.id}
                      onClick={() => void handleConfirmActions(msg.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {confirmingId === msg.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      Confirm & Execute
                    </button>
                    <button
                      type="button"
                      disabled={confirmingId === msg.id}
                      onClick={() => handleCancelActions(msg.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono px-1">
              {msg.timestamp}
            </span>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
            <span>Lumi is planning and verifying campus data...</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 flex items-center gap-2.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Lumi in English or Tamil-English..."
          aria-label="Message Lumi AI"
          className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
};
