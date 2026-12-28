"use strict";
// Informes (.bin): su contenido no cambia, primero la copia guardada. Lo demás: primero la red.
const CACHE = "informes";
const BASE = ["./", "app.css", "app.js", "manifest.webmanifest", "icono-192.png", "indice.json"];

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)));
});
self.addEventListener("activate", e => e.waitUntil(clients.claim()));

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const clave = e.request.mode === "navigate" ? "./" : e.request;
    const guardado = await c.match(clave);
    if (guardado && e.request.url.endsWith(".bin")) return guardado;
    try {
      const r = await fetch(e.request);
      if (r.ok) await c.put(clave, r.clone());
      return r.ok ? r : guardado || r;
    } catch (error) {
      if (guardado) return guardado;
      throw error;
    }
  })());
});

// La página envía los informes vigentes: se descargan los que faltan y se borran los retirados.
self.addEventListener("message", e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  const vigentes = e.data.map(a => new URL(a, registration.scope).href);
  for (const r of await c.keys()) if (r.url.endsWith(".bin") && !vigentes.includes(r.url)) await c.delete(r);
  for (const u of vigentes) if (!await c.match(u)) await c.add(u).catch(() => {});
})()));
