// acumuladoresParser.js — Parser del export `repacumuladores` de Axton
//
// Formato esperado (fijo — igual en todas las cuentas de Axton):
//   Fila 1: encabezados. Fila 2+: datos. Una fila por legajo × acumulador
//   (columna `Operacion` = 'SUMA') o por legajo × acumulador × liquidación
//   (columna `Operacion` vacía, valores del mes propio del archivo).
//
// El parser no interpreta nada: sólo normaliza nombres de columna y tipos. Qué
// es "SUMA" vs "mes", cómo se consolida por legajo y cómo se arma el SAC
// teórico es lógica del control — ver js/controls/acumuladoresGanancias.js y
// specs/control-acumuladores-ganancias.md.
//
/* global XLSX */
import { leerLibro } from '../utils/leerExcel.js';
import { toNum } from '../utils/currency.js';
import { amountReader, unreadableText } from './importesIlegibles.js';
import { severalSheetsText } from './leerHoja.js';
import { esPaginaWebSinDatos, ERROR_XLS_WEB_AXTON } from './gtnGsmaParser.js';

// Espacio duro (algunas celdas del export lo traen en vez de un espacio normal).
const NBSP = String.fromCharCode(160);

// Columna → alias aceptados. El primero es el nombre canónico del export.
const COLUMNS = {
  legajo:         ['Legajo', 'Nro Legajo', 'Nro. Legajo'],
  apellidoNombre: ['Apellido y Nombre', 'Apellido Y Nombre', 'Empleado'],
  cuil:           ['CUIL', 'CUIT'],
  ingreso:        ['Ingreso', 'Fecha Ingreso', 'Fecha de Ingreso'],
  egreso:         ['Egreso', 'Fecha Egreso', 'Fecha de Egreso'],
  nro:            ['Nro', 'Nro.', 'Numero'],
  acumulador:     ['Acumulador'],
  operacion:      ['Operacion'],
  valor:          ['Valor'],
  empresa:        ['Empresa'],
};

// Sin estas columnas el reporte no se puede armar.
const REQUIRED = ['legajo', 'nro', 'valor'];

// El .xls de Axton puede traer el banner del reporte arriba de los títulos.
const MAX_HEADER_ROW = 10;

/**
 * Parsea el export de Acumuladores (repacumuladores) de Axton.
 *
 * Un valor que no se puede leer queda en `null` y la fila lleva `unreadable` con la celda: el
 * control no calcula con él ni lo pasa como cero.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 * @throws {Error} con mensaje en español si el archivo está vacío o le faltan columnas
 */
export function parseAcumuladores(arrayBuffer) {
  const { workbook, sheetName, sheet, rawRows, headerRow } = leerCrudo(arrayBuffer);
  if (rawRows.length === 0) throw new Error('La hoja de Acumuladores esta vacia.');
  const headers = headersOf(rawRows[headerRow]);
  const colIdx  = resolveColumns(headers);

  const missing = REQUIRED.filter(field => colIdx[field] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `Faltan columnas obligatorias en el archivo de Acumuladores: `
      + `${missing.map(k => COLUMNS[k][0]).join(', ')}. `
      + `Encabezados encontrados: ${headers.filter(Boolean).join(', ')}`
    );
  }

  const parsedRows = [];
  const readAmount = amountReader(sheet);
  const origin = XLSX.utils.decode_range(sheet['!ref']).s;
  const allUnreadable = [];

  for (let i = headerRow + 1; i < rawRows.length; i++) {
    const raw = rawRows[i];
    if (!raw) continue;
    const cell = field => (colIdx[field] === undefined ? null : raw[colIdx[field]]);

    // Sin legajo valido no es una fila de datos.
    const legajo = norm(cell('legajo'));
    if (!legajo || !/\d/.test(legajo)) continue;

    // Sin codigo de acumulador no se puede matchear la fila a ningun concepto.
    const nro = toNum(cell('nro'));
    if (nro === null) continue;

    const unreadable = [];
    const valor = readAmount(cell('valor'), origin.r + i + 1, origin.c + colIdx.valor + 1, unreadable);
    allUnreadable.push(...unreadable);

    parsedRows.push({
      legajo,
      apellido_nombre: norm(cell('apellidoNombre')),
      cuil:            norm(cell('cuil')),
      ingreso:         toIsoDate(cell('ingreso')),
      egreso:          toIsoDate(cell('egreso')),
      nro,
      acumulador:      norm(cell('acumulador')),
      operacion:       normOperacion(cell('operacion')),
      valor,
      empresa:         norm(cell('empresa')),
      ...(unreadable.length ? { unreadable } : {}),
    });
  }

  if (parsedRows.length === 0) {
    throw new Error('El archivo de Acumuladores no tiene filas con legajo y codigo de acumulador.');
  }

  const warnings = [
    severalSheetsText(workbook, sheetName),
    allUnreadable.length > 0 && `El crudo trae ${unreadableText(allUnreadable)}.`,
  ].filter(Boolean);

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      parsedAt:  new Date().toISOString(),
      ...(warnings.length ? { warnings } : {}),
    },
  };
}

