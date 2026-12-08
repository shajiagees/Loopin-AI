import type { UserReminder } from '../types';

let swRegistration: ServiceWorkerRegistration | null = null;

export async function registerNotificationWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    swRegistration = await navigator.serviceWorker.register('/sw.js');
    return swRegistration;
  } catch {
    return null;
  }
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function playAlertTone(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay restriction
  }
}

export type NormalizedPriority = 'high' | 'medium' | 'low';

export function normalizePriority(
  priority: 'low' | 'medium' | 'normal' | 'high' | string | undefined
): NormalizedPriority {
  if (priority === 'high') return 'high';
  if (priority === 'low') return 'low';
  return 'medium';
}

export function getPriorityTheme(
  priority: 'low' | 'medium' | 'normal' | 'high' | string | undefined
) {
  const norm = normalizePriority(priority);
  if (norm === 'high') {
    return {
      key: 'high' as const,
      label: 'High Priority',
      shortLabel: 'HIGH',
      cardClass:
        'border-l-4 border-l-red-600 border-red-200 dark:border-red-800/80 bg-red-50/90 dark:bg-red-950/35',
      popupClass:
        'border-l-4 border-l-red-600 border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/95 shadow-lg',
      iconBoxClass: 'bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-300',
      badgeClass: 'bg-red-600 text-white',
      textAccentClass: 'text-red-700 dark:text-red-300',
    };
  }
  if (norm === 'medium') {
    return {
      key: 'medium' as const,
      label: 'Medium Priority',
      shortLabel: 'MEDIUM',
      cardClass:
        'border-l-4 border-l-orange-500 border-orange-200 dark:border-orange-800/80 bg-orange-50/90 dark:bg-orange-950/35',
      popupClass:
        'border-l-4 border-l-orange-500 border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/95 shadow-lg',
      iconBoxClass: 'bg-orange-100 dark:bg-orange-900/60 text-orange-700 dark:text-orange-300',
      badgeClass: 'bg-orange-500 text-white',
      textAccentClass: 'text-orange-700 dark:text-orange-300',
    };
  }
  return {
    key: 'low' as const,
    label: 'Low Priority',
    shortLabel: 'LOW',
    cardClass:
      'border-l-4 border-l-emerald-600 border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/35',
    popupClass:
      'border-l-4 border-l-emerald-600 border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/95 shadow-lg',
    iconBoxClass: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300',
    badgeClass: 'bg-emerald-600 text-white',
    textAccentClass: 'text-emerald-700 dark:text-emerald-300',
  };
}

export async function showSystemNotification(params: {
  title: string;
  body: string;
  tag?: string;
  priority?: 'low' | 'medium' | 'normal' | 'high';
}): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if (swRegistration?.active) {
      swRegistration.active.postMessage({
        type: 'SHOW_NOTIFICATION',
        title: params.title,
        body: params.body,
        tag: params.tag,
        priority: params.priority === 'high' ? 'high' : 'normal',
      });
      return;
    }
    if (swRegistration) {
      await swRegistration.showNotification(params.title, {
        body: params.body,
        tag: params.tag,
      });
      return;
    }
    new Notification(params.title, { body: params.body, tag: params.tag });
  } catch {
    // Fallback ignored if browser blocks notification
  }
}

export function parseReminderTimestamp(remindAt: string): number {
  const normalized = remindAt.trim().includes('T')
    ? remindAt.trim()
    : remindAt.trim().replace(' ', 'T');
  const ts = Date.parse(normalized);
  return Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts;
}

export function syncRemindersWithServiceWorker(reminders: UserReminder[], dndEnabled: boolean): void {
  if (!swRegistration?.active) return;
  const now = Date.now();
  for (const rem of reminders) {
    if (rem.completed || rem.triggered || dndEnabled) {
      swRegistration.active.postMessage({ type: 'CANCEL_SCHEDULED', id: rem.id });
      continue;
    }
    const targetMs = parseReminderTimestamp(rem.remindAt);
    const delayMs = targetMs - now;
    if (delayMs > 0 && delayMs <= 24 * 60 * 60 * 1000) {
      swRegistration.active.postMessage({
        type: 'SCHEDULE_NOTIFICATION',
        id: rem.id,
        title: `Loopin AI Reminder: ${rem.title}`,
        body: `Scheduled for ${rem.remindAt} (${rem.type})`,
        delayMs,
      });
    }
  }
}
