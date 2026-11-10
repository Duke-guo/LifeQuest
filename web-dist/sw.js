/* LifeQuest 网页版 service worker：缓存同源静态资源，实现离线可用 */
const CACHE = 'lifequest-web-v1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req)
      if (hit) return hit
      try {
        const res = await fetch(req)
        if (res && res.status === 200) cache.put(req, res.clone())
        return res
      } catch (err) {
        // 离线时导航请求兜底回缓存里的首页
        if (req.mode === 'navigate') {
          const home = await cache.match('./index.html')
          if (home) return home
        }
        throw err
      }
    })
  )
})
