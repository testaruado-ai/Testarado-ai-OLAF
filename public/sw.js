// Service worker: avisos push y página sin señal para el QR de asistencia (sin cache offline).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {}
  // El iPhone pinta siempre el icono de la app; el de Taru se ve en Android y escritorio.
  // shortcut: el círculo lleva el color de Olaf (#504A2C); con otro restaurante, un icono por marca
  const taru = d.title === "Taru";
  event.waitUntil(
    self.registration.showNotification(d.title || "OLAF", {
      body: d.body || "",
      icon: taru ? "/brand/taru-aviso-192.png" : "/icon-192.png",
      badge: taru ? "/brand/taru.png" : "/badge-96.png", // Android usa solo la silueta (blanco sobre transparente)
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

// Sin señal: solo la navegación al QR de asistencia, y solo si la red falla.
// Guarda la marca en localStorage (misma clave y forma que lib/pendientes.ts).
const QR_RE = /^\/qr\/([a-z0-9-]{1,40})\/([0-9a-fA-F]{12})$/;

function paginaSinSenal(slug, codigo, t) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin señal</title>
<style>body{margin:0;padding:32px 20px;background:#E5E1D8;color:#504A2C;font:18px/1.5 system-ui,sans-serif}
h1{font-size:28px;margin:0 0 16px}p{margin:0 0 12px}</style></head><body>
<h1>Sin señal</h1>
<p id="ok">Guardamos tu marca de las <b id="h">--:--</b> en este celular.</p>
<p id="ok2">Abre la plataforma cuando vuelva la señal y se enviará sola (máximo 30 minutos).</p>
<p id="mal" hidden>No pudimos guardar tu marca en este celular. Avísale a tu jefe.</p>
<p><a href="/${slug}/asistencia">Abrir la plataforma</a></p>
<script>
(function(){
var slug=${JSON.stringify(slug)},codigo=${JSON.stringify(codigo.toLowerCase())},now=${Number(t)},ok=false;
try{
var l=JSON.parse(localStorage.getItem("asistencia_pendientes")||"[]");
if(!Array.isArray(l))l=[];
if(!l.some(function(p){return p&&p.slug===slug&&p.codigo===codigo;})){
l.push({slug:slug,codigo:codigo,at:now,confirmada:false});
localStorage.setItem("asistencia_pendientes",JSON.stringify(l));}
ok=true;
}catch(e){}
if(!ok){document.getElementById("ok").hidden=true;document.getElementById("ok2").hidden=true;document.getElementById("mal").hidden=false;}
var d=new Date(now);
document.getElementById("h").textContent=("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2);
window.addEventListener("online",function(){location.href=${JSON.stringify("/" + slug + "/asistencia")};});
})();
</script></body></html>`;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.mode !== "navigate") return;
  let m;
  try {
    m = QR_RE.exec(new URL(req.url).pathname);
  } catch {}
  if (!m) return;
  const t = Date.now(); // hora en que se abrió el QR: es la hora de la marca
  const sinSenal = () =>
    new Response(paginaSinSenal(m[1], m[2], t), {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  // La red tiene 10 s: pasado ese tiempo (o si falla) se muestra la página sin señal.
  const corte = new Promise((_, no) => setTimeout(no, 10000));
  event.respondWith(Promise.race([fetch(req), corte]).catch(sinSenal));
});
