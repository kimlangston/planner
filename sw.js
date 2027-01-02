// Offline: keeps the app's own files on the phone. Never stores or sends your numbers (those stay in the phone's storage).
const CACHE = "debt-planner-v27";   // bump on every phone publish (v5 = total row + fact line, v6 = check-off lowers a debt balance, v7 = 2027 Planner + daily passage, v10 = Vibez HQ name + 2027 full width, v11 = phone sync bar on Home, v12 = Payouts)   v22 = red news on Home   v23 = Harmony guide, v24 = Harmony h1.2, v25 = Harmony h1.3, v26 = guides fresh when online, v27 = guides skip the 10-min browser copy + refresh on return
const FILES = ["./", "./index.html", "./logic.js", "./sync.js", "./passages.js", "./app.js", "./manifest.webmanifest", "./icon-180.png", "./icon-512.png", "./guides/swansong.json", "./guides/harmony.json", "./guides/img/swansong-f-112-guards.svg", "./guides/img/swansong-f-102-route.svg"];   // every guide image is listed here (addAll: a missing one breaks the install)
// 1/2: cache: "reload" = straight from the site, never the browser's own short-term copy (that kept an old guide in v25)
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// 1/2 guides (guides/*.json): the site's copy first when online (so a new guide shows right away), the saved copy when
// there's no signal or the site takes over 4 s. Only the guide text: her ticks live in the page's own storage, never here.
const GUIDE = /\/guides\/[a-z0-9-]{1,40}\.json$/;
function guideFirst(req) {
  return caches.open(CACHE).then(async (c) => {
    const hit = () => c.match(req, { ignoreSearch: true });
    try {
      const r = await Promise.race([fetch(req.url, { cache: "no-store" }), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 4000))]);
      if (r && r.ok) { c.put(req, r.clone()); return r; }
      return (await hit()) || r;
    } catch { const h = await hit(); if (h) return h; throw new Error("offline, no saved guide"); }
  });
}
// everything else: cached copy first (works with no signal); refresh it in the background when online, so an update shows on the next open.
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (GUIDE.test(new URL(req.url).pathname)) return e.respondWith(guideFirst(req));
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
