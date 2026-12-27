// clientsList.js — Pantalla de inicio: lista de clientes
//
// De un vistazo: el estado del mes de cada cliente (semáforo), qué controles
// corrió y cuándo. Desde acá el usuario ejecuta controles, ve resultados,
// o entra al menú "⋯" para agrupadores / checklist / borrar.

import {
  getClients, getInactiveClients, createClient, hideClient, unhideClient, deleteClient, getControlRuns, getControlRunResults,
  getControlConfigsForClient, exportDbBackupFile, readBackupFile, importDbBackup, inspectDbBackup, countStoredData, getConfig, isStorageFullError,
  previewClientCode,
} from '../db.js';
import { showToast, showConfirm } from './toast.js';
import { CONTROL_REGISTRY } from '../controls/registry.js';
import { DEFAULT_SEMAFORO_THRESHOLD_PCT } from '../controls/semaforo.js';
import { latestResultByControl } from '../controls/runCompleteness.js';
import { estadoDelMes, GRUPOS, porDondeEmpieza, tierDelMes } from '../controls/carteraDelMes.js';
import { clienteParecido } from '../utils/clienteParecido.js';
import { periodToLabel, currentPeriod, previousPeriod, nextPeriod, dateSuffix } from '../utils/dates.js';
import { mesElegido, elegirMes } from '../utils/mesElegido.js';
import { renderHelpPopover, CONTROL_HELP } from './helpPopover.js';
import { downloadBlob } from '../utils/exportData.js';
import { EXPORT_PRIVACY_NOTE } from './runExport.js';
import { tryAutoLoadSeed, getLoadedSeedMeta, inspectSeed, applySeed, revisarSeedPublicado, getAjustesPropios, tryLoadKnownCompanies, tryLoadKnownConsultants } from '../seed/importSeed.js';
import { setHeader } from './appHeader.js';
import { icon } from './icons.js';
import { olvidarNombres } from './nombresRecordados.js';
import { PARAMETROS_CONFIG_ID, PARAM_DEFS } from '../controls/meta4Parametros.js';
import { mensajeError } from '../utils/mensajeError.js';

const TIER_DOT = { ok: 'ok', warn: 'warn', error: 'error', neutral: 'neutral', info: 'neutral', unchecked: 'unchecked' };

function closeAllRowMenus() {
  document.querySelectorAll('.row-menu__panel').forEach(p => p.setAttribute('hidden', ''));
  document.getElementById('js-data-menu-btn')?.setAttribute('aria-expanded', 'false');
}

// Cierra cualquier menú abierto ("⋯" de una fila o "Datos ▾") al clickear
// afuera o con Escape. Se registra una sola vez a nivel módulo (el módulo sólo
// se evalúa una vez por carga de página).
document.addEventListener('click', closeAllRowMenus);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAllRowMenus(); });

// El panel usa position:fixed calculado desde el botón (en vez de depender
// de position:absolute contra un ancestro) porque la tabla vive dentro de un
// contenedor con overflow-x:auto — eso hace que el navegador recorte
// cualquier hijo que se salga verticalmente, y el menú quedaba tapado.
function positionRowMenuPanel(btn, panel) {
  const rect = btn.getBoundingClientRect();
  panel.style.position = 'fixed';
  panel.style.top = `${rect.bottom + 4}px`;
  panel.style.left = 'auto';
  panel.style.right = `${window.innerWidth - rect.right}px`;
}

// El filtro y la búsqueda del inicio, para encontrarlos puestos al volver (D-216). Sólo en memoria.
let filtrosDelInicio = { grupo: 'todos', busca: '' };

/**
 * Renderiza la pantalla de clientes en el elemento indicado.
 * @param {HTMLElement} root
 */
export async function renderClientsList(root) {
  const state = { period: mesElegido() ?? currentPeriod(), ...filtrosDelInicio };

  root.innerHTML = `
    <div class="page-content">
      <div class="page-actions">
        <div class="page-actions__title">
          <h2>Clientes</h2>
          <span id="js-control-help"></span>
          <span id="js-seed-version" style="font-size:var(--text-xs);color:var(--t3);margin-left:var(--sp-3);"></span>
        </div>
      </div>
      <input type="file" accept="application/json" id="js-seed-file-input" hidden>
      <input type="file" accept="application/json" id="js-backup-file-input" hidden>
      <div id="js-seed-aviso" hidden></div>
      <div id="js-clients-container">
        <div class="skeleton-cards">
          ${[0,1,2].map(() => `
            <div class="skeleton-card">
              <div class="skeleton-line skeleton-line--title"></div>
              <div class="skeleton-line skeleton-line--sm"></div>
              <div class="skeleton-line skeleton-line--sm"></div>
              <div class="skeleton-footer"></div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  // El período y las acciones de la pantalla viven en la barra superior: el mes
  // como contexto (es lo que decide qué muestra la tabla), "Datos ▾" plegado
  // porque son acciones raras (regla 2) y "+ Nuevo cliente" como secundaria.
  // Los ids y los handlers son los mismos de siempre — sólo cambian de lugar.
  const monthSelector = buildMonthSelector();
  const dataMenu = buildDataMenu();
  setHeader({
    context: monthSelector,
    tools: dataMenu,
    primary: {
      label: '+ Nuevo cliente',
      variant: 'secondary',
      id: 'js-new-client-btn',
      onClick: () => showCreateModal(root, state),
    },
  });

  monthSelector.querySelector('#js-month-prev').addEventListener('click', () => changeMonth(root, state, previousPeriod));
  monthSelector.querySelector('#js-month-next').addEventListener('click', () => changeMonth(root, state, nextPeriod));
  dataMenu.querySelector('#js-backup-export-btn').addEventListener('click', handleBackupExport);
  dataMenu.querySelector('#js-backup-import-btn').addEventListener('click', () => root.querySelector('#js-backup-file-input').click());
  dataMenu.querySelector('#js-seed-import-btn').addEventListener('click', () => root.querySelector('#js-seed-file-input').click());
  root.querySelector('#js-backup-file-input').addEventListener('change', (e) => handleBackupImport(e));
  root.querySelector('#js-seed-file-input').addEventListener('change', (e) => handleSeedFileChosen(e, root, state));
  renderHelpPopover(root.querySelector('#js-control-help'), CONTROL_HELP);

  updateMonthLabel(root, state);
  await updateSeedVersionLabel(root);

  // El aviso va arriba de la lista: se lo espera un momento para que no la corra cuando ya se está usando.
  const aviso = avisarSeedPublicado(root, state);
  await Promise.race([aviso, new Promise(r => setTimeout(r, 800))]);
  await reloadList(root, state);
  await aviso;
}

