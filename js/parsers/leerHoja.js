// leerHoja.js — Lo que `sheet_to_json` no dice de una hoja y el analista tiene que saber.
/* global XLSX */

// El texto que muestra Excel, por si el archivo no lo trae ya escrito en la celda.
const EXCEL_ERRORS = {
  0x00: '#NULL!', 0x07: '#DIV/0!', 0x0F: '#VALUE!', 0x17: '#REF!',
  0x1D: '#NAME?', 0x24: '#NUM!',   0x2A: '#N/A',    0x2B: '#GETTING_DATA',
};

/**
 * Las celdas con error de Excel (un BUSCARV que no encontró, una fórmula rota).
 * `sheet_to_json` las devuelve vacías: sin esto, un importe perdido se lee igual
 * que una celda en blanco y nadie se entera.
 *
 * @param {object} ws hoja de SheetJS
 * @returns {{ row: number, col: number, value: string, ref: string }[]} `row` y `col` contados desde 1,
 *   como los ve el analista; `ref` es la celda con su letra ("C5").
 */
export function errorCells(ws) {
  // Se recorren sólo las celdas que existen: un Tabulado tiene millones de vacías.
  const out = [];
  for (const ref of Object.keys(ws || {})) {
    if (ref[0] === '!' || ws[ref]?.t !== 'e') continue;
    const { r, c } = XLSX.utils.decode_cell(ref);
    out.push({ row: r + 1, col: c + 1, value: ws[ref].w || EXCEL_ERRORS[ws[ref].v] || '#ERROR', ref });
  }
  return out.sort((a, b) => a.row - b.row || a.col - b.col);
}

/**
 * Las filas de la hoja ubicadas como las ve el analista: `rows[0][0]` es A1 aunque la tabla arranque
 * más abajo o más a la derecha. `sheet_to_json` a secas cuenta desde la primera celda usada, y con una
 * tabla que empieza en C2 la fila y la columna que se informan no son las del Excel.
 *
 * @param {object} ws hoja de SheetJS
 * @param {object} [options] las de `sheet_to_json`, más `errorTexts`: la celda con error de Excel trae
 *   su texto ("#N/D") en vez de venir vacía
 * @returns {any[][]}
 */
export function sheetRows(ws, { errorTexts = false, ...options } = {}) {
  if (!ws?.['!ref']) return [];
  const range = { s: { r: 0, c: 0 }, e: XLSX.utils.decode_range(ws['!ref']).e };
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: true, ...options, range });
  if (errorTexts) for (const e of errorCells(ws)) rows[e.row - 1][e.col - 1] = e.value;
  return rows;
}

/** La primera fila con algo escrito: las vacías de arriba, que `sheetRows` conserva, no cuentan como preámbulo. */
export const firstRowWithData = rows => Math.max(0, rows.findIndex(r => (r || []).some(c => c !== null && c !== undefined)));

/** La primera columna usada de la hoja, contada desde 0. */
export const firstColumn = ws => (ws?.['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s.c : 0);

/** ¿La hoja está oculta en el Excel? El analista no la ve si no la muestra a mano. */
export function isHiddenSheet(wb, name) {
  return (wb?.Workbook?.Sheets?.find(s => s?.name === name)?.Hidden ?? 0) > 0;
}

/** El nombre de la hoja como se nombra en un aviso, y si está oculta. */
const sheetLabel = (wb, name) => `«${name}»${isHiddenSheet(wb, name) ? ' (oculta)' : ''}`;

/**
 * Las hojas del libro que tienen una tabla: más de una fila con algo escrito.
 * Con más de una, el lector tiene que decir cuál leyó.
 *
 * @param {object} wb libro de SheetJS
 * @returns {string[]} nombres de hoja, en el orden del archivo
 */
export function sheetsWithData(wb) {
  return (wb?.SheetNames || []).filter(name => {
    const ws = wb.Sheets[name] || {};
    const rows = new Set();
    for (const ref of Object.keys(ws)) {
      if (ref[0] === '!' || String(ws[ref]?.v ?? '').trim() === '') continue;
      rows.add(ref.replace(/^[A-Z]+/, ''));
      if (rows.size > 1) return true;
    }
    return false;
  });
}

/**
 * El aviso de que el libro trae varias hojas con datos, o `null` si hay una sola.
 *
 * @param {object} wb
 * @param {string} sheetName la hoja que se leyó
 */
export function severalSheetsText(wb, sheetName) {
  const others = sheetsWithData(wb).filter(n => n !== sheetName);
  if (others.length === 0) return null;
  return `El archivo trae varias hojas con datos y se leyó sólo ${sheetLabel(wb, sheetName)}. `
    + `No se leyó: ${others.map(n => sheetLabel(wb, n)).join(', ')}. Si la que va es otra, dejala primera o sola y volvé a subirlo.`;
}

/**
 * Lo que hay que avisar de la hoja leída, para `parseMetadata.warnings`: si el libro trae otras
 * con datos, y si hay celdas con error de Excel (dónde, sin decir de quién).
 *
 * @param {object} wb
 * @param {string} [sheetName] la hoja que se leyó; por defecto, la primera
 * @returns {string[]}
 */
export function sheetWarnings(wb, sheetName = wb?.SheetNames?.[0]) {
  const errors = errorCells(wb?.Sheets?.[sheetName]);
  const n = errors.length;
  return [
    severalSheetsText(wb, sheetName),
    n > 0 && `El archivo trae ${n} ${n === 1 ? 'celda con error' : 'celdas con error'} de Excel `
      + `(${errors.slice(0, 3).map(e => `${e.ref} «${e.value}»`).join(', ')}${n > 3 ? ` y ${n - 3} más` : ''}): `
      + `${n === 1 ? 'quedó' : 'quedaron'} sin dato.`,
  ].filter(Boolean);
}
