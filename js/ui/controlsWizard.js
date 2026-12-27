// controlsWizard.js — Wizard de ejecución de controles para un cliente
//
// Flujo de 3 pasos:
//   0. Seleccionar controles a ejecutar
//   1. Cargar archivos (Tabulado si hace falta + archivos adicionales de cada control)
//   2. Configurar período, ejecutar y ver resultados (inline, sin navegar)

import {
  getClient,
  saveCompleteControlRun,
  assertClientExists,
  saveErrorMessage,
  askPersistentStorage,
  getControlConfig,
  saveControlConfig,
  getClientCatalog,
  saveClientCatalog,
  deleteClientCatalog,
  getConfig,
  getGroupers,
  getGrouperConcepts,
  getControlConfigsForClient,
  getControlRuns,
  updateClient,
} from '../db.js';
import { CATALOGO_SEED } from '../data/catalogoSeed.js';
import { necessityOfKey, typeOfKey, NECESSITY, OMITIDO, esOmitido } from '../exports/contracts.js';
import { checkColumnType, columnValues, columnHintHtml } from './columnHints.js';
import { collectRunWarnings } from './runWarnings.js';
import { originNoticesHtml, renderTabOrigin, tabOriginNotices, tabPeriodNotice } from './tabOrigin.js';
import { darCorreccionesPorVistas, initFileUploadStep, matchLevel, matchSelectStyle, wireColumnHints } from './fileUpload.js';
import { montarZonaDeArchivos } from './zonaDeArchivos.js';
import { revisarLoRecordado } from './nombresRecordados.js';
import { candidatas } from './columnasPorResolver.js';
import { montarEfectoDelMonto } from './efectoDelMonto.js';
import { autoDetectFor, dudosasFor, extraFieldGroupsFor, conceptCodeToKeyFor, fileTypeLabel, flowFor, anteriorDe, tabuladosDelMes } from './fileTypes.js';
import { tabFieldParts, necessityHelp, fieldBadgeHtml } from './fieldHelp.js';
import { renderTabuladoAnalysis } from './tabuladoAnalysis.js';
import { CONTROL_REGISTRY }        from '../controls/registry.js';
import { controlAppliesToClient } from '../controls/scope.js';
import { enGrupos, losDeLaUltimaVez } from '../controls/elegirControles.js';
import { GUIDE_CONTENT } from '../guide/content.js';
import { semaforoTierOf, DEFAULT_SEMAFORO_THRESHOLD_PCT } from '../controls/semaforo.js';
import {
  resolveClientTolerance, resolveControlTolerance, normalizeTolerance,
  formatTolerance, withTolerance, stampTolerance, summarizeWithTolerance,
} from '../controls/tolerance.js';
import { fijarClienteDelExcel } from '../exports/membrete.js';
import { safeSummarize, safeRenderResults } from '../controls/safeSummarize.js';
import { conAceptados, heredarAceptados } from '../controls/aceptados.js';
import { buildParserMapping, clavesDudosas } from '../parsers/conceptMatcher.js';
import { TAB_CODE_SEEDS, buildColByCode, codeOfColumn } from '../controls/tabCodes.js';
import { DEFAULT_LEGAJO_KEY_MODE, makeLegajoKey } from '../utils/legajo.js';
import { toNum }                       from '../utils/currency.js';
import { sinTildes }                   from '../utils/texto.js';
import { uniqueLegajos }               from '../controls/consolidate.js';
import { periodOptions, periodoDelNombre, previousPeriod, periodToLabel } from '../utils/dates.js';
import { elegirMes, mesDeLaCorrida } from '../utils/mesElegido.js';
import { renderConceptGroupingEditor }     from './rendVsTabuConceptEditor.js';
import {
  VARIACIONES_IDS,
  hayVariaciones,
  conceptosDeControles,
  estadoInicial as estadoInicialConceptos,
  sinResolverEnNinguno,
  aColumnasDelControl,
  renderConceptMap,
} from './variacionesConceptMap.js';
import { nombreCoincideConMetadata } from '../parsers/tabuladoHtml.js';
import { showToast, showConfirm }          from './toast.js';
import { renderHelpPopover, CONTROL_HELP }  from './helpPopover.js';
import { mountResultsHeader }      from './resultsHeader.js';
import { setHeader }               from './appHeader.js';
import { icon }                    from './icons.js';
import { saveRunSession, getRunSession, dropRunSessionTab } from './runSession.js';
import { marcarCorridos, vigilarSinCorrer } from './sinCorrer.js';
import { mensajeError } from '../utils/mensajeError.js';

// ── Caché de sesión del Tabulado ─────────────────────────────────────────────
// Evita re-subir el Tabulado entre runs mientras la página esté activa.
// Expira a las 2 horas con aviso 1 minuto antes.

const TAB_SESSION_TTL_MS  = 2 * 60 * 60 * 1000; // 2 horas
const TAB_SESSION_WARN_MS = 60 * 1000;            // aviso 1 min antes de expirar

let _tabSessionCache = null;   // { data, clientId }
let _tabSessionTimer = null;

function setTabSessionCache(data, clientId) {
  clearTabSessionCache();
  _tabSessionCache = { data: { ...data }, clientId };
  _tabSessionTimer = setTimeout(() => {
    showToast('⏳ El Tabulado en memoria expira en 1 minuto y será eliminado por seguridad.', 'warning');
    // Guardado en `_tabSessionTimer` para que un Tabulado nuevo cancele también este último minuto.
    _tabSessionTimer = setTimeout(() => { clearTabSessionCache(); dropRunSessionTab(); }, TAB_SESSION_WARN_MS);
  }, TAB_SESSION_TTL_MS - TAB_SESSION_WARN_MS);
}

function clearTabSessionCache() {
  if (_tabSessionTimer) { clearTimeout(_tabSessionTimer); _tabSessionTimer = null; }
  _tabSessionCache = null;
}

// IDs de controles agrupados (para validación y detección de grupos seleccionados)
const BRUTOS_IDS  = ['brutos', 'brutos_reporte'];
const GS_PERS_IDS = ['gs_pers', 'gs_pers_reporte'];
const NR_IDS      = ['nr', 'nr_reporte'];
// VARIACIONES_IDS se importa de ./variacionesConceptMap.js — lo comparten el
// wizard y el panel de mapeo de conceptos.

/**
 * Metadata que el propio Tabulado declara en su encabezado (período, quincena,
 * tipo de liquidación, empresa) más lo que hace falta para validar los totales.
 * Es lo que el control de Variaciones usa para ordenar los dos archivos.
 */
function metadataDeTabulado(fileData) {
  const m = fileData?.parseMetadata || {};
  return {
    period:          m.period ?? null,
    quincena:        m.quincena ?? null,
    tipoLiquidacion: m.tipoLiquidacion ?? null,
    empresa:         m.empresa ?? null,
    headers:         m.headers ?? null,
    totalRow:        m.totalRow ?? null,
    totalRowOffset:  m.totalRowOffset ?? 0,
  };
}

// Quiénes muestran el editor de agrupación de conceptos. No sale de la
// declaración de config porque Rend vs Asiento también la declara —pero
// `readOnly`, para leerla sin editarla— y este panel es sólo de los dos que sí
// la editan.
const REND_GROUPING_IDS = ['rend_vs_tabu', 'rend_x_ee'];

// Resuelve un objeto de promesas por clave — el mismo `Promise.all` que hoy,
// pero sin la fragilidad de destructurar un array por posición: acá desalinear
// una entrada no puede meter la config de un control en el state de otro sin
// ningún error, porque el resultado se lee por nombre y no por índice.
async function promiseAllByKey(promisesByKey) {
  const keys = Object.keys(promisesByKey);
  const values = await Promise.all(keys.map(k => promisesByKey[k]));
  return Object.fromEntries(keys.map((k, i) => [k, values[i]]));
}


// ── Config por control, declarada en el registry ─────────────────────────────
// Cada control declara su `config` (ver el encabezado de registry.js) y de ahí
// salen los cinco momentos de su ciclo de vida: cargar, inicializar el state,
// mostrar el editor, guardar y viajar a `run()`. Antes cada config estaba
// cableada en esos cinco lugares más el import y una constante de ids, sin nada
// que ligara los siete: agregar una y olvidarse del `mapping` daba un control
// corriendo con su default sin que nada avisara.

/** Todas las configs declaradas, deduplicadas por `key`. */
function allDeclaredConfigs() {
  const porClave = new Map();
  for (const ctrl of Object.values(CONTROL_REGISTRY)) {
    for (const cfg of (ctrl.config || [])) {
      if (!porClave.has(cfg.key)) porClave.set(cfg.key, cfg);
    }
  }
  return [...porClave.values()];
}

/** Las configs que declaran los controles seleccionados, deduplicadas. */
function selectedConfigs(state, { soloEditables = false } = {}) {
  const vistas = new Set();
  const out = [];
  for (const controlId of state.selectedControls) {
    for (const cfg of (CONTROL_REGISTRY[controlId]?.config || [])) {
      if (soloEditables && cfg.readOnly) continue;
      if (vistas.has(cfg.key)) continue;
      vistas.add(cfg.key);
      out.push(cfg);
    }
  }
  return out;
}

/**
 * ¿Vale la pena persistir este valor?
 *
 * Un objeto vacío no: es "el analista no configuró nada", y guardarlo le crea al
 * cliente una config que dice lo mismo que no tenerla. Es lo que hacía el
 * chequeo `Object.keys(state.tabExtraConfig).length > 0` — el único de los siete
 * bloques que lo tenía, porque es el único cuyo default es `{}`.
 */
function valeGuardar(value) {
  if (!value) return false;
  return typeof value !== 'object' || Object.keys(value).length > 0;
}

/** Lo que se guarda de una config. De las columnas del Tabulado, sin las que la app reconoció sola: nadie las confirmó (D-039). */
function loQueAlguienEligio(state, stateKey) {
  const value = state[stateKey];
  if (stateKey !== 'tabExtraConfig' || !state.tabReconocidasSolas?.size) return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !state.tabReconocidasSolas.has(k)));
}

/** Las columnas del Tabulado como las usan los controles: una opcional dejada sin columna es lo mismo que no tenerla. */
const columnasDelTabulado = (cfg) => Object.fromEntries(Object.entries(cfg || {})
  .filter(([k, v]) => !esOmitido(v) || necessityOfKey('tab_control', k) === NECESSITY.OBLIGATORIA));

// ── Mientras el asistente está en pantalla ───────────────────────────────────

let _screen = null;   // AbortController de la pantalla del asistente que está a la vista

/**
 * Abre una pantalla del asistente y devuelve la señal que avisa cuándo se fue.
 * Al cambiar de pantalla —otro cliente, el Inicio— se apagan las flechas y lo
 * que todavía esté andando deja de dibujar: si no, los pasos o la corrida de un
 * cliente aparecían abajo del nombre de otro.
 */
function openWizardScreen() {
  _screen?.abort();
  const screen = new AbortController();
  _screen = screen;
  window.addEventListener('hashchange', () => screen.abort(), { signal: screen.signal });
  return screen.signal;
}

/** ¿El analista ya se fue de esta pantalla? */
function leftScreen(state) {
  return state.screen?.aborted === true;
}

export async function renderControlsWizard(root, clientId, { volverDeRun = null } = {}) {
  const screen = openWizardScreen();
  const client = await getClient(clientId);
  if (screen.aborted) return;
  if (!client) {
    root.innerHTML = `
      <div class="page-content">
        <div class="alert alert--danger">
          Cliente no encontrado. <a href="#/">← Volver</a>
        </div>
      </div>
    `;
    return;
  }

  // Carga por clave, no por posición: un `Promise.all` de 11 promesas
  // destructurado por orden no tiene ningún guard entre la lista y los nombres
  // — desalinear una entrada mete la config de un control en el state de otro
  // sin ningún error (Fase 4, Paso 0 del plan de escalabilidad).
  // Las 9 configs declaradas se cargan siempre, no sólo las de los controles
  // seleccionados: el Paso 0 todavía no eligió nada cuando esto corre.
  const declaradas = allDeclaredConfigs();
  const loaded = await promiseAllByKey({
    savedCatalog:      getClientCatalog(client.code),
    groupers:          getGroupers(client.code),
    allControlConfigs: getControlConfigsForClient(client.code),
    corridas:          getControlRuns(client.code),
    ...Object.fromEntries(declaradas.map(cfg => [cfg.key, getControlConfig(client.code, cfg.key)])),
  });
  if (screen.aborted) return;
  const { savedCatalog, groupers, allControlConfigs, corridas } = loaded;

  // `||` y no `??`, igual que antes: una config guardada como `null` cae al
  // default en vez de quedar en null.
  const configState = Object.fromEntries(
    declaradas.map(cfg => [cfg.stateKey, (!cfg.perRun && loaded[cfg.key]?.params) || cfg.default()])
  );

  // controlConfigs por controlId — se usa para resolver qué controles aplican a
  // este cliente: un `forzado_activo`/`forzado_no_aplica` cargado desde #/admin
  // gana sobre el scope declarado en el registry (ver js/controls/scope.js).
  const controlConfigsByControlId = new Map(
    (allControlConfigs || []).map(cfg => [cfg.controlId, cfg])
  );

  // Pre-cargar tabulado desde caché de sesión si existe y es del mismo cliente
  const cachedTab = (_tabSessionCache?.clientId === Number(clientId))
    ? _tabSessionCache.data
    : null;

  const state = {
    screen,
    step:             0,
    clientId:         Number(clientId),
    client,
    tab:              cachedTab,
    catalog:          savedCatalog || null,  // { rows, fileName, parseMetadata } | null
    selectedControls: [],
    controlFiles:     {},
    period:           mesDeLaCorrida(),
    notes:            '',
    // tabExtraConfig: columnas adicionales del Tabulado para Brutos y GS Pers
    // (se persiste en controlConfigs bajo controlId 'brutos_tab_config' —
    // compartida entre Brutos/GS Pers/NR por compatibilidad histórica).
    tabExtraConfigAutoDetected: false,
    // Config del Control 6 (Rendimiento vs Asiento): clasificación CUENTA_CONTAB,
    // conceptos PROV CCSS y redirects de CC. Editable por el usuario en el paso Archivos.
    // Agrupadores del cliente + config de "Cruce por Agrupadores" (selección + umbrales,
    // ver agrupadores.js). Se cargan siempre (no sólo si el control está seleccionado),
    // mismo criterio que rvaConfig arriba.
    groupers:                  groupers || [],
    // Config del reporte de Acreditaciones (Axton): corte por empresa.
    // Config del reporte de Acumuladores Ganancias (Axton): régimen RG4003/RG4030 + códigos de acumulador.
    // Config del asiento de FINADIET: plan de cuentas, centros de costo y fecha
    // de emisión. Sin config guardada cae a la semilla del módulo (D-035); en
    // cuanto el analista toque el editor, lo guardado reemplaza a la semilla.
    // Config del control de Variaciones (POF): qué conceptos compara cada reporte
    // y qué códigos cuentan como causa de ausencia. Sin config guardada, el
    // control cae a la semilla de variaciones.js. La UI para editar la lista
    // todavía no existe — ver ROADMAP.md.
    // Mapeo confirmado de concepto → columna, por archivo. Lo llena el panel
    // "Conceptos a comparar" del Paso 2 (ver variacionesConceptMap.js).
    variacionesMap:            null,
    // Lo confirmado en corridas anteriores, que precarga ese panel. Vive en
    // `controlConfigs` y no sólo en `state`: el state se arma de cero en cada
    // entrada al wizard, así que antes salir y volver a entrar lo perdía y el
    // analista reconfirmaba concepto por concepto, en los dos Tabulados, todos
    // los meses. Al estar en `controlConfigs` viaja además en el seed (D-035).
    controlConfigsByControlId,

    // Las 9 configs declaradas por los controles (ver registry.js)
    ...configState,

    ultimaVez:                 null,       // { period, ids } de lo último que se corrió antes de este mes
    controlQuery:              '',         // texto del buscador de controles en Paso 1
    lastRunId:                 null,       // runId del último execute exitoso (null si quickRun)
    lastRunResults:            null,       // { [controlId]: results } del último execute exitoso
    lastRunIsDefinitive:       false,      // si el último run está marcado como definitivo
    quickRun:                  false,      // si está marcado, no se guarda nada (modo prueba)
  };

  // "Volver a la configuración" desde los resultados: se retoma la corrida en el
  // Paso 2 con los mismos controles y archivos, si siguen en memoria (ver
  // runSession.js). Si no están (se recargó la página), arranca como siempre.
  const previa = volverDeRun != null ? getRunSession(clientId, volverDeRun) : null;
  if (previa) {
    state.selectedControls = [...previa.selectedControls];
    // El de ESA corrida, no el último que se cargó: si ya no está, queda vacío y lo pide de nuevo.
    state.tab              = previa.tab;
    state.controlFiles     = Object.fromEntries(Object.entries(previa.controlFiles).map(([id, files]) => [id, { ...files }]));
    state.period           = previa.period;
    state.notes            = previa.notes;
    state.step             = 1;
    // Y con sus columnas, aunque después se hayan corregido para otro mes.
    [previa.tab, ...previa.selectedControls.flatMap(id => Object.values(previa.controlFiles[id] || {}))].forEach(darCorreccionesPorVistas);
    if (previa.columnas) {
      const { tabExtraConfig, tabReconocidasSolas, variacionesMap } = previa.columnas;
      if (selectedConfigs(state).some(cfg => cfg.stateKey === 'tabExtraConfig')) {
        state.tabExtraConfig      = { ...tabExtraConfig };
        state.tabReconocidasSolas = new Set(tabReconocidasSolas);
        state.columnasDeLaCorrida = true;
      }
      if (variacionesMap) state.variacionesMapGuardado = { anterior: { ...variacionesMap.anterior }, actual: { ...variacionesMap.actual } };
    }
  }

  state.ultimaVez = losDeLaUltimaVez(corridas, state.period, computeSelectableUnits(state).map(u => u.ctrl.id));
  if (!previa && state.ultimaVez) elegirControles(state, state.ultimaVez.ids);

  vigilarSinCorrer(root, () => archivosCargados(state));
  mountWizardShell(root, client);
  render(root, state);
}

/** Lo que se subió en esta pantalla: el Tabulado y los archivos de cada control. */
const archivosCargados = ({ tab, controlFiles }) => [tab, ...Object.values(controlFiles).flatMap(files => Object.values(files || {}))];

// Shell del wizard (título + card + nav) — se remonta cada vez que se vuelve
// de la pantalla de resultados (1C, sin este shell) a un paso normal. El
// "volver", el cliente·período, los pasos y "Siguiente" ya no viven acá: van a
// los slots de la barra superior (ver syncWizardHeader). Ver render().
function mountWizardShell(root, client) {
  root.innerHTML = `
    <!-- Poco padding abajo a propósito: el nav queda sticky contra el borde de
         esta zona, que ahora es la que scrollea — todo lo que se le sume acá lo
         despega del piso de la pantalla. -->
    <div class="page-content" style="padding-bottom:var(--sp-3);">
      <div class="page-actions">
        <div class="page-actions__title">
          <h2 style="margin:0;">Controles — ${esc(client.name)}</h2>
          <span id="js-control-help"></span>
        </div>
      </div>
      <div class="card card--plain">
        <div class="card__body" id="js-step-content" style="padding:var(--sp-5);"></div>
      </div>
      <div id="js-wizard-nav" style="
        position:sticky;bottom:0;z-index:20;
        display:flex;justify-content:space-between;align-items:center;
        margin-top:var(--sp-3);padding:var(--sp-3) var(--sp-4);
        background:var(--color-surface);
        border:1px solid var(--color-border);border-radius:var(--radius-md);
        box-shadow:var(--shadow-md);
      "></div>
    </div>
  `;
  root.dataset.wizardView = 'steps';

  // Ayuda "cómo ejecutar un control" — al lado del título, visible en los 3
  // pasos (este bloque no se re-renderiza al cambiar de paso).
  renderHelpPopover(root.querySelector('#js-control-help'), CONTROL_HELP);
}

const WIZARD_STEP_LABELS = ['Controles', 'Archivos', 'Ejecutar'];

/**
 * Deja la barra superior mostrando en qué está la corrida: volver, cliente ·
 * período, los 3 pasos y la primaria "Siguiente →" con su hint de qué falta.
 *
 * La primaria está acá y no al pie porque el botón de avance no puede quedar
 * fuera de vista (regla 1 del rediseño): la barra no scrollea nunca. Se
 * re-sincroniza en cada renderWizardNav — o sea también cuando cambia un
 * select del Paso 2 y `canGoNext` pasa a ser verdadero.
 */
function syncWizardHeader(root, state) {
  if (leftScreen(state)) return;
  const isLast  = state.step === 2;
  const canNext = canGoNext(state);
  const hint    = !canNext && !isLast ? nextStepHint(state) : '';

  setHeader({
    back: { label: '← Inicio', href: '#/' },
    context: state.client?.name
      ? { name: state.client.name, meta: state.period ? periodToLabel(state.period) : '' }
      : null,
    steps: { labels: WIZARD_STEP_LABELS, current: state.step },
    hint: hint ? { text: hint, tone: 'warn' } : null,
    primary: isLast ? null : {
      id: 'js-next-btn',
      label: 'Siguiente →',
      disabled: !canNext,
      onClick: () => {
        if (canGoNext(state)) { state.step++; render(root, state); }
      },
    },
  });
}

// ── Render central ────────────────────────────────────────────────────────────