// Si la configuración publicada con la app es más nueva que la de este
// navegador, lo dice y la aplica con un clic (D-150). Nunca la aplica sola: qué
// parámetros usa un control no puede cambiar sin que el analista se entere.
async function avisarSeedPublicado(root, state) {
  try {
    const seed = await tryAutoLoadSeed();
    if (!seed) return;
    const { hayNovedad, primeraVez, inspection } = await revisarSeedPublicado(seed);
    await updateSeedVersionLabel(root);
    const aviso = root.querySelector('#js-seed-aviso');
    if (!aviso) return;   // cambió de pantalla mientras cargaba

    aviso.hidden = inspection.compatible && !hayNovedad;
    if (!inspection.compatible) {
      aviso.innerHTML = `
        <div class="alert alert--warning" style="margin-bottom:var(--sp-4);">
          <div>No se pudo leer la configuración publicada de los clientes. Seguís trabajando con la que ya tenías; avisale a quien administra la app.</div>
        </div>
      `;
      return;
    }
    if (!hayNovedad) { aviso.innerHTML = ''; return; }

    const version = `v${inspection.seedConfigVersion}${seed.updatedAt ? `, del ${String(seed.updatedAt).split('-').reverse().join('/')}` : ''}`;
    aviso.innerHTML = `
      <div class="alert alert--info" style="align-items:center;margin-bottom:var(--sp-4);">
        <div style="flex:1;">
          <strong>${primeraVez
            ? `Podés cargar la cartera de H&amp;A (${esc(inspection.clientCount)} clientes, ${esc(version)}).`
            : `Hay una configuración nueva de los clientes (${esc(version)}).`}</strong>
          No se toca lo que hayas ajustado en este navegador ni tus corridas guardadas.
        </div>
        <button type="button" class="btn btn--primary btn--sm" id="js-seed-aplicar">${primeraVez ? 'Cargar cartera' : 'Actualizar clientes'}</button>
      </div>
    `;
    ofrecerCarteraEnLaBienvenida(root);
    root.querySelector('#js-seed-aplicar').addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      // En otra pestaña se pudo aplicar una más nueva mientras ésta estaba abierta.
      if ((await revisarSeedPublicado(seed)).hayNovedad) await aplicarSeed(seed, root, state);
      await avisarSeedPublicado(root, state);
    });
  } catch (err) {
    // El aviso es una ayuda: si falla, el inicio tiene que seguir andando.
    showToast(`No se pudo revisar si hay una configuración nueva de los clientes. ${mensajeError(err)}`, 'warning');
  }
}

/** En la bienvenida, la cartera para cargar es el botón principal y no un aviso arriba de la foto. */
function ofrecerCarteraEnLaBienvenida(root) {
  const acciones = root.querySelector('.bienvenida__acciones');
  const aviso = root.querySelector('#js-seed-aviso');
  const boton = aviso?.querySelector('#js-seed-aplicar');
  if (!acciones || !boton) return;
  acciones.querySelector('#js-seed-aplicar')?.remove();
  boton.classList.remove('btn--sm');
  boton.textContent = 'Cargar la cartera';
  acciones.prepend(boton);
  acciones.querySelector('#js-first-client-btn').className = 'btn btn--secondary';
  const nota = root.querySelector('#js-bienvenida-nota');
  nota.textContent = aviso.querySelector('.alert').innerText.replace(/\s+/g, ' ').trim();
  nota.hidden = false;
  aviso.hidden = true;
}

// El selector de mes y el menú "Datos ▾" se cuelgan de la barra superior, así
// que se arman como elementos sueltos (no salen del innerHTML de la pantalla).
function buildMonthSelector() {
  const el = document.createElement('div');
  el.className = 'month-selector';
  el.innerHTML = `
    <button type="button" class="month-selector__arrow" id="js-month-prev" aria-label="Mes anterior">‹</button>
    <span class="month-selector__label" id="js-month-label"></span>
    <button type="button" class="month-selector__arrow" id="js-month-next" aria-label="Mes siguiente">›</button>
  `;
  return el;
}

// Importar cartera / Respaldo / Restaurar: se usan de vez en cuando y ninguna
// es la acción de la pantalla, así que van plegadas en un menú. Reusa el panel
// de los menús "⋯" de cada fila, incluido el cierre al clickear afuera.
function buildDataMenu() {
  const el = document.createElement('div');
  el.className = 'row-menu';
  el.innerHTML = `
    <button type="button" class="btn btn--ghost btn--sm btn--pill" id="js-data-menu-btn"
            aria-haspopup="true" aria-expanded="false">Datos ▾</button>
    <div class="row-menu__panel" hidden>
      <button class="row-menu__item" id="js-seed-import-btn" title="Importa la cartera de clientes desde un archivo de seed">Importar cartera</button>
      <button class="row-menu__item" id="js-backup-export-btn" title="Descarga un archivo con todos los clientes, sesiones y corridas guardadas en este navegador">Respaldo</button>
      <button class="row-menu__item" id="js-backup-import-btn" title="Reemplaza todos los datos de este navegador por los de un archivo de respaldo">Restaurar respaldo</button>
    </div>
  `;

  const btn = el.querySelector('#js-data-menu-btn');
  const panel = el.querySelector('.row-menu__panel');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = panel.hasAttribute('hidden');
    closeAllRowMenus();
    if (wasHidden) {
      positionRowMenuPanel(btn, panel);
      panel.removeAttribute('hidden');
      btn.setAttribute('aria-expanded', 'true');
    }
  });
  // Elegir una opción cierra el menú: el click burbujea hasta el listener de
  // document, así que acá no hace falta nada más.
  return el;
}

async function updateSeedVersionLabel(root) {
  const label = root.querySelector('#js-seed-version');
  if (!label) return;
  const meta = await getLoadedSeedMeta();
  const ajustes = meta ? await getAjustesPropios() : [];
  label.textContent = (meta
    ? `Seed v${meta.configVersion}${meta.updatedAt ? ` · ${meta.updatedAt}` : ''}`
    : 'Sin seed importado')
    + (ajustes.length ? ` · ${ajustes.length} ${ajustes.length === 1 ? 'control' : 'controles'} con ajuste propio` : '');
  label.title = ajustes.length
    ? `En este navegador están configurados distinto de la última versión que aplicaste: ${ajustes.map(nombreConfig).join(', ')}`
    : '';
}

async function changeMonth(root, state, stepFn) {
  state.period = stepFn(state.period);
  elegirMes(state.period);
  updateMonthLabel(root, state);
  await reloadList(root, state);
}

// El selector de mes vive en la barra superior, fuera de `root`.
function updateMonthLabel(root, state) {
  const label = document.querySelector('#js-month-label');
  if (label) label.textContent = periodToLabel(state.period);
}

