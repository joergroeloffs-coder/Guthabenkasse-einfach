/* Gemeinsame Hilfen aller Seiten. */
function euro(c){ var v=Math.abs(c), s=Math.floor(v/100)+','+('0'+(v%100)).slice(-2)+' €'; return (c<0?'−':'')+s; }
function zufallsId(){
  var a=new Uint8Array(9); (window.crypto||window.msCrypto).getRandomValues(a);
  return 'b'+Date.now().toString(36)+Array.prototype.map.call(a,function(x){return ('0'+x.toString(16)).slice(-2);}).join('');
}
function api(pfad, daten){
  var opt = daten ? {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(daten)} : {};
  return fetch(pfad,opt).then(function(r){
    return r.json().then(function(j){ return {status:r.status,daten:j}; });
  });
}
/* Die Kamera geht nur über https. Wer die http-Adresse geöffnet hat, bekommt die richtige angezeigt. */
function httpsHinweis(ziel){
  if(location.protocol!=='http:'||location.hostname==='localhost'||location.hostname==='127.0.0.1') return;
  api('/api/info').then(function(r){
    if(!r.daten.https) return;
    var u='https://'+location.hostname+':'+r.daten.port_https+location.pathname;
    ziel.innerHTML='<div class="banner">Für die Kamera bitte diese Adresse öffnen:<br><a href="'+u+'">'+u+'</a></div>';
  }).catch(function(){});
}
