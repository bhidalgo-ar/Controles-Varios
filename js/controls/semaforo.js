// semaforo.js — Reglas y helpers compartidos del "semáforo" de estado por control
//
// Regla (ver appConfig.semaforoThresholdPct, default 2 — configurable a futuro):
//   0% de unidades con diferencia            → 'ok'
//   > 0% y <= threshold% de unidades con dif  → 'warn'
//   > threshold% de unidades con diferencia   → 'error'
//
// "Unidad" depende del control: legajo en la mayoría, centro de costo (CC) en
// Rendimiento vs Tabulado / Rendimiento vs Asiento. Cada summarize*() calcula
// su propio unitsTotal/unitsWithDiff — este módulo sólo aplica la regla y
// ofrece un helper común para recorrer filas y sacar unitsWithDiff/diffTotalAmount/worstCase.

import { isDiff } from './tolerance.js';

export const DEFAULT_SEMAFORO_THRESHOLD_PCT = 2;

/**
 * @param {number|null} unitsWithDiff
 * @param {number|null} unitsTotal
 * @param {number} thresholdPct
 * @returns {'ok'|'warn'|'error'}
 */
export function computeSemaforoStatus(unitsWithDiff, unitsTotal, thresholdPct = DEFAULT_SEMAFORO_THRESHOLD_PCT) {
  if (!unitsTotal || !unitsWithDiff || unitsWithDiff <= 0) return 'ok';
  const pct = (unitsWithDiff / unitsTotal) * 100;
  return pct > thresholdPct ? 'error' : 'warn';
}

/**
 * El color de un control a partir de su `summary` — la única forma en que una
 * pantalla tiene que pintarlo (las cinco pantallas repetían este ternario).
 *
 *   - `summary.sinControlar: true` → 'unchecked' ("Sin controlar"). Lo declara el control que no
 *     corrió o que corrió sin poder comparar a nadie. NO es rojo —el rojo significa "hay
 *     diferencias"— y tampoco cuenta como aprobado: es un estado propio (D-118).
 *   - `summary.sinMovimientos` (texto) → 'info': en el mes no hubo nada de lo que mira este control, y pudo comprobarlo. No es
 *     un caso para resolver ni un control que faltó (D-234). Lo arma `sinMovimientosDe`.
 *   - `status: 'error'` cortocircuita a 'error'; sin `unitsTotal` → 'info', o 'warn' si el control declaró ese piso.
 *   - `unitsTotal: 0` sin diferencias ni piso declarado → 'unchecked': no miró a nadie (D-140).
 *   - si no, `computeSemaforoStatus` sobre la unidad declarada.
 *   - `summary.semaforoFloor: 'warn'` (opcional) impide el verde: lo declara el
 *     control que no pudo comparar ninguna unidad (GTN de GSMA sin ER Net Paid
 *     en ningún empleado, D-107). Un control que no controló nada no sale
 *     aprobado; si ya había diferencias, el color no cambia.
 *   - `summary.semaforoFloor: 'error'` (opcional) pinta rojo aunque la cuenta
 *     de unidades dé menos: lo declara el control con un hallazgo que frena por
 *     sí solo (una paga de la desglosada que no balancea en el 22 del paquete
 *     Meta4, criterio de Guille del 05/12/2026).
 *   - `summary.semaforoCeiling: 'warn'` (opcional) impide el rojo de las
 *     diferencias: lo declara el control que avisa sin frenar (Vencimientos del
 *     paquete Meta4, criterio de Guille del 04/12/2026). No tapa un `status:
 *     'error'`, que es que el control no corrió.
 *
 * @param {object|null} summary
 * @param {number} thresholdPct
 * @returns {'ok'|'warn'|'error'|'info'|'unchecked'}
 */
export function semaforoTierOf(summary, thresholdPct = DEFAULT_SEMAFORO_THRESHOLD_PCT) {
  if (!summary) return 'info';
  if (summary.sinControlar) return 'unchecked';
  if (summary.status === 'error') return 'error';
  if (summary.sinMovimientos) return 'info';
  // El que genera un reporte no cuenta unidades, pero puede pedir que no lo suban todavía: eso no va en gris (D-184).
  if (summary.unitsTotal == null) return summary.semaforoFloor === 'warn' ? 'warn' : 'info';
  // Red de contención (D-140): contó en su unidad y no hubo ninguna. Cero sobre cero no es "todo bien", es
  // que no se miró a nadie. El control que sabe explicar ese cero lo hace con `semaforoFloor`.
  if (summary.unitsTotal === 0 && !summary.unitsWithDiff && !summary.semaforoFloor) return 'unchecked';
  const tier = computeSemaforoStatus(summary.unitsWithDiff, summary.unitsTotal, thresholdPct);
  if (tier === 'error' && summary.semaforoCeiling === 'warn') return 'warn';
  if (summary.semaforoFloor === 'error') return 'error';
  return tier === 'ok' && summary.semaforoFloor === 'warn' ? 'warn' : tier;
}

