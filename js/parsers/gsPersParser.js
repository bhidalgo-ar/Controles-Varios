// gsPersParser.js — Parser del Reporte de Gastos Personales y Cochera (GS Pers)
//
// Columnas clave: LEGAJO, GTOS_PERSONALES, DTO_COCHERA
// El resto de columnas se preservan en parsedRows para futuros usos.
export { detectHeaders } from './nominaMaestra.js';
import { buildParserMapping, dudosasPorLegajo } from './conceptMatcher.js';
import { CATALOGO_SEED } from '../data/catalogoSeed.js';
import { leerLibro } from '../utils/leerExcel.js';
import { filasPorTitulo, filasConLegajo } from './filasPorTitulo.js';
import { sheetWarnings } from './leerHoja.js';
import { preserveFormattedTextColumn, conErroresEscritos, columnasDeImporteDe } from './tabuladoControl.js';

const LEGAJO_ALIASES = ['LEGAJO', 'ID_EMPLEADO', 'LEGAJO_SAP'];

const CODIGO_TO_KEY = {
  'GTOS_PERSONALES': 'gtosPersonalesColumn',
  'DTO_COCHERA':     'dtoCocheraColumn',
};

/**
 * Auto-detección de columnas del Reporte de GS Pers.
 * @param {string[]} headers
 * @param {Array}    [catalogRows] — catálogo activo; si no se pasa, usa CATALOGO_SEED
 */
export function autoDetectGsPersMapping(headers, catalogRows) {
  const catalog = catalogRows || CATALOGO_SEED;
  const lc = h => String(h).toLowerCase();

  const legajoHeader = headers.find(h => LEGAJO_ALIASES.some(a => lc(a) === lc(h)));
  if (!legajoHeader) return null;

  const conceptMapping = buildParserMapping(headers, catalog, CODIGO_TO_KEY);

  return { legajoColumn: legajoHeader, ...conceptMapping };
}

/** De lo que propone la auto-detección, lo que hay que mostrar antes de usarlo (D-165). */
export const dudosasGsPers = (headers, mapping, catalogRows) =>
  dudosasPorLegajo(headers, mapping, catalogRows || CATALOGO_SEED, CODIGO_TO_KEY, LEGAJO_ALIASES);

/**
 * Parsea el Reporte de GS Pers.
 * Excluye filas sin LEGAJO válido (subtotales, separadores).
 */
export function parseGsPers(arrayBuffer, mapping) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const { rows, warnings } = filasPorTitulo(conErroresEscritos(sheet, columnasDeImporteDe(mapping, ['legajoColumn'])), mapping);
  warnings.push(...sheetWarnings(workbook));

  const legajoCol = mapping.legajoColumn?.trim();
  if (!legajoCol) throw new Error('No se configuró la columna de Legajo.');

  // El legajo como se ve en el archivo ("0870"), igual que en el Tabulado.
  preserveFormattedTextColumn(sheet, rows, legajoCol, { soloCeros: true });
  const parsedRows = filasConLegajo(rows, legajoCol);

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      parsedAt:  new Date().toISOString(),
      ...(warnings.length ? { warnings } : {}),
    },
  };
}