async function reloadList(root, state) {
  const container = root.querySelector('#js-clients-container');
  if (!container) return;   // cambió de pantalla mientras cargaba
  const [clients, hiddenCount] = await Promise.all([
    getClients(),
    getInactiveClients().then(l => l.length),
  ]);

  // Va abajo de la tabla: es una salida, no una acción de la pantalla.
  const hiddenLinkHtml = hiddenCount > 0
    ? `<p class="home-hidden-note">
         ${hiddenCount} cliente${hiddenCount === 1 ? '' : 's'} oculto${hiddenCount === 1 ? '' : 's'} — nada se borró, ${hiddenCount === 1 ? 'está' : 'están'} fuera de esta lista.
         <button type="button" class="home-hidden-note__link" id="js-hidden-clients-btn">Verlos</button>
       </p>`
    : '';

  if (clients.length === 0) {
    // Con clientes ocultos pero ninguno activo, la pantalla de bienvenida
    // ("Bienvenido a Controles Nómina") sería engañosa — no es la primera vez.
    if (hiddenCount > 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon" style="margin-bottom:var(--sp-3);font-size:2.4em;">${icon('ocultar')}</div>
          <div class="empty-state__title">No hay clientes activos</div>
          <p class="empty-state__text" style="margin-bottom:var(--sp-5);">
            Tenés ${hiddenCount} cliente${hiddenCount === 1 ? '' : 's'} oculto${hiddenCount === 1 ? '' : 's'} — nada se borró, sólo están fuera de esta lista.
          </p>
          <button class="btn btn--primary" id="js-hidden-clients-btn">Ver clientes ocultos</button>
        </div>
      `;
      container.querySelector('#js-hidden-clients-btn').addEventListener('click', () => showHiddenClientsModal(root, state));
      return;
    }
    container.innerHTML = `
      <div class="bienvenida">
        <div class="bienvenida__portada">
          <img class="bienvenida__logo" src="assets/marca/logo-blanco.svg" alt="Hidalgo &amp; Asociados">
          <p class="bienvenida__frase"><b>Impulsando</b> espacios de transformación en Recursos Humanos</p>
        </div>
        <div class="bienvenida__cuerpo">
          <h1>Controles Nómina</h1>
          <p>Cruza los archivos del cliente contra el Tabulado y te muestra dónde no cierran, sin subir nada a internet.</p>
          <ol>
            <li><b>Creá un cliente.</b> Guarda su catálogo de conceptos y sus columnas.</li>
            <li><b>Cargá los archivos.</b> Sólo los que necesite cada control.</li>
            <li><b>Ejecutá los controles.</b> Mirás los resultados y bajás un Excel con las diferencias.</li>
          </ol>
          <div class="bienvenida__acciones">
            <button class="btn btn--primary" id="js-first-client-btn">Crear primer cliente</button>
          </div>
          <p class="bienvenida__nota" id="js-bienvenida-nota" hidden></p>
          <p class="bienvenida__nota">${icon('candado')} Todos los datos quedan guardados en este navegador.</p>
        </div>
      </div>
    `;
    ofrecerCarteraEnLaBienvenida(root);
    container.querySelector('#js-first-client-btn').addEventListener('click', () => showCreateModal(root, state));
    return;
  }

  const thresholdPct = (await getConfig('semaforoThresholdPct')) ?? DEFAULT_SEMAFORO_THRESHOLD_PCT;
  const rows = await Promise.all(clients.map(c => buildClientRowData(c, state.period, thresholdPct)));

  const monthName = periodToLabel(state.period).split(' ')[0];
  container.innerHTML = `
    <div class="home-filtros">
      <div class="home-filtros__grupos" role="group" aria-label="Filtrar por estado del mes">
        ${GRUPOS.map(([id, texto]) => `<button type="button" class="legxctrl__chip" data-filtro-grupo="${id}">${texto} <span class="count">${id === 'todos' ? rows.length : rows.filter(r => r.grupo === id).length}</span></button>`).join('')}
      </div>
      <input type="search" class="form-input" id="js-home-buscar" placeholder="Buscar cliente" aria-label="Buscar cliente" value="${esc(state.busca)}">
    </div>
    <div class="card home-table-card">
      <div class="home-table">
        <div class="home-table__head">
          <span>Cliente</span>
          <span>Últimos seis meses</span>
          <span>${esc(monthName)}</span>
          <span style="text-align:right;">Lo que sigue</span>
        </div>
        ${rows.map(renderClientRow).join('')}
        <p class="home-table__nadie" id="js-home-nadie" hidden>Ningún cliente coincide.</p>
      </div>
    </div>
    <p class="home-leyenda">
      ${['ok', 'warn', 'error', 'unchecked'].map(t => `<span><span class="home-mes home-mes--${t}"></span>${TEXTO_TIER[t]}</span>`).join('')}
      <span><span class="home-mes"></span>sin correr</span>
    </p>
    <p class="home-hidden-note">Ves lo que se corrió en este navegador: es tu cartera, no la del equipo.</p>
    ${hiddenLinkHtml}
  `;

  rows.forEach(r => attachRowEvents(container, r, root, state));
  wireFiltros(container, rows, state);
  const dibujo = state.dibujo = {};
  pintarHistorial(container, rows, thresholdPct, () => state.dibujo === dibujo && container.isConnected);
  container.querySelector('#js-hidden-clients-btn')?.addEventListener('click', () => showHiddenClientsModal(root, state));
}

/**
 * Panel de clientes ocultos: reactivar (vuelve a la lista, sin tocar nada)
 * o borrar definitivamente (cascada completa, irreversible — pide tipear el
 * nombre del cliente para confirmar, misma fricción que borrar un repo en
 * GitHub). Sólo se llega hasta acá desde el link "N clientes ocultos", nunca
 * directo desde el menú de un cliente activo.
 */
async function showHiddenClientsModal(root, state) {
  /** La confirmación ocupa el lugar de la lista, en la misma ventana: no se abre otra encima. */
  const confirmarEnLaVentana = (body, nombre) => new Promise(resolve => {
    body.innerHTML = `
      <p style="margin:0;">Esto borra TODO lo de «${esc(nombre)}» para siempre: corridas, resultados, agrupadores, catálogo. No hay vuelta atrás.</p>
      <label class="form-label" for="js-confirm-typed" style="display:block;margin-top:var(--sp-4);">Escribí el nombre del cliente para confirmar</label>
      <input type="text" class="form-input" id="js-confirm-typed" autocomplete="off" placeholder="${esc(nombre)}">
      <div style="display:flex;justify-content:flex-end;gap:var(--sp-3);margin-top:var(--sp-4);">
        <button type="button" class="btn btn--ghost" id="js-confirm-cancel">Volver a la lista</button>
        <button type="button" class="btn btn--danger" id="js-confirm-ok" disabled>Borrar definitivamente</button>
      </div>`;
    const campo = body.querySelector('#js-confirm-typed'), ok = body.querySelector('#js-confirm-ok');
    campo.addEventListener('input', () => { ok.disabled = campo.value.trim() !== nombre; });
    ok.addEventListener('click', () => resolve(true));
    body.querySelector('#js-confirm-cancel').addEventListener('click', () => resolve(false));
    campo.focus();
  });

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  async function renderBody() {
    const hidden = await getInactiveClients();
    const body = overlay.querySelector('.modal__body');
    body.innerHTML = hidden.length === 0
      ? `<p class="text-muted" style="padding:var(--sp-4) 0;text-align:center;">No hay clientes ocultos.</p>`
      : hidden.map(c => `
          <div class="row-menu-list-item" data-client-id="${c.id}" style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);padding:var(--sp-3) 0;border-bottom:1px solid var(--color-border);">
            <div>
              <strong>${esc(c.name)}</strong>
              <span class="text-sm text-muted" style="display:block;">${esc(c.code)}</span>
            </div>
            <div style="display:flex;gap:var(--sp-2);flex-shrink:0;">
              <button class="btn btn--ghost btn--sm js-unhide-btn">Reactivar cliente</button>
              <button class="btn btn--danger btn--sm js-hard-delete-btn">Borrar definitivamente</button>
            </div>
          </div>
        `).join('');

    body.querySelectorAll('.js-unhide-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.closest('[data-client-id]').dataset.clientId);
        await unhideClient(id);
        await renderBody();
        await reloadList(root, state);
      });
    });
    body.querySelectorAll('.js-hard-delete-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('[data-client-id]');
        const id = Number(row.dataset.clientId);
        const client = hidden.find(c => c.id === id);
        if (!await confirmarEnLaVentana(body, client.name)) { await renderBody(); return; }
        try {
          await deleteClient(id);
          olvidarNombres(client.code);
          await renderBody();
          await reloadList(root, state);
        } catch (err) {
          showToast(`No se pudo borrar. ${mensajeError(err)}`, 'danger');
        }
      });
    });
  }

  overlay.innerHTML = `
    <div class="modal" style="max-width:560px;">
      <div class="modal__header">
        <h3>Clientes ocultos</h3>
        <button class="modal__close" id="js-close-hidden-modal">✕</button>
      </div>
      <div class="modal__body"></div>
    </div>
  `;

  overlay.querySelector('#js-close-hidden-modal').addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

  document.body.appendChild(overlay);
  await renderBody();
}

// Deriva, para un cliente y un período, el estado del mes, con qué se sigue y la fecha de la última corrida (de ese
// período, o la más reciente de cualquiera si este mes no se corrió nada).
//
// El estado sale del último resultado de CADA control del mes, no de una sola corrida: correr después otro control no
// puede tapar un rojo.
const TIER_WEIGHT = { error: 0, warn: 1, unchecked: 2, ok: 3, info: 4 };

async function resultadosDelMes(allRuns, period, thresholdPct) {
  const runsWithRows = await Promise.all(allRuns.filter(r => r.period === period)
    .map(async run => ({ run, rows: await getControlRunResults(run.id) })));
  return { runsWithRows, summaries: [...latestResultByControl(runsWithRows, { registry: CONTROL_REGISTRY, thresholdPct }).values()] };
}

export async function buildClientRowData(client, period, thresholdPct) {
  const [allRuns, configs] = await Promise.all([getControlRuns(client.code), getControlConfigsForClient(client.code)]); // corridas: desc por createdAt
  const { runsWithRows, summaries } = await resultadosDelMes(allRuns, period, thresholdPct);
  // La última que dejó resultados; una cancelada sólo se nombra si no hay otra.
  const statusRun = runsWithRows.find(r => r.rows.length > 0)?.run || runsWithRows[0]?.run || null;

  // La del peor control y, a igual color, la última.
  const corridaDelPeor = (lista) => lista.reduce((worst, s) => {
    const diff = worst ? TIER_WEIGHT[s.tier] - TIER_WEIGHT[worst.tier] : -1;
    return diff < 0 || (diff === 0 && (s.run.createdAt || '') > (worst.run.createdAt || '')) ? s : worst;
  }, null)?.run;
  // «Resultados» abre la corrida que explica el color del mes; «Seguir revisando», la peor de las que faltan revisar.
  const resultsRun = corridaDelPeor(summaries) || statusRun;
  const pendingRun = corridaDelPeor(summaries.filter(s => !s.run.isDefinitive)) || resultsRun;

  const { grupo, tier, texto } = estadoDelMes(summaries, runsWithRows.length > 0);
  const dateSourceRun = statusRun || allRuns[0] || null;
  const lastRunText = dateSourceRun
    ? `Última corrida: ${dateSourceRun.period !== period ? `${periodToLabel(dateSourceRun.period)}, ` : ''}`
      + `${fmtRelativeShort(dateSourceRun.createdAt)}, ${dateSourceRun.isDefinitive ? 'revisada' : 'en borrador'}`
    : '';

  return { client, period, resultsRun, pendingRun, grupo, status: { tier, label: texto }, lastRunText, allRuns,
    empieza: porDondeEmpieza(client, allRuns, new Map(configs.map(c => [c.controlId, c]))) };
}

// ── Los últimos seis meses ──────────────────────────────────────────────────
// Se leen después de dibujar la lista: son los resultados de seis meses de toda la cartera, y no se puede hacer esperar al
// inicio por eso. Lo ya leído queda en memoria mientras la app esté abierta; si cambian las corridas del mes, se lee de nuevo.

const HISTORIAL = 6;
const TEXTO_TIER = { ok: 'sin diferencias', warn: 'dentro del umbral, con avisos, o no se pudo comparar todo', error: 'con diferencias', unchecked: 'sin controlar', neutral: 'sólo reportes' };
const mesesLeidos = new Map();

function periodosDelHistorial(period) {
  const out = [period];
  while (out.length < HISTORIAL) out.unshift(previousPeriod(out[0]));
  return out;
}

async function tierDeUnMes(allRuns, period, thresholdPct) {
  const runs = allRuns.filter(r => r.period === period);
  if (!runs.length) return null;
  const clave = `${thresholdPct}|${runs.map(r => `${r.id}:${r.updatedAt}:${r.isDefinitive}`).join('|')}`;
  if (!mesesLeidos.has(clave)) {
    const { summaries } = await resultadosDelMes(runs, period, thresholdPct);
    mesesLeidos.set(clave, summaries.length ? tierDelMes(summaries.map(s => s.tier)) : null);
  }
  return mesesLeidos.get(clave);
}

async function pintarHistorial(container, rows, thresholdPct, sigueVigente) {
  for (const r of rows) {
    for (const p of periodosDelHistorial(r.period)) {
      const tier = p === r.period && r.grupo !== 'empezar' ? r.status.tier : await tierDeUnMes(r.allRuns, p, thresholdPct).catch(() => null);
      if (!sigueVigente()) return;
      const celda = container.querySelector(`[data-client-id="${r.client.id}"] [data-mes="${p}"]`);
      if (!celda) return;
      const texto = `${periodToLabel(p)}: ${tier ? TEXTO_TIER[tier] : 'sin correr'}`;
      celda.className = `home-mes${tier ? ` home-mes--${tier}` : ''}`;
      celda.title = texto;
      celda.setAttribute('aria-label', texto);
    }
  }
}

const SOURCE_SYSTEM_LABEL = { meta4: 'Meta4', axton: 'Axton' };
const PAQUETE_DE = { meta4: { nombre: 'Paquete Meta4', ruta: '#/paquete-meta4' }, axton: { nombre: 'Paquete de Axton', ruta: '#/paquete-axton' } };

/** El botón de la fila: lo que sigue en este cliente. */
const SUBIR_PAQUETE = 'Subir el paquete';
function proximoPaso({ client, period, grupo, empieza, resultsRun, pendingRun }) {
  if (grupo === 'cerrado') return { texto: 'Ver resultados', href: `#/control-results/${resultsRun.id}`, secundario: true };
  if (grupo === 'revision') return { texto: 'Seguir revisando', href: `#/control-results/${pendingRun.id}` };
  return empieza === 'paquete' ? { texto: SUBIR_PAQUETE, href: `${(PAQUETE_DE[client.sourceSystem] || PAQUETE_DE.meta4).ruta}/${client.id}` } : { texto: 'Elegir controles', href: `#/controls/${client.id}` };
}

function renderClientRow(r) {
  const { client, period, status, lastRunText, resultsRun, grupo } = r;
  const sigue = proximoPaso(r);
  // El paquete se vuelve a subir también con una corrida en revisión o cerrada: siempre a la vista, no sólo en el menú ⋯.
  const paquete = PAQUETE_DE[client.sourceSystem] ? `${PAQUETE_DE[client.sourceSystem].ruta}/${client.id}` : null;
  const metaParts = [
    client.sourceSystem ? SOURCE_SYSTEM_LABEL[client.sourceSystem] || client.sourceSystem : null,
    client.team || null,
    client.ccts && client.ccts.length ? client.ccts.join(', ') : null,
  ].filter(Boolean);

  return `
    <div class="home-table__row" data-client-id="${client.id}" data-grupo="${grupo}">
      <div>
        <strong class="home-table__client-name">${esc(client.name)}</strong>
        ${metaParts.length ? `<span class="home-table__client-sub">${esc(metaParts.join(' · '))}</span>` : ''}
        ${client.notes ? `<span class="home-table__client-sub">${esc(client.notes)}</span>` : ''}
      </div>
      <span class="home-meses">${periodosDelHistorial(period).map(p => `<span class="home-mes" data-mes="${p}" role="img">${esc(periodToLabel(p)[0])}</span>`).join('')}</span>
      <span>
        <span class="home-table__status home-table__status--${TIER_DOT[status.tier]}">
          <span class="status-dot status-dot--sm status-dot--${TIER_DOT[status.tier]}"></span>
          ${esc(status.label)}
        </span>
        ${lastRunText ? `<span class="home-table__last-run">${esc(lastRunText)}</span>` : ''}
      </span>
      <div class="home-table__actions">
        <a class="btn ${sigue.secundario ? 'btn--ghost' : 'btn--secondary'} btn--sm btn--pill js-next-btn" href="${sigue.href}">${sigue.texto}</a>
        ${paquete && sigue.href !== paquete ? `<a class="btn btn--ghost btn--sm btn--pill js-subir-paquete" href="${paquete}">${SUBIR_PAQUETE}</a>` : ''}
        <div class="row-menu">
          <button class="btn btn--ghost btn--sm btn--pill js-menu-btn" aria-label="Más acciones de ${esc(client.name)}">⋯</button>
          <div class="row-menu__panel" hidden>
            <button class="row-menu__item js-run-btn">Elegir controles</button>
            ${PAQUETE_DE[client.sourceSystem] ? `<button class="row-menu__item js-paquete-btn">${PAQUETE_DE[client.sourceSystem].nombre}</button>` : ''}
            <button class="row-menu__item js-results-btn" ${resultsRun
              ? `title="${esc(`Abre la corrida: ${fmtRelativeShort(resultsRun.createdAt)}, ${resultsRun.isDefinitive ? 'revisada' : 'en borrador'}`)}"`
              : `disabled title="${esc(`No hay corridas de ${periodToLabel(period)}`)}"`}>Resultados del mes</button>
            <button class="row-menu__item js-checklist-btn">Estado mensual</button>
            <button class="row-menu__item js-groupers-btn">Agrupadores</button>
            <button class="row-menu__item js-hide-btn">Ocultar cliente</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

const sinAcentos = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Los filtros por estado y el buscador. Esconden filas ya dibujadas: no vuelven a leer nada. */
function wireFiltros(container, rows, state) {
  const aplicar = () => {
    const busca = sinAcentos(state.busca.trim());
    let ven = 0;
    for (const r of rows) {
      const va = (state.grupo === 'todos' || r.grupo === state.grupo) && sinAcentos(`${r.client.name} ${r.client.code}`).includes(busca);
      container.querySelector(`[data-client-id="${r.client.id}"]`).hidden = !va;
      if (va) ven++;
    }
    container.querySelectorAll('[data-filtro-grupo]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filtroGrupo === state.grupo)));
    container.querySelector('#js-home-nadie').hidden = ven > 0;
    filtrosDelInicio = { grupo: state.grupo, busca: state.busca };
  };
  container.querySelectorAll('[data-filtro-grupo]').forEach(b => b.addEventListener('click', () => { state.grupo = b.dataset.filtroGrupo; aplicar(); }));
  container.querySelector('#js-home-buscar').addEventListener('input', (e) => { state.busca = e.target.value; aplicar(); });
  aplicar();
}

function attachRowEvents(container, r, root, state) {
  const row = container.querySelector(`[data-client-id="${r.client.id}"]`);
  if (!row) return;

  row.querySelector('.js-run-btn').addEventListener('click', () => {
    window.location.hash = `#/controls/${r.client.id}`;
  });

  const resultsBtn = row.querySelector('.js-results-btn');
  if (r.resultsRun) {
    resultsBtn.addEventListener('click', () => {
      window.location.hash = `#/control-results/${r.resultsRun.id}`;
    });
  }

  row.querySelector('.js-checklist-btn').addEventListener('click', () => {
    window.location.hash = `#/checklist/${r.client.id}`;
  });
  // Los controles que corren sobre la carpeta que deja la extracción de Meta4
  // o sobre los reportes de Axton (specs/importador-paquete-meta4.md e importador-paquete-axton.md).
  row.querySelector('.js-paquete-btn')?.addEventListener('click', () => {
    window.location.hash = `${PAQUETE_DE[r.client.sourceSystem].ruta}/${r.client.id}`;
  });
  row.querySelector('.js-groupers-btn').addEventListener('click', () => {
    window.location.hash = `#/client/${r.client.id}/groupers`;
  });
  row.querySelector('.js-hide-btn').addEventListener('click', async () => {
    row.querySelector('.row-menu__panel')?.setAttribute('hidden', '');
    if (!await showConfirm(
      `¿Ocultar el cliente "${r.client.name}"?\nDesaparece de esta lista pero no se borra nada — lo podés volver a mostrar desde "Clientes ocultos".`,
      { type: 'warning', confirmLabel: 'Ocultar cliente' }
    )) return;
    try {
      await hideClient(r.client.id);
      await reloadList(root, state);
    } catch (err) {
      showToast(`No se pudo ocultar. ${mensajeError(err)}`, 'danger');
    }
  });

  const menuBtn = row.querySelector('.js-menu-btn');
  const panel   = row.querySelector('.row-menu__panel');
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasHidden = panel.hasAttribute('hidden');
    closeAllRowMenus();
    if (wasHidden) {
      positionRowMenuPanel(menuBtn, panel);
      panel.removeAttribute('hidden');
      // Si el usuario scrollea con el menú abierto, la posición fija queda
      // desactualizada — más simple cerrarlo que ir recalculando.
      window.addEventListener('scroll', closeAllRowMenus, { once: true, capture: true });
    }
  });
  panel.addEventListener('click', (e) => e.stopPropagation());
}

