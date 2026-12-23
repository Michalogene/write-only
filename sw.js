// Lets the room open without a connection. Pictures and fonts come from the
// cache; pages and code are asked for first, so an update is never held back.
const CACHE = "write-only-6";
const CORE = ["./", "app/style.css", "app/main.js", "app/room.js", "app/glass.js", "app/geometry.js", "app/store.js", "app/photos.js", "app/count.js", "app/links.js", "app/sound.js"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith("write-only-") && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  const keep = (r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); } return r; };
  if (/\/assets\/(room|fonts)\//.test(url.pathname)) e.respondWith(caches.match(request).then((hit) => hit || fetch(request).then(keep)));
  else e.respondWith(fetch(request).then(keep).catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || Response.error())));
});
