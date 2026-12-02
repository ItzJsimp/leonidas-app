// Leonidas service worker: fast cached app shell and durable cache for build and static assets.
// App pages use stale-while-revalidate so repeat opens paint immediately while refreshing in the background.
// Pairing, API, WebSocket, attachments, and previews always bypass the shell cache.

const CACHE = "leonidas-shell-v1";
const SHELL_KEY = "/__shell";
// shortcut: evicts by insertion order, not last use; upgrade to LRU if old builds crowd the cap.
const MAX_ASSETS = 400;
const HASHED_ASSET = /^\/assets\/.+-[\w-]{8}\.[^/]+$/;
const IMMUTABLE_FONT_ASSET = /^\/fonts\/.+\.woff2$/;
const STATIC_SHELL_ASSET =
  /^(?:\/brand\/.+|\/apple-touch-icon\.png|\/icon-192\.png|\/manifest\.webmanifest)$/;
const NETWORK_ONLY_NAVIGATION = /^\/(?:pair(?:\/|$)|api\/|attachments\/)/;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (NETWORK_ONLY_NAVIGATION.test(url.pathname)) {
      event.respondWith(networkFirstPage(request, event, false));
    } else {
      event.respondWith(staleWhileRevalidatePage(request, event));
    }
  } else if (HASHED_ASSET.test(url.pathname)) {
    event.respondWith(cacheFirstAsset(request, event, true));
  } else if (IMMUTABLE_FONT_ASSET.test(url.pathname)) {
    event.respondWith(cacheFirstAsset(request, event, false));
  } else if (STATIC_SHELL_ASSET.test(url.pathname)) {
    event.respondWith(staleWhileRevalidateAsset(request, event));
  }
});

async function staleWhileRevalidatePage(request, event) {
  const cache = await caches.open(CACHE);
  const cachedShell = await cache.match(SHELL_KEY);
  const networkFetch = fetch(request).then((response) => {
    if (response.ok && (response.headers.get("content-type") ?? "").includes("text/html")) {
      event.waitUntil(saveShell(response.clone()));
    }
    return response;
  });

  if (cachedShell) {
    event.waitUntil(networkFetch.catch(() => undefined));
    return cachedShell;
  }

  try {
    return await networkFetch;
  } catch (error) {
    const shell = await cache.match(SHELL_KEY);
    if (shell) return shell;
    throw error;
  }
}

async function networkFirstPage(request, event, allowShellFallback) {
  try {
    const response = await fetch(request);
    if (
      allowShellFallback &&
      response.ok &&
      (response.headers.get("content-type") ?? "").includes("text/html")
    ) {
      event.waitUntil(saveShell(response.clone()));
    }
    return response;
  } catch (error) {
    if (allowShellFallback) {
      const shell = await caches.open(CACHE).then((cache) => cache.match(SHELL_KEY));
      if (shell) return shell;
    }
    throw error;
  }
}

// Only the app page is a valid offline shell; other HTML (pairing, previews) is skipped.
async function saveShell(response) {
  const html = await response.text();
  if (!html.includes('id="root"')) return;
  const cache = await caches.open(CACHE);
  await cache.put(
    SHELL_KEY,
    new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }),
  );
}

async function cacheFirstAsset(request, event, requireImmutableHeader) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // The server marks only real build output immutable; a custom file with a hash-like name is not.
  const canCache =
    response.ok &&
    (!requireImmutableHeader ||
      (response.headers.get("cache-control") ?? "").includes("immutable"));
  if (canCache) {
    event.waitUntil(storeAsset(cache, request, response.clone()));
  }
  return response;
}

async function staleWhileRevalidateAsset(request, event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const networkFetch = fetch(request).then((response) => {
    if (response.ok) {
      event.waitUntil(storeAsset(cache, request, response.clone()));
    }
    return response;
  });

  if (cached) {
    event.waitUntil(networkFetch.catch(() => undefined));
    return cached;
  }
  return networkFetch;
}

async function storeAsset(cache, request, response) {
  await cache.put(request, response);
  const keys = (await cache.keys()).filter((key) => new URL(key.url).pathname !== SHELL_KEY);
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)),
  );
}

// Alerts with the app closed. The push carries no text (the server sends none), so the message
// is fixed. A push must always show something, or the browser stops allowing alerts.
self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("Leonidas needs you", {
      body: "An agent is waiting on you, or a run failed. Tap to open.",
      icon: "/icon-192.png",
      tag: "leonidas-needs-you",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows[0];
      if (open) {
        // The page moves itself (no reload), so a chat the user is typing in keeps its text.
        open.postMessage({ type: "open", to: "/inbox" });
        return open.focus();
      }
      return self.clients.openWindow("/inbox");
    }),
  );
});
