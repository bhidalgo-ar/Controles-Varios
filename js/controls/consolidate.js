// consolidate.js — Consolidación por legajo. El molde único de los cruces.
//
// **Por qué existe este módulo** (el bug más caro del repo, D-042): el Tabulado
// trae una fila **por liquidación**, no por empleado. Un legajo con la mensual y
// la baja del mismo mes aparece dos veces, y el reporte informa el total sumado.
// Si se pisa en vez de sumar, salen diferencias falsas en todos los empleados
// con doble paga. Ese bug se arregló **cuatro veces por separado** (Brutos
// `bba8958`, NR `b2f8bef`, GS Pers el 2026-08-11, GS Pers modo Reporte el
// 2026-08-12) porque el helper estaba copiado cuatro veces con cuatro nombres.
//
// La regla está escrita como test ejecutable en `tests/consolidate.test.js` y
// `tests/gsPersControl.test.js`. Antes de escribir un cruce nuevo: importá de
// acá, no copies.
//
// Los dos helpers están **parametrizados** a propósito. Una versión sin
// parámetros rompía a Variaciones, que necesita su propia lectura de importes
// (hoy la de `toNum` compartido) y su propia clave de legajo por cliente.

import { toNum as defaultToNum, isUnreadableAmount } from '../utils/currency.js';
import { makeLegajoKey } from '../utils/legajo.js';

/**
 * Agrupa filas por legajo preservando el orden de aparición — tanto de los
 * legajos como de las liquidaciones dentro de cada uno, porque varios controles
 * toman la **última** liquidación del grupo para los datos de ficha (nombre,
 * centro de costo, fecha de pago).
 *
 * `keyFn` decide si `'007'` y `'7'` son el mismo empleado. Pasale **la misma**
 * función a los dos lados del cruce (armala con `makeLegajoKey(mode)` una vez
 * por corrida): si un lado agrupa con un criterio y el otro busca con otro, el
 * control informa faltantes que no faltan.
 *
 * @returns {Map<string, object[]>} legajo → filas de ese legajo.
 */
