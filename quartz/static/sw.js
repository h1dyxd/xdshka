// Кэш шрифтов. При замене файлов в static/fonts поднять версию: aurelia-fonts-v1 -> v2.
// Аварийное выключение: заменить тело этого файла на `self.registration.unregister()`
// плюс удаление кэшей `aurelia-fonts-*` (caches.keys() -> caches.delete) и задеплоить.
const CACHE = "aurelia-fonts-v1"
// Держать список таким же, как preloadFonts в quartz/components/Head.tsx. Пути относительно sw.js.
const PRECACHE = [
  "static/fonts/literata-400-cyrillic.woff2",
  "static/fonts/literata-400-latin.woff2",
  "static/fonts/ruslan-400-cyrillic.woff2",
  "static/fonts/cormorant-600-cyrillic.woff2",
  "static/fonts/cormorant-700-cyrillic.woff2",
]

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("aurelia-fonts-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (
    req.method !== "GET" ||
    url.origin !== self.location.origin ||
    !url.pathname.includes("/static/fonts/")
  )
    return
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok) cache.put(req, res.clone()).catch(() => {})
              return res
            }),
        ),
      )
      .catch(() => fetch(req)),
  )
})
