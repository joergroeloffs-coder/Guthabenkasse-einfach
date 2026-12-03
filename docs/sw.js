/* Merkt sich die Seiten, damit sie ohne Internet starten. Die Ablage selbst wird nie zwischengespeichert.
   Bei jeder Änderung an den Seiten VERSION erhöhen. */
var VERSION='1';
var NAME='gk-einfach-'+VERSION;
var DATEIEN=['./','index.html','aufladen.html','abbuchen.html','karten.html','einrichten.html','stil.css','gemeinsam.js','kasse.js','jsqr.js','qr.js','favicon.svg','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',function(e){
  e.waitUntil(caches.open(NAME).then(function(c){ return c.addAll(DATEIEN); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(ks){ return Promise.all(ks.filter(function(k){ return k!==NAME; }).map(function(k){ return caches.delete(k); })); }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener('fetch',function(e){
  var r=e.request, u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==location.origin||u.pathname.indexOf('/api/')>=0) return;
  /* Erst das Netz (neue Version), sonst der Speicher. */
  e.respondWith(fetch(r).then(function(a){
    if(a&&a.ok){ var k=a.clone(); caches.open(NAME).then(function(c){ c.put(r,k); }); }
    return a;
  }).catch(function(){ return caches.match(r,{ignoreSearch:true}).then(function(m){ return m||caches.match('index.html'); }); }));
});
