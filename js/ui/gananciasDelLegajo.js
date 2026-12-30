// gananciasDelLegajo.js — De dónde sale el cambio de Ganancias de un legajo: cada liquidación de los dos meses y los conceptos del bruto (D-244).
//
// Lo arma el control (`detalle` de js/controls/gananciasVariaciones.js); acá no se calcula nada. Lo que el sistema no trajo se dice.

import { formatAmount } from '../utils/currency.js';
import { periodToLabel } from '../utils/dates.js';
import { sentido } from './reciboNetos.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const monto = (v) => (v === null || v === undefined ? '—' : formatAmount(v));

/**
 * @param {object} d  `results.detalle[legajo]`: `{ mesRef, liquidaciones, conceptos }`
 * @param {string} period  el mes controlado, 'AAAA-MM'
 */
export function origenHtml(d, period) {
  const antes = periodToLabel(d.mesRef), ahora = periodToLabel(period);
  const tabla = (titulo, cabezas, filas) => `<table class="liq"><thead><tr><th scope="col">${titulo}</th>${cabezas.map(t => `<th scope="col" class="num">${esc(t)}</th>`).join('')}</tr></thead><tbody>${filas}</tbody></table>`;
  const liquidaciones = [d.mesRef, period].map(m => {
    const suyas = d.liquidaciones.filter(l => l.mes === m);
    return `<tr class="liq__parte"><th scope="rowgroup" colspan="3">${esc(periodToLabel(m))}</th></tr>${suyas.map(l => `<tr><th scope="row">${esc(l.que)}</th><td class="num" data-th="Bruto gravado">${monto(l.bruto)}</td><td class="num" data-th="Impuesto retenido">${monto(l.retenido)}</td></tr>`).join('')
      || '<tr><th scope="row" colspan="3">Ninguna con bruto ni impuesto</th></tr>'}`;
  }).join('');
  const conceptos = !d.conceptos ? '<p>Los conceptos del bruto no vinieron para los dos meses.</p>'
    : !d.conceptos.length ? '<p>Ningún concepto del bruto cambió.</p>'
      : tabla('Conceptos del bruto que cambiaron', [antes, ahora, 'Diferencia'], d.conceptos.map(({ codigo, nombre, antes: a, ahora: b }) => {
        const dif = b - a;
        return `<tr><th scope="row"><span class="liq__que"><span class="liq__cod">${esc(codigo)}</span><span>${esc(nombre)}</span></span></th><td class="num" data-th="${esc(antes)}">${a ? monto(a) : '—'}</td><td class="num" data-th="${esc(ahora)}">${b ? monto(b) : '—'}</td><td class="num liq__dif${sentido(dif)}" data-th="Diferencia">${dif > 0 ? '+' : ''}${monto(dif)}</td></tr>`;
      }).join(''));
  return `<div>${tabla('Liquidaciones', ['Bruto gravado', 'Impuesto retenido'], liquidaciones)}${conceptos}</div>`;
}
