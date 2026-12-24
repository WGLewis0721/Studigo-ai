const SHELL_CACHE = "studigo-shell-v1";
const PACK_CACHE = "studigo-pack-v1";
const OWN_PREFIX = "studigo-";
const CURRENT_CACHES = [SHELL_CACHE, PACK_CACHE];
const SHELL = ["/"];
const PACK_PAGE = "/pack";
const STATIC = "/_next/static/";

/** The page is stored last, so a stored page always has every script and style it asks for. */
async function keepPackPage(response) {
  if (!response.ok || response.type !== "basic") throw new Error("The pack page is not available.");
  const html = await response.clone().text();
  const wanted = new Set((html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) || []).map((path) => new URL(path.replace(/&amp;/g, "&"), self.location.origin).href));
  const cache = await caches.open(PACK_CACHE);
  await Promise.all([...wanted].map(async (href) => {
    if (!(await cache.match(href))) await cache.add(href);
  }));
  await cache.put(PACK_PAGE, response);
  const stale = (await cache.keys()).filter(({ url }) => new URL(url).pathname.startsWith(STATIC) && !wanted.has(url));
  await Promise.all(stale.map((request) => cache.delete(request)));
}

const fetchPackPage = () => fetch(PACK_PAGE, { cache: "reload" });

async function packPage(event) {
  try {
    const fresh = await fetch(event.request);
    event.waitUntil(keepPackPage(fresh.clone()).catch(() => undefined));
    return fresh;
  } catch {
    const cache = await caches.open(PACK_CACHE);
    return (await cache.match(PACK_PAGE)) || Response.error();
  }
}

async function staticFile(request) {
  const cache = await caches.open(PACK_CACHE);
  return (await cache.match(request)) || fetch(request);
}

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)),
    fetchPackPage().then(keepPackPage).catch(() => undefined)
  ]));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(OWN_PREFIX) && !CURRENT_CACHES.includes(key)).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data !== "keep-pack-page" || !event.ports[0]) return;
  event.waitUntil(
    fetchPackPage().then(keepPackPage).then(() => event.ports[0].postMessage(true), () => event.ports[0].postMessage(false))
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const own = url.origin === self.location.origin;
  if (own && event.request.mode === "navigate" && url.pathname === PACK_PAGE) {
    event.respondWith(packPage(event));
    return;
  }
  if (own && url.pathname.startsWith(STATIC)) {
    event.respondWith(staticFile(event.request));
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request).then((hit) => hit || caches.match("/")))
  );
});
