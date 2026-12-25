// popVariacParser.js — Parser del reporte de variaciones que exporta Axton
//
// Es el archivo CONTRA el que se controla lo que genera el control de Variación
// entre quincenas (`js/controls/popVariaciones.js`): mismo período, armado por
// Axton. No se cruza contra el Tabulado — se cruza contra el reporte generado.
//
// Formato (.xlsx real):
//   fila 1  encabezados
//   fila 2+ datos, una fila por legajo
//   puede cerrar con una fila vacía
//
// **Las 14 columnas se resuelven por POSICIÓN**, no por nombre, y es a propósito:
// dos pares de columnas pueden tener encabezados que no identifican nada — los dos
// períodos vienen como una fecha suelta (el mismo serial en las dos cuando la
// comparación es dentro del mismo mes) y las dos de Puesto se llaman igual
// ("Puesto 07/2026"). Además el archivo real trae "% Varicación", con el typo:
// buscar por nombre ahí es más frágil que contar columnas.
//
//   0 Legajo · 1 Apellido y Nombre · 2 valor hora quincena ACTUAL
//   3 valor hora quincena ANTERIOR · 4 MOD · 5 Variación · 6 % Varicación
//   7 MOD CBU · 8 Puesto actual · 9 Puesto anterior · 10 MOD Puesto
//   11 Alta · 12 Baja · 13 Neto (o "Netos")
//
// En los dos pares Axton escribe primero el período actual: comprobado con los reportes de octubre y
// noviembre 2026, el valor hora contra los Tabulados y el puesto por el mes de su encabezado. Si los
// encabezados dicen otra cosa, mandan ellos (`colsDelPar`).
//
/* global XLSX */
import { leerLibro } from '../utils/leerExcel.js';
import { amountReader, unreadableText } from './importesIlegibles.js';
import { esTextoDeTotal, pareceLegajo, textoFilasSinLeer } from './filasPorTitulo.js';
import { severalSheetsText } from './leerHoja.js';
export { detectHeaders } from './nominaMaestra.js';

const COLS = 14;

/**
 * Parsea el reporte de variaciones de Axton.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 * @throws {Error} con mensaje en español si el archivo no tiene la forma esperada
 */
