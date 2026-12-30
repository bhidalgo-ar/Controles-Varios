// controlsResults.js — La pantalla de resultados de una corrida.
//
// Es una sola, sin solapas (D-235): arriba si se puede liberar, abajo la lista, por control o por legajo. Eso lo dibuja
// js/ui/tablero.js. Acá se lee la corrida, se arma lo que cada parte necesita y se pone lo que el tablero no dibuja: la planilla de
// cada control, el modo revisión, los avisos de los archivos y lo que cambió desde la corrida anterior.
//
// El cliente, el período y «Exportar» viven en la barra superior (js/ui/resultsHeader.js). El color de cada control sale de
// `semaforoTierOf` (js/controls/semaforo.js): acá se ordena, no se decide. Ver D-057.

import { controlCardText } from './controlCardText.js';
import { originNoticesHtml } from './tabOrigin.js';
import {
  getControlRun, updateControlRun, getClientByCode, getControlRunResults, getControlRunFiles, getControlRuns, getConfig,
  getControlConfig, saveControlConfig, deleteControlRun, updateRunDecisions, updateRunAceptados,
} from '../db.js';
import { PARAMETROS_CONFIG_ID } from '../controls/meta4Parametros.js';
import { CONTROL_REGISTRY } from '../controls/registry.js';
import { semaforoTierOf, DEFAULT_SEMAFORO_THRESHOLD_PCT } from '../controls/semaforo.js';
import { fijarClienteDelExcel } from '../exports/membrete.js';
import { safeSummarize, safeRenderResults } from '../controls/safeSummarize.js';
import { latestResultByControl, missingControls, withMissingControls } from '../controls/runCompleteness.js';
import { makeLegajoKey }       from '../utils/legajo.js';
import { fechaYHora, periodToLabel } from '../utils/dates.js';
import { showToast, showConfirm } from './toast.js';
import { renderHelpPopover, CONTROL_HELP } from './helpPopover.js';
import { mountResultsHeader } from './resultsHeader.js';
import { buildRunExportItems, EXPORT_PRIVACY_NOTE } from './runExport.js';
import { columnWarningsOf } from './runWarnings.js';
import { fileTypeLabel } from './fileTypes.js';
import { getRunSession } from './runSession.js';
import { leerBarra, ponerBarra, recordarVista, vistaRecordada } from './vistaRecordada.js';
import { pedirCorrerDeNuevo } from './paqueteSession.js';
import { icon } from './icons.js';
import { formaDeVer } from '../controls/formaDeVer.js';
import { motivosDe } from '../controls/motivos.js';
import { vistaPropiaDe } from './vistasPropias.js';
import { nominaDelControl } from '../controls/nomina.js';
import { textoParaPegar } from './resumenParaPegar.js';
import { analisisHtml } from './analisisDelControl.js';
import { groupSummariesByUnit, veredictoDe } from './veredicto.js';
import { UNIT_NAMES, unitNames, fmtInt } from './unidades.js';
import { renderMotivosPanel, resumenDeMotivos } from './motivosPanel.js';
import { matrizDeLegajos } from './legajosPorControl.js';
import { compararCorridas, corridasAnteriores, corteDeCorrida } from '../controls/compararCorridas.js';
import { renderDesdeLaAnterior } from './desdeLaAnterior.js';
import { colaDeRevision, avance, filasDeDecisiones, nombreDeClave, decisionesPrevias } from '../controls/decisiones.js';
import { montarModoRevision, cerrarModoRevision, textoDelBoton } from './modoRevision.js';
import { avisosAceptables, conMarcas } from '../controls/aceptados.js';
import { montarAvisosAceptables, enfocarAviso } from './avisosAceptados.js';
import { mensajeError } from '../utils/mensajeError.js';
import { montarTablero } from './tablero.js';
import { GUIDE_CONTENT } from '../guide/content.js';

// 'unchecked' = "Sin controlar" (D-118): el control no corrió o no pudo comparar a nadie. No es rojo ni aprobado.
const TIER_RANK = { error: 0, unchecked: 1, warn: 2, ok: 3, info: 4 };
const TIER_DOT = { error: 'error', unchecked: 'unchecked', warn: 'warn', ok: 'ok', info: 'neutral' };

/**
 * @param {object|null} [volver]  cómo estaba la pantalla cuando se aceptó un aviso: se vuelve a armar entera, porque el
 *   color cambia en el tablero, la barra y el detalle, y queda donde estaba.
 */
