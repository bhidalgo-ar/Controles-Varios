// nominaMaestra.js — Lee un Excel de Nómina Maestra y lo convierte a lista de objetos
//
// Formato esperado: TABULADO HORIZONTAL
//   Fila 1: encabezados (Legajo, Apellido, Nombre, 100, 105, 200, ...)
//   Filas 2+: una fila por empleado, con su importe en cada columna de concepto
//
// También sirve para el "Resumen Tabulado Horizontal" que tiene el mismo formato.
//
/* global XLSX */
import { redondear } from '../utils/currency.js';
import { leerLibro } from '../utils/leerExcel.js';
import { amountReader, unreadableText } from './importesIlegibles.js';
import { esTextoDeTotal } from './filasPorTitulo.js';
import { severalSheetsText } from './leerHoja.js';

/**
 * Lee los encabezados de un Excel sin parsearlo completo.
 * Útil para mostrarle al usuario las columnas disponibles antes de mapear.
 *
 * @returns {{ headers: string[], preview: any[][] }}
 */
export function detectHeaders(arrayBuffer) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
  const headers = (rawRows[0] || []).map(h => (h !== null ? String(h).trim() : ''));
  const preview = rawRows.slice(1, 4); // primeras 3 filas de datos para mostrar como ejemplo
  return { headers, preview };
}

/**
 * Parsea un Excel de Nómina Maestra con el mapeo ya definido.
 *
 * @param {ArrayBuffer} arrayBuffer - Contenido del archivo
 * @param {object} mapping - { legajoColumn, apellidoColumn?, nombreColumn?, conceptColumnsStartAt }
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 */
export function parseNominaMaestra(arrayBuffer, mapping) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  if (rawRows.length < 2) throw new Error('El archivo está vacío o no tiene filas de datos.');

  const headers = (rawRows[0] || []).map(h => (h !== null ? String(h).trim() : ''));
  const dataRows = rawRows.slice(1);

  const legajoIdx          = findColIdx(headers, mapping.legajoColumn);
  const apellidoIdx        = mapping.apellidoColumn        ? findColIdx(headers, mapping.apellidoColumn)        : -1;
  const nombreIdx          = mapping.nombreColumn          ? findColIdx(headers, mapping.nombreColumn)          : -1;
  const nombreCompletoIdx  = mapping.nombreApellidoColumn  ? findColIdx(headers, mapping.nombreApellidoColumn)  : -1;
  const conceptStartIdx    = findColIdx(headers, mapping.conceptColumnsStartAt);

  if (legajoIdx === -1)       throw new Error(`No se encontró la columna de legajo: "${mapping.legajoColumn}".`);
  if (conceptStartIdx === -1) throw new Error(`No se encontró la columna de inicio de conceptos: "${mapping.conceptColumnsStartAt}".`);

  // Los conceptos son las columnas con título desde ésa en adelante, cada una con su posición: sacar una sin
  // título de la lista sin guardar dónde estaba correría los importes de todas las que siguen.
  const conceptCols = headers.map((code, idx) => ({ code, idx })).filter(c => c.idx >= conceptStartIdx && c.code !== '');
  const conceptHeaders = [...new Set(conceptCols.map(c => c.code))];
  const repetidos = conceptHeaders.filter(code => conceptCols.filter(c => c.code === code).length > 1);

  const parsedRows = [];
  const warnings = [severalSheetsText(workbook, workbook.SheetNames[0])].filter(Boolean);
  if (repetidos.length) {
    warnings.push(`El archivo trae más de una columna con el mismo título (${repetidos.slice(0, 5).map(t => `«${t}»`).join(', ')}`
      + `${repetidos.length > 5 ? ` y ${repetidos.length - 5} más` : ''}): sus importes se sumaron.`);
  }
  const leerImporte = amountReader(sheet);
  const { r: fila0, c: col0 } = XLSX.utils.decode_range(sheet['!ref']).s;
  const ilegibles = [];
  let skippedRows = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    const rawLegajo = row[legajoIdx];

    // Filas sin legajo se omiten (pueden ser totales, filas vacías, etc.)
    if (rawLegajo === null || rawLegajo === undefined || String(rawLegajo).trim() === '') {
      skippedRows++;
      continue;
    }
    if (esTextoDeTotal(rawLegajo)) continue;

    const entry = { legajo: String(rawLegajo).trim() };

    if (nombreCompletoIdx >= 0 && row[nombreCompletoIdx] != null) {
      // Nombre y apellido en una sola columna → lo guardamos en apellido para que se muestre solo
      entry.apellido = String(row[nombreCompletoIdx]).trim();
    } else {
      if (apellidoIdx >= 0 && row[apellidoIdx] != null) entry.apellido = String(row[apellidoIdx]).trim();
      if (nombreIdx   >= 0 && row[nombreIdx]   != null) entry.nombre   = String(row[nombreIdx]).trim();
    }

    // `null` es "no hay importe" y no es 0: la columna repetida suma sobre lo que haya.
    for (const { code, idx } of conceptCols) {
      const importe = leerImporte(row[idx], fila0 + i + 2, col0 + idx + 1, ilegibles);
      entry[code] = importe === null ? (entry[code] ?? null) : redondear((entry[code] ?? 0) + importe);
    }

    parsedRows.push(entry);
  }

  if (ilegibles.length) warnings.push(`El archivo trae ${unreadableText(ilegibles)}: quedaron sin dato.`);
  if (skippedRows > 0) warnings.push(`Se saltaron ${skippedRows} fila(s) con legajo vacío.`);

  const uniqueLegajos = new Set(parsedRows.map(r => r.legajo)).size;

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      uniqueLegajos,
      detectedConcepts: conceptHeaders,
      parsedAt: new Date().toISOString(),
      warnings,
    },
  };
}

/** Busca el índice de una columna por nombre (exacto primero, luego sin distinción de mayúsculas) */
function findColIdx(headers, columnName) {
  if (!columnName) return -1;
  let idx = headers.indexOf(columnName);
  if (idx >= 0) return idx;
  const lower = columnName.toLowerCase();
  return headers.findIndex(h => h.toLowerCase() === lower);
}