export function parseVariacAxton(arrayBuffer) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  const sheet    = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('El archivo no tiene hojas.');

  const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
  if (rawRows.length < 2) throw new Error('El reporte de variaciones de Axton está vacío.');

  const headers = (rawRows[0] || []).map(norm);
  if (!/^legajo$/i.test(headers[0] || '')) {
    throw new Error(
      'La primera columna del archivo no es "Legajo": no parece el reporte de variaciones de Axton. '
      + `Encabezado encontrado: "${headers[0] || '(vacío)'}".`
    );
  }
  // El mismo reporte bajado sin la columna Neto: se lee igual y el Neto no se compara.
  const sinNeto = headers.length === COLS - 1 && hdrKey(headers[COLS - 2]) === 'baja';
  if (headers.length < COLS && !sinNeto) {
    throw new Error(
      `El reporte de variaciones de Axton trae ${headers.length} columnas y se esperaban ${COLS} `
      + '(Legajo, Apellido y Nombre, los dos períodos, MOD, Variación, %, MOD CBU, los dos Puestos, '
      + 'MOD Puesto, Alta, Baja y Neto).'
    );
  }

  const avisos = [];
  // Las columnas se leen por posición, pero las 4 que SÍ tienen un encabezado
  // estable se verifican: si el layout cambió, sale como aviso en vez de
  // comparar campos corridos en silencio.
  const esperados = { 4: 'MOD', 7: 'MOD CBU', 10: 'MOD Puesto', 11: 'Alta', 12: 'Baja', 13: 'Neto' };
  if (sinNeto) delete esperados[13];
  for (const [i, esperado] of Object.entries(esperados)) {
    const real = headers[i] || '(vacío)';
    if (hdrKey(real).replace(/^netos$/, 'neto') !== hdrKey(esperado)) {
      avisos.push(`La columna ${Number(i) + 1} del reporte de Axton dice "${real}" y se esperaba "${esperado}": `
        + 'revisá que el archivo tenga el layout de siempre.');
    }
  }

  const vh     = colsDelPar(rawRows[0], 2);
  const puesto = colsDelPar(rawRows[0], 8);
  if (sinNeto) avisos.push('El reporte de Axton no trae la columna Neto: el Neto no se compara.');
  if (vh.actual > vh.anterior) {
    avisos.push('El reporte de Axton trae los dos períodos al revés que siempre (primero el anterior): el valor hora se toma por el mes del encabezado, '
      + 'pero el Neto puede ser el de la quincena anterior. Si no coincide, volvé a bajarlo con los períodos en orden.');
  }

  const parsedRows = [];
  const ilegibles  = [];
  const sinLeer    = [];
  const leerImporte = amountReader(sheet);
  const { r: fila0, c: col0 } = XLSX.utils.decode_range(sheet['!ref']).s;
  for (let i = 1; i < rawRows.length; i++) {
    const raw = rawRows[i];
    if (!raw) continue;
    const importe = c => leerImporte(raw[c], fila0 + i + 1, col0 + c + 1, ilegibles);
    const legajo = norm(raw[0]);
    if (legajo === '') continue;                 // la fila vacía del cierre
    if (!pareceLegajo(legajo)) {                 // cualquier fila de leyenda
      if (!esTextoDeTotal(legajo)) sinLeer.push(fila0 + i + 1);
      continue;
    }
    parsedRows.push({
      legajo,
      apellido_nombre: norm(raw[1]),
      vh_anterior:     importe(vh.anterior),
      vh_actual:       importe(vh.actual),
      mod:             flag(raw[4]),
      variacion:       importe(5),
      pct_variacion:   importe(6),
      mod_cbu:         flag(raw[7]),
      puesto_anterior: norm(raw[puesto.anterior]),
      puesto_actual:   norm(raw[puesto.actual]),
      mod_puesto:      flag(raw[10]),
      alta:            flag(raw[11]),
      baja:            flag(raw[12]),
      ...(sinNeto ? {} : { neto: importe(13) }),
    });
  }

  if (parsedRows.length === 0) {
    throw new Error('El reporte de variaciones de Axton no tiene filas con legajo.');
  }

  if (ilegibles.length) avisos.push(`El reporte de Axton trae ${unreadableText(ilegibles)}: quedaron sin dato.`);
  if (sinLeer.length) avisos.push(textoFilasSinLeer(sinLeer));
  const variasHojas = severalSheetsText(workbook, workbook.SheetNames[0]);
  if (variasHojas) avisos.push(variasHojas);

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      // Los dos encabezados de período, tal como los escribió Axton. Se
      // informan, no se usan para decidir nada: el período de la comparación
      // sale de los Tabulados.
      periodoAnterior: fmtHeaderPeriod(rawRows[0][vh.anterior]),
      periodoActual:   fmtHeaderPeriod(rawRows[0][vh.actual]),
      avisos,
      ...(avisos.length ? { warnings: avisos } : {}),
      parsedAt: new Date().toISOString(),
    },
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Los S/N del reporte de Axton. El guión (`-`) es "no corresponde" y viaja como
 * `null`, no como `'N'`: son dos respuestas distintas y el control las compara
 * distinto.
 */
function flag(v) {
  const s = norm(v).toUpperCase();
  if (s === '' || s === '-') return null;
  return s;
}

function norm(v) {
  return v == null ? '' : String(v).replace(/\u00a0/g, ' ').trim();
}

function hdrKey(v) {
  return norm(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Qué columna de un par es la actual y cuál la anterior. Con meses distintos lo dice el encabezado; cuando los dos
 * dicen el mismo mes (dos quincenas) o no se leen, vale el orden de Axton: primero la actual.
 */
function colsDelPar(encabezados, c) {
  const mes = (v) => {
    const m = /(\d{1,2})\/(\d{4})/.exec(fmtHeaderPeriod(v) || '');
    return m ? Number(m[2]) * 100 + Number(m[1]) : null;
  };
  const primero = mes(encabezados[c]), segundo = mes(encabezados[c + 1]);
  return primero !== null && segundo !== null && primero < segundo
    ? { actual: c + 1, anterior: c }
    : { actual: c, anterior: c + 1 };
}

/** El encabezado de período de Axton llega como serial de Excel: 46204 → '07/2026'. */
function fmtHeaderPeriod(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(v);
  if (isNaN(n) || n <= 1 || n >= 100000) return String(v).trim();
  const d = new Date(Math.round((n - 25569) * 86400 * 1000));
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
}
