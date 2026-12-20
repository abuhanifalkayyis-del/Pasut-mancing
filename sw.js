/* Pasut Mancing service worker. Naikkan VERSION setiap kali isi aplikasi diubah. */
const VERSION="pasut-v1.2.0";
const FILES=["./","index.html","config.js","app.js","community.js","pwa.js","manifest.webmanifest","icon-192.png","icon-512.png","maskable-512.png","apple-touch-icon.png","favicon-32.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:"reload"})))))});
self.addEventListener("activate",e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==VERSION)await caches.delete(k);await self.clients.claim()})())});
self.addEventListener("message",e=>{if(e.data==="skip")self.skipWaiting()});
self.addEventListener("fetch",e=>{
  const req=e.request;if(req.method!=="GET")return;
  const url=new URL(req.url);if(url.origin!==location.origin)return; /* data cuaca disimpan oleh aplikasi sendiri */
  /* config.js: selalu coba versi terbaru agar perubahan pengaturan langsung terpakai */
  if(req.mode==="navigate"||url.pathname.endsWith("/config.js")){
    e.respondWith((async()=>{try{const res=await fetch(req);const key=req.mode==="navigate"?"index.html":"config.js";if(res.ok)(await caches.open(VERSION)).put(key,res.clone());return res}catch(err){return (await caches.match(req.mode==="navigate"?"index.html":"config.js"))||Response.error()}})());return;
  }
  e.respondWith((async()=>{const hit=await caches.match(req,{ignoreSearch:true});if(hit)return hit;const res=await fetch(req);if(res.ok&&res.type==="basic")(await caches.open(VERSION)).put(req,res.clone());return res})());
});
