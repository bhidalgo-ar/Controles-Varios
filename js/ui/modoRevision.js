// modoRevision.js — Una diferencia por vez y cuatro respuestas, con el mouse o con el teclado.
//
// Qué entra en la cola y qué cuenta como resuelto lo decide js/controls/decisiones.js; acá se dibuja y se avisa qué
// eligió el analista. Quien lo monta guarda: si no se pudo guardar, la respuesta no se da por hecha.

import { OPCIONES, avance, decidido, respondidoAntes, conDecisiones, tituloCorto, etiquetaDe, conLoDeAntes, VARIAS } from '../controls/decisiones.js';
import { tablaDeCasosHtml } from './motivosPanel.js';
import { mensajeError } from '../utils/mensajeError.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ent = (n) => Number(n).toLocaleString('es-AR');
const enumerar = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

/** Filas que se ven de entrada en cada caso. */
const VISIBLES = 4;
const NOTA_MAX = 300;
/** Milisegundos sin escuchar el teclado después de responder: un doble toque respondería el caso siguiente sin verlo. */
const DOBLE_TOQUE = 300;

/** El texto del botón que abre el modo, según lo que falte. */
export function textoDelBoton(cola, decisiones, soloLectura) {
  const a = avance(cola, decisiones);
  if (soloLectura || a.pendientes === 0) return 'Ver lo que decidiste';
  return a.decididos === 0 ? 'Revisar de a uno' : `Seguir revisando (${a.pendientes === 1 ? 'falta 1' : `faltan ${ent(a.pendientes)}`})`;
}

const montajes = new WeakMap();

export function cerrarModoRevision(host) {
  montajes.delete(host);
  host.replaceChildren();
}

/**
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {object[]} opts.cola               lo que devuelve `colaDeRevision()`, con al menos un ítem
 * @param {object[]} opts.decisiones         las guardadas en esta corrida
 * @param {object[]} [opts.previas]          las de una corrida anterior del mismo mes: se muestran, no se aplican
 * @param {Map<string,string>} opts.borradores  notas escritas y todavía sin responder, por ítem: cerrar no las pierde
 * @param {string[]} [opts.sinControlar]     controles que no pudieron comparar: no entran en la cola y se nombran
 * @param {(unit:string) => {one:string, many:string}} opts.unidades
 * @param {boolean} [opts.soloLectura]       la corrida ya está marcada como revisada
 * @param {(cambiar:(ds:object[]) => object[]) => Promise<object[]>} opts.guardar  devuelve cómo quedó la lista guardada
 * @param {(item:object) => void} opts.onDetalle
 * @param {() => void} opts.onCerrar
 */
