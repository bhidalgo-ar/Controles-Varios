// avisosDelControl.js — Lo que un control marcó y no es de un legajo: qué pasó, dónde y qué hacer, con sus dos respuestas (D-233).
//
// Es el mismo bloque en «Controles» y en el Detalle. Qué dice cada aviso lo arma `colaDeRevision` (js/controls/decisiones.js).

import { etiquetaDe } from '../controls/decisiones.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Las dos respuestas de todos los días. Las otras dos del modo revisión siguen ahí, y acá se muestran si alguien las usó. */
export const RESPUESTAS = { bien: 'Está bien', corregir: 'Lo corrijo' };
export const comoSeDice = (r) => RESPUESTAS[r] || (r === 'varias' ? 'Con varias respuestas' : etiquetaDe(r));

/** Una columna va a la derecha si todo lo que trae es un número. */
const esNumero = (tabla, i) => tabla.filas.every(f => typeof f[i] === 'number');

/**
 * @param {{ titulo: string, hacer?: string, tabla?: {columnas: string[], filas: Array<Array<string|number>>}, completo?: string }} aviso
 * @param {object} opts
 * @param {string|number} opts.n        cómo se identifica: los botones llevan `data-responder` (la respuesta) y `data-n`
 * @param {string} [opts.respuesta]     lo ya respondido
 * @param {boolean} [opts.soloLectura]  la corrida está marcada como revisada
 */
export function avisoHtml({ titulo, hacer, tabla, completo }, { n, respuesta = '', soloLectura = false }) {
  const num = (i) => (esNumero(tabla, i) ? ' class="num"' : '');
  const boton = (r, texto, clase) => `<button type="button" class="${clase}" data-k="g-${n}-${r}" data-responder="${r}" data-n="${n}">${texto}</button>`;
  const dada = respuesta && respuesta !== 'despues';
  return `<section class="aviso-general"><h4>${esc(titulo)}</h4>
    ${tabla ? `<table class="aviso-general__tabla"><thead><tr>${tabla.columnas.map((c, i) => `<th scope="col"${num(i)}>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${tabla.filas.map(f => `<tr>${f.map((v, i) => `<td${num(i)}>${esc(typeof v === 'number' ? v.toLocaleString('es-AR') : v)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
    ${hacer ? `<p>${esc(hacer)}</p>` : ''}
    ${completo ? `<details><summary>Ver el detalle</summary><p>${esc(completo)}</p></details>` : ''}
    ${dada ? `<p class="aviso-general__dada"><strong>${esc(comoSeDice(respuesta))}</strong>${soloLectura ? '' : ` ${boton('', 'Cambiar', 'casos__link')}`}</p>`
      : soloLectura ? '' : `<p class="aviso-general__botones">${respuesta === 'despues' ? '<small>Para después</small>' : ''}${boton('bien', RESPUESTAS.bien, 'btn btn--sm btn--primary')}${boton('corregir', RESPUESTAS.corregir, 'btn btn--sm btn--secondary')}</p>`}
  </section>`;
}

/** Lo que va adentro del «?» de un control: qué compara, la guía y, plegado, cómo se calculó. */
export function ayudaHtml(controlId, mira, notas) {
  return `${mira ? `<p>${esc(mira)}</p>` : ''}<button type="button" class="casos__link" data-guide="${esc(controlId)}">Ver la guía</button>
    ${notas.length ? `<details class="ayuda-notas"><summary>Cómo se calculó</summary><ul>${notas.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}`;
}
