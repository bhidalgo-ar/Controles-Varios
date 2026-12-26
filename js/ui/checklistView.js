// checklistView.js — Estado mensual: el año entero de un cliente, controles en renglones y meses en columnas (D-166)
//
// Por default sólo valen las corridas marcadas como definitivas. Un mes que tiene nada más que un borrador lo dice en
// su celda, sin color ni número, y el tilde «Incluir borradores» lo cuenta como si estuviera cerrado.

import { getClient, getControlRuns, getControlRunResults, getControlConfigsForClient, getConfig } from '../db.js';
import { CONTROL_REGISTRY }              from '../controls/registry.js';
import { filterControlsForClient }       from '../controls/scope.js';
import { currentPeriod, periodToLabel }  from '../utils/dates.js';
import { DEFAULT_SEMAFORO_THRESHOLD_PCT } from '../controls/semaforo.js';
import { latestResultByControl } from '../controls/runCompleteness.js';
import { celda, deUnVistazo, mesesDelAnio, renglones, tuvoDiferencias } from '../controls/estadoDelAnio.js';
import { setHeader } from './appHeader.js';

// Los controles que se le ofrecen a este cliente, con el mismo criterio que el botón "Todos" del Paso 1
// (`group.primary`) — no tiene sentido pedirle a un cliente Axton que complete controles de Marval. La variante
// secundaria de un control (Generar Reporte de Brutos) no se pide. Además, todo control que ya tenga un resultado:
// algo que se corrió no puede faltar porque hoy no se ofrezca.
export function checklistControls(client, configByControlId, ranIds = new Set()) {
  const all = Object.values(CONTROL_REGISTRY);
  const offered = new Set(
    filterControlsForClient(all.filter(c => !c.group || c.group.primary), client, configByControlId));
  return all.filter(c => offered.has(c) || ranIds.has(c.id));
}

