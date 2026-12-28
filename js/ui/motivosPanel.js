// motivosPanel.js — Las diferencias de un control, juntadas por lo que se repite.
//
// A la izquierda un renglón por motivo, de mayor a menor, y al final los casos sueltos; a la derecha los casos del
// que esté elegido, con su total. Quién entra en cada motivo lo decide js/controls/motivos.js: acá sólo se dibuja.

import { formatAmount } from '../utils/currency.js';
import { difDeCaso } from '../controls/motivos.js';
import { renderFormaDeDiferencias } from './formaDeDiferencias.js';
import { casosConReciboHtml } from './reciboNetos.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ent = (n) => Number(n).toLocaleString('es-AR');
const conSigno = (v) => `${v > 0 ? '+' : ''}${formatAmount(v)}`;
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** "el Tabulado" va bien en una frase; de encabezado de columna, "Tabulado". */
const encabezado = (s) => mayuscula(String(s || '').replace(/^(el|la|los|las|lo) /, ''));

/** Cuántos casos se ven de entrada; el resto, con un botón. El total siempre es el de todos. */
const VISIBLES = 8;
/** Cuántos motivos se ven de entrada. */
const MOTIVOS_VISIBLES = 6;

/** El título ya dice de qué lado está el "más": acá va cuánto. Con signo sólo si adentro hay para los dos lados. */
function textoDeSuma(m) {
  const difs = m.casos.map(difDeCaso);
  const unSentido = difs.every(d => d >= 0) || difs.every(d => d <= 0);
  return unSentido ? `Suman ${formatAmount(Math.abs(m.suma))}` : `Suma neta ${conSigno(m.suma)}`;
}

/** "3 motivos y 2 casos sueltos" · "1 motivo" · "4 casos sueltos". */
export function resumenDeMotivos({ motivos, unidadesSueltas }) {
  const partes = [];
  if (motivos.length) partes.push(`${ent(motivos.length)} ${motivos.length === 1 ? 'motivo' : 'motivos'}`);
  if (unidadesSueltas) partes.push(`${ent(unidadesSueltas)} ${unidadesSueltas === 1 ? 'caso suelto' : 'casos sueltos'}`);
  return partes.join(' y ');
}

/**
 * La tabla de los casos de un motivo, con el total de TODOS al pie aunque se vean menos. Si los casos traen su
 * liquidación (Variación de netos), va eso, uno abajo del otro: una fila de importes no dice qué pasó.
 *
 * @param {object[]} casos
 * @param {object} opts
 * @param {{a:string, b:string}} opts.lados
 * @param {{one:string}} opts.unidad
 * @param {boolean} opts.conConcepto   si los casos son de más de un concepto (y entonces no se suman)
 * @param {number} opts.visibles
 * @param {boolean} [opts.conLink]     el legajo como botón `[data-caso]`; el click lo atiende quien la dibuja
 */
