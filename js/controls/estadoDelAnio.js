// estadoDelAnio.js — El año de un cliente: un renglón por control, una columna por mes (D-166)
//
// Módulo puro. Qué renglones van, qué dice cada celda y la frase de arriba. El color y el número salen del mismo
// resumen que las demás pantallas: acá no se decide si un control cerró.

import { enGrupos } from './elegirControles.js';

export const mesesDelAnio = (anio) => Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`);

// Un amarillo sin ninguna diferencia es uno que no comparó todo (D-107): no «tuvo diferencias».
const conDiferencias = (e) => e.tier === 'error' || (e.tier === 'warn' && (e.summary?.unitsWithDiff || 0) > 0);

/**
 * Los renglones, agrupados. Entra el control que se corrió alguna vez: con todos los que se le ofrecen, un cliente
 * de Meta4 tendría veintiuno en blanco. Los que no se corrieron nunca se devuelven aparte para decirlo, porque
 * «nadie lo corrió» también es una respuesta.
 *
 * @param {object[]} controles   los que se le ofrecen al cliente más los que tengan algún resultado
 * @param {Set<string>} corridos ids con algún resultado guardado, de cualquier año, borrador o definitivo
 * @returns {{ grupos: Array<[string, object[]]>, sinCorrer: object[] }}
 */
export function renglones(controles, corridos) {
  const usa = controles.filter(c => corridos.has(c.id));
  const paquete = usa.filter(c => c.paquete);
  return {
    grupos: [...enGrupos(usa.filter(c => !c.paquete), c => c.id), ...(paquete.length ? [['Controles del paquete', paquete]] : [])],
    sinCorrer: controles.filter(c => !corridos.has(c.id)),
  };
}

/** ¿Este control tuvo diferencias en alguno de esos meses? */
export function tuvoDiferencias(controlId, meses, porMes) {
  return meses.some(m => { const e = porMes.get(m)?.get(controlId); return !!e && !e.borrador && conDiferencias(e); });
}

/** Lo que va escrito en la celda y lo que significa. El número es cuántos legajos (o la unidad del control) no cerraron. */
export function celda(e) {
  if (!e) return { clase: 'sin', texto: '–', dice: 'sin correr' };
  if (e.borrador) return { clase: 'borrador', texto: '', dice: 'hay una corrida en borrador, falta marcarla como revisada' };
  const n = e.summary?.unitsWithDiff || 0;
  if (e.tier === 'ok') return { clase: 'ok', texto: '', dice: 'sin diferencias' };
  if (e.tier === 'unchecked') return { clase: 'unchecked', texto: '', dice: 'sin controlar' };
  if (e.summary?.sinMovimientos) return { clase: 'neutral', texto: '', dice: 'sin movimientos en el mes' };
  if (e.tier === 'info') return { clase: 'neutral', texto: '', dice: 'reporte generado' };
  if (!n) return { clase: e.tier, texto: '!', dice: e.tier === 'error' ? 'no pasó el control' : 'no se pudo comparar todo' };
  // El que nunca llega al rojo (Vencimientos) puede estar muy por encima del umbral.
  if (e.tier === 'warn' && e.summary.semaforoCeiling === 'warn') return { clase: 'warn', texto: String(n), dice: `${n} con avisos` };
  return { clase: e.tier, texto: String(n), dice: `${n} con diferencia${e.tier === 'warn' ? ', dentro del umbral' : ''}` };
}

/**
 * Lo que se lee de un vistazo, contado: cómo cerró el último mes con corridas y cuál fue el peor del año.
 * @returns {{ soloReportes: true } | { ultimo: { mes, con, sin, total }, peor: { mes, con, sin, total } | null } | null}  `peor` sólo si hay más de un mes
 *   con diferencias y uno solo es el que más tuvo
 */
export function deUnVistazo(meses, porMes) {
  const revisadas = (mes) => [...(porMes.get(mes)?.values() || [])].filter(e => !e.borrador);
  const cuenta = meses.map(mes => {
    const celdas = revisadas(mes).filter(e => e.tier !== 'info');
    return { mes, con: celdas.filter(conDiferencias).length, sin: celdas.filter(e => e.tier === 'unchecked').length, total: celdas.length };
  }).filter(m => m.total > 0);
  if (!cuenta.length) return meses.some(m => revisadas(m).length) ? { soloReportes: true } : null;
  const max = Math.max(...cuenta.map(m => m.con)), peores = cuenta.filter(m => m.con === max);
  return { ultimo: cuenta.at(-1), peor: max > 0 && peores.length === 1 && cuenta.filter(m => m.con > 0).length > 1 ? peores[0] : null };
}
