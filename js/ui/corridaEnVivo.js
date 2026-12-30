// corridaEnVivo.js — La tarjeta de cada control mientras corre: en cola, corriendo o terminado, con su resultado y el
// botón «Abrir». La usan el Paso 3 (controlsWizard.js) y las pantallas de los paquetes (meta4PaqueteView.js, D-229).

import { safeSummarize, safeRenderResults } from '../controls/safeSummarize.js';
import { semaforoTierOf } from '../controls/semaforo.js';
import { periodToLabel } from '../utils/dates.js';

// Lo que lee el analista cuando un control se rompe. El nombre del control lo pone
// cada pantalla; el detalle técnico va a la consola.
export const BROKEN_CONTROL_TEXT = 'No se pudo ejecutar: algo de los archivos o de la configuración hizo fallar el cálculo, '
  + 'así que no se comparó nada. Revisá los archivos y las columnas de este control y volvé a correrlo; si sigue pasando, avisá.';

// Cómo nombra la tarjeta de la corrida la unidad de cada control, con su género
// para concordar el participio ("cuentas contables cruzadas", no "cruzados").
// Tiene que cubrir TODAS las unidades que declaran los controles (`summary.unit`,
// ver la tabla gemela `UNIT_NAMES` de controlsResults.js): a la que falte, esta
// pantalla la llama "unidades", que es la unidad de nadie. Le pasó a `cuenta`
// —el asiento de FINADIET y la Contabilidad Desglosada—, que mostraban "273
// unidades cruzados" en la última pantalla antes de ver los resultados.
// Deuda anotada: son dos tablas para lo mismo y se desincronizan así; unificarlas
// es un cambio que toca las dos pantallas y no entra en este arreglo.
export const RUN_UNITS = {
  legajo: { many: 'legajos',           fem: false },
  cc:     { many: 'centros de costo',  fem: false },
  cuenta: { many: 'cuentas contables', fem: true  },
  // 'listados', no 'listas': es como los nombra la pantalla de resultados
  // (Acreditaciones). La tabla vieja de acá decía 'listas' y las dos pantallas
  // de la misma corrida llamaban distinto a lo mismo.
  lista:  { many: 'listados',          fem: false },
  parametro: { many: 'parámetros',     fem: false },
  grupo:  { many: 'grupos del cierre', fem: false },
};

/** Nombre plural de una unidad, o `null` si no está declarada. */
function runUnitPlural(unit) {
  return RUN_UNITS[unit]?.many || null;
}