export function groupRowsByLegajo(rows, legajoColumn, { keyFn = makeLegajoKey() } = {}) {
  const groups = new Map();
  if (!Array.isArray(rows) || !legajoColumn) return groups;
  for (const row of rows) {
    const id = keyFn(row[legajoColumn]);
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return groups;
}

/**
 * Suma un mismo concepto a través de las liquidaciones de un legajo.
 *
 * Devuelve `null` —no `0`— si la columna no está mapeada o si ninguna
 * liquidación trajo dato: `null` es "no hay con qué comparar" y `0` es "se
 * liquidó y dio cero". Un `0` en lugar de `null` es un default silencioso, que
 * es un bug (CLAUDE.md).
 *
 * También `null` si alguna liquidación trae algo escrito que no se puede leer ("S/D", "#N/D"): la suma de las
 * otras es un parcial, no el total del legajo (D-184). La celda vacía no molesta. Para distinguir los dos
 * `null`, `hasUnreadable()`.
 *
 * @param {object[]} group  filas de un legajo (una por liquidación)
 * @param {string}   col    nombre de la columna a sumar
 * @param {object}  [opts]
 * @param {Function} [opts.toNum]  lectura de importe (default: la compartida)
 */
export function sumColumn(group, col, { toNum = defaultToNum } = {}) {
  if (!col || !Array.isArray(group)) return null;
  let total = null;
  for (const row of group) {
    const v = toNum(row[col]);
    if (v === null && isUnreadableAmount(row[col])) return null;
    total = (total === null && v === null) ? null : (total ?? 0) + (v ?? 0);
  }
  return total;
}

/** ¿Alguna liquidación del grupo trae en esa columna algo escrito que no se puede leer como importe? */
export function hasUnreadable(group, col) {
  return Boolean(col) && Array.isArray(group) && group.some(row => isUnreadableAmount(row[col]));
}

/** De un `{ clave: columna }`, las claves con algún importe que no se puede leer en el grupo. */
export function unreadableKeys(group, columns) {
  return Object.keys(columns).filter(key => hasUnreadable(group, columns[key]));
}

/** La suma de lo que se puede leer. Sólo para avisar cuánta plata hay; para comparar, `sumColumn`. */
export function sumReadable(rows, col) {
  return rows.reduce((total, row) => total + (defaultToNum(row[col]) ?? 0), 0);
}

/**
 * El TOTAL de una columna de control en la planilla y en el Excel: la resta de los totales de los dos lados (`a` − `b`),
 * no la suma de la columna, para que las tres celdas del TOTAL cierren entre sí. `null` si no se comparó ninguna fila:
 * restar contra una columna sin datos muestra una diferencia que no existe (D-184).
 */
export function totalDeControl(rows, a, b, ctrl) {
  if (!rows.some(r => Number.isFinite(r[ctrl]))) return null;
  return (sumColumn(rows, a) ?? 0) - (sumColumn(rows, b) ?? 0);
}

/**
 * Las filas de un cruce, con los empleados de LOS DOS archivos: primero los del reporte, en su orden, y al
 * final los que sólo están en el Tabulado. Recorrer sólo el reporte dejaba sin nombrar al que liquidó y no
 * está ahí, que es justo lo que el control tiene que encontrar (D-140).
 *
 * Del Tabulado entra sólo el que `cuentaDelTabulado` acepta (tiene importe en lo que el control mira): si no,
 * toda la nómina que no cobra el concepto saldría como faltante.
 *
 * @param {Map<string, object[]>} repGroups    legajo → filas del reporte (`groupRowsByLegajo`)
 * @param {Map<string, object>}   tabByLegajo  legajo → lo ya sumado del Tabulado, con la MISMA clave
 * @param {(tab: object) => boolean} cuentaDelTabulado
 * @returns {{legajo:string, group:object[]|null, tab:object|null, soloEn:'reporte'|'tabulado'|null}[]}
 */
export function unirLegajos(repGroups, tabByLegajo, cuentaDelTabulado) {
  const out = [];
  for (const [legajo, group] of repGroups) {
    const tab = tabByLegajo.get(legajo) ?? null;
    out.push({ legajo, group, tab, soloEn: tab ? null : 'reporte' });
  }
  for (const [legajo, tab] of tabByLegajo) {
    if (!repGroups.has(legajo) && cuentaDelTabulado(tab)) out.push({ legajo, group: null, tab, soloEn: 'tabulado' });
  }
  return out;
}

/**
 * Cuántos **empleados distintos** hay en un set de filas del Tabulado.
 *
 * No es `rows.length`: el Tabulado trae una fila por liquidación, así que un
 * legajo con la mensual y la baja del mismo mes cuenta una vez, no dos. El KPI
 * "Legajos cruzados" del hero y los textos del wizard mostraban el largo crudo
 * de `parsedRows` y salía inflado — misma regla que los cruces, esta vez en un
 * número de pantalla.
 *
 * Las filas sin legajo no cuentan como un empleado más: `keyFn` devuelve `''`
 * para una celda vacía y acá se descartan, igual que en `groupRowsByLegajo`.
 *
 * @returns {number} cantidad de claves de legajo distintas (0 si no hay con qué contar)
 */
export function countUniqueLegajos(rows, legajoColumn, opts) {
  return uniqueLegajos(rows, legajoColumn, opts).length;
}

/** Los legajos distintos de un set de filas, con la misma regla que `countUniqueLegajos`. */
export function uniqueLegajos(rows, legajoColumn, { keyFn = makeLegajoKey() } = {}) {
  if (!Array.isArray(rows) || !legajoColumn) return [];
  const ids = new Set();
  for (const row of rows) {
    const id = keyFn(row[legajoColumn]);
    if (id) ids.add(id);
  }
  return [...ids];
}

/**
 * Los legajos DISTINTOS de las filas que cumplen `pred`, sin vacíos y en el orden en que aparecen. Es lo que
 * cada control del paquete Meta4 publica como `legajosAlerta`: la misma cuenta que su `conteos.alertas`, pero
 * con quiénes son, para que la pantalla de resultados cuente cada legajo UNA vez aunque salga en varios controles.
 * `col` es el nombre del campo del legajo en la fila (las filas del paquete ya traen la clave del cliente).
 *
 * @returns {string[]}
 */
export function legajosDeFilas(filas, pred = f => f.alerta, col = 'legajo') {
  const out = new Set();
  for (const f of filas || []) {
    if (!pred(f)) continue;
    const k = f[col];
    if (k !== null && k !== undefined && String(k) !== '') out.add(String(k));
  }
  return [...out];
}

/**
 * La última liquidación del grupo — de donde salen los datos de ficha del
 * empleado (nombre, centro de costo, fecha de pago), que no se suman.
 */
export function lastRow(group) {
  return Array.isArray(group) && group.length ? group[group.length - 1] : null;
}
