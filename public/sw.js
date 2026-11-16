// Service worker solo para avisos push (sin cache offline).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {}
  event.waitUntil(
    self.registration.showNotification(d.title || "Testarudo", {
      body: d.body || "",
      icon: "/icon-192.png",
      badge: "/badge-96.png", // Android usa solo la silueta (blanco sobre transparente)
      data: { url: d.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const u = event.notification.data && event.notification.data.url;
  // Solo el mismo origen: new URL normaliza "/\x" y "//x" como otro sitio.
  let url = "/";
  try {
    const r = new URL(u, self.location.origin);
    if (r.origin === self.location.origin) url = r.pathname + r.search + r.hash;
  } catch {}
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (all) => {
      const c = all.find((w) => new URL(w.url).origin === self.location.origin);
      if (!c) return self.clients.openWindow(url);
      await c.focus();
      try {
        await c.navigate(url);
      } catch {
        await self.clients.openWindow(url);
      }
    }),
  );
});