async function bajarRespaldo() {
  const ahora = new Date();
  const dia = dateSuffix(ahora).replace(/^(....)(..)/, '$1-$2-');
  const cerrarAviso = showToast('Armando el respaldo. Si hay muchas corridas puede tardar.', 'info', 0);
  try {
    downloadBlob(await exportDbBackupFile(), `controles-nomina-respaldo-${dia}-${ahora.toTimeString().slice(0, 8).replace(/:/g, '-')}.json`);
  } catch (err) {
    console.error('[clientsList] No se pudo armar el respaldo:', err);
    throw err;
  } finally {
    cerrarAviso();
  }
}

async function handleBackupExport() {
  const ok = await showConfirm(
    'El respaldo lleva todo lo que hay guardado en este navegador, con los nombres, sueldos, CUIL y CBU de los empleados '
    + `de todos los clientes. ${EXPORT_PRIVACY_NOTE}`,
    { confirmLabel: 'Bajar respaldo' }
  );
  if (!ok) return;
  try {
    await bajarRespaldo();
    showToast('Respaldo descargado.', 'success');
  } catch {
    showToast('No se pudo armar el respaldo y no se bajó nada. Lo que tenés guardado sigue como estaba. '
      + 'Cerrá otras pestañas, recargá la página y probá de nuevo. Si sigue pasando, avisá antes de borrar algo.', 'danger', 0);
  }
}

