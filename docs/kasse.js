/* Aufladen und Abbuchen: dieselbe Seite, nur die Richtung ist verschieden.
   window.MODUS ist 'auf' oder 'ab'. */
(function(){
  var MODUS=window.MODUS, AUF=MODUS==='auf';
  var $=function(i){return document.getElementById(i);};
  var schritt='scan', karte=null, kartenNr='', stand=0, betrag=0, buchId=null, weiter=null, art='';   // art: '', 'schnell' oder 'ziffern'
  var video=$('video'), leinwand=document.createElement('canvas'), ctx=leinwand.getContext('2d',{willReadFrequently:true});
  var strom=null, laeuft=false, letzterCode='', letzteZeit=0;

  ablageBasis();            // ohne bekannte Ablage sofort zum Verbinden
  httpsHinweis($('hinweis'));

  function zeige(s){
    schritt=s;
    ['scan','betrag','ergebnis'].forEach(function(n){ $(n).classList.toggle('versteckt',n!==s); });
    if(s==='scan'){ karte=null; betrag=0; art=''; buchId=null; $('nummer').value=''; $('scanFehler').textContent=''; starteKamera(); }
    else stoppeKamera();
  }

  /* ---------------- Kamera ---------------- */
  function meldung(t){ var m=$('meldung'); m.textContent=t||''; m.classList.toggle('versteckt',!t); }
  function starteKamera(){
    if(strom){ laeuft=true; schleife(); return; }
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
      meldung(window.isSecureContext?'Diese Kamera lässt sich hier nicht nutzen. Bitte die Nummer eintippen.':'Die Kamera geht nur über die https-Adresse. Bitte die Nummer eintippen.'); return;
    }
    meldung('Kamera wird gestartet …');
    navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false}).then(function(s){
      strom=s; video.srcObject=s; video.setAttribute('playsinline',''); return video.play();
    }).then(function(){ meldung(''); laeuft=true; schleife(); })
    .catch(function(){ meldung('Keine Kamera. Bitte erlauben oder die Nummer eintippen.'); });
    if(navigator.wakeLock&&navigator.wakeLock.request) navigator.wakeLock.request('screen').catch(function(){});
  }
  function stoppeKamera(){ laeuft=false; }
  function schleife(){
    if(!laeuft) return;
    if(video.readyState>=2&&video.videoWidth){
      var w=Math.min(640,video.videoWidth), h=Math.round(w*video.videoHeight/video.videoWidth);
      leinwand.width=w; leinwand.height=h; ctx.drawImage(video,0,0,w,h);
      var f=window.jsQR(ctx.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'});
      if(f&&f.data) gefunden(f.data);
    }
    setTimeout(schleife,120);
  }
  function gefunden(text){
    var jetzt=Date.now();
    if(text===letzterCode&&jetzt-letzteZeit<2500) return;
    letzterCode=text; letzteZeit=jetzt;
    nummerErkannt(text);
  }
  /* Der Code einer Karte: GK- und 8 Zeichen (ohne 0 O 1 I L). Mit oder ohne Strich und Leerzeichen eintippbar. */
  function codeAus(text){
    var s=String(text).toUpperCase().replace(/[^A-Z0-9]/g,'');
    if(s.length===10&&s.indexOf('GK')===0) s=s.slice(2);
    return /^[A-HJKMNP-Z2-9]{8}$/.test(s)?'GK-'+s:null;
  }
  function nummerErkannt(text){
    var c=codeAus(text);
    if(!c){ $('scanFehler').textContent='Das ist keine Karte dieser Kasse.'; return; }
    if(navigator.vibrate) navigator.vibrate(80);
    laden(c);
  }
  $('suchen').onclick=function(){
    if(!$('nummer').value.trim()){ $('scanFehler').textContent='Bitte den Code der Karte eintippen.'; return; }
    if(!codeAus($('nummer').value)){ $('scanFehler').textContent='Der Code hat 8 Zeichen (ohne 0, O, 1, I, L).'; return; }
    nummerErkannt($('nummer').value);
  };
  $('nummer').addEventListener('keydown',function(e){ if(e.key==='Enter') $('suchen').click(); });

  /* ---------------- Karte laden ---------------- */
  function laden(k){
    $('scanFehler').textContent='Karte wird geladen …';
    api('/api/karte?nr='+encodeURIComponent(k)).then(function(r){
      if(r.status!==200){ $('scanFehler').textContent=r.daten.fehler||'Fehler.'; return; }
      karte=r.daten.karte; kartenNr=r.daten.nr; stand=r.daten.cent; betrag=0; art=''; buchId=null;
      $('kNr').textContent='Karte '+kartenNr;
      $('kStand').textContent=euro(stand);
      anzeigen(); zeige('betrag');
    }).catch(function(){ $('scanFehler').textContent='Keine Verbindung zur Ablage. Ist das WLAN an?'; });
  }

  /* ---------------- Betrag ---------------- */
  function anzeigen(){
    $('betragAnz').textContent=euro(betrag);
    var ok=betrag>0&&(AUF||betrag<=stand);
    $('ok').disabled=!ok;
    $('ok').textContent=betrag>0?((AUF?'Aufladen ':'Abbuchen ')+euro(betrag)):(AUF?'Aufladen':'Abbuchen');
    $('zuwenig').classList.toggle('versteckt',AUF||betrag<=stand);
    /* Schnelltasten und Zifferntasten nicht mischen: sonst wird aus +20 € und einer 5 plötzlich 200,05 €. */
    Array.prototype.forEach.call(document.querySelectorAll('[data-add]'),function(b){ b.disabled=art==='ziffern'; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-ziffer]'),function(b){ b.disabled=art==='schnell'; });
    $('neu').textContent=betrag>0&&ok?'Danach: '+euro(AUF?stand+betrag:stand-betrag):'';
  }
  function aendern(n){ betrag=Math.max(0,Math.min(50000,n)); buchId=null; anzeigen(); }
  Array.prototype.forEach.call(document.querySelectorAll('[data-add]'),function(b){ b.onclick=function(){ art='schnell'; aendern(betrag+(+b.dataset.add)*100); }; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-ziffer]'),function(b){ b.onclick=function(){ art='ziffern'; aendern(betrag*10+(+b.dataset.ziffer)); }; });
  $('loeschen').onclick=function(){ art=''; aendern(0); };
  $('zurueck').onclick=function(){ if(art==='schnell') return; aendern(Math.floor(betrag/10)); if(betrag===0) art=''; anzeigen(); };
  $('abbrechen').onclick=function(){ zeige('scan'); };

  $('ok').onclick=function(){
    if(!(betrag>0)) return;
    if(!buchId) buchId=zufallsId();      // bei Wiederholung dieselbe Nummer: nie doppelt buchen
    $('ok').disabled=true; $('fehlerBuchen').textContent='';
    api('/api/buchen',{id:buchId,karte:karte,cent:betrag,art:MODUS,geraet:AUF?'Aufladen':'Abbuchen'}).then(function(r){
      if(r.status===200) ergebnis(true,r.daten);
      else if(r.status===409){ stand=r.daten.cent!=null?r.daten.cent:stand; $('kStand').textContent=euro(stand); buchId=null; anzeigen(); $('fehlerBuchen').textContent=r.daten.fehler; }
      else { buchId=null; anzeigen(); $('fehlerBuchen').textContent=r.daten.fehler||'Fehler.'; }
    }).catch(function(){
      $('fehlerBuchen').textContent='Keine Verbindung zur Ablage. Nichts wurde gebucht. Bitte noch einmal tippen.';
      $('ok').disabled=false;
    });
  };

  /* ---------------- Ergebnis ---------------- */
  function ergebnis(gut,d){
    var e=$('ergebnisBox'); e.classList.toggle('fehler',!gut);
    $('eTitel').textContent=AUF?'Aufgeladen ✔':'Abgebucht ✔';
    $('eKarte').textContent='Karte '+kartenNr;
    $('eCent').textContent=euro(d.cent);
    zeige('ergebnis');
    clearTimeout(weiter); weiter=setTimeout(function(){ if(schritt==='ergebnis') zeige('scan'); },4000);
  }
  $('naechste').onclick=function(){ clearTimeout(weiter); zeige('scan'); };

  zeige('scan');
})();
