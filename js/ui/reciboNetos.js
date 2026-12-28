// reciboNetos.js — La liquidación de los dos meses de un legajo, hacia abajo: un concepto por renglón (D-220).
//
// La dibujan igual la revisión de a un caso, los motivos y el Detalle de la Variación de netos. Qué entra en cada parte
// lo decide js/controls/reciboNetos.js; acá no se suma nada.

import { formatAmount } from '../utils/currency.js';
import { periodToShortLabel } from '../utils/dates.js';
import { leerRecibo, fraseDeRecibo } from '../controls/reciboNetos.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const conSigno = (v) => `${v > 0 ? '+' : ''}${formatAmount(v)}`;
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const monto = (v) => (v ? formatAmount(v) : '—');

/** Los bloques que entran al neto que se compara; el resto es lo que el control deja afuera. */
const SE_COMPARA = new Set(['haberes', 'descuentos', 'ajustes']);

/** @param {object} recibo  lo que devuelve `leerRecibo()` */
export function reciboHtml(recibo) {
  const mes = { ant: mayuscula(periodToShortLabel(recibo.meses.ant)), act: mayuscula(periodToShortLabel(recibo.meses.act)) };
  const numeros = (x) => ['ant', 'act'].map(k => `<td class="num" data-th="${esc(mes[k])}">${monto(x[k])}</td>`).join('')
    + `<td class="num liq__dif" data-th="Diferencia">${x.dif ? conSigno(x.dif) : '—'}</td>`;
  const bloque = (b) => `
      <tr class="liq__sub"><th scope="rowgroup">${esc(b.titulo)}</th>${numeros(b)}</tr>
      ${b.lineas.map(l => `<tr class="${l.movio ? 'liq__movio' : l.dif ? '' : 'liq__igual'}">
        <th scope="row">${l.codigo ? `<span class="liq__cod">${esc(l.codigo)}</span> ` : ''}${esc(l.nombre)}</th>${numeros(l)}</tr>`).join('')}`;
  const total = (titulo, x) => `<tr class="liq__total"><th scope="row">${titulo}</th>${numeros(x)}</tr>`;
  const adentro = recibo.bloques.filter(b => SE_COMPARA.has(b.id)), afuera = recibo.bloques.filter(b => !SE_COMPARA.has(b.id));
  return `
    <table class="liq">
      <thead><tr><th scope="col">Concepto</th><th scope="col" class="num">${esc(mes.ant)}</th><th scope="col" class="num">${esc(mes.act)}</th><th scope="col" class="num">Diferencia</th></tr></thead>
      <tbody>${adentro.map(bloque).join('')}${total(afuera.length ? 'Neto que se compara' : 'Neto a cobrar', recibo.compara)}</tbody>
      ${afuera.length ? `<tbody><tr class="liq__aparte"><th scope="rowgroup" colspan="4">Lo que no se compara</th></tr>${afuera.map(bloque).join('')}${total('Neto a cobrar', recibo.neto)}</tbody>` : ''}
    </table>`;
}

/** El párrafo del control, que explica cómo llegó a cada importe: para quien lo quiera, abajo de todo. */
export const comoLoCalculoHtml = (obs) => (obs ? `<details class="liq__como"><summary>Cómo lo calculó el control</summary><p>${esc(obs)}</p></details>` : '');

/**
 * Los casos de la Variación de netos, uno abajo del otro: qué pasó y, al abrirlo, su liquidación. Con un solo legajo ya
 * viene abierta. Un legajo con dos motivos sale una sola vez: la liquidación es la misma.
 *
 * @param {object[]} casos  con `recibo: { fila, results }` (js/controls/motivos.js)
 */
export function casosConReciboHtml(casos, { visibles, conLink }) {
  const unicos = [...new Map(casos.slice(0, visibles).map(c => [c.key, c])).values()];
  return `<div class="liq-casos">${unicos.map(c => {
    const { fila, results } = c.recibo, recibo = leerRecibo(fila, results);
    return `
    <details class="liq-caso"${unicos.length === 1 ? ' open' : ''}>
      <summary><strong>${esc(c.id)}</strong> <span>${esc(fraseDeRecibo(fila, recibo))}</span></summary>
      ${reciboHtml(recibo)}
      ${conLink ? `<p><button type="button" class="motivos__caso" data-caso="${esc(c.id)}">Verlo en el Detalle</button></p>` : ''}
      ${comoLoCalculoHtml(c.detalle)}
    </details>`;
  }).join('')}</div>`;
}
