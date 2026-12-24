// leerExcelUnico.test.js — La regla de D-120: todo Excel se abre por `leerLibro()`
// (js/utils/leerExcel.js), nunca con `XLSX.read` suelto.
//
// El `.xls` que exporta Axton es HTML sin <html>, y SheetJS lo lee mal si nadie lo
// ayuda (texto plano, o importes con la coma de miles cambiada). Si un lector nuevo
// llama a `XLSX.read` por su cuenta, vuelve a tener ese error sin que nada lo avise:
// este test lo frena. Datos inventados.

import * as XLSXmod from 'xlsx';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
globalThis.XLSX = XLSXmod;

const { leerLibro } = await import('./js/utils/leerExcel.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else     { console.error('✗', desc); fail++; }
}

// ── 1. Nadie abre un Excel por su cuenta ─────────────────────────────────────
function archivosJs(dir) {
  return readdirSync(dir).flatMap(n => {
    const ruta = join(dir, n);
    return statSync(ruta).isDirectory() ? archivosJs(ruta) : (ruta.endsWith('.js') ? [ruta] : []);
  });
}
const PERMITIDO = join('js', 'utils', 'leerExcel.js');
const sueltos = archivosJs('js')
  .filter(f => f !== PERMITIDO)
  .filter(f => /\bXLSX\s*\.\s*(read|readFile)\s*\(/.test(readFileSync(f, 'utf8')));
assert(`ningún archivo de js/ llama a XLSX.read por su cuenta${sueltos.length ? ' (' + sueltos.join(', ') + ')' : ''}`, sueltos.length === 0);

// Lo mismo con la librería guardada en otra variable (`const X = globalThis.XLSX; X.read(…)`): así se había colado un
// lector que tomaba "1.000,00" como 1. Se busca toda llamada `algo.read(…, { type: … })` y todo `.read` sobre un alias.
// `CFB.read` queda afuera: abre el ZIP del F.572 de ARCA, no un Excel.
function abreExcelConAlias(codigo) {
  const alias = [...codigo.matchAll(/\b([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?(?:(?:globalThis|window|self)\s*\??\.\s*)?XLSX\b(?!\s*\??\.)/g)].map(m => m[1]).filter(n => n !== 'XLSX');
  if (/\{[^{}]*\bread(File)?\b[^{}]*\}\s*=\s*(?:(?:globalThis|window|self)\s*\??\.\s*)?XLSX\b/.test(codigo)) return true;
  return [...codigo.matchAll(/\b([A-Za-z_$][\w$]*)\s*\??\.\s*(?:read|readFile)\s*\(([^;]{0,200})/g)]
    .some(([, quien, resto]) => quien !== 'CFB' && (quien === 'XLSX' || alias.includes(quien) || /\btype\s*:\s*['"](array|binary|buffer|base64|string)['"]/.test(resto)));
}
const disfrazados = archivosJs('js').filter(f => f !== PERMITIDO).filter(f => abreExcelConAlias(readFileSync(f, 'utf8')));
assert(`ni con otro nombre de variable${disfrazados.length ? ' (' + disfrazados.join(', ') + ')' : ''}`, disfrazados.length === 0);
assert('el chequeo ve las formas de esquivarlo', ["const X = globalThis.XLSX;\nconst wb = X.read(bytes, { type: 'array' });", "const { read } = XLSX; read(b);", "globalThis.XLSX.read(b)", "lib.read(b, { type: 'array' })"].every(abreExcelConAlias));
assert('…y no se confunde con otras lecturas', !["CFB.read(data, { type: 'array' })", "const { value } = await reader.read();", "const aoa = XLSX.utils.sheet_to_json(ws)"].some(abreExcelConAlias));

// ── 2. El lector común hace lo que dice ──────────────────────────────────────
const bytesDe = (texto) => Uint8Array.from(texto, c => c.charCodeAt(0) & 0xff).buffer;
const tabla = "<table><tr><th>Legajo</th><th>Importe</th></tr><tr><td>007</td><td>1.000,25</td></tr></table>";
const filas = (wb) => XLSXmod.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });

const sinHtml = filas(leerLibro(bytesDe("<span>EA: Banfield SA | Reporte: Resumen de Liquidacion</span>\r\n" + tabla)));
assert('HTML sin <html>: se lee como tabla, con el banner en la fila 1', sinHtml[1]?.[0] === 'Legajo' && /Resumen de Liquidacion/.test(sinHtml[0]?.[0] ?? ''));
assert('…y las celdas quedan como texto: 007 y 1.000,25 tal cual', sinHtml[2]?.[0] === '007' && sinHtml[2]?.[1] === '1.000,25');

const conHtml = filas(leerLibro(bytesDe(`<html><body>${tabla}</body></html>`)));
assert('HTML con <html>: también como texto (SheetJS leería 1.000,25 como 1,00025)', conHtml[1]?.[0] === '007' && conHtml[1]?.[1] === '1.000,25');

const wb = XLSXmod.utils.book_new();
XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet([['Legajo', 'Importe'], ['007', 1000.25]]), 'Hoja1');
const xlsx = XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' });
const normal = filas(leerLibro(xlsx, { type: 'array', cellDates: false }));
assert('un .xlsx de verdad se lee como siempre: el importe sigue siendo número', normal[1]?.[0] === '007' && normal[1]?.[1] === 1000.25);

const bytesTipados = new Uint8Array(xlsx);
assert('acepta también un Uint8Array', filas(leerLibro(bytesTipados, { type: 'array' }))[1]?.[1] === 1000.25);

// ── 3. Sin la librería, el analista lee qué pasó ─────────────────────────────
delete globalThis.XLSX;
let sinLibreria = '';
try { leerLibro(xlsx); } catch (e) { sinLibreria = e.message; }
globalThis.XLSX = XLSXmod;
assert('si SheetJS no cargó, el error dice qué pasó y qué hacer', /No se cargó la librería que lee los Excel/.test(sinLibreria) && /recargá la página/.test(sinLibreria));

console.log(`\n${ok} OK, ${fail} FAIL`);
if (fail > 0) process.exit(1);
