#!/usr/bin/env node
// Guthabenkasse einfach: die Ablage und zugleich der Webserver für die Seiten.
// Keine Abhängigkeiten, nur Node.js ab Version 18. Start:  node server.mjs
//
// Das Guthaben einer Karte ist die Summe ihrer Buchungen. Jede Buchung wird als
// eine Zeile an daten/buchungen.jsonl angehängt und nie geändert.

import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, openSync, fsyncSync, closeSync, renameSync, constants } from 'node:fs';
import { randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const HIER = dirname(fileURLToPath(import.meta.url));
const DATEN = process.env.GK_DATEN || join(HIER, 'daten');
const PORT_HTTP = +(process.env.GK_PORT_HTTP || 8080);
const PORT_HTTPS = +(process.env.GK_PORT_HTTPS || 8443);
const HTTPS_AN = process.env.GK_HTTPS !== '0';
const MAX_BETRAG = 50000;            // 500,00 € je Buchung
const MAX_GUTHABEN = 100000;         // 1.000,00 € je Karte
const CODE_ZEICHEN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';        // ohne 0, O, 1, I, L: nichts zu verwechseln
const KARTE = /^GK-[A-HJKMNP-Z2-9]{8}$/;                        // Code einer Karte, 31^8 Möglichkeiten
const FEHLER_MAX = +(process.env.GK_FEHLER_MAX || 5);          // so viele unbekannte Karten, dann Sperre
const SPERRE_SEK = +(process.env.GK_SPERRE_SEK || 30);         // erste Sperre, jede weitere doppelt so lang (höchstens 15 Minuten)
const ANZAHL_KARTEN = +(process.env.GK_KARTEN || 150);
const ID = /^[A-Za-z0-9_-]{6,40}$/;

mkdirSync(DATEN, { recursive: true });
const DATEI = join(DATEN, 'buchungen.jsonl');

// ---------------------------------------------------------------- Daten
const buchungen = [];                // alle Buchungen in Reihenfolge
const nachId = new Map();            // id -> Buchung (gegen Doppelbuchung)
const guthaben = new Map();          // Karte -> Cent
let aufgeladen = 0, abgebucht = 0;

function einbuchen(b) {
  buchungen.push(b); nachId.set(b.id, b);
  guthaben.set(b.k, (guthaben.get(b.k) || 0) + b.c);
  if (b.c > 0) aufgeladen += b.c; else abgebucht -= b.c;
}
if (existsSync(DATEI)) {
  for (const z of readFileSync(DATEI, 'utf8').split('\n')) {
    if (!z.trim()) continue;
    try { const b = JSON.parse(z); if (b && b.id && b.k && Number.isInteger(b.c) && !nachId.has(b.id)) einbuchen(b); }
    catch (e) { /* halbe Zeile nach Stromausfall: überspringen */ }
  }
}

// ---------------------------------------------------------------- Karten
// Jede Karte hat eine laufende Nummer (nur zum Anschauen) und einen geheimen Code (steht im QR-Code).
// Nur Karten aus daten/karten.json sind gültig. Der Code lässt sich nicht erraten.
const KARTEN_DATEI = join(DATEN, 'karten.json');
let karten = [];                     // [{ nr, code }]
const codeNr = new Map();            // Code -> Nr
function neuerCode() {
  let c = '';
  for (let i = 0; i < 8; i++) c += CODE_ZEICHEN[randomInt(CODE_ZEICHEN.length)];
  return 'GK-' + c;
}
function kartenSpeichern() {
  const tmp = KARTEN_DATEI + '.tmp';
  writeFileSync(tmp, JSON.stringify(karten));
  renameSync(tmp, KARTEN_DATEI);
}
function kartenAnlegen(n) {
  let nr = karten.reduce((m, k) => Math.max(m, k.nr), 0);
  for (let i = 0; i < n; i++) {
    let code; do { code = neuerCode(); } while (codeNr.has(code));
    karten.push({ nr: ++nr, code }); codeNr.set(code, nr);
  }
  kartenSpeichern();
}
if (existsSync(KARTEN_DATEI)) { karten = JSON.parse(readFileSync(KARTEN_DATEI, 'utf8')); for (const k of karten) codeNr.set(k.code, k.nr); }
else kartenAnlegen(ANZAHL_KARTEN);

// ---------------------------------------------------------------- Fehlversuche
// Wer fünfmal eine unbekannte Karte vorzeigt, wird kurz gesperrt (je Gerät). Das macht Raten sinnlos.
const versuche = new Map();          // Adresse des Geräts -> { fehler, erster, sperren, bis, zuletzt }
function geraet(req) { return String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, ''); }
function sperrSekunden(a) { const v = versuche.get(a); return v && v.bis > Date.now() ? Math.ceil((v.bis - Date.now()) / 1000) : 0; }
function fehlversuch(a) {
  const jetzt = Date.now();
  let v = versuche.get(a);
  if (!v) { if (versuche.size > 2000) versuche.clear(); v = { fehler: 0, erster: jetzt, sperren: 0, bis: 0, zuletzt: jetzt }; versuche.set(a, v); }
  if (jetzt - v.erster > 10 * 60 * 1000) { v.fehler = 0; v.erster = jetzt; }          // alte Fehlversuche verfallen
  if (jetzt - v.zuletzt > 60 * 60 * 1000) v.sperren = 0;
  v.zuletzt = jetzt; v.fehler++;
  if (v.fehler >= FEHLER_MAX) { v.sperren++; v.fehler = 0; v.erster = jetzt; v.bis = jetzt + Math.min(900, SPERRE_SEK * 2 ** (v.sperren - 1)) * 1000; }
}
function sperreAntwort(sek) { return [429, { fehler: 'Zu viele unbekannte Karten. Bitte ' + sek + ' Sekunden warten.', warten: sek }]; }
const UNBEKANNT = [404, { fehler: 'Diese Karte kenne ich nicht.' }];