/** Olvida el resultado de la ejecución rápida: el que se vea después tiene que salir de correr de nuevo. */
function discardRunResults(state) {
  state.lastRunId              = null;
  state.lastRunResults         = null;
  state.lastRunIsDefinitive    = false;
  state.lastRunTierOrder       = null;
  state.lastRunTierByControlId = null;
  state.lastRunWarnings        = null;
}

function render(root, state) {
  if (leftScreen(state)) return;
  const showResultsPage = state.step === 2 && !!state.lastRunResults;

  // El resultado vive sólo mientras se lo mira. Para cambiar un archivo, un
  // control, una columna o el período hay que salir de él, así que se descarta
  // acá, en el único lugar por donde pasan todas las salidas («Reconfigurar»,
  // «Volver a los controles», las flechas): si quedara, "Siguiente" volvería a
  // mostrar el veredicto de los archivos anteriores.
  if (!showResultsPage) discardRunResults(state);

  // Pantalla de resultados (1C): sólo el contenido, sin el shell del wizard
  // (título/card/nav) — mismo criterio que controlsResults.js. El contexto, el
  // veredicto y el "Detalles del run" van a la barra superior
  // (mountResultsHeader), que ya no tiene una segunda franja propia.
  if (showResultsPage) {
    if (root.dataset.wizardView !== 'results') {
      root.innerHTML = `
        <!-- --wide: esta pantalla es sólo el detalle de los controles, así que
             las planillas usan el ancho de la ventana (D-060). -->
        <div class="page-content page-content--wide"><div id="js-inline-results-page"></div></div>
      `;
      root.dataset.wizardView = 'results';
    }
    renderInlineResults(root.querySelector('#js-inline-results-page'), state, root);
    return;
  }

  // Volviendo de la pantalla de resultados a un paso normal: remontar el shell.
  if (root.dataset.wizardView === 'results') {
    fijarClienteDelExcel(state.client?.name);
    mountWizardShell(root, state.client);
  }

  // Contenido del paso — envuelto en div para animación fade-in
  const content = root.querySelector('#js-step-content');
  // Un paso nuevo arranca desde arriba, no en la altura a la que quedó el anterior.
  if (state.pasoDibujado !== state.step) { content.closest('.page-content')?.scrollTo(0, 0); state.pasoDibujado = state.step; }
  content.innerHTML = '';
  const fadeWrap = document.createElement('div');
  fadeWrap.className = 'wizard-step-fade';
  content.appendChild(fadeWrap);
  switch (state.step) {
    case 0: renderStepControls(fadeWrap, state, root); break;
    case 1: renderStepFiles(fadeWrap, state, root);    break;
    case 2: renderStepExecute(fadeWrap, state, root);  break;
  }

  // Botones de navegación
  renderWizardNav(root, state);

  // Atajos de teclado: ← → para moverse entre pasos
  if (state._navController) state._navController.abort();
  state._navController = new AbortController();
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' && canGoNext(state) && state.step < 2) {
      state.step++;
      render(root, state);
    } else if (e.key === 'ArrowLeft' && state.step > 0) {
      state.step--;
      render(root, state);
    }
  }, { signal: state._navController.signal });
  state.screen?.addEventListener('abort', () => state._navController?.abort(), { once: true, signal: state._navController.signal });
}

function renderWizardNav(root, state) {
  // Un archivo que termina de leerse después de irse no toca la pantalla nueva.
  if (leftScreen(state)) return;
  // "Siguiente →" y el hint de qué falta viven en la barra superior desde el
  // rediseño; acá abajo queda sólo el "← Anterior" y el atajo de teclado.
  syncWizardHeader(root, state);

  // El "Para ejecutar te falta" sale de la misma lista que el hint de la barra:
  // si uno cambia, el otro también (un concepto asignado, el tipo de cambio).
  const sideChecklist = root.querySelector('#js-side-checklist');
  if (sideChecklist && state.step === 1) sideChecklist.innerHTML = sideChecklistHtml(state);

  const nav = root.querySelector('#js-wizard-nav');
  if (!nav) return;
  const isFirst = state.step === 0;
  const isLast  = state.step === 2;

  nav.innerHTML = `
    <div style="display:flex;align-items:center;gap:var(--sp-3);">
      ${!isFirst
        ? `<button class="btn btn--ghost btn--sm" id="js-prev-btn">← Anterior</button>`
        : ''}
      ${!isLast ? `
        <span class="text-muted" style="font-size:var(--text-xs);display:none;" id="js-kbd-hint">
          <kbd style="padding:1px 5px;border:1px solid var(--color-border);border-radius:3px;background:var(--color-surface);font-family:monospace;font-size:var(--text-xs);">←</kbd>
          <kbd style="padding:1px 5px;border:1px solid var(--color-border);border-radius:3px;background:var(--color-surface);font-family:monospace;font-size:var(--text-xs);">→</kbd>
          navegar
        </span>
      ` : ''}
    </div>
  `;

  // En el Paso 1 no queda nada al pie: una barra vacía con sombra es ruido.
  nav.style.display = isFirst ? 'none' : 'flex';

  // Mostrar hint de teclado solo en pantallas anchas (>720px) para no quitar espacio en móvil
  const kbdHint = nav.querySelector('#js-kbd-hint');
  if (kbdHint && window.innerWidth > 720) kbdHint.style.display = 'inline';

  nav.querySelector('#js-prev-btn')?.addEventListener('click', () => {
    state.step--;
    render(root, state);
  });
}

function nextStepHint(state) {
  switch (state.step) {
    case 0: return 'Seleccioná al menos un control para continuar';
    case 1: {
      // Compacto y al lado de la primaria atenuada (regla 2): "Falta: 1 archivo
      // · 1 columna". Cuál archivo y cuál columna lo dice el checklist del panel
      // lateral, que sale de la MISMA lista — en la barra no entra el detalle y
      // un hint largo empuja a la primaria fuera de lugar.
      const { faltan } = step2Checklist(state);
      const partes = [
        faltan.archivo  && `${faltan.archivo} ${faltan.archivo === 1 ? 'archivo' : 'archivos'}`,
        faltan.columna  && `${faltan.columna} ${faltan.columna === 1 ? 'columna' : 'columnas'}`,
        faltan.concepto && `${faltan.concepto} ${faltan.concepto === 1 ? 'concepto' : 'conceptos'}`,
        faltan.dato     && `${faltan.dato} ${faltan.dato === 1 ? 'dato' : 'datos'}`,
        faltan.pregunta && `${faltan.pregunta} ${faltan.pregunta === 1 ? 'respuesta' : 'respuestas'}`,
      ].filter(Boolean);
      return partes.length
        ? `Falta: ${partes.join(' · ')}`
        : 'Completá los archivos y columnas requeridas';
    }
    default: return '';
  }
}

/**
 * Qué le falta a la corrida para poder ejecutarse, como lista.
 *
 * La consumen las dos superficies que lo cuentan —el checklist "Para ejecutar
 * te falta" del panel lateral y el hint de la barra superior— justamente para
 * que no puedan decir cosas distintas.
 *
 * **No decide nada:** quien habilita "Siguiente →" sigue siendo `canGoNext`, y
 * esta lista es su espejo en palabras. Si alguna vez discrepan, la que manda es
 * `canGoNext`.
 *
 * @returns {{ items: Array, faltan: { archivo: number, columna: number, concepto: number, dato: number, pregunta: number } }}
 */
