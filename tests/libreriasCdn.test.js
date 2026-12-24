// libreriasCdn.test.js — Lo que la app trae de afuera entra con versión exacta, con huella y
// anotado en la política de seguridad de index.html; y las pantallas no usan nada que esa
// política bloquee (código escrito adentro de un atributo onclick/onerror).

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

let ok = 0, fail = 0;
function assert(desc, cond, extra = '') {
  if (cond) { console.log('✓', desc); ok++; } else { console.error('✗', desc, extra); fail++; }
}

const index = readFileSync('index.html', 'utf8').replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
const jsFiles = readdirSync('js', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.js')).map((f) => `js/${f.replaceAll('\\', '/')}`);
const sha = (alg, data) => `${alg}-${createHash(alg).update(data).digest('base64')}`;

// ── Qué se trae de afuera ────────────────────────────────────────────────────
const LIB_URL = /https?:\/\/[^\s"'`<>;)]+?\.m?js(?=["'`])/g;
/** El texto de un módulo con sus constantes de texto ya puestas (`…@${EXCELJS_VERSION}/…`), en dos vueltas por si una usa otra. */
function withConstants(text) {
  for (let i = 0; i < 2; i++) {
    const consts = Object.fromEntries([...text.matchAll(/const (\w+) = ['`]([^'`\n]*)['`];/g)].map((m) => [m[1], m[2]]));
    text = text.replace(/\$\{(\w+)\}/g, (all, name) => consts[name] ?? all);
  }
  return text;
}
const fromIndex = [...index.matchAll(/<script\b[^>]*\bsrc="(https?:[^"]+)"[^>]*>/g)].map((m) => ({ url: m[1], tag: m[0] }));
const fromJs = jsFiles.flatMap((f) => withConstants(readFileSync(f, 'utf8')).match(LIB_URL) || []);
const urls = [...new Set([...fromIndex.map((s) => s.url), ...fromJs])].sort();

assert('se encuentran las seis piezas que la app trae de afuera', urls.length === 6, urls.join('\n'));
for (const url of urls) {
  assert(`versión exacta: ${url}`, /^https:\/\/[^/]+\/.*[@-]\d+\.\d+\.\d+\//.test(url));
}

// ── La huella ────────────────────────────────────────────────────────────────
// SheetJS no está en npm con la versión de la app: su huella no se puede comparar acá.
const SIN_COPIA_EN_NPM = 'https://cdn.sheetjs.com/';
for (const { url, tag } of fromIndex) {
  const integrity = tag.match(/\bintegrity="([^"]+)"/)?.[1];
  if (url.startsWith(SIN_COPIA_EN_NPM) && !integrity) continue;
  assert(`con huella y pedido como otro sitio: ${url}`, /^sha384-[\w+/]{64}$/.test(integrity || '') && /crossorigin="anonymous"/.test(tag));
}
const { EXCELJS_SRI, EXCELJS_URL } = await import('./js/utils/exportData.js');
const { PDFJS_BASE } = await import('./js/utils/pdfjs.js');
const importMap = JSON.parse(index.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
const dexie = fromIndex.find((s) => s.url.includes('/dexie@'));
// La copia de node_modules es la que usan los tests: si la huella coincide, los
// tests y el equipo corren con el mismo archivo.
const mismoArchivo = (integrity, file) => integrity === sha('sha384', readFileSync(`node_modules/${file}`));
assert('Dexie: la app y los tests usan el mismo archivo', mismoArchivo(dexie.tag.match(/integrity="([^"]+)"/)[1], 'dexie/dist/dexie.min.js'));
assert('ExcelJS: la app y los tests usan el mismo archivo', mismoArchivo(EXCELJS_SRI, 'exceljs/dist/exceljs.min.js') && urls.includes(EXCELJS_URL));
assert('pdf.js: la huella de index.html es la de la versión que pide la app',
  mismoArchivo(importMap.integrity[`${PDFJS_BASE}pdf.min.mjs`], 'pdfjs-dist/build/pdf.min.mjs'));

// ── La política de seguridad ─────────────────────────────────────────────────
const csp = index.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] || '';
const policy = Object.fromEntries(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
const only = (name, ...values) => assert(`política: ${name} ${values.join(' ')}`, policy[name]?.join(' ') === values.join(' '), policy[name]?.join(' '));
only('default-src', "'none'");
only('connect-src', "'self'");
only('worker-src', 'blob:');
only('form-action', "'none'");
only('base-uri', "'none'");
only('object-src', "'none'");
const inline = [...index.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'${sha('sha256', m[1])}'`);
const expected = ["'self'", ...inline, ...urls].sort();
assert('política: se ejecuta lo propio, los <script> de index.html y las librerías de la app; nada más y nada menos',
  [...(policy['script-src'] || [])].sort().join('\n') === expected.join('\n'), `\nTendría que ser:\n${expected.join('\n')}`);
assert('la política está antes de cualquier <script> y de cualquier <link>',
  index.indexOf('Content-Security-Policy') > 0 && index.indexOf('Content-Security-Policy') < Math.min(index.search(/<script[\s>]/), index.search(/<link\s/)));

// ── Nada que la política bloquee ─────────────────────────────────────────────
const INLINE_CODE = /[\s"'`]on(abort|blur|change|click|close|dblclick|drag\w*|drop|error|focus|input|key\w+|load|mouse\w+|pointer\w+|submit|toggle)\s*=\s*\\?["'][^"']|\bhref\s*=\s*\\?["']javascript:/i;
const conCodigo = ['index.html', ...jsFiles].flatMap((f) => readFileSync(f, 'utf8').split('\n')
  .map((line, i) => (INLINE_CODE.test(line.replace(/^\s*(\/\/|\*).*/, '')) ? `${f}:${i + 1}` : null)).filter(Boolean));
assert('ninguna pantalla pone código en un atributo (onclick="…"): el navegador no lo ejecutaría', conCodigo.length === 0, conCodigo.join(', '));

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