// Nur am Rechner der Ablage selbst, und nur von dessen eigener Seite (nicht von fremden Webseiten).
export function istLokal(req) {
  const a = geraet(req);
  const eigene = ['127.0.0.1', '::1', ...lanAdressen()];
  if (!eigene.includes(a)) return false;
  const o = req.headers && req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}

function anhaengen(b) {
  const fd = openSync(DATEI, constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY);
  try { appendFileSync(fd, JSON.stringify(b) + '\n'); fsyncSync(fd); } finally { closeSync(fd); }
}

function kartenInfo(k) {
  const meine = buchungen.filter(b => b.k === k).slice(-5).reverse().map(b => ({ c: b.c, t: b.t }));
  return { karte: k, nr: codeNr.get(k), cent: guthaben.get(k) || 0, letzte: meine };
}

function nachschlagen(a, code) {
  const k = String(code || '').trim().toUpperCase();
  if (!KARTE.test(k)) return [400, { fehler: 'Das ist keine Karte dieser Kasse.' }];
  const sek = sperrSekunden(a); if (sek) return sperreAntwort(sek);
  if (!codeNr.has(k)) { fehlversuch(a); return UNBEKANNT; }
  return [200, kartenInfo(k)];
}

function buchen(d, a) {
  const k = String(d.karte || '').trim().toUpperCase();
  const id = String(d.id || '');
  const art = d.art;
  const betrag = d.cent;
  if (!KARTE.test(k)) return [400, { fehler: 'Das ist keine Karte dieser Kasse.' }];
  const sek = sperrSekunden(a); if (sek) return sperreAntwort(sek);
  if (!codeNr.has(k)) { fehlversuch(a); return UNBEKANNT; }
  if (!ID.test(id)) return [400, { fehler: 'Unlesbare Anfrage.' }];
  if (art !== 'auf' && art !== 'ab') return [400, { fehler: 'Unbekannte Buchung.' }];
  if (!Number.isInteger(betrag) || betrag <= 0 || betrag > MAX_BETRAG) return [400, { fehler: 'Der Betrag stimmt nicht (höchstens ' + (MAX_BETRAG / 100) + ' €).' }];
  const schon = nachId.get(id);
  if (schon) return [200, { ok: true, doppelt: true, ...kartenInfo(schon.k) }];   // wiederholte Anfrage
  const c = art === 'auf' ? betrag : -betrag;
  const stand = guthaben.get(k) || 0;
  if (stand + c < 0) return [409, { fehler: 'Das Guthaben reicht nicht.', ...kartenInfo(k) }];
  if (stand + c > MAX_GUTHABEN) return [409, { fehler: 'Mehr als ' + (MAX_GUTHABEN / 100) + ' € passen nicht auf eine Karte.', ...kartenInfo(k) }];
  const b = { id, k, c, t: new Date().toISOString(), g: String(d.geraet || '').slice(0, 20) };
  anhaengen(b);          // erst sicher schreiben, dann zählen
  einbuchen(b);
  return [200, { ok: true, ...kartenInfo(k) }];
}