export function formatSeconds(ms) {
  // Un control chico corre en milisegundos y "0,0 s" se lee como si no hubiera
  // corrido. Se dice que fue menos de una décima, que es lo que pasó.
  if (ms < 100) return 'menos de 0,1 s';
  return `${(ms / 1000).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
}

/** Lo que la tarjeta de un control terminado dice del resultado, en una pill. */
function runCardBadge(u) {
  // Sin controlar (D-118): no corrió o no comparó a nadie. Gris, no rojo, y nunca "sin diferencias".
  if (u.tier === 'unchecked') return { tone: 'neutral', text: 'sin controlar' };
  if (u.summary?.sinMovimientos) return { tone: 'neutral', text: 'sin movimientos en el mes' };
  // El que genera un reporte no cuenta unidades, pero puede traer legajos con error (D-240).
  if (!u.summary || u.summary.unitsTotal == null) return u.tier === 'warn' ? { tone: 'warn', text: u.summary.warnText || 'para revisar' } : null;
  if (u.summary.status === 'error') return { tone: 'error', text: 'no se pudo completar' };
  const n = u.summary.unitsWithDiff || 0;
  // Sin diferencias pero en amarillo (`semaforoFloor`, D-107): "sin diferencias"
  // en verde mentiría. Qué lo puso amarillo lo dice el control en `warnText` (D-129).
  if (n === 0) return u.tier === 'warn' ? { tone: 'warn', text: u.summary.warnText || 'para revisar' } : { tone: 'ok', text: 'sin diferencias' };
  const unidad = runUnitPlural(u.summary.unit) || `${u.summary.unit || 'unidad'}s`;
  return {
    tone: u.tier === 'error' ? 'error' : 'warn',
    text: `${n.toLocaleString('es-AR')} ${n === 1 ? (u.summary.unit || 'unidad') : unidad} con diferencia`,
  };
}

export function runCardHtml(u, ui) {
  if (u.status === 'done') {
    const badge  = runCardBadge(u);
    const nombre   = runUnitPlural(u.summary?.unit);
    const sinControlar = u.tier === 'unchecked';
    // La marca dice cómo dio, igual que en los resultados: un tilde verde al lado de «2 legajos con diferencia» confundía.
    const tono = u.summary?.broken ? 'error' : badge?.tone || 'ok';
    const cruzados = !sinControlar && !u.summary?.sinMovimientos && u.summary?.unitsTotal != null
      ? `${u.summary.unitsTotal.toLocaleString('es-AR')} ${nombre || 'unidades'} `
        + `controlad${RUN_UNITS[u.summary?.unit]?.fem || !nombre ? 'a' : 'o'}s`
      : '';
    // Lo que tardó sólo se dice si se notó.
    const tardo = u.ms >= 1000 ? `en ${formatSeconds(u.ms)}` : '';
    return `
      <div class="run-card run-card--done${sinControlar ? ' run-card--unchecked' : ''}">
        <span class="run-card__mark run-card__mark--${tono}" aria-hidden="true">${{ ok: '✓', warn: '▲', error: '✕', neutral: '–' }[tono]}</span>
        <div class="run-card__body">
          <div class="run-card__title">${esc(u.label)}</div>
          <span class="run-card__meta">${u.summary?.broken ? esc(BROKEN_CONTROL_TEXT) : esc((sinControlar && u.summary?.headline) || [cruzados, tardo].filter(Boolean).join(' · ') || (sinControlar ? 'Sin comparar' : 'Finalizado'))}</span>
        </div>
        ${badge ? `<span class="run-card__badge run-card__badge--${esc(badge.tone)}">${esc(badge.text)}</span>` : ''}
        ${u.summary?.broken ? '' : `<button type="button" class="btn btn--secondary btn--sm" data-abrir="${esc(u.id)}" aria-expanded="${!!u.abierto}">${u.abierto ? 'Cerrar' : 'Abrir'}</button>`}
      </div>`;
  }

  if (u.status === 'running') {
    // Sin porcentaje a propósito: adentro de un control el motor no reporta
    // avance, y un número que no sale de ningún lado se lee como si saliera.
    const detalle = ui.totalLegajos && u.ctrl.tabRequired !== false
      ? `Cruzando ${ui.totalLegajos.toLocaleString('es-AR')} legajos contra el Tabulado…`
      : 'Procesando…';
    return `
      <div class="run-card run-card--running">
        <span class="run-card__spinner" aria-hidden="true"></span>
        <div class="run-card__body">
          <div class="run-card__title">${esc(u.label)}</div>
          <span class="run-card__meta">${esc(detalle)}</span>
          <div class="run-card__bar"><div class="run-card__bar-fill"></div></div>
        </div>
      </div>`;
  }

  const nota = ui.cancelRequested ? 'Cancelado — no se ejecutó' : 'En cola';
  return `
    <div class="run-card run-card--queued">
      <span class="run-card__mark" aria-hidden="true">${ui.units.indexOf(u) + 1}</span>
      <div class="run-card__body">
        <div class="run-card__title">${esc(u.label)}</div>
        <span class="run-card__meta">${esc(nota)}</span>
      </div>
    </div>`;
}

/** Abre o cierra el resultado de un control que ya terminó, debajo de su tarjeta. Se dibuja la primera vez que se abre. */
export function abrirEnLaCorrida(lista, u) {
  const item = lista.querySelector(`[data-unidad="${u.id}"]`);
  const host = item.querySelector('.run-item__detalle');
  u.abierto = !u.abierto;
  host.hidden = !u.abierto;
  if (u.abierto && !host.childElementCount) safeRenderResults(u.ctrl, u.results, host);
  const btn = item.querySelector('[data-abrir]');
  btn.setAttribute('aria-expanded', String(u.abierto));
  btn.textContent = u.abierto ? 'Cerrar' : 'Abrir';
}

/**
 * Deja que el navegador dibuje antes de seguir: cada control ocupa la pantalla entera mientras calcula y, sin esto, la
 * barra no se movía hasta el final. Con la pestaña tapada no hay nada que dibujar y se sigue de largo.
 */
export const dejarDibujar = () => (document.hidden ? Promise.resolve()
  : new Promise(r => { const t = setTimeout(r, 200); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); })); }));

/**
 * La corrida de un paquete: la barra con cuántos van y, abajo, cada control con su resultado apenas termina.
 *
 * @param {HTMLElement} container
 * @param {object} opts
 * @param {{ id:string, ctrl:object, label:string }[]} opts.controles
 * @param {string} opts.cliente
 * @param {string} opts.period
 * @param {number} opts.umbral  el del semáforo
 */
export function montarCorridaDePaquete(container, { controles, cliente, period, umbral }) {
  const units = controles.map(c => ({ ...c, status: 'queued', ms: null, tier: null, summary: null }));
  container.innerHTML = `
    <div class="page-content paq js-corriendo">
      <div class="paq-cabeza"><h1>Ejecutando los controles</h1></div>
      <p class="paq-nota">${esc(cliente)} · ${esc(periodToLabel(period))}. No cierres la pestaña hasta que finalice.</p>
      <div class="paq-avance">
        <p class="paq-avance__txt" aria-live="polite"></p>
        <div class="exec-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${units.length}" aria-valuenow="0" aria-label="Controles terminados"><div class="exec-progress__fill" style="width:0%;"></div></div>
        <div class="paq-avance__fin"></div>
      </div>
      <div class="run-cards"></div>
    </div>`;
  const $ = (sel) => container.querySelector(sel);
  const lista = $('.run-cards'), barra = $('.exec-progress');
  const van = () => units.filter(u => u.status === 'done').length;
  const texto = (html) => { $('.paq-avance__txt').innerHTML = html; };
  const avanzar = () => { barra.setAttribute('aria-valuenow', String(van())); barra.firstElementChild.style.width = `${Math.round(van() / units.length * 100)}%`; };

  return {
    sigueAca: () => lista.isConnected,
    hayAbierto: () => units.some(u => u.abierto),
    empieza(id) {
      const u = units.find(x => x.id === id);
      u.t0 = performance.now();
      const n = van();
      texto(`<b>${n} de ${units.length} ${units.length === 1 ? 'control' : 'controles'}</b> · ${esc(u.label)}`);
    },
    termina(id, results) {
      const u = units.find(x => x.id === id);
      u.results = results;
      u.ms = performance.now() - u.t0;
      u.status = 'done';
      u.summary = safeSummarize(u.ctrl, results);
      u.tier = semaforoTierOf(u.summary, umbral);
      avanzar();
      const item = document.createElement('div');
      item.className = 'run-item';
      item.dataset.unidad = u.id;
      item.innerHTML = `<div data-tarjeta>${runCardHtml(u, { units })}</div><div class="run-item__detalle" hidden></div>`;
      lista.appendChild(item);
      item.querySelector('[data-abrir]')?.addEventListener('click', () => abrirEnLaCorrida(lista, u));
    },
    guardando() { texto(`<b>${units.length} de ${units.length}</b> · Guardando los resultados`); },
    /** Terminó con un resultado abierto: no se lo saca de la vista, se le ofrece ir a los demás. */
    listo(alSeguir) {
      texto(`<b>${units.length} de ${units.length} ${units.length === 1 ? 'control' : 'controles'}</b> · Finalizado`);
      $('.paq-avance__fin').innerHTML = '<button type="button" class="btn btn--primary js-ver-resultados">Ver resultados</button>';
      $('.js-ver-resultados').addEventListener('click', alSeguir);
    },
  };
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
