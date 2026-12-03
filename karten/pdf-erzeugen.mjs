// Erzeugt karten/karten-0001-0150.pdf aus der Druckseite. Aufruf:  node karten/pdf-erzeugen.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
const HIER = join(dirname(fileURLToPath(import.meta.url)), '..');
process.env.GK_DATEN = mkdtempSync(join(tmpdir(), 'gk-')); process.env.GK_PORT_HTTP = '18190'; process.env.GK_HTTPS = '0';
const { starten } = await import('../server.mjs');
const { http } = await starten();
const { chromium } = createRequire(import.meta.url)(join(execSync('npm root -g').toString().trim(), 'playwright'));
const br = await chromium.launch(); const p = await br.newPage();
await p.goto('http://127.0.0.1:18190/karten.html');
await p.emulateMedia({ media: 'print' });
await p.pdf({ path: join(HIER, 'karten', 'karten-0001-0150.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
await br.close(); http.close(); process.exit(0);