/** Encabezados y muestra para la pantalla de confirmación, de la misma hoja que lee el parser. */
export function detectHeaders(arrayBuffer) {
  const { rawRows, headerRow } = leerCrudo(arrayBuffer);
  return { headers: headersOf(rawRows[headerRow]), preview: rawRows.slice(headerRow + 1, headerRow + 4) };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const headersOf = row => (row || []).map(h => (h !== null ? String(h).trim() : ''));

/**
 * La hoja del crudo y su fila de títulos. Los equipos suelen guardar adelante una tabla dinámica o una hoja vacía: se
 * lee la primera hoja que tenga Legajo, Nro y Valor. Si ninguna los tiene, la primera, para decir qué encabezados trae.
 */
function leerCrudo(arrayBuffer) {
  if (esPaginaWebSinDatos(arrayBuffer)) throw new Error(ERROR_XLS_WEB_AXTON);
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  if (!workbook.SheetNames.length) throw new Error('El archivo no tiene hojas.');
  const esTitulo = row => {
    const idx = resolveColumns(headersOf(row));
    return REQUIRED.every(field => idx[field] !== undefined);
  };
  const leer = sheetName => {
    const sheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
    return { workbook, sheetName, sheet, rawRows, headerRow: rawRows.slice(0, MAX_HEADER_ROW).findIndex(esTitulo) };
  };
  for (const sheetName of workbook.SheetNames) {
    const hoja = leer(sheetName);
    if (hoja.headerRow >= 0) return hoja;
  }
  return { ...leer(workbook.SheetNames[0]), headerRow: 0 };
}

function resolveColumns(headers) {
  const idx = {};
  headers.forEach((h, i) => {
    const k = hdrKey(h);
    if (!k) return;
    for (const [field, aliases] of Object.entries(COLUMNS)) {
      if (idx[field] !== undefined) continue;
      if (aliases.some(a => hdrKey(a) === k)) idx[field] = i;
    }
  });
  return idx;
}

// Clave de comparacion de encabezados: sin acentos, sin espacios duros, minuscula.
function hdrKey(v) {
  return stripDiacritics(String(v ?? '').split(NBSP).join(' '))
    .trim().toLowerCase()
    .replace(/\s+/g, ' ');
}

function norm(v) {
  return v == null ? '' : String(v).split(NBSP).join(' ').trim();
}

// Quita acentos normalizando a NFD y descartando todo lo no-ASCII (marcas
// combinantes incluidas) — evita depender de rangos unicode escritos a mano.
function stripDiacritics(s) {
  return s.normalize('NFD').replace(/[^\x00-\x7F]/g, '');
}

// 'SUMA' (con variantes de acentuacion/mayusculas) -> 'SUMA'; vacia -> ''.
function normOperacion(v) {
  return norm(v).toUpperCase().startsWith('SUMA') ? 'SUMA' : '';
}

/**
 * Normaliza una fecha de Excel a 'YYYY-MM-DD'.
 * Acepta Date, serial de Excel y string. Devuelve null si no hay fecha.
 */
function toIsoDate(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;

  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);

  const n = Number(v);
  if (!isNaN(n) && n > 1 && n < 100000) {
    return new Date(Math.round((n - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
  }

  const s = String(v).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
  }
  return null;
}
