// vistaRecordada.js — Cómo quedó la pantalla de resultados al irse, para encontrarla igual al volver (D-216).
//
// Por corrida: la solapa, las fichas abiertas y, en cada una, los filtros y la búsqueda de la barra que estaba a la vista.
//
// Vive sólo en memoria y se pierde al cerrar o recargar la pestaña: lo que se escribe en el buscador es un
// legajo o un nombre, y eso no se guarda en ningún lado.

const _porCorrida = new Map();   // runId → { solapa, tablero, abiertos, scroll, barras: { controlId: { filtros, busca } } }

export const recordarVista = (runId, vista) => { _porCorrida.set(Number(runId), vista); };
export const vistaRecordada = (runId) => _porCorrida.get(Number(runId)) ?? null;

const SOLAPA = '.tabs__panel:not([hidden]) .results-toolbar';
const barraDe = (card) => card.querySelector(SOLAPA) || (card.querySelector('.tabs__panel') ? null : card.querySelector('.results-toolbar'));
const filtrosDe = (barra) => [...barra.querySelectorAll('select')];

/** Los filtros y la búsqueda de la barra que se ve en la ficha de un control. `null` si no tiene ninguna. */
export function leerBarra(card) {
  const barra = barraDe(card);
  if (!barra) return null;
  return { filtros: filtrosDe(barra).map(s => s.value), busca: barra.querySelector('.table-search__input')?.value.trim() || '' };
}

/** Los vuelve a poner. Un valor que esa corrida ya no ofrece se saltea. */
export function ponerBarra(card, { filtros, busca }) {
  const barra = barraDe(card);
  if (!barra) return;
  filtrosDe(barra).forEach((sel, i) => {
    if (filtros[i] === undefined || sel.value === filtros[i]) return;
    if (![...sel.options].some(o => o.value === filtros[i] && !o.disabled)) return;
    sel.value = filtros[i];
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const input = barra.querySelector('.table-search__input');
  if (!busca || !input) return;
  input.value = busca;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}