export function step2Checklist(state) {
  const items  = [];
  const faltan = { archivo: 0, columna: 0, concepto: 0, dato: 0, pregunta: 0 };
  const push = (item) => {
    items.push(item);
    if (item.tone !== 'done') faltan[item.kind]++;
  };

  const anyTabRequired = state.selectedControls.some(id => CONTROL_REGISTRY[id]?.tabRequired !== false);
  if (anyTabRequired) {
    push({
      kind: 'archivo',
      tone: state.tab ? 'done' : 'pending',
      label: state.tab ? 'Tabulado cargado' : 'Tabulado',
    });
  }

  // Un archivo `shared` lo piden varios controles pero se carga una sola vez:
  // en la lista va una sola vez, igual que en la pantalla.
  const vistos = new Set();
  for (const controlId of state.selectedControls) {
    const ctrl = CONTROL_REGISTRY[controlId];
    if (!ctrl) continue;

    // Agrupadores pide "uno de los dos formatos de Resumen" (ver canGoNext): los
    // dos están declarados `optional` pero juntos no lo son, así que van como un
    // solo renglón y no bajan a la zona de lo opcional.
    if (CONTROLES_CON_OPCIONAL_GATEADO.includes(controlId)) {
      const files = state.controlFiles[controlId] || {};
      const listo = !!(files.resumenLargo || files.resumenTabulado);
      push({
        kind:  'archivo',
        tone:  listo ? 'done' : 'pending',
        label: listo ? 'Resumen cargado' : 'Resumen (Largo o Tabulado)',
      });
    }

    for (const fileSpec of ctrl.additionalFiles) {
      if (fileSpec.optional) continue;
      const clave = fileSpec.shared ? `shared:${fileSpec.fileType}` : `${controlId}:${fileSpec.key}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);

      const cargado = state.controlFiles[controlId]?.[fileSpec.key] != null;
      const nombre  = fileTypeLabel(fileSpec.fileType);
      push({
        kind:  'archivo',
        tone:  cargado ? 'done' : 'pending',
        label: cargado ? `${nombre} cargado` : nombre,
      });
    }
  }

  // Sin el Tabulado no hay columnas entre las que elegir: hasta que esté, lo que falta es el archivo.
  const pendientes = anyTabRequired && !state.tab ? [] : pendingTabRequirements(state.tabExtraConfig, {
    hasBrutos: state.selectedControls.some(id => BRUTOS_IDS.includes(id)),
    hasGsPers: state.selectedControls.some(id => GS_PERS_IDS.includes(id)),
    hasNr:     state.selectedControls.some(id => NR_IDS.includes(id)),
  }, tabHeadersOf(state));
  if (pendientes.length > 0) {
    // El nombre en criollo, que es el que se lee en la grilla de campos.
    const nombreDe = f => tabFieldParts(f.key, { fallbackLabel: f.label }).name;
    // Las que quedaron de otro mes van en su propio renglón y con la columna que falta: "sin
    // asignar" solo no le explica al analista por qué hay que volver a elegir lo que ya eligió.
    const viejas     = pendientes.filter(f => state.tabExtraConfig[f.key]);
    const sinAsignar = pendientes.filter(f => !state.tabExtraConfig[f.key]);
    if (sinAsignar.length > 0) {
      items.push({
        kind:  'columna',
        tone:  'warn',
        label: sinAsignar.length === 1 ? '1 columna sin asignar' : `${sinAsignar.length} columnas sin asignar`,
        detail: sinAsignar.map(nombreDe).join(' · '),
      });
    }
    if (viejas.length > 0) {
      items.push({
        kind:  'columna',
        tone:  'warn',
        label: viejas.length === 1
          ? '1 columna guardada ya no está en este Tabulado'
          : `${viejas.length} columnas guardadas ya no están en este Tabulado`,
        detail: `${viejas.map(f => `${nombreDe(f)}: «${state.tabExtraConfig[f.key]}»`).join(' · ')}. `
          + 'Elegí la columna de este mes o marcá que el archivo no la trae.',
      });
    }
    faltan.columna += pendientes.length;
  }

  // Sin mapeo todavía no hay nada que contar: el mapeo se arma recién cuando
  // están los dos Tabulados, y esos ya están en la lista como archivos.
  if (hayVariaciones(state.selectedControls) && state.variacionesMap) {
    const grupos = conceptosDeControles(state.selectedControls, state.variacionesConfig);
    const sinResolver = sinResolverEnNinguno(grupos, state.variacionesMap);
    if (sinResolver.length > 0) {
      items.push({
        kind:  'concepto',
        tone:  'warn',
        label: sinResolver.length === 1
          ? '1 concepto sin resolver en ningún Tabulado'
          : `${sinResolver.length} conceptos sin resolver en ningún Tabulado`,
      });
      faltan.concepto += sinResolver.length;
    }
  }

  for (const b of pendingControlBlockers(state)) {
    const kind = ['dato', 'pregunta', 'archivo'].includes(b.kind) ? b.kind : 'concepto';
    items.push({ kind, tone: 'warn', label: b.label, detail: b.detail || '' });
    faltan[kind] += b.count ?? 1;
  }

  return { items, faltan };
}

// Controles cuyos archivos `optional` no son opcionales entre sí: el gate exige
// al menos uno (ver el caso de Agrupadores en `canGoNext`). Sus casilleros se
// quedan arriba, con los obligatorios — mandarlos a la zona de lo opcional
// diría que se pueden saltear, que es lo contrario de lo que pasa.
const CONTROLES_CON_OPCIONAL_GATEADO = ['agrupadores'];

/**
 * Qué grupos de columnas del Tabulado pide esta corrida, según qué controles
 * estén seleccionados. Los ids son los `requiredBy` de la ficha.
 */
function activeExtraGroups({ hasBrutos, hasGsPers, hasNr }) {
  return new Set([
    hasBrutos && 'brutos',
    hasGsPers && 'gsPers',
    hasNr     && 'nr',
  ].filter(Boolean));
}

/**
 * Campos de "Columnas del Tabulado" (los declara la ficha de `tab_control` en
 * js/ui/fileTypes.js) que siguen sin resolver: la clave del contrato exige
 * CLAVE u OBLIGATORIA, y `cfg[key]` está vacío. Un valor `OMITIDO` cuenta como
 * resuelto — es la vía de escape para el cliente que genuinamente no tiene esa
 * columna (D-036).
 *
 * Una columna guardada de otro mes que ya no está en `tabHeaders` cuenta como
 * sin asignar: el control la leería vacía y ese concepto quedaría sin comparar.
 *
 * `soloGateados`: el gate mira sólo los grupos atados a un control, no los 5
 * campos compartidos. Ver la nota de `extraFieldGroups` en la ficha.
 */
export function pendingTabRequirements(cfg, { hasBrutos, hasGsPers, hasNr }, tabHeaders = []) {
  const fields = extraFieldGroupsFor('tab_control', activeExtraGroups({ hasBrutos, hasGsPers, hasNr }), { soloGateados: true })
    .flatMap(g => g.fields);
  return fields.filter(f => {
    const necessity = necessityOfKey('tab_control', f.key);
    const bloquea = necessity === NECESSITY.CLAVE || necessity === NECESSITY.OBLIGATORIA;
    // Mismo criterio que la auto-detección: vacío o viejo está pendiente, OMITIDO no.
    return bloquea && shouldAutoFillTabValue(cfg[f.key], tabHeaders);
  });
}

/**
 * Los archivos a medio entrar y los motivos que declaran los controles seleccionados
 * (`blockers` del registry), con el control de cada uno. Lo leen `canGoNext` (decide) y
 * `step2Checklist` (lo dice en palabras): la misma lista para los dos.
 */
function pendingControlBlockers(state) {
  const out = [];
  // Un archivo que alguien soltó y todavía no entró: seguir ahora correría sin él, o con él a medio elegir.
  for (const h of (state.huecos || [])) {
    const estado = h.el.dataset.estado;
    if (estado === 'leyendo')     out.push({ kind: 'pregunta', count: 0, label: `Se está leyendo: ${h.nombre}` });
    if (estado === 'preguntando') out.push({ kind: 'pregunta', label: `Contestar lo que pregunta: ${h.nombre}` });
  }
  for (const p of (state.sinRepartir || [])) out.push({ kind: 'pregunta', label: `Decir qué es «${p.file.name}»` });
  for (const id of state.selectedControls) {
    const ctrl = CONTROL_REGISTRY[id];
    if (typeof ctrl?.blockers !== 'function') continue;
    for (const b of (ctrl.blockers(state) || [])) out.push({ ...b, controlId: id });
  }
  return out;
}

export function canGoNext(state) {
  switch (state.step) {
    case 0:
      return state.selectedControls.length > 0;

    case 1: {
      // Tabulado: requerido si algún control seleccionado lo necesita
      const anyTabRequired = state.selectedControls.some(id => CONTROL_REGISTRY[id]?.tabRequired !== false);
      if (anyTabRequired && state.tab === null) return false;

      // Todos los archivos adicionales no-opcionales deben estar cargados
      const allFiles = state.selectedControls.every(id => {
        const ctrl = CONTROL_REGISTRY[id];
        if (!ctrl) return false;
        return ctrl.additionalFiles.every(f => f.optional || state.controlFiles[id]?.[f.key] != null);
      });
      if (!allFiles) return false;

      // Lo que un control declara que todavía frena (`blockers` del registry):
      // una decisión del Paso 2 que el archivo solo no resuelve — el GTN de
      // GSMA con un concepto del Tabulado sin columna, o sin tipo de cambio.
      if (pendingControlBlockers(state).length > 0) return false;

      // Columnas del Tabulado (Brutos/GS Pers/NR): antes una lista de 4 claves
      // cableada a mano — sin la tercera rama para NR, sus 18 conceptos nunca
      // tuvieron ningún gate (D-041, ver specs/contrato-export.md, Paso 2).
      // Ahora deriva de la necesidad que el contrato de export declara para
      // cada clave: bloquea CLAVE/OBLIGATORIA sin resolver, y "resolver"
      // incluye declarar la omisión (OMITIDO) — sin esa vía de escape, un
      // cliente sin alguno de los 18 conceptos no podría subir NR.
      const hasBrutos = state.selectedControls.some(id => BRUTOS_IDS.includes(id));
      const hasGsPers = state.selectedControls.some(id => GS_PERS_IDS.includes(id));
      const hasNrForGate = state.selectedControls.some(id => NR_IDS.includes(id));
      if (pendingTabRequirements(state.tabExtraConfig, { hasBrutos, hasGsPers, hasNr: hasNrForGate }, tabHeadersOf(state)).length > 0) {
        return false;
      }

      // Variaciones: bloquea sólo si un concepto no se resolvió en NINGUNO de
      // los dos Tabulados. Que falte de un solo lado es legítimo por diseño
      // (p. ej. "Jornales" nunca va a aparecer en un Tabulado de
      // mensualizados) y no es una decisión pendiente — se computa 0,00 y sale
      // como aviso en resultados. Pero si no se resolvió en los dos lados a la
      // vez, sí es una decisión pendiente (o un mapeo roto) y no puede pasar
      // en silencio: ver `sinResolverEnNinguno`.
      if (hayVariaciones(state.selectedControls)) {
        if (!state.variacionesMap) return false;
        const grupos = conceptosDeControles(state.selectedControls, state.variacionesConfig);
        if (sinResolverEnNinguno(grupos, state.variacionesMap).length > 0) return false;
      }

      // Agrupadores: el Resumen puede venir en 2 formatos, ambos declarados como
      // additionalFiles opcionales (ver registry.js) — se exige que llegue al menos uno.
      if (state.selectedControls.includes('agrupadores')) {
        const files = state.controlFiles.agrupadores || {};
        if (!files.resumenLargo && !files.resumenTabulado) return false;
      }

      return true;
    }

    default: return false;
  }
}

// ── Paso 0: Seleccionar controles ─────────────────────────────────────────────

// Lista plana de controles seleccionables para este cliente. Un control con
// modos (Brutos, GS Pers, NR) aporta una fila por modo — el nombre de grupo
// (`group.label`) queda como título y el modo (Controlar/Generar Reporte)
// como badge, en vez del pill-con-expansión que tenía el diseño anterior.
function computeSelectableUnits(state) {
  return Object.values(CONTROL_REGISTRY)
    // Los del paquete de Meta4 no leen archivos del Paso 2: se corren desde
    // #/paquete-meta4/:clientId (specs/importador-paquete-meta4.md).
    .filter(ctrl => !ctrl.paquete)
    .filter(ctrl => controlAppliesToClient(ctrl, state.client, state.controlConfigsByControlId.get(ctrl.id)))
    .map(ctrl => ({
      ctrl,
      name:   ctrl.group ? ctrl.group.label : ctrl.label,
      mode:   ctrl.group ? ctrl.group.mode  : null,
      mira:   GUIDE_CONTENT[ctrl.id]?.crosses.sentence || ctrl.description,
    }));
}

// Archivos que un control va a pedir en el Paso 2 — mismo criterio que arma esa
// pantalla (Tabulado si tabRequired, + uno por additionalFile). Devuelve la
// lista, no HTML: la usan las badges de la card y el panel lateral, que las
// muestra deduplicadas entre los controles elegidos.
function unitFiles(ctrl) {
  const files = [];
  if (ctrl.tabRequired !== false) {
    files.push({ label: 'Tabulado', optional: false });
  }
  for (const f of ctrl.additionalFiles) {
    // f.label ya incluye "(opcional)" en los additionalFiles que lo son (ver registry.js)
    files.push({ label: f.label, optional: !!f.optional });
  }
  return files;
}

// Escapa `text` y envuelve en <mark> cada tramo que coincide con la búsqueda,
// para que el analista vea por qué una card quedó en la lista. `query` ya viene
// en minúscula, sin tildes y sin espacios de borde (lo normaliza renderStepControls).
function highlightMatch(text, query) {
  // Con cada letra y su tilde en un solo carácter, las posiciones sin tildes son las mismas.
  const str = String(text ?? '').normalize('NFC');
  if (!query) return esc(str);

  const hay = sinTildes(str);
  let out = '';
  let from = 0;
  for (let at = hay.indexOf(query); at !== -1; at = hay.indexOf(query, from)) {
    out += esc(str.slice(from, at)) + `<mark class="ctrl-mark">${esc(str.slice(at, at + query.length))}</mark>`;
    from = at + query.length;
  }
  return out + esc(str.slice(from));
}

/** ¿Este control pide ese archivo en común con otros? */
const comparteArchivo = (id, fileType) => (CONTROL_REGISTRY[id]?.additionalFiles || []).some(f => f.shared && f.fileType === fileType);

function elegirControles(state, ids) {
  state.selectedControls = [...ids];
  // Los archivos ya cargados quedan aunque se destilde el control: volver a elegirlo no obliga a subirlos de nuevo.
  // El que comparte un archivo con otro ya elegido arranca con ése: si no, uno correría con el archivo y otro sin él.
  for (const id of ids) {
    if (state.controlFiles[id]) continue;
    state.controlFiles[id] = {};
    for (const f of (CONTROL_REGISTRY[id]?.additionalFiles || []).filter(x => x.shared)) {
      const sibling = Object.keys(state.controlFiles).find(other => other !== id && comparteArchivo(other, f.fileType));
      if (sibling && state.controlFiles[sibling][f.key]) state.controlFiles[id][f.key] = state.controlFiles[sibling][f.key];
    }
  }
}

function renderStepControls(container, state, root) {
  // Sólo los controles que aplican a este cliente. Los que no aplican no se
  // muestran de ninguna forma (decisión de Guillermo, 2026-07-31): la vía para
  // ejecutar uno que el scope excluye es forzarlo desde #/admin con motivo.
  const units = computeSelectableUnits(state);

  const query = sinTildes(state.controlQuery).trim();
  const visibleUnits = units.filter(u => !query || sinTildes(`${u.name} ${u.mode || ''} ${u.mira} ${u.ctrl.description}`).includes(query));
  const hiddenByQuery = units.length - visibleUnits.length;

  // Lo del mes anterior ya viene marcado: es la misma elección todos los meses. El chip encendido dice qué selección es ésta.
  const { ultimaVez } = state;
  const principales = units.filter(u => !u.ctrl.group || u.ctrl.group.primary).map(u => u.ctrl.id);
  const esMesPasado = ultimaVez?.period === previousPeriod(state.period);
  const nombreMes = ultimaVez ? periodToLabel(ultimaVez.period).split(' ')[0].toLowerCase() : '';
  const atajos = [
    ultimaVez && ['ultima', esMesPasado ? 'Los del mes pasado' : `Los de ${nombreMes}`, ultimaVez.ids],
    ['todos', 'Todos', principales],
    ['ninguno', 'Ninguno', []],
  ].filter(Boolean);
  const sonLosMismos = (ids) => ids.length === state.selectedControls.length && ids.every(id => state.selectedControls.includes(id));
  const encendido = atajos.find(([, , ids]) => sonLosMismos(ids))?.[0];
  const atajosHtml = atajos.map(([id, texto]) => `
    <button type="button" class="legxctrl__chip" data-atajo="${id}" aria-pressed="${id === encendido}">${esc(texto)}</button>`).join('');

  const rowsHtml = enGrupos(visibleUnits, u => u.ctrl.id).map(([grupo, lista]) => `
    <p class="wizard-section-label ctrl-rows__grupo">${esc(grupo)}</p>
    ${lista.map(u => {
      const isOn = state.selectedControls.includes(u.ctrl.id);
      return `
      <div class="ctrl-row-wrap">
      <button type="button" class="ctrl-row ${isOn ? 'ctrl-row--active' : ''}"
              data-ctrl="${esc(u.ctrl.id)}" aria-pressed="${isOn}">
        <span class="ctrl-row__box" aria-hidden="true">✓</span>
        <span class="ctrl-row__main">
          <span class="ctrl-row__name">
            <span class="ctrl-row__label">${highlightMatch(u.name, query)}</span>
            ${u.mode ? `<span class="ctrl-row__mode">${highlightMatch(u.mode, query)}</span>` : ''}
            ${ultimaVez?.ids.includes(u.ctrl.id) ? `<span class="ctrl-row__antes">${esMesPasado ? 'Mes pasado' : esc(nombreMes)}</span>` : ''}
          </span>
          <span class="ctrl-row__desc">${highlightMatch(u.mira, query)}</span>
        </span>
      </button>
      <button type="button" class="guide-link" data-guide="${esc(u.ctrl.id)}" aria-label="Ver la guía de ${esc(u.name)}">▶ Guía</button>
      </div>`;
    }).join('')}`).join('');

  // Estado vacío y aviso de ocultos: los dos con salida (link que borra la
  // búsqueda) — un estado sin salida deja al analista mirando una lista vacía
  // sin saber que el filtro es lo que la vació.
  const emptyHtml = query
    ? `<div class="ctrl-rows__empty">
         Ningún control coincide con «${esc(state.controlQuery.trim())}»
         <span class="ctrl-rows__empty-hint">
           Revisá el nombre o <button type="button" class="ctrl-link" id="js-ctrl-search-reset-empty">borrá la búsqueda</button>
           ${units.length === 1 ? 'para ver el único disponible.' : `para ver los ${units.length} disponibles.`}
         </span>
       </div>`
    : '';

  const hiddenNoteHtml = hiddenByQuery > 0 && visibleUnits.length
    ? `<p class="ctrl-hidden-note">
         ${hiddenByQuery === 1 ? '1 control oculto' : `${hiddenByQuery} controles ocultos`} por la búsqueda —
         <button type="button" class="ctrl-link" id="js-ctrl-search-reset">borrala</button>
         para ver los ${units.length}.
       </p>`
    : '';

  const selectedUnits = units.filter(u => state.selectedControls.includes(u.ctrl.id));
  const asideSelectedHtml = selectedUnits.length
    ? `<ul class="run-list">
         ${selectedUnits.map(u => `
           <li class="run-list__item">${esc(u.name)}${u.mode ? ' · ' + esc(u.mode) : ''}</li>
         `).join('')}
       </ul>`
    : '<p class="wizard-section-hint">Acá vas a ver los controles que se van a ejecutar. Marcá uno de la lista para empezar.</p>';

  // Un mismo archivo lo piden varios controles (el Tabulado, casi todos): en el
  // panel va una sola vez, que es lo que el analista va a cargar.
  const asideFiles = [];
  for (const u of selectedUnits) {
    for (const f of unitFiles(u.ctrl)) {
      if (!asideFiles.some(x => x.label === f.label)) asideFiles.push(f);
    }
  }
  const asideFilesHtml = asideFiles.length
    ? asideFiles.map(f => `
        <span class="ctrl-row__file ${f.optional ? 'ctrl-row__file--optional' : ''}">${esc(f.label)}</span>
      `).join('')
    : '<span class="text-sm text-muted">—</span>';

  container.innerHTML = `
    <h3 class="wizard-step-title">Elegí los controles a correr</h3>
    <p class="text-muted" style="margin:0 0 var(--sp-4);font-size:var(--text-sm);">
      ${state.ultimaVez ? 'Vienen marcados los que corriste la última vez. Cambialos si este mes es distinto.' : 'Marcá uno o más.'}
    </p>

    ${units.length ? `
      <div class="ctrl-toolbar">
        ${atajosHtml}
        <span class="ctrl-toolbar__end">
          ${query ? `<span class="ctrl-toolbar__count">${visibleUnits.length} de ${units.length} controles</span>` : ''}
          <span class="ctrl-search-box ${query ? 'is-filled' : ''}">
            <svg class="ctrl-search-box__icon" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.5"></circle>
              <line x1="10.4" y1="10.4" x2="14" y2="14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></line>
            </svg>
            <input type="search" class="ctrl-search" id="js-ctrl-search"
                   placeholder="Buscá un control por nombre…" value="${esc(state.controlQuery)}"
                   aria-label="Buscá un control por nombre">
            ${query ? `<button type="button" class="ctrl-search-box__clear" id="js-ctrl-search-clear"
                               aria-label="Borrar la búsqueda">✕</button>` : ''}
          </span>
        </span>
      </div>

      <div class="wizard-onepane" style="margin-bottom:var(--sp-3);">
        <div class="wizard-onepane__main">
          <div class="ctrl-rows" id="js-control-rows">
            ${rowsHtml || emptyHtml}
          </div>
          ${hiddenNoteHtml}
        </div>
        <div class="wizard-onepane__side wizard-onepane__side--fija">
          <div>
            <span class="wizard-section-label">Vas a ejecutar (${selectedUnits.length})</span>
            ${asideSelectedHtml}
          </div>
          <div>
            <span class="wizard-section-label">Archivos que vas a necesitar</span>
            <div class="control-recap-pills">${asideFilesHtml}</div>
          </div>
          <button type="button" class="btn btn--secondary" id="js-seguir-archivos" ${selectedUnits.length ? '' : 'disabled'}>Seguir con los archivos</button>
        </div>
      </div>
    ` : `
      <div class="alert alert--info" style="margin:0;"><div>
        Todavía no hay controles asignados a <strong>${esc(state.client.name)}</strong>.
        <br>
        Los controles se asignan por cliente o por sistema de origen. Si este cliente
        debería poder ejecutar alguno, se habilita desde el modo admin
        (<a href="#/admin">#/admin</a> → Configuración de controles → "Forzado activo").
      </div></div>
    `}
  `;

  // Los atajos. «Todos» marca la variante principal de cada control, la que declara el registry con `group.primary` (D-040).
  // Lo que ya se había cargado para un control que sigue marcado no se pierde.
  container.querySelectorAll('[data-atajo]').forEach(btn => btn.addEventListener('click', () => {
    elegirControles(state, atajos.find(([id]) => id === btn.dataset.atajo)[2]);
    renderStepControls(container, state, root);
    renderWizardNav(root, state);
  }));
  container.querySelector('#js-seguir-archivos')?.addEventListener('click', () => { state.step = 1; render(root, state); });

  // Buscador — re-render controlado, con foco y cursor restaurados
  container.querySelector('#js-ctrl-search')?.addEventListener('input', (e) => {
    state.controlQuery = e.target.value;
    renderStepControls(container, state, root);
    const input = container.querySelector('#js-ctrl-search');
    if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  });

  // Salidas de los estados de búsqueda: la ✕ del campo, el link del aviso de
  // ocultos y el del estado vacío hacen todos lo mismo — vaciar la búsqueda.
  const clearQuery = () => {
    state.controlQuery = '';
    renderStepControls(container, state, root);
    container.querySelector('#js-ctrl-search')?.focus();
  };
  container.querySelector('#js-ctrl-search-clear')?.addEventListener('click', clearQuery);
  container.querySelector('#js-ctrl-search-reset')?.addEventListener('click', clearQuery);
  container.querySelector('#js-ctrl-search-reset-empty')?.addEventListener('click', clearQuery);

  // Click en una fila: activa/desactiva ese control
  container.querySelectorAll('[data-ctrl]').forEach(row => {
    row.addEventListener('click', () => {
      const id  = row.dataset.ctrl;
      const idx = state.selectedControls.indexOf(id);
      if (idx >= 0) {
        elegirControles(state, state.selectedControls.filter(c => c !== id));
      } else {
        elegirControles(state, [...state.selectedControls, id]);
      }
      renderStepControls(container, state, root);
      renderWizardNav(root, state);
    });
  });

}

// ── Paso 1: Cargar todos los archivos ─────────────────────────────────────────

// Panel lateral del paso Archivos: recap de los controles elegidos en el paso
// anterior (de sólo lectura acá) + vista previa de "Umbrales". Los umbrales
// todavía son fijos (no configurables) — ver README del rediseño.
function buildWizardSidebarHtml(state) {
  const selectedLabels = state.selectedControls
    .map(id => CONTROL_REGISTRY[id]?.label)
    .filter(Boolean);
  const pillsHtml = selectedLabels.length
    ? selectedLabels.map(l => `<span class="control-recap-pill">✓ ${esc(l)}</span>`).join('')
    : '<span class="text-sm text-muted">Ningún control seleccionado.</span>';

  // "Para ejecutar te falta": el detalle de lo que el hint de la barra resume en
  // "Falta: 1 archivo · 1 columna". Sale de la misma lista, así los dos no
  // pueden decir cosas distintas. Cuando no falta nada, lo dice.
  return `
    <div>
      <span class="wizard-section-label">${selectedLabels.length === 1 ? 'Control a ejecutar' : 'Controles a ejecutar'}</span>
      <div class="control-recap-pills">${pillsHtml}</div>
      <p class="wizard-section-hint" style="margin-top:var(--sp-2);">Elegidos en el paso anterior — usá "← Anterior" para cambiarlos.</p>
    </div>
    <div id="js-side-checklist">${sideChecklistHtml(state)}</div>
    ${thresholdsSectionHtml(state)}
  `;
}

/**
 * "Para ejecutar te falta" del panel lateral. Aparte del resto del panel para
 * poder redibujarlo solo (`renderWizardNav`) cuando cambia algo del Paso 2 que
 * no redibuja el paso entero — un concepto que se asigna, el tipo de cambio — sin
 * tocar el campo del monto de diferencia que está al lado.
 */
function sideChecklistHtml(state) {
  const { items } = step2Checklist(state);
  const marcas = { done: '✓', pending: '○', warn: '⚠' };
  const checklistHtml = items.length
    ? `<div class="side-checklist">
         ${items.map(i => `
           <div class="side-checklist__item side-checklist__item--${esc(i.tone)}">
             <span class="side-checklist__mark" aria-hidden="true">${marcas[i.tone] || '○'}</span>
             <span>
               ${esc(i.label)}
               ${i.detail ? `<span class="side-checklist__detail">${esc(i.detail)}</span>` : ''}
             </span>
           </div>`).join('')}
       </div>`
    : '<p class="wizard-section-hint" style="margin:0;">Estos controles no piden archivos.</p>';
  const todoListo = items.every(i => i.tone === 'done');

  return `
      <span class="wizard-section-label">${todoListo ? 'Todo listo para ejecutar' : 'Para ejecutar te falta'}</span>
      ${checklistHtml}
  `;
}

/**
 * La sección "Umbrales" del panel lateral: **el monto de diferencia** con el
 * que se mide toda la corrida. La comparten el paso de archivos (editable) y la
 * pantalla de la corrida (sólo lectura, que ya está midiendo con ese número).
 *
 * Hasta el 2026-08-19 este bloque mostraba "$ 1,00 / 0,1 %" escritos a mano que
 * ningún control leía. Ahora el monto se edita acá, se guarda en el cliente y
 * lo leen los 19 controles a través de `js/controls/tolerance.js` (D-069).
 *
 * El porcentaje y el "marcar legajos presentes en un archivo y ausentes en el
 * otro" salieron de este panel: sólo funcionan en Cruce por Agrupadores —el
 * único control con un "sobre cuánto" claro para sacar el porcentaje— y ahí se
 * editan, en su propio panel. Prometerlos para los 19 era volver al problema
 * que este cambio vino a cerrar.
 *
 * Un control que no mide con este monto lo declara en el registry
 * (`ownTolerance`) y el panel lo dice —con su número si lo tiene— en vez de
 * dejar dos cifras en pantalla sin saber cuál mandó. Son dos casos: el que
 * tiene el suyo editable (Netos, Agrupadores) y el que directamente no compara
 * importes contra un umbral (los que cuadran un asiento, los que comparan
 * campos de texto, los que verifican que la app leyó bien un archivo).
 *
 * @param {object} state state del wizard (necesita `client` y `selectedControls`)
 * @param {{ editable?: boolean }} [opts]
 */
function thresholdsSectionHtml(state, { editable = true } = {}) {
  const tol = resolveClientTolerance(state.client);
  const propias = (state.selectedControls || [])
    .map(id => CONTROL_REGISTRY[id])
    .filter(ctrl => ctrl?.ownTolerance)
    .map(ctrl => ({
      label: ctrl.label || ctrl.id,
      monto: ctrl.ownTolerance.from
        ? ctrl.ownTolerance.from(mappingParaTolerancia(state, ctrl))
        : null,
      note: ctrl.ownTolerance.note || '',
    }));

  const campoHtml = editable
    ? `<div class="threshold-field__input">
         <span aria-hidden="true">$</span>
         <input type="text" class="form-input" id="js-diff-tolerance"
                inputmode="decimal" autocomplete="off"
                aria-label="Tolerancia"
                value="${esc(tol.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}">
       </div>`
    : `<div class="threshold-field__value">${esc(formatTolerance(tol))}</div>`;

  return `
    <div>
      <span class="wizard-section-label">Tolerancia</span>
      <div>
        <span class="threshold-field__label">Diferencia a partir de</span>
        ${campoHtml}
      </div>
      ${editable ? '<div id="js-efecto-del-monto"></div>' : ''}
      <p class="threshold-note">
        Una diferencia menor a este monto no se marca ni se cuenta, en ninguno de los
        controles de la corrida. ${editable
          ? `Se guarda para <strong>${esc(state.client?.name || 'este cliente')}</strong> y queda para las próximas corridas.`
          : 'Es el monto con el que se está midiendo esta corrida.'}
      </p>
      ${propias.map(p => `
        <p class="threshold-note">
          <strong>${esc(p.label)}</strong> ${p.monto != null
            ? `mide con el suyo (${esc(formatTolerance(p.monto))}).`
            : 'no usa este monto.'}
          ${esc(p.note)}
        </p>`).join('')}
    </div>
  `;
}

/**
 * Lo que `ownTolerance.from()` necesita para leer la tolerancia propia de un
 * control **antes** de ejecutar: el mismo mapping que se arma en la corrida,
 * pero sólo con las configs que el control declaró. No se re-arma el mapping
 * completo (pide archivos y la base) porque acá alcanza con la config.
 */
function mappingParaTolerancia(state, ctrl) {
  const mapping = {};
  for (const cfg of (ctrl.config || [])) {
    if (!cfg.mappingKey) continue;
    mapping[cfg.mappingKey] = cfg.mappingValue ? cfg.mappingValue(state) : state[cfg.stateKey];
  }
  return mapping;
}

/**
 * Engancha el campo del monto de diferencia: se guarda en el cliente al salir
 * del campo, y el state del wizard se actualiza en el acto para que la corrida
 * que arranque después use el número que quedó en pantalla.
 *
 * Lo que se escribe se normaliza (`normalizeTolerance`) antes de guardarse: un
 * campo vacío, un texto o un cero vuelven al mínimo de $ 0,01 y el campo lo
 * muestra corregido, en vez de guardar un umbral que apagaría todos los avisos.
 */
function wireThresholdsSection(container, state) {
  const input = container.querySelector('#js-diff-tolerance');
  if (!input) return;

  const guardar = async () => {
    const nuevo = normalizeTolerance(input.value);
    const previo = resolveClientTolerance(state.client);
    input.value = nuevo.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (nuevo === previo) return;
    state.client.diffTolerance = nuevo;
    try {
      await updateClient(state.client.id, { diffTolerance: nuevo });
      showToast(`Diferencia a partir de ${formatTolerance(nuevo)}`, 'success');
    } catch (err) {
      showToast(`No se pudo guardar el monto. ${mensajeError(err)}`, 'danger');
    }
  };

  input.addEventListener('change', guardar);
  input.addEventListener('blur', guardar);
  // Qué habría marcado la última corrida con el número que está escrito, antes de dejarlo guardado (D-162).
  montarEfectoDelMonto(input, container.querySelector('#js-efecto-del-monto'), state.client.code);
}

/**
 * Qué se pierde si un archivo opcional no se carga. Es lo que reemplaza al
 * "(opcional)" de antes: el analista no tiene por qué saber qué le aporta un
 * archivo que nunca cargó, y "opcional" no se lo dice.
 *
 * Un tipo que no esté acá cae a la frase genérica. **Y esa frase afirma algo:
 * que el control produce lo mismo sin el archivo.** Cuando no es cierto —el
 * Reporte de Cuentas de la Contabilidad Desglosada, sin el cual no hay asiento—
 * declarar la entrada NO es cosmética: sin ella la pantalla le dice al analista
 * que puede seguir de largo y el entregable sale a la mitad, sin que nada avise
 * hasta ver los resultados. Lo que no se puede es inventarle un detalle a un
 * archivo cuyo aporte no se conoce: ahí la frase genérica es lo correcto.
 */
export const DEFAULT_SIN_ARCHIVO = {
  cc_x_ee_file: 'Sin él, el centro de costo de cada empleado sale del asiento contable.',
  cuentas_redefinicion_file:
    'Sin él sale la Contabilidad Desglosada, pero NO el Asiento Contable: el código de cada cuenta sale de acá.',
  tab_otra_empresa_file:
    'El control corre igual, pero lo de la otra empresa sale sin comparar.',
};

/**
 * El renglón dashed de un archivo opcional, al final de la pantalla (regla 4).
 * Devuelve el hueco donde montar la carga: oculto hasta que lo pidan si el
 * archivo no está, visible si ya se cargó.
 *
 * `aviso` es una función que devuelve el texto de aviso, o `null`: la declara
 * el control en el registry (`fileSpec.avisoSinArchivo`) cuando, con la config
 * que tiene en pantalla, el archivo deja de ser opcional de verdad. Mientras
 * devuelva texto, el renglón lo muestra en vez de la frase de siempre y cambia
 * la chapa "opcional" por "hace falta". No traba la corrida. `refrescos` junta
 * la función que lo vuelve a evaluar, para llamarla cuando el analista edita
 * la config sin que se redibuje el paso entero.
 */
function mountOptionalRow(zona, fileSpec, { cargado, aviso = null, refrescos = null }) {
  if (!zona) return document.createElement('div');

  // Ya cargado: manda el casillero verde, sin la chapa de "opcional" encima.
  if (cargado) {
    const host = document.createElement('div');
    host.style.marginTop = 'var(--sp-3)';
    zona.appendChild(host);
    return host;
  }

  const row = document.createElement('div');
  row.className = 'optional-row';
  row.dataset.optionalRow = '';
  row.innerHTML = `
    <span class="optional-row__icon" aria-hidden="true">▤</span>
    <span class="optional-row__title">${esc(fileTypeLabel(fileSpec.fileType))}</span>
    <span class="optional-row__tag" data-optional-tag>opcional</span>
    <span class="optional-row__default" data-optional-default></span>
    <button type="button" class="ctrl-link" data-optional-open>Cargarlo (.xlsx)</button>
    <div class="optional-row__host" data-optional-host hidden></div>
  `;
  zona.appendChild(row);

  const sinArchivo = DEFAULT_SIN_ARCHIVO[fileSpec.fileType] || 'El control corre igual sin este archivo.';
  const pintarAviso = () => {
    const texto = aviso ? aviso() : null;
    row.classList.toggle('optional-row--warn', !!texto);
    row.querySelector('[data-optional-tag]').textContent = texto ? '⚠ hace falta' : 'opcional';
    const frase = row.querySelector('[data-optional-default]');
    frase.textContent = texto || sinArchivo;
    if (texto) frase.setAttribute('role', 'status'); else frase.removeAttribute('role');
  };
  pintarAviso();
  if (aviso && refrescos) refrescos.push(pintarAviso);

  const host  = row.querySelector('[data-optional-host]');
  const abrir = row.querySelector('[data-optional-open]');
  abrir.addEventListener('click', () => abrirOpcional(host));
  return host;
}

/** Despliega la carga de un renglón opcional: porque lo pidieron, o porque la zona única le trajo su archivo. */
function abrirOpcional(host) {
  const row = host.closest('[data-optional-row]');
  if (!row) return;
  host.hidden = false;
  row.querySelector('[data-optional-open]').hidden = true;
}

/** ¿Algún control elegido usa el Tabulado? Puede haber uno en memoria que esta corrida no mira. */
function usesTab(state) {
  return state.selectedControls.some(id => CONTROL_REGISTRY[id]?.tabRequired !== false);
}

function renderStepFiles(container, state, root) {
  const anyTabRequired = usesTab(state);
  // Un archivo puede terminar de leerse cuando el paso ya se volvió a dibujar, o cuando se está en otro: se redibuja
  // el que está en pantalla, o ninguno.
  state.pasoArchivos = container;
  const redibujar = () => { if (state.pasoArchivos.isConnected) renderStepFiles(state.pasoArchivos, state, root); };

  // El default, dicho (regla 5): "(opcional)" no le dice al analista qué va a
  // pasar si no lo carga, y lo que va a pasar es que se usa el estándar.
  const catMeta = state.catalog?.parseMetadata;
  const catSummary = state.catalog
    ? `<span class="optional-row__file">${esc(state.catalog.fileName)}</span> — ${catMeta?.totalRows ?? 0} conceptos propios.`
    : `Usando el estándar (${CATALOGO_SEED.length} conceptos).`;

  // Variaciones compara dos Tabulados: los dos slots van lado a lado, siempre
  // anterior → actual, y el Catálogo de Conceptos no aplica (sirve para
  // matchear conceptos por nombre contra un catálogo; acá el mapeo es directo,
  // archivo por archivo, en el panel "Conceptos a comparar").
  const esVariaciones = hayVariaciones(state.selectedControls);
  const mostrarCatalogo = anyTabRequired && !esVariaciones;

  // El paso se redibuja entero cuando un archivo cambia lo que otro panel ofrece (el Tabulado trae las columnas).
  // Con varios archivos entrando juntos, un casillero que está leyendo o preguntando no se puede volver a montar:
  // se perdería el archivo, o lo que el analista ya contestó. Se conserva el mismo nodo (D-165), también si en el medio
  // se fue a otro paso y volvió: por eso se guardan en el state y no se buscan en la pantalla.
  const nodos = state.nodosHuecos ??= new Map();
  const enCurso = new Map([...nodos].filter(([, el]) => ['leyendo', 'preguntando', 'error'].includes(el.dataset.estado)));
  // El de ahora y no el que había al dibujar: el catálogo propio puede entrar en la misma tanda que los reportes.
  const catalogoVigente = () => state.catalog?.rows || CATALOGO_SEED;
  const huecos = state.huecos = [];
  const nombresDe = (data) => (data?.entries?.length ? data.entries.map(e => e.fileName) : [data?.fileName]).filter(Boolean);
  const escucharCasillero = (el, alLlegar) => {
    el.addEventListener('llega-archivo', alLlegar);
    el.addEventListener('estado-casillero', () => renderWizardNav(root, state));
  };
  const montarHueco = (el, hueco, opciones) => {
    const vivo = enCurso.get(hueco.id);
    if (vivo) {
      vivo.className = el.className;
      vivo.id = el.id;
      vivo.hidden = el.hidden;
      el.replaceWith(vivo);
    }
    const final = vivo || el;
    final.dataset.hueco = hueco.id;
    nodos.set(hueco.id, final);
    huecos.push({ ...hueco, el: final });
    if (vivo) { abrirOpcional(vivo); return; }
    escucharCasillero(final, () => abrirOpcional(final));
    initFileUploadStep(el, { ...opciones, asistido: true, onComplete: (data) => {
      if (data && data !== opciones.existingData) revisarLoRecordado(opciones.clientCode, opciones.fileType, data);
      opciones.onComplete(data);
    } });
  };

  // Obligatorio arriba, opcional abajo (regla 4): los casilleros de los archivos
  // que la corrida necesita abren la pantalla en grilla de 2 columnas, y el
  // Catálogo de Conceptos —que tiene un default y casi nunca se toca— baja a un
  // renglón dashed al final, con su default dicho en palabras.
  container.innerHTML = `
    <h3 class="wizard-step-title">Cargá los archivos del control</h3>
    ${esVariaciones ? `<p class="text-muted" style="margin:0 0 var(--sp-4);font-size:var(--text-sm);">
      Cargá los dos Tabulados. El período y la quincena de cada uno salen del propio archivo.
    </p>` : ''}

    <div class="wizard-onepane">
      <div class="wizard-onepane__files">
        <div id="js-zona-archivos"></div>
        ${esVariaciones ? `
          <div class="varfiles">
            <div class="varfiles__slot">
              <h4>Tabulado del período anterior</h4>
              <div id="js-var-prev-upload"></div>
              <div id="js-var-prev-meta"></div>
            </div>
            <div class="varfiles__slot">
              <h4>Tabulado del período actual</h4>
              <div id="js-tab-upload"></div>
              <div id="js-tab-origin"></div>
              <div id="js-var-act-meta"></div>
            </div>
          </div>
          <div class="dz-grid dz-grid--lista" id="js-file-dropzones"></div>
          <div id="js-tab-analysis"></div>
          <div id="js-var-conceptmap" style="margin-bottom:var(--sp-3);"></div>
        ` : `
          <div class="dz-grid dz-grid--lista" id="js-file-dropzones">
            ${anyTabRequired ? '<div class="dz-grid__slot"><div id="js-tab-upload"></div><div id="js-tab-origin"></div></div>' : ''}
          </div>
          <div id="js-tab-analysis"></div>
        `}

        <div id="js-control-files"></div>

        <div id="js-optional-files"></div>
        ${mostrarCatalogo ? `
          <div class="optional-row" id="js-catalog-row">
            <span class="optional-row__icon" aria-hidden="true">▤</span>
            <span class="optional-row__title">Catálogo de conceptos</span>
            <span class="optional-row__tag">opcional</span>
            <span class="optional-row__default" id="js-catalog-status">${catSummary}</span>
            ${state.catalog
              ? `<button type="button" class="ctrl-link" id="js-catalog-open">Cambiarlo</button>
                 <button type="button" class="ctrl-link" id="js-catalog-replace">Volver al estándar (${CATALOGO_SEED.length})</button>`
              : `<button type="button" class="ctrl-link" id="js-catalog-open">Subir uno propio (.xlsx)</button>`}
            <div class="optional-row__host" id="js-catalog-upload" hidden></div>
          </div>
        ` : ''}
      </div>
      <div class="wizard-onepane__side">
        ${buildWizardSidebarHtml(state)}
      </div>
    </div>
  `;

  // El monto de diferencia del panel lateral: se guarda en el cliente y manda
  // en la corrida que arranque después (D-069).
  wireThresholdsSection(container, state);

  // ── Tabulado + catálogo ──────────────────────────────────────────────────────
  if (anyTabRequired) {
    const catalogUploadEl = container.querySelector('#js-catalog-upload');
    const analysisEl      = container.querySelector('#js-tab-analysis');
    const catalogRows     = state.catalog?.rows || CATALOGO_SEED;

    // El renglón opcional no monta la zona de carga hasta que se la piden: el
    // caso normal es no tocarlo, y una zona de drop abierta ahí abajo compite
    // con los casilleros de arriba, que son los que hay que cargar.
    const mostrarCarga = () => {
      container.querySelector('#js-catalog-upload').hidden = false;
      container.querySelector('#js-catalog-open')?.remove();
    };
    const abrirCatalogo = () => {
      mostrarCarga();
      initFileUploadStep(catalogUploadEl, {
        clientCode:  state.client.code,
        fileType:    'concept_catalog',
        existingData: null,
        onComplete:  async (data) => {
          if (!data) return;
          state.catalog = { rows: data.rows, fileName: data.fileName, parseMetadata: data.parseMetadata };
          await saveClientCatalog(state.client.code, state.catalog);
          redibujar();
        },
      });
    };

    container.querySelector('#js-catalog-open')?.addEventListener('click', abrirCatalogo);
    // Si el catálogo se está leyendo, o no se pudo leer, el redibujo no se lo puede llevar: quedaría dicho «usando el
    // estándar» sin que nadie vea por qué no entró el propio.
    if (catalogUploadEl) {
      catalogUploadEl.dataset.hueco = 'catalogo';
      const vivo = enCurso.get('catalogo');
      if (vivo) { catalogUploadEl.replaceWith(vivo); mostrarCarga(); }
      else {
        nodos.set('catalogo', catalogUploadEl);
        escucharCasillero(catalogUploadEl, () => { if (catalogUploadEl.hidden) abrirCatalogo(); });
      }
    }

    // Estado vacío con salida (regla 5): del catálogo propio siempre se puede
    // volver al estándar, y el link dice a qué se vuelve.
    container.querySelector('#js-catalog-replace')?.addEventListener('click', async () => {
      if (!await showConfirm(`¿Volver al catálogo estándar? Se borra el catálogo propio de este cliente y se usan los ${CATALOGO_SEED.length} conceptos estándar.`)) return;
      try {
        await deleteClientCatalog(state.client.code);
      } catch {
        // Si no se pudo borrar, la pantalla NO puede decir que se borró: el
        // catálogo propio sigue guardado y se va a volver a usar en la próxima
        // corrida.
        showToast('No se pudo borrar el catálogo guardado — seguís usando el propio.', 'danger');
        return;
      }
      state.catalog = null;
      redibujar();
    });

    if (state.tab) {
      renderTabuladoAnalysis(analysisEl, state.tab, catalogRows, state.selectedControls);
    }

    renderTabOrigin(container.querySelector('#js-tab-origin'), {
      tab: state.tab, period: state.period, client: state.client,
      periodHint: 'Si es el correcto, cambiá el período en el paso siguiente, antes de ejecutar.',
    });

    montarHueco(container.querySelector('#js-tab-upload'), {
      id: 'tab', fileType: 'tab_control', nombre: esVariaciones ? 'Tabulado del período actual' : 'Tabulado del mes',
      archivos: () => nombresDe(state.tab),
    }, {
      clientCode:  state.client.code,
      fileType:    'tab_control',
      existingData: state.tab,
      required:    true,
      autoDetect:  (headers) => autoDetectFor('tab_control')(headers, catalogoVigente()),
      dudosas:     (headers, mapping) => dudosasFor('tab_control', headers, mapping, catalogoVigente()),
      onComplete:  (data) => {
        const prev = state.tab;
        state.tab = data;
        if (data) setTabSessionCache(data, state.clientId);
        else clearTabSessionCache();
        renderWizardNav(root, state);
        if (data) renderTabuladoAnalysis(analysisEl, state.tab, catalogRows, state.selectedControls);
        // Tabulado nuevo (no re-entrante) → re-renderizar el step completo para que el
        // panel "Columnas del Tabulado" (Brutos/GS Pers/NR) recalcule tabHeaders con las
        // columnas ya disponibles. Sin esto, ese panel quedaba armado con tabHeaders=[]
        // (calculado antes de que existiera el Tabulado) y sus selects nunca mostraban
        // ninguna columna para elegir. Guard de identidad: renderAlreadyLoaded llama a
        // onComplete de forma sincrónica al re-mostrar un archivo ya cargado — sin este
        // chequeo, el re-render volvería a dispararlo y entraría en bucle infinito.
        if (prev !== data) {
          redibujar();
        }
      },
    });
  }

  // ── Archivos adicionales por control ────────────────────────────────────────
  // `filesArea` queda para lo que NO es un casillero de archivo (los editores de
  // config de cada control). Los casilleros van arriba, en la grilla de 2
  // columnas; los opcionales, abajo, como renglón dashed.
  const filesArea    = container.querySelector('#js-control-files');
  const dropzonesEl  = container.querySelector('#js-file-dropzones');
  const opcionalesEl = container.querySelector('#js-optional-files');

  // Un `fileSpec` con `shared: true` se pide UNA sola vez aunque lo declaren
  // varios controles seleccionados: es literalmente el mismo archivo (el
  // Tabulado del período anterior que comparten los dos controles de
  // Variaciones). El resultado se espeja en cada control, así el resto del
  // wizard —`canGoNext`, el armado del mapping, la persistencia— no cambia.
  const compartidosMontados = new Set();
  // Los renglones opcionales cuyo aviso depende de la config del control: se
  // vuelven a evaluar cuando el analista la edita (ver `mountOptionalRow`).
  const refrescosOpcionales = [];

  for (const controlId of state.selectedControls) {
    const ctrl = CONTROL_REGISTRY[controlId];
    if (!ctrl) continue;

    for (const fileSpec of ctrl.additionalFiles) {
      if (fileSpec.shared) {
        if (compartidosMontados.has(fileSpec.fileType)) continue;
        compartidosMontados.add(fileSpec.fileType);
      }

      // Un archivo puede declarar un hueco propio en el layout del paso
      // (`fileSpec.slot`) — el Tabulado anterior lo hace, en la grilla de 2
      // columnas de arriba. Si ese hueco no está en pantalla (el layout de
      // Variaciones no se renderizó), cae a la grilla de casilleros como
      // cualquier otro, que es exactamente lo que hacía el chequeo de
      // `esVariaciones`.
      const slotPropio = fileSpec.slot ? container.querySelector(fileSpec.slot) : null;

      // Opcional de verdad (nadie lo gatea) → abajo, no arriba: cargado o no,
      // el lugar es el mismo, así no salta de sitio al cargarlo.
      const esOpcionalSuelto = fileSpec.optional
        && !CONTROLES_CON_OPCIONAL_GATEADO.includes(controlId);

      let uploadDiv;
      if (slotPropio) {
        uploadDiv = slotPropio;
      } else if (esOpcionalSuelto) {
        uploadDiv = mountOptionalRow(opcionalesEl, fileSpec, {
          cargado: !!state.controlFiles[controlId]?.[fileSpec.key],
          aviso: fileSpec.avisoSinArchivo ? () => fileSpec.avisoSinArchivo(state) : null,
          refrescos: refrescosOpcionales,
        });
      } else {
        const slot = document.createElement('div');
        // Los flujos multi-archivo traen su propia lista adentro: a media
        // grilla quedan ilegibles.
        slot.className = flowFor(fileSpec.fileType, fileSpec.flow) === 'single'
          ? 'dz-grid__slot'
          : 'dz-grid__slot dz-grid__slot--wide';
        dropzonesEl.appendChild(slot);
        uploadDiv = slot;
      }

      // Qué función propone las columnas la declara la ficha del tipo de
      // archivo, no un mapa acá. Las que no usan el catálogo del cliente
      // ignoran el segundo argumento, así que se pasa siempre.
      const baseDetect  = autoDetectFor(fileSpec.fileType);
      const autoDetect  = baseDetect
        ? (headers) => baseDetect(headers, catalogoVigente())
        : null;

      // Controles que comparten este archivo — se les espeja el resultado.
      // Se mira al terminar de leer: en el medio se pudo volver al paso anterior y sumar otro. Van también los que se
      // destildaron, que conservan sus archivos: si no, al volver a elegirlos traerían el anterior.
      const destinos = () => fileSpec.shared
        ? Object.keys(state.controlFiles).filter(id => comparteArchivo(id, fileSpec.fileType))
        : [controlId];

      montarHueco(uploadDiv, {
        // El compartido es uno solo aunque cambie cuál de los controles lo pide.
        id: fileSpec.shared ? `compartido:${fileSpec.fileType}` : `${controlId}:${fileSpec.key}`,
        fileType: fileSpec.fileType, nombre: fileTypeLabel(fileSpec.fileType), para: ctrl.label,
        varios: flowFor(fileSpec.fileType, fileSpec.flow) !== 'single',
        porPeriodo: flowFor(fileSpec.fileType, fileSpec.flow) === 'multi-periodo',
        archivos: () => nombresDe(state.controlFiles[controlId]?.[fileSpec.key]),
      }, {
        clientCode:  state.client.code,
        fileType:    fileSpec.fileType,
        existingData: state.controlFiles[controlId]?.[fileSpec.key] || null,
        // El tag "OBLIGATORIO" es sólo para los de arriba. Lo opcional ya lo
        // dice su renglón dashed, y los dos formatos de Resumen de Agrupadores
        // no son ni una cosa ni la otra (el gate pide uno de los dos, lo
        // explica el checklist del panel): sin tag antes que con uno que miente.
        required:    fileSpec.optional ? undefined : true,
        autoDetect,
        dudosas:     (headers, mapping) => dudosasFor(fileSpec.fileType, headers, mapping, catalogoVigente()),
        // El slot puede pedir otro flujo que el de la ficha (D-109).
        flow:        fileSpec.flow,
        onComplete:  (data) => {
          const prev = state.controlFiles[controlId]?.[fileSpec.key];
          for (const destino of destinos()) {
            if (!state.controlFiles[destino]) state.controlFiles[destino] = {};
            state.controlFiles[destino][fileSpec.key] = data;
          }
          renderWizardNav(root, state);
          // Hay archivos que, al cargarse, cambian lo que OTRO panel del mismo
          // paso puede ofrecer: CONTA le da al editor de rend_vs_asiento los
          // nombres de cuenta y concepto, y el Tabulado anterior le da al panel
          // de conceptos los encabezados contra los que mapear. Lo declara el
          // registry (`rerenderOnLoad`) en vez de dos `if` por controlId acá.
          //
          // El guard de identidad NO es opcional: renderAlreadyLoaded llama a
          // onComplete de forma sincrónica al re-mostrar un archivo ya cargado,
          // así que sin `prev !== data` el redibujo vuelve a montar la carga,
          // dispara onComplete otra vez y entra en bucle re-entrante — rompía y
          // escondía el panel de mapeo.
          if (fileSpec.rerenderOnLoad && prev !== data) {
            redibujar();
          }
        },
      });
    }

    // El panel de conceptos de Variaciones se monta una sola vez, fuera del loop
    // (lo comparten los dos controles). Ver más abajo.

    // Editores de config del control, declarados en el registry. Eran cinco
    // bloques idénticos salvo por el nombre de la función y el del state.
    for (const cfg of (ctrl.config || [])) {
      if (!cfg.editor) continue;
      const cfgWrapper = document.createElement('div');
      cfgWrapper.style.marginBottom = 'var(--sp-3)';
      filesArea.appendChild(cfgWrapper);

      cfg.editor(cfgWrapper, {
        config:        state[cfg.stateKey],
        openByDefault: typeof cfg.openByDefault === 'function'
          ? cfg.openByDefault(state)
          : !!cfg.openByDefault,
        ...(cfg.editorProps ? cfg.editorProps(state) : {}),
        onChange: (newConfig) => {
          state[cfg.stateKey] = newConfig;
          refrescosOpcionales.forEach(fn => fn());
          // Sólo el de Agrupadores cambia si se puede avanzar (elige qué
          // agrupadores entran, y se exige al menos uno).
          if (cfg.affectsNav) renderWizardNav(root, state);
        },
      });
    }
  }

  // ── Variaciones: metadata de cada archivo + panel de conceptos ──────────────
  if (esVariaciones) {
    const prevData = state.controlFiles[state.selectedControls.find(id => VARIACIONES_IDS.includes(id))]?.tab_prev;
    renderMetadataTabulado(container.querySelector('#js-var-prev-meta'), prevData);
    renderMetadataTabulado(container.querySelector('#js-var-act-meta'), state.tab);

    const mapHost = container.querySelector('#js-var-conceptmap');
    const headersAnterior = prevData?.headers || [];
    const headersActual   = state.tab?.headers || [];

    if (mapHost && headersAnterior.length > 0 && headersActual.length > 0) {
      const grupos = conceptosDeControles(state.selectedControls, state.variacionesConfig);
      // El estado se rearma cuando cambian los archivos (otros encabezados), pero
      // se conserva lo ya confirmado como precarga — así cambiar un archivo no
      // obliga a volver a mapear todo.
      state.variacionesMap = estadoInicialConceptos({
        grupos,
        headersAnterior,
        headersActual,
        guardado: state.variacionesMapGuardado || null,
      });
      renderConceptMap(mapHost, {
        grupos,
        anterior: { headers: headersAnterior, label: 'Período anterior' },
        actual:   { headers: headersActual,   label: 'Período actual' },
        estado:   state.variacionesMap,
        onChange: () => {
          // Lo confirmado se recuerda para la próxima corrida del cliente, por
          // lado — no aplanar: la columna de un concepto puede ser distinta
          // entre archivo anterior y actual (cliente que renumera), y
          // aplanarlos en un solo dict hace que "actual" pise a "anterior".
          state.variacionesMapGuardado = {
            anterior: { ...state.variacionesMap.anterior },
            actual:   { ...state.variacionesMap.actual },
          };
          // A IndexedDB en el momento: el `state` se descarta al salir del
          // wizard, así que sin esto "se recuerda para la próxima corrida" no
          // pasaba de ser un comentario.
          saveControlConfig(state.client.code, 'variaciones_concept_map', {
            params: state.variacionesMapGuardado,
          }).catch(() => {
            showToast('No se pudo guardar el mapeo de conceptos. Vas a tener que confirmarlo de nuevo la próxima corrida.', 'warning');
          });
          renderWizardNav(root, state);
        },
      });
    } else if (mapHost) {
      mapHost.innerHTML = `<p class="text-muted" style="font-size:var(--text-sm);">
        Cargá los dos Tabulados para confirmar qué columna es cada concepto.
      </p>`;
    }
  }

  // ── Panel de configuración de columnas del Tabulado ─────────────────────────
  const hasBrutos    = state.selectedControls.some(id => BRUTOS_IDS.includes(id));
  const hasGsPers    = state.selectedControls.some(id => GS_PERS_IDS.includes(id));
  const hasNr        = state.selectedControls.some(id => NR_IDS.includes(id));
  const hasRendGrouping = state.selectedControls.some(id => REND_GROUPING_IDS.includes(id));

  // Sin Tabulado no hay columnas entre las que elegir: el panel aparece cuando hay algo que contestar.
  if ((hasBrutos || hasGsPers || hasNr) && state.tab) {
    state.tabRecienRespondidas = new Set();
    renderTabExtraConfig(filesArea, state, root, { hasBrutos, hasGsPers, hasNr });
  }

  if (hasRendGrouping && state.tab?.parsedRows?.length > 0) {
    const editorDiv = document.createElement('div');
    filesArea.appendChild(editorDiv);
    renderConceptGroupingEditor(
      editorDiv,
      state.tab.parsedRows,
      state.rendVsTabuGrouping,
      (newGrouping) => { state.rendVsTabuGrouping = newGrouping; },
      { clientCode: state.client?.code },
    );
  }

  // La zona única va última: reparte entre los casilleros que quedaron en pantalla.
  if (huecos.length) {
    if (mostrarCatalogo && huecos.length > 1) {
      const el = container.querySelector('#js-catalog-upload');
      huecos.push({
        id: 'catalogo', fileType: 'concept_catalog', nombre: 'Catálogo de conceptos', el,
        archivos: () => nombresDe(state.catalog),
        ocupado: () => !!state.catalog || ['leyendo', 'preguntando'].includes(el.dataset.estado),
      });
    }
    state.sinRepartir ??= [];
    const zona = montarZonaDeArchivos(container.querySelector('#js-zona-archivos'), {
      huecos, preguntas: state.sinRepartir, clientCode: state.client.code, alCambiar: () => renderWizardNav(root, state),
    });
    // Soltaron varios sobre un casillero de uno solo: se pregunta cuál, en vez de quedarse con el primero.
    container.querySelector('.wizard-onepane').addEventListener('varios-archivos', e => zona.recibir(e.detail));
  }

  // Este render recalculó estado que `canGoNext` mira (variacionesMap del
  // panel de conceptos, tabExtraConfig auto-detectado): redibujar la nav para
  // que "Siguiente" no quede pintado con el valor que tenía antes de este
  // render. Los `renderWizardNav` de más arriba (al completar cada archivo)
  // quedan igual — redibujar de más es inofensivo, no hay riesgo de
  // recursión (renderWizardNav sólo lee `state` y escribe `#js-wizard-nav`).
  renderWizardNav(root, state);
}

/**
 * Ficha de lo que declara un Tabulado en su propio encabezado — período,
 * quincena y tipo de liquidación — más el aviso si el nombre del archivo no
 * coincide con eso. El analista elige qué subir mirando el nombre, y el nombre
 * puede mentir: es la única forma de que se note antes de correr el control.
 */
function renderMetadataTabulado(host, fileData) {
  if (!host) return;
  if (!fileData) { host.innerHTML = ''; return; }

  const meta = fileData.parseMetadata || {};
  if (!meta.period && !meta.tipoLiquidacion) {
    host.innerHTML = '<p class="text-muted" style="margin:var(--sp-2) 0 0;font-size:var(--text-sm);">'
      + 'Este archivo no dice de qué período es: fijate que sea el que va en este casillero.</p>';
    return;
  }

  const etiqueta = meta.period
    ? (meta.quincena
        ? `${meta.quincena}ª quincena de ${periodToLabel(meta.period).toLowerCase()}`
        : periodToLabel(meta.period))
    : 'Período sin identificar';

  const desfasaje = nombreCoincideConMetadata(fileData.fileName, meta);

  host.innerHTML = `
    <div style="margin-top:var(--sp-2);font-size:var(--text-sm);">
      <div style="font-weight:var(--fw-semibold);">${esc(etiqueta)}</div>
      ${meta.tipoLiquidacion
        ? `<div class="text-muted">${esc(meta.tipoLiquidacion)}</div>`
        : ''}
    </div>
    ${desfasaje ? `
      <div class="varfiles__mismatch">
        <strong>El nombre del archivo no coincide con lo que declara adentro</strong> — ${esc(desfasaje)}.
        Verificá que sea el archivo correcto.
      </div>` : ''}
  `;
}

// ── Configuración de columnas del Tabulado para Brutos / GS Pers ────────────

/** Cómo se llaman las columnas del Tabulado que no son un concepto, de la palabra más precisa a la más suelta. */
const TAB_ID_WORDS = {
  tabFecAltaColumn:      ['fecha_alta', 'fec_alta', 'f_alta', 'alta'],
  tabFecBajaColumn:      ['fecha_baja', 'fec_baja', 'f_baja', 'baja'],
  tabFecPagoColumn:      ['fec_pago', 'fecha_pago', 'pago'],
  tabIdCentroTrabColumn: ['id_centro_trab', 'centro_trab'],
  tabIdCategoriaColumn:  ['id_categoria', 'categoria'],
};

/** Solas no alcanzan: «CATEGORIA» suele ser el nombre de la categoría y no su código, y «ALTA» puede ser cualquier cosa. */
const PALABRAS_SUELTAS = new Set(['alta', 'baja', 'pago', 'centro_trab', 'categoria']);
/** El título como para compararlo: «Fecha de Alta» es «fecha_alta». */
const limpio = (h) => String(h ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_]+(de[\s_]+)?/g, '_');
const esNombreDePersona = (h) => /^(nombres?|(primer_)?nombre_?1?|apellidos?_y_nombres?|apellidos?_nombres?|nombres?_y_apellidos?)$/.test(limpio(h).replace(/,/g, ''));
const esApellido = (h) => /^(primer_)?apellidos?(_?1)?$/.test(limpio(h)) || esNombreDePersona(h);

/** Las columnas que cumplen con la palabra más precisa que aparezca. Un concepto nunca: «2010-FALTAS» dice «alta». */
function columnasDe(tabHeaders, words) {
  const columnas = tabHeaders.filter(h => !codeOfColumn(h)).map(h => ({ h, lc: String(h).trim().toLowerCase() }));
  for (const w of words) {
    const exacta = columnas.filter(c => c.lc === w);
    const hits = exacta.length ? exacta : columnas.filter(c => c.lc.includes(w));
    if (hits.length) return hits.map(c => c.h);
  }
  return [];
}

// Exportada para `tests/conceptMatcher.test.js`: el camino real por el que el Paso 2 propone cada columna.
export function autoDetectTabExtraConfig(tabHeaders, catalogRows) {
  const catalog = catalogRows || CATALOGO_SEED;
  const lc = h => String(h).toLowerCase();
  const find = (...kws) => tabHeaders.find(h => kws.some(kw => lc(h).includes(lc(kw)))) || '';
  const deId = key => columnasDe(tabHeaders, TAB_ID_WORDS[key])[0] || '';

  const nombre   = tabHeaders.find(esNombreDePersona) || find('nombre');
  const apellido = find('apellido');

  const conceptMapping = buildParserMapping(tabHeaders, catalog, conceptCodeToKeyFor('tab_control'));

  // Lo que el catálogo del cliente no pudo resolver por nombre, se intenta por
  // **código** de concepto (D-039): el nombre del encabezado lo renombra el
  // cliente, el código es estable. Va después del catálogo y no antes porque el
  // catálogo es dato del cliente y los códigos son sólo semilla — así esto no
  // cambia nada de lo que ya resolvía bien, y sólo completa lo que quedaba vacío.
  // El catálogo estándar no es dato del cliente: trae esos mismos códigos como
  // alias y también resuelve por código primero.
  //
  // Es lo que le faltaba a GS Pers y a NR: hasta acá el único con fallback era
  // Brutos, y encima el suyo era letra muerta contra un Tabulado real, porque
  // buscaba una columna llamada `'1003'` cuando Meta4 la exporta
  // `'1003-SUELDO'`. `buildColByCode` cubre los dos formatos.
  const colByCode = buildColByCode(tabHeaders);
  for (const [key, code] of Object.entries(TAB_CODE_SEEDS)) {
    if (!conceptMapping[key] && colByCode[code]) conceptMapping[key] = colByCode[code];
  }

  return {
    ...conceptMapping,
    tabNombreColumn:      (nombre && nombre !== apellido) ? nombre : '',
    tabApellido1Column:   (apellido && apellido !== nombre) ? apellido : '',
    tabFecAltaColumn:     deId('tabFecAltaColumn'),
    tabFecBajaColumn:     deId('tabFecBajaColumn'),
    tabFecPagoColumn:     deId('tabFecPagoColumn'),
    tabIdCentroTrabColumn: deId('tabIdCentroTrabColumn'),
    tabIdCategoriaColumn:  deId('tabIdCategoriaColumn'),
  };
}

/** De lo que propone `autoDetectTabExtraConfig`, lo que no se usa solo: se ofrece para que alguien lo confirme (D-165). */
export function dudosasDelTabulado(tabHeaders, catalogRows, detected) {
  // Se llama como el campo, o sólo contiene la palabra: «MOTIVO_BAJA» no es la fecha de baja.
  const seLlamaAsi = (key, words) => words.includes(limpio(detected[key])) && !PALABRAS_SUELTAS.has(limpio(detected[key]));
  const sueltas = Object.entries(TAB_ID_WORDS)
    .filter(([key, words]) => detected[key] && (!seLlamaAsi(key, words) || columnasDe(tabHeaders, words).length > 1)).map(([key]) => key);
  const personas = [['tabNombreColumn', esNombreDePersona], ['tabApellido1Column', esApellido]]
    .filter(([key, vale]) => detected[key] && !vale(detected[key])).map(([key]) => key);
  // Un catálogo propio que no dice con qué número se liquida un concepto no contradice al estándar, que sí lo dice.
  const estandar = new Map(CATALOGO_SEED.map(c => [c.codigo, c.alias]));
  const catalogo = catalogRows.map(c => ((c.alias || []).some(a => /^\d+[-_]?$/.test(String(a).trim())) ? c
    : { ...c, alias: [...(c.alias || []), ...(estandar.get(c.codigo) || [])] }));
  return new Set([...clavesDudosas(tabHeaders, catalogo, conceptCodeToKeyFor('tab_control'), detected), ...sueltas, ...personas]);
}

/**
 * ¿`value` es un valor guardado de una carga ANTERIOR que ya no está entre
 * los encabezados de ESTE Tabulado (renumeración del cliente, otro layout)?
 *
 * Sin `tabHeaders` (todavía no se cargó ningún Tabulado en esta sesión) nunca
 * es obsoleto — no hay contra qué comparar, y tratarlo como obsoleto vaciaría
 * cualquier config guardada antes de que el archivo termine de cargar.
 */
export function isStaleTabValue(value, tabHeaders) {
  return !!value && tabHeaders.length > 0 && matchingTabHeader(value, tabHeaders) === null;
}

/**
 * El encabezado de ESTE Tabulado que corresponde a un valor guardado, o `null`.
 * Los espacios de los bordes no cuentan: los lectores ahora los recortan, y una
 * columna guardada antes ("SUELDO ") sigue siendo la misma.
 */
function matchingTabHeader(value, tabHeaders) {
  if (tabHeaders.includes(value)) return value;
  const buscado = String(value).trim();
  return tabHeaders.find(h => String(h).trim() === buscado) ?? null;
}

/**
 * La config guardada con cada columna escrita como la trae este Tabulado. Hace
 * falta además de reconocerla: el control lee la fila con ese nombre exacto, y
 * con un espacio de más no encontraría nada. Lo viejo y lo OMITIDO quedan igual.
 */
export function alignTabConfig(cfg, tabHeaders) {
  return Object.fromEntries(Object.entries(cfg || {}).map(([k, v]) =>
    [k, v && !esOmitido(v) ? (matchingTabHeader(v, tabHeaders) ?? v) : v]));
}

/** Los encabezados del Tabulado cargado en esta sesión; vacío si todavía no hay ninguno. */
function tabHeadersOf(state) {
  return state.tab?.parsedRows?.length > 0 ? Object.keys(state.tab.parsedRows[0]) : [];
}

/**
 * ¿La auto-detección puede completar/reparar este campo?
 *
 * Sí cuando está vacío, o cuando tiene un valor obsoleto (`isStaleTabValue`).
 * NUNCA cuando ya está declarado `OMITIDO` — es una decisión del analista, no
 * un artefacto de una carga anterior, y si se tratara como obsoleta, la
 * próxima auto-detección que encontrara cualquier columna parecida la
 * pisaría en silencio, sin que el analista la haya vuelto a tocar.
 */
export function shouldAutoFillTabValue(actual, tabHeaders) {
  if (esOmitido(actual)) return false;
  return !actual || isStaleTabValue(actual, tabHeaders);
}

/**
 * Los conceptos marcados «no la trae» (⊘) que este Tabulado sí trae, y con importe. No cambia el color (D-140): se avisa, porque
 * el control sale en verde sin haberlos mirado. La columna que sólo se parece no cuenta, y la que ya usa otro campo tampoco.
 *
 * @returns {Array<{ key: string, columna: string, filas: number }>}
 */
export function ausentesConImporte(state, { hasBrutos, hasGsPers, hasNr }) {
  const cfg = state.tabExtraConfig || {}, tabHeaders = tabHeadersOf(state);
  const ausentes = extraFieldGroupsFor('tab_control', activeExtraGroups({ hasBrutos, hasGsPers, hasNr }), { soloGateados: true }).flatMap(g => g.fields)
    .filter(f => esOmitido(cfg[f.key]) && typeOfKey('tab_control', f.key) === 'num');
  if (!ausentes.length || !tabHeaders.length) return [];
  const catalogRows = state.catalog?.rows || CATALOGO_SEED;
  const detected = autoDetectTabExtraConfig(tabHeaders, catalogRows);
  const dudosas = dudosasDelTabulado(tabHeaders, catalogRows, detected);
  return ausentes.filter(f => detected[f.key] && !dudosas.has(f.key) && !Object.values(cfg).includes(detected[f.key]))
    .map(f => ({ key: f.key, columna: detected[f.key], filas: state.tab.parsedRows.filter(r => toNum(r[detected[f.key]])).length }))
    .filter(x => x.filas > 0);
}

const enFilas = (n) => `${n.toLocaleString('es-AR')} ${n === 1 ? 'fila' : 'filas'}`;

/** Lo mismo, como queda dicho en el resultado. Exportada para `tests/runWarnings.test.js`. */
export function avisoDeAusentes(state) {
  const elegido = (ids) => state.selectedControls.some(id => ids.includes(id));
  const lista = ausentesConImporte(state, { hasBrutos: elegido(BRUTOS_IDS), hasGsPers: elegido(GS_PERS_IDS), hasNr: elegido(NR_IDS) });
  return lista.length ? [`Tabulado: trae importe en ${lista.length === 1 ? 'una columna marcada como ausente' : 'columnas marcadas como ausentes'} (⊘): `
    + `${lista.map(a => `«${a.columna}» (${enFilas(a.filas)})`).join(', ')}. No se ${lista.length === 1 ? 'controló' : 'controlaron'}.`] : [];
}

// Exportada para el fixture de `tests/e2e/columnHints.spec.js`: el panel es una
// de las dos superficies donde se elige una columna, y la muestra de valores hay
// que verla montada en un navegador real (el unit no puede). Nada más la usa
// desde afuera — el wizard la llama desde el paso 2, unas líneas más arriba.
export function renderTabExtraConfig(container, state, root, { hasBrutos, hasGsPers, hasNr }) {
  const tabHeaders = tabHeadersOf(state);

  const catalogRows = state.catalog?.rows || CATALOGO_SEED;

  const sugeridas = {};
  const solas = state.tabReconocidasSolas ??= new Set();
  if (tabHeaders.length > 0) {
    state.tabExtraConfig = alignTabConfig(state.tabExtraConfig, tabHeaders);
    const detected = autoDetectTabExtraConfig(tabHeaders, catalogRows);
    const dudosas = dudosasDelTabulado(tabHeaders, catalogRows, detected);
    // Lo que reconoció la app se vuelve a reconocer con cada Tabulado: no es una respuesta de nadie (D-039).
    for (const k of solas) delete state.tabExtraConfig[k];
    solas.clear();
    let anyNew = false;
    for (const [k, v] of Object.entries(detected)) {
      const actual = state.tabExtraConfig[k];
      if (dudosas.has(k)) { sugeridas[k] = v; continue; }
      if (v && shouldAutoFillTabValue(actual, tabHeaders)) {
        // La que alguien eligió y ya no viene se pregunta, con ésta ofrecida. Salvo que sea el mismo concepto con
        // otro nombre: el código es lo que lo identifica.
        const codigo = codeOfColumn(actual);
        const elMismo = !!codigo && codigo === codeOfColumn(v);
        if (actual && !elMismo) { sugeridas[k] = v; continue; }
        state.tabExtraConfig[k] = v;
        if (!elMismo) solas.add(k);
        anyNew = true;
      }
    }
    if (anyNew) state.tabExtraConfigAutoDetected = true;
  }

  const hasSavedConfig = Object.values(state.tabExtraConfig).some(Boolean);
  const autoDetected   = state.tabExtraConfigAutoDetected;

  // El orden y los subtítulos salen de la ficha: los grupos vienen en orden de
  // declaración (Brutos · GS Pers · Indemnizatorios · Otros NR · Identificación
  // NR · compartidos) y el que trae `header` inserta su subtítulo de ancho
  // completo.
  const fields = extraFieldGroupsFor('tab_control', activeExtraGroups({ hasBrutos, hasGsPers, hasNr }))
    .flatMap(g => (g.header ? [{ groupHeader: g.header }, ...g.fields] : g.fields));

  const parts = [
    hasBrutos && 'Brutos',
    hasGsPers && 'GS Pers',
    hasNr     && 'Control NR',
  ].filter(Boolean);
  const headerTitle = parts.join(' / ');

  // El option vacío dice qué hacer (regla 5). El value sigue siendo '': "sin
  // elegir" no cambió de significado para el gate ni para el mapeo.
  const opts = (selected = '') =>
    ['', ...tabHeaders]
      .map(h => `<option value="${esc(h)}" ${h === selected ? 'selected' : ''}>${esc(h) || 'Elegí la columna del Tabulado…'}</option>`)
      .join('');

  // La muestra de valores reales de la columna elegida, más el aviso si su
  // contenido no se parece a lo que el contrato espera ahí. El tipo sale de
  // `typeOfKey()` y no de una lista propia de este panel — es el mismo criterio
  // que ya usa `necessityOfKey()` unas líneas más abajo. Sin Tabulado cargado
  // devuelve '' solo, porque no hay valores de dónde sacar la muestra.
  const hintFor = (key, col) =>
    columnHintHtml(
      columnValues(state.tab?.parsedRows, col),
      typeOfKey('tab_control', key),
      { esc },
    );

  // Reemplaza el panel anterior en vez de apilar uno nuevo — la función se
  // vuelve a llamar a sí misma después de tocar el toggle ⊘, para que el
  // badge y el estado del <select> se actualicen sin esperar al próximo
  // re-render completo del paso (mismo problema que resolvía re-llamar a
  // renderConceptMap en variacionesConceptMap.js).
  const anterior = container.querySelector('[data-tab-extra-panel]');
  const abiertas = !!anterior?.querySelector('[data-tab-extra-resueltas]')?.open;

  // Cada campo, ya resuelto: qué se ve, de dónde salió el valor y si está
  // pendiente. Se calcula antes de pintar porque el contador del encabezado
  // ("5 de 6 listas") cuenta lo mismo que se dibuja abajo.
  const resueltos = fields
    .filter(f => !f.groupHeader)
    .map(f => {
      // Un valor guardado que ya no está entre los encabezados de ESTE
      // Tabulado (renumeración, otro layout) se trata como si no estuviera
      // asignado: el <select> ya lo dibuja en el placeholder (`opts()` no
      // encuentra `option` que matchear y el navegador cae a la primera),
      // pero antes el badge seguía diciendo "auto ✓" o "↺ sesión anterior" en
      // verde — el badge afirmaba lo contrario de lo que se veía en pantalla.
      // Tratarlo como vacío hace que salga "⚠ sin asignar", que es lo que hay
      // que corregir.
      const rawVal  = state.tabExtraConfig[f.key] || '';
      const omitido = esOmitido(rawVal);
      const val     = (!omitido && isStaleTabValue(rawVal, tabHeaders)) ? '' : rawVal;
      // Sólo OBLIGATORIA ofrece la vía de escape — CLAVE no admite omisión
      // (sin esto el archivo no sirve) y OPCIONAL no bloquea, así que
      // declararlo ausente no cambiaría nada. Hoy ningún campo de este panel
      // es CLAVE, pero el check queda explícito para cuando lo sea.
      const necessity = necessityOfKey('tab_control', f.key);
      return {
        f, val, omitido, necessity,
        // La que se usaba y este Tabulado no trae: aunque sea opcional se dice, o pasa a salir sin dato y nadie se entera.
        vieja:        (!omitido && !val && rawVal) || '',
        level:        matchLevel(omitido ? '' : val, { autoDetected, hasSavedMapping: hasSavedConfig }),
        // Una opcional dejada sin columna también se puede volver a elegir.
        puedeOmitir:  necessity === NECESSITY.OBLIGATORIA || omitido,
        esBloqueante: necessity === NECESSITY.CLAVE || necessity === NECESSITY.OBLIGATORIA,
        // "Lista" = resuelta: tiene columna, o el analista declaró que el
        // archivo no la trae. Las dos son decisiones tomadas.
        lista:        !!val || omitido,
      };
    });
  const listas = resueltos.filter(r => r.lista).length;
  const porKey = new Map(resueltos.map(r => [r.f.key, r]));

  // Arriba, sólo lo que hay que contestar: lo que bloquea y no está, y lo que tiene columna pero trae otra cosa.
  // Lo demás queda plegado (D-165). Lo recién contestado no se va de la vista hasta que se redibuja el paso.
  const recien    = state.tabRecienRespondidas ??= new Set();
  const volvieron = new Map(ausentesConImporte(state, { hasBrutos, hasGsPers, hasNr }).map(a => [a.key, a]));
  const raroDe    = r => !!r.val && !!checkColumnType(columnValues(state.tab?.parsedRows, r.val), typeOfKey('tab_control', r.f.key));
  const aPedir    = new Set(resueltos.filter(r => (r.esBloqueante && !r.lista) || r.vieja || (!r.lista && sugeridas[r.f.key]) || raroDe(r) || volvieron.has(r.f.key) || recien.has(r.f.key)).map(r => r.f.key));
  const faltan    = resueltos.filter(r => r.esBloqueante && !r.lista).length;
  const ocupadas  = resueltos.map(r => r.val).filter(Boolean);
  const conTitulo = lista => lista.filter((f, i) => !f.groupHeader || (lista[i + 1] && !lista[i + 1].groupHeader));
  const arriba    = conTitulo(fields.filter(f => f.groupHeader || aPedir.has(f.key)));
  const plegadas  = conTitulo(fields.filter(f => f.groupHeader || !aPedir.has(f.key)));
  const nPlegadas = plegadas.filter(f => !f.groupHeader).length;

  const chipsHtml = (f, name, code, { dejarVacia = false } = {}) => {
    const sugerida = sugeridas[f.key];
    const opciones = [...new Set([...(sugerida && !ocupadas.includes(sugerida) ? [sugerida] : []), ...candidatas([name, code || '', f.label], tabHeaders, ocupadas)])].slice(0, 3);
    return opciones.length || dejarVacia ? `<div class="pregunta__chips">${opciones.map(h =>
      `<button type="button" class="legxctrl__chip" data-tab-extra-candidata="${esc(h)}">${esc(h)}</button>`).join('')}${dejarVacia
      ? `<button type="button" class="ctrl-link" data-tab-extra-vaciar="${esc(f.key)}">Dejarla sin columna</button>` : ''}</div>` : '';
  };
  const camposHtml = lista => `
    <div class="field-grid">
      ${lista.map(f => {
        if (f.groupHeader) {
          return `
            <div class="field-grid__header">
              <span class="wizard-section-label" style="margin-bottom:0;">${esc(f.groupHeader)}</span>
            </div>
          `;
        }
        const r = porKey.get(f.key);
        const { name, code, help } = tabFieldParts(f.key, { fallbackLabel: f.label });
        // El amarillo es para lo que hay que ir a resolver. Una columna OPCIONAL
        // vacía no lo es —el control corre igual— y pintarla igual que las que
        // sí bloquean es el aviso que salta de más: a la tercera vez ya no se
        // mira ninguno. El badge y el <select> usan el MISMO nivel, o el campo
        // diría dos cosas distintas de sí mismo.
        const nivel = (r.omitido || (!r.lista && !r.esBloqueante)) ? 'none' : r.level;
        const style = matchSelectStyle(nivel);
        // La explicación de qué pasa si se queda sin columna sale de la
        // necesidad que declara el contrato — no de un texto por campo, que
        // podría decir algo distinto de lo que el gate hace de verdad.
        const queEs   = necessityHelp(r.necessity);
        const ayuda   = help ? `${help} ${queEs}` : queEs;
        // Pendiente = bloquea y no está resuelto. Ahí la explicación no se
        // esconde detrás del "?": baja a la vista (regla 3).
        const pendiente = r.esBloqueante && !r.lista;
        return `
          <div class="field" data-fu-field-group="${esc(f.key)}">
            <div class="field__head">
              <span class="field__label">${esc(name)}</span>
              ${code ? `<span class="field__code">${esc(code)}</span>` : ''}
              ${r.esBloqueante ? '<span class="field__req" title="Obligatoria para este control" aria-label="obligatoria">*</span>' : ''}
              ${help ? `<span data-field-help="${esc(f.key)}"></span>` : ''}
              <span class="field__spacer"></span>
              ${fieldBadgeHtml(nivel, { omitido: r.omitido })}
            </div>
            <div class="field__row">
              <select class="form-select" data-tab-extra-key="${esc(f.key)}"${r.omitido ? ' disabled' : ''}
                style="${style}${r.omitido ? 'opacity:0.6;' : ''}">
                ${r.omitido
                  ? '<option value="">Declarada ausente en este archivo</option>'
                  : opts(r.val)}
              </select>
              ${r.puedeOmitir ? `
                <button type="button" class="btn btn--sm ${r.omitido ? 'btn--secondary' : 'btn--ghost'}"
                  data-tab-extra-omit="${esc(f.key)}" aria-pressed="${r.omitido}"
                  title="Declarar que este archivo no trae esta columna">⊘</button>
              ` : ''}
            </div>
            ${volvieron.has(f.key)
              ? `<div class="alert alert--warning" role="status" data-tab-extra-volvio="${esc(f.key)}" style="margin-top:var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">
                   <div>Está marcada como que no viene (⊘), pero este Tabulado trae <strong>«${esc(volvieron.get(f.key).columna)}»</strong> con importe en ${enFilas(volvieron.get(f.key).filas)}.
                   Así como está, no se controla.
                   <button type="button" class="ctrl-link" data-tab-extra-usar="${esc(volvieron.get(f.key).columna)}">Usar esta columna</button></div>
                 </div>`
              : r.omitido
              ? `<div class="field__help field__help--muted">
                   Marcaste que este Tabulado no la trae — se computa como sin dato, no como cero.
                   <button type="button" class="ctrl-link" data-tab-extra-omit="${esc(f.key)}">Deshacer</button>
                 </div>`
              : (pendiente || (aPedir.has(f.key) && !r.val && !recien.has(f.key))
                  ? `<div class="field__help">${r.vieja ? `La última vez era «${esc(r.vieja)}» y este Tabulado no la trae. ` : ''}${esc(ayuda)}</div>${chipsHtml(f, name, code, { dejarVacia: !pendiente })}`
                  : '')}
            ${recien.has(f.key) && r.lista && !r.omitido ? '<div class="pregunta__listo">Listo. Guardado para el mes que viene.</div>' : ''}
            <div data-fu-col-hint>${r.omitido ? '' : hintFor(f.key, r.val)}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const panel = document.createElement('div');
  panel.dataset.tabExtraPanel = '';
  panel.style.cssText = 'margin-top:var(--sp-3);padding:var(--sp-4);border:1px solid var(--color-border);border-radius:12px;background:var(--color-surface);';
  panel.innerHTML = `
    <div style="display:flex;align-items:baseline;gap:var(--sp-3);margin-bottom:var(--sp-1);">
      <h4 class="wizard-step-title" style="font-size:var(--text-sm);flex:1;">${faltan === 0 ? 'Columnas del Tabulado' : faltan === 1 ? 'Una sola pregunta sobre el Tabulado' : `${faltan} preguntas sobre el Tabulado`}</h4>
      <span class="field-count" data-tab-extra-count>${listas} de ${resueltos.length} listas</span>
    </div>
    <p class="text-muted" style="margin:0 0 var(--sp-3);font-size:var(--text-sm);">
      ${faltan === 0
        ? (arriba.some(f => !f.groupHeader && !recien.has(f.key))
            ? `Está lo que ${esc(headerTitle)} necesita para correr, pero mirá esto antes de seguir.`
            : `Está todo lo que pide ${esc(headerTitle)}.`)
        : `Decime qué columna es ${faltan === 1 ? 'ésta' : 'cada una'}, o marcá ⊘ si este Tabulado no la trae.`}
    </p>
    ${arriba.length ? camposHtml(arriba) : ''}
    ${nPlegadas ? `
      <details class="resueltas" data-tab-extra-resueltas${abiertas ? ' open' : ''}>
        <summary>${nPlegadas === 1 ? 'Ver la otra columna' : `Ver las ${arriba.length ? 'otras ' : ''}${nPlegadas} columnas`}</summary>
        ${camposHtml(plegadas)}
      </details>` : ''}
  `;
  const guardarConfig = async () => {
    renderWizardNav(root, state);
    // Guardar inmediatamente para no perder la config si no se ejecuta el control
    const elegidas = loQueAlguienEligio(state, 'tabExtraConfig');
    // Vacío también se guarda si había algo: deshacer lo único elegido tiene que borrar lo que quedó de antes.
    if (Object.keys(elegidas).length > 0 || await getControlConfig(state.client.code, 'brutos_tab_config').catch(() => null)) {
      await saveControlConfig(state.client.code, 'brutos_tab_config', { params: elegidas }).catch(() => {});
    }
  };

  panel.querySelectorAll('[data-tab-extra-key]').forEach(sel => {
    sel.addEventListener('change', async () => {
      const k = sel.dataset.tabExtraKey;
      // Una columna vieja se ve como "sin asignar": elegir otra también redibuja.
      const estaba = !!state.tabExtraConfig[k] && !isStaleTabValue(state.tabExtraConfig[k], tabHeaders);
      if (sel.value) state.tabExtraConfig[k] = sel.value;
      else delete state.tabExtraConfig[k];
      solas.delete(k);
      if (aPedir.has(k)) recien.add(k);
      await guardarConfig();
      // Pasar de "sin asignar" a asignada (o al revés) cambia el badge, el
      // contador "X de Y listas" y si la explicación baja a la vista: se
      // redibuja el panel para que las tres cosas digan lo mismo que el
      // <select>. Cambiar de una columna a otra no cambia ninguna, así que ahí
      // no se redibuja nada — el analista no pierde el foco por gusto.
      if (estaba !== !!sel.value) {
        renderTabExtraConfig(container, state, root, { hasBrutos, hasGsPers, hasNr });
        renderWizardNav(root, state);
      }
    });
  });

  // El "?" de cada campo: la explicación larga vive detrás de él (regla 3) y no
  // en un `title`, que en un touchpad no se ve nunca. Se reusa el popover que ya
  // está en el header y en el Paso 1 — con su Escape, su click-afuera y su aria.
  panel.querySelectorAll('[data-field-help]').forEach(host => {
    const key = host.dataset.fieldHelp;
    const { name, code, help } = tabFieldParts(key, {});
    const necessity = necessityOfKey('tab_control', key);
    renderHelpPopover(host, {
      label: code ? `${name} · ${code}` : name,
      bodyHtml: `
        <p style="margin:0 0 var(--sp-2);">${esc(help)}</p>
        <p class="help-popover__note" style="margin:0;">${esc(necessityHelp(necessity))}</p>
      `,
    });
  });

  // La muestra de valores se rehace al cambiar de columna. Es el mismo helper
  // de las dos superficies de carga (`fileUpload.js`), con el mismo contrato de
  // markup — así el cableado vive en un solo lugar y no en tres.
  wireColumnHints(panel, hintFor);

  panel.querySelectorAll('[data-tab-extra-omit]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const k = btn.dataset.tabExtraOmit;
      if (esOmitido(state.tabExtraConfig[k])) delete state.tabExtraConfig[k];
      else state.tabExtraConfig[k] = OMITIDO;
      solas.delete(k);
      if (aPedir.has(k)) recien.add(k);
      await guardarConfig();
      // Re-renderiza el panel entero para que el <select> deshabilitado/
      // habilitado y el badge "⊘ declarada ausente" se vean sin esperar al
      // próximo re-render completo del paso.
      renderTabExtraConfig(container, state, root, { hasBrutos, hasGsPers, hasNr });
      // Al redibujar, la app pudo volver a reconocer la columna: ya no falta nada.
      renderWizardNav(root, state);
    });
  });

  panel.querySelectorAll('[data-tab-extra-usar]').forEach(btn => btn.addEventListener('click', async () => {
    const k = btn.closest('[data-fu-field-group]').dataset.fuFieldGroup;
    state.tabExtraConfig[k] = btn.dataset.tabExtraUsar;
    solas.delete(k);
    recien.add(k);
    await guardarConfig();
    renderTabExtraConfig(container, state, root, { hasBrutos, hasGsPers, hasNr });
    renderWizardNav(root, state);
  }));

  panel.querySelectorAll('[data-tab-extra-vaciar]').forEach(btn => btn.addEventListener('click', async () => {
    // Queda dicho para los meses que vienen: borrarla sola haría que la app la vuelva a ofrecer siempre.
    state.tabExtraConfig[btn.dataset.tabExtraVaciar] = OMITIDO;
    solas.delete(btn.dataset.tabExtraVaciar);
    await guardarConfig();
    renderTabExtraConfig(container, state, root, { hasBrutos, hasGsPers, hasNr });
  }));

  panel.querySelectorAll('[data-tab-extra-candidata]').forEach(btn => btn.addEventListener('click', () => {
    const sel = btn.closest('[data-fu-field-group]').querySelector('select');
    sel.value = btn.dataset.tabExtraCandidata;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }));

  if (anterior) anterior.replaceWith(panel);
  else container.appendChild(panel);
}

