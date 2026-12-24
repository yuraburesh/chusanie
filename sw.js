// Чушаньє: офлайн-кеш. Змінюй PH, коли змінюються фото з тими самими назвами.
const APP="app-v40",PH="ph-v4",AI="ai-v1"; // AI: файли розпізнавання за фото, зʼявляються в кеші після першого використання
const CORE=["./","index.html","cloud.js","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","photos/credits.json"];
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil((async()=>{
 const c=await caches.open(APP);await c.addAll(CORE);
 // Смайлики книги: одразу й офлайн, але не на Apple. Рідкісні докешуються, коли трапляться
 if(!/Mac|iPhone|iPad|iPod/.test(navigator.platform))try{const f=((await (await c.match("index.html")).text()).match(/emoji\/(core|face)-[0-9a-f]+\.woff2/g)||[]),pc=await caches.open(PH);
  for(const k of await pc.keys())if(/\/emoji\//.test(k.url)&&!f.some(u=>k.url.endsWith(u)))await pc.delete(k);
  await Promise.all(f.map(async u=>{if(!(await pc.match(u)))await pc.add(u)}))}catch(e){}
 try{const cr=await (await fetch("photos/credits.json",{cache:"no-store"})).json();const pc=await caches.open(PH);
  const urls=Object.entries(cr).map(([id,v])=>v&&typeof v.src=="string"&&/^photos\/[a-z0-9\/-]+\.webp$/.test(v.src)?v.src:"photos/"+id+".webp");
  for(let i=0;i<urls.length;i+=8)await Promise.all(urls.slice(i,i+8).map(async u=>{if(!(await pc.match(u)))try{await pc.add(u)}catch(e){}}))}catch(e){}
})())});
// Сповіщення про терміни: текст складає робот, дотик відкриває холодильник
self.addEventListener("push",e=>{let d={};try{d=e.data.json()}catch(x){}
 e.waitUntil(Promise.all([self.registration.showNotification(String(d.title||"Перевір холодильник"),{body:String(d.body||""),icon:"icon-192.png",badge:"icon-192.png",tag:"exp",lang:"uk"}),d.n?self.navigator.setAppBadge?.(d.n)?.catch(()=>{}):0]))});
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil((async()=>{const u=new URL("./#pantry",self.registration.scope).href;
 for(const c of await self.clients.matchAll({type:"window",includeUncontrolled:true}))if(c.url.startsWith(self.registration.scope)){try{await c.focus();c.postMessage({go:"pantry"});return}catch(x){}}
 await self.clients.openWindow(u)})())});
self.addEventListener("activate",e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k!=APP&&k!=PH&&k!=AI)await caches.delete(k);await self.clients.claim()})())});
async function netFirst(req){const c=await caches.open(APP);try{const r=await Promise.race([fetch(req,{cache:"no-store"}),new Promise((_,j)=>setTimeout(()=>j("t"),5000))]);if(r&&r.ok)c.put(req,r.clone());return r}catch(e){return (await c.match(req,{ignoreSearch:true}))||(await c.match("index.html"))||Response.error()}}
async function cacheFirst(req,n=PH){const c=await caches.open(n);const hit=await c.match(req);if(hit)return hit;try{const r=await fetch(req);if(r.ok)c.put(req,r.clone());return r}catch(e){return Response.error()}}
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!="GET")return;const u=new URL(r.url);if(u.origin!=location.origin)return;
 if(/\/photos\/.+\.webp$|\/emoji\/.+\.woff2$/.test(u.pathname))e.respondWith(cacheFirst(r));
 else if(/\/ai\/[^/]+$/.test(u.pathname))e.respondWith(cacheFirst(r,AI));
 else e.respondWith(netFirst(r))});
