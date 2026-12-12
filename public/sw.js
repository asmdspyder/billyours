// Minimal pass-through Service Worker for PWA installability on Chrome / Edge.
// Intentionally performs NO response caching so auth sessions and dynamic POS pages
// always load fresh from the network.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Network pass-through only.
});
