/* AutiBoard service worker.
   - App shell (pages, scripts, styles, icons, sounds) is precached on install
     under a versioned cache name.
   - Every request is network-first (always the newest files when online); the caches are the
     offline fallback, refreshed as files are fetched.
   - Old caches are deleted on activate.
   VERSION and SHELL are filled in by reading-corner/tools/build_sw.py. */
const VERSION = "a1acb72b";
const SHELL_CACHE = "autiboard-shell-" + VERSION;
const RUNTIME_CACHE = "autiboard-runtime-v2";
const SHELL = [
  // SHELL-START
  "./",
  "account.html",
  "app.js",
  "blends.html",
  "calm.html",
  "care.js",
  "checkin.html",
  "choice.html",
  "color-count.html",
  "colours.html",
  "count-images.html",
  "count.html",
  "counting.html",
  "data/blends.json",
  "data/choices.json",
  "data/color-count.json",
  "data/colours.json",
  "data/count-images.json",
  "data/count-objects.json",
  "data/first-then.json",
  "data/framework.json",
  "data/i-see.json",
  "data/norsk-vocab.json",
  "data/rooms.json",
  "data/see-say.json",
  "data/shapes.json",
  "data/sing.json",
  "data/stories.json",
  "data/story-bear-bee.json",
  "data/together.json",
  "data/vocab.json",
  "data.js",
  "first-then.html",
  "fonts/andika-latin-1.woff2",
  "fonts/andika-latin-3.woff2",
  "fonts/andika-latin-ext-0.woff2",
  "fonts/andika-latin-ext-2.woff2",
  "fonts/fonts.css",
  "fonts/noto-sans-devanagari-devanagari-4.woff2",
  "fonts/noto-sans-devanagari-latin-6.woff2",
  "fonts/noto-sans-devanagari-latin-ext-5.woff2",
  "fonts/nunito-latin-8.woff2",
  "fonts/nunito-latin-ext-7.woff2",
  "games.html",
  "gate.js",
  "i-see.html",
  "i18n.js",
  "icons/home/activities.svg",
  "icons/home/kid-zone.svg",
  "icons/home/progress.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/icon.svg",
  "icons/settings/checkins.svg",
  "icons/settings/ipad.svg",
  "icons/settings/language.svg",
  "icons/settings/overview.svg",
  "icons/settings/people.svg",
  "icons/settings/pin.svg",
  "icons/settings/voice.svg",
  "index.html",
  "lock.js",
  "manifest.json",
  "modes.js",
  "norsk-vocab.html",
  "privacy.html",
  "reading.html",
  "rooms-scenes.js",
  "rooms-svg.js",
  "rooms.html",
  "see-say-folder.html",
  "see-say.html",
  "shapes.html",
  "sing.html",
  "sounds/correct.mp3",
  "sounds/wrong.mp3",
  "story.html",
  "storybook.html",
  "styles.css",
  "summary.html",
  "timer.html",
  "together.html",
  "vocab.html",
  "voice.html",
  // SHELL-END
];

// Cloudflare redirects "page.html" to "page". Browsers refuse to show a
// redirected response for a page load, so store a clean copy instead.
function clean(res) {
  if (!res.redirected) return Promise.resolve(res);
  return res.blob().then((b) => new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers }));
}

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(SHELL_CACHE).then((c) =>
      // one by one so a single missing file does not break the install
      Promise.all(SHELL.map((u) =>
        fetch(new Request(u, { cache: "reload" }))
          .then(clean)
          .then((res) => { if (res.ok) return c.put(u, res); })
          .catch(() => {})))
    ).then(() => self.skipWaiting())   // new pages use the new version on their next load
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith("autiboard-shell-") && k !== SHELL_CACHE || k === "autiboard-runtime-v1" || k.startsWith("reading-corner-"))
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// the page asks the waiting worker to take over when the user taps "Update"
self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;            // fonts etc. go straight to the network
  // account data is never served from the cache (stale progress would overwrite newer progress);
  // family photos, profile and vocab pack are cached so the app works offline
  if (url.pathname.includes("/api/") && !/\/api\/(photos\/|profile$|vocab$)/.test(url.pathname)) return;

  // Network first for everything, so pages, styles and scripts are always the same version when online
  // (cache-first once mixed a new page with an old stylesheet). The caches are the offline fallback.
  e.respondWith(
    fetch(req, { cache: "no-cache" })
      .then(clean)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((shell) => shell.match(req, { ignoreSearch: true }).then((hit) =>
            caches.open(hit ? SHELL_CACHE : RUNTIME_CACHE).then((c) => c.put(hit ? new URL(hit.url).pathname : req, copy))));
        }
        return res;
      })
      .catch(() => caches.open(SHELL_CACHE).then((shell) => shell.match(req, { ignoreSearch: true })
        .then((hit) => hit || caches.match(req, { ignoreSearch: true }))
        .then((r) => r || (req.mode === "navigate" ? shell.match("./") : Response.error()))))
  );
});
