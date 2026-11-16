/* Service worker do Caderno de treino: guarda a app, as fotos e as letras no aparelho para abrir sem internet.
   A app (index.html) responde logo da cópia guardada e vai buscar a versão nova por trás; se mudou, avisa a página.
   Muda o número de APP quando mudares este ficheiro ou a lista BASE. */
const APP="caderno-app-v1";
const BASE=["./","manifest.webmanifest","icon-192.png","icon-512.png"];

self.addEventListener("install",e=>{
  e.waitUntil(caches.open(APP).then(c=>c.addAll(BASE)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys()
    .then(ks=>Promise.all(ks.filter(k=>k.startsWith("caderno-app-")&&k!==APP).map(k=>caches.delete(k))))
    .then(()=>self.clients.claim()));
});

const comPrazo=(p,ms)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error("prazo")),ms))]);

async function daApp(e){
  const c=await caches.open(APP),guardada=await c.match("./");
  const antiga=guardada?guardada.clone():null;
  const nova=fetch("./",{cache:"no-store"}).then(async r=>{
    if(!r.ok)return r;
    const paraGuardar=r.clone();
    if(antiga){
      const [a,b]=await Promise.all([antiga.text(),r.clone().text()]);
      if(a!==b){
        await c.put("./",paraGuardar);
        (await self.clients.matchAll()).forEach(cl=>cl.postMessage("versao-nova"));
      }
    }else await c.put("./",paraGuardar);
    return r;
  });
  if(!guardada)return nova;
  e.waitUntil(nova.catch(()=>{}));
  return guardada;
}
async function daCopia(req,nome){
  const g=await caches.match(req);
  if(g)return g;
  const r=await fetch(req);
  if(r.ok){const c=await caches.open(nome);c.put(req,r.clone());}
  return r;
}

self.addEventListener("fetch",e=>{
  const req=e.request;
  if(req.method!=="GET")return;
  const u=new URL(req.url);
  if(u.origin===self.location.origin){
    if(req.mode==="navigate"){e.respondWith(daApp(e).catch(()=>caches.match("./")));return;}
    e.respondWith(daCopia(req,u.pathname.indexOf("/fotos/")>=0?"caderno-fotos":APP).catch(()=>new Response("",{status:504})));
    return;
  }
  /* letras do Google: da cópia guardada; sem cópia, espera 4 s pela rede e desiste (na China, sem VPN, o pedido fica pendurado) */
  if(/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){
    e.respondWith(caches.match(req).then(g=>g||comPrazo(fetch(req),4000).then(r=>{
      if(r.ok){const cp=r.clone();caches.open("caderno-letras").then(c=>c.put(req,cp));}
      return r;
    })).catch(()=>new Response("",{status:504,headers:{"Content-Type":"text/css"}})));
  }
});
