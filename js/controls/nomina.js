// nomina.js — Todos los que miró un control, no sólo los que marcó. Lo usa el mapa del bloque de motivos.
//
// La mayoría de los controles guarda una fila por cada uno que miró, pero no todos: hay los que guardan sólo lo que
// hay que revisar. Dibujar una lista incompleta como si fuera la nómina haría ver que casi todos tienen diferencia, así
// que se devuelve `null` si las filas no son la cantidad que el propio control dice que miró, o si falta alguno de los
// que marcó. Sólo para controles que cuentan legajos: el orden de los centros de costo no dice nada.

import { makeLegajoKey } from '../utils/legajo.js';

/** Las formas en que los controles escriben la clave de una fila (la misma de sus motivos). */
const claves = (results) => {
  const legajo = makeLegajoKey(results.legajoKeyMode);
  return [
    f => (f.clave != null ? String(f.clave) : ''),
    f => (f.legajo != null && f.legajo !== '' ? ((results.empresas || []).length > 1 && f.empresa ? `${f.empresa}|${legajo(f.legajo)}` : legajo(f.legajo)) : ''),
    f => (f.legajo != null && f.legajo !== '' ? String(f.legajo) : ''),
  ];
};

/**
 * @param {object} results
 * @param {object} summary   el `summarize` del control
 * @param {string[]} marcados  las claves de los casos con diferencia
 * @returns {string[] | null}  las claves, ordenadas por número
 */
export function nominaDelControl(results, summary, marcados) {
  if (summary?.unit !== 'legajo' || !(summary.unitsTotal > 0)) return null;
  const filas = [results?.rows, results?.filas, results?.empleados].find(Array.isArray);
  if (!filas) return null;
  // Dotación guarda sólo los movimientos: que sean tantos como la nómina es casualidad.
  if (results.cuenta) return null;
  for (const clave of claves(results)) {
    const todas = new Set(filas.filter(f => !f.baja).map(clave).filter(Boolean));
    if (todas.size === summary.unitsTotal && marcados.every(k => todas.has(k))) {
      return [...todas].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    }
  }
  return null;
}
