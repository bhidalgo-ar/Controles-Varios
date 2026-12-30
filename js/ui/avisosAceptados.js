// avisosAceptados.js — El bloque para aceptar un aviso y sacarlo del color, o volver a marcarlo.
//
// Qué se puede aceptar y qué cambia lo decide js/controls/aceptados.js; acá se dibuja y se avisa qué eligió el
// liquidador. Quien lo monta guarda y vuelve a armar la pantalla: el color cambia en todos lados a la vez.

import { textoAceptado } from '../controls/aceptados.js';
import { periodToLabel } from '../utils/dates.js';
import { showConfirm } from './toast.js';
import { mensajeError } from '../utils/mensajeError.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Más que esto y el resto se pliega. */
const VISIBLES = 8;
const NOTA_MAX = 300;

/** Qué pasa al aceptar, según hasta dónde vale. */
const EFECTO = {
  mes: (period) => `Lo que aceptes deja de contar para el color de ${periodToLabel(period)}, en esta corrida y en las próximas de este mes.`,
  cliente: () => 'Si lo aceptás, deja de contar para el color de esta corrida y de las próximas corridas de este cliente.',
  'año': (period) => `Lo que aceptes deja de contar para el color de esta corrida y de las próximas de ${String(period).slice(0, 4)}.`,
};

/** Las filas, con las que pasan de `VISIBLES` adentro de un desplegable. */
function listaHtml(items, fila, resto) {
  const ul = (xs) => `<ul class="aceptar__lista">${xs.map(fila).join('')}</ul>`;
  if (items.length <= VISIBLES) return items.length ? ul(items) : '';
  const n = items.length - VISIBLES;
  return `${ul(items.slice(0, VISIBLES))}
    <details class="aceptar__resto"><summary>${n === 1 ? `Ver 1 ${resto} más` : `Ver ${n} ${resto}s más`}</summary>${ul(items.slice(VISIBLES))}</details>`;
}

/**
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {{ controlId:string, label:string, avisos:{id:string, texto:string, alcance:string}[] }[]} opts.grupos  uno por control
 * @param {{ period:string, createdAt:string, aceptados?:object[] }} opts.run
 * @param {boolean} [opts.soloLectura]          la corrida ya está marcada como revisada
 * @param {Map<string,string>} opts.borradores  notas escritas y todavía sin aceptar: volver a armar la pantalla no las pierde
 * @param {(marcas:object[], clave:string|null) => Promise<void>} opts.guardar  `clave`: el aviso, si fue uno solo
 * @returns {string}  el nombre del bloque, para quien lo pliega: qué hay adentro y cuántos
 */
