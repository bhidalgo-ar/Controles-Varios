// acreditacionesParser.js — Parser del export de Acreditaciones de Axton (contacred)
//
// Formato esperado (fijo — igual en todas las cuentas de Axton):
//   Hoja: la primera del workbook (ej: "contacred.20260804.033924.513").
//   Fila 1: separador ("----"). Fila 2: encabezados. Fila 3+: datos.
//   Última fila: "TOTAL GENERAL". No es una acreditación, pero su Neto es el
//   ancla del cierre: se lee aparte y va en `parseMetadata.totalGeneral`.
//   Una fila por legajo × liquidación.
//
// Un importe que no se puede leer queda en `null` y la fila lo dice en
// `neto_texto`: el control la marca, nunca la descarta ni la cuenta como 0.
//
// El parser no interpreta nada: sólo normaliza nombres de columna, tipos y el
// CBU (que viene con un espacio duro adelante). Qué filas son acreditaciones
// reales y cómo se agrupan en listas es lógica del control — ver
// js/controls/acreditaciones.js y specs/control-acreditaciones-axton.md.
//
/* global XLSX */
import { leerLibro } from '../utils/leerExcel.js';
import { toNum, isUnreadableAmount } from '../utils/currency.js';
import { sheetRows, firstRowWithData, severalSheetsText } from './leerHoja.js';
import { esTextoDeTotal } from './filasPorTitulo.js';
export { detectHeaders } from './nominaMaestra.js';

// Columna → alias aceptados. El primero es el nombre canónico del export.
// Se comparan sin acentos, sin espacios de más y sin distinguir mayúsculas,
// para aguantar variantes menores entre cuentas de Axton.
const COLUMNS = {
  legajo:             ['Legajo', 'Nro Legajo', 'Nro. Legajo'],
  apellidoNombre:     ['Apellido y Nombre', 'Apellido Y Nombre', 'Empleado'],
  cuit:               ['CUIT', 'CUIL'],
  cliente:            ['Cliente'],
  uoCliente:          ['U.O. Cliente', 'UO Cliente'],
  liquidacion:        ['Liquidacion', 'Liquidación'],
  neto:               ['Neto', 'Neto a Pagar'],
  listado:            ['Listado', 'Nro Listado'],
  descripcion:        ['Descripcion', 'Descripción'],
  fechaAcreditacion:  ['Fecha Acreditacion', 'Fecha Acreditación', 'Fecha de Acreditacion'],
  banco:              ['Banco'],
  cbu:                ['CBU'],
  empresa:            ['Empresa'],
};

// Sin estas columnas el reporte no se puede armar.
const REQUIRED = ['legajo', 'liquidacion', 'neto', 'listado', 'fechaAcreditacion'];

/**
 * Parsea el export de Acreditaciones de Axton.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 * @throws {Error} con mensaje en español si el archivo está vacío o le faltan columnas
 */
