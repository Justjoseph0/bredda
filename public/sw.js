/*
 * Bredda service worker. Plain JavaScript, no libraries.
 *
 * What it caches:
 *   - /_next/static/* (JavaScript, CSS, fonts). These file names change whenever their
 *     content changes, so a cached copy can never be out of date.
 *   - The offline page and the app icons, refreshed on every deploy.
 *
 * What it never caches: pages, page data, Server Actions, /api, login or session anything.
 * Those always come from the network, so a farmer never sees old animal data or an old login.
 * When a page cannot be loaded because there is no network, the offline page is shown instead.
 */

// Registered as /sw.js?v=<build id>. A new deploy means a new URL, which installs a fresh worker.
const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const STATIC_CACHE = "bredda-static"; // kept across deploys, trimmed to MAX_STATIC entries
const SHELL_CACHE = `bredda-shell-${VERSION}`; // offline page + icons for this deploy
const OFFLINE_URL = "/offline";
const SHELL_FILES = ["/icon.svg", "/icons/icon-192.png"];
const MAX_STATIC = 150;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // No cookies: the offline page is the same for everyone and must not touch the session.
      const response = await fetch(OFFLINE_URL, { cache: "reload", credentials: "omit" });
      if (!response.ok) throw new Error(`Could not fetch the offline page (${response.status})`);
      const html = await response.clone().text();
      await cache.put(OFFLINE_URL, response);
      await Promise.all(SHELL_FILES.map((url) => cache.add(url).catch(() => {})));

      // Also keep the CSS, JavaScript and font the offline page needs, so it shows in our style.
      const assets = new Set(html.match(/\/_next\/static\/[^"'\s\\)]+/g) || []);
      const staticCache = await caches.open(STATIC_CACHE);
      await Promise.all([...assets].map((url) => staticCache.add(url).catch(() => {})));

      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Remove the offline page and icons of older deploys.
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith("bredda-shell-") && n !== SHELL_CACHE).map((n) => caches.delete(n)),
      );
      // Start page requests while the worker wakes up, so it never slows a page down.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // Server Actions, logins, forms: network only
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Opening a page: always the network. Only when that fails, the offline page.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preloaded = await event.preloadResponse;
          return preloaded || (await fetch(request));
        } catch {
          const offline = await caches.match(OFFLINE_URL, { cacheName: SHELL_CACHE });
          return offline || Response.error();
        }
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (SHELL_FILES.includes(url.pathname) || url.pathname.startsWith("/icons/")) {
    event.respondWith(caches.match(request, { cacheName: SHELL_CACHE }).then((hit) => hit || fetch(request)));
  }
  // Everything else (page data, /api, images, the manifest) is left to the browser as normal.
});

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone());
    trim(cache);
  }
  return response;
}

// Keep the cache small on cheap phones: drop the oldest files beyond MAX_STATIC.
async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_STATIC; i++) await cache.delete(keys[i]);
}

// ---- Phone reminders (web push) ----------------------------------------------------------
// The server sends { title, body, url, tag, shown }. The tag means a repeat of the same message
// replaces the earlier one instead of showing twice. Every push shows a notification. Only after
// it is shown, the worker sends `shown` (a token only this message carries) back to Bredda, so
// the farmer's reminder record says when the phone really showed it. If that fails (no network),
// nothing else happens: the notification is already on the screen.

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/today";
  const shown = typeof data.shown === "string" && /^[a-f0-9]{32}$/.test(data.shown) ? data.shown : null;
  event.waitUntil(
    (async () => {
      const urgent = data.urgent === true;
      await self.registration.showNotification(data.title || "Bredda", {
        body: data.body || "Open Bredda to see today's jobs.",
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-96.png",
        tag: data.tag || "bredda",
        lang: "en",
        // The token comes back on a tap too, so Bredda knows the farmer tapped it.
        data: { url, token: shown },
        // The birth alarm. What phones do with it: Android (Chrome) keeps it on screen until tapped
        // and sounds again for each of the day's 3 messages, with the sound the phone gives Bredda
        // (Settings > Notifications). iPhone ignores these and uses its own notification settings.
        // No phone lets a web app pick the sound; vibrate is ignored on Android 8 and later.
        ...(urgent ? { requireInteraction: true, renotify: true, silent: false, vibrate: [400, 150, 400, 150, 800] } : {}),
      });
      if (!shown) return;
      try {
        await fetch("/api/push/shown", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: shown }),
          credentials: "omit",
          keepalive: true,
          signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(10000) : undefined,
        });
      } catch {
        // Not recorded; the notification is shown all the same.
      }
    })(),
  );
});

// Tapping it opens that animal's page, or Today. An open Bredda window is reused.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || "/today";
  const token = event.notification.data && event.notification.data.token;
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      // Tapped: tell Bredda (no login needed, the token is the proof). Never holds up opening.
      if (typeof token === "string" && /^[a-f0-9]{32}$/.test(token)) {
        fetch("/api/push/tapped", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
          credentials: "omit",
          keepalive: true,
        }).catch(() => {});
      }
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const mine = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (mine) {
        await mine.focus();
        if (mine.url !== target && "navigate" in mine) {
          try {
            await mine.navigate(target);
            return;
          } catch {
            // Not controlled by this worker yet: open a new window instead.
          }
        } else return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