/**
 * Lo que va en el `summary` de un control que no tuvo nada para comparar en el mes. El control lo declara con `sinMovimientos`
 * en su resultado, y sólo si de verdad lo comprobó. Si corrió sin alguna tabla, o le quedó algo sin leer, no se puede afirmar:
 * sigue siendo un aviso para mirar (D-234).
 * @param {object} results
 * @returns {{sinMovimientos:string}|{semaforoFloor:'warn'}}
 */
export function sinMovimientosDe(results) {
  const falto = [results.sinMirar, results.fueraDeLegajo].some(xs => xs?.length);
  if (!results.sinMovimientos || falto) return { semaforoFloor: 'warn' };
  // El detalle entre paréntesis (dónde se buscó) queda para la ficha del control: acá va una frase.
  const t = String(results.sinDato).replace(/ \((?:[^()]|\([^()]*\))*\)\.$/, '.');
  return { sinMovimientos: t.charAt(0).toUpperCase() + t.slice(1) };
}

/**
 * Qué marca lleva un `summary` según cuánto se pudo comparar de verdad (D-140). Todo control que cruza
 * dos archivos la usa, así ninguno vuelve a decidir por su cuenta cuándo el verde está permitido:
 *
 *   - no se comparó nada        → `{ sinControlar: true }`: ni verde ni rojo.
 *   - se comparó sólo una parte → `{ semaforoFloor: 'warn' }`: nunca verde; con diferencias, manda el color
 *     de las diferencias.
 *   - se comparó todo           → `{}`.
 *
 * El que está en UN SOLO archivo no es "sin comparar": es una diferencia, y va en `unitsWithDiff`. Acá se
 * cuenta lo que quedó afuera por otro motivo (columna sin asignar, importe vacío, categoría que no está en
 * la escala).
 *
 * @param {{compared:number, uncompared?:number}} cuenta  en la unidad del control, o en la que tenga sentido
 *        para lo que faltó (campos, empresas): sólo importa si es cero o no
 * @returns {{sinControlar?:true, semaforoFloor?:'warn'}}  para desparramar en el `summary`
 */
export function coverageFlags({ compared, uncompared = 0 }) {
  if (!(compared > 0)) return { sinControlar: true };
  return uncompared > 0 ? { semaforoFloor: 'warn' } : {};
}

/**
 * Recorre `rows` y calcula, para uno o más campos numéricos de diferencia por
 * fila, las 3 métricas que necesita el hero de resultados:
 *   - unitsWithDiff:   filas con al menos un campo fuera de tolerancia
 *   - diffTotalAmount: suma de los valores absolutos de todos los campos con diferencia
 *   - worstCase:       {label, amount} de la diferencia individual más grande (con signo)
 *
 * @param {Array<object>} rows
 * @param {Array<{key:string, get:(row:object)=>(number|null), threshold?:number, label?:string}>} fields
 * @param {(row:object, field:object) => string} labelFn
 */
export function diffStats(rows, fields, labelFn) {
  let unitsWithDiff = 0;
  let diffTotalAmount = 0;
  let worstCase = null;

  for (const row of rows) {
    let rowHasDiff = false;
    for (const f of fields) {
      const v = f.get(row);
      if (v === null || v === undefined) continue;
      const abs = Math.abs(v);
      // Sin `threshold` explícito manda el monto de diferencia de la corrida
      // (D-069): lo pone el cliente en el panel "Umbrales" y así un control
      // nuevo que use este helper ya sale midiendo con el número correcto.
      if (!isDiff(v, f.threshold ?? undefined)) continue;
      rowHasDiff = true;
      diffTotalAmount += abs;
      if (!worstCase || abs > Math.abs(worstCase.amount)) {
        worstCase = { label: labelFn(row, f), amount: v };
      }
    }
    if (rowHasDiff) unitsWithDiff++;
  }

  return { unitsWithDiff, diffTotalAmount, worstCase };
}
