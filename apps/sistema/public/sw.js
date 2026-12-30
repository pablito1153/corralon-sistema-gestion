/* Service worker del sistema. Es deliberadamente mínimo:
   - NO guarda datos del negocio (ventas, caja, clientes, sesión): todo viene siempre de la red.
   - Solo ofrece una pantalla "sin conexión" cuando falla la navegación y deja instalar la app.
   Cambiar VERSION invalida la copia anterior. */
const VERSION='peuser-sistema-v2';
const OFFLINE_URL='/offline.html';
const PRECACHE=[OFFLINE_URL,'/icons/icon-192.png'];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(PRECACHE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  /* Lo precargado (pantalla sin conexión e ícono) se sirve de la copia local. */
  if(PRECACHE.includes(new URL(req.url).pathname)){event.respondWith(caches.match(req).then(r=>r||fetch(req)));return;}
  if(req.mode!=='navigate')return;
  event.respondWith(fetch(req).catch(()=>caches.open(VERSION).then(c=>c.match(OFFLINE_URL)).then(r=>r||Response.error())));
});
