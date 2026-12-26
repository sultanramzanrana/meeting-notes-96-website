// Meeting Notes 96 app shell cache. Meeting data is never cached here;
// notes live sealed in localStorage / encrypted .mn96 only.
const CACHE = "meeting-notes-96-v6";
const SHELL = ["./", "index.html", "privacy.html", "styles.css", "app.js",
  "vault.mjs", "drive.mjs", "approval.mjs", "config.mjs", "google-auth.mjs",
  "transcribe.mjs", "msr96.mjs", "shared-96-auth.mjs", "auth96.mjs",
  "sealed96.mjs", "vault-link.mjs", "autosave.mjs", "help.html", "manifest.webmanifest", "icon.svg"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || caches.match("index.html")))
  );
});