export async function renderControlsResults(root, runId, volver = null) {
  const run = await getControlRun(Number(runId));
  if (!run) {
    root.innerHTML = `
      <div class="page-content">
        <div class="alert alert--danger">
          No se encontró la corrida ${Number(runId)}: puede que se haya borrado o que esté guardada en otro navegador. <a class="btn btn--secondary btn--sm" href="#/">Volver al inicio</a>
        </div>
      </div>
    `;
    return;
  }

  const [client, resultsRows, runFiles, thresholdPctCfg] = await Promise.all([
    getClientByCode(run.clientCode),
    getControlRunResults(runId),
    getControlRunFiles(runId),
    getConfig('semaforoThresholdPct'),
  ]);
  const thresholdPct = thresholdPctCfg ?? DEFAULT_SEMAFORO_THRESHOLD_PCT;

  const periodLabel = periodToLabel(run.period);
  const createdAt   = fechaYHora(run.createdAt);
  // Una corrida del paquete Meta4 vuelve a la pantalla del paquete (con la carpeta y los archivos del
  // período puestos, si la pestaña sigue abierta), no al asistente de controles sueltos, que no los tiene.
  const esPaquete = !!(client && (run.selectedControls || []).some(id => CONTROL_REGISTRY[id]?.paquete));
  // Si la configuración de esta corrida sigue en memoria, volver lleva al Paso 2
  // con los mismos archivos (runSession.js); si no, al inicio del wizard.
  const puedeRetomar = !esPaquete && !!(client && getRunSession(client.id, runId));
  const configHref   = esPaquete ? `#/${/^Paquete de Axton/.test(run.notes || '') ? 'paquete-axton' : 'paquete-meta4'}/${client.id}`
    : puedeRetomar ? `#/controls/${client.id}/run/${Number(runId)}` : `#/controls/${client?.id ?? ''}`;
  const backTarget   = esPaquete
    ? { label: '← Volver al paquete', href: configHref }
    : puedeRetomar
      ? { label: '← Volver a la configuración', href: configHref }
      : { label: '← Volver a los controles', href: configHref };

  root.innerHTML = `
    <div class="page-content" id="js-results-page">
      <div id="js-resultados" class="results-column"></div>
    </div>
  `;

  const pageEl = root.querySelector('#js-results-page');
  const resultadosEl = root.querySelector('#js-resultados');

  // La barra superior la escribe esta pantalla entera al montar (setHeader
  // define la barra completa en cada llamada): el toggle Borrador/Definitivo
  // la vuelve a escribir, no re-renderiza el contenido.
  let isDefinitive = run.isDefinitive === true;
  // El modo revisión: una decisión por motivo y una por cada legajo suelto. Se guardan con la corrida.
  let cola = [];
  let decisiones = run.decisiones || [];
  // Lo respondido se ve en el modo revisión, en la lista y en la planilla de cada control: al cambiar en un lado, se actualizan los otros (D-221).
  const alResponder = new Set();
  const forma = formaDeVer(client);
  const notasSinResponder = volver?.notasSinResponder ?? new Map();
  const notasSinAceptar = volver?.notasSinAceptar ?? new Map();
  fijarClienteDelExcel(client?.name);

  function mountHeader(tier, exportItems) {
    if (!root.isConnected) return;   // se fue mientras cargaba: la barra ya es de otra pantalla
    lastHeaderArgs = [tier, exportItems];
    mountResultsHeader({
      tier, cliente: client?.name ?? 'Cliente', periodo: periodLabel, back: backTarget,
      mountHelp: (el) => renderHelpPopover(el, CONTROL_HELP),
      exportItems,
      exportNote: exportItems?.length ? EXPORT_PRIVACY_NOTE : null,
      run: {
        createdAtLabel: createdAt,
        periodNote: run.notes || null,
        isQuickRun: false,
        isDefinitive,
        // Los que quedaron registrados AL EJECUTAR (aditivo 2). Un run guardado
        // antes de que el campo existiera no los trae y la sección sale vacía.
        warnings: run.warnings || [],
        onToggleDefinitive: () => toggleDefinitive(tier, exportItems),
        onDelete: borrarCorrida,
        onReconfigure: () => { window.location.hash = configHref; },
        onRerun:       () => {
          if (esPaquete) pedirCorrerDeNuevo(client.id, runId);   // si el paquete ya no está en memoria, sólo abre la pantalla
          window.location.hash = esPaquete ? configHref : `#/controls/${client?.id ?? ''}`;
        },
      },
    });
  }

  // Marcar como revisada está en dos lugares —«Detalles de la corrida» y arriba de la lista— y es una sola función: con dos, una
  // se olvidaba de repintar.
  let lastHeaderArgs = null, montarRevision = null;
  async function toggleDefinitive(tier, exportItems) {
    const newValue = !isDefinitive;
    // Sólo se pregunta a quien usó el modo revisión: no usarlo no es dejar algo pendiente.
    const faltan = newValue && (decisiones.length || [...notasSinResponder.values()].some(n => n.trim())) ? avance(cola, decisiones).pendientes : 0;
    if (faltan && !await showConfirm(
      `${faltan === 1 ? 'Queda 1 decisión' : `Quedan ${fmtInt(faltan)} decisiones`} sin resolver en el modo revisión. ¿Marcar la corrida como revisada igual?`,
      { confirmLabel: 'Marcar como revisada' })) return;
    try {
      if (!await updateControlRun(run.id, { isDefinitive: newValue })) {
        showToast('Esta corrida ya no está guardada: se borró, seguramente desde otra pestaña. No se marcó nada.', 'warning');
        return;
      }
      isDefinitive = newValue;
      mountHeader(tier, exportItems);
      montarRevision?.();
      alResponder.forEach(fn => fn());
    } catch (err) {
      showToast(`No se pudo guardar el cambio. ${mensajeError(err)}`, 'danger');
    }
  }

  async function borrarCorrida() {
    const n = resultsRows.length;
    const ok = await showConfirm(
      `¿Borrar esta corrida de ${periodLabel}${createdAt ? `, ejecutada el ${createdAt}` : ''}? `
      + (n === 0 ? 'Se pierde la copia de los archivos con los que se corrió. '
        : `Se pierden ${n === 1 ? 'el resultado de 1 control' : `los resultados de ${n} controles`} y la copia de los archivos con los que se corrió. `)
      + 'No se puede deshacer. Las demás corridas del cliente no se tocan.',
      { type: 'danger', confirmLabel: 'Borrar corrida' });
    if (!ok) return;
    try {
      // Se vuelve a mirar el estado: pudo marcarse como definitiva en otra pestaña mientras ésta estaba abierta.
      if ((await getControlRun(run.id))?.isDefinitive) {
        showToast('Esta corrida está marcada como revisada. Para borrarla, primero volvela a borrador.', 'warning');
        return;
      }
      await deleteControlRun(run.id);
      showToast('Corrida borrada.', 'success');
      window.location.hash = client ? `#/checklist/${client.id}` : '#/';
    } catch (err) {
      showToast(`No se pudo borrar la corrida. ${mensajeError(err)}`, 'danger');
    }
  }

  if (resultsRows.length === 0) {
    mountHeader('info');
    resultadosEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">${icon('vacio')}</div>
        <div class="empty-state__title">Acá vas a ver los resultados de la corrida</div>
        <p class="empty-state__text">Esta no guardó ninguno.${run.selectedControls?.length
          ? ` Se habían elegido: ${esc(run.selectedControls.map(id => CONTROL_REGISTRY[id]?.label || id).join(', '))}.` : ''}</p>
        ${client ? `<a class="btn btn--primary" href="#/controls/${client.id}">Elegir controles</a>` : ''}
      </div>
    `;
    return;
  }

  // Un resumen por control: se calcula una sola vez y de ahí sale todo lo de abajo, así el color es el mismo en todos lados.
  const porControl = new Map(resultsRows.map(r => [r.controlId, r.results]));
  // Los controles elegidos que no tienen resultado guardado entran como «Sin controlar»: el veredicto no puede
  // salir de una parte de la corrida como si fuera entera.
  const controlSummaries = withMissingControls(run, resultsRows)
    .map(row => {
      const ctrl = CONTROL_REGISTRY[row.controlId];
      if (!ctrl) return null;
      // Con el monto de diferencia con el que se corrió, no con el que el
      // cliente tenga hoy (D-069): una corrida ya revisada no cambia de
      // resultado sola. `safeSummarize` lo saca de los propios resultados
      // guardados, y si no los puede leer lo dice en vez de tirar la pantalla.
      const summary = safeSummarize(ctrl, row.results);
      const tier = semaforoTierOf(summary, thresholdPct);
      // Las diferencias juntadas por lo que se repite; `null` si el control no se agrupa.
      const motivos = motivosSeguros(row, summary);
      return { row, ctrl, summary, tier, motivos, vista: vistaSegura(row, summary, motivos, porControl) };
    })
    .filter(Boolean)
    .sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier]);

  const cambio = await compararConLaAnterior(run, controlSummaries);

  // La evolución mes a mes: las corridas de los períodos ANTERIORES del mismo
  // cliente, con el tier recalculado. Es el patrón de compararConLaAnterior
  // cambiando el filtro de período (ver el comentario de la función).
  const historyByControlId = await getHistoryByControlId(run, thresholdPct);

  cola = colaDeRevision(controlSummaries.map(({ row, ctrl, summary, tier, motivos }) => (
    { controlId: row.controlId, label: ctrl.label.replace(/ — Controlar$/, ''), tier, summary, motivos,
      aparte: Array.isArray(row.results?.fueraDeLegajo) ? row.results.fueraDeLegajo.map(String) : [], detalleFuera: row.results?.detalleFuera })));
  const previas = cola.length ? await decisionesDeLasAnteriores(run) : [];
  let revisando = !!volver?.revisando && cola.length > 0;
  /** Lo que la lista de un control necesita para mostrar y guardar respuestas. */
  const respuestasDe = (controlId) => ({
    claves: new Set(cola.filter(i => i.controlId === controlId && i.tipo !== 'control' && i.tipo !== 'aparte').flatMap(i => i.claves)),
    decisiones: () => decisiones,
    soloLectura: () => isDefinitive,
    alCambiar: (fn) => { alResponder.add(fn); },
    guardar: async (cambiar) => {
      try {
        decisiones = await updateRunDecisions(run.id, cambiar);
      } catch (err) {
        showToast(`No se pudo guardar la respuesta. ${mensajeError(err)}`, 'danger');
        return false;
      }
      montarRevision();
      alResponder.forEach(fn => fn());
      return true;
    },
  });
  montarRevision = () => {
    const host = tablero.lugares.revision;
    if (!revisando) { cerrarModoRevision(host); return; }
    montarModoRevision(host, {
      cola, decisiones, previas, borradores: notasSinResponder, soloLectura: isDefinitive, unidades: unitNames,
      sinControlar: controlSummaries.filter(c => c.tier === 'unchecked').map(c => c.ctrl.label),
      guardar: async (cambiar) => {
        decisiones = await updateRunDecisions(run.id, cambiar);
        alResponder.forEach(fn => fn());
        return decisiones;
      },
      onDetalle: (i) => irALaPlanilla(i.controlId, { tab: 'planilla', search: loQueSeBusca(i) }),
      onCerrar: () => {
        alternarRevision();
        resultadosEl.querySelector('[data-revisar]').focus();
      },
    });
  };
  function alternarRevision() {
    revisando = !revisando;
    montarRevision();
    tablero.pintar();
  }

  /** Los avisos que el liquidador puede aceptar, por control. Lo aceptado sigue en la lista. */
  const aceptables = controlSummaries
    .map(({ row, ctrl, summary }) => ({ controlId: row.controlId, label: ctrl.label,
      avisos: summary.broken || summary.unreadable ? [] : avisosAceptables(row.controlId, row.results) }))
    .filter(g => g.avisos.length);
  const montarAceptables = (host, grupos) => montarAvisosAceptables(host, {
    grupos, run, soloLectura: isDefinitive, borradores: notasSinAceptar,
    guardar: async (marcas, foco) => {
      await updateRunAceptados(run.id, aceptados => conMarcas(aceptados, marcas));
      marcas.forEach(m => notasSinAceptar.delete(`${m.controlId}|${m.id}`));
      root.style.minHeight = `${root.offsetHeight}px`;   // mientras se arma, la página no se achica y no salta
      try {
        await renderControlsResults(root, runId, { ...comoEsta(), revisando, notasSinResponder, notasSinAceptar, foco, scroll: document.scrollingElement.scrollTop });
      } catch {
        showToast('El cambio se guardó, pero la pantalla no se pudo actualizar. Recargá la página.', 'warning', 0);
      } finally {
        root.style.minHeight = '';
      }
    },
  });
  /** El bloque de motivos de un control. Tocar un legajo lo busca en la planilla de ese control. */
  function montarMotivos(host, item) {
    if (!item.motivos?.motivos.length) return;
    renderMotivosPanel(host, item.motivos, {
      unidad: unitNames(item.summary.unit),
      nomina: nominaDelControl(item.row.results, item.summary,
        [...item.motivos.motivos.flatMap(m => m.casos), ...item.motivos.sueltos].map(c => c.key)),
      onCaso: (id) => irALaPlanilla(item.row.controlId, { tab: 'planilla', search: id }),
    });
  }

  /** Lo que se mira distinto según qué cruza el control: centros de costo, asientos, períodos, fechas. */
  function montarVista(host, item) {
    item.vista(host, {
      onCaso: (id) => irALaPlanilla(item.row.controlId, { tab: 'planilla', search: id }),
      onArchivo: () => irALaPlanilla(item.row.controlId, { tab: 'planilla', alCuerpo: true }),
      // El corte queda como parámetro del cliente; esta corrida no cambia (D-069).
      onGuardarCorte: async (pct) => {
        const cfg = structuredClone((await getControlConfig(client.code, PARAMETROS_CONFIG_ID))?.params || {});
        const propias = Object.entries(cfg.empresas || {}).filter(([, p]) => p?.umbral_neto_pct !== undefined).map(([e]) => e);
        if (propias.length) throw new Error(`la empresa ${propias.join(', ')} tiene su propio corte y manda ese. Cambialo en Paquete Meta4, en los parámetros del cliente.`);
        cfg.cliente = { ...cfg.cliente, umbral_neto_pct: pct };
        await saveControlConfig(client.code, PARAMETROS_CONFIG_ID, { params: cfg });
      },
    });
  }

  const veredicto = veredictoDe(controlSummaries, runFiles, client?.legajoKeyMode);

  mountHeader(
    veredicto.tier,
    [...buildRunExportItems({
      clienteName: client?.name ?? 'Cliente',
      clienteCode: client?.code ?? '',
      periodo: periodLabel,
      period: run.period,
      createdAtLabel: createdAt,
      // Se lee al exportar, no al abrir la pantalla: lo normal es marcar como revisado y exportar enseguida.
      get estadoLabel() { return isDefinitive ? 'Definitivo' : 'Borrador'; },
      // Ídem: se decide después de abrirla.
      get decisiones() { return filasDeDecisiones(cola, decisiones).map(f => ({ ...f, unidad: f.unit ? unitNames(f.unit)[f.unidades === 1 ? 'one' : 'many'] : '' })); },
      notes: run.notes || null,
      warnings: run.warnings || [],
      controles: controlSummaries.map(({ row, ctrl, summary, tier }) => ({
        controlId: row.controlId,
        label: ctrl.label,
        tier,
        unitLabel: summary.unit ? unitNames(summary.unit).many : null,
        // Un control sin controlar no evaluó a nadie: en el Excel esas celdas quedan vacías, no en 0.
        unitsTotal: tier === 'unchecked' ? null : (summary.unitsTotal ?? null),
        unitsWithDiff: tier === 'unchecked' ? null : (summary.unitsWithDiff ?? null),
        diffTotalAmount: summary.diffTotalAmount ?? null,
        headline: summary.headline || '', sinMovimientos: !!summary.sinMovimientos,
        results: row.results,
      })),
    }), { key: 'teams', label: '📋 Texto para Teams', desc: 'Lo copia. Sin legajos, nombres ni importes', action: copiarParaTeams }],
  );

  /** El mensaje de «¿cómo venimos?». Se arma al copiarlo: el estado pudo cambiar con la pantalla abierta. */
  async function copiarParaTeams() {
    await navigator.clipboard.writeText(textoParaPegar({
      cliente: client?.name ?? 'Cliente', periodo: periodLabel, empresa: corteDeCorrida(run), revisada: isDefinitive,
      controles: controlSummaries.map(({ ctrl, summary, tier, motivos }) => ({
        label: ctrl.label.replace(/ — Controlar$/, ''), tier, unidad: unitNames(summary.unit), motivos,
        total: summary.unitsTotal ?? null, conDif: summary.unitsWithDiff || 0,
        sinArchivo: quedoSinArchivo(summary), sinMovimientos: !!summary.sinMovimientos,
      })),
      cambio, unidadCambio: cambio ? unitNames(cambio.unit) : null,
    }));
    showToast('Texto copiado. No lleva legajos, nombres ni importes.', 'success');
  }

  // ── La planilla de cada control ───────────────────────────────────────────

  const tarjeta = (id) => resultadosEl.querySelector(`[data-control-id="${CSS.escape(id)}"]`);
  /** Los filtros que tenía cada planilla: se ponen cuando se vuelve a dibujar. */
  const barras = { ...(volver ?? vistaRecordada(runId))?.barras };

  /** Si el control no guardó una fila de cada uno, su tabla sale vacía: no se ofrece. */
  const tieneTabla = ({ ctrl, row, summary, tier }) => !ctrl.paquete || row.results?.error || tier === 'unchecked' || summary.unitsWithDiff > 0
    || !!row.results?.filas?.some(f => !f.general);

  /** Se dibuja recién al abrirla y queda: al volver, sigue como estaba. */
  function planillaDe(item, lugar) {
    const { row, ctrl, summary } = item, id = row.controlId;
    const analisis = analisisHtml(item, { thresholdPct, historia: historyByControlId[id], period: run.period });
    const card = document.createElement('div');
    card.className = 'planilla';
    card.dataset.controlId = id;
    card.innerHTML = `
      ${item.vista ? '<div data-vista-control></div>' : ''}
      ${item.motivos?.motivos.length && !agrupaSuLista(ctrl) ? `<details class="planilla__plegado" open><summary>${esc(capitalizar(resumenDeMotivos(item.motivos)))}</summary><div data-motivos-control></div></details>` : ''}
      ${analisis ? `<details class="planilla__plegado"><summary>Gráficos</summary>${analisis}</details>` : ''}
      ${tieneTabla(item) ? `<div class="planilla__tabla" id="js-ctrl-${esc(id)}"></div>` : ''}`;
    lugar.appendChild(card);

    const detailEl = card.querySelector('.planilla__tabla');
    if (detailEl) safeRenderResults(ctrl, row.results, detailEl, { historia: historyByControlId[id], forma, respuestas: respuestasDe(id) });
    const hostMotivos = card.querySelector('[data-motivos-control]');
    if (hostMotivos) montarMotivos(hostMotivos, item);
    const hostVista = card.querySelector('[data-vista-control]');
    if (hostVista) montarVista(hostVista, item);
    card.addEventListener('click', (e) => {
      const d = e.target.closest('[data-hero-detail]')?.dataset;
      if (d) irALaPlanilla(d.heroDetail, { tab: d.heroTab, prefilter: d.heroPrefilter, search: d.heroSearch, alCuerpo: true });
    });
    if (barras[id]) ponerBarra(card, barras[id]);
  }

  function ponerPlanilla(id, lugar) {
    if (id && !tarjeta(id)) planillaDe(controlSummaries.find(c => c.row.controlId === id), lugar);
    for (const card of lugar.children) card.hidden = card.dataset.controlId !== id;
    // Las planillas necesitan el ancho de la ventana (D-060); la lista, no.
    pageEl.classList.toggle('page-content--wide', !!id);
    pageEl.classList.toggle('page-content--lista', !id);
  }

  /** Abre la planilla de un control con el filtro que se pida ya puesto. */
  function irALaPlanilla(controlId, filtro = {}, desde = null) {
    tablero.abrirPlanilla(controlId, desde);
    const card = tarjeta(controlId);
    if (!card) return;
    applyDetailPrefilter(card, filtro);
    // Con un legajo buscado, la pantalla baja hasta la lista y no hasta el gráfico que va antes.
    const lista = filtro.search ? card.querySelector('.planilla__tabla .tabs__panel:not([hidden])') || card.querySelector('.planilla__tabla .fichas-list')?.parentElement : null;
    const destino = lista || (filtro.search || filtro.alCuerpo ? card.querySelector('.planilla__tabla') : null);
    if (!destino) return;
    const bajar = () => destino.scrollIntoView({ block: 'start' });
    // Una ficha recién abierta se dibuja un instante después: antes de eso la página es más corta y no llega.
    if (lista?.querySelector('.ficha[open]')) requestAnimationFrame(() => requestAnimationFrame(bajar));
    else bajar();
  }

  // ── La lista ──────────────────────────────────────────────────────────────

  const recordada = volver ? null : vistaRecordada(runId);
  const claveDe = makeLegajoKey(client?.legajoKeyMode);
  const tablero = montarTablero(resultadosEl, {
    controles: controlSummaries.map(c => {
      const { alerts, notes } = controlCardText(c.ctrl, c.summary), esAviso = (i) => i.type === 'warning' || i.type === 'danger';
      const avisos = alerts.filter(esAviso).map(conValor), notas = [...alerts.filter(i => !esAviso(i)), ...notes].map(conValor);
      const nota = notaSuelta(c.summary, [...avisos, ...notas]);
      if (nota) (c.tier === 'error' || c.tier === 'warn' ? avisos : notas).unshift(nota);
      return { id: c.row.controlId, label: c.ctrl.label.replace(/ — Controlar$/, ''), mira: queCompara(c.row, c.ctrl), tier: c.tier, punto: TIER_DOT[c.tier], estado: estadoDe(c), summary: c.summary, results: c.row.results,
        items: cola.filter(i => i.controlId === c.row.controlId), unidad: unitNames(c.summary.unit), resp: respuestasDe(c.row.controlId), conPlanilla: tieneTabla(c) || !!c.vista,
        avisos, notas };
    }),
    veredicto,
    legajos: matrizDeLegajos(controlSummaries, 'legajo'),
    claveDe,
    revision: { texto: () => (cola.length ? textoDelBoton(cola, decisiones, isDefinitive) : null), abierta: () => revisando, alternar: alternarRevision },
    onPlanilla: ponerPlanilla,
    montarAceptables: (host, id) => { const g = aceptables.filter(x => x.controlId === id); return g.length ? montarAceptables(host, g) : ''; },
    onRevisada: () => toggleDefinitive(...lastHeaderArgs),
    onColor: (tier) => { if (tier !== lastHeaderArgs?.[0]) mountHeader(tier, lastHeaderArgs?.[1]); },
    inicial: (volver ?? recordada)?.tablero,
  });
  alResponder.add(tablero.pintar);
  montarRevision();

  // Lo que falta queda a la vista; lo demás de los archivos, plegado.
  const deArchivos = columnWarningsOf(runFiles), origen = originNoticesHtml(run.warnings);
  tablero.lugares.avisos.innerHTML = buildMissingControlsHtml(run, resultsRows)
    + (origen || deArchivos.length ? `<details class="planilla__plegado"><summary>Avisos de los archivos</summary>${origen}${buildColumnWarningsHtml(deArchivos)}</details>` : '');
  if (cambio) {
    tablero.lugares.pie.innerHTML = '<details class="planilla__plegado"><summary>Contra la corrida anterior</summary><div></div></details>';
    renderDesdeLaAnterior(tablero.lugares.pie.querySelector('div'), cambio, {
      unidad: unitNames(cambio.unit),
      previa: { titulo: cambio.previaTitulo, previaId: cambio.previaId },
      actual: cambio.actualTitulo,
      // El legajo se busca en el primer control que lo marca, de los más graves a los más leves.
      onCaso: (key) => irALaPlanilla(
        controlSummaries.find(c => c.summary.resumen?.unitKeys?.some(u => String(u.key) === key)).row.controlId,
        { tab: 'planilla', search: nombreDeClave(key) }),
    });
  }

  // ── Volver y encontrarla como estaba ──────────────────────────────────────

  /** Cómo está la pantalla ahora: qué se eligió en la lista y los filtros de cada planilla que se dibujó. */
  function comoEsta() {
    const vistas = [...tablero.lugares.planilla.children].map(c => [c.dataset.controlId, leerBarra(c)]).filter(([, b]) => b);
    return { tablero: tablero.estado(), barras: { ...barras, ...Object.fromEntries(vistas) } };
  }
  if (volver) {
    enfocarAviso(tablero.lugares.cuerpo.querySelector('[data-aceptar]'), volver.foco);
    document.scrollingElement.scrollTop = volver.scroll;
  } else if (recordada && root.isConnected) root.scrollTop = recordada.scroll;
  // Al aceptar un aviso esta función corre de nuevo sobre el mismo `root`: vale la última.
  root.comoEstaLaCorrida = comoEsta;
  if (!root.dataset.recuerda) {
    root.dataset.recuerda = '1';
    root.addEventListener('pantalla:salir', () => recordarVista(runId, { ...root.comoEstaLaCorrida(), scroll: root.scrollTop }), { once: true });
  }
}

/** Los controles del paquete ya muestran sus casos juntos en la lista; la Variación de netos los muestra legajo por legajo. */
const agrupaSuLista = (ctrl) => !!ctrl.paquete && ctrl.id !== 'm4p_netos';

/** Lo que se decidió en las corridas anteriores del mismo mes, para mostrarlo al lado. */
async function decisionesDeLasAnteriores(run) {
  return decisionesPrevias(corridasAnteriores(run, await getControlRuns(run.clientCode)));
}

/** El legajo de un ítem del modo revisión, para el buscador de la planilla. `null` si no es de uno solo. */
export function loQueSeBusca(item) {
  if (item.unidades.length !== 1 || item.tipo === 'control' || item.tipo === 'aparte') return null;
  const key = item.unidades[0];
  return item.quien ?? (item.unit === 'legajo' && key.includes('|') ? nombreDeClave(key) : item.casos[0]?.id ?? nombreDeClave(key));
}

/** Los motivos son una ayuda: si un resultado viejo no se puede agrupar, la pantalla sigue sin ellos. */
function motivosSeguros(row, summary) {
  if (summary.broken || summary.unreadable) return null;
  try { return motivosDe(row.controlId, row.results, summary); } catch { return null; }
}

/** Ídem para la vista propia del control. */
function vistaSegura(row, summary, motivos, porControl) {
  if (summary.broken || summary.unreadable) return null;
  try { return vistaPropiaDe(row.controlId, row.results, motivos, porControl, summary); } catch { return null; }
}

const conValor = (i) => [i.value ?? '', i.label].filter(t => t !== '').join(' ');

/** La nota que un control deja aparte de su titular («2 errores de formato»): si no se dice en otro lado, hay que mostrarla. */
export function notaSuelta({ headline, contextNote }, yaDichos) {
  return contextNote && ![headline || '', ...yaDichos].some(t => t.includes(contextNote)) ? contextNote : '';
}

/** Qué compara el control, en una frase: va detrás del «?» de su nombre. */
function queCompara(row, ctrl) {
  const mira = GUIDE_CONTENT[row.controlId]?.crosses.sentence || ctrl.description || '';
  const corte = row.controlId === 'm4p_netos' && /^[\d.,]+$/.test(row.results?.umbralPct || '') ? ` Marca a quien varía más del ${row.results.umbralPct} %.` : '';
  return (row.results?.sistema === 'axton' ? mira.replace(/\bMeta4\b/g, 'Axton') : mira) + corte;
}

const capitalizar = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Contra la corrida anterior del mismo período ────────────────────────────

/** Cuántas corridas para atrás se busca una comparable: la anterior puede haber sido de otro control. */
const CORRIDAS_ATRAS = 5;

/**
 * Quiénes se corrigieron, siguen o son nuevos contra la corrida anterior del mismo cliente, período y empresa. `null` si no hay
 * ninguna comparable; ver js/controls/compararCorridas.js.
 */
async function compararConLaAnterior(run, controlSummaries) {
  const todas = await getControlRuns(run.clientCode);
  const anteriores = corridasAnteriores(run, todas);
  const unit = groupSummariesByUnit(controlSummaries)[0]?.unit ?? null;
  const actuales = controlSummaries.map(c => ({ controlId: c.row.controlId, label: c.ctrl.label, results: c.row.results, summary: c.summary }));

  let cambio = null;
  for (const [i, previa] of anteriores.slice(0, CORRIDAS_ATRAS).entries()) {
    const previos = [];
    for (const row of await getControlRunResults(previa.id)) {
      const ctrl = CONTROL_REGISTRY[row.controlId];
      if (!ctrl?.summarize) continue;
      const summary = safeSummarize(ctrl, row.results);
      if (summary.broken || summary.unreadable) continue;   // no hay contra qué comparar
      previos.push({ controlId: row.controlId, label: ctrl.label, results: row.results, summary });
    }
    cambio = compararCorridas(actuales, previos, unit);
    if (!cambio) continue;
    const dia = (r) => new Date(r.createdAt).toDateString();   // el día de acá, no el de UTC
    const mismoDia = dia(previa) === dia(run);
    const cuando = (r) => new Date(r.createdAt).toLocaleString('es-AR', {
      ...(mismoDia ? {} : { day: '2-digit', month: '2-digit' }), hour: '2-digit', minute: '2-digit', hour12: false,
    });
    Object.assign(cambio, {
      unit, previaId: previa.id,
      previaTitulo: `Corrida ${anteriores.length - i} · ${cuando(previa)}`,
      actualTitulo: `Corrida ${anteriores.length + 1} · ${cuando(run)}`,
    });
    break;
  }
  // Sin nadie marcado en ninguna de las dos no hay nada que contar.
  return cambio && ['corregidos', 'salieron', 'siguen', 'nuevos'].some(l => cambio[l].length) ? cambio : null;
}

// ── La evolución mes a mes: los períodos ANTERIORES del mismo control ───────
//
// Mismo patrón que compararConLaAnterior, cambiando el filtro: en vez de las
// corridas hermanas del MISMO período, las de los períodos anteriores. Tres
// cuidados que el bloque no perdona:
//
//   1. De cada período y control se toma el resultado **DEFINITIVO** (o el
//      último si ninguno está marcado): comparar contra un borrador a medio
//      revisar dibuja una historia que nadie firmó. (Es la pendiente 3 del §7 de la
//      spec: arranca en definitiva, como asume el handoff.)
//   2. Se compara el **porcentaje**, no la cantidad: la dotación cambia mes a
//      mes y 40 diferencias sobre 200 empleados no son las mismas que sobre 800.
//   3. Un período sin corrida de ese control **se omite** — no se dibuja en
//      cero, que se leería como "ese mes cerró limpio".

/** Cuántos períodos anteriores entran al gráfico (más el actual: 6 barras). */
const HISTORY_PERIODS = 5;

async function getHistoryByControlId(run, thresholdPct) {
  if (!run?.period) return {};
  const siblingRuns = await getControlRuns(run.clientCode);

  const previas = siblingRuns.filter(r => r.period && r.period < run.period);
  const periodos = [...new Set(previas.map(r => r.period))].sort().slice(-HISTORY_PERIODS);
  const out = {};
  for (const period of periodos) {
    const delPeriodo = await Promise.all(previas.filter(r => r.period === period)
      .map(async r => ({ run: r, rows: await getControlRunResults(r.id) })));
    const ultimos = latestResultByControl(delPeriodo, { registry: CONTROL_REGISTRY, thresholdPct, preferDefinitive: true });
    for (const [controlId, { summary, tier, ctrl, row }] of ultimos) {
      // Sin unidades que contar no hay porcentaje que dibujar: ese período se
      // omite para ese control (no entra en cero).
      if (summary?.status === 'error' || summary?.sinControlar || summary?.unitsTotal == null || !summary.unitsTotal) continue;
      const pctDiff = ((summary.unitsWithDiff || 0) / summary.unitsTotal) * 100;
      (out[controlId] ||= []).push({ period, pctDiff, tier, ...(ctrl.usaHistoria ? { results: row.results } : {}) });
    }
  }
  return out;
}

// ── La planilla, con el filtro puesto ───────────────────────────────────────
//
// Quien llega desde un corte («19 legajos arriba de 500.000») tiene que ver ESE recorte y no la tabla entera. No se toca ninguna
// pantalla de control: al `<select>` de estado se le escribe `value` y se dispara `change` (los chips son su piel, ver
// js/ui/tableTools.js), y al buscador se le escribe el valor y se le manda el Enter que ya sabe manejar.

/** La intención del pre-filtro → los valores con los que la escribe cada control. */
const PREFILTER_VALUES = {
  conDif: ['conDif', 'diferencia'],
};

export function applyDetailPrefilter(card, { tab = null, prefilter = null, search = null } = {}) {
  // La solapa de adentro de la ficha del control (Resumen · Fichas · Planilla).
  // El id lo arma initTabs como `${uid}-tab-${id}`, así que se pide por sufijo:
  // el control que no tenga esa solapa simplemente no matchea y queda como está.
  if (tab) card.querySelector(`[role="tab"][id$="-tab-${tab}"]`)?.click();

  if (prefilter) applyEstadoChip(card, prefilter);
  if (search) {
    applySearch(card, search);
    // Si lo buscado es una sola ficha, se abre: quien viene de un legajo viene a ver qué le pasó.
    const fichas = [...card.querySelectorAll('.fichas-list > .ficha')].filter(f => !f.closest('.tabs__panel[hidden]'))
     .filter(f => f.style.display !== 'none' && !f.hidden);
    if (fichas.length === 1) fichas[0].open = true;
  } else if (prefilter) escribirEnBuscador(card, '');   // Una búsqueda anterior taparía el recorte que se pide ahora.
}

/**
 * El chip de estado de la planilla, puesto en el valor que pide el corte.
 *
 * Se busca SÓLO en el panel visible: `initTabs` deja los paneles ya renderizados
 * en el DOM (ocultos), así que un select encontrado en cualquier parte de la
 * ficha puede ser el de una solapa que el analista no está viendo — y filtrar
 * una tabla invisible es peor que no filtrar.
 *
 * Si el panel que está abierto no tiene filtro de estado, se prueban las otras
 * solapas: la planilla de varios controles se renderiza recién al activarla, así
 * que el select todavía no existe cuando el analista llega desde un gráfico.
 */
function applyEstadoChip(card, prefilter) {
  // El valor del chip no es el mismo en todos los controles: la vista estándar
  // usa `conDif` (js/ui/tableTools.js) y Netos, que tiene su propio select, usa
  // `diferencia`. Se pide la INTENCIÓN y se resuelve contra las opciones que ese
  // control realmente tiene — con el valor cableado, el pre-filtro funcionaba en
  // un control y en los otros no hacía nada, en silencio.
  const candidatos = PREFILTER_VALUES[prefilter] || [prefilter];
  const visible = () => card.querySelector('.tabs__panel:not([hidden]) select[data-chips="1"]')
    // El control sin solapas internas monta su barra directo en la ficha.
    || (card.querySelector('.tabs__panel') ? null : card.querySelector('select[data-chips="1"]'));

  let sel = visible();
  if (!sel) {
    for (const t of card.querySelectorAll('[role="tab"]')) {
      if (t.getAttribute('aria-selected') === 'true') continue;
      t.click();
      sel = visible();
      if (sel) break;
    }
  }
  if (!sel) return false;

  const opt = [...sel.options].find(o => candidatos.includes(o.value) && !o.disabled);
  if (!opt) return false;
  if (sel.value !== opt.value) {
    sel.value = opt.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  return true;
}

const buscadorDe = (card) => card.querySelector('.tabs__panel:not([hidden]) .table-search__input')
  || card.querySelector('.table-search__input');

/** Escribe en el buscador de la planilla. Devuelve si algo coincide. */
function escribirEnBuscador(card, texto) {
  const input = buscadorDe(card);
  if (!input || (!texto && !input.value)) return false;
  input.value = texto;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return !!input.closest('.table-search').querySelector('.table-search__option');
}

/**
 * El buscador de la planilla con el legajo (o la empresa) ya escrito, y la lista mostrando sólo eso.
 *
 * El Enter deja a la vista todo lo que coincide (`initSearchCombobox`): una fila, o las varias de un legajo. Si no
 * aparece, puede ser que el chip de estado no lo tenga entre sus filas (la planilla de Netos), o que la lista no diga la
 * empresa en «7 · Banfield SA».
 */
function applySearch(card, search) {
  if (!buscadorDe(card)) return false;
  let hay = escribirEnBuscador(card, search);
  const chips = card.querySelector('.tabs__panel:not([hidden]) select[data-chips="1"]');
  if (!hay && chips?.selectedIndex > 0) {
    chips.selectedIndex = 0;
    chips.dispatchEvent(new Event('change', { bubbles: true }));
    hay = escribirEnBuscador(card, search);
  }
  if (!hay && search.includes(' · ')) escribirEnBuscador(card, search.split(' · ')[0]);
  buscadorDe(card).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  return true;
}

// ── Avisos de columna de la corrida ─────────────────────────────────────────
//
// El aviso de "esta columna no trae lo que acá va" se ve al elegirla (ver
// js/ui/columnHints.js), pero si el analista lo pasa por alto y corre el control
// igual, sin esto no quedaba rastro: el que revisa después no tiene forma de
// saber que se corrió con una columna sospechosa. Decisión de Willy, 2026-08-13.
//
// **El cartel de esta pantalla se recalcula, no se guarda.** Cada archivo de la
// corrida ya tiene guardadas sus filas y su mapeo (`controlRunFiles`), así que el
// aviso sale de ahí: no hay una segunda copia que pueda desincronizarse del
// archivo con el que se corrió.
//
// **Lo que el recálculo no alcanza** son las columnas que se eligen en el Paso 2
// (los 18 conceptos NR del lado Tabulado, SUELDO / A_CTA_FUT_AUMEN /
// GTOS_PERSONALES / DTO_COCHERA y las 3 de fecha): NO están en el mapeo que la
// corrida guarda — `tabExtraConfig` viaja al control pero no al registro del
// archivo. Ésas ahora sí quedan registradas, pero por el otro camino: el run
// guarda sus avisos al ejecutar (`warnings`, ver js/ui/runWarnings.js) y se ven
// en "Detalles del run" y en el export.

// La función vive en `js/ui/runWarnings.js` desde que los avisos también se
// guardan con el run (aditivo 2): es el mismo criterio para el aviso que se
// recalcula acá y para el que se registra al ejecutar. Se re-exporta porque
// esta pantalla era su lugar original.
export { columnWarningsOf };

/** Los controles que se eligieron y no tienen resultado guardado, con nombre: el veredicto no los incluye. */
function buildMissingControlsHtml(run, resultsRows) {
  const faltan = missingControls(run, resultsRows, CONTROL_REGISTRY).map(id => CONTROL_REGISTRY[id].label);
  if (!faltan.length) return '';
  const elegidos = [...new Set(run.selectedControls)].filter(id => CONTROL_REGISTRY[id]).length;
  return `
    <div class="alert alert--warning" style="margin-bottom:var(--sp-4);">
      <div>
        <strong>${faltan.length === 1 ? 'Falta 1' : `Faltan ${faltan.length}`} de los ${elegidos} controles que elegiste: ${esc(faltan.join(', '))}.</strong>
        ${faltan.length === 1 ? 'Su resultado no quedó guardado' : 'Sus resultados no quedaron guardados'}: volvé a correr${faltan.length === 1 ? 'lo' : 'los'} antes de liberar.
      </div>
    </div>
  `;
}

function buildColumnWarningsHtml(avisos) {
  if (!avisos.length) return '';
  return `
    <div class="alert alert--warning" style="margin-bottom:var(--sp-4);">
      <div>
        <strong>Revisá el mapeo de ${avisos.length === 1 ? 'una columna' : `${avisos.length} columnas`}.</strong>
        Este control se corrió igual, pero el contenido de estas columnas no se parece a lo que ahí va:
        <ul style="margin:var(--sp-2) 0 0;padding-left:var(--sp-4);">
          ${avisos.map(a => `<li>«${esc(a.columna)}» en ${esc(fileTypeLabel(a.fileType))} — ${esc(a.mensaje)}</li>`).join('')}
        </ul>
      </div>
    </div>
  `;
}

/** En qué grupo va un control. Un rojo sin nadie marcado corrió y encontró algo que no es de un caso en particular. */
export function estadoDe({ tier, summary }) {
  if (tier === 'info' && summary?.sinMovimientos) return 'sinmovimientos';
  if (tier === 'ok') return 'cerro';
  if (tier === 'info') return 'nocompara';
  if (tier === 'unchecked') return 'sincontrolar';
  return 'diferencias';
}

/** ¿Es un reporte que no se pudo generar? El que quedó sin columnas lo dice en su titular. */
export const quedoSinArchivo = (summary) => /no se puede descargar|nada para descargar/i.test(summary.headline || '');

export { UNIT_NAMES };

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
