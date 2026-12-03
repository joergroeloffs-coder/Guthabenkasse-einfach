// Prüft Ablage und Seiten. Aufruf:  node tests/test.mjs   (Seiten-Tests brauchen Playwright)
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, appendFileSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const HIER = join(dirname(fileURLToPath(import.meta.url)), '..');
const daten = mkdtempSync(join(tmpdir(), 'gk-'));
let proz = null, n = 0, br = null;
const PH = 18180, PS = 18183, PG = 18190, B = 'http://127.0.0.1:' + PH, P = 'http://127.0.0.1:' + PG;
const ok = t => console.log('  ok ' + (++n) + ' ' + t);
const warte = ms => new Promise(r => setTimeout(r, ms));
let codes = [];
const K = nr => codes[nr - 1].code;                        // Code der Karte Nr. nr

function startenServer() {
  return new Promise((res, rej) => {
    proz = spawn('node', ['server.mjs'], { cwd: HIER, env: { ...process.env, GK_DATEN: daten, GK_PORT_HTTP: PH, GK_PORT_HTTPS: PS, GK_SPERRE_SEK: '1' } });
    let o = ''; proz.stdout.on('data', d => { o += d; if (o.includes('bereit')) res(o); });
    proz.stderr.on('data', d => { o += d; });
    proz.on('exit', () => { if (!o.includes('bereit')) rej(new Error('Start: ' + o)); });
  });
}
const stoppen = () => new Promise(r => { if (!proz) return r(); proz.once('exit', r); proz.kill(); proz = null; });
const post = (p, d, kopf) => fetch(B + p, { method: 'POST', headers: kopf, body: JSON.stringify(d) }).then(async r => ({ s: r.status, d: await r.json() }));
const get = (p, kopf) => fetch(B + p, { headers: kopf }).then(async r => ({ s: r.status, d: await r.json(), h: r.headers }));
const buch = (id, nr, cent, art) => post('/api/buchen', { id, karte: typeof nr === 'number' ? K(nr) : nr, cent, art });
const unbekannt = i => 'GK-' + 'ABCDEFG' + 'JKMNPQRS'[i % 8];       // gültiges Format, aber nicht ausgegeben

