/* Service worker: app shell offline con actualización inmediata del HTML */
const CACHE = 'lucerna-v2'
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return

  const wantsHTML = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')

  // El documento siempre se pide a la red: así una versión nueva se carga al instante.
  if (wantsHTML) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req)
          if (res.ok) {
            const cache = await caches.open(CACHE)
            cache.put(req, res.clone())
          }
          return res
        } catch {
          return (await caches.match(req)) || (await caches.match('./index.html')) || Response.error()
        }
      })(),
    )
    return
  }

  // Los assets con hash se sirven de caché y se actualizan en segundo plano.
  event.respondWith(
    (async () => {
      const hit = await caches.match(req)
      if (hit) {
        fetch(req)
          .then(async (res) => {
            if (res.ok) (await caches.open(CACHE)).put(req, res.clone())
          })
          .catch(() => {})
        return hit
      }
      try {
        const res = await fetch(req)
        if (res.ok && ['script', 'style', 'image', 'font'].includes(req.destination)) {
          const cache = await caches.open(CACHE)
          cache.put(req, res.clone())
        }
        return res
      } catch {
        return Response.error()
      }
    })(),
  )
})
