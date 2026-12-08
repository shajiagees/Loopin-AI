const scheduledTimers = new Map();

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SHOW_NOTIFICATION') {
    event.waitUntil(
      self.registration.showNotification(data.title || 'Loopin AI Alert', {
        body: data.body || '',
        tag: data.tag || `loopin_${Date.now()}`,
        renotify: true,
        requireInteraction: data.priority === 'high',
      })
    );
  }

  if (data.type === 'SCHEDULE_NOTIFICATION' && data.id) {
    if (scheduledTimers.has(data.id)) {
      clearTimeout(scheduledTimers.get(data.id));
      scheduledTimers.delete(data.id);
    }
    const delayMs = Number(data.delayMs);
    if (Number.isFinite(delayMs) && delayMs >= 0 && delayMs <= 2147483647) {
      const timer = setTimeout(() => {
        scheduledTimers.delete(data.id);
        self.registration.showNotification(data.title || 'Loopin AI Reminder', {
          body: data.body || '',
          tag: `rem_${data.id}`,
          renotify: true,
          requireInteraction: true,
        });
      }, delayMs);
      scheduledTimers.set(data.id, timer);
    }
  }

  if (data.type === 'CANCEL_SCHEDULED' && data.id) {
    if (scheduledTimers.has(data.id)) {
      clearTimeout(scheduledTimers.get(data.id));
      scheduledTimers.delete(data.id);
    }
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
      return undefined;
    })
  );
});
