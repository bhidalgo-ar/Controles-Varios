// reporteOxbowParser.js — El CSV del reporte mensual de Copetro a Oxbow.
//
// Es el archivo que el analista sube al portal de Oxbow: 20 columnas fijas
// (`OXBOW_COLS`), una fila por legajo × concepto × período. **No es un Excel**:
// no pasa por `leerLibro()` (D-120), se lee como texto con un parser propio que
// deja todo como string — así no se pierden los ceros a la izquierda de los
// legajos ni de los códigos, que es justamente algo que el control revisa.
//
// Lo que este parser resuelve, tal como lo hacía el "Validador Reporte Oxbow"
// (el HTML suelto que usaba el analista de Copetro hasta este control):
//   - la codificación: si decodifica como UTF-8 sin romperse, es UTF-8; si no,
//     se lee como Windows-1252 («ANSI») y el control lo informa como error;
//   - el separador: `;` o `,`, el que más columnas arme en el encabezado;
//   - las filas envueltas: Meta4 puede sacar el CSV con cada línea entera entre
//     comillas, como si fuera un solo dato. Si viene así, se desenvuelve antes
//     de separar columnas (si no, el archivo parece tener una sola columna).
//
// Lo que NO hace: decidir si el archivo está bien. Eso es del control
// (js/controls/reporteOxbow.js), que con la metadata de acá (encabezados,
// codificación, separador, si venía envuelto) arma los hallazgos de formato.
// Acá sólo se corta cuando no hay con qué seguir: un archivo vacío, uno que no
// es el reporte Oxbow, o uno sin las columnas «Debit Amount» y «Party».

import { toNum } from '../utils/currency.js';

/** Las 20 columnas del layout de Oxbow, en orden. */
export const OXBOW_COLS = [
  'Celergo Payroll Name', 'Currency ID EDA', 'Payroll Pay Period', 'Pay Date GO_IG', 'LE', 'LOB', 'LOC', 'DEPT',
  'CoGS_or_SGA', 'Pay Element Description', 'Element Display', 'Debit Account', 'Credit Account', 'Debit Amount',
  'Credit Amount', 'EEID', 'EE NAME', 'MONTHLY GROSS', 'YTD GROSS', 'Party',
];

/** Sin estas dos no hay cierre posible: no se puede armar ningún grupo. */
export const OXBOW_COLS_IMPRESCINDIBLES = ['Debit Amount', 'Party'];

// Una fila envuelta es la que empieza y termina con comillas y no trae `","`
// adentro (si lo trae, son campos entre comillas comunes). Se desenvuelve sólo
// si lo está casi todo el archivo: con algunas pocas, son filas con un campo
// entre comillas y no el formato de Meta4.
const PROPORCION_ENVUELTAS = 0.9;

/**
 * Bytes → texto. UTF-8 si decodifica sin romperse; si no, Windows-1252.
 * @param {ArrayBuffer|Uint8Array} arrayBuffer
 * @returns {{ texto: string, encoding: 'UTF-8'|'ANSI' }}
 */
export function decodeOxbowCsv(arrayBuffer) {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  let texto;
  let encoding;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    encoding = 'UTF-8';
  } catch {
    texto = new TextDecoder('windows-1252').decode(bytes);
    encoding = 'ANSI';
  }
  if (texto.charCodeAt(0) === 0xFEFF) texto = texto.slice(1);
  return { texto, encoding };
}

/**
 * Meta4 puede sacar el CSV con cada fila entera metida entre comillas. Si viene
 * así, se le sacan esas comillas (y las comillas dobladas de adentro vuelven a
 * ser simples) antes de separar por columnas.
 * @param {string} texto
 * @returns {{ texto: string, desenvuelto: boolean }}
 */
export function desenvolverFilas(texto) {
  const lineas = texto.split('\n');
  let conComillas = 0;
  let total = 0;
  for (const cruda of lineas) {
    const l = cruda.replace(/\r$/, '');
    if (!l.trim()) continue;
    total++;
    if (l.charAt(0) === '"' && l.charAt(l.length - 1) === '"' && l.indexOf('","') < 0) conComillas++;
  }
  if (!total || conComillas / total < PROPORCION_ENVUELTAS) return { texto, desenvuelto: false };
  const out = lineas.map(cruda => {
    const cr = /\r$/.test(cruda);
    let l = cruda.replace(/\r$/, '');
    if (l.length >= 2 && l.charAt(0) === '"' && l.charAt(l.length - 1) === '"') l = l.slice(1, -1).replace(/""/g, '"');
    return l + (cr ? '\r' : '');
  });
  return { texto: out.join('\n'), desenvuelto: true };
}

/** `;` si el encabezado se parte en más columnas con `;` que con `,`; si no, `,`. */
export function detectarSeparador(texto) {
  const primera = texto.split('\n')[0] || '';
  return primera.split(';').length > primera.split(',').length ? ';' : ',';
}

