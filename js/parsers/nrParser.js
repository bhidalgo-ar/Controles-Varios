// nrParser.js — Parser del Reporte de No Remunerativos (NR)
//
// Columnas clave: LEGAJO/ID_EMPLEADO + los 19 conceptos NR
export { detectHeaders } from './nominaMaestra.js';
import { buildParserMapping, dudosasPorLegajo } from './conceptMatcher.js';
import { CATALOGO_SEED } from '../data/catalogoSeed.js';
import { leerLibro } from '../utils/leerExcel.js';
import { filasPorTitulo, filasConLegajo } from './filasPorTitulo.js';
import { sheetWarnings } from './leerHoja.js';
import { preserveFormattedTextColumn, conErroresEscritos, columnasDeImporteDe } from './tabuladoControl.js';

const LEGAJO_ALIASES = ['LEGAJO', 'ID_EMPLEADO', 'LEGAJO_SAP'];

const NR_CODIGO_TO_KEY = {
  'REIN_HOME_OFICE':  'reinHomeOficeColumn',
  'INDEM_PREAVISO':   'indemPreavisoColumn',
  'SAC_PREAVISO':     'sacPreavisoColumn',
  'INDEM_ANT_DESP':   'indemAntDespColumn',
  'INDEM_ANT_FALLE':  'indemAntFalleColumn',
  'INDEM_INTEG':      'indemIntegColumn',
  'SAC_INDEM_INTEG':  'sacIndemIntegColumn',
  'INDM_MATERNIDAD':  'indmMaternidadColumn',
  'VAC_NO_GOZADAS':   'vacNoGozadasColumn',
  'VAC_NO_GOZ_SAC':   'vacNoGozSacColumn',
  'GRAT_VAC':         'gratVacColumn',
  'GRA_VACNOG_SAC':   'graVacnogSacColumn',
  'INDEM_FUER_MAY':   'indemFuerMayColumn',
  'INDEM_EMBARAZO':   'indemEmbarazoColumn',
  'GRAT_EXTRAORD':    'gratExtraordColumn',
  'ASIG_PAS':         'asigPasColumn',
  'REINT_GUARD':      'reintGuardColumn',
  'INCREMENTO_ST':    'incrementoStColumn',
  'AJUSTE_NR':        'ajusteNrColumn',
};

/**
 * Auto-detección de columnas del Reporte de NR.
 * @param {string[]} headers
 * @param {Array}    [catalogRows] — catálogo activo; si no se pasa, usa CATALOGO_SEED
 */
export function autoDetectNrMapping(headers, catalogRows) {
  const catalog = catalogRows || CATALOGO_SEED;
  const lc = h => String(h).toLowerCase();

  const legajoHeader = headers.find(h => LEGAJO_ALIASES.some(a => lc(a) === lc(h)));
  if (!legajoHeader) return null;

  const conceptMapping = buildParserMapping(headers, catalog, NR_CODIGO_TO_KEY);

  return { legajoColumn: legajoHeader, ...conceptMapping };
}

/** De lo que propone la auto-detección, lo que hay que mostrar antes de usarlo (D-165). */
export const dudosasNr = (headers, mapping, catalogRows) =>
  dudosasPorLegajo(headers, mapping, catalogRows || CATALOGO_SEED, NR_CODIGO_TO_KEY, LEGAJO_ALIASES);

/**
 * Parsea el Reporte de NR.
 * Excluye filas sin LEGAJO válido (subtotales, separadores).
 */
export function parseNr(arrayBuffer, mapping) {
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
