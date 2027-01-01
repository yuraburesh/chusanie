// Чушаньє: офлайн-кеш. Змінюй PH, коли змінюються фото з тими самими назвами.
// IC: картинки продуктів і холодильника. Окремо від APP, щоб оновлення книги їх не стирало. Змінені картинки підтягуються самі, IC міняти не треба.
const APP="app-v76",PH="ph-v4",IC="ic-v1",AI="ai-v1"; // AI: файли розпізнавання за фото, зʼявляються в кеші після першого використання
const CORE=["./","index.html","cloud.js","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","photos/credits.json"];
// Докачує все, чого бракує для роботи без інтернету: спершу картинки продуктів (~5 МБ), потім фото страв.
// Працює під час оновлення і після кожного відкриття книги з мережею, тож обірване завантаження продовжиться.
async function addMissing(name,urls){const c=await caches.open(name),have=new Set((await c.keys()).map(k=>k.url));
 const need=[...new Set(urls)].filter(u=>!have.has(new URL(u,self.registration.scope).href));
 for(let i=0;i<need.length;i+=8)await Promise.all(need.slice(i,i+8).map(u=>c.add(u).catch(()=>{})))}
let filling=null;
const fill=()=>filling||(filling=(async()=>{const app=await caches.open(APP);
 try{const h=await (await app.match("./")).text(),m=h.match(/ICON_SET=new Set\((\[[^\]]*\])\)/);
  await addMissing(IC,[...(h.match(/fridge\/[a-z0-9-]+\.webp/g)||[]),...(h.match(/logos\/[sp]-[a-z0-9-]+\.webp/g)||[]),...(m?JSON.parse(m[1]):[]).map(k=>"icons/"+k+".webp")])}catch(e){}
 try{const cr=await (await fetch("photos/credits.json",{cache:"no-store"})).json();
  const ph=Object.entries(cr).map(([id,v])=>v&&typeof v.src=="string"&&/^photos\/[a-z0-9\/-]+\.webp$/.test(v.src)?v.src:"photos/"+id+".webp");
  await addMissing(PH,ph);
  // Старі кадри страв прибираємо, лише коли всі нові вже докачались
  const pc=await caches.open(PH),ks=(await pc.keys()).map(k=>k.url),want=new Set(ph.map(u=>new URL(u,self.registration.scope).href));
  if(want.size>100&&[...want].every(u=>ks.includes(u)))for(const u of ks)if(/\/photos\/[cdg]\/[^/]+\.webp$/.test(u)&&!want.has(u))await pc.delete(u)}catch(e){}
})().finally(()=>{filling=null}));
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil((async()=>{
 const c=await caches.open(APP);await c.addAll(CORE);
 // Смайлики книги: одразу й офлайн, але не на Apple. Рідкісні докешуються, коли трапляться
 if(!/Mac|iPhone|iPad|iPod/.test(navigator.platform))try{const f=((await (await c.match("index.html")).text()).match(/emoji\/(core|face)-[0-9a-f]+\.woff2/g)||[]),pc=await caches.open(PH);
  for(const k of await pc.keys())if(/\/emoji\//.test(k.url)&&!f.some(u=>k.url.endsWith(u)))await pc.delete(k);
  await Promise.all(f.map(async u=>{if(!(await pc.match(u)))await pc.add(u)}))}catch(e){}
 await fill();
})())});
// Сповіщення про терміни: текст складає робот, дотик відкриває холодильник
self.addEventListener("push",e=>{let d={};try{d=e.data.json()}catch(x){}
 e.waitUntil(Promise.all([self.registration.showNotification(String(d.title||"Перевір холодильник"),{body:String(d.body||""),icon:"icon-192.png",badge:"icon-192.png",tag:"exp",lang:"uk"}),d.n?self.navigator.setAppBadge?.(d.n)?.catch(()=>{}):0]))});
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil((async()=>{const u=new URL("./#pantry",self.registration.scope).href;
 for(const c of await self.clients.matchAll({type:"window",includeUncontrolled:true}))if(c.url.startsWith(self.registration.scope)){try{await c.focus();c.postMessage({go:"pantry"});return}catch(x){}}
 await self.clients.openWindow(u)})())});
self.addEventListener("activate",e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k!=APP&&k!=PH&&k!=IC&&k!=AI)await caches.delete(k);await self.clients.claim()})())});
async function netFirst(req){const c=await caches.open(APP);try{const r=await Promise.race([fetch(req,{cache:"no-store"}),new Promise((_,j)=>setTimeout(()=>j("t"),5000))]);if(r&&r.ok)c.put(req,r.clone());return r}catch(e){return (await c.match(req,{ignoreSearch:true}))||(await c.match("index.html"))||Response.error()}}
async function cacheFirst(req,n=PH){const c=await caches.open(n);const hit=await c.match(req);if(hit)return hit;try{const r=await fetch(req);if(r.ok)c.put(req,r.clone());return r}catch(e){return Response.error()}}
// Картинка одразу з кешу, а свіжа версія тихо підтягується на наступний раз (раз на запуск)
const fresh=new Set();
async function cacheThenUpdate(e){const req=e.request,c=await caches.open(IC),hit=await c.match(req);if(!hit)return cacheFirst(req,IC);
 if(!fresh.has(req.url)){fresh.add(req.url);e.waitUntil(fetch(req.url,{cache:"no-cache"}).then(r=>r.ok?c.put(req.url,r):0).catch(()=>fresh.delete(req.url)))}
 return hit}
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!="GET")return;const u=new URL(r.url);if(u.origin!=location.origin)return;
 if(/\/photos\/.+\.webp$|\/emoji\/.+\.woff2$/.test(u.pathname))e.respondWith(cacheFirst(r));
 else if(/\/ai\/[^/]+$/.test(u.pathname))e.respondWith(cacheFirst(r,AI));
 else if(/\/(icons|fridge|logos)\/[^/]+\.webp$/.test(u.pathname))e.respondWith(cacheThenUpdate(e));
 else{const p=netFirst(r);e.respondWith(p);if(r.mode=="navigate")e.waitUntil(p.then(fill))}});
