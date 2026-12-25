// rendimientoParser.js — Parser del Reporte de Rendimiento por Centro de Costo
//
// Columnas clave: CC code (primera col, sin encabezado), CENTRO COSTO,
//   PRECIO, ASIGNACIÓN ESTIMULO, RETIROS, CARGAS SOCIALES, PROVISIÓN MES,
//   PROVISIÓN CARGAS SOCIALES MES, FAL, COSTO TOTAL
// Desde 10-2026 M4 nombra las dos provisiones "PROVISIÓN SAC MES" y "PROVISIÓN
// SAC CARGAS SOCIALES MES": es el mismo contenido renombrado, así que se
// reconocen los dos nombres (los viejos siguen funcionando).
/* global XLSX */
import { detectHeaders } from './nominaMaestra.js';
import { leerLibro } from '../utils/leerExcel.js';
import { sheetWarnings } from './leerHoja.js';
import { esTextoDeTotal } from './filasPorTitulo.js';
import { conErroresEscritos, columnasDeImporteDe } from './tabuladoControl.js';
export { detectHeaders };

/**
 * Los encabezados del Reporte de Rendimiento, con las columnas SIN título
 * nombradas como las nombra `sheet_to_json` al parsear ('__EMPTY', '__EMPTY_1'…).
 * El reporte trae el código de CC en la primera columna sin encabezado: con el
 * título vacío, el Paso 2 no podía ofrecerla (se confundía con "sin elegir") y
 * el código de CC quedaba sin asignar para siempre.
 */
export function detectHeadersRendimiento(arrayBuffer) {
  const { headers, preview } = detectHeaders(arrayBuffer);
  return { headers: nombrarColumnasSinTitulo(headers), preview };
}

export function nombrarColumnasSinTitulo(headers) {
  let emptyCount = 0;
  return headers.map(h => {
    if (h !== '') return h;
    return emptyCount++ === 0 ? '__EMPTY' : `__EMPTY_${emptyCount - 1}`;
  });
}

// Mapa de nombre de columna (uppercase) → clave de mapping
const REND_COL_MAP = {
  'PRECIO':                          'precioColumn',
  'ASIGNACIÓN ESTIMULO':             'estimuloColumn',
  'ASIGNACION ESTIMULO':             'estimuloColumn',
  'RETIROS':                         'retirosColumn',
  'CARGAS SOCIALES (SIN SAC)':       'cargasColumn',
  'CARGAS SOCIALES':                 'cargasColumn',
  'PROVISIÓN MES':                   'provMesColumn',
  'PROVISION MES':                   'provMesColumn',
  'PROVISIÓN CARGAS SOCIALES MES':   'provCcssColumn',
  'PROVISION CARGAS SOCIALES MES':   'provCcssColumn',
  'PROVISIÓN SAC MES':                     'provMesColumn',
  'PROVISION SAC MES':                     'provMesColumn',
  'PROVISIÓN SAC CARGAS SOCIALES MES':     'provCcssColumn',
  'PROVISION SAC CARGAS SOCIALES MES':     'provCcssColumn',
  'FAL':                             'falColumn',
  'COSTO TOTAL':                     'costoTotalColumn',
};

const CC_NAME_VARIANTS = ['CENTRO COSTO', 'CENTRO DE COSTO', 'CENTRO_COSTO'];

/**
 * Auto-detección de columnas del Reporte de Rendimiento.
 * @param {string[]} headers  — resultado de detectHeaders(), '' para celdas vacías
 */
export function autoDetectRendimientoMapping(headers) {
  // detectHeaders() devuelve '' para celdas vacías; sheet_to_json (sin header:1)
  // genera '__EMPTY', '__EMPTY_1'… para esas mismas posiciones.
  let emptyCount = 0;
  const normalizedHeaders = headers.map(h => {
    if (h !== '') return h;
    return emptyCount++ === 0 ? '__EMPTY' : `__EMPTY_${emptyCount - 1}`;
  });

  const uc = h => String(h ?? '').trim().toUpperCase();
  const mapping = {};

  // Col CC code: primera columna (habitualmente sin encabezado → '__EMPTY')
  mapping.ccCodeColumn = normalizedHeaders[0] ?? null;

  // CC name
  mapping.ccNameColumn =
    normalizedHeaders.find(h => CC_NAME_VARIANTS.includes(uc(h))) || null;

  // Columnas de importes: exactas, case-insensitive
  for (const h of normalizedHeaders) {
    const key = REND_COL_MAP[uc(h)];
    if (key && !mapping[key]) mapping[key] = h;
  }

  // Requeridas: CC name + PRECIO
  if (!mapping.ccNameColumn || !mapping.precioColumn) return null;
  return mapping;
}

const PALABRAS_DE_CODIGO_CC = new Set(['ID', 'COD', 'CODIGO', 'N', 'NRO', 'NUMERO', 'DE', 'DEL', 'C', 'CC', 'CECO', 'CENTRO', 'CENTROS', 'COSTO', 'COSTOS']);