try {
  console.log('Karten und Ablage');
  await startenServer();
  codes = (await get('/api/karten')).d;
  assert.equal(codes.length, 150); assert.equal(new Set(codes.map(c => c.code)).size, 150);
  assert.ok(codes.every((c, i) => c.nr === i + 1 && /^GK-[A-HJKMNP-Z2-9]{8}$/.test(c.code))); ok('150 Karten mit zufälligen, einmaligen Codes');
  const kopf = (await get('/api/karten', { origin: 'https://boese.example' })); assert.equal(kopf.s, 403); ok('Codes gibt es nicht für fremde Webseiten');
  assert.equal((await get('/api/karten')).h.get('access-control-allow-origin'), null); ok('Liste der Codes ohne CORS-Freigabe');

  let r = await get('/api/karte?nr=' + K(1)); assert.equal(r.d.cent, 0); assert.equal(r.d.nr, 1); ok('neue Karte hat 0 €, Nr. 1');
  r = await get('/api/karte?nr=GK-0001'); assert.equal(r.s, 400); ok('alte Nummern (GK-0001) gelten nicht mehr');
  r = await buch('aaaaaa01', 1, 2000, 'auf'); assert.equal(r.d.cent, 2000); ok('aufladen 20 €');
  r = await buch('aaaaaa01', 1, 2000, 'auf'); assert.equal(r.d.cent, 2000); assert.ok(r.d.doppelt); ok('gleiche Anfrage zählt nicht doppelt');
  r = await buch('aaaaaa02', 1, 550, 'ab'); assert.equal(r.d.cent, 1450); ok('abbuchen 5,50 €');
  r = await buch('aaaaaa03', 1, 1451, 'ab'); assert.equal(r.s, 409); assert.equal(r.d.cent, 1450); ok('zu viel abbuchen wird abgelehnt');
  r = await buch('aaaaaa04', 2, 1, 'ab'); assert.equal(r.s, 409); ok('Karte ohne Guthaben');
  r = await buch('aaaaaa05', 'XX-1', 100, 'auf'); assert.equal(r.s, 400); ok('fremde Nummer abgelehnt');
  r = await buch('aaaaaa06', 1, -5, 'auf'); assert.equal(r.s, 400); ok('negativer Betrag abgelehnt');
  r = await buch('aaaaaa07', 1, 1.5, 'auf'); assert.equal(r.s, 400); ok('Bruchteil abgelehnt');
  r = await buch('aaaaaa08', 1, 50000, 'auf'); assert.equal(r.s, 200);
  r = await buch('aaaaaa09', 1, 50000, 'auf'); assert.equal(r.s, 409); ok('Obergrenze je Karte');
  r = await get('/api/summe'); assert.deepEqual([r.d.aufgeladen, r.d.abgebucht, r.d.rest, r.d.karten], [52000, 550, 51450, 1]); ok('Summen stimmen');
  const viele = await Promise.all(Array.from({ length: 20 }, (_, i) => buch('par' + String(i).padStart(5, '0'), 1, 3000, 'ab')));
  assert.equal(viele.filter(x => x.s === 200).length, 17); assert.equal((await get('/api/karte?nr=' + K(1))).d.cent, 450); ok('gleichzeitige Abbuchungen: nie ins Minus');

  r = await post('/api/karten-mehr', { anzahl: 5 }); assert.equal(r.d.length, 155); assert.equal(r.d[154].nr, 155); assert.equal(new Set(r.d.map(c => c.code)).size, 155); ok('weitere Karten anlegen, Nummern laufen weiter');
  r = await post('/api/karten-mehr', { anzahl: 0 }); assert.equal(r.s, 400); ok('0 Karten anlegen wird abgelehnt');
  r = await post('/api/karten-mehr', { anzahl: 5 }, { origin: 'https://boese.example' }); assert.equal(r.s, 403); ok('fremde Webseite kann keine Karten anlegen');
  codes = (await get('/api/karten')).d;

  // Neustart mit halber Zeile
  await stoppen(); appendFileSync(join(daten, 'buchungen.jsonl'), '{"id":"kaputt');
  await startenServer();
  assert.deepEqual((await get('/api/karten')).d, codes); ok('nach Neustart dieselben Karten und Codes');
  assert.equal((await get('/api/karte?nr=' + K(1))).d.cent, 450); ok('nach Neustart (mit halber Zeile) gleicher Stand');
  r = await buch('aaaaaa02', 1, 550, 'ab'); assert.ok(r.d.doppelt); assert.equal(r.d.cent, 450); ok('alte Anfrage nach Neustart bleibt einmalig');
  const c = await fetch(B + '/api/export.csv').then(x => x.text()); assert.ok(c.includes('Aufladung') && c.includes('Abbuchung')); assert.ok(!c.includes('GK-')); ok('CSV mit Kartennummer, ohne geheime Codes');
  assert.equal((await fetch(B + '/%2e%2e/server.mjs')).status, 404); ok('kein Zugriff auf Dateien außerhalb von docs/');
  assert.equal((await fetch(B + '/')).status, 200); ok('Startseite wird ausgeliefert');
  const pf = await fetch(B + '/api/buchen', { method: 'OPTIONS', headers: { origin: 'https://x.github.io', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type', 'access-control-request-private-network': 'true' } });
  assert.equal(pf.status, 204); assert.equal(pf.headers.get('access-control-allow-origin'), '*'); assert.equal(pf.headers.get('access-control-allow-private-network'), 'true'); ok('Vorabfrage von GitHub Pages wird erlaubt');

  // Fehlversuche (Sperre ist im Test 1 s, bei der zweiten Sperre doppelt so lang)
  for (let i = 0; i < 5; i++) { r = await get('/api/karte?nr=' + unbekannt(i)); assert.equal(r.s, 404); }
  r = await get('/api/karte?nr=' + K(1)); assert.equal(r.s, 429); assert.equal(r.d.warten, 1); ok('5 unbekannte Karten: Gerät wird gesperrt, auch für echte Karten');
  r = await buch('sperre001', 1, 100, 'ab'); assert.equal(r.s, 429); ok('gesperrt: auch keine Buchung');
  await warte(1200);
  r = await get('/api/karte?nr=' + K(1)); assert.equal(r.s, 200); ok('nach der Sperre geht es wieder');
  for (let i = 0; i < 3; i++) await get('/api/karte?nr=' + unbekannt(i));
  r = await buch('sperre002', unbekannt(3), 100, 'auf'); assert.equal(r.s, 404);       // zählt auch beim Buchen
  r = await get('/api/karte?nr=' + unbekannt(4)); assert.equal(r.s, 404);
  r = await get('/api/karte?nr=' + K(1)); assert.equal(r.s, 429); assert.equal(r.d.warten, 2); ok('echte Karten dazwischen setzen den Zähler nicht zurück, die zweite Sperre ist doppelt so lang');
  await warte(2200);

  const { istLokal } = await (async () => { process.env.GK_DATEN = mkdtempSync(join(tmpdir(), 'gk-')); return import('../server.mjs'); })();
  const req = (a, kopf) => ({ socket: { remoteAddress: a }, headers: kopf || {} });
  assert.equal(istLokal(req('127.0.0.1')), true); assert.equal(istLokal(req('::1')), true); assert.equal(istLokal(req('::ffff:127.0.0.1')), true);
  assert.equal(istLokal(req('192.168.9.9')), false); assert.equal(istLokal(req('10.1.2.3', { host: 'x' })), false);
  assert.equal(istLokal(req('127.0.0.1', { origin: 'https://x.github.io', host: '127.0.0.1:8080' })), false);
  assert.equal(istLokal(req('127.0.0.1', { origin: 'http://localhost:8080', host: 'localhost:8080' })), true); ok('Karten-Liste: nur der Rechner selbst und nur von seiner eigenen Seite');

  console.log('Seiten');
  const { chromium } = createRequire(import.meta.url)(join(execSync('npm root -g').toString().trim(), 'playwright'));
  br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 400, height: 800 } });
  const fehler = [];
  const seite = async (pfad) => { const p = await ctx.newPage(); p.on('pageerror', e => fehler.push(pfad + ': ' + e.message)); await p.goto(B + pfad); return p; };

  // Kartendruck: Codes kommen von der Ablage, die Leseroutine liest den QR-Code
  let p = await seite('/karten.html');
  await p.waitForSelector('.k');
  assert.equal(await p.locator('.k').count(), 155); ok('Kartendruck zeigt alle 155 Karten');
  const gelesen = await p.evaluate(async () => {
    await new Promise((o, no) => { const s = document.createElement('script'); s.src = 'jsqr.js'; s.onload = o; s.onerror = no; document.head.appendChild(s); });
    const svg = document.querySelector('.k .q svg'); const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    const img = new Image(); await new Promise(o => { img.onload = o; img.src = url; });
    const cv = document.createElement('canvas'); cv.width = cv.height = 300; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 300); x.drawImage(img, 0, 0, 300, 300);
    return window.jsQR(x.getImageData(0, 0, 300, 300).data, 300, 300).data;
  });
  assert.equal(gelesen, K(1)); ok('QR-Code auf der Karte enthält den geheimen Code und wird gelesen');
  const text = await p.textContent('.k .t'); assert.ok(text.includes('1') && text.includes(K(1).slice(3, 7) + '-' + K(1).slice(7))); ok('Karte zeigt Nummer und Code zum Eintippen');
  await p.fill('#von', '10'); await p.fill('#bis', '12'); assert.equal(await p.locator('.k').count(), 3); ok('Bereich von/bis');
  await p.fill('#mehr', '5'); await p.click('#mehrKnopf'); await p.waitForFunction(() => document.getElementById('anzahl').textContent.startsWith('160'));
  codes = (await get('/api/karten')).d; assert.equal(codes.length, 160); ok('weitere Karten über die Seite anlegen');
  await p.close();

  // Aufladen
  p = await seite('/aufladen.html');
  await p.fill('#nummer', K(7)); await p.click('#suchen');
  await p.waitForSelector('#betrag:not(.versteckt)');
  assert.equal(await p.textContent('#kNr'), 'Karte 7'); assert.equal(await p.textContent('#kStand'), '0,00 €');
  await p.click('[data-add="10"]'); await p.click('[data-add="20"]');
  assert.equal(await p.textContent('#betragAnz'), '30,00 €');
  assert.equal(await p.locator('[data-ziffer="5"]').isDisabled(), true); ok('Schnelltasten und Ziffern lassen sich nicht mischen');
  await p.click('#loeschen'); for (const z of ['3', '0', '0', '5']) await p.click('[data-ziffer="' + z + '"]');
  assert.equal(await p.textContent('#betragAnz'), '30,05 €'); assert.equal(await p.locator('[data-add="5"]').isDisabled(), true);
  await p.click('#zurueck'); assert.equal(await p.textContent('#betragAnz'), '3,00 €'); await p.click('[data-ziffer="0"]');
  assert.equal(await p.textContent('#betragAnz'), '30,00 €');
  await p.click('#ok'); await p.waitForSelector('#ergebnis:not(.versteckt)');
  assert.equal(await p.textContent('#eCent'), '30,00 €'); assert.ok((await p.textContent('#eTitel')).includes('Aufgeladen')); ok('Aufladen in der Seite');
  await p.click('#naechste'); await p.waitForSelector('#scan:not(.versteckt)'); ok('zurück zum Scannen');
  await p.close();

  // Abbuchen (Code klein geschrieben, mit Strich und Leerzeichen eintippen)
  p = await seite('/abbuchen.html');
  const c7 = K(7).slice(3).toLowerCase();
  await p.fill('#nummer', c7.slice(0, 4) + ' - ' + c7.slice(4)); await p.press('#nummer', 'Enter');
  await p.waitForSelector('#betrag:not(.versteckt)');
  assert.equal(await p.textContent('#kStand'), '30,00 €'); ok('Code lässt sich klein, mit Strich und Leerzeichen eintippen');
  await p.click('[data-add="5"]'); await p.click('[data-add="2"]');
  assert.equal(await p.textContent('#betragAnz'), '7,00 €');
  assert.equal(await p.textContent('#neu'), 'Danach: 23,00 €');
  await p.click('#ok'); await p.waitForSelector('#ergebnis:not(.versteckt)');
  assert.equal(await p.textContent('#eCent'), '23,00 €'); ok('Abbuchen in der Seite');
  await p.click('#naechste');
  await p.fill('#nummer', K(7)); await p.click('#suchen'); await p.waitForSelector('#betrag:not(.versteckt)');
  for (const z of ['9', '9', '9', '9']) await p.click('[data-ziffer="' + z + '"]');
  assert.equal(await p.locator('#ok').isDisabled(), true); assert.equal(await p.locator('#zuwenig').isVisible(), true); ok('zu großer Betrag: Knopf gesperrt, Hinweis sichtbar');
  await p.click('#abbrechen'); await p.waitForSelector('#scan:not(.versteckt)');
  await p.fill('#nummer', '12'); await p.click('#suchen');
  assert.ok((await p.textContent('#scanFehler')).includes('8 Zeichen')); ok('zu kurzer Code: Hinweis, keine Anfrage');
  await p.close();

  // Verbindung weg: nichts gebucht, Wiederholung bucht genau einmal
  p = await seite('/abbuchen.html');
  await p.fill('#nummer', K(7)); await p.click('#suchen'); await p.waitForSelector('#betrag:not(.versteckt)');
  await p.click('[data-add="1"]');
  await p.route('**/api/buchen', r => r.abort());
  await p.click('#ok'); await p.waitForFunction(() => document.getElementById('fehlerBuchen').textContent.includes('Keine Verbindung'));
  await p.unroute('**/api/buchen'); await p.click('#ok'); await p.waitForSelector('#ergebnis:not(.versteckt)');
  assert.equal(await p.textContent('#eCent'), '22,00 €'); ok('Verbindungsabbruch: danach genau einmal gebucht');
  await p.close();

  // Seiten von einer anderen Adresse (wie GitHub Pages) und Ablage im WLAN
  const statisch = createServer((q, a) => { const f = join(HIER, 'docs', q.url === '/' ? 'index.html' : q.url.split('?')[0].slice(1)); if (!existsSync(f)) { a.writeHead(404); return a.end(); } a.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.webmanifest') ? 'application/manifest+json' : f.endsWith('.png') ? 'image/png' : f.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8' }); a.end(readFileSync(f)); });
  await new Promise(o => statisch.listen(PG, '127.0.0.1', o));
  const kontext2 = await br.newContext({ viewport: { width: 400, height: 800 } });
  p = await kontext2.newPage(); p.on('pageerror', e => fehler.push('pages: ' + e.message));
  await p.goto(P + '/abbuchen.html');
  await p.waitForURL('**/einrichten.html'); ok('ohne Ablage-Adresse: Weiterleitung zum Verbinden');
  const norm = await p.evaluate(() => [ablageAdresse('192.168.0.20'), ablageAdresse(' 192.168.0.20:9000 '), ablageAdresse('http://10.0.0.5:8080/'), ablageAdresse('https://10.0.0.5'), ablageAdresse('')]);
  assert.deepEqual(norm, ['https://192.168.0.20:8443', 'https://192.168.0.20:9000', 'http://10.0.0.5:8080', 'https://10.0.0.5:8443', '']); ok('Adresse wird richtig ergänzt');
  await p.fill('#adr', '127.0.0.1:1'); await p.click('#pruefen');
  await p.waitForSelector('#zert:not(.versteckt)'); assert.ok((await p.textContent('#meldung')).includes('Keine Verbindung')); ok('falsche Adresse: Hinweis mit Zertifikat-Tipp');
  await p.fill('#adr', 'http://127.0.0.1:' + PH); await p.click('#pruefen');
  await p.waitForSelector('#weiter:not(.versteckt)'); ok('richtige Adresse: verbunden');
  await p.goto(P + '/aufladen.html');
  await p.fill('#nummer', K(31)); await p.click('#suchen'); await p.waitForSelector('#betrag:not(.versteckt)');
  await p.click('[data-add="5"]'); await p.click('#ok'); await p.waitForSelector('#ergebnis:not(.versteckt)');
  assert.equal(await p.textContent('#eCent'), '5,00 €'); ok('Aufladen von der fremden Adresse aus bucht in die Ablage');
  assert.equal((await get('/api/karte?nr=' + K(31))).d.cent, 500); ok('Buchung liegt wirklich in der Ablage');
  await p.goto(P + '/karten.html'); await p.waitForSelector('#fehler:not(.versteckt)'); assert.equal(await p.locator('.k').count(), 0); ok('Karten drucken auf der Handy-Seite: nur Hinweis, keine Codes');
  await p.goto(P + '/index.html'); await p.waitForFunction(() => document.getElementById('ablStatus').textContent.includes('verbunden'));
  await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller || false, null, { timeout: 15000 }).catch(async () => { await p.reload(); });
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  await kontext2.setOffline(true);
  await p.reload(); assert.equal(await p.title(), 'Guthabenkasse einfach');
  await p.goto(P + '/aufladen.html'); await p.waitForSelector('#scan'); ok('ohne Netz starten Start- und Aufladen-Seite aus dem Speicher');
  await p.fill('#nummer', K(31)); await p.click('#suchen');
  await p.waitForFunction(() => document.getElementById('scanFehler').textContent.includes('Keine Verbindung')); ok('ohne Ablage: klare Meldung statt Hängen');
  await kontext2.setOffline(false);
  await p.goto(P + '/manifest.webmanifest'); assert.ok((await p.textContent('body')).includes('Guthabenkasse')); ok('App-Manifest vorhanden');
  await p.close(); statisch.close();

  // Unbekannte Karten in der Seite: Hinweis, nach fünf Versuchen Sperre
  p = await seite('/abbuchen.html');
  await p.fill('#nummer', unbekannt(5)); await p.click('#suchen');
  await p.waitForFunction(() => document.getElementById('scanFehler').textContent.includes('kenne ich nicht')); ok('unbekannte Karte: „kenne ich nicht“');
  for (let i = 0; i < 4; i++) { await p.fill('#nummer', unbekannt(6 + i)); await p.click('#suchen'); await p.waitForTimeout(150); }
  await p.fill('#nummer', K(7)); await p.click('#suchen');
  await p.waitForFunction(() => document.getElementById('scanFehler').textContent.includes('Zu viele')); ok('nach fünf unbekannten Karten: Sperre mit Wartezeit in der Seite');
  await p.close();

  // Start
  p = await seite('/index.html'); await p.waitForFunction(() => document.getElementById('zRest').textContent.includes('31,50'));
  ok('Startseite zeigt Summen'); await p.close();
  assert.deepEqual(fehler, []); ok('keine Fehler in den Seiten');
  console.log('\nAlles in Ordnung (' + n + ' Prüfungen).');
} catch (e) {
  console.error('\nFEHLER:', e.message); process.exitCode = 1;
} finally { if (br) await br.close().catch(() => {}); await stoppen(); rmSync(daten, { recursive: true, force: true }); process.exit(process.exitCode || 0); }