function summe() {
  let rest = 0;
  for (const v of guthaben.values()) rest += v;
  return { aufgeladen, abgebucht, rest, karten: guthaben.size, buchungen: buchungen.length };
}

function csv() {
  const z = ['Zeit;Karte Nr.;Betrag in Euro;Art;Gerät'];
  for (const b of buchungen) z.push([b.t, codeNr.get(b.k) || '', (b.c / 100).toFixed(2).replace('.', ','), b.c > 0 ? 'Aufladung' : 'Abbuchung', (b.g || '').replace(/;/g, ',')].join(';'));
  return '\ufeff' + z.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- HTTP
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

// Die Seiten dürfen auch von GitHub Pages kommen und die Ablage im WLAN ansprechen.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-private-network': 'true',
  'access-control-max-age': '600',
};
function senden(res, code, typ, inhalt, extra, ohneCors) {
  res.writeHead(code, { 'content-type': typ, 'cache-control': 'no-store', ...(ohneCors ? {} : CORS), ...(extra || {}) });
  res.end(inhalt);
}
function json(res, code, obj, ohneCors) { senden(res, code, 'application/json; charset=utf-8', JSON.stringify(obj), null, ohneCors); }

function koerper(req) {
  return new Promise((ok, nein) => {
    let s = '';
    req.on('data', c => { s += c; if (s.length > 5000) { nein(new Error('zu groß')); req.destroy(); } });
    req.on('end', () => ok(s));
    req.on('error', nein);
  });
}