/**
 * CSV → matriz de strings. Respeta campos entre comillas (con separadores y
 * comillas dobladas adentro) y no convierte nada a número.
 * @param {string} texto
 * @param {string} sep
 * @returns {string[][]}
 */
export function parseCsvText(texto, sep) {
  const out = [];
  let fila = [];
  let campo = '';
  let dentroDeComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentroDeComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else dentroDeComillas = false;
      } else campo += c;
    } else if (c === '"') dentroDeComillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); out.push(fila); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); out.push(fila); }
  return out;
}

/** El archivo entero leído: matriz cruda + cómo vino. */
function leerCsv(arrayBuffer) {
  const { texto: decodificado, encoding } = decodeOxbowCsv(arrayBuffer);
  const { texto, desenvuelto } = desenvolverFilas(decodificado);
  const separator = detectarSeparador(texto);
  const raw = parseCsvText(texto, separator);
  return { raw, encoding, separator, envuelto: desenvuelto };
}

const filaConDato = (f) => f.some(v => String(v).trim() !== '');

/**
 * Lo que muestra la vista previa de la zona de drop: el encabezado y las tres
 * primeras filas, tal cual se leyeron.
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ headers: string[], preview: string[][] }}
 */
export function detectHeadersReporteOxbow(arrayBuffer) {
  const { raw } = leerCsv(arrayBuffer);
  if (!raw.length) throw new Error('El archivo está vacío.');
  const headers = raw[0].map(h => String(h).trim());
  const preview = raw.slice(1).filter(filaConDato).slice(0, 3);
  return { headers, preview };
}

/**
 * Lee el reporte. Cada fila sale como objeto con las columnas del layout que
 * el archivo trae (por nombre de encabezado), los valores como texto crudo, y
 * `_fila`: el número de fila del archivo, contando el encabezado como 1 — el
 * mismo número que ve el analista si lo abre en Excel.
 *
 * Corta con un error que dice qué se esperaba y qué se encontró cuando el
 * archivo no es el reporte Oxbow o no trae «Debit Amount» y «Party».
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 */
export function parseReporteOxbow(arrayBuffer) {
  const { raw, encoding, separator, envuelto } = leerCsv(arrayBuffer);
  if (!raw.length || !filaConDato(raw[0])) throw new Error('El archivo está vacío.');

  const headers = raw[0].map(h => String(h).trim());
  if (!headers.length || headers[0].indexOf('Celergo') < 0) {
    throw new Error('El archivo no parece el reporte Oxbow: la primera columna debería ser «Celergo Payroll Name»'
      + ` y dice «${headers[0] || '(vacía)'}».`);
  }

  const faltantes = OXBOW_COLS.filter(c => !headers.includes(c));
  if (OXBOW_COLS_IMPRESCINDIBLES.some(c => faltantes.includes(c))) {
    throw new Error('Sin las columnas «Debit Amount» y «Party» no se puede controlar el reporte. El archivo se leyó con '
      + `${headers.length} columna${headers.length === 1 ? '' : 's'}`
      + (headers.length <= 2
        ? ': parece que las filas no se están separando bien. Revisá que el CSV use «;» o «,» como separador.'
        : `. Las que se encontraron son: ${headers.slice(0, 6).join(', ')}…`));
  }

  const ix = Object.fromEntries(OXBOW_COLS.map(c => [c, headers.indexOf(c)]));
  const parsedRows = [];
  for (let r = 1; r < raw.length; r++) {
    const f = raw[r];
    if (!filaConDato(f)) continue;
    const row = { _fila: r + 1 };
    for (const c of OXBOW_COLS) {
      if (ix[c] >= 0) row[c] = f[ix[c]] ?? '';
    }
    parsedRows.push(row);
  }

  const legajos = new Set(parsedRows.map(r => String(r.EEID ?? '').trim()).filter(Boolean));
  const periodos = new Set(parsedRows.map(r => String(r['Payroll Pay Period'] ?? '').trim()));

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      uniqueLegajos: legajos.size,
      periodos: periodos.size,
      headers,
      columnCount: headers.length,
      faltantes,
      encoding,
      separator,
      envuelto,
    },
  };
}

/**
 * Un importe del CSV, o `null` si la celda está vacía o no es un número.
 * Oxbow los lleva con punto decimal y sin miles ("1850.00", "-12500.50"), y
 * ese formato se lee derecho: `toNum` leería "1.850" como mil ochocientos
 * cincuenta. Cualquier otra forma cae a `toNum`.
 * @param {string} v
 * @returns {number|null}
 */
export function importeCsvOxbow(v) {
  const s = String(v ?? '').trim();
  if (s === '') return null;
  if (/^[-+]?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  return toNum(s);
}
