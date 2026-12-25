// mesElegido.js — El mes con el que está trabajando el analista
//
// Lo elige en el inicio («‹ Noviembre 2026 ›») o corriendo un control de ese mes, y las demás pantallas arrancan ahí: sin
// esto el asistente arrancaba siempre en el mes de hoy, y al volver al inicio el cliente recién corrido figuraba «Sin
// correr». Vive en memoria a propósito: al abrir la app de nuevo se arranca en el mes actual.

import { currentPeriod, periodOptions } from './dates.js';

let elegido = null;

/** @returns {string|null} 'AAAA-MM', o `null` si en esta visita nadie eligió un mes */
export const mesElegido = () => elegido;

export function elegirMes(period) {
  elegido = period || null;
}

/** El mes en el que arranca el asistente. Si el elegido no está entre los que ofrece el Paso 3, el actual. */
export function mesDeLaCorrida() {
  return periodOptions().some(p => p.value === elegido) ? elegido : currentPeriod();
}
