const cacheName='midas-shell-873b31b9c709';
const files=['./','./index.html','./app.js?v=873b31b9c709','./model.js?v=873b31b9c709','./storage.js?v=873b31b9c709','./forms.js?v=873b31b9c709','./media.js?v=873b31b9c709','./listening.js?v=873b31b9c709','./listening-paper.js?v=873b31b9c709','./listening-paper.css?v=873b31b9c709','./listening-paper-logo.png?v=873b31b9c709','./style.css?v=873b31b9c709','./manifest.webmanifest','./icon-192.png?v=5','./icon-512.png?v=5'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(files);
  const response=await fetch('./deployment.json',{cache:'no-store'});
  if(response.ok&&(await response.clone().json()).mode==='demo') await cache.put('./deployment.json',response);
})()));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('midas-shell-')&&key!==cacheName).map(key=>caches.delete(key))))));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin) return;
  if(url.href===new URL('./deployment.json',self.registration.scope).href){
    event.respondWith(fetch(event.request).then(async response=>{
      if(response.ok && (await response.clone().json()).mode==='demo') {
        await (await caches.open(cacheName)).put(event.request,response.clone());
      } else { await (await caches.open(cacheName)).delete(event.request); }
      return response;
    }).catch(async()=>await caches.match(event.request)||Response.error()));
    return;
  }
  if(event.request.mode==='navigate'&&files.slice(0,2).some(file=>new URL(file,self.registration.scope).pathname===url.pathname)) {
    event.respondWith(fetch(event.request,{cache:'no-cache'}).catch(()=>caches.match('./index.html')));
    return;
  }
  if(files.some(file=>new URL(file,self.registration.scope).href===url.href)){
    event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));
  }
});