export async function renderChecklist(root, clientId) {
  const client = await getClient(clientId);
  if (!client) {
    root.innerHTML = `
      <div class="page-content">
        <div class="alert alert--danger">
          Cliente no encontrado. <a href="#/">← Inicio</a>
        </div>
      </div>
    `;
    return;
  }

  const allRuns = await getControlRuns(client.code);  // ordenados desc por createdAt
  const controlConfigsByControlId = new Map(
    (await getControlConfigsForClient(client.code) || []).map(cfg => [cfg.controlId, cfg])
  );
  const thresholdPct = (await getConfig('semaforoThresholdPct')) ?? DEFAULT_SEMAFORO_THRESHOLD_PCT;

  const conFilas = [];
  for (const run of allRuns) conFilas.push({ run, rows: await getControlRunResults(run.id) });

  /** período → Map(controlId → { run, summary, tier }): el resultado que vale de cada control en cada mes. */
  const porMesDe = (corridas) => {
    const out = new Map();
    for (const period of new Set(corridas.map(c => c.run.period))) {
      const latest = latestResultByControl(corridas.filter(c => c.run.period === period), { registry: CONTROL_REGISTRY, thresholdPct });
      if (latest.size) out.set(period, latest);
    }
    return out;
  };
  const todos = porMesDe(conFilas);
  const definitivos = porMesDe(conFilas.filter(c => c.run.isDefinitive === true));
  const corridos = new Set([...todos.values()].flatMap(m => [...m.keys()]));
  const { grupos, sinCorrer } = renglones(checklistControls(client, controlConfigsByControlId, corridos), corridos);
  const drafts = allRuns.filter(r => !r.isDefinitive);

  // El año que se abre es el de la última corrida: en enero, el que se está mirando es el que cerró.
  const anios = [...new Set([...todos.keys()].map(p => p.slice(0, 4)))].sort();
  const state = { includeDrafts: false, soloDiferencias: false, anio: anios.at(-1) || currentPeriod().slice(0, 4) };

  if (!root.isConnected) return;   // se fue mientras cargaba
  setHeader({
    back:    { label: '← Inicio', href: '#/' },
    context: { name: client.name, meta: 'Estado mensual' },
    primary: { label: '▶ Ejecutar controles', href: `#/controls/${client.id}` },
  });

  function render() {
    const meses = mesesDelAnio(state.anio);
    const porMes = state.includeDrafts ? todos : conBorradores(definitivos, todos);
    const visibles = grupos
      .map(([g, lista]) => [g, lista.filter(c => !state.soloDiferencias || tuvoDiferencias(c.id, meses, porMes))])
      .filter(([, lista]) => lista.length);
    const chip = (attr, texto, encendido) => `<button type="button" class="legxctrl__chip" ${attr} aria-pressed="${encendido}">${texto}</button>`;

    root.innerHTML = `
      <div class="page-content">
        <div class="page-actions">
          <div class="page-actions__title"><h2 style="margin:0;">Estado mensual ${esc(state.anio)}</h2></div>
        </div>
        ${corridos.size === 0 ? `
          <div class="card"><div class="card__body">
            <p style="margin:0 0 var(--sp-3);">Acá vas a ver el año entero, control por control, con lo que no cerró en cada mes. Todavía no hay ninguna corrida guardada de ${esc(client.name)} en este navegador.</p>
            <a class="btn btn--secondary" href="#/controls/${client.id}">Elegir controles</a>
          </div></div>` : `
          <div class="anio__barra">
            <div class="legxctrl__chips">
              ${chip('data-solo="0"', 'Todos los que usa', !state.soloDiferencias)}
              ${chip('data-solo="1"', 'Solo los que tuvieron diferencias', state.soloDiferencias)}
            </div>
            ${anios.length > 1 ? `<div class="legxctrl__chips" role="group" aria-label="Año">${anios.map(a => chip(`data-anio="${esc(a)}"`, esc(a), a === state.anio)).join('')}</div>` : ''}
            <label class="anio__borradores"><input type="checkbox" class="switch" id="js-include-drafts" ${state.includeDrafts ? 'checked' : ''}> Incluir borradores</label>
          </div>
          <p class="anio__vistazo">${vistazoHtml(deUnVistazo(meses, porMes), state.anio)}</p>
          <div class="card"><div class="card__body anio__scroll">
            ${visibles.length ? tablaDelAnio(meses, visibles, porMes) : '<p style="margin:0;padding:var(--sp-3);">Ningún control tuvo diferencias en este año.</p>'}
          </div></div>
          <p class="anio__leyenda">
            <span><i class="anio__celda anio__celda--ok"></i> Sin diferencias</span>
            <span><i class="anio__celda anio__celda--warn"></i> Dentro del umbral, con avisos, o no se pudo comparar todo</span>
            <span><i class="anio__celda anio__celda--error"></i> Con diferencias</span>
            <span><i class="anio__celda anio__celda--unchecked"></i> Sin controlar, o sólo un reporte</span>
            <span><i class="anio__celda anio__celda--borrador"></i> En borrador</span>
            <span>– Sin correr</span>
            <span>El número es cuántos no cerraron. Tocá una celda para abrir esa corrida.</span>
          </p>`}
        ${sinCorrer.length ? `
          <details class="resueltas"><summary>${sinCorrer.length === 1 ? 'Hay 1 control disponible que nunca se corrió' : `Hay ${sinCorrer.length} controles disponibles que nunca se corrieron`}</summary>
            <p class="text-sm text-muted" style="margin:0;">${sinCorrer.map(c => esc(c.label)).join(' · ')}</p>
          </details>` : ''}
        ${drafts.length > 0 ? renderDraftsSection(drafts, client.id) : ''}
      </div>
    `;

    root.querySelector('#js-include-drafts')?.addEventListener('change', (e) => { state.includeDrafts = e.target.checked; render(); });
    root.querySelectorAll('[data-solo]').forEach(b => b.addEventListener('click', () => { state.soloDiferencias = b.dataset.solo === '1'; render(); }));
    root.querySelectorAll('[data-anio]').forEach(b => b.addEventListener('click', () => { state.anio = b.dataset.anio; render(); }));
    root.querySelectorAll('tr[data-runid]').forEach(fila => fila.addEventListener('click', () => { window.location.hash = `#/control-results/${fila.dataset.runid}`; }));
  }

  render();
}

/** Los definitivos, más una marca en los meses donde un control tiene sólo un borrador. */
function conBorradores(definitivos, todos) {
  const out = new Map();
  for (const [period, deTodos] of todos) {
    const propios = definitivos.get(period);
    out.set(period, new Map([...deTodos].map(([id, e]) => [id, propios?.get(id) || { ...e, borrador: true }])));
  }
  return out;
}

