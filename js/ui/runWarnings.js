// runWarnings.js — Los avisos de una corrida, en una sola frase cada uno.
//
// Son los avisos de "avisa, no traba" (D-036) que el analista vio en el
// Paso 2 y decidió pasar por alto:
//
//   1. El nombre del archivo no trae la sigla del reporte (`siglaMismatch`).
//   2. Lo que avisó el lector del archivo (varias hojas, celdas con error).
//   3. El contenido de una columna elegida no se parece a lo que ahí va
//      (`checkColumnType`, ver js/ui/columnHints.js).
//   4. Una columna de importes trae celdas que no se pueden leer: quedaron sin
//      dato, y el que mira el resultado tiene que saber cuántas.
//
// Hasta acá se veían al elegir y se recalculaban en la pantalla de resultados
// (`columnWarningsOf`), pero el de la sigla no quedaba en ningún lado y los
// avisos de las columnas del Paso 2 (las de `tabExtraConfig`) tampoco: el que
// revisaba la corrida después no tenía forma de saber que se corrió con un
// archivo o una columna sospechosa.
//
// **Por eso los avisos viajan con el run** (`warnings: string[]`, aditivo 2 del
// rediseño): se arman ACÁ al ejecutar, con lo que el analista tenía en pantalla
// en ese momento, y se guardan tal cual. Los runs viejos no tienen el campo y
// eso es un resultado válido: la sección sale vacía, no rota.

import { columnValues, checkColumnType } from './columnHints.js';
import { typeOfKey } from '../exports/contracts.js';
import { fileTypeLabel } from './fileTypes.js';
import { isUnreadableAmount } from '../utils/currency.js';

/**
 * Los avisos de tipo de todas las columnas mapeadas de un conjunto de archivos.
 *
 * Sólo mira las claves cuyo valor es una columna que **existe** entre los
 * encabezados de las filas: eso deja afuera, sin necesidad de saber nada de cada
 * parser, tanto las omisiones declaradas (⊘) como las claves de mapeo que no son
 * columnas (períodos, configs, filas de otro archivo).
 *
 * @param {{fileType: string, parsedRows: object[], mapping: object}[]} files
 * @returns {{fileType: string, columna: string, mensaje: string}[]}
 */
export function columnWarningsOf(files) {
  const out = [];
  for (const f of (files || [])) {
    const rows = f?.parsedRows;
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const encabezados = new Set(Object.keys(rows[0]));
    for (const [key, col] of Object.entries(f.mapping || {})) {
      if (typeof col !== 'string' || !encabezados.has(col)) continue;
      const aviso = checkColumnType(columnValues(rows, col), typeOfKey(f.fileType, key));
      if (aviso) out.push({ fileType: f.fileType, columna: col, mensaje: aviso.mensaje });
    }
  }
  return out;
}

/**
 * Las columnas de importe donde algunas celdas tienen algo escrito que no es un
 * importe. La que no trae ninguno legible no entra: ésa ya sale como columna mal
 * elegida. La fila se dice si el archivo la conserva (los HTML no).
 *
 * `amountColumns` son columnas de importe que no están en el mapeo del archivo: los conceptos que se eligen en
 * "Conceptos a comparar". Ésas entran aunque no traigan ningún importe legible, porque nadie más las mira.
 *
 * @returns {{fileType: string, columna: string, mensaje: string}[]}
 */
export function unreadableAmountsOf(files) {
  const out = [];
  for (const f of (files || [])) {
    const rows = f?.parsedRows;
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const mapped = Object.entries(f.mapping || {})
      .filter(([key, col]) => typeof col === 'string' && typeOfKey(f.fileType, key) === 'num')
      .map(([, col]) => col).filter(col => !checkColumnType(columnValues(rows, col), 'num'));
    for (const col of new Set([...mapped, ...(f.amountColumns || [])])) {
      const bad = rows.filter(r => isUnreadableAmount(r?.[col]));
      if (bad.length === 0) continue;
      const examples = bad.slice(0, 3).map(r => `${Number.isInteger(r.__rowNum__) ? `fila ${r.__rowNum__ + 1} ` : ''}«${String(r[col]).trim().slice(0, 30)}»`);
      out.push({ fileType: f.fileType, columna: col, mensaje: `${bad.length} ${bad.length === 1 ? 'importe no se puede' : 'importes no se pueden'} leer `
        + `(${examples.join(', ')}${bad.length > 3 ? ` y ${bad.length - 3} más` : ''}): ${bad.length === 1 ? 'quedó' : 'quedaron'} sin dato.` });
    }
  }
  return out;
}

/**
 * Los avisos de la corrida, ya redactados para mostrarse tal cual en el popover
 * "Detalles del run" y en el export. Una frase por aviso, sin HTML: lo que se
 * guarda es texto y quien lo pinta lo escapa.
 *
 * @param {{fileType: string, fileName?: string, siglaMismatch?: boolean, deLaApp?: 'autor'|'nombre'|null, readerWarnings?: string[],
 *          parsedRows?: object[], mapping?: object, amountColumns?: string[]}[]} files
 * @returns {string[]}
 */
export function collectRunWarnings(files) {
  const avisos = [];

  // Primero los del archivo entero, después los de cada columna: el orden en
  // que el analista los vio en el Paso 2.
  for (const f of (files || [])) {
    if (f?.siglaMismatch) {
      avisos.push(`${fileTypeLabel(f.fileType)}: la sigla del nombre no coincide — lo usaste bajo tu criterio.`);
    }
    if (f?.deLaApp) {
      avisos.push(`${fileTypeLabel(f.fileType)}: ${f.deLaApp === 'autor' ? 'lo armó esta app, no es el archivo del cliente' : 'el archivo se llama como los que arma esta app'}. Lo usaste bajo tu criterio.`);
    }
    for (const texto of (f?.readerWarnings || [])) avisos.push(`${fileTypeLabel(f.fileType)}: ${texto}`);
  }
  for (const a of [...columnWarningsOf(files), ...unreadableAmountsOf(files)]) {
    avisos.push(`«${a.columna}» en ${fileTypeLabel(a.fileType)}: ${a.mensaje}`);
  }

  // El mismo Tabulado puede entrar dos veces (el archivo y sus columnas del
  // Paso 2 viajan por separado): un aviso repetido no dice nada nuevo.
  return [...new Set(avisos)];
}