// Los que valen para varios meses, o juntan varios: que digan otro mes es lo normal.
const DE_VARIOS_MESES = ['escala_comercio_file', 'cuentas_redefinicion_file', 'acumuladores_file'];

/**
 * El mes que dicen los archivos cargados (el Tabulado adentro, los demás en el nombre), o `null` si no dicen todos el mismo.
 * `distintos` es el aviso de cuál dice cada uno, si son de más de un mes. Exportada para `tests/runWarnings.test.js`.
 */
export function mesDeLosArchivos(state) {
  const cargados = [usesTab(state) ? state.tab : null,
    ...state.selectedControls.flatMap(id => Object.values(state.controlFiles?.[id] || {}))];
  const loDicen = cargados.filter(f => f && !anteriorDe(f.fileType))
    .map(f => ({ nombre: f.fileName, tipo: f.fileType, mes: f.parseMetadata?.period || periodoDelNombre(f.fileName)?.period })).filter(x => x.mes);
  const nombres = [...new Set(loDicen.map(x => x.nombre))];
  return new Set(loDicen.map(x => x.mes)).size === 1 ? { mes: loDicen[0].mes, quien: nombres.length === 1 ? `<strong>${esc(nombres[0])}</strong> dice` : 'Los archivos dicen' }
    : { mes: null, distintos: textoMesesDistintos(loDicen.filter(x => !DE_VARIOS_MESES.includes(x.tipo))) };
}

