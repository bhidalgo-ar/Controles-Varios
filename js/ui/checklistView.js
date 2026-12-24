// checklistView.js — Grilla de meses × controles para un cliente
//
// Muestra qué controles se ejecutaron en cada período. Por
// default sólo cuenta los runs marcados como definitivos — los borradores
// quedan ocultos pero se pueden ver con un toggle.

import { getClient, getControlRuns, getControlRunResults, getControlConfigsForClient, getConfig } from '../db.js';
import { CONTROL_REGISTRY }              from '../controls/registry.js';
import { filterControlsForClient }       from '../controls/scope.js';
import { periodToLabel, periodOptions }  from '../utils/dates.js';
import { DEFAULT_SEMAFORO_THRESHOLD_PCT } from '../controls/semaforo.js';
import { latestResultByControl } from '../controls/runCompleteness.js';
import { setHeader } from './appHeader.js';

// Columnas del checklist: los controles que se le ofrecen a este cliente, con el
// mismo criterio que el botón "Todos" del Paso 1 (`group.primary`) — no tiene
// sentido pedirle a un cliente Axton que complete controles de Marval. La
// variante secundaria de un control (Generar Reporte de Brutos) no pide columna.
// Además, todo control que ya tenga un resultado en pantalla: algo que se corrió
// no puede faltar porque hoy no se ofrezca.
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

  // Pre-cargo los resultados de cada run (para conocer status por control)
  const runDataById = new Map();  // runId → { run, rows }
  for (const run of allRuns) {
    const results = await getControlRunResults(run.id);
    runDataById.set(run.id, { run, rows: results });
  }

  // Estado local de la vista
  const state = { includeDrafts: false };

  function render() {
    // Filtramos runs según el toggle
    const runs = state.includeDrafts ? allRuns : allRuns.filter(r => r.isDefinitive === true);

    // periodMap: period → Map(controlId → { runId, status, headline, isDraft })
    const periodMap = new Map();
    for (const period of new Set(runs.map(r => r.period))) {
      const latest = latestResultByControl(
        runs.filter(r => r.period === period).map(r => runDataById.get(r.id)),
        { registry: CONTROL_REGISTRY, thresholdPct });
      if (!latest.size) continue;
      periodMap.set(period, new Map([...latest].map(([controlId, { run, summary, tier }]) => [controlId, {
        runId: run.id,
        status: tier === 'ok' ? 'success' : tier === 'warn' ? 'warning' : tier,
        headline: summary.headline || '',
        isDraft: !run.isDefinitive,
      }])));
    }

    // Borradores pendientes: todos los runs con isDefinitive=false
    const drafts = allRuns.filter(r => !r.isDefinitive);

    const last12 = periodOptions(12).map(p => p.value);
    const allPeriods = new Set([...last12, ...periodMap.keys()]);
    const periods = [...allPeriods].sort().reverse();
    const controls = checklistControls(client, controlConfigsByControlId,
      new Set([...periodMap.values()].flatMap(m => [...m.keys()])));

    // Volver, el cliente y la acción primaria van a la barra superior — el
    // link es el mismo de siempre, sólo cambió de lugar.
    setHeader({
      back:    { label: '← Inicio', href: '#/' },
      context: { name: client.name, meta: 'Estado de controles' },
      primary: { label: '▶ Ejecutar controles', href: `#/controls/${client.id}` },
    });

    root.innerHTML = `
      <div class="page-content">
        <div class="page-actions">
          <div class="page-actions__title">
            <h2 style="margin:0;">Estado de controles</h2>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin:0 0 var(--sp-3);gap:var(--sp-3);flex-wrap:wrap;">
          <p class="text-muted" style="margin:0;font-size:var(--text-sm);">
            Click en una celda para abrir los resultados.
            <span style="margin-left:var(--sp-2);color:var(--color-match-exact,green);">✓ Sin diferencias</span>
            <span style="margin-left:var(--sp-2);color:var(--color-warning);">⚠ Con diferencias</span>
            <span style="margin-left:var(--sp-2);color:var(--color-danger);">⛔ Error</span>
            <span style="margin-left:var(--sp-2);color:var(--neutral-tx);">◌ Sin controlar</span>
            <span style="margin-left:var(--sp-2);color:var(--color-text-muted);">— No ejecutado</span>
          </p>
          <label style="display:flex;align-items:center;gap:var(--sp-2);cursor:pointer;font-size:var(--text-sm);">
            <input type="checkbox" id="js-include-drafts" ${state.includeDrafts ? 'checked' : ''}>
            <span>Incluir borradores (📝)</span>
          </label>
        </div>

        <div class="card">
          <div class="card__body" style="padding:0;overflow-x:auto;">
            ${buildChecklistTable(periods, controls, periodMap)}
          </div>
        </div>

        <p class="text-sm text-muted" style="margin-top:var(--sp-3);">
          ${periods.length} períodos · ${countTotal(periodMap)} controles ${state.includeDrafts ? '(definitivos + borradores)' : 'definitivos'} sobre ${periods.length * controls.length} posibles.
        </p>

        ${drafts.length > 0 ? renderDraftsSection(drafts, client.id) : ''}
      </div>
    `;

    // Toggle "Incluir borradores"
    root.querySelector('#js-include-drafts').addEventListener('change', (e) => {
      state.includeDrafts = e.target.checked;
      render();
    });

    // Click handlers en celdas con runId
    root.querySelectorAll('[data-runid]').forEach(cell => {
      cell.addEventListener('click', () => {
        const id = cell.dataset.runid;
        if (id) window.location.hash = `#/control-results/${id}`;
      });
      cell.style.cursor = 'pointer';
    });
  }

  render();
}