const cuantosDatos = ({ clientCount, runCount }) =>
  `${clientCount} ${clientCount === 1 ? 'cliente' : 'clientes'} y ${runCount} ${runCount === 1 ? 'corrida' : 'corridas'}`;

async function handleBackupImport(e) {
  const input = e.target;
  const file = input.files?.[0];
  input.value = ''; // permite volver a elegir el mismo archivo más adelante
  if (!file) return;

  let backup;
  const cerrarAviso = showToast('Leyendo el respaldo. Si es grande puede tardar.', 'info', 0);
  try {
    backup = await readBackupFile(file);
  } catch {
    showToast('No se restauró nada: el archivo elegido no es un respaldo, o está dañado y no se puede leer.', 'danger', 0);
    return;
  } finally {
    cerrarAviso();
  }

  try {
    const inspection = await inspectDbBackup(backup);
    if (!inspection.restorable) {
      showToast(`No se restauró nada. ${inspection.reason}`, 'danger', 0);
      return;
    }

    const actual = await countStoredData();
    const hayAlgo = actual.clientCount > 0 || actual.runCount > 0;
    const fecha = new Date(inspection.exportedAt ?? NaN);
    const del = Number.isNaN(fecha.getTime())
      ? ', sin fecha'
      : `, del ${fecha.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
    const ok = await showConfirm(
      `Este respaldo tiene ${cuantosDatos(inspection)}${del}. `
      + (hayAlgo
        ? `Al restaurarlo se reemplaza TODO lo que hay ahora en este navegador (${cuantosDatos(actual)}). `
          + 'Antes se baja solo un respaldo de lo que tenés ahora, por si necesitás volver atrás: lleva datos personales, guardalo como información confidencial. '
        : 'En este navegador todavía no hay nada guardado. ')
      + '¿Restaurar?',
      { type: 'danger', confirmLabel: 'Restaurar y reemplazar' }
    );
    if (!ok) return;

    if (hayAlgo) {
      try {
        await bajarRespaldo();
      } catch {
        const igual = await showConfirm(
          'No se pudo bajar el respaldo de lo que tenés ahora. Si seguís, lo actual se pierde y no se puede recuperar.',
          { type: 'danger', confirmLabel: 'Restaurar sin respaldo' }
        );
        if (!igual) return;
      }
    }

    const cerrarRestaurando = showToast('Restaurando el respaldo. No cierres la página.', 'info', 0);
    try { await importDbBackup(backup); } finally { cerrarRestaurando(); }
    showToast('Respaldo restaurado. Recargando…', 'success');
    setTimeout(() => window.location.reload(), 900);
  } catch (err) {
    const why = isStorageFullError(err) ? 'el navegador se quedó sin espacio' : 'el archivo tiene datos que la app no puede guardar';
    showToast(`No se restauró nada: ${why}. Lo que tenías guardado sigue como estaba.`, 'danger', 0);
  }
}

async function handleSeedFileChosen(e, root, state) {
  const input = e.target;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  let seed;
  try {
    seed = JSON.parse(await file.text());
  } catch {
    showToast('El archivo elegido no es un JSON válido.', 'danger');
    return;
  }
  await handleSeedFile(seed, root, state);
}

async function handleSeedFile(seed, root, state) {
  const loadedMeta = await getLoadedSeedMeta();
  const inspection = inspectSeed(seed, loadedMeta);

  if (!inspection.compatible) {
    showToast(`No se pudo importar el seed: ${inspection.reason}`, 'danger');
    return;
  }

  const lines = [`Vas a importar ${inspection.clientCount} clientes del seed (v${inspection.seedConfigVersion}).`];
  if (inspection.olderThanLoaded) {
    lines.push(`⚠ Este seed es más viejo que el que ya tenés cargado (v${inspection.loadedConfigVersion}).`);
  }
  lines.push('No se toca tu historial de corridas guardado en este navegador. ¿Continuar?');

  const ok = await showConfirm(lines.join('\n'), {
    type: inspection.olderThanLoaded ? 'danger' : 'warning',
    confirmLabel: 'Importar clientes',
  });
  if (!ok) return;
  await aplicarSeed(seed, root, state);
  await avisarSeedPublicado(root, state);
}

// "MARVAL / Brutos": el nombre que ve el analista, no el id interno.
export function nombreConfig({ clientCode, controlId }) {
  const nombre = controlId === PARAMETROS_CONFIG_ID
    ? 'Parámetros del paquete Meta4'
    : CONTROL_REGISTRY[controlId]?.label
      // Las configuraciones se guardan con una clave propia (`config[].key`), que a veces comparten varios controles.
      || Object.values(CONTROL_REGISTRY).filter(c => c.config?.some(k => k.key === controlId)).map(c => c.label).join(' y ')
      || controlId;
  return `${clientCode} / ${nombre}`;
}

export const NOMBRE_CAMPO_CLIENTE = {
  name: 'nombre',
  legajoKeyMode: 'cómo se compara el legajo',
  diffTolerance: 'tolerancia',
  meta4Clave: 'clave del paquete Meta4',
  sourceSystem: 'sistema de origen',
  team: 'equipo',
  consultant: 'consultor',
  ccts: 'convenios',
  pays: 'cantidad de pagas',
  entityCount: 'cantidad de entidades',
  active: 'si está oculto',
  attributes: 'atributos',
};

async function aplicarSeed(seed, root, state) {
  try {
    const result = await applySeed(seed);
    showToast(`Seed importado: ${result.created.length} clientes nuevos, ${result.updated.length} actualizados.`, 'success');
    const campos = c => `${c.code} (${c.campos.map(f => NOMBRE_CAMPO_CLIENTE[f] || f).join(', ')})`;
    if (result.updated.length) {
      showToast(`Cambiaron los datos de ${result.updated.length} cliente(s): ${result.updated.map(campos).join(' · ')}`, 'info', 0);
    }
    if (result.configUpdated.length) {
      showToast(`Cambió la configuración de ${result.configUpdated.length} control(es): ${result.configUpdated.map(c => nombreConfig(c) + (c.sacada ? ' (se sacó la configuración propia)' : '')).join(', ')}. Las próximas corridas ya la usan.`, 'info', 0);
    }
    if (result.clientOverrides.length) {
      showToast(`${result.clientOverrides.length} cliente(s) tienen en este navegador un valor distinto del publicado y quedó el tuyo: ${result.clientOverrides.map(campos).join(' · ')}`, 'warning', 0);
    }
    if (result.nameConflicts.length) {
      const detail = result.nameConflicts.map(c => `${c.code}: local="${c.localName}" vs seed="${c.seedName}"`).join(' · ');
      showToast(`${result.nameConflicts.length} cliente(s) con nombre distinto al del seed (no se pisó automáticamente): ${detail}`, 'warning', 0);
    }
    if (result.configOverrides.length) {
      // Sólo en los parámetros del paquete se puede decir cuál: las demás configuraciones van enteras.
      const detail = result.configOverrides.map(c => nombreConfig(c)
        + (c.controlId === PARAMETROS_CONFIG_ID ? ` (${c.claves.map(k => PARAM_DEFS[k]?.label || k).join(', ')})` : '')).join(' · ');
      showToast(`${result.configOverrides.length} control(es) tienen en este navegador un valor distinto del publicado y quedó el tuyo. Revisá cuál corresponde: ${detail}`, 'warning', 0);
    }
    if (result.dotacionInvalida.length) {
      showToast(`La dotación de ${result.dotacionInvalida.join(', ')} no vino como número en el archivo y quedó vacía. Avisale a quien lo armó.`, 'warning', 0);
    }
    if (result.personalesIgnorados.length) {
      showToast(`El archivo traía legajos o mails que otra persona había cargado en ${result.personalesIgnorados.map(nombreConfig).join(', ')}. No se tomaron: esos datos quedan en el navegador de cada uno. Si el control los necesita, cargalos acá.`, 'warning', 0);
    }
    await updateSeedVersionLabel(root);
    await reloadList(root, state);
  } catch (err) {
    showToast(`No se pudo importar la cartera. ${mensajeError(err)}`, 'danger');
  }
}

// Arma las opciones de Equipo/Consultor/CCTs a partir de lo que ya hay
// cargado (seed importado + clientes existentes + compañías conocidas del
// seed real todavía commiteado, D-010) — nunca texto libre, así las
// respuestas quedan encerradas a lo que ya se conoce. Si no hay nada
// cargado todavía, el campo queda vacío con una nota explicando por qué
// (en vez de dejar escribir cualquier cosa).
export async function buildClientCatalogs(knownCompanies = [], knownConsultants = []) {
  const [seedTeams, seedConsultants, existingClients] = await Promise.all([
    getConfig('seedTeams'),
    getConfig('seedConsultants'),
    getClients(),
  ]);

  const teamMap = new Map();
  (seedTeams || []).forEach(t => teamMap.set(t.code, t.lead ? `${t.code} — ${t.lead}` : t.code));
  existingClients.forEach(c => { if (c.team && !teamMap.has(c.team)) teamMap.set(c.team, c.team); });
  knownCompanies.forEach(c => { if (c.team && !teamMap.has(c.team)) teamMap.set(c.team, c.team); });
  const teamOptions = [...teamMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  const consultantSet = new Set();
  (seedTeams || []).forEach(t => { if (t.lead) consultantSet.add(t.lead); });
  (seedConsultants || []).forEach(c => { if (c.name) consultantSet.add(c.name); });
  existingClients.forEach(c => { if (c.consultant) consultantSet.add(c.consultant); });
  knownCompanies.forEach(c => { if (c.consultant) consultantSet.add(c.consultant); });
  knownConsultants.forEach(name => { if (name) consultantSet.add(name); });
  const consultantOptions = [...consultantSet].sort((a, b) => a.localeCompare(b));

  const cctSet = new Set();
  existingClients.forEach(c => (c.ccts || []).forEach(cct => { if (cct) cctSet.add(cct); }));
  knownCompanies.forEach(c => (c.ccts || []).forEach(cct => { if (cct) cctSet.add(cct); }));
  const cctOptions = [...cctSet].sort((a, b) => a.localeCompare(b));

  return { teamOptions, consultantOptions, cctOptions };
}

async function showCreateModal(root, state) {
  const [knownCompanies, knownConsultants] = await Promise.all([
    tryLoadKnownCompanies(),
    tryLoadKnownConsultants(),
  ]);
  const { teamOptions, consultantOptions, cctOptions } = await buildClientCatalogs(knownCompanies, knownConsultants);

  const emptyHint = (label) => `<p class="text-sm text-muted" style="margin:var(--sp-1) 0 0;">Todavía no hay ${label} cargados/as — importá el seed o pedile a un admin que los agregue.</p>`;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal__header">
        <h3>Nuevo cliente</h3>
        <button class="modal__close" id="js-close-modal">✕</button>
      </div>
      <div class="modal__body">
        <form id="js-create-client-form">
          <div class="form-group">
            <label class="form-label form-label--required">Nombre del cliente</label>
            <input type="text" class="form-input" id="js-client-name" placeholder="Ej: ACME SA" autofocus
                   list="js-known-companies" autocomplete="off">
            <p class="cliente-codigo" id="js-client-code-preview" aria-live="polite" hidden></p>
            <datalist id="js-known-companies">
              ${knownCompanies.map(c => `<option value="${esc(c.name)}">`).join('')}
            </datalist>
            ${knownCompanies.length
              ? `<p class="text-sm text-muted" style="margin:var(--sp-1) 0 0;">Si el nombre coincide con una de las ${knownCompanies.length} compañías conocidas, el resto de los datos se completa solo (podés cambiarlo después).</p>`
              : ''}
          </div>
          <div class="cliente-parecido" id="js-client-parecido" role="status" hidden></div>
          <fieldset class="form-group chips-opcion">
            <legend class="form-label">Sistema con el que se liquida</legend>
            ${Object.entries(SOURCE_SYSTEM_LABEL).map(([id, texto], i) => `<label class="chips-opcion__item"><input type="radio" name="js-client-source-system" value="${id}" ${i ? '' : 'checked'}><span>${texto}</span></label>`).join('')}
          </fieldset>
          <div class="form-group">
            <label class="form-label">Notas internas (opcional)</label>
            <input type="text" class="form-input" id="js-client-notes" placeholder="Ej: CUIT, contacto, observaciones...">
          </div>
          <details style="margin-top:var(--sp-4);border:1px solid var(--color-border);border-radius:var(--radius-md);padding:var(--sp-3);">
            <summary style="cursor:pointer;font-weight:600;font-size:var(--text-sm);">Más datos del cliente (opcional)</summary>
            <div style="margin-top:var(--sp-4);">
              <div class="form-group">
                <label class="form-label">Código</label>
                <input type="text" class="form-input" id="js-client-code" placeholder="Se genera solo a partir del nombre si lo dejás vacío" style="text-transform:uppercase;">
              </div>
              <div class="form-group">
                <label class="form-label">Equipo</label>
                <select class="form-input" id="js-client-team">
                  <option value="">Sin equipo</option>
                  ${teamOptions.map(([code, label]) => `<option value="${esc(code)}">${esc(label)}</option>`).join('')}
                </select>
                ${teamOptions.length === 0 ? emptyHint('equipos') : ''}
              </div>
              <div class="form-group">
                <label class="form-label">Consultor/a</label>
                <select class="form-input" id="js-client-consultant">
                  <option value="">Sin consultor/a</option>
                  ${consultantOptions.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join('')}
                </select>
                ${consultantOptions.length === 0 ? emptyHint('consultores') : ''}
              </div>
              <div class="form-group">
                <label class="form-label">Convenios / CCTs</label>
                <select class="form-input" id="js-client-ccts" multiple size="4">
                  ${cctOptions.map(cct => `<option value="${esc(cct)}">${esc(cct)}</option>`).join('')}
                </select>
                ${cctOptions.length
                  ? `<p class="text-sm text-muted" style="margin:var(--sp-1) 0 0;">Ctrl/Cmd + clic para elegir varios.</p>`
                  : emptyHint('convenios')}
              </div>
              <div class="form-group">
                <label class="form-label">Dotación</label>
                <input type="number" class="form-input" id="js-client-pays" placeholder="Cantidad de legajos" min="0">
              </div>
              <div class="form-group">
                <label class="form-label">Atributos</label>
                <div style="display:flex;flex-wrap:wrap;gap:var(--sp-3);">
                  <label style="display:flex;align-items:center;gap:6px;font-size:var(--text-sm);">
                    <input type="checkbox" class="switch" id="js-client-attr-pluriempleo"> Pluriempleo
                  </label>
                  <label style="display:flex;align-items:center;gap:6px;font-size:var(--text-sm);">
                    <input type="checkbox" class="switch" id="js-client-attr-holding"> Holding
                  </label>
                  <label style="display:flex;align-items:center;gap:6px;font-size:var(--text-sm);">
                    <input type="checkbox" class="switch" id="js-client-attr-paymentUsd"> Pago en USD
                  </label>
                  <label style="display:flex;align-items:center;gap:6px;font-size:var(--text-sm);">
                    <input type="checkbox" class="switch" id="js-client-attr-retroactividad"> Retroactividad
                  </label>
                </div>
              </div>
            </div>
          </details>
        </form>
      </div>
      <div class="modal__footer">
        <button class="btn btn--ghost" id="js-cancel-create">Cancelar</button>
        <button class="btn btn--primary" id="js-confirm-create" disabled>Crear cliente</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const alTeclear = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { overlay.remove(); document.removeEventListener('keydown', alTeclear); };
  document.addEventListener('keydown', alTeclear);
  const sistema = (valor) => overlay.querySelector(`[name="js-client-source-system"][value="${valor}"]`);

  overlay.querySelector('#js-close-modal').addEventListener('click', close);
  overlay.querySelector('#js-cancel-create').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  // Autocompletar: si el nombre tipeado coincide con una compañía conocida,
  // completa el resto de los campos con sus datos reales — el usuario puede
  // cambiar cualquiera después, esto solo ahorra tipeo cuando ya se conoce
  // la compañía.
  const nameInput = overlay.querySelector('#js-client-name');
  let lastAutofilledName = null;
  nameInput.addEventListener('input', () => {
    const typed = nameInput.value.trim().toLowerCase();
    const match = knownCompanies.find(c => c.name.trim().toLowerCase() === typed);
    if (!match || match.name === lastAutofilledName) return;
    lastAutofilledName = match.name;

    overlay.querySelector('#js-client-code').value = match.code || '';
    (sistema(match.sourceSystem) || sistema('meta4')).checked = true;
    overlay.querySelector('#js-client-team').value = match.team || '';
    overlay.querySelector('#js-client-consultant').value = match.consultant || '';
    overlay.querySelector('#js-client-pays').value = match.pays ?? '';
    const cctsSelect = overlay.querySelector('#js-client-ccts');
    Array.from(cctsSelect.options).forEach(o => { o.selected = (match.ccts || []).includes(o.value); });
    const attrs = match.attributes || {};
    overlay.querySelector('#js-client-attr-pluriempleo').checked = !!attrs.pluriempleo;
    overlay.querySelector('#js-client-attr-holding').checked = !!attrs.holding;
    overlay.querySelector('#js-client-attr-paymentUsd').checked = !!attrs.paymentUsd;
    overlay.querySelector('#js-client-attr-retroactividad').checked = !!attrs.retroactividad;

    overlay.querySelector('#js-create-client-form details').open = true;
    showToast(`Datos de "${match.name}" completados automáticamente. Podés cambiar lo que necesites.`, 'info');
  });

  // Con qué código queda y si ya hay uno que se llama casi igual, antes de crearlo: el código no se cambia después, y dos
  // altas del mismo cliente le parten el historial. Un parecido avisa y no frena: puede ser otra empresa del grupo.
  const existentes = (await Promise.all([getClients(), getInactiveClients()])).flat();
  const codigoInput = overlay.querySelector('#js-client-code');
  const mostrarCodigo = async () => {
    const nombre = nameInput.value.trim();
    const base = codigoInput.value.trim() || nombre;
    overlay.querySelector('#js-confirm-create').disabled = !nombre;
    const parecido = clienteParecido(nombre, existentes);
    const aviso = overlay.querySelector('#js-client-parecido');
    aviso.hidden = !parecido;
    aviso.textContent = parecido
      ? `Ya tenés un cliente parecido: ${parecido.name}${parecido.active === false ? ' (está oculto)' : ''}. Si es el mismo, usá ese y no se parte el historial.` : '';
    const linea = overlay.querySelector('#js-client-code-preview');
    const codigo = nombre ? await previewClientCode(base) : '';
    if (nombre !== nameInput.value.trim() || base !== (codigoInput.value.trim() || nombre)) return;   // siguió escribiendo
    linea.hidden = !codigo;
    linea.textContent = `Código: ${codigo}`;
  };
  nameInput.addEventListener('input', mostrarCodigo);
  codigoInput.addEventListener('input', mostrarCodigo);
  mostrarCodigo();

  overlay.querySelector('#js-confirm-create').addEventListener('click', async () => {
    const name = overlay.querySelector('#js-client-name').value.trim();
    const notes = overlay.querySelector('#js-client-notes').value.trim();
    if (!name) { showToast('El nombre del cliente es obligatorio.', 'warning'); return; }

    const ccts = Array.from(overlay.querySelector('#js-client-ccts').selectedOptions).map(o => o.value);
    const paysValue = overlay.querySelector('#js-client-pays').value;

    const extra = {
      code:         overlay.querySelector('#js-client-code').value,
      sourceSystem: overlay.querySelector('[name="js-client-source-system"]:checked').value,
      team:         overlay.querySelector('#js-client-team').value,
      consultant:   overlay.querySelector('#js-client-consultant').value,
      ccts,
      pays:         paysValue ? Number(paysValue) : null,
      attributes: {
        pluriempleo:     overlay.querySelector('#js-client-attr-pluriempleo').checked,
        holding:         overlay.querySelector('#js-client-attr-holding').checked,
        paymentUsd:      overlay.querySelector('#js-client-attr-paymentUsd').checked,
        retroactividad:  overlay.querySelector('#js-client-attr-retroactividad').checked,
      },
    };

    try {
      await createClient(name, notes, extra);
      close();
      await reloadList(root, state);
    } catch (err) {
      showToast(`No se pudo crear el cliente. ${mensajeError(err)}`, 'danger');
    }
  });

  // Enter en el campo de nombre también guarda
  overlay.querySelector('#js-client-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') overlay.querySelector('#js-confirm-create').click();
  });
}

function fmtRelativeShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return `Hoy ${d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short' });
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
