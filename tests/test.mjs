// Prüft Ablage und Seiten. Aufruf:  node tests/test.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const HIER = join(dirname(fileURLToPath(import.meta.url)), '..');
const daten = mkdtempSync(join(tmpdir(), 'gk-'));
let proz = null, n = 0, br = null;
const PH = 18180, PS = 18183, B = 'http://127.0.0.1:' + PH;
const ok = (n_, t) => console.log('  ok ' + (++n) + ' ' + t);

function startenServer() {
  return new Promise((res, rej) => {
    proz = spawn('node', ['server.mjs'], { cwd: HIER, env: { ...process.env, GK_DATEN: daten, GK_PORT_HTTP: PH, GK_PORT_HTTPS: PS } });
    let o = ''; proz.stdout.on('data', d => { o += d; if (o.includes('bereit')) res(o); });
    proz.stderr.on('data', d => { o += d; });
    proz.on('exit', c => { if (!o.includes('bereit')) rej(new Error('Start: ' + o)); });
  });
}
const stoppen = () => new Promise(r => { if (!proz) return r(); proz.once('exit', r); proz.kill(); proz = null; });
const post = (p, d) => fetch(B + p, { method: 'POST', body: JSON.stringify(d) }).then(async r => ({ s: r.status, d: await r.json() }));
const get = p => fetch(B + p).then(async r => ({ s: r.status, d: await r.json() }));

