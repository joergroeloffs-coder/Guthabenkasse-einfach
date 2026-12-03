/* Gemeinsame Hilfen aller Seiten. */
function euro(c){ var v=Math.abs(c), s=Math.floor(v/100)+','+('0'+(v%100)).slice(-2)+' €'; return (c<0?'−':'')+s; }
function zufallsId(){
  var a=new Uint8Array(9); (window.crypto||window.msCrypto).getRandomValues(a);
  return 'b'+Date.now().toString(36)+Array.prototype.map.call(a,function(x){return ('0'+x.toString(16)).slice(-2);}).join('');
}

/* Wo liegt die Ablage? Entweder kommt die Seite von der Ablage selbst (Adresse leer),
   oder die Adresse wurde auf diesem Gerät einmal eingetragen (z. B. https://192.168.0.20:8443). */
function gespeicherteAblage(){ try{ return localStorage.getItem('gk_ablage')||''; }catch(e){ return ''; } }
function ablageSpeichern(a){ try{ if(a) localStorage.setItem('gk_ablage',a); else localStorage.removeItem('gk_ablage'); }catch(e){} }
function ablageAdresse(eingabe){
  var t=String(eingabe||'').trim().replace(/\/+$/,'');
  if(!t) return '';
  if(!/^https?:\/\//i.test(t)) t='https://'+t;
  if(!/:\d+$/.test(t.replace(/^https?:\/\/[^\/]*@/,''))) t+=':8443';
  return t;
}
var basisVersprechen=null;
function ablageBasis(){
  if(basisVersprechen) return basisVersprechen;
  basisVersprechen=new Promise(function(ok){
    var g=gespeicherteAblage();
    if(g) return ok(g);
    fetch('/api/info').then(function(r){ return r.json(); }).then(function(j){
      if(j&&j.port_http) ok(''); else throw 0;                 // die Seite kommt von der Ablage selbst
    }).catch(function(){
      if(!/einrichten/.test(location.pathname)) location.replace('einrichten.html');
      else ok(null);
    });
  });
  return basisVersprechen;
}
function api(pfad, daten){
  return ablageBasis().then(function(b){
    if(b===null) throw new Error('keine Ablage');
    var ac=window.AbortController?new AbortController():null, zeit=ac&&setTimeout(function(){ ac.abort(); },8000);
    var opt={signal:ac?ac.signal:undefined};
    if(daten){ opt.method='POST'; opt.headers={'content-type':'application/json'}; opt.body=JSON.stringify(daten); }
    return fetch(b+pfad,opt).then(function(r){
      return r.json().then(function(j){ clearTimeout(zeit); return {status:r.status,daten:j}; });
    },function(e){ clearTimeout(zeit); throw e; });
  });
}
/* Kommt die Seite per http von der Ablage, geht die Kamera nicht: dann die https-Adresse zeigen. */
function httpsHinweis(ziel){
  if(location.protocol!=='http:'||location.hostname==='localhost'||location.hostname==='127.0.0.1'||gespeicherteAblage()) return;
  fetch('/api/info').then(function(r){ return r.json(); }).then(function(j){
    if(!j.https) return;
    var u='https://'+location.hostname+':'+j.port_https+location.pathname;
    ziel.innerHTML='<div class="banner">Für die Kamera bitte diese Adresse öffnen:<br><a href="'+u+'">'+u+'</a></div>';
  }).catch(function(){});
}
/* Die Seiten sollen nach dem ersten Laden auch ohne Internet starten. */
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function(){});