/**
 * El código de centro se toma por posición (la primera columna, que suele venir sin título). Si trae un título que no
 * habla de un centro de costo («EMPRESA»), se muestra antes de usarla: agruparía por otra cosa y juntaría centros (D-165).
 */
export function dudosasRendimiento(headers, mapping) {
  const titulo = String(mapping?.ccCodeColumn ?? '').trim();
  const palabras = titulo.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Z0-9]+/).filter(Boolean);
  const esCodigoDeCentro = !titulo || /^__EMPTY(_\d+)?$/.test(titulo) || palabras.every(p => PALABRAS_DE_CODIGO_CC.has(p));
  // El nombre del centro en la primera columna: no hay código, y el nombre no puede ocupar su lugar sin que se vea.
  const codigo = esCodigoDeCentro && titulo !== mapping?.ccNameColumn ? [] : ['ccCodeColumn'];
  // Con dos títulos que nombran el mismo dato (PROVISIÓN MES y PROVISIÓN SAC MES) no se elige el primero en silencio.
  const cuantos = {};
  for (const h of new Set((headers || []).map(h => String(h ?? '').trim().toUpperCase()))) {
    const key = CC_NAME_VARIANTS.includes(h) ? 'ccNameColumn' : REND_COL_MAP[h];
    if (key) cuantos[key] = (cuantos[key] || 0) + 1;
  }
  return [...codigo, ...Object.keys(cuantos).filter(key => cuantos[key] > 1 && mapping?.[key])];
}

/**
 * Con dos columnas del mismo título, `sheet_to_json` se queda con la última. Si es una de las
 * que se usan, no hay forma de saber cuál va: corta y la nombra. Una que no se usa no molesta.
 */
function assertSinTitulosRepetidos(encabezados, mapping, primeraCol) {
  const usadas = new Set(Object.values(mapping || {}).filter(v => typeof v === 'string'));
  const titulo = encabezados.find((h, i) => h !== '' && usadas.has(h) && encabezados.indexOf(h) !== i);
  if (titulo === undefined) return;
  const columnas = encabezados.flatMap((h, i) => (h === titulo ? [XLSX.utils.encode_col(primeraCol + i)] : []));
  throw new Error(`El Reporte de Rendimiento trae más de una columna «${titulo}» (${columnas.join(' y ')}) y no se `
    + 'puede saber cuál usar. Dejá una sola, o cambiale el nombre a la que sobra, y volvé a subirlo.');
}

/**
 * Parsea el Reporte de Rendimiento.
 * Excluye las filas de total y las que no dicen de qué centro son. La que trae código e importes y no trae nombre es un
 * centro: se cruza por código.
 */
export function parseRendimiento(arrayBuffer, mapping) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  const sheet    = workbook.Sheets[workbook.SheetNames[0]];
  // Los nombres de columna salen de la misma cuenta que usa el Paso 2
  // (`nombrarColumnasSinTitulo`), y no de `sheet_to_json` a secas: si la celda
  // del título existe pero está vacía, SheetJS nombra la columna `''` en vez de
  // `__EMPTY`, y el código de CC elegido en el Paso 2 no se encontraba.
  const encabezados = (XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })[0] || [])
    .map(h => (h !== null ? String(h).trim() : ''));
  const { r: filaTitulos, c: primeraCol } = XLSX.utils.decode_range(sheet['!ref'] || 'A1').s;
  assertSinTitulosRepetidos(encabezados, mapping, primeraCol);
  // Los datos arrancan debajo de los títulos, que pueden no estar en la fila 1.
  // El error de Excel ("#N/A") en un importe queda escrito: vacío, el control sumaría los otros renglones del centro.
  const deImporte = columnasDeImporteDe(mapping, ['ccCodeColumn', 'ccNameColumn']);
  const rawRows  = XLSX.utils.sheet_to_json(conErroresEscritos(sheet, deImporte), {
    header: nombrarColumnasSinTitulo(encabezados), range: filaTitulos + 1, defval: null,
  });

  if (rawRows.length === 0) throw new Error('El archivo está vacío o no tiene filas de datos.');

  const ccNameCol = mapping.ccNameColumn;
  if (!ccNameCol) throw new Error('No se configuró la columna de Centro de Costo.');

  const parsedRows = rawRows.filter(row => {
    const name = String(row[ccNameCol] ?? '').trim();
    if (name) return !name.toLowerCase().startsWith('total');
    const code = String(row[mapping.ccCodeColumn] ?? '').trim();
    // Un código de centro es un solo término con algún número: «Gran total» o «Suma» son el pie del reporte.
    return /^\S*\d\S*$/.test(code) && !esTextoDeTotal(code) && Object.keys(row).some(h => deImporte(h) && String(row[h] ?? '').trim() !== '');
  });

  const warnings = sheetWarnings(workbook);

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      parsedAt:  new Date().toISOString(),
      ...(warnings.length ? { warnings } : {}),
    },
  };
}