function vistazoHtml(v, anio) {
  if (!v) return `En ${esc(anio)} todavía no hay ninguna corrida marcada como revisada.`;
  if (v.soloReportes) return `En ${esc(anio)} sólo se generaron reportes: no hay ningún control revisado.`;
  const mes = (p) => periodToLabel(p).split(' ')[0].toLowerCase();
  const { ultimo: u, peor } = v;
  const como = `${u.con ? `${u.con} de ${u.total} ${u.total === 1 ? 'control' : 'controles'} con diferencias` : `${u.total} ${u.total === 1 ? 'control' : 'controles'}, ninguno con diferencias`}${u.sin ? ` y ${u.sin} sin controlar` : ''}`;
  return `<strong>Último mes, ${esc(mes(u.mes))}:</strong> ${como}.${
    !peor ? '' : peor.mes === u.mes ? ' Es el mes con más del año.' : ` El mes con más fue ${esc(mes(peor.mes))}: ${peor.con} de ${peor.total}.`}`;
}

// Exportadas para el fixture de tests/e2e/checklistHeaderContrast.spec.js: estas dos tablas no pasan por enhanceGrid(),
// así que el color de su encabezado se cuida acá.
export function tablaDelAnio(meses, grupos, porMes) {
  const corto = (p) => periodToLabel(p).slice(0, 3);
  return `
    <table class="anio">
      <thead><tr><th scope="col">Control</th>${meses.map(m => `<th scope="col"><abbr title="${esc(periodToLabel(m))}">${esc(corto(m))}</abbr></th>`).join('')}</tr></thead>
      ${grupos.map(([grupo, controles]) => `
        <tbody>
          <tr class="anio__grupo"><th colspan="${meses.length + 1}" scope="rowgroup">${esc(grupo)}</th></tr>
          ${controles.map(c => `
            <tr><th scope="row">${esc(c.label)}</th>${meses.map(m => {
              const e = porMes.get(m)?.get(c.id), x = celda(e);
              const dice = `${c.label}, ${periodToLabel(m)}: ${x.dice}`;
              return `<td>${e
                ? `<a class="anio__celda anio__celda--${x.clase}" href="#/control-results/${esc(String(e.run.id))}" aria-label="${esc(dice)}" title="${esc(`${dice}.${e.summary?.headline ? ` ${e.summary.headline}` : ''}`)}">${esc(x.texto)}</a>`
                : `<span class="anio__celda" title="${esc(dice)}">${x.texto}</span>`}</td>`;
            }).join('')}</tr>`).join('')}
        </tbody>`).join('')}
    </table>`;
}

export function renderDraftsSection(drafts, clientId) {
  const rows = drafts.map(d => {
    const date = d.createdAt
      ? new Date(d.createdAt).toLocaleString('es-AR', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })
      : '';
    const ctrls = (d.selectedControls || []).map(id => CONTROL_REGISTRY[id]?.label || id).join(', ');
    return `
      <tr style="cursor:pointer;" data-runid="${esc(String(d.id))}">
        <td style="padding:var(--sp-2) var(--sp-3);">${esc(periodToLabel(d.period))}</td>
        <td style="padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">${esc(date)}</td>
        <td style="padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">${esc(ctrls)}</td>
        <td style="padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);color:var(--color-text-muted);">${esc(d.notes || '')}</td>
        <td style="padding:var(--sp-2) var(--sp-3);text-align:right;">
          <a href="#/control-results/${d.id}" class="btn btn--ghost btn--sm">Abrir →</a>
        </td>
      </tr>
    `;
  }).join('');

  return `
    <details open style="margin-top:var(--sp-5);">
      <summary style="cursor:pointer;font-size:var(--text-base);font-weight:var(--fw-semibold);color:var(--color-primary);user-select:none;margin-bottom:var(--sp-2);">
        📝 Borradores pendientes (${drafts.length})
      </summary>
      <p class="text-muted text-sm" style="margin:0 0 var(--sp-2);">
        Estas corridas todavía están en borrador. Abrilas para revisarlas y marcarlas como revisadas.
      </p>
      <div class="card">
        <div class="card__body" style="padding:0;">
          <table class="data-table data-table--compact" style="margin:0;width:100%;">
            <thead>
              <tr style="background:var(--color-bg-subtle);color:var(--color-text);">
                <th style="padding:var(--sp-2) var(--sp-3);text-align:left;">Período</th>
                <th style="padding:var(--sp-2) var(--sp-3);text-align:left;">Ejecutado</th>
                <th style="padding:var(--sp-2) var(--sp-3);text-align:left;">Controles</th>
                <th style="padding:var(--sp-2) var(--sp-3);text-align:left;">Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    </details>
  `;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
