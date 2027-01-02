// Offline: keeps the app's own files on the phone. Never stores or sends your numbers (those stay in the phone's storage).
const CACHE = "debt-planner-v25";   // bump on every phone publish (v5 = total row + fact line, v6 = check-off lowers a debt balance, v7 = 2027 Planner + daily passage, v10 = Vibez HQ name + 2027 full width, v11 = phone sync bar on Home, v12 = Payouts)   v22 = red news on Home   v23 = Harmony guide, v24 = Harmony h1.2, v25 = Harmony h1.3
const FILES = ["./", "./index.html", "./logic.js", "./sync.js", "./passages.js", "./app.js", "./manifest.webmanifest", "./icon-180.png", "./icon-512.png", "./guides/swansong.json", "./guides/harmony.json", "./guides/img/swansong-f-112-guards.svg", "./guides/img/swansong-f-102-route.svg"];   // every guide image is listed here (addAll: a missing one breaks the install)
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Cached copy first (works with no signal); refresh it in the background when online, so an update shows on the next open.
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
