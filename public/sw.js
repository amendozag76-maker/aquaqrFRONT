// Service worker mínimo: permite instalar AGUA/24 como app en el celular.
// No guarda nada en caché; todo se pide siempre al servidor.
// También recibe las alertas del panel (notificaciones push) y las muestra con vibración.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'Alerta Agua/24';
  const options = {
    body: data.body || '',
    tag: data.tag || 'agua24-alert',
    renotify: true,
    requireInteraction: data.requireInteraction !== false,
    vibrate: [400, 150, 400, 150, 800],
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: data.url || '/water-monitor?view=alerts' },
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    // Si el panel está abierto, que suene también la alarma ahí.
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach((client) => client.postMessage({ type: 'agua24-alert', title, body: options.body }));
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/water-monitor?view=alerts', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(url).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
