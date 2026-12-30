// reciboNetos.js — Qué pasó con el neto de un legajo y su liquidación de los dos meses (D-220, D-230).
//
// Primero el resumen, que alcanza para decidir; la cuenta, un concepto por renglón, para quien la abra. Lo dibujan igual la
// solapa «Controles», los motivos y el Detalle. Qué entra en cada parte lo decide js/controls/reciboNetos.js; acá no se suma nada.

import { formatAmount } from '../utils/currency.js';
import { periodToLabel, periodToShortLabel } from '../utils/dates.js';
import { leerRecibo, resumenDeRecibo, tituloConMes, conPorcentaje } from '../controls/reciboNetos.js';
import { textoDeLegajo } from '../controls/datosDelLegajo.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const conSigno = (v) => `${v > 0 ? '+' : ''}${formatAmount(v)}`;
/** El % no se separa de su número al cortar el renglón. */
export const enPorciento = (texto) => esc(texto).replace(/ %/g, '\u00a0%');
/** Lo que sube y lo que baja van de distinto color; el signo queda siempre (D-232). */
export const sentido = (v) => (v > 0 ? ' sube' : v < 0 ? ' baja' : '');
const monto = (v) => (v ? formatAmount(v) : '—');
/** Lo que no estaba el mes anterior no tiene porcentaje: es nuevo. Contra unos pocos pesos, el número exacto no dice nada. */
const varia = (x) => (!x.dif ? '—' : x.ant === 0 ? 'nuevo' : x.pct === null ? '—' : x.pct > 999 ? '&gt; 999 %' : conPorcentaje(x.pct));

/**
 * Un renglón por parte del neto, y en cada uno los conceptos que cambiaron con su más o su menos (D-231).
 * @param {object} resumen  lo que devuelve `resumenDeRecibo()`
 */
export function resumenHtml(resumen, { titulo = true } = {}) {
  return `${titulo ? `<strong>${esc(resumen.titulo)}</strong>` : ''}
    ${resumen.causas.length ? `<ul class="porque">${resumen.causas.map(c => `<li${c.conceptos[0].nombre ? '' : ' class="porque__solo"'}><b>${esc(c.nombre)}</b> <span class="porque__que">${c.conceptos.map(x => `<span><span>${enPorciento(x.nombre)}</span> <span class="num${sentido(x.dif)}">${conSigno(x.dif)}</span></span>`).join(' ')}</span></li>`).join('')}</ul>` : ''}
    ${resumen.aparte ? `<p class="porque__motivo">${enPorciento(resumen.motivo)}</p>` : ''}`;
}

/** @param {object} recibo  lo que devuelve `leerRecibo()` */
export function reciboHtml(recibo) {
  const mes = { ant: periodToLabel(recibo.meses.ant), act: periodToLabel(recibo.meses.act) };
  // En el celular el mes va arriba de cada importe y el nombre largo no entra.
  const corto = (p) => periodToShortLabel(p).replace(/^./, c => c.toUpperCase()) + ` ${String(p || '').slice(0, 4)}`;
  const numeros = (x) => ['ant', 'act'].map(k => `<td class="num" data-th="${esc(corto(recibo.meses[k]))}">${monto(x[k])}</td>`).join('')
    + `<td class="num liq__dif${sentido(x.dif)}" data-th="Diferencia">${x.dif ? conSigno(x.dif) : '—'}</td><td class="num liq__pct" data-th="Variación">${varia(x)}</td>`;
  const renglon = (l) => `<tr class="${l.movio ? 'liq__movio' : l.dif ? '' : 'liq__igual'}">
        <th scope="row"><span class="liq__que"><span class="liq__cod">${esc(l.codigo)}</span><span>${esc(l.nombre)}</span></span></th>${numeros(l)}</tr>`;
  const bloque = (b) => `${b.titulo ? `<tr class="liq__sub"><th scope="rowgroup">${esc(b.titulo)}</th>${numeros(b)}</tr>` : ''}${b.lineas.map(renglon).join('')}`;
  const parte = (p, bloques = p.bloques) => `<tr class="liq__parte"><th scope="rowgroup">${esc(p.titulo)}</th>${numeros(p)}</tr>${bloques.map(bloque).join('')}`;
  const total = `<tr class="liq__total"><th scope="row">Neto a cobrar</th>${numeros(recibo.neto)}</tr>`;
  const tabla = (filas) => `<table class="liq liq--mes">
      <colgroup><col><col class="liq__c"><col class="liq__c"><col class="liq__c"><col class="liq__p"></colgroup>
      <thead><tr><th scope="col">Concepto</th><th scope="col" class="num">${esc(mes.ant)}</th><th scope="col" class="num">${esc(mes.act)}</th><th scope="col" class="num">Diferencia</th><th scope="col" class="num">Variación</th></tr></thead>
      <tbody>${filas}</tbody></table>`;
  // A lo ancho entran dos columnas: lo de todos los meses, y al lado lo demás. Si no hay nada más, los haberes y los descuentos.
  const [primera, ...otras] = recibo.partes, [haberes, ...resto] = primera?.bloques || [];
  const [izq, der] = !primera ? ['', ''] : otras.length ? [parte(primera), otras.map(p => parte(p)).join('')]
    : resto.length ? [parte(primera, [haberes]), resto.map(bloque).join('')] : ['', parte(primera)];
  return `<div class="liq-ancho">${izq ? `<div class="liq-par">${tabla(izq)}${tabla(der + total)}</div>` : tabla(der + total)}</div>`;
}

/** El párrafo del control, que explica cómo llegó a cada importe: para quien lo quiera, abajo de todo. */
export const comoLoCalculoHtml = (obs) => (obs ? `<details class="liq__como"><summary>Cómo lo calculó el control</summary><p>${esc(obs)}</p></details>` : '');

/**
 * Los casos de la Variación de netos, uno abajo del otro: quién es, qué pasó y, al abrirlo, su liquidación. Con un solo
 * legajo ya viene abierta. Un legajo con dos motivos sale una sola vez: la liquidación es la misma.
 *
 * @param {object[]} casos  con `recibo: { fila, results }` (js/controls/motivos.js)
 */
export function casosConReciboHtml(casos, { visibles, conLink }) {
  const unicos = [...new Map(casos.slice(0, visibles).map(c => [c.key, c])).values()];
  return `<div class="liq-casos">${unicos.map(c => {
    const { fila, results } = c.recibo, recibo = leerRecibo(fila, results), resumen = resumenDeRecibo(fila, recibo);
    const datos = textoDeLegajo(results.datosLegajo?.[fila.legajo], results.period);
    return `
    <details class="liq-caso"${unicos.length === 1 ? ' open' : ''}>
      <summary><span class="liq-caso__quien"><strong>${esc(c.id)}</strong> ${esc(c.nombre || '')}${datos ? ` <small>${esc(datos)}</small>` : ''}</span>
        <span class="liq-caso__que">${enPorciento(tituloConMes(resumen))}</span></summary>
      ${resumenHtml(resumen, { titulo: false })}
      ${reciboHtml(recibo)}
      ${conLink ? `<p><button type="button" class="motivos__caso" data-caso="${esc(c.id)}">Verlo en el Detalle</button></p>` : ''}
      ${comoLoCalculoHtml(c.detalle)}
    </details>`;
  }).join('')}</div>`;
}
