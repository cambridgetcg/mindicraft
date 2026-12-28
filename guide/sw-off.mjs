// The saved copy, taken away. When SAVING in offline.mjs is false, the build puts
// this file at /sw.mjs in place of sw.mjs. A browser that has the old worker asks
// for that address again as its reader opens pages. It then finds this one, which
// removes every saved copy and then itself. It answers no request, so from its
// first moment every page comes from the site.
//
// Do not delete /sw.mjs instead: a missing file leaves the old worker in place.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(leave()));

async function leave() {
  try {
    for (const name of await caches.keys())
      if (name.startsWith('mindicraft-offline/')) await caches.delete(name);
  } finally {
    await self.registration.unregister();
  }
}
