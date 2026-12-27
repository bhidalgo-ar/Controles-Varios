// servir-local.mjs — Levanta la app SIN internet, para poder abrirla en un
// navegador desde una sesión remota (el contenedor no llega a los CDN).
//
// Para usar la app en tu máquina no hace falta esto: alcanza con
// `python3 -m http.server 4173` (ver README). Esto existe para verificar un
// cambio en la app real —abrirla, correr un control, bajar el .xlsx y mirarlo—
// cuando el entorno no tiene salida a internet.
//
// Qué hace: sirve la carpeta del proyecto y, en los tres archivos que nombran un
// CDN (index.html, js/utils/exportData.js y js/utils/pdfjs.js), cambia esa
// dirección por la copia que ya está en node_modules. También saca el <link> de
// Google Fonts. jsPDF (el PDF del PAF de GSMA) no está en node_modules: ése sigue
// necesitando internet.
//
// Las copias se sirven desde "el otro nombre" de esta misma máquina (127.0.0.1 si
// la app se abrió como localhost, y al revés): para el navegador es otro sitio,
// igual que un CDN. Así la política de seguridad de index.html y las huellas de
// las librerías se prueban como en la app publicada; en la política sólo cambian
// las direcciones, nada se afloja. Única excepción: SheetJS va sin huella, porque
// la copia de npm es la 0.18.5 y no la 0.20.3 de la app (npm no tiene la nueva).
//
//   npm run servir:local            # http://localhost:4173
//   npm run servir:local -- 4174    # otro puerto
//
// `APP_ROOT` sirve para apuntar a otra copia del repo (por ejemplo un
// `git worktree` de un commit anterior) y comparar el archivo de antes contra
// el de después en dos puertos a la vez.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ROOT = path.resolve(process.env.APP_ROOT || process.cwd());
const PORT = Number(process.argv[2] || 4173);

const VENDOR = {
  '/vendor/xlsx.full.min.js': 'node_modules/xlsx/dist/xlsx.full.min.js',
  '/vendor/dexie.min.js':     'node_modules/dexie/dist/dexie.min.js',
  '/vendor/exceljs.min.js':   'node_modules/exceljs/dist/exceljs.min.js',
  '/vendor/pdfjs/pdf.min.mjs':        'node_modules/pdfjs-dist/build/pdf.min.mjs',
  '/vendor/pdfjs/pdf.worker.min.mjs': 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
};

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};

// Dirección del CDN → copia local. Las expresiones aceptan cualquier versión para
// poder servir también un commit viejo con APP_ROOT.
const CDN = [
  [/https:\/\/cdn\.sheetjs\.com\/[^\s"';]+\/xlsx\.full\.min\.js/g, '/vendor/xlsx.full.min.js'],
  [/https:\/\/unpkg\.com\/dexie@[^\s"';]+/g, '/vendor/dexie.min.js'],
  [/https:\/\/cdn\.jsdelivr\.net\/npm\/exceljs[^\s"'`;]*\/exceljs\.min\.js/g, '/vendor/exceljs.min.js'],
  [/https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[^/]+\/build\//g, '/vendor/pdfjs/'],
];
const CON_CDN = new Set(['index.html', 'js/utils/exportData.js', 'js/utils/pdfjs.js']);

const toLocal = (text, vendorHost) => CDN.reduce((t, [re, ruta]) => t.replace(re, `http://${vendorHost}${ruta}`), text);

/** Huella de cada <script> escrito adentro de la página, como la espera la política. */
const inlineHashes = (html) => [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
  .map(([, code]) => `'sha256-${createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')}'`);

function localIndex(html, vendorHost) {
  const sinFuentes = html
    .replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>/g, '')
    .replace(/(<script[^>]*cdn\.sheetjs\.com[^>]*?)\s+integrity="[^"]*"/, '$1');
  const local = toLocal(sinFuentes, vendorHost);
  // Al cambiar la dirección de pdf.js cambia el texto de su <script>, y con él la
  // huella. Se reemplaza la vieja: si la de index.html estaba mal, sigue estando mal.
  const despues = inlineHashes(local);
  return inlineHashes(sinFuentes).reduce((t, vieja, i) => t.replace(vieja, despues[i]), local);
}

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);

  if (VENDOR[url]) {
    const lib = path.join(ROOT, VENDOR[url]);
    if (!fs.existsSync(lib)) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(`Falta ${VENDOR[url]} — corré "npm install" antes.`);
    }
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*' });
    return res.end(fs.readFileSync(lib));
  }

  const rel = url === '/' ? 'index.html' : url.replace(/^\//, '');
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end(`No existe: ${rel}`);
  }

  let body = fs.readFileSync(file);
  if (CON_CDN.has(rel)) {
    const [name, port = PORT] = (req.headers.host || `localhost:${PORT}`).split(':');
    const vendorHost = `${name === 'localhost' ? '127.0.0.1' : 'localhost'}:${port}`;
    body = rel === 'index.html' ? localIndex(String(body), vendorHost) : toLocal(String(body), vendorHost);
  }

  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  res.end(body);
}).listen(PORT, () => {
  console.log(`Controles Nómina servido en http://localhost:${PORT} (desde ${ROOT})`);
});