async function anfrage(req, res) {
  try {
    const url = new URL(req.url, 'http://x');
    const pfad = decodeURIComponent(url.pathname);
    if (req.method === 'OPTIONS') return senden(res, 204, 'text/plain', '');
    if (pfad === '/api/karte' && req.method === 'GET') {
      const [code, antwort] = nachschlagen(geraet(req), url.searchParams.get('nr'));
      return json(res, code, antwort);
    }
    if (pfad === '/api/karten' && req.method === 'GET') {
      if (!istLokal(req)) return json(res, 403, { fehler: 'Die Karten gibt es nur am Rechner der Ablage.' }, true);
      return json(res, 200, karten, true);
    }
    if (pfad === '/api/karten-mehr' && req.method === 'POST') {
      if (!istLokal(req)) return json(res, 403, { fehler: 'Das geht nur am Rechner der Ablage.' }, true);
      let d; try { d = JSON.parse(await koerper(req)); } catch (e) { return json(res, 400, { fehler: 'Unlesbare Anfrage.' }, true); }
      const n = d && d.anzahl;
      if (!Number.isInteger(n) || n < 1 || n > 500) return json(res, 400, { fehler: 'Bitte 1 bis 500 Karten.' }, true);
      kartenAnlegen(n); return json(res, 200, karten, true);
    }
    if (pfad === '/api/buchen' && req.method === 'POST') {
      let d; try { d = JSON.parse(await koerper(req)); } catch (e) { return json(res, 400, { fehler: 'Unlesbare Anfrage.' }); }
      const [code, antwort] = buchen(d || {}, geraet(req));
      return json(res, code, antwort);
    }
    if (pfad === '/api/summe') return json(res, 200, summe());
    if (pfad === '/api/info') return json(res, 200, { https: HTTPS_AN && !!httpsServer, port_https: PORT_HTTPS, port_http: PORT_HTTP });
    if (pfad === '/api/export.csv') return senden(res, 200, 'text/csv; charset=utf-8', csv(), { 'content-disposition': 'attachment; filename="guthabenkasse.csv"' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { fehler: 'Nicht erlaubt.' });
    // Seiten
    let datei = pfad === '/' ? '/index.html' : pfad;
    const voll = normalize(join(HIER, 'docs', datei));
    if (!voll.startsWith(join(HIER, 'docs')) || !existsSync(voll)) return senden(res, 404, 'text/plain; charset=utf-8', 'Nicht gefunden');
    return senden(res, 200, TYPEN[extname(voll)] || 'application/octet-stream', req.method === 'HEAD' ? '' : readFileSync(voll));
  } catch (e) {
    json(res, 500, { fehler: 'Fehler in der Ablage.' });
  }
}

// ---------------------------------------------------------------- Zertifikat
function lanAdressen() {
  const a = [];
  for (const l of Object.values(os.networkInterfaces())) for (const i of l || []) if (i.family === 'IPv4' && !i.internal) a.push(i.address);
  return a;
}
function zertifikat() {
  const ordner = join(DATEN, 'zertifikat'); mkdirSync(ordner, { recursive: true });
  const c = join(ordner, 'cert.pem'), k = join(ordner, 'key.pem'), ipsDatei = join(ordner, 'adressen.txt');
  const ips = ['127.0.0.1', ...lanAdressen()];
  const bisher = existsSync(ipsDatei) ? readFileSync(ipsDatei, 'utf8').split('\n') : [];
  if (!(existsSync(c) && existsSync(k) && ips.every(i => bisher.includes(i)))) {
    const san = 'subjectAltName=DNS:localhost,' + ips.map(i => 'IP:' + i).join(',');
    const kandidaten = ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe', 'C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe'];
    const openssl = kandidaten.find(o => { try { execFileSync(o, ['version'], { stdio: 'ignore' }); return true; } catch (e) { return false; } });
    if (!openssl) throw new Error('openssl nicht gefunden');
    execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1800', '-keyout', k, '-out', c, '-subj', '/CN=Guthabenkasse', '-addext', san], { stdio: 'ignore' });
    writeFileSync(ipsDatei, ips.join('\n'));
  }
  return { cert: readFileSync(c), key: readFileSync(k) };
}

// ---------------------------------------------------------------- Start
let httpsServer = null;
export function starten() {
  const warten = [];
  const h = http.createServer(anfrage);
  warten.push(new Promise((ok, nein) => { h.once('error', nein); h.listen(PORT_HTTP, '0.0.0.0', ok); }));
  let hinweis = '';
  if (HTTPS_AN) {
    try {
      httpsServer = https.createServer(zertifikat(), anfrage);
      warten.push(new Promise((ok, nein) => { httpsServer.once('error', nein); httpsServer.listen(PORT_HTTPS, '0.0.0.0', ok); }));
    } catch (e) {
      httpsServer = null;
      hinweis = 'HTTPS nicht möglich (' + e.message + '). Die Kamera geht dann nur am Rechner selbst.';
    }
  }
  return Promise.all(warten).then(() => ({ http: h, https: httpsServer, hinweis }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  starten().then(({ hinweis }) => {
    const ips = lanAdressen();
    console.log('\n=== Guthabenkasse einfach – bereit ===');
    console.log('Daten: ' + DATEN + '   (' + buchungen.length + ' Buchungen, ' + karten.length + ' Karten)\n');
    console.log('Auf den Handys und Tablets diese Adresse öffnen:');
    for (const ip of ips) console.log('   ' + (httpsServer ? 'https://' + ip + ':' + PORT_HTTPS : 'http://' + ip + ':' + PORT_HTTP));
    if (!ips.length) console.log('   (keine Netzwerkadresse gefunden – ist der Rechner im WLAN?)');
    if (httpsServer) console.log('\nBeim ersten Öffnen kommt eine Sicherheitswarnung: „Erweitert“ → „Trotzdem fortfahren“. Das ist nötig, damit die Kamera geht.');
    if (hinweis) console.log('\n' + hinweis);
    console.log('\nKarten drucken (nur hier am Rechner): http://localhost:' + PORT_HTTP + '/karten.html');
    console.log('\nBeenden: dieses Fenster schließen oder Strg+C.\n');
  }).catch(e => { console.error('Start nicht möglich: ' + e.message + '\nLäuft das Programm schon in einem anderen Fenster?'); process.exit(1); });
}
