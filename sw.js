/* Ravand Service Worker — offline-first shell with network refresh */
'use strict';
const CACHE_NAME = 'ravand-shell-v72';
const APP_SHELL = ['./','./index.html','./app.html','./manifest.webmanifest','./icons/ravand-192.png'];
const scopePath = new URL(self.registration.scope).pathname;
function inScope(url){return url.origin===self.location.origin&&url.pathname.startsWith(scopePath)}
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{const cache=await caches.open(CACHE_NAME);await Promise.all(APP_SHELL.map(async path=>{try{const req=new Request(new URL(path,self.registration.scope),{cache:'reload'});const res=await fetch(req);if(res.ok)await cache.put(req,res)}catch(_){}}))})());
 self.skipWaiting();
});
self.addEventListener('message',event=>{if(event.data&&event.data.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{const names=await caches.keys();const old=names.filter(n=>n.startsWith('ravand-shell-')&&n!==CACHE_NAME);if(old.length>2)await Promise.all(old.slice(0,old.length-2).map(n=>caches.delete(n)));await self.clients.claim()})());
});
self.addEventListener('fetch',event=>{
 const request=event.request;if(request.method!=='GET')return;const url=new URL(request.url);if(!inScope(url))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE_NAME),cached=await cache.match(request,{ignoreSearch:true}),isNavigation=request.mode==='navigate',isShellAsset=isNavigation||/\.(?:html?|js|json|css|webmanifest)$/i.test(url.pathname);
  if(isShellAsset){
   try{const response=await fetch(request);if(response&&response.ok){cache.put(request,response.clone()).catch(()=>{});return response}if(cached)return cached;if(isNavigation){const fallback=await cache.match('./index.html',{ignoreSearch:true})||await cache.match('./',{ignoreSearch:true});if(fallback)return fallback}return response||Response.error()}
   catch(_){if(cached)return cached;if(isNavigation){const fallback=await cache.match('./index.html',{ignoreSearch:true})||await cache.match('./',{ignoreSearch:true});if(fallback)return fallback}const entries=await cache.keys(),same=entries.find(k=>new URL(k.url).pathname===url.pathname);if(same)return cache.match(same);return Response.error()}
  }
  if(cached)return cached;try{const response=await fetch(request);if(response&&response.ok)cache.put(request,response.clone()).catch(()=>{});return response}catch(_){return Response.error()}
 })());
});