function textoMesesDistintos(loDicen) {
  const porMes = new Map();
  for (const { nombre, mes } of loDicen) porMes.set(mes, (porMes.get(mes) || new Set()).add(nombre));
  if (porMes.size < 2) return null;
  const partes = [...porMes].sort(([a], [b]) => a.localeCompare(b)).map(([mes, nombres]) => `de ${periodToLabel(mes)}, «${[...nombres].join('», «')}»`);
  return `Los archivos son de meses distintos: ${partes.join('; ')}. Fijate que sean los que querías cruzar.`;
}

// ── Paso 2: Configurar período y ejecutar ────────────────────────────────────

function renderStepExecute(container, state, root) {
  // render() intercepta el caso "ya se ejecutó" antes de llegar acá (ver
  // showResultsPage) — este paso sólo se renderiza en modo pre-ejecución.
  const periods  = periodOptions(13);
  if (!periods.some(p => p.value === state.period)) periods.push({ value: state.period, label: periodToLabel(state.period) });
  const ctrlList = state.selectedControls
    .map(id => CONTROL_REGISTRY[id]?.label || id)
    .join(', ');

  // Un archivo que comparten dos controles va una sola vez.
  const renglones = new Map([[`Cliente|${state.client.name}`, `<strong>Cliente:</strong> ${esc(state.client.name)}`],
    ['Controles', `<strong>Controles:</strong> ${esc(ctrlList)}`]]);
  const renglonDe = (label, fd) => renglones.set(`${label}|${fd?.fileName}`, `<strong>${esc(label)}:</strong> ${fd
    ? `${esc(fd.fileName)} (${fd.parseMetadata?.activos ?? fd.parseMetadata?.totalRows ?? '?'} registros)` : '—'}`);
  if (usesTab(state)) renglonDe('Tabulado', state.tab);
  for (const id of state.selectedControls) {
    for (const f of CONTROL_REGISTRY[id]?.additionalFiles || []) renglonDe(f.label, state.controlFiles[id]?.[f.key]);
  }

  container.innerHTML = `
    <h3 style="margin:0 0 var(--sp-3);">Paso 3 — Período y ejecución</h3>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--sp-3);margin-bottom:var(--sp-3);max-width:680px;">
      <div class="form-group" style="margin-bottom:0;">
        <label class="form-label form-label--required">Período</label>
        <select class="form-select" id="js-period-select">
          ${periods.map(p =>
            `<option value="${esc(p.value)}" ${p.value === state.period ? 'selected' : ''}>${esc(p.label)}</option>`
          ).join('')}
        </select>
      </div>
      <div class="form-group" style="margin-bottom:0;">
        <label class="form-label">Notas (opcional)</label>
        <input type="text" class="form-input" id="js-notes-input"
               value="${esc(state.notes)}"
               placeholder="Observaciones del analista...">
      </div>
    </div>
    <div id="js-tab-origin" style="max-width:680px;margin-bottom:var(--sp-3);"></div>
    <div id="js-periodo-archivos" style="max-width:680px;"></div>
    <div class="alert alert--info" style="margin-bottom:var(--sp-3);">
      <div>${[...renglones.values()].join('<br>')}</div>
    </div>

    <label style="display:flex;align-items:center;gap:var(--sp-2);margin-bottom:var(--sp-3);cursor:pointer;padding:var(--sp-2) var(--sp-3);background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-md);max-width:680px;">
      <input type="checkbox" class="switch" id="js-quick-run" ${state.quickRun ? 'checked' : ''}>
      <div>
        <strong>${icon('rayo')} Ejecución rápida</strong> — no guarda nada en el historial
        <p class="text-sm text-muted" style="margin:var(--sp-1) 0 0;">Útil para probar mapeos o configuraciones sin que esta corrida aparezca después en Estado mensual ni en la lista de corridas.</p>
      </div>
    </label>

    <button class="btn btn--primary btn--lg btn--pill" id="js-execute-btn">${esc(executeCtaLabel(state))}</button>
    <p class="text-sm text-muted" style="text-align:center;margin-top:var(--sp-2);">Sin salir de esta pantalla</p>
  `;

  const paintTabOrigin = () => renderTabOrigin(container.querySelector('#js-tab-origin'), {
    tab: usesTab(state) ? state.tab : null, period: state.period, client: state.client,
  });
  const select = container.querySelector('#js-period-select');
  const alCambiarPeriodo = () => {
    state.period = select.value;
    paintTabOrigin();
    pintarOtroMes();
  };
  // El período arranca en el mes elegido en el inicio y casi todos los archivos dicen el suyo en el nombre: si es otro, se ofrece.
  const { mes: mesDeArchivos, quien, distintos } = mesDeLosArchivos(state);
  const pintarOtroMes = () => {
    const host = container.querySelector('#js-periodo-archivos');
    if (distintos) {
      host.innerHTML = `<div class="alert alert--warning" role="status" data-meses-distintos style="margin-bottom:var(--sp-3);"><div>${esc(distintos)}</div></div>`;
      return;
    }
    const ofrecer = mesDeArchivos && mesDeArchivos !== state.period && periods.some(p => p.value === mesDeArchivos);
    const boton = `<button type="button" class="ctrl-link" data-usar-mes>Pasar la corrida a ${esc(periodToLabel(mesDeArchivos))}</button>`;
    // Si el propio Tabulado dice que es de otro mes, el aviso ya está arriba.
    host.innerHTML = !ofrecer ? '' : usesTab(state) && tabPeriodNotice(state.tab, state.period)
      ? `<p style="margin:0 0 var(--sp-3);">${boton}</p>`
      : `<div class="alert alert--warning" role="status" data-otro-mes style="margin-bottom:var(--sp-3);">
          <div>${quien} <strong>${esc(periodToLabel(mesDeArchivos))}</strong> y la corrida va a quedar en ${esc(periodToLabel(state.period))}. ${boton}</div>
        </div>`;
    host.querySelector('[data-usar-mes]')?.addEventListener('click', () => {
      select.value = mesDeArchivos;
      alCambiarPeriodo();
      select.focus();
    });
  };
  paintTabOrigin();
  pintarOtroMes();
  select.addEventListener('change', alCambiarPeriodo);
  container.querySelector('#js-notes-input').addEventListener('input', e => {
    state.notes = e.target.value;
  });
  container.querySelector('#js-quick-run').addEventListener('change', e => {
    state.quickRun = e.target.checked;
  });
  container.querySelector('#js-execute-btn').addEventListener('click', () => {
    container.querySelector('#js-execute-btn').disabled = true;
    // La corrida se apodera de la pantalla: el formulario desaparece y en su
    // lugar queda el progreso, con "Cancelar" como única acción (regla 2).
    executeControls(state, container, root);
  });
}

