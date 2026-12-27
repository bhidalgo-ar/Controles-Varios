// safeSummarize.js — Resumir y dibujar un resultado guardado sin que se lleve puesta la pantalla.
//
// Dos casos en que no se puede llamar a las funciones del control:
//   · el control se cortó al correr y se guardó `{ error, roto: true }`: no hay nada que resumir;
//   · el resultado lo guardó una versión anterior de la app con otra forma y el control ya no lo entiende.
// En los dos el control queda «Sin controlar» (D-118), con su nombre y qué hacer. Ni rojo ni aprobado.
//
// Toda pantalla que lea resultados guardados pasa por acá, y no por `summarizeWithTolerance` directo: con una
// sola que no lo haga, un resultado viejo de octubre impide abrir el de diciembre.

import { summarizeWithTolerance, renderResultsWithTolerance } from './tolerance.js';

const RERUN = 'Volvé a correr este control.';
const NO_LONGER_READABLE = `El resultado guardado no se puede leer con esta versión de la app. ${RERUN}`;

/** Un punto al final y una sola vez, para poder pegarle otra frase atrás. */
const sentence = (text) => `${String(text ?? '').trim().replace(/[.\s]+$/, '')}.`;

const brokenText = (results) => {
  const text = results.error ? sentence(results.error) : 'El control se cortó al correr.';
  return /volvé a corr/i.test(text) ? text : `${text} ${RERUN}`;
};

function uncheckedSummary(ctrl, text, extra) {
  return {
    status: 'error', sinControlar: true, unitsTotal: null, unitsWithDiff: null, diffTotalAmount: null,
    // El nombre adelante: en el Excel y en el veredicto de un solo control el titular va sin la tarjeta al lado.
    headline: ctrl?.label ? `${ctrl.label}: ${text}` : text,
    insights: [], ...extra,
  };
}

/**
 * El `summary` de un control, siempre. Nunca tira.
 *
 * @param {object} ctrl     entrada del CONTROL_REGISTRY
 * @param {object} results  los resultados como quedaron guardados
 * @returns {object} el summary del control; con `broken: true` si se cortó al correr, o con `unreadable: true` si no
 *   se pudo leer. Esos dos llevan además `sinControlar: true`.
 */
export function safeSummarize(ctrl, results) {
  if (results?.roto) return uncheckedSummary(ctrl, brokenText(results), { broken: true });
  if (!ctrl?.summarize) return { status: 'info', headline: '', insights: [] };
  try {
    const summary = summarizeWithTolerance(ctrl, results);
    if (summary) return summary;
  } catch { /* cae al aviso de abajo: el analista lo lee en la tarjeta del control */ }
  return uncheckedSummary(ctrl, results?.error ? brokenText(results) : NO_LONGER_READABLE, { unreadable: true });
}

/**
 * Dibuja el detalle de un control. Si no se puede, deja escrito cuál es y qué hacer, y la pantalla sigue.
 * @param {{ historia?: object[] }} [contexto]  lo que no está en la corrida: los meses anteriores del mismo control
 * @returns {boolean} si se pudo dibujar
 */
export function safeRenderResults(ctrl, results, container, contexto) {
  let text;
  if (results?.roto) {
    text = brokenText(results);
  } else {
    try {
      renderResultsWithTolerance(ctrl, results, container, contexto);
      return true;
    } catch {
      text = results?.error ? brokenText(results) : NO_LONGER_READABLE;
    }
  }
  container.innerHTML = `
    <div class="alert alert--warning">
      <div><strong>${esc(ctrl?.label ?? 'Control')}</strong>: ${esc(text)}</div>
    </div>
  `;
  return false;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
