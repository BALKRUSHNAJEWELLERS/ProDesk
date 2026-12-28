// Service worker of the web app; loaded by /sw.js, which sets self.VERSION for each build.
// It keeps only public files: the empty offline page and the build's scripts, styles and fonts. Pages of
// signed-in people, API answers and documents are never put in a cache. What a person may read offline lives
// encrypted in IndexedDB (src/pwa/vault.js).
const DEV = self.VERSION === "dev";
const CACHE = `static-${self.VERSION}`;
const OFFLINE = "/offline";
const ICONS = ["/icons/icon-192.png", "/icons/app-icon.svg"];
const APP_AREA = /^\/(client|pro)(\/|$)/;

async function saveOfflinePage() {
  const cache = await caches.open(CACHE);
  const res = await fetch(OFFLINE, { cache: "reload", credentials: "omit" });
  if (!res.ok || res.redirected) throw new Error("offline page not available");
  const files = (await res.clone().text()).match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? [];
  await cache.addAll([...new Set([...files, ...ICONS])]);
  await cache.put(OFFLINE, res);
}

self.addEventListener("install", (event) => {
  // A new version waits until the person chooses to update; see src/components/pwa/PwaRoot.js
  if (DEV) self.skipWaiting();
  else event.waitUntil(saveOfflinePage());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((k) => k.startsWith("static-") && k !== CACHE);
      await Promise.all(old.map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "update-now") self.skipWaiting();
});

async function offlineAnswer(url) {
  if (url.pathname !== OFFLINE) {
    // Only addresses inside the app keep their query: others can carry one-time codes
    const from = url.pathname + (APP_AREA.test(url.pathname) ? url.search : "");
    return Response.redirect(`${OFFLINE}?${new URLSearchParams({ from })}`);
  }
  const page = await caches.match(OFFLINE, { ignoreVary: true });
  return page ?? Response.error();
}

async function buildFile(request) {
  const saved = await caches.match(request);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") {
    const copy = res.clone();
    caches
      .open(CACHE)
      .then((c) => c.put(request, copy))
      .catch(() => {}); // a full disk must not break the page
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (DEV || request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    if (!url.pathname.startsWith("/api/"))
      event.respondWith(fetch(request).catch(() => offlineAnswer(url)));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(buildFile(request));
  } else if (ICONS.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((saved) => saved ?? fetch(request)));
  }
});

// ---- Push messages ----
self.addEventListener("push", (event) => {
  let n = {};
  try {
    n = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification(n.title || "New notification", {
      body: n.body || "",
      icon: "/icons/icon-192.png",
      tag: n.id, // a repeated message replaces the earlier one
      renotify: Boolean(n.id),
      data: { id: n.id, url: n.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { id, url } = event.notification.data || {};
  const target = new URL(url || "/open", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      if (id) fetch(`/api/notifications/${id}`, { method: "PATCH" }).catch(() => {});
      const open = await self.clients.matchAll({ type: "window" });
      const tab = open.find((c) => c.visibilityState === "visible") || open[0];
      if (tab) {
        await tab.focus();
        const moved = await tab.navigate(target.href).catch(() => null);
        if (moved) return;
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
