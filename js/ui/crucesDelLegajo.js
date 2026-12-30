// crucesDelLegajo.js — «En otros controles»: qué dio el mismo legajo en el resto de la corrida, al pie de su caso (D-238).
//
// Una variación del neto se entiende mirando Ganancias, y antes había que salir del caso, buscar el control y buscar otra vez
// el legajo. Acá se dibuja; qué filas son del legajo y qué dice cada una lo decide js/ui/tablero.js.

import { TEMAS } from '../controls/etapas.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const DICE = { error: 'con diferencia', warn: 'con aviso', unchecked: 'sin comparar', ok: 'bien', neutral: '' };

/**
 * @param {{ id:string, label:string, tema:string, punto:string, adentro:string|null }[]} cruces  `adentro`, el HTML del que está abierto
 * @param {{ n:number, quien:string, elegido?:string, nota?:string }} opts  `n`: la fila del caso; `quien`: de quién es, a la vista en lo que se abre; `nota`: lo que falta en la corrida
 */
export function crucesHtml(cruces, { n, quien, elegido, nota = '' }) {
  if (!cruces.length && !nota) return '';
  const temas = TEMAS.filter(t => cruces.some(x => x.tema === t)), abierto = cruces.find(x => x.id === elegido);
  const boton = (x) => `<button type="button" class="casos__opcion" data-k="x-${n}-${esc(x.id)}" data-cruce="${esc(x.id)}" data-n="${n}" aria-expanded="${x === abierto}" aria-pressed="${x === abierto}"><span class="status-dot status-dot--${x.punto}" aria-hidden="true"></span>${esc(x.label)}<span class="sr-only"> ${DICE[x.punto] || ''}</span></button>`;
  return `<section class="cruces" aria-label="En otros controles"><h4>En otros controles</h4>
    ${temas.length ? `<dl>${temas.map(t => `<div><dt>${esc(t)}</dt><dd>${cruces.filter(x => x.tema === t).map(boton).join('')}</dd></div>`).join('')}</dl>` : ''}
    ${nota ? `<p class="cruces__nota">${esc(nota)}</p>` : ''}
    ${abierto ? `<div class="cruces__adentro"><div class="cruces__cab"><strong>Legajo ${esc(quien)} <span>${esc(abierto.label)}</span></strong><button type="button" class="casos__link" data-k="xi-${n}" data-ir-cruce="${esc(abierto.id)}" data-n="${n}">Ir al control</button></div>${abierto.adentro}</div>` : ''}</section>`;
}
