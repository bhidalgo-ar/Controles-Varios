// veredicto.js — Lo de arriba de los resultados: si la liquidación se puede liberar, y a cuánta gente marcó la corrida (D-235).
//
// El color sale de `semaforoTierOf` (js/controls/semaforo.js), nunca del `status` crudo. No se suman unidades entre controles:
// el mismo legajo marcado en cinco controles es una persona. Sin DOM.

import { uniqueLegajos } from '../controls/consolidate.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { tabuladosDelMes } from './fileTypes.js';
import { unitNames, fmtInt } from './unidades.js';

const PALABRA = {
  error: 'No liberar',
  warn: 'Liberar con reparos',
  unchecked: 'Falta controlar',
  ok: 'Listo para liberar',
  info: 'Sin controles de verificación',
};

// ── Unidades de la corrida: agrupadas, nunca sumadas entre sí ────────────────
// Un porcentaje que mezcle 100 legajos con 3 centros de costo no significa
// nada, así que el veredicto mide UNA unidad y la nombra. 'legajo' gana
// siempre que haya al menos un control por legajo (es la unidad de casi toda la
// batería y el significado que el número grande tuvo siempre); si no hay
// ninguno, gana la unidad con más controles, a igualdad la que más unidades
// verificó, y a igualdad el orden de esta lista. Las demás se leen en la línea
// de su control, cada una con su propio conteo.
const UNIT_ORDER = ['legajo', 'cc', 'cuenta', 'lista'];

const sumUnitsTotal    = ctrls => ctrls.reduce((s, c) => s + (c.summary.unitsTotal || 0), 0);

const sumUnitsWithDiff = ctrls => ctrls.reduce((s, c) => s + (c.summary.unitsWithDiff || 0), 0);

export function groupSummariesByUnit(controlSummaries) {
  const byUnit = new Map();
  for (const c of controlSummaries) {
    // Un control sin controlar no midió a nadie: no entra en los totales de ninguna unidad.
    if (c.tier === 'unchecked') continue;
    if (!c.summary.unit || c.summary.unitsTotal == null) continue;
    const list = byUnit.get(c.summary.unit) || [];
    list.push(c);
    byUnit.set(c.summary.unit, list);
  }

  const rank = unit => {
    const i = UNIT_ORDER.indexOf(unit);
    return i < 0 ? UNIT_ORDER.length : i;
  };

  return [...byUnit.entries()]
    .map(([unit, ctrls]) => ({
      unit,
      ctrls,
      unitsTotal:    sumUnitsTotal(ctrls),
      unitsWithDiff: sumUnitsWithDiff(ctrls),
      // Cuántas unidades DISTINTAS vio la corrida, para la bajada del veredicto:
      // dos controles sobre los mismos 4 empleados son 4 legajos verificados en
      // 2 controles, no 8. El summary de cada control informa cuántas unidades
      // verificó, no cuáles, así que lo más cercano que se puede afirmar es el
      // mayor de los controles — el mismo criterio que el fallback del KPI
      // de los legajos cruzados. Si dos controles miraran empleados distintos,
      // la unión sería mayor, y no hay dato para saberlo.
      unitsMax: ctrls.reduce((max, c) => Math.max(max, c.summary.unitsTotal || 0), 0),
    }))
    .sort((a, b) => {
      if (a.unit === 'legajo' || b.unit === 'legajo') return a.unit === 'legajo' ? -1 : 1;
      if (b.ctrls.length !== a.ctrls.length) return b.ctrls.length - a.ctrls.length;
      if (b.unitsTotal !== a.unitsTotal) return b.unitsTotal - a.unitsTotal;
      return rank(a.unit) - rank(b.unit);
    });
}

/**
 * Cuántas unidades distintas marcó la corrida: la unión de las claves que publica cada control (la clave del cliente, no `trim`).
 * `null` si alguno marcó y no dice a quién: el número no se aproxima sumando.
 */
function marcadas({ ctrls }) {
  const marcan = ctrls.filter(c => (c.summary.unitsWithDiff || 0) > 0);
  if (marcan.length < 2) return marcan.length ? marcan[0].summary.unitsWithDiff : 0;
  if (marcan.some(c => !c.summary.resumen?.unitKeys)) return null;
  return new Set(marcan.flatMap(c => c.summary.resumen.unitKeys.map(u => u.key))).size;
}

/**
 * Cuántos empleados cruzó la corrida: los del Tabulado (de los Tabulados, si son varias empresas), no sus filas, que son una por
 * liquidación. Si no hay Tabulado o no se puede contar, el control por legajo que miró a más: también son empleados.
 */
function legajosCruzados(grupo, runFiles, legajoKeyMode) {
  const keyFn = makeLegajoKey(legajoKeyMode);
  return new Set(tabuladosDelMes(runFiles).flatMap(f => uniqueLegajos(f.parsedRows, f.mapping?.empleadoColumn, { keyFn }))).size || grupo.unitsMax;
}

/** "3 de 48 legajos con diferencia" · "48 legajos sin diferencias". Vacío si no hay a quién contar. */
function genteDe(grupo, runFiles, legajoKeyMode) {
  if (!grupo?.unitsMax) return '';
  const n = marcadas(grupo), nombres = unitNames(grupo.unit), de = (x) => `${fmtInt(x)} ${x === 1 ? nombres.one : nombres.many}`;
  if (n === null) return '';
  const total = grupo.unit === 'legajo' ? legajosCruzados(grupo, runFiles, legajoKeyMode) : grupo.unitsMax;
  if (!n) return grupo.ctrls.every(c => c.tier === 'ok') ? `${de(total)} sin diferencias` : de(total);
  return n > total ? `${de(n)} con diferencia` : `${fmtInt(n)} de ${de(total)} con diferencia`;
}

/**
 * @param {object[]} controlSummaries  `{ row, ctrl, summary, tier }`
 * @param {object[]} runFiles          los archivos de la corrida, para contar los empleados del Tabulado
 * @param {string} [legajoKeyMode]     la clave de legajo del cliente (D-038)
 * @returns {{ tier: 'ok'|'warn'|'error'|'info', palabra: string, sinControlar: number, gente: string, unidad: string|null }}
 *   Mientras quede un control sin controlar no es verde, y si no hay otra cosa la palabra lo dice: «Falta controlar».
 */
export function veredictoDe(controlSummaries, runFiles, legajoKeyMode) {
  const n = (t) => controlSummaries.filter(c => c.tier === t).length;
  const sinControlar = n('unchecked');
  const tier = n('error') ? 'error' : n('warn') || sinControlar ? 'warn' : n('ok') ? 'ok' : 'info';
  const principal = groupSummariesByUnit(controlSummaries)[0] || null;
  return { tier, palabra: PALABRA[tier === 'warn' && !n('warn') ? 'unchecked' : tier], sinControlar,
    gente: genteDe(principal, runFiles, legajoKeyMode), unidad: principal?.unit ?? null };
}
