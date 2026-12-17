// The only cached response is a self-contained offline notice. Account,
// progress, artwork and application responses always come from Watchpath.
const name='watchpath-offline-v1'
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(name).then(c=>c.add('/offline.html')).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  if(event.request.mode==='navigate'&&new URL(event.request.url).origin===self.location.origin){
    event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html',{cacheName:name})))
  }
})