export function parseAcreditaciones(arrayBuffer) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  const sheet    = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('El archivo no tiene hojas.');

  // La celda con error de Excel vuelve con su texto, para que no pase por vacía.
  const rawRows = sheetRows(sheet, { errorTexts: true });
  if (rawRows.length === 0) throw new Error('La hoja de Acreditaciones está vacía.');

  const headerIdx = findHeaderRow(rawRows);
  if (headerIdx === -1) {
    throw new Error(
      'No se encontró la fila de encabezados del export de Acreditaciones. '
      + 'Se esperaba una fila con las columnas Legajo y Neto en las primeras 10 filas.'
    );
  }

  const headers = (rawRows[headerIdx] || []).map(h => (h !== null ? String(h).trim() : ''));
  const colIdx  = resolveColumns(headers);

  const missing = REQUIRED.filter(field => colIdx[field] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `Faltan columnas obligatorias en el archivo de Acreditaciones: `
      + `${missing.map(k => COLUMNS[k][0]).join(', ')}. `
      + `Encabezados encontrados: ${headers.filter(Boolean).join(', ')}`
    );
  }

  const parsedRows = [];
  let totalGeneral = null;           // el Neto de la fila TOTAL GENERAL, tal como lo informa Axton
  let totalIlegible = false;
  let hayTotalGeneral = false;
  const ilegibles = [];              // filas con un Neto escrito que no es un importe
  const sinLegajo = [];              // filas con importe y sin legajo que no son el total
  const totales = [];                // las que dicen sólo "Total", sin decir "general"

  for (let i = headerIdx + 1; i < rawRows.length; i++) {
    const raw = rawRows[i];
    if (!raw) continue;
    const fila = i + 1;
    const cell = field => (colIdx[field] === undefined ? null : raw[colIdx[field]]);

    // Sin legajo válido no es una fila de datos: separadores y "TOTAL GENERAL". El rótulo del total puede traer
    // un número ("Total general (2 legajos)") y sigue sin ser un legajo.
    const legajo = norm(cell('legajo'));
    const neto = toNum(cell('neto'));
    const ilegible = isUnreadableAmount(cell('neto'));
    if (!legajo || !/\d/.test(legajo) || esTextoDeTotal(legajo)) {
      // Una persona de apellido Total a la que le falta el legajo trae su CUIT o su CBU; el total, no.
      const esPersona = !legajo && (norm(cell('cuit')) !== '' || norm(cell('cbu')) !== '');
      if (!esPersona && raw.some(c => TOTAL_GENERAL.test(norm(c)))) { totalGeneral = neto; totalIlegible = ilegible; hayTotalGeneral = true; }
      else if (!esPersona && raw.some(c => TOTAL_SOLO.test(norm(c)))) totales.push({ neto, ilegible, desde: parsedRows.length });
      else if (neto !== null && (esPersona || !raw.some(c => ES_TOTAL.test(norm(c))))) sinLegajo.push(fila);
      continue;
    }
    if (ilegible) ilegibles.push(fila);

    parsedRows.push({
      legajo,
      apellido_nombre:     norm(cell('apellidoNombre')),
      cuit:                norm(cell('cuit')),
      cliente:             norm(cell('cliente')),
      uo_cliente:          norm(cell('uoCliente')),
      liquidacion:         norm(cell('liquidacion')),
      neto,
      ...(ilegible ? { neto_texto: norm(cell('neto')) } : {}),
      listado:             norm(cell('listado')),
      descripcion:         norm(cell('descripcion')),
      fecha_acreditacion:  toIsoDate(cell('fechaAcreditacion')),
      banco:               norm(cell('banco')),
      cbu:                 normCbu(cell('cbu')),
      empresa:             norm(cell('empresa')),
    });
  }

  if (parsedRows.length === 0) {
    throw new Error('El archivo de Acreditaciones no tiene filas con legajo.');
  }

  // "Total" a secas es el total del archivo sólo si es uno y cierra la hoja: varios, o uno a mitad de camino, son
  // los de cada listado, y tomar uno haría que el reporte no cierre contra nada.
  if (!hayTotalGeneral && totales.length === 1 && totales[0].desde === parsedRows.length) {
    totalGeneral = totales[0].neto;
    totalIlegible = totales[0].ilegible;
  }

  const filas = (lista) => `fila ${lista.slice(0, 5).join(', ')}${lista.length > 5 ? ', …' : ''}`;
  const varias = severalSheetsText(workbook, workbook.SheetNames[0]);
  const warnings = [
    ilegibles.length > 0 && `${ilegibles.length} ${ilegibles.length === 1 ? 'importe no se pudo' : 'importes no se pudieron'} leer `
      + `en la columna Neto (${filas(ilegibles)}): ${ilegibles.length === 1 ? 'queda marcado' : 'quedan marcados'} para revisar.`,
    sinLegajo.length > 0 && `${sinLegajo.length} ${sinLegajo.length === 1 ? 'fila tiene' : 'filas tienen'} importe y no `
      + `${sinLegajo.length === 1 ? 'tiene' : 'tienen'} legajo (${filas(sinLegajo)}): no ${sinLegajo.length === 1 ? 'entra' : 'entran'} al reporte.`,
    totalGeneral === null && (totalIlegible
      ? 'El importe de la fila TOTAL GENERAL no se pudo leer: el reporte no se puede cerrar contra el total de Axton.'
      : 'El archivo no trae la fila TOTAL GENERAL con su importe: el reporte no se puede cerrar contra el total de Axton. Fijate si se bajó completo.'),
    varias,
  ].filter(Boolean);

  return {
    parsedRows,
    parseMetadata: {
      totalRows:   parsedRows.length,
      // Ancla del cierre: el total que informa Axton en su propia fila, y `null`
      // si el archivo no lo trae. No se reemplaza por la suma de las filas
      // leídas: compararía el reporte contra sí mismo (D-021, punto 7).
      totalGeneral: totalGeneral === null ? null : round2(totalGeneral),
      filasSinLegajo: sinLegajo.length,
      ...(warnings.length ? { warnings } : {}),
      parsedAt:    new Date().toISOString(),
    },
  };
}

// La celda entera, no un texto que la contenga: "Total" también puede ser parte de una descripción. Al final puede
// decir cuántos son: "Total General (12 legajos)".
const TOTAL_GENERAL = /^total(es)?\s+general(es)?\s*:?\s*(\([^)]*\))?\s*:?$/i;
const TOTAL_SOLO    = /^total(es)?\s*:?\s*(\([^)]*\))?\s*:?$/i;
const ES_TOTAL      = /^(sub[\s-]?)?total(es)?\b/i;

// ── Helpers ───────────────────────────────────────────────────────────────────

// La fila de encabezados no es la primera: el export abre con un separador.
function findHeaderRow(rawRows) {
  const firstRow = firstRowWithData(rawRows);
  const limit = Math.min(rawRows.length, firstRow + 10);
  for (let i = firstRow; i < limit; i++) {
    const cells = (rawRows[i] || []).map(c => hdrKey(c));
    if (cells.includes('legajo') && cells.includes('neto')) return i;
  }
  return -1;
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

// Clave de comparación de encabezados: sin acentos, sin espacios duros, minúscula.
function hdrKey(v) {
  return String(v ?? '')
    .replace(/\u00a0/g, ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toLowerCase()
    .replace(/\s+/g, ' ');
}

function norm(v) {
  return v == null ? '' : String(v).replace(/\u00a0/g, ' ').trim();
}

// El CBU del export viene con un espacio duro adelante y son 22 dígitos: se
// conserva como string (con ceros a la izquierda), nunca como número.
function normCbu(v) {
  return norm(v).replace(/\s+/g, '');
}

/**
 * Normaliza una fecha de Excel a 'YYYY-MM-DD'.
 * Acepta Date, serial de Excel y string. Devuelve null si no hay fecha.
 * Se usa UTC en todos los casos para que el resultado no dependa de la zona
 * horaria del navegador.
 */
export function toIsoDate(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;

  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);

  const n = Number(v);
  if (!isNaN(n) && n > 1 && n < 100000) {
    return new Date(Math.round((n - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
  }

  const s = String(v).trim();
  // 20261129: así la escribe el listado de acreditación de Axton
  const junta = s.match(/^((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/);
  if (junta) return `${junta[1]}-${junta[2]}-${junta[3]}`;
  // 'YYYY-MM-DD' o 'YYYY-MM-DD hh:mm:ss'
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  // 'DD/MM/YYYY' o 'DD-MM-YYYY'
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
  }
  return null;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