function renderInlineResults(container, state, root) {
  container.innerHTML = `${originNoticesHtml(state.lastRunWarnings)}<div id="js-inline-results"></div>`;

  const tiers = Object.values(state.lastRunTierByControlId || {});
  // "Sin controlar" (D-118): ni rojo ni aprobado. Si es lo único que queda, la barra va en amarillo.
  const overallTier = tiers.length === 0 ? 'info'
    : tiers.includes('error') ? 'error'
    : tiers.includes('warn') || tiers.includes('unchecked') ? 'warn'
    : tiers.every(t => t === 'info') ? 'info'
    : 'ok';
  const checked = tiers.filter(t => t !== 'info');
  const verdictLine = checked.length === 0
    ? 'Esta corrida sólo incluye controles de generación de reporte.'
    : checked.every(t => t === 'ok')
      ? `${checked.length} de ${checked.length} control${checked.length === 1 ? '' : 'es'} en verde — sin diferencias.`
      : ['error', 'unchecked', 'warn', 'ok'].map(t => {
          const n = checked.filter(x => x === t).length;
          if (n === 0) return null;
          return t === 'unchecked' ? `${n} sin controlar` : `${n} en ${t === 'error' ? 'rojo' : t === 'warn' ? 'amarillo' : 'verde'}`;
        }).filter(Boolean).join(' · ') + '.';

  mountResultsHeader({
    tier: overallTier,
    cliente: state.client.name,
    periodo: periodToLabel(state.period),
    verdictLine,
    back: { label: '← Volver a los controles', onClick: () => { state.step = 0; render(root, state); } },
    run: {
      createdAtLabel: (state.lastRunAt || new Date()).toLocaleString('es-AR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      isQuickRun: true,
      warnings: state.lastRunWarnings || [],
      onReconfigure: () => { state.step = 1; render(root, state); },
      onRerun: () => {
        discardRunResults(state);
        render(root, state);
      },
    },
  });

  const resultsContainer = container.querySelector('#js-inline-results');

  // Cascada A1: errores primero (orden calculado al ejecutar, ver executeControls),
  // stagger capado a 6 tarjetas — de la 7ma en adelante entran todas juntas.
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const order = state.lastRunTierOrder?.length ? state.lastRunTierOrder : state.selectedControls;

  order.forEach((controlId, i) => {
    const ctrl = CONTROL_REGISTRY[controlId];
    if (!ctrl || !state.lastRunResults[controlId]) return;

    const wrapper = document.createElement('div');
    wrapper.style.marginBottom = 'var(--sp-5)';
    if (!reduceMotion) {
      wrapper.classList.add('anim-card-in');
      wrapper.style.animationDelay = `${Math.min(i, 5) * 0.13}s`;
    }
    resultsContainer.appendChild(wrapper);
    // El detalle se dibuja con el monto que midió ese control (D-069): la
    // celda Δ pinta como hallazgo lo que está por encima, y como "sin
    // diferencia" lo que quedó adentro del margen.
    safeRenderResults(ctrl, state.lastRunResults[controlId], wrapper);
  });
}

// ── Ejecución ─────────────────────────────────────────────────────────────────

const EXEC_TIER_RANK  = { error: 0, unchecked: 1, warn: 2, ok: 3, info: 4 };

/**
 * Arma lo que un control necesita ver y lo corre. Separado del bucle de la
 * corrida para poder atajar todo lo que se rompa acá adentro sin que se lleve
 * puestos a los demás controles.
 */
async function runOneControl(ctrl, state, clientTolerance) {
  const controlId = ctrl.id;
  const tab       = state.tab;

  const mapping = {
    tab:    { ...(tab?.mapping || {}), ...columnasDelTabulado(state.tabExtraConfig) },
    period: state.period,
    // Cómo se decide si dos legajos son el mismo empleado, para ESTE cliente
    // (D-038). Se resuelve una vez por corrida y viaja en el mapping para
    // que los dos lados de cada cruce usen la misma clave — con criterios
    // distintos por lado, el control informa faltantes que no faltan.
    legajoKeyMode: state.client?.legajoKeyMode || DEFAULT_LEGAJO_KEY_MODE,
  };
  // Lo que cada control declaró que necesita ver en `run()`. Una config sin
  // `mappingKey` no viaja: es la que se arma a mano más abajo (el merge de
  // `mapping.tab`, el compuesto de Variaciones).
  for (const cfg of (ctrl.config || [])) {
    if (!cfg.mappingKey) continue;
    // Con `mappingValue` la config viaja SIEMPRE, incluso como `null` — es
    // el caso del asiento de FINADIET, donde `null` significa "nunca se
    // configuró" y el `run()` lo distingue de una config igual a la semilla
    // (D-035). Sin `mappingValue`, viaja sólo si tiene valor: es el caso de
    // la agrupación de conceptos y de rvaConfig, que sin configurar no le
    // dicen nada al control.
    if (cfg.mappingValue) {
      mapping[cfg.mappingKey] = cfg.mappingValue(state);
    } else if (state[cfg.stateKey]) {
      mapping[cfg.mappingKey] = state[cfg.stateKey];
    }
  }
  if (controlId === 'agrupadores') {
    const cfg           = state.agrupadoresConfig || {};
    const allGroupers   = state.groupers || [];
    const selectedIds   = cfg.selectedGrouperIds ?? allGroupers.map(g => g.id);
    const grouperDefs   = allGroupers.filter(g => selectedIds.includes(g.id));
    const grouperConceptsMap = {};
    for (const g of grouperDefs) {
      const concepts = await getGrouperConcepts(g.id);
      grouperConceptsMap[g.id] = concepts.map(c => c.conceptCode);
    }
    // `agrupadoresConfig` ya lo puso el loop de arriba desde la declaración;
    // acá sólo quedan los dos que hay que ir a buscar a la base.
    mapping.grouperDefs        = grouperDefs;
    mapping.grouperConceptsMap = grouperConceptsMap;
  }
  for (const fileSpec of ctrl.additionalFiles) {
    const fileData = state.controlFiles[controlId]?.[fileSpec.key];
    if (fileData) {
      mapping[fileSpec.key]         = fileData.mapping || {};
      mapping[`${fileSpec.key}Rows`] = fileData.parsedRows || [];
      // La metadata de lo leído, no sólo las filas. Hay formatos donde lo
      // que el parser NO pudo asignar es parte del resultado —las columnas
      // sin código de la planilla de novedades (D-070)— y sin esto el
      // control no tiene con qué informarlo: quedaría ignorado en silencio.
      mapping[`${fileSpec.key}Meta`] = fileData.parseMetadata || {};
      // El nombre del archivo, para los controles que lo dejan escrito en el
      // entregable (la hoja de notas del Saldo de vacaciones).
      mapping[`${fileSpec.key}FileName`] = fileData.fileName || null;
    }
  }

  // Variaciones compara dos Tabulados que se suben los dos, siempre: el
  // período y la quincena salen del encabezado de cada archivo, nunca del
  // selector de período de la app. Antes se reusaba el Tabulado de la
  // corrida del mes anterior, pero sin una regla cerrada de qué quincena
  // compara contra cuál eso armaba comparaciones mal sin avisar (ver D-026).
  if (VARIACIONES_IDS.includes(controlId)) {
    const prev = state.controlFiles[controlId]?.tab_prev;
    mapping.variaciones = {
      config:   state.variacionesConfig || null,
      anterior: {
        meta:     metadataDeTabulado(prev),
        columnas: aColumnasDelControl(state.variacionesMap?.anterior),
      },
      actual: {
        meta:     metadataDeTabulado(tab),
        columnas: aColumnasDelControl(state.variacionesMap?.actual),
      },
    };
  }

  const tabRows     = tab?.parsedRows || [];
  const primaryKey  = ctrl.additionalFiles[0]?.key;
  const primaryRows = state.controlFiles[controlId]?.[primaryKey]?.parsedRows || [];

  // Con qué monto mide ESTE control: el suyo si lo declara en el registry,
  // si no el del cliente (D-069). Se fija para todo lo que el control haga
  // —calcular, resumir y después dibujar— y se estampa en los resultados,
  // que es lo que van a leer las otras tres pantallas y la corrida de
  // mañana. Un control nuevo no escribe nada de esto: lo hereda.
  const controlTolerance = resolveControlTolerance(ctrl, mapping, clientTolerance);
  const results = withTolerance(controlTolerance, () => ctrl.run(primaryRows, tabRows, mapping));
  return stampTolerance(results, controlTolerance);
}

/**
 * La corrida en vivo: una barra general + una tarjeta por control (terminado /
 * corriendo / en cola) y, al final, la runbar con el resumen y "Ver resultados".
 *
 * **La barra dice sólo lo que el motor sabe.** Los controles corren uno detrás
 * del otro y cada `run()` es sincrónico: adentro de un control no hay progreso
 * que informar, así que la barra mide *controles terminados sobre el total* —
 * el único avance real— y la tarjeta del que está corriendo muestra un spinner
 * sin porcentaje. Un porcentaje inventado dentro del control se leería como
 * información y no lo sería.
 *
 * Entre control y control se cede el hilo (`yieldToPaint`) por dos razones: sin
 * eso el navegador no llega a pintar el cambio de estado de las tarjetas, y el
 * clic en "Cancelar" no se procesaría hasta que terminara todo.
 */
async function executeControls(state, container, root) {
  const quickRun = state.quickRun === true;
  // La foto de lo que se corre. Un archivo que termine de leerse con la corrida
  // ya empezada no puede cambiarle el Tabulado a la mitad de los controles, ni
  // quedar guardado como si fuera el que se usó.
  const input = {
    ...state,
    selectedControls: [...state.selectedControls],
    controlFiles: Object.fromEntries(Object.entries(state.controlFiles).map(([id, files]) => [id, { ...files }])),
  };
  const totalLegajos = tabEmpleadosCount(state);

  // Ceder el hilo para que el navegador pinte y para que el clic en "Cancelar"
  // llegue a procesarse. `setTimeout` y no `requestAnimationFrame`: con la
  // pestaña en segundo plano rAF no dispara y la corrida quedaría colgada.
  const yieldToPaint = () => new Promise(r => setTimeout(r, 0));

  const units = state.selectedControls
    .map(id => ({ id, ctrl: CONTROL_REGISTRY[id] }))
    .filter(u => u.ctrl)
    .map(u => ({
      id: u.id, ctrl: u.ctrl, label: u.ctrl.label || u.id,
      status: 'queued', ms: null, tier: null, summary: null,
    }));

  const ui = {
    units,
    phase:        'prep',   // prep → running → done | cancelled | error
    filesUsed:    runFilesUsed(state),
    totalLegajos,
    thresholdPct: DEFAULT_SEMAFORO_THRESHOLD_PCT,
    elapsedMs:    null,
    cancelRequested: false,
    errorMessage: null,
    onCancel: () => {
      // El control que ya está corriendo no se puede interrumpir a mitad de
      // camino: la corrida se corta cuando ése termine, y se dice.
      ui.cancelRequested = true;
      paint();
    },
    onRerun: () => executeControls(state, container, root),
  };
  // Si el analista se fue, la corrida termina y se guarda en su cliente sin
  // dibujar nada: la pantalla que hay ahora puede ser la de otro.
  const paint = () => { if (!leftScreen(state)) renderRunScreen(container, state, ui, root); };

  // Mientras corre, las flechas ← → no cambian de paso: el wizard se movería
  // abajo de la corrida. Se vuelven a enganchar en el próximo render().
  state._navController?.abort();

  const t0 = performance.now();
  paint();

  try {
    ui.thresholdPct = (await getConfig('semaforoThresholdPct')) ?? DEFAULT_SEMAFORO_THRESHOLD_PCT;
    const thresholdPct = ui.thresholdPct;

    // El monto de diferencia del cliente, resuelto UNA vez por corrida (D-069).
    // Los 19 controles miden con éste, salvo los que declaran el suyo en el
    // registry. Viaja con el run para que reabrir esta corrida mañana muestre
    // los mismos números aunque el monto del cliente haya cambiado.
    const clientTolerance = resolveClientTolerance(state.client);

    // ── Preparación · configs y archivos de la corrida ───────────────────────
    // Si al cliente lo borraron desde otra pestaña, se corta antes de guardar nada.
    await assertClientExists(state.client.code);

    // Las preferencias del usuario (mapeos de columnas) se guardan siempre,
    // sean borrador o quick — son configuración que el usuario reusa.
    // Se guarda lo que declaró algún control seleccionado, salvo lo `readOnly`
    // (la agrupación de conceptos vista desde Rend vs Asiento, y las dos de
    // Variaciones, que guarda su propio panel al confirmar).
    for (const cfg of selectedConfigs(state, { soloEditables: true })) {
      // Un dato de la corrida (el tipo de cambio del GTN de GSMA) no se guarda:
      // precargado el mes siguiente sería un dato viejo con cara de nuevo.
      if (cfg.perRun) continue;
      // Volver a una corrida vieja no pisa la columna que se corrigió después: lo que se toque ahí ya se guarda al tocarlo.
      if (cfg.stateKey === 'tabExtraConfig' && state.columnasDeLaCorrida) continue;
      const value = loQueAlguienEligio(state, cfg.stateKey);
      if (valeGuardar(value)) {
        await saveControlConfig(state.client.code, cfg.key, { params: value });
      }
    }

    // Los avisos que el analista pasó por alto ("avisa, no traba", D-036)
    // viajan CON el run (aditivo 2): se arman con lo que había en pantalla al
    // ejecutar, que es la única oportunidad de verlos completos — los de las
    // columnas del Paso 2 no quedan en el mapeo que se guarda de cada archivo.
    // La corrida rápida no se guarda, pero los muestra igual en su pantalla.
    const runWarnings = [
      ...(usesTab(input) ? await tabOriginNotices(input) : []),
      ...[mesDeLosArchivos(input).distintos].filter(Boolean),
      ...avisoDeAusentes(input),
      ...collectRunWarnings(runWarningSources(input)),
    ];
    state.lastRunWarnings = runWarnings;

    // La corrida se guarda recién al final y entera (corrida, archivos y
    // resultados juntos): si algo falla o se cierra la pestaña a mitad de camino,
    // no queda una corrida vacía en el historial tapando la anterior.
    const saveRun = async ({ notes, results }) => {
      askPersistentStorage();   // sin esperarlo: en algún navegador pregunta, y no tiene que frenar el guardado
      return saveCompleteControlRun({
        clientCode: input.client.code, period: input.period, selectedControls: input.selectedControls,
        notes, warnings: runWarnings, diffTolerance: clientTolerance,
        files: runFilesToSave(input), results,
      });
    };

    // ── Los controles, uno por uno ───────────────────────────────────────────
    const runResults = {};
    // Lo que el liquidador ya aceptó en otra corrida vale para ésta: la tarjeta tiene que salir del color que después
    // muestran los resultados. Es sólo para mostrar: se guarda lo que calculó el control.
    const aceptados = heredarAceptados(await getControlRuns(input.client.code), { period: input.period });
    const paraMostrar = {};
    ui.phase = 'running';
    paint();
    await yieldToPaint();

    for (const u of units) {
      if (ui.cancelRequested) break;

      const controlId = u.id;
      const ctrl      = u.ctrl;

      u.status = 'running';
      paint();
      await yieldToPaint();
      const tCtrl = performance.now();

      // Un control que se rompe no corta la corrida: queda «Sin controlar» con su
      // nombre y los demás siguen. El resumen va adentro porque también es del
      // control: sale del MISMO cálculo que ordena la cascada de resultados
      // (computeSemaforoStatus sobre la unidad declarada), no de `summary.status`,
      // que marca amarillo con una sola diferencia.
      try {
        runResults[controlId] = await runOneControl(ctrl, input, clientTolerance);
        paraMostrar[controlId] = conAceptados(controlId, runResults[controlId], aceptados);
        u.summary = summarizeWithTolerance(ctrl, paraMostrar[controlId]);
      } catch (err) {
        logWithoutData(`El control ${controlId} se rompió al correr`, err);
        runResults[controlId] = { error: BROKEN_CONTROL_TEXT, roto: true };
        paraMostrar[controlId] = runResults[controlId];
        u.summary = safeSummarize(ctrl, runResults[controlId]);
      }
      u.results = paraMostrar[controlId];
      u.tier = semaforoTierOf(u.summary, thresholdPct);
      u.ms     = performance.now() - tCtrl;
      u.status = 'done';
      paint();
    }

    // ── Cancelada: lo que ya se calculó no se guarda ─────────────────────────
    // La corrida queda con sus archivos pero sin resultados, y lo dice
    // en sus notas: media corrida guardada como si fuera una corrida es la clase
    // de número que después nadie revisa.
    if (ui.cancelRequested) {
      if (!quickRun) {
        const nota = 'Corrida cancelada por el analista — sin resultados guardados.';
        await saveRun({ notes: state.notes ? `${state.notes} · ${nota}` : nota, results: [] });
      }
      ui.phase = 'cancelled';
      ui.elapsedMs = performance.now() - t0;
      paint();
      return;
    }

    // ── Guardado de resultados ───────────────────────────────────────────────
    let runId = null;
    if (!quickRun) {
      runId = await saveRun({
        notes: state.notes,
        results: units
          .filter(u => runResults[u.id] !== undefined)
          .map(u => ({ controlId: u.id, results: runResults[u.id] })),
      });
      elegirMes(input.period);   // al volver al inicio se ve el mes que se corrió
    }
    const ranAt = new Date();

    // Errores primero: el orden de la cascada de resultados y el de las tarjetas
    // de la corrida terminada salen de la misma lista.
    const tierOrder = units
      .slice()
      .sort((a, b) => EXEC_TIER_RANK[a.tier] - EXEC_TIER_RANK[b.tier])
      .map(u => u.id);

    // La corrida no navega sola: termina en la runbar ("Corrida completa en X s")
    // y el analista entra a los resultados cuando quiere — el resumen de la
    // corrida es la última pantalla donde se lee qué tardó y qué salió en rojo.
    if (runId != null) marcarCorridos(archivosCargados(input));
    ui.phase     = 'done';
    ui.elapsedMs = performance.now() - t0;
    ui.onSeeResults = () => {
      if (runId != null) {
        saveRunSession({
          clientId: state.clientId, runId,
          selectedControls: input.selectedControls, controlFiles: input.controlFiles,
          // Sin la caché, el Tabulado ya cumplió su tiempo en memoria: no se lo revive.
          tab: _tabSessionCache ? input.tab : null,
          period: input.period, notes: input.notes,
          columnas: { tabExtraConfig: { ...input.tabExtraConfig }, tabReconocidasSolas: [...(input.tabReconocidasSolas || [])], variacionesMap: input.variacionesMap },
        });
        window.location.hash = `#/control-results/${runId}`;
        return;
      }
      // Ejecución rápida: no hay run persistido para navegar, así que mostramos
      // los resultados inline (cascada errores-primero) bajo la cabecera 1C — el
      // popover "Detalles del run" avisa que no se guardó.
      state.lastRunId              = runId;
      state.lastRunResults         = paraMostrar;
      state.lastRunAt              = ranAt;
      state.lastRunIsDefinitive    = false;
      state.lastRunTierOrder       = tierOrder;
      state.lastRunTierByControlId = Object.fromEntries(units.map(u => [u.id, u.tier]));
      render(root, state);
    };
    paint();

  } catch (err) {
    logWithoutData('La corrida no se pudo guardar', err);
    ui.phase        = 'error';
    ui.elapsedMs    = performance.now() - t0;
    ui.errorMessage = saveErrorMessage(err);
    paint();
    // Si ya está en otra pantalla, igual tiene que enterarse de que no se guardó.
    if (leftScreen(state)) {
      showToast(`Corrida de ${state.client.name}: ${ui.errorMessage}`, 'danger', 0);
    }
  }
}

// Lo que lee el analista cuando un control se rompe. El nombre del control lo pone
// cada pantalla; el detalle técnico va a la consola.
const BROKEN_CONTROL_TEXT = 'No se pudo ejecutar: algo de los archivos o de la configuración hizo fallar el cálculo, '
  + 'así que no se comparó nada. Revisá los archivos y las columnas de este control y volvé a correrlo; si sigue pasando, avisá.';

/**
 * Deja en la consola dónde falló, sin el mensaje del error: el mensaje puede
 * traer el valor que lo provocó, y ese valor puede ser un nombre o un sueldo.
 */
function logWithoutData(what, err) {
  const where = String(err?.stack || '').split('\n').filter(l => /^\s*at |@(https?|file):/.test(l)).join('\n');
  console.error(`[controlsWizard] ${what} (${err?.name || 'Error'})\n${where}`);
}

/** Los archivos de la corrida, como se guardan. El que comparten dos controles va una sola vez. Exportada para `tests/legajosCruzados.test.js`. */
export function runFilesToSave(state) {
  const used = [];
  // Dos controles pueden haber usado dos archivos del mismo tipo, y hasta con el mismo nombre: el de antes y el corregido.
  const mismasFilas = (a, b) => a === b || (a?.length === b?.length && JSON.stringify(a) === JSON.stringify(b));
  const push = (fileType, f) => {
    if (!f || used.some(u => u.fileType === fileType && u.fileName === f.fileName && mismasFilas(u.parsedRows, f.parsedRows))) return;
    used.push({ fileType, fileName: f.fileName, parsedRows: f.parsedRows, parseMetadata: f.parseMetadata, mapping: f.mapping });
  };
  if (usesTab(state)) push('tab_control', state.tab);
  for (const id of state.selectedControls) {
    for (const f of (CONTROL_REGISTRY[id]?.additionalFiles || [])) push(f.fileType, state.controlFiles[id]?.[f.key]);
  }
  return used;
}

// ── Pantalla de la corrida ────────────────────────────────────────────────────

/**
 * Los archivos con los que se está corriendo, sin repetir: el mismo Tabulado lo
 * usan todos los controles y un reporte puede estar compartido entre dos.
 */
export function runFilesUsed(state) {
  const files = [];
  const push = (label, fileData) => {
    if (!fileData?.fileName) return;
    if (files.some(f => f.fileName === fileData.fileName)) return;
    files.push({
      label,
      fileName: fileData.fileName,
      rows: fileData.parseMetadata?.totalRows ?? null,
    });
  };

  if (usesTab(state)) push('Tabulado', state.tab);
  for (const id of state.selectedControls) {
    const ctrl = CONTROL_REGISTRY[id];
    if (!ctrl) continue;
    for (const f of ctrl.additionalFiles) push(f.label, state.controlFiles[id]?.[f.key]);
  }
  return files;
}

/**
 * Los archivos de la corrida, con lo que `collectRunWarnings` necesita mirar:
 * si la sigla del nombre no coincidía y qué columna quedó mapeada a cada clave.
 */
export function runWarningSources(state) {
  const files = [];
  // Los conceptos de Variaciones se eligen en su propio panel, uno por archivo: no están en el mapeo.
  const conceptos = lado => (hayVariaciones(state.selectedControls)
    ? Object.values(aColumnasDelControl(state.variacionesMap?.[lado])).filter(Boolean) : []);
  const push = (fileType, fileData, amountColumns = []) => {
    if (!fileData) return;
    files.push({
      fileType:      fileType || fileData.fileType,
      fileName:      fileData.fileName ?? null,
      siglaMismatch: fileData.siglaMismatch === true,
      deLaApp:       fileData.deLaApp ?? null,
      readerWarnings: fileData.parseMetadata?.warnings,
      parsedRows:    fileData.parsedRows,
      mapping:       fileData.mapping,
      amountColumns,
    });
  };

  const tab = usesTab(state) ? state.tab : null;
  push('tab_control', tab, conceptos('actual'));
  for (const id of state.selectedControls) {
    const ctrl = CONTROL_REGISTRY[id];
    if (!ctrl) continue;
    for (const f of ctrl.additionalFiles) {
      push(f.fileType, state.controlFiles[id]?.[f.key], VARIACIONES_IDS.includes(id) ? conceptos('anterior') : []);
    }
  }

  // Las columnas que se eligen en el Paso 2 (SUELDO, GTOS_PERSONALES, los 18
  // conceptos de NR…) no están en `tab.mapping`: viajan aparte en
  // `tabExtraConfig`, y por eso su aviso es justamente el que la pantalla de
  // resultados no puede recalcular después. Entran acá como un mapeo más sobre
  // las mismas filas del Tabulado.
  if (tab?.parsedRows && state.tabExtraConfig) {
    files.push({
      fileType:   'tab_control',
      parsedRows: tab.parsedRows,
      mapping:    columnasDelTabulado(state.tabExtraConfig),
    });
  }

  return files;
}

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

function formatSeconds(ms) {
  // Un control chico corre en milisegundos y "0,0 s" se lee como si no hubiera
  // corrido. Se dice que fue menos de una décima, que es lo que pasó.
  if (ms < 100) return 'menos de 0,1 s';
  return `${(ms / 1000).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
}

/** Lo que la tarjeta de un control terminado dice del resultado, en una pill. */
function runCardBadge(u) {
  // Sin controlar (D-118): no corrió o no comparó a nadie. Gris, no rojo, y nunca "sin diferencias".
  if (u.tier === 'unchecked') return { tone: 'neutral', text: 'sin controlar' };
  if (!u.summary || u.summary.unitsTotal == null) return null;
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

/** Lo que no cambia mientras corre: título, barra, una tarjeta por control y el costado. */
function armazonDeCorridaHtml(state, ui) {
  const total = ui.units.length;
  return `
    <h3 class="wizard-step-title" id="js-run-title" aria-live="polite"></h3>
    <p class="text-muted" id="js-run-nota" style="margin:0 0 var(--sp-4);font-size:var(--text-sm);"></p>
    <div class="wizard-onepane">
      <div class="wizard-onepane__main">
        <div id="js-run-bar"></div>
        <div class="exec-progress"
             role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="0"
             aria-label="Controles terminados">
          <div class="exec-progress__fill" style="width:0%;"></div>
        </div>
        <div class="run-cards">
          ${ui.units.map(u => `<div class="run-item" data-unidad="${esc(u.id)}"><div data-tarjeta></div><div class="run-item__detalle" hidden></div></div>`).join('')}
        </div>
      </div>
      <div class="wizard-onepane__side">
        <div>
          <span class="wizard-section-label">Esta corrida</span>
          <p class="run-side__line">${esc(state.client.name)} · ${esc(periodToLabel(state.period))}</p>
          <p class="run-side__line run-side__line--muted">
            ${total} control${total === 1 ? '' : 'es'} · ${ui.filesUsed.length} archivo${ui.filesUsed.length === 1 ? '' : 's'}
          </p>
        </div>
        <div>
          <span class="wizard-section-label">Archivos usados</span>
          ${ui.filesUsed.length
            ? ui.filesUsed.map(f => `
                <p class="run-side__line" title="${esc(f.fileName)}">
                  ${esc(f.label)}${f.rows != null ? ` · ${f.rows.toLocaleString('es-AR')} filas` : ''}
                </p>`).join('')
            : '<p class="run-side__line run-side__line--muted">Estos controles no piden archivos.</p>'}
        </div>
        ${thresholdsSectionHtml(state, { editable: false })}
      </div>
    </div>
  `;
}

/** Abre o cierra el resultado de un control que ya terminó, debajo de su tarjeta. Se dibuja la primera vez que se abre. */
function abrirEnLaCorrida(lista, u) {
  const item = lista.querySelector(`[data-unidad="${u.id}"]`);
  const host = item.querySelector('.run-item__detalle');
  u.abierto = !u.abierto;
  host.hidden = !u.abierto;
  if (u.abierto && !host.childElementCount) safeRenderResults(u.ctrl, u.results, host);
  const btn = item.querySelector('[data-abrir]');
  btn.setAttribute('aria-expanded', String(u.abierto));
  btn.textContent = u.abierto ? 'Cerrar' : 'Abrir';
}

function renderRunScreen(container, state, ui, root) {
  const total    = ui.units.length;
  const doneList = ui.units.filter(u => u.status === 'done');
  const done     = doneList.length;
  const terminada = ui.phase === 'done' || ui.phase === 'cancelled' || ui.phase === 'error';

  // Errores primero cuando terminó; mientras corre, el orden de ejecución (que
  // es el que el analista está mirando avanzar).
  const cards = terminada
    ? ui.units.slice().sort((a, b) => EXEC_TIER_RANK[a.tier ?? 'info'] - EXEC_TIER_RANK[b.tier ?? 'info'])
    : ui.units;

  const titulo = ui.phase === 'cancelled' ? 'Corrida cancelada'
    : ui.phase === 'error' ? 'La corrida se cortó por un error'
    : ui.phase === 'done'  ? 'Listo'
    : done === 0 ? 'Ejecutando los controles…'
    : done < total ? `Van ${done} de ${total} controles. Ya podés abrir ${done === 1 ? 'el que terminó' : 'los que terminaron'}.`
    : 'Guardando la corrida…';

  // El armazón se dibuja una vez y después se tocan sólo las partes que cambian: si se rehiciera con cada control que
  // termina, el resultado que el analista tiene abierto perdería dónde iba leyendo.
  if (ui.armazon !== container.firstElementChild) {
    container.innerHTML = `<div>${armazonDeCorridaHtml(state, ui)}</div>`;
    ui.armazon = container.firstElementChild;
  }
  const pintar = (sel, html) => { const el = container.querySelector(sel); if (el.innerHTML !== html) el.innerHTML = html; };
  pintar('#js-run-title', esc(titulo));
  pintar('#js-run-nota', terminada
    ? 'Todo corrió en tu navegador, los datos de los empleados no salieron de acá.'
    : 'Todo corre en tu navegador, no cierres la pestaña hasta que termine.');

  const barra = container.querySelector('.exec-progress');
  barra.classList.toggle('exec-progress--indeterminate', !terminada && done === 0);
  barra.setAttribute('aria-valuenow', String(done));
  barra.firstElementChild.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;

  const lista = container.querySelector('.run-cards');
  for (const u of ui.units) {
    const item = lista.querySelector(`[data-unidad="${u.id}"]`);
    const html = runCardHtml(u, ui);
    if (u.html !== html) { item.querySelector('[data-tarjeta]').innerHTML = html; u.html = html; }
  }
  // Con un resultado abierto no se reordena: se movería lo que se está leyendo.
  if (terminada && !ui.units.some(u => u.abierto)) cards.forEach(u => lista.appendChild(lista.querySelector(`[data-unidad="${u.id}"]`)));
  lista.querySelectorAll('[data-abrir]:not([data-listo])').forEach(btn => {
    btn.dataset.listo = '1';
    btn.addEventListener('click', () => abrirEnLaCorrida(lista, ui.units.find(u => u.id === btn.dataset.abrir)));
  });


  // El "← Anterior" del pie se va mientras dura la corrida: el paso no puede
  // cambiar abajo de un control que está corriendo. Vuelve solo en el próximo
  // render() (al volver a los archivos o al salir a resultados).
  const nav = root?.querySelector('#js-wizard-nav');
  if (nav) nav.style.display = 'none';

  renderRunBar(container.querySelector('#js-run-bar'), state, ui, root, { done, total });
  syncRunHeader(state, ui, { done, total });
}

function runCardHtml(u, ui) {
  if (u.status === 'done') {
    const badge  = runCardBadge(u);
    const nombre   = runUnitPlural(u.summary?.unit);
    const sinControlar = u.tier === 'unchecked';
    const cruzados = !sinControlar && u.summary?.unitsTotal != null
      ? `${u.summary.unitsTotal.toLocaleString('es-AR')} ${nombre || 'unidades'} `
        + `cruzad${RUN_UNITS[u.summary?.unit]?.fem || !nombre ? 'a' : 'o'}s · `
      : '';
    return `
      <div class="run-card run-card--done${sinControlar ? ' run-card--unchecked' : ''}">
        <span class="run-card__mark" aria-hidden="true">${sinControlar ? '◌' : '✓'}</span>
        <div class="run-card__body">
          <div class="run-card__title">${esc(u.label)}</div>
          <span class="run-card__meta">${u.summary?.broken ? esc(BROKEN_CONTROL_TEXT) : `${esc(cruzados)}terminado en ${esc(formatSeconds(u.ms ?? 0))}`}</span>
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

/**
 * La runbar del final: cuánto tardó, cómo salió (rojo primero) y la salida a
 * los resultados. Mientras la corrida avanza no hay runbar.
 */
function renderRunBar(el, state, ui, root, { done, total }) {
  if (!el) return;
  if (ui.phase !== 'done' && ui.phase !== 'cancelled' && ui.phase !== 'error') {
    el.innerHTML = '';
    return;
  }

  const volver = () => { state.step = 1; render(root, state); };

  if (ui.phase === 'error') {
    el.innerHTML = `
      <div class="runbar runbar--error">
        <span class="runbar__mark runbar__mark--error" aria-hidden="true">!</span>
        <div class="runbar__body">
          <div class="runbar__title">La corrida se cortó por un error</div>
          <span class="runbar__meta runbar__meta--error">${esc(ui.errorMessage || 'Error desconocido')}</span>
        </div>
        <div class="runbar__actions">
          <button type="button" class="btn btn--secondary btn--sm" id="js-run-back">← Volver a los archivos</button>
        </div>
      </div>`;
    el.querySelector('#js-run-back').addEventListener('click', volver);
    return;
  }

  if (ui.phase === 'cancelled') {
    el.innerHTML = `
      <div class="runbar runbar--warn">
        <span class="runbar__mark runbar__mark--warn" aria-hidden="true">⏹</span>
        <div class="runbar__body">
          <div class="runbar__title">Corrida cancelada a los ${esc(formatSeconds(ui.elapsedMs ?? 0))}</div>
          <span class="runbar__meta">
            ${done} de ${total} control${total === 1 ? '' : 'es'} habían terminado — no se guardó ningún resultado.
          </span>
        </div>
        <div class="runbar__actions">
          <button type="button" class="btn btn--secondary btn--sm" id="js-run-back">← Volver a los archivos</button>
          <button type="button" class="btn btn--primary btn--sm" id="js-run-rerun">↺ Ejecutar controles de nuevo</button>
        </div>
      </div>`;
    el.querySelector('#js-run-back').addEventListener('click', volver);
    el.querySelector('#js-run-rerun').addEventListener('click', () => ui.onRerun?.());
    return;
  }

  // Terminada: el veredicto en una línea, con lo rojo adelante.
  const conteos = ['error', 'unchecked', 'warn', 'ok'].map(t => ({
    t, n: ui.units.filter(u => u.tier === t).length,
  })).filter(x => x.n > 0);
  const soloReportes = ui.units.every(u => u.tier === 'info');
  const partes = conteos.map(({ t, n }) => {
    const color = t === 'error' ? 'rojo' : t === 'warn' ? 'amarillo' : 'verde';
    const txt = t === 'unchecked'
      ? `${n} control${n === 1 ? '' : 'es'} sin controlar`
      : `${n} control${n === 1 ? '' : 'es'} en ${color}`;
    return t === 'error'
      ? `<strong class="runbar__meta--error">${esc(txt)}</strong>`
      : esc(txt);
  });
  const nInfo = ui.units.filter(u => u.tier === 'info').length;
  if (nInfo > 0 && !soloReportes) partes.push(esc(`${nInfo} de generación de reporte`));

  el.innerHTML = `
    <div class="runbar runbar--ok">
      <span class="runbar__mark runbar__mark--ok" aria-hidden="true">✓</span>
      <div class="runbar__body">
        <div class="runbar__title">Corrida completa en ${esc(formatSeconds(ui.elapsedMs ?? 0))}</div>
        <span class="runbar__meta">
          ${soloReportes
            ? 'Esta corrida sólo incluye controles de generación de reporte.'
            : partes.join(' · ')}
        </span>
      </div>
      <div class="runbar__actions">
        <button type="button" class="btn btn--secondary btn--sm" id="js-run-rerun">↺ Ejecutar controles de nuevo</button>
        <button type="button" class="btn btn--secondary btn--sm" id="js-run-results">Ver resultados →</button>
      </div>
    </div>`;
  el.querySelector('#js-run-results').addEventListener('click', () => ui.onSeeResults?.());
  el.querySelector('#js-run-rerun').addEventListener('click', () => ui.onRerun?.());
}

/**
 * La barra superior durante la corrida: los pasos, en qué control va y una sola
 * acción — "Cancelar" mientras corre, "Ver resultados →" cuando terminó. Sin
 * "volver": el paso no puede cambiar abajo de una corrida en curso.
 */
function syncRunHeader(state, ui, { done, total }) {
  const corriendo = ui.phase === 'prep' || ui.phase === 'running';
  const hintTexto = ui.cancelRequested && corriendo
    ? 'Cancelando al terminar el control en curso…'
    : corriendo
      ? (ui.phase === 'prep'
          ? 'Preparando la corrida…'
          : `Corriendo ${Math.min(done + 1, total)} de ${total}…`)
      : '';

  setHeader({
    back: corriendo ? null : { label: '← Inicio', href: '#/' },
    context: state.client?.name
      ? { name: state.client.name, meta: state.period ? periodToLabel(state.period) : '' }
      : null,
    steps: { labels: WIZARD_STEP_LABELS, current: 2 },
    hint: hintTexto ? { text: hintTexto } : null,
    primary: corriendo
      ? {
          id: 'js-run-cancel',
          label: 'Cancelar',
          variant: 'secondary',
          disabled: ui.cancelRequested,
          onClick: ui.onCancel,
        }
      : ui.phase === 'done'
        ? { id: 'js-run-results-header', label: 'Ver resultados →', onClick: () => ui.onSeeResults?.() }
        : null,
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// ── Cuántos EMPLEADOS trae el Tabulado cargado ───────────────────────────────
// No es `parseMetadata.totalRows`: eso son filas, y el Tabulado trae una fila
// por liquidación, así que el legajo con la mensual y la baja del mismo mes se
// contaba dos veces. Los textos del wizard y el KPI "Legajos cruzados" del hero
// tienen que dar el MISMO número para el mismo archivo.
//
// El resultado se cachea por objeto `tab` en un WeakMap y no dentro del propio
// objeto, porque `state.tab` se guarda tal cual en la base (`saveControlRunFile`)
// y no queremos sumarle campos calculados. El botón se re-renderiza con cada
// cambio de selección y el Tabulado puede traer miles de filas.
const tabLegajosCache = new WeakMap();

function tabEmpleadosCount(state) {
  if (!state.tab || !usesTab(state)) return null;
  const keyFn = makeLegajoKey(state.client?.legajoKeyMode || DEFAULT_LEGAJO_KEY_MODE);
  const legajosDe = (tab) => {
    if (!tabLegajosCache.has(tab)) tabLegajosCache.set(tab, uniqueLegajos(tab.parsedRows, tab.mapping?.empleadoColumn, { keyFn }));
    return tabLegajosCache.get(tab);
  };
  const deOtrasEmpresas = tabuladosDelMes(state.selectedControls.flatMap(id => Object.values(state.controlFiles?.[id] || {})));
  const n = new Set([state.tab, ...deOtrasEmpresas].flatMap(legajosDe)).size;
  // Sin filas o sin columna de empleado mapeada no hay empleados que contar:
  // devolvemos null y el texto omite el número en vez de afirmar "0 legajos".
  return n > 0 ? n : null;
}

// El botón de ejecutar dice exactamente qué va a pasar (cuántos controles,
// sobre cuántos legajos) — se recalcula en vivo según la selección.
export function executeCtaLabel(state) {
  const n = state.selectedControls.length;
  const nCtrlTxt = `${n} control${n === 1 ? '' : 'es'}`;
  const totalLegajos = tabEmpleadosCount(state);
  return totalLegajos
    ? `▶ Ejecutar ${nCtrlTxt} sobre ${totalLegajos.toLocaleString('es-AR')} legajos`
    : `▶ Ejecutar ${nCtrlTxt}`;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function infoBubble(label, contentHtml, { mb = 3 } = {}) {
  return `
    <details style="margin-bottom:var(--sp-${mb});">
      <summary style="
        cursor:pointer;list-style:none;display:inline-flex;align-items:center;gap:var(--sp-2);
        padding:var(--sp-1) var(--sp-3);font-size:var(--text-sm);font-weight:var(--fw-semibold);
        color:var(--accion);background:var(--color-surface);
        border:1px solid var(--color-border);border-radius:var(--radius-full);
        user-select:none;transition:background var(--transition);
      ">
        <span style="
          display:inline-flex;align-items:center;justify-content:center;
          width:18px;height:18px;border-radius:50%;
          background:var(--accion);color:var(--accion-tx);
          font-size:var(--text-xs);font-weight:var(--fw-bold);
        ">i</span>
        ${esc(label)}
      </summary>
      <div style="
        margin-top:var(--sp-2);padding:var(--sp-4);
        background:var(--color-surface);
        border:1px solid var(--color-border);border-radius:var(--radius-md);
        box-shadow:var(--shadow-md);font-size:var(--text-sm);
        color:var(--color-text);
      ">
        ${contentHtml}
      </div>
    </details>
  `;
}
