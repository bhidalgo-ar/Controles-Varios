// efectoDelMonto.js — Qué habría marcado la última corrida con otro monto de diferencia (D-162)
//
// Subir el monto apaga avisos todos los meses que siguen, y hasta ahora se decidía a ciegas. Acá se vuelve a contar la corrida
// guardada con el monto que se está por poner: no se recalcula ni se modifica nada, se mide de nuevo lo que ya estaba.
//
// Módulo puro: no toca la base ni la pantalla.

import { CONTROL_REGISTRY } from './registry.js';
import { normalizeTolerance, toleranceOfResults, withTolerance } from './tolerance.js';

/** Los que deciden qué es diferencia al correr y lo dejan escrito fila por fila: con otro monto hay que volver a ejecutarlos. */
export const CUENTAN_AL_CORRER = new Set(['novedades_liquidacion']);

/** ¿A este control lo mide el monto del cliente? */
export const usaElMontoDelCliente = (ctrl) => !!ctrl?.summarize && !ctrl.ownTolerance && ctrl.group?.mode !== 'Generar Reporte';

/**
 * @param {{controlId:string, results:object}[]} filas  los resultados guardados de una corrida
 * @param {number} monto  el que se está por poner
 * @returns {{ controles:{ id:string, label:string, unit:string|null, antes:number, despues:number }[], sinContar:string[],
 *   antesCon:number|null, callados:{ key:string, dif:number }[], repetida:{dif:number, n:number}|null }}
 *   `callados`: los que dejarían de marcarse. `repetida`: si varios tienen la misma diferencia, no es redondeo.
 */
export function efectoDelMonto(filas, monto) {
  const nuevo = normalizeTolerance(monto);
  const controles = [], sinContar = [], callados = [];
  let antesCon = null;
  for (const { controlId, results } of filas) {
    const ctrl = CONTROL_REGISTRY[controlId];
    if (!usaElMontoDelCliente(ctrl) || !results || results.error) continue;
    if (CUENTAN_AL_CORRER.has(controlId)) { sinContar.push(ctrl.label); continue; }
    const conQue = toleranceOfResults(results);
    let antes, despues;
    try {
      antes = withTolerance(conQue, () => ctrl.summarize(results));
      despues = withTolerance(nuevo, () => ctrl.summarize(results));
    } catch { sinContar.push(ctrl.label); continue; }   // lo guardó una versión anterior de la app
    if (antes.sinControlar || typeof antes.unitsWithDiff !== 'number') { sinContar.push(ctrl.label); continue; }
    antesCon = conQue;
    controles.push({ id: controlId, label: ctrl.label, unit: antes.unit || null, antes: antes.unitsWithDiff, despues: despues.unitsWithDiff });
    const siguen = new Set((despues.resumen?.unitKeys || []).map(u => String(u.key)));
    for (const u of antes.resumen?.unitKeys || []) {
      if (!siguen.has(String(u.key)) && typeof u.amount === 'number') callados.push({ key: String(u.key), dif: u.amount });
    }
  }
  return { controles, sinContar, antesCon, callados, repetida: masRepetida(callados) };
}

/** Con menos legajos que esto, que coincidan no dice nada. */
const MIN_IGUALES = 3;

function masRepetida(lista) {
  const cuenta = new Map();
  // Los centavos ya los tapa cualquier monto: que se repitan es redondeo.
  for (const c of lista) if (Math.abs(c.dif) >= 1) cuenta.set(c.dif.toFixed(2), (cuenta.get(c.dif.toFixed(2)) || 0) + 1);
  const [dif, n] = [...cuenta].sort((a, b) => b[1] - a[1])[0] || [];
  return n >= MIN_IGUALES ? { dif: Number(dif), n } : null;
}
