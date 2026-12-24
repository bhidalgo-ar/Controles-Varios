// leerExcel.js — El único lugar que abre un Excel con SheetJS (`XLSX.read`).
//
// Existe porque el `.xls` que exporta Axton es HTML y no un Excel de verdad, y
// SheetJS lo lee mal sin ayuda. Si cada lector abre el archivo por su cuenta, cada
// uno repite el error por separado (GSMA, 10/12/2026: "no encontré la columna
// Legajo" con la columna a la vista). La regla vive en `tests/leerExcelUnico.test.js`:
// un `XLSX.read(` fuera de este archivo hace fallar el test. D-120.

// Ojo: cuatro lectores (`tabuladoControl`, `totalesConceptoParser`, `cuentasRedefinicionParser` y
// `saldoVacacionesParser`) ya tenían su propia rama para el HTML con `tabuladoHtml.js`, que
// convierte la tabla a filas con expresiones regulares. Siguen igual: sólo llegan a `leerLibro()`
// cuando el archivo NO es HTML. Los dos caminos conviven; unificarlos es una limpieza aparte.

/* global XLSX */

/**
 * Abre un Excel con SheetJS. **Todo lector de archivos entra por acá** (CLAUDE.md,
 * `tests/leerExcelUnico.test.js`), con un caso aparte: el `.xls` que exporta Axton
 * es a veces HTML —un `<span>` con el banner del reporte y una única `<table>`—
 * y a veces **sin** `<html>` ni `<body>`. SheetJS reconoce una página web por la
 * etiqueta `<html>` y, sin ella, la lee como texto plano: una hoja "Sheet1" donde
 * cada línea del HTML es una fila y "Legajo" queda pegado a las etiquetas, así que
 * el lector decía que no había columna Legajo (GSMA, 10/12/2026).
 *
 * Todo archivo HTML con tabla se lee con las celdas como texto (`raw: true`):
 * sin eso SheetJS interpreta "1.000,25" con coma de miles y sale 1,00025, y un
 * "007" sale 7, y como el TOTAL GENERAL se distorsiona igual el control cierra con
 * números coherentes y mal. El importe lo pasa a número `toNum()`, el legajo queda
 * crudo y la fecha dd/mm/aaaa la lee `aIso` como día/mes.
 *
 * Si además no trae `<html>`, se lo envuelve en `<html><body>` y el banner (empresa,
 * reporte, período) pasa a una primera fila de la tabla: es el preámbulo que en el
 * `.xlsx` ya viene como fila 1, y de ahí salen el período y el reporte. El resto de
 * los formatos (.xlsx, .xls binario, XML Spreadsheet 2003) se lee como siempre.
 *
 * @param {ArrayBuffer|Uint8Array} arrayBuffer
 * @param {object} [opciones] las de `XLSX.read` para el camino de siempre (el HTML las ignora)
 * @returns {object} el workbook de SheetJS
 */
export function leerLibro(arrayBuffer, opciones = { type: 'array' }) {
  if (typeof XLSX === 'undefined') {
    throw new Error('No se cargó la librería que lee los Excel (SheetJS). Revisá la conexión a internet, recargá la '
      + 'página y volvé a subir el archivo.');
  }
  const html = htmlDelArchivo(arrayBuffer);
  if (html !== null) return XLSX.read(html, { type: 'string', raw: true });
  return XLSX.read(arrayBuffer, opciones);
}

/** Los bytes como texto: UTF-8 si lo es de verdad, y si no Windows-1252 (el export de Axton no declara la codificación). */
function decodificar(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Un byte suelto como 0xE1 (á) no es UTF-8 válido: es lo que trae Axton.
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** El HTML listo para SheetJS si el archivo es una tabla web; si no, null. */
function htmlDelArchivo(arrayBuffer) {
  const bytes = ArrayBuffer.isView(arrayBuffer) ? arrayBuffer : new Uint8Array(arrayBuffer);
  let i = (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) ? 3 : 0; // BOM UTF-8
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0d || bytes[i] === 0x0a)) i++;
  if (bytes[i] !== 0x3c) return null; // 0x3c = "<": un .xls binario o un .xlsx (ZIP) no empieza así

  const texto = decodificar(bytes);
  // El XML Spreadsheet 2003 también empieza con "<" y trae una <Table>: no es HTML.
  if (/^\s*(﻿)?<\?xml/i.test(texto) || /<Workbook[\s>]/.test(texto)) return null;
  const inicioTabla = texto.search(/<table[\s>]/);
  if (inicioTabla < 0) return null;
  if (/<html[\s>]/i.test(texto) || /<!doctype/i.test(texto)) return texto;

  const banner = texto.slice(0, inicioTabla)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ').trim();
  const tabla = texto.slice(inicioTabla);
  const finApertura = tabla.indexOf('>') + 1;
  const filaBanner = banner ? `<tr><td>${banner.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</td></tr>` : '';
  return `<html><body>${tabla.slice(0, finApertura)}${filaBanner}${tabla.slice(finApertura)}</body></html>`;
}