// Exportadas sólo para el fixture de tests/e2e/checklistHeaderContrast.spec.js —
// son las dos tablas de esta pantalla que NO pasan por enhanceGrid() (no tienen
// buscador/paginación), así que el fix de contraste de encabezado de #108/#110
// (table.rb-grid thead th) no las alcanza y necesitan su propio color inline.
export function buildChecklistTable(periods, controls, periodMap) {
  const stickyCell = `
    position:sticky;left:0;z-index:1;background:var(--color-surface);
    border-right:1px solid var(--color-border);font-weight:var(--fw-semibold);
  `;
  const headRow = `
    <tr>
      <th style="${stickyCell}text-align:left;padding:var(--sp-2) var(--sp-3);background:var(--color-bg-subtle);color:var(--color-text);">Período</th>
      ${controls.map(c => `
        <th style="text-align:center;padding:var(--sp-2) var(--sp-3);background:var(--color-bg-subtle);color:var(--color-text);min-width:130px;">
          <div style="font-size:var(--text-sm);">${esc(c.label)}</div>
        </th>
      `).join('')}
    </tr>
  `;

  const bodyRows = periods.map(p => {
    const m = periodMap.get(p) || new Map();
    const cells = controls.map(c => buildStatusCell(m.get(c.id))).join('');
    return `
      <tr>
        <td style="${stickyCell}padding:var(--sp-2) var(--sp-3);white-space:nowrap;">${esc(periodToLabel(p))}</td>
        ${cells}
      </tr>
    `;
  }).join('');

  return `
    <table class="data-table data-table--compact" style="margin:0;width:100%;border-collapse:collapse;">
      <thead>${headRow}</thead>
      <tbody>${bodyRows}</tbody>
    </table>
  `;
}

function buildStatusCell(entry) {
  if (!entry) {
    return `<td style="text-align:center;color:var(--color-text-muted);padding:var(--sp-2);">—</td>`;
  }
  const icon = entry.status === 'success' ? '✓'
             : entry.status === 'warning' ? '⚠'
             : entry.status === 'error'   ? '⛔'
             : entry.status === 'unchecked' ? '◌'
             : 'ℹ';
  const color = entry.status === 'success' ? 'var(--color-match-exact, green)'
              : entry.status === 'warning' ? 'var(--color-warning)'
              : entry.status === 'error'   ? 'var(--color-danger)'
              : entry.status === 'unchecked' ? 'var(--neutral-tx)'
              : 'var(--color-primary)';
  const bg = entry.status === 'success' ? 'rgba(0,156,64,0.08)'
           : entry.status === 'warning' ? 'rgba(255,176,0,0.12)'
           : entry.status === 'error'   ? 'rgba(220,53,69,0.12)'
           : entry.status === 'unchecked' ? 'var(--neutral-bg)'
           : 'transparent';
  const draftBadge = entry.isDraft
    ? `<span style="font-size:0.7em;margin-left:4px;opacity:0.7;" title="Borrador">📝</span>`
    : '';
  return `
    <td data-runid="${esc(String(entry.runId))}"
        title="${esc(entry.status === 'unchecked' ? `Sin controlar. ${entry.headline}` : entry.headline)}${entry.isDraft ? ' (borrador)' : ''}"
        style="text-align:center;padding:var(--sp-2);background:${bg};color:${color};font-size:1.2em;font-weight:var(--fw-semibold);${entry.isDraft ? 'opacity:0.75;' : ''}">
      ${icon}${draftBadge}
    </td>
  `;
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
        Estos runs todavía no se promocionaron a definitivos. Abrilos para revisar o marcarlos.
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

function countTotal(periodMap) {
  let n = 0;
  for (const m of periodMap.values()) n += m.size;
  return n;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