try {
  console.log('Ablage');
  await startenServer();
  let r = await get('/api/karte?nr=GK-0001'); assert.equal(r.d.cent, 0); ok(0, 'neue Karte hat 0 €');
  r = await post('/api/buchen', { id: 'aaaaaa01', karte: 'GK-0001', cent: 2000, art: 'auf' }); assert.equal(r.d.cent, 2000); ok(0, 'aufladen 20 €');
  r = await post('/api/buchen', { id: 'aaaaaa01', karte: 'GK-0001', cent: 2000, art: 'auf' }); assert.equal(r.d.cent, 2000); assert.ok(r.d.doppelt); ok(0, 'gleiche Anfrage zählt nicht doppelt');
  r = await post('/api/buchen', { id: 'aaaaaa02', karte: 'GK-0001', cent: 550, art: 'ab' }); assert.equal(r.d.cent, 1450); ok(0, 'abbuchen 5,50 €');
  r = await post('/api/buchen', { id: 'aaaaaa03', karte: 'GK-0001', cent: 1451, art: 'ab' }); assert.equal(r.s, 409); assert.equal(r.d.cent, 1450); ok(0, 'zu viel abbuchen wird abgelehnt');
  r = await post('/api/buchen', { id: 'aaaaaa04', karte: 'GK-0002', cent: 1, art: 'ab' }); assert.equal(r.s, 409); ok(0, 'unbekannte Karte hat nichts');
  r = await post('/api/buchen', { id: 'aaaaaa05', karte: 'XX-1', cent: 100, art: 'auf' }); assert.equal(r.s, 400); ok(0, 'fremde Nummer abgelehnt');
  r = await post('/api/buchen', { id: 'aaaaaa06', karte: 'GK-0001', cent: -5, art: 'auf' }); assert.equal(r.s, 400); ok(0, 'negativer Betrag abgelehnt');
  r = await post('/api/buchen', { id: 'aaaaaa07', karte: 'GK-0001', cent: 1.5, art: 'auf' }); assert.equal(r.s, 400); ok(0, 'Bruchteil abgelehnt');
  r = await post('/api/buchen', { id: 'aaaaaa08', karte: 'GK-0001', cent: 50000, art: 'auf' }); assert.equal(r.s, 200);
  r = await post('/api/buchen', { id: 'aaaaaa09', karte: 'GK-0001', cent: 50000, art: 'auf' }); assert.equal(r.s, 409); ok(0, 'Obergrenze je Karte');
  r = await get('/api/summe'); assert.deepEqual([r.d.aufgeladen, r.d.abgebucht, r.d.rest, r.d.karten], [52000, 550, 51450, 1]); ok(0, 'Summen stimmen');
  // gleichzeitig: 20 Abbuchungen zu je 30 €, es reichen nur 17 (51450 / 3000)
  const viele = await Promise.all(Array.from({ length: 20 }, (_, i) => post('/api/buchen', { id: 'par' + String(i).padStart(5, '0'), karte: 'GK-0001', cent: 3000, art: 'ab' })));
  assert.equal(viele.filter(x => x.s === 200).length, 17); assert.equal((await get('/api/karte?nr=GK-0001')).d.cent, 450); ok(0, 'gleichzeitige Abbuchungen: nie ins Minus');
  // halbe Zeile nach Stromausfall + Neustart
  await stoppen(); appendFileSync(join(daten, 'buchungen.jsonl'), '{"id":"kaputt');
  await startenServer();
  assert.equal((await get('/api/karte?nr=GK-0001')).d.cent, 450); ok(0, 'nach Neustart (mit halber Zeile) gleicher Stand');
  r = await post('/api/buchen', { id: 'aaaaaa02', karte: 'GK-0001', cent: 550, art: 'ab' }); assert.ok(r.d.doppelt); assert.equal(r.d.cent, 450); ok(0, 'alte Anfrage nach Neustart bleibt einmalig');
  const c = await fetch(B + '/api/export.csv').then(x => x.text()); assert.ok(c.includes('Aufladung') && c.includes('Abbuchung')); ok(0, 'CSV-Export');
  const sicher = await fetch(B + '/%2e%2e/server.mjs'); assert.equal(sicher.status, 404); ok(0, 'kein Zugriff auf Dateien außerhalb von app/');
  assert.equal((await fetch(B + '/')).status, 200); ok(0, 'Startseite wird ausgeliefert');
  const pf = await fetch(B + '/api/buchen', { method: 'OPTIONS', headers: { origin: 'https://x.github.io', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type', 'access-control-request-private-network': 'true' } });
  assert.equal(pf.status, 204); assert.equal(pf.headers.get('access-control-allow-origin'), '*'); assert.equal(pf.headers.get('access-control-allow-private-network'), 'true'); assert.match(pf.headers.get('access-control-allow-headers'), /content-type/); ok(0, 'Vorabfrage von fremder Seite (GitHub Pages) wird erlaubt');

  console.log('Seiten');
  const { createRequire } = await import('node:module');
  const { execSync } = await import('node:child_process');
  const { chromium } = createRequire(import.meta.url)(join(execSync('npm root -g').toString().trim(), 'playwright'));
  br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 400, height: 800 } });
  const fehler = [];
  const seite = async (pfad) => { const p = await ctx.newPage(); p.on('pageerror', e => fehler.push(pfad + ': ' + e.message)); await p.goto(B + pfad); return p; };

  // jsQR liest den selbst erzeugten Code
  let p = await seite('/karten.html');
  const gelesen = await p.evaluate(async () => {
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'jsqr.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    const svg = document.querySelector('.k .q svg'); const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    const img = new Image(); await new Promise(o => { img.onload = o; img.src = url; });
    const cv = document.createElement('canvas'); cv.width = cv.height = 300; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 300); x.drawImage(img, 0, 0, 300, 300);
    return window.jsQR(x.getImageData(0, 0, 300, 300).data, 300, 300).data;
  });
  assert.equal(gelesen, 'GK-0001'); ok(0, 'Kartendruck: QR-Code wird von der Leseroutine gelesen');
  assert.equal(await p.locator('.k').count(), 150); ok(0, '150 Karten erzeugt');
  await p.fill('#von', '10'); await p.fill('#bis', '12'); assert.equal(await p.locator('.k').count(), 3); ok(0, 'Bereich von/bis');
  await p.close();

  // Aufladen
  p = await seite('/aufladen.html');
  await p.fill('#nummer', '7'); await p.click('#suchen');
  await p.waitForSelector('#betrag:not(.versteckt)');
  assert.equal(await p.textContent('#kStand'), '0,00 €');
  await p.click('[data-add="10"]'); await p.click('[data-add="20"]');
  assert.equal(await p.textContent('#betragAnz'), '30,00 €');
  assert.equal(await p.locator('[data-ziffer="5"]').isDisabled(), true); ok(0, 'Schnelltasten und Ziffern lassen sich nicht mischen');
  await p.click('#loeschen'); for (const z of ['3','0','0','5']) await p.click('[data-ziffer="' + z + '"]');
  assert.equal(await p.textContent('#betragAnz'), '30,05 €'); assert.equal(await p.locator('[data-add="5"]').isDisabled(), true);
  await p.click('#zurueck'); assert.equal(await p.textContent('#betragAnz'), '3,00 €'); await p.click('[data-ziffer="0"]');
  assert.equal(await p.textContent('#betragAnz'), '30,00 €');
  await p.click('#ok'); await p.waitForSelector('#ergebnis:not(.versteckt)');
  assert.equal(await p.textContent('#eCent'), '30,00 €'); assert.ok((await p.textContent('#eTitel')).includes('Aufgeladen')); ok(0, 'Aufladen in der Seite');
  await p.click('#naechste'); await p.waitForSelector('#scan:not(.versteckt)'); ok(0, 'zurück zum Scannen');
  await p.close();

  // Abbuchen
  p = await seite('/abbuchen.html');
  await p.fill('#nummer', '0007'); await p.press('#nummer', 'Enter');
  await p.waitForSelector('#betrag:not(.versteckt)');
  assert.equal(await p.textContent('#kStand'), '30,00 €');
  await p.click('[data-add="5"]'); await p.click('[data-add="2"]');
  assert.equal(await p.textContent('#betragAnz'), '7,00 €');
  assert.equal(await p.textContent('#neu'), 'Danach: 23,00 €');
  await p.click('#ok'); await p.waitForSelector('#ergebnis:not(.versteckt)');
  assert.equal(await p.textContent('#eCent'), '23,00 €'); ok(0, 'Abbuchen in der Seite');
  await p.click('#naechste');
  await p.fill('#nummer', '7'); await p.click('#suchen'); await p.waitForSelector('#betrag:not(.versteckt)');
  for (const z of ['9', '9', '9', '9']) await p.click('[data-ziffer="' + z + '"]');
  assert.equal(await p.locator('#ok').isDisabled(), true); assert.equal(await p.locator('#zuwenig').isVisible(), true); ok(0, 'zu großer Betrag: Knopf gesperrt, Hinweis sichtbar');
  await p.click('#abbrechen'); await p.waitForSelector('#scan:not(.versteckt)');
  await p.fill('#nummer', '12'); await p.click('#suchen'); await p.waitForSelector('#betrag:not(.versteckt)');
  await p.close();

  // Verbindung weg: nichts gebucht, Wiederholung bucht genau einmal
  p = await seite('/abbuchen.html');
  await p.fill('#nummer', '7'); await p.click('#suchen'); await p.waitForSelector('#betrag:not(.versteckt)');
  await p.click('[data-add="1"]');
  await p.route('**/api/buchen', r => r.abort());
  await p.click('#ok'); await p.waitForFunction(() => document.getElementById('fehlerBuchen').textContent.includes('Keine Verbindung'));
  await p.unroute('**/api/buchen'); await p.click('#ok'); await p.waitForSelector('#ergebnis:not(.versteckt)');
  assert.equal(await p.textContent('#eCent'), '22,00 €'); ok(0, 'Verbindungsabbruch: danach genau einmal gebucht');
  await p.close();

  // Seiten von einer anderen Adresse (wie GitHub Pages) und Ablage im WLAN
  const { createServer } = await import('node:http');
  const { readFileSync: lesen, existsSync: da } = await import('node:fs');
  const PG = 18190;
  const statisch = createServer((q, a) => { const f = join(HIER, 'docs', q.url === '/' ? 'index.html' : q.url.split('?')[0].slice(1)); if (!da(f)) { a.writeHead(404); return a.end(); } a.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.webmanifest') ? 'application/manifest+json' : f.endsWith('.png') ? 'image/png' : f.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8' }); a.end(lesen(f)); });
  await new Promise(o => statisch.listen(PG, '127.0.0.1', o));
  const P = 'http://127.0.0.1:' + PG;
  const kontext2 = await br.newContext({ viewport: { width: 400, height: 800 } });
  p = await kontext2.newPage(); p.on('pageerror', e => fehler.push('pages: ' + e.message));
  await p.goto(P + '/abbuchen.html');
  await p.waitForURL('**/einrichten.html'); ok(0, 'ohne Ablage-Adresse: Weiterleitung zum Verbinden');
  const norm = await p.evaluate(() => [ablageAdresse('192.168.0.20'), ablageAdresse(' 192.168.0.20:9000 '), ablageAdresse('http://10.0.0.5:8080/'), ablageAdresse('https://10.0.0.5'), ablageAdresse('')]);
  assert.deepEqual(norm, ['https://192.168.0.20:8443', 'https://192.168.0.20:9000', 'http://10.0.0.5:8080', 'https://10.0.0.5:8443', '']); ok(0, 'Adresse wird richtig ergänzt');
  await p.fill('#adr', '127.0.0.1:1'); await p.click('#pruefen');
  await p.waitForSelector('#zert:not(.versteckt)'); assert.ok((await p.textContent('#meldung')).includes('Keine Verbindung')); ok(0, 'falsche Adresse: Hinweis mit Zertifikat-Tipp');
  await p.fill('#adr', 'http://127.0.0.1:' + PH); await p.click('#pruefen');
  await p.waitForSelector('#weiter:not(.versteckt)'); ok(0, 'richtige Adresse: verbunden');
  await p.goto(P + '/aufladen.html');
  await p.fill('#nummer', '31'); await p.click('#suchen'); await p.waitForSelector('#betrag:not(.versteckt)');
  await p.click('[data-add="5"]'); await p.click('#ok'); await p.waitForSelector('#ergebnis:not(.versteckt)');
  assert.equal(await p.textContent('#eCent'), '5,00 €'); ok(0, 'Aufladen von der fremden Adresse aus bucht in die Ablage');
  assert.equal((await get('/api/karte?nr=GK-0031')).d.cent, 500); ok(0, 'Buchung liegt wirklich in der Ablage');
  await p.goto(P + '/index.html'); await p.waitForFunction(() => document.getElementById('ablStatus').textContent.includes('verbunden'));
  await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller || false, null, { timeout: 15000 }).catch(async () => { await p.reload(); });
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  await kontext2.setOffline(true);
  await p.reload(); assert.equal(await p.title(), 'Guthabenkasse einfach');
  await p.goto(P + '/aufladen.html'); await p.waitForSelector('#scan'); ok(0, 'ohne Netz starten Start- und Aufladen-Seite aus dem Speicher');
  await p.fill('#nummer', '31'); await p.click('#suchen');
  await p.waitForFunction(() => document.getElementById('scanFehler').textContent.includes('Keine Verbindung')); ok(0, 'ohne Ablage: klare Meldung statt Hängen');
  await kontext2.setOffline(false);
  await p.goto(P + '/manifest.webmanifest'); assert.ok((await p.textContent('body')).includes('Guthabenkasse')); ok(0, 'App-Manifest vorhanden');
  await p.close(); statisch.close();

  // Start
  p = await seite('/index.html'); await p.waitForFunction(() => document.getElementById('zRest').textContent.includes('31,50'));
  ok(0, 'Startseite zeigt Summen'); await p.close();
  assert.deepEqual(fehler, []); ok(0, 'keine Fehler in den Seiten');
  await br.close();
  console.log('\nAlles in Ordnung (' + n + ' Prüfungen).');
} catch (e) {
  console.error('\nFEHLER:', e.message); process.exitCode = 1;
} finally { if (br) await br.close().catch(() => {}); await stoppen(); rmSync(daten, { recursive: true, force: true }); process.exit(process.exitCode || 0); }
