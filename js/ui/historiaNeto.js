// historiaNeto.js — El neto de los últimos seis meses, al lado del importe de la ficha (D-216)
//
// Dice de un vistazo si el mes es raro o si esa persona siempre cobra así. Sale de las corridas guardadas en este
// navegador: un mes que no se corrió, o en el que el legajo no estaba, deja su lugar vacío. No se dibuja en cero, que se
// leería como "ese mes no cobró". Sin ningún mes anterior no hay nada con qué comparar y no se muestra.

import { formatAmount } from '../utils/currency.js';
import { periodToLabel } from '../utils/dates.js';

const MESES = 6;
const ANCHO = 13, PASO = 18, ALTO = 34;

/** Los seis meses que terminan en `period`, del más viejo al más nuevo. */
export function ultimosMeses(period) {
  if (!/^\d{4}-\d{2}$/.test(period ?? '')) return [];
  const [anio, mes] = period.split('-').map(Number);
  return Array.from({ length: MESES }, (_, i) => {
    const d = new Date(Date.UTC(anio, mes - MESES + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

/**
 * @param {{ period: string, results: object }[]} historia  corridas anteriores de Control de Netos, una por mes
 * @param {string} period                                   el mes que se está mirando
 * @returns {(fila: object) => (number|null)[]} los seis netos de un legajo, `null` donde no hay dato
 */
export function lectorDeNetos(historia, period) {
  const clave = (r) => `${r.empresa}|${r.legajo}`;
  const porMes = new Map((historia || []).map(h =>
    [h.period, new Map((h.results?.rows || []).map(r => [clave(r), r.netoLiquidado ?? null]))]));
  return (fila) => ultimosMeses(period).map(m =>
    (m === period ? fila.netoLiquidado : porMes.get(m)?.get(clave(fila))) ?? null);
}

const mesEnPalabras = (period) => periodToLabel(period).split(' ')[0].toLowerCase();

/** Las barras, o '' si no hay ningún mes anterior con dato. La del mes va en rojo sólo si su importe también. */
export function historiaNetoHtml(netos, period, { conDiferencia = false } = {}) {
  const meses = ultimosMeses(period);
  if (!meses.length || !netos.slice(0, -1).some(n => n !== null)) return '';
  const max = Math.max(...netos.map(n => n ?? 0));
  if (!(max > 0)) return '';

  const barras = netos.map((n, i) => {
    if (n === null) return '';
    const alto = Math.max(1, Math.round((Math.max(n, 0) / max) * (ALTO - 2)));
    const clase = i < MESES - 1 ? '' : conDiferencia ? ' class="es-el-mes con-dif"' : ' class="es-el-mes"';
    return `<rect${clase} x="${i * PASO}" y="${ALTO - alto}" width="${ANCHO}" height="${alto}" rx="2"/>`;
  }).join('');
  const detalle = meses.map((m, i) => `${mesEnPalabras(m)} ${netos[i] === null ? 'sin dato' : formatAmount(netos[i])}`).join(', ');

  return `
    <span class="historia-neto" role="img" aria-label="Neto por mes: ${detalle}" title="${detalle}">
      <svg viewBox="0 0 ${PASO * (MESES - 1) + ANCHO} ${ALTO}" aria-hidden="true">${barras}</svg>
      <span class="historia-neto__pie">Neto, ${mesEnPalabras(meses[0])} a ${mesEnPalabras(period)}</span>
    </span>`;
}