export function tablaDeCasosHtml(casos, { lados, unidad, conConcepto, visibles, conLink = false }) {
  if (casos.length && casos.every(c => c.recibo)) return casosConReciboHtml(casos, { visibles, conLink });
  const conNombre = casos.some(c => c.nombre);
  const conValores = casos.some(c => c.a != null || c.b != null);
  const conCaso = casos.some(c => c.caso || c.detalle);
  const monto = (v) => (v == null ? '—' : esc(formatAmount(v)));
  const suma = (f) => (casos.some(c => f(c) != null) ? casos.reduce((s, c) => s + (f(c) ?? 0), 0) : null);
  const dif = difDeCaso;
  // Días y pesos no se suman entre conceptos distintos: el total sólo va cuando todos miden lo mismo.
  const conTotal = conValores && !conConcepto;
  // En el celular cada fila se lee como una ficha: el nombre de la columna va al lado del dato (css/results.css).
  const th = { quien: mayuscula(unidad.one), a: encabezado(lados.a), b: encabezado(lados.b) };
  const textos = 1 + (conNombre ? 1 : 0) + (conConcepto ? 1 : 0) + (conCaso ? 1 : 0);

  return `
    <div class="motivos__scroll" tabindex="0" role="region" aria-label="Casos">
    <table class="motivos__tabla">
      <thead><tr>
        <th>${esc(mayuscula(unidad.one))}</th>
        ${conNombre ? '<th>Nombre</th>' : ''}
        ${conConcepto ? '<th>Concepto</th>' : ''}
        ${conCaso ? '<th>Qué informó el control</th>' : ''}
        ${conValores ? `<th class="num">${esc(encabezado(lados.a))}</th><th class="num">${esc(encabezado(lados.b))}</th><th class="num">Diferencia</th>` : ''}
      </tr></thead>
      <tbody>${casos.slice(0, visibles).map(c => `
        <tr>
          <td data-th="${esc(th.quien)}">${conLink ? `<button type="button" class="motivos__caso" data-caso="${esc(c.id)}">${esc(c.id)}</button>` : esc(c.id)}</td>
          ${conNombre ? `<td data-th="Nombre">${esc(c.nombre || '—')}</td>` : ''}
          ${conConcepto ? `<td data-th="Concepto">${esc(c.concepto || '—')}</td>` : ''}
          ${conCaso ? `<td class="motivos__detalle">${esc(c.detalle || (c.caso ? mayuscula(c.caso) : '—'))}</td>` : ''}
          ${conValores ? `<td class="num" data-th="${esc(th.a)}">${monto(c.a)}</td><td class="num" data-th="${esc(th.b)}">${monto(c.b)}</td><td class="num motivos__dif" data-th="Diferencia">${dif(c) === null ? '—' : esc(conSigno(dif(c)))}</td>` : ''}
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td colspan="${textos}">Total · ${ent(casos.length)} ${casos.length === 1 ? 'fila' : 'filas'}</td>
        ${conValores ? (conTotal
          ? `<td class="num" data-th="${esc(th.a)}">${monto(suma(c => c.a))}</td><td class="num" data-th="${esc(th.b)}">${monto(suma(c => c.b))}</td><td class="num" data-th="Diferencia">${suma(dif) === null ? '—' : esc(conSigno(suma(dif)))}</td>`
          : '<td colspan="3"></td>') : ''}
      </tr></tfoot>
    </table>
    </div>`;
}

/**
 * @param {HTMLElement} host
 * @param {object} grupo   lo que devuelve `motivosDe()`, con al menos un motivo
 * @param {object} opts
 * @param {{one:string, many:string}} opts.unidad   el nombre de la unidad del control
 * @param {string[]|null} [opts.nomina]              todos los que miró el control, para el mapa del pie
 * @param {(id:string) => void} [opts.onCaso]        qué hacer al tocar un legajo
 */
export function renderMotivosPanel(host, grupo, { unidad, nomina = null, onCaso } = {}) {
  const items = grupo.motivos.map(m => ({ ...m, n: m.unidades }));
  if (grupo.sueltos.length) {
    items.push({
      id: 'sueltos', titulo: 'Casos sueltos, sin nada en común', pista: 'Se miran de a uno.', valor: '',
      casos: grupo.sueltos, n: grupo.unidadesSueltas, suelto: true, suma: null,
    });
  }
  let elegido = items[0].id;
  let todosLosMotivos = items.length <= MOTIVOS_VISIBLES + 1;
  let todosLosCasos = false;

  const repetidos = items.reduce((s, m) => s + m.n, 0) > grupo.unidades;
  host.innerHTML = `
    <section class="motivos">
      <div class="motivos__head">
        <h3 class="motivos__title">Por qué hay diferencias</h3>
        <p class="motivos__sub">${esc(`${ent(grupo.unidades)} ${grupo.unidades === 1 ? unidad.one : unidad.many} con diferencia: ${resumenDeMotivos(grupo)}.`)}${
          repetidos ? ` ${esc(`Un ${unidad.one} puede estar en más de un motivo.`)}` : ''}</p>
      </div>
      <div class="motivos__grid">
        <div class="motivos__lista" role="group" aria-label="Motivos"></div>
        <div class="motivos__casos" aria-live="polite"></div>
      </div>
      <div data-forma></div>
    </section>`;
  const listaEl = host.querySelector('.motivos__lista');
  const casosEl = host.querySelector('.motivos__casos');
  const forma = renderFormaDeDiferencias(host.querySelector('[data-forma]'), { items, nomina, unidad, onCaso, medida: grupo.medida,
    lados: { a: encabezado(grupo.lados.a), b: encabezado(grupo.lados.b) } });

  function pintarLista() {
    const ver = todosLosMotivos ? items : items.slice(0, MOTIVOS_VISIBLES);
    listaEl.innerHTML = ver.map(m => `
      <button type="button" class="motivo${m.suelto ? ' motivo--suelto' : ''}" data-motivo="${esc(m.id)}" aria-pressed="${m.id === elegido}">
        <span class="motivo__n">${ent(m.n)}<span>${esc(m.n === 1 ? unidad.one : unidad.many)}</span></span>
        <span class="motivo__texto">
          <strong>${esc(m.titulo)}</strong>
          ${m.pista ? `<small>${esc(m.pista)}</small>` : ''}
          ${m.suma ? `<small>${esc(textoDeSuma(m))}</small>` : ''}
        </span>
      </button>`).join('')
      + (todosLosMotivos ? '' : `<button type="button" class="btn btn--sm" data-mas-motivos>Ver los ${ent(items.length - MOTIVOS_VISIBLES)} que faltan</button>`);
  }

  function pintarCasos() {
    const m = items.find(x => x.id === elegido);
    const conConcepto = m.suelto ? m.casos.some(c => c.concepto) : (m.conceptos || []).length > 1;
    const visibles = todosLosCasos || m.casos.length <= VISIBLES + 2 ? m.casos.length : VISIBLES;

    casosEl.innerHTML = `
      ${tablaDeCasosHtml(m.casos, { lados: grupo.lados, unidad, conConcepto, visibles, conLink: !!onCaso })}
      ${visibles < m.casos.length ? `<p class="motivos__mas"><button type="button" class="btn btn--sm" data-mas-casos>Ver las ${ent(m.casos.length)} filas</button>
        <span>El total ya es el de todas.</span></p>` : ''}`;
  }

  host.onclick = (e) => {
    const m = e.target.closest('[data-motivo]');
    if (m) {
      elegido = m.dataset.motivo;
      todosLosCasos = false;
      listaEl.querySelectorAll('[data-motivo]').forEach(b => b.setAttribute('aria-pressed', String(b === m)));
      pintarCasos();
      forma?.elegir(elegido);
      return;
    }
    if (e.target.closest('[data-mas-motivos]')) { todosLosMotivos = true; pintarLista(); return; }
    if (e.target.closest('[data-mas-casos]')) { todosLosCasos = true; pintarCasos(); return; }
    const c = e.target.closest('[data-caso]');
    if (c) onCaso?.(c.dataset.caso);
  };
  pintarLista();
  pintarCasos();
}