export function montarAvisosAceptables(host, { grupos, run, soloLectura = false, borradores, guardar }) {
  const marcas = new Map((run.aceptados || []).filter(m => m.aceptado).map(m => [`${m.controlId}|${m.id}`, m]));
  const avisos = grupos.flatMap(g => g.avisos.map(a => {
    const clave = `${g.controlId}|${a.id}`;
    return { ...a, controlId: g.controlId, clave, marca: marcas.get(clave) || null };
  }));
  const porClave = new Map(avisos.map(a => [a.clave, a]));
  const pendientesDe = (controlId) => avisos.filter(a => a.controlId === controlId && !a.marca);

  const filaPendiente = (a) => `
    <li>
      <span class="aceptar__texto">${esc(a.texto)}</span>
      ${soloLectura ? '' : `
        <span class="aceptar__accion">
          <label><span class="sr-only">Nota, opcional. ${esc(a.texto)}</span>
            <input type="text" class="form-input" data-nota="${esc(a.clave)}" maxlength="${NOTA_MAX}" placeholder="Nota (opcional)" value="${esc(borradores.get(a.clave) || '')}"></label>
          <button type="button" class="btn btn--sm btn--secondary" data-aceptar-aviso="${esc(a.clave)}" aria-label="${esc(`Aceptar. ${a.texto}`)}">Aceptar aviso</button>
        </span>`}
    </li>`;
  /** Lo que ya venía aceptado de otra corrida: de qué mes viene. */
  const deDonde = (m) => (String(m.at) < String(run.createdAt || '') ? ` Viene de una corrida anterior, de ${periodToLabel(m.period)}.` : '');
  const filaAceptada = (a) => `
    <li>
      <span class="aceptar__texto">${esc(a.texto)} <em>${esc(textoAceptado(a.marca) + deDonde(a.marca))}</em></span>
      ${soloLectura ? '' : `<span class="aceptar__accion"><button type="button" class="btn btn--sm btn--ghost" data-remarcar="${esc(a.clave)}" aria-label="${esc(`Volver a marcar. ${a.texto}`)}">Volver a marcar</button></span>`}
    </li>`;

  const grupoHtml = (g) => {
    const pendientes = pendientesDe(g.controlId), aceptadas = avisos.filter(a => a.controlId === g.controlId && a.marca);
    return `
      <section class="aceptar__grupo" aria-label="${esc(g.label)}">
        ${grupos.length > 1 ? `<h4>${esc(g.label)}</h4>` : ''}
        ${pendientes.length && !soloLectura ? `<p class="aceptar__efecto">${esc(EFECTO[pendientes[0].alcance](run.period))}
          ${pendientes.length > VISIBLES ? `<button type="button" class="btn btn--sm btn--secondary" data-aceptar-todos="${esc(g.controlId)}">Aceptar todos (${pendientes.length})</button>` : ''}</p>` : ''}
        ${listaHtml(pendientes, filaPendiente, 'aviso')}
        ${aceptadas.length ? `${pendientes.length ? `<h5>Aceptados · ${aceptadas.length}</h5>` : ''}${listaHtml(aceptadas, filaAceptada, 'aceptado')}` : ''}
      </section>`;
  };

  host.innerHTML = `
    <section class="aceptar" tabindex="-1" aria-label="Avisos que podés aceptar">
      <p class="alert alert--danger" role="alert" data-error hidden></p>
      ${grupos.map(grupoHtml).join('')}
      ${soloLectura ? '<p class="aceptar__efecto">La corrida está marcada como revisada. Para cambiar un aviso, primero volvela a borrador.</p>' : ''}
    </section>`;

  let guardando = false;
  async function marcar(elegidos, aceptado) {
    if (guardando) return;
    guardando = true;
    const at = new Date().toISOString();
    try {
      await guardar(elegidos.map(a => ({ controlId: a.controlId, id: a.id, aceptado, alcance: a.alcance, period: run.period,
        nota: aceptado ? (borradores.get(a.clave) || '').trim() : '', at })), elegidos.length === 1 ? elegidos[0].clave : null);
    } catch (err) {
      const error = host.querySelector('[data-error]');
      error.textContent = `No se guardó el cambio. ${mensajeError(err)}`;
      error.hidden = false;
    } finally {
      guardando = false;
    }
  }

  host.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.aceptarAviso) marcar([porClave.get(b.dataset.aceptarAviso)], true);
    else if (b.dataset.remarcar) marcar([porClave.get(b.dataset.remarcar)], false);
    else if (b.dataset.aceptarTodos) {
      const todos = pendientesDe(b.dataset.aceptarTodos);
      if (await showConfirm(`¿Aceptar los ${todos.length} avisos? Cada uno queda con la nota que le hayas escrito.`, { confirmLabel: 'Aceptar todos' })) marcar(todos, true);
      else b.focus();
    }
  };
  host.oninput = (e) => { if (e.target.dataset.nota) borradores.set(e.target.dataset.nota, e.target.value); };
  // Enter en la nota acepta ese aviso: es el único botón de su renglón.
  host.onkeydown = (e) => { if (e.key === 'Enter' && e.target.dataset.nota) { e.preventDefault(); marcar([porClave.get(e.target.dataset.nota)], true); } };
  const sinAceptar = avisos.filter(a => !a.marca).length;
  return sinAceptar ? `Avisos que podés aceptar · ${sinAceptar}` : `Avisos aceptados · ${avisos.length}`;
}

/** El foco al botón del aviso que se acaba de cambiar (o al bloque): la pantalla se armó de nuevo y si no se pierde. */
export function enfocarAviso(host, clave) {
  if (!host) return;
  const destino = [...host.querySelectorAll('[data-aceptar-aviso], [data-remarcar]')].find(b => (b.dataset.aceptarAviso || b.dataset.remarcar) === clave)
    || host.querySelector('.aceptar');
  for (let plegado = destino.closest('details'); plegado; plegado = plegado.parentElement.closest('details')) plegado.open = true;
  destino.focus({ preventScroll: true });
}