export function montarModoRevision(host, { cola, decisiones, previas = [], borradores, sinControlar = [], unidades, soloLectura = false, guardar, onDetalle, onCerrar }) {
  const porId = new Map(cola.map(i => [i.id, i]));
  const varios = new Set(cola.map(i => i.controlId)).size > 1;
  const conAparte = cola.some(i => i.tipo === 'aparte');
  const antes = respondidoAntes(cola, previas);
  let estado = decidido(cola, decisiones);
  let porVer = soloLectura ? [] : cola.filter(i => !estado.get(i.id)).map(i => i.id);
  const hechas = [];          // para deshacer, una por respuesta: [{ id, antes, nota }], con varios si fue el control entero
  let guardando = false, error = '', verTodas = false, enBloque = false, respondidoEn = -Infinity;
  const montaje = {};
  montajes.set(host, montaje);
  /** Se cerró o se volvió a montar mientras se guardaba: esta pantalla ya no es la que se ve. */
  const vigente = () => montajes.get(host) === montaje;

  /** Un caso suelto se nombra con su unidad adelante: el número solo no dice qué es. */
  const tituloDe = (i) => {
    if (i.tipo === 'aparte') return i.aviso?.titulo ?? tituloCorto(i.titulo, i.control);
    if (i.tipo !== 'suelto' && i.tipo !== 'legajo') return i.titulo;
    const u = unidades(i.unit).one;
    return `${u.charAt(0).toUpperCase()}${u.slice(1)} ${i.titulo}`;
  };
  const cuantos = (i) => `${ent(i.unidades.length)} ${i.unidades.length === 1 ? unidades(i.unit).one : unidades(i.unit).many}`;

  /** Lo que falta ver del control de este ítem, con él incluido: lo que toca una respuesta para el control entero. */
  const restoDelControl = (i) => porVer.map(id => porId.get(id)).filter(x => x.controlId === i.controlId);

  function cabecera() {
    const a = avance(cola, decisiones);
    const nombre = varios || conAparte ? (a.unidades === 1 ? 'caso' : 'casos') : a.unidades === 1 ? unidades(cola[0].unit).one : unidades(cola[0].unit).many;
    const titulo = porVer.length ? `Decisión ${ent(cola.length - porVer.length + 1)} de ${ent(cola.length)}` : 'Lo que decidiste';
    return `
      <div class="revision__head">
        <h3 class="rsm-card__title">${esc(titulo)}</h3>
        <span class="revision__cuenta">${esc(`${ent(a.resueltas)} de ${ent(a.unidades)} ${nombre} ${!varios && !conAparte && unidades(cola[0].unit).fem ? 'resuelta' : 'resuelto'}${a.unidades === 1 ? '' : 's'}`)}</span>
        <span class="revision__botones">
          ${hechas.length ? '<button type="button" class="btn btn--sm" data-deshacer><kbd>Z</kbd> Deshacer</button>' : ''}
          <button type="button" class="btn btn--sm" data-cerrar>Cerrar</button>
        </span>
      </div>
      <div class="revision__barra" aria-hidden="true"><i style="width:${(a.resueltas / a.unidades) * 100}%"></i></div>
      ${error ? `<p class="alert alert--danger" role="alert">${esc(error)}</p>` : ''}`;
  }

  /** «12 decisiones, 340 legajos». */
  const alcance = (items) => {
    const quienes = new Set(items.filter(i => i.tipo !== 'aparte').flatMap(i => i.unidades)).size;
    const { one, many } = unidades(items.find(i => i.unit)?.unit);
    return [`${ent(items.length)} decisiones`, quienes && `${ent(quienes)} ${quienes === 1 ? one : many}`].filter(Boolean).join(', ');
  };

  function tarjeta(i) {
    const previa = estado.get(i.id);
    const vieja = antes.get(i.id);
    const visibles = verTodas || i.casos.length <= VISIBLES + 1 ? i.casos.length : VISIBLES;
    const conConcepto = i.tipo === 'suelto' ? i.casos.some(c => c.concepto) : (i.conceptos || []).length > 1;
    const titulo = tituloDe(i), resto = restoDelControl(i);
    return `
      <div class="revision__caso">
        <p class="revision__que">${varios ? `<strong>${esc(i.control)}</strong> · ` : ''}${esc(
          i.tipo === 'motivo' ? `${cuantos(i)}, el mismo motivo` : i.tipo === 'suelto' ? 'Caso suelto, no se parece a ningún otro'
            : i.tipo === 'aparte' ? 'No es de un caso en particular' : cuantos(i))}</p>
        <h4 class="revision__titulo">${esc(titulo)}</h4>
        ${i.tipo === 'aparte' && titulo.length < i.titulo.length - 1 ? `<details class="revision__completo"><summary>Ver el texto completo</summary><p>${esc(i.titulo)}</p></details>` : ''}
        <p class="revision__pista">${esc(i.pista || ({ legajo: 'Este control no junta sus diferencias por motivo: se miran de a una.',
          control: 'Este control no dice a quiénes marcó: la respuesta vale para todas juntas.' }[i.tipo] || ''))}
          <button type="button" class="rsm-link" data-detalle>Verlo en la planilla</button></p>
        ${vieja ? `<p class="revision__previa">En una corrida anterior de este mes, por esta misma diferencia, respondiste <strong>${esc(etiquetaDe(vieja.opcion))}</strong>${
          vieja.nota ? `: «${esc(vieja.nota)}»` : ''}.</p>` : ''}
        ${previa?.opcion === VARIAS ? '<p class="revision__previa">Se respondió legajo por legajo, con respuestas distintas. Lo que elijas acá las reemplaza a todas.</p>' : ''}
        ${i.casos.length ? tablaDeCasosHtml(i.casos, { lados: i.lados || {}, unidad: unidades(i.unit), conConcepto, visibles }) : ''}
        ${visibles < i.casos.length ? `<p class="motivos__mas"><button type="button" class="btn btn--sm" data-ver-todas>Ver las ${ent(i.casos.length)} filas</button><span>El total ya es el de todas.</span></p>` : ''}
        <label class="revision__nota">Nota <small>(si querés, antes de responder)</small>
          <textarea data-nota rows="2" maxlength="${NOTA_MAX}" placeholder="Qué pasó, a quién se le preguntó, qué hay que corregir">${esc(borradores.get(i.id) ?? previa?.nota ?? '')}</textarea></label>
        ${enBloque ? `<p class="revision__bloque"><strong>${esc(`Tu respuesta va para todo lo que queda de ${i.control}`)}</strong>: ${esc(alcance(resto))}. Lo que ya respondiste no cambia.</p>` : ''}
        <div class="revision__opciones" role="group" aria-label="${enBloque ? esc(`Qué hacer con todo lo que queda de ${i.control}`) : 'Qué hacer con esto'}">${OPCIONES.map((o, n) => `
          <button type="button" data-opcion="${o.id}"${previa?.opcion === o.id ? ' aria-pressed="true"' : ''}><kbd>${n + 1}</kbd>${esc(o.label)}</button>`).join('')}
        </div>
        ${resto.length < 2 ? '' : `<p class="revision__todo"><button type="button" class="btn btn--sm" data-bloque aria-pressed="${enBloque}">${
          enBloque ? 'Volver a responder de a uno' : `Responder todo el control (quedan ${ent(resto.length)})`}</button></p>`}
      </div>`;
  }

  function cierre() {
    const a = avance(cola, decisiones);
    const de = (opcion) => cola.filter(i => (estado.get(i.id)?.opcion ?? null) === opcion);
    const sinResponder = de(null);
    const grupos = [...OPCIONES.map(o => ({ titulo: o.label, items: de(o.id) })), { titulo: 'Respondido legajo por legajo', items: de(VARIAS) }, { titulo: 'Sin responder', items: sinResponder }].filter(g => g.items.length);
    const frase = a.pendientes === 0 ? `Terminaste: ${a.items === 1 ? '1 decisión' : `${ent(a.items)} decisiones`} y ninguna pendiente.`
      : a.pendientes === 1 ? 'Queda 1 sin resolver.' : `Quedan ${ent(a.pendientes)} sin resolver.`;
    return `
      <div class="revision__caso">
        <h4 class="revision__titulo">${esc(frase)}</h4>
        ${soloLectura ? '<p class="revision__pista">La corrida está marcada como revisada. Para cambiar una respuesta, primero volvela a borrador.</p>'
          : a.pendientes ? '<p><button type="button" class="btn btn--secondary btn--sm" data-repasar>Ver lo que quedó sin resolver</button></p>' : ''}
        ${grupos.map(g => `
          <section class="revision__grupo">
            <h5>${esc(g.titulo)} · ${ent(g.items.length)}</h5>
            <ul>${g.items.map(i => `
              <li><span>${varios ? `<strong>${esc(i.control)}</strong>: ` : ''}${esc(tituloDe(i))}${i.unidades.length > 1 ? ` <small>${esc(cuantos(i))}</small>` : ''}${
                estado.get(i.id)?.nota ? `<em>${esc(estado.get(i.id).nota)}</em>` : ''}</span>
                ${soloLectura ? '' : `<button type="button" class="rsm-link" data-cambiar="${cola.indexOf(i)}">${estado.get(i.id) ? 'Cambiar respuesta' : 'Responder caso'}</button>`}</li>`).join('')}
            </ul>
          </section>`).join('')}
      </div>`;
  }

  function pintar() {
    if (!vigente()) return;
    host.innerHTML = `
      <section class="rsm-card revision" tabindex="-1" aria-label="Modo revisión">
        ${cabecera()}
        ${porVer.length ? tarjeta(porId.get(porVer[0])) : cierre()}
        ${sinControlar.length ? `<p class="revision__pie">${esc(`Acá no entran los que quedaron sin controlar, porque no hay diferencias que responder: ${enumerar(sinControlar)}.`)}</p>` : ''}
      </section>`;
    host.firstElementChild.focus({ preventScroll: true });
  }

  /** Guarda y recién entonces avanza. Si otra pestaña respondió lo mismo en el medio, no la pisa. */
  async function aplicar(items, cambiar, despues) {
    if (guardando) return;
    guardando = true;
    const foto = (por) => JSON.stringify(items.map(i => por.get(i.id)));
    const visto = foto(estado);
    try {
      decisiones = await guardar(ds => {
        if (foto(decidido(items, ds)) !== visto) {
          throw new Error(`${items.length === 1 ? 'Esta diferencia ya se respondió' : 'Alguna de estas diferencias ya se respondió'} desde otra pestaña. Recargá la página para seguir desde ahí.`);
        }
        return cambiar(ds);
      });
      estado = decidido(cola, decisiones);
      error = ''; verTodas = false; enBloque = false;
      despues();
    } catch (err) {
      error = `No se guardó la respuesta. ${mensajeError(err)}`;
    } finally {
      guardando = false;
    }
    pintar();
  }

  function responder(opcion) {
    const item = porId.get(porVer[0]);
    if (!item) return;
    const items = enBloque ? restoDelControl(item) : [item];
    const nota = host.querySelector('[data-nota]').value;
    borradores.set(item.id, nota);
    // Una nota que quedó a medio escribir en otro caso del control es de ese caso: no la pisa la del bloque.
    const notaDe = (i) => borradores.get(i.id) || nota;
    const lista = decisiones;
    const hecha = items.map(i => ({ id: i.id, lista, nota: borradores.get(i.id) }));
    aplicar(items, ds => conDecisiones(ds, items, opcion, notaDe), () => {
      hechas.push(hecha);
      const ids = new Set(items.map(i => i.id));
      ids.forEach(id => borradores.delete(id));
      porVer = porVer.filter(id => !ids.has(id));
      respondidoEn = performance.now();
    });
  }

  function deshacer() {
    const ultima = hechas.at(-1);
    if (!ultima) return;
    const ids = ultima.map(h => h.id);
    aplicar(ids.map(id => porId.get(id)), ds => ultima.reduce((lista, { id, lista: antes }) => conLoDeAntes(lista, porId.get(id), antes), ds),
    () => {
      hechas.pop();
      ultima.forEach(h => { if (h.nota !== undefined) borradores.set(h.id, h.nota); });
      porVer = [...ids, ...porVer.filter(id => !ids.includes(id))];
    });
  }

  const ir = (ids) => { porVer = ids; verTodas = false; enBloque = false; pintar(); };

  host.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.opcion) responder(b.dataset.opcion);
    else if ('deshacer' in b.dataset) deshacer();
    else if ('cerrar' in b.dataset) onCerrar();
    else if ('detalle' in b.dataset) onDetalle(porId.get(porVer[0]));
    else if ('bloque' in b.dataset) { enBloque = !enBloque; pintar(); host.querySelector('.revision__opciones').scrollIntoView({ block: 'nearest' }); }
    else if ('verTodas' in b.dataset) { verTodas = true; pintar(); }
    else if ('repasar' in b.dataset) ir(cola.filter(i => !estado.get(i.id) || estado.get(i.id).opcion === 'despues').map(i => i.id));
    else if (b.dataset.cambiar) ir([cola[Number(b.dataset.cambiar)].id]);
  };
  host.oninput = (e) => { if (e.target.matches('[data-nota]')) borradores.set(porVer[0], e.target.value); };
  host.onkeydown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); if (enBloque) { enBloque = false; pintar(); } else onCerrar(); return; }
    // Escribiendo la nota, un número es un número.
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest('textarea, input')) return;
    const n = Number(e.key);
    if (porVer.length && n >= 1 && n <= OPCIONES.length) { e.preventDefault(); if (performance.now() - respondidoEn >= DOBLE_TOQUE) responder(OPCIONES[n - 1].id); }
    else if (e.key.toLowerCase() === 'z' && hechas.length) { e.preventDefault(); deshacer(); }
  };
  pintar();
}
