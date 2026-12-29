// meta4PaqueteView.js — Pantalla "Paquete Meta4" (#/paquete-meta4/:clientId)
//
// El analista suelta la carpeta que dejó la extracción de Meta4 (un CSV por
// tabla + resumen.json). La pantalla:
//   1. lee los archivos y reconoce cada tabla por el nombre y por sus columnas;
//   2. identifica el paquete (cliente, período, tipo y versión de la carpeta,
//      meses del acumulado). Si el paquete es de otro cliente, FRENA: no deja
//      correr nada, porque usaría los parámetros de este cliente sobre los datos
//      de otro (D-111);
//   3. pone cada control en uno de cuatro grupos —te piden algo, corren con una
//      salvedad, listos, no se puede— y muestra de cada uno sólo lo que le
//      falta o la salvedad que tiene (D-137). El archivo que falta y el concepto
//      del neto se cargan ahí mismo;
//   4. corre los elegidos y guarda la corrida como cualquier otra, así los
//      resultados se ven en la pantalla de siempre y entran al Estado mensual.
//      Los tildados que siguen esperando algo entran como «sin controlar».
//
// Los datos no salen del navegador: se leen con `File.text()` y lo único que se
// guarda son los resultados de cada control (no el paquete). Ver
// specs/importador-paquete-meta4.md y specs/paquete-meta4-que-corre.md.
//
// La misma pantalla atiende el «Paquete de Axton» (#/paquete-axton/:clientId, D-178): en vez de la carpeta de la
// extracción se sueltan los reportes que se bajan a mano de Axton. Lo que cambia es cómo se leen, cómo se dice lo que
// falta y el tope de aportes, que ningún reporte trae y se escribe acá. Ver specs/importador-paquete-axton.md.

import { getClient, saveCompleteControlRun, saveErrorMessage, getControlConfig, saveControlConfig, getConfig, setConfig, getControlRuns } from '../db.js';
import { CONTROL_REGISTRY } from '../controls/registry.js';
import { filterControlsForClient } from '../controls/scope.js';
import { resolveClientTolerance, stampTolerance } from '../controls/tolerance.js';
import { armarPaquete, evaluarNecesidades, NECESIDADES, diagnosticoNeto, validarNetoParaGuardar, META4_ANCLAS, ARCHIVOS_PERIODO } from '../controls/meta4Paquete.js';
import { PARAMETROS_CONFIG_ID, PARAM_DEFS, textoValor } from '../controls/meta4Parametros.js';
import { renderMeta4ParametrosEditor, estadoDeParametros } from './meta4ParametrosEditor.js';
import { renderHelpPopover } from './helpPopover.js';
import { montarCorridaDePaquete, dejarDibujar, BROKEN_CONTROL_TEXT } from './corridaEnVivo.js';
import { conAceptados, heredarAceptados } from '../controls/aceptados.js';
import { DEFAULT_SEMAFORO_THRESHOLD_PCT } from '../controls/semaforo.js';
import { presentacionesDelZip } from '../controls/siradigZip.js';
import { PAQUETE_TABLAS, leerCarga, tablaDeArchivo, clienteCoincide, leerNombreCarpeta, motivoFrenoCliente, vinoVacia, tablasRotas, comoLlego, avisoOtroMes } from '../parsers/meta4PaqueteParser.js';
import { leerArchivoAxton, juntarArchivosAxton, empresasDe, REPORTES_AXTON } from '../parsers/axtonPaqueteParser.js';
import { armarTablasAxton, evaluarAxton, parametrosParaAxton, resultadoEnAxton, PARAMETROS_EN_AXTON } from '../controls/axtonPaquete.js';
import { toNum, formatAmount } from '../utils/currency.js';
import { abrirZips, hayZip } from '../utils/abrirZip.js';
import { currentPeriod, previousPeriod, periodToLabel } from '../utils/dates.js';
import { elegirMes } from '../utils/mesElegido.js';
import { setHeader } from './appHeader.js';
import { marcarCorridos, vigilarSinCorrer } from './sinCorrer.js';
import { savePaqueteSession, getPaqueteSession, tomarCorrerDeNuevo, dejarTraspaso, tomarTraspaso } from './paqueteSession.js';
import { icon } from './icons.js';
import { showToast } from './toast.js';
import { mensajeError, mensajeErrorSeguido } from '../utils/mensajeError.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const fmtInt = (n) => Number(n).toLocaleString('es-AR');

/** Número del control en el catálogo de controles ADP: ordena la lista, no se muestra. */
const NUMERO = {
  m4p_netos: '01', m4p_aportes: '02', m4p_sobregiros: '04', m4p_vacaciones: '05', m4p_bancarios: '06',
  m4p_dotacion: '07', m4p_vencimientos: '16', m4p_netos_imposibles: '17', m4p_negativos: '18',
  m4p_aportes_sac: '03', m4p_siradig: '13', m4p_cargas_familia: '14', m4p_parametros_vigencia: '19',
  m4p_novedades: '09', m4p_forzados: '11', m4p_desglosada: '22',
  m4p_contribuciones: '08', m4p_planilla_novedades: '10', m4p_ausentismo: '12', m4p_planilla_ausencias: '12 (planilla)', m4p_acreditacion: '20',
  m4p_sac: '23', m4p_concepto_falta: '24', m4p_aumento_sin_retro: '25', m4p_ganancias: '26', m4p_ganancias_impuesto: '27', m4p_ganancias_variaciones: '28',
};

/** Los cuatro estados de `evaluarNecesidades`, en el orden de la pantalla. `marca` acompaña al color, que solo no alcanza. */
const ESTADOS = {
  necesita_dato: { titulo: 'Te piden algo', uno: 'Te pide algo', sub: 'corren cuando lo completás', marca: '▲', tono: 'warn' },
  listo_con_menos: { titulo: 'Corren con una salvedad', uno: 'Corre con una salvedad', sub: 'miran menos de lo habitual, y lo dicen en el resultado', marca: '✓', tono: 'info' },
  listo: { titulo: 'Listos', uno: 'Listo', sub: 'tienen todo lo que necesitan', marca: '✓', tono: 'ok' },
  no_puede: { titulo: 'No se pueden con este paquete', uno: 'No se puede con este paquete', sub: 'hay que pedirlo de nuevo', marca: '–', tono: 'neutral' },
};
/** En Axton, a unos les falta un reporte y otros no corren con ninguno: juntos no se sabía qué se podía arreglar (D-224). */
const ESTADOS_AXTON = {
  ...ESTADOS,
  no_puede: { titulo: 'No alcanza con lo que subiste', uno: 'No alcanza con lo que subiste', sub: 'abajo dice qué le falta a cada uno', marca: '–', tono: 'neutral' },
  todavia: { titulo: 'Todavía no corren con Axton', uno: 'Todavía no corre con Axton', sub: 'no depende de lo que subas', marca: '–', tono: 'neutral' },
};
const ORDEN_GRUPOS = ['necesita_dato', 'listo_con_menos', 'listo', 'no_puede', 'todavia'];
const CORREN = new Set(['listo', 'listo_con_menos']);
const grupoDe = (e) => (e.todavia ? 'todavia' : e.estado);

/**
 * Controles del catálogo que la app todavía no tiene (P5 de la spec): sólo una
 * lista informativa. Los que no tienen nombre confirmado van sólo con el número.
 */
const TODAVIA_NO = [
  ['15', 'SICORE (Ganancias)'], ['21', null],
];

/** Cómo se pregunta por un archivo que la app no reconoce. */
const ES_UN = { planilla: 'Es la planilla', acreditacion: 'Es del banco', siradig: 'Es el ZIP de ARCA' };

const nombreDe = (ctrl) => ctrl.label.replace(/\s*\(paquete Meta4\)\s*$/, '');
const enLista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0] || '');

const capitalizar = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const REPEDIR = 'Pedí el paquete de nuevo en monday (tablero Extracciones Meta4) con una versión nueva.';

// Recorre lo que se soltó con drag & drop: una carpeta llega como entrada de
// directorio y hay que leerla por dentro (readEntries devuelve de a tandas).
// Así los archivos llegan sin ruta: si entre lo que se soltó hay una sola carpeta, su
// nombre se devuelve aparte (`carpeta`), para leer el tipo y la versión.
async function filesFromDrop(dataTransfer) {
  const items = [...(dataTransfer.items || [])];
  const entries = items.map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.length === 0) return { files: [...(dataTransfer.files || [])], carpeta: null };
  const out = [];
  async function walk(entry) {
    if (entry.isFile) {
      const file = await new Promise((res, rej) => entry.file(res, rej));
      // La ruta que el navegador no pone al arrastrar: sin ella, si se sueltan dos carpetas no se puede decir cuáles son.
      Object.defineProperty(file, 'webkitRelativePath', { value: entry.fullPath.replace(/^\//, ''), configurable: true });
      out.push(file);
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      let batch;
      do {
        batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        for (const e of batch) await walk(e);
      } while (batch.length);
    }
  }
  for (const e of entries) await walk(e);
  const carpetas = entries.filter(e => e.isDirectory);
  const carpeta = carpetas.length === 1 ? carpetas[0].name : null;
  return { files: out, carpeta };
}

/** Dónde queda el tope de aportes de cada mes: es el mismo para todos los clientes, así que se escribe una vez por mes. */
const TOPES_CONFIG = 'topesAportes';
/** Los reportes de Ganancias de Axton. */
const DE_GANANCIAS = ['conceptosGanancias', 'acumuladores', 'controlGanancias', 'formulario572'];
/** Lo cargado y lo contabilizado en Axton (D-225). */
const DE_LO_CARGADO = ['novedades', 'conceptosFijos', 'asiento'];
const ES_EXCEL = /\.(xlsx|xlsm|xls)$/i;

/** @param {{ sistema?: 'meta4'|'axton' }} [opciones] de qué sistema es el paquete */
export async function renderMeta4PaqueteView(root, clientId, { sistema = 'meta4' } = {}) {
  const AXTON = sistema === 'axton';
  const TITULO = AXTON ? 'Paquete de Axton' : 'Paquete Meta4';
  // Leer un paquete grande tarda. Si el analista se va mientras tanto, lo que quedó andando no puede dibujar
  // encima de la pantalla nueva ni llevarlo a otro lado (mismo criterio que el asistente, controlsWizard.js).
  const pantalla = new AbortController();
  window.addEventListener('hashchange', () => pantalla.abort(), { signal: pantalla.signal });
  const seFue = () => pantalla.signal.aborted;

  const client = await getClient(clientId);
  if (seFue()) return;
  if (!client) {
    root.innerHTML = '<div class="page-content"><div class="alert alert--danger">Cliente no encontrado. <a href="#/">← Inicio</a></div></div>';
    return;
  }

  setHeader({
    back: { label: '← Inicio', href: '#/' },
    context: { name: client.name, meta: TITULO },
  });

  // Los controles del paquete son «de Meta4» en el catálogo: con Axton se ofrecen sólo desde acá, que es donde se sabe leerlos.
  const delPaquete = Object.values(CONTROL_REGISTRY).filter(c => c.paquete);
  const controles = (AXTON ? delPaquete : filterControlsForClient(delPaquete, client)).sort((a, b) => String(NUMERO[a.id] || a.id).localeCompare(String(NUMERO[b.id] || b.id)));

  // Parámetros del cliente (D-110): lo que liquida distinto de la norma.
  let parametros = null;
  try { parametros = (await getControlConfig(client.code, PARAMETROS_CONFIG_ID))?.params || null; }
  catch (err) { showToast(`No se pudieron leer los parámetros del cliente. ${mensajeError(err)} Los controles corren con la norma.`, 'warning'); }
  let topes = {};          // 'AAAA-MM' → tope de aportes de ese mes
  if (AXTON) {
    try { topes = (await getConfig(TOPES_CONFIG)) || {}; }
    catch (err) { showToast(`No se pudo leer el tope de aportes guardado. ${mensajeError(err)} Escribilo de nuevo.`, 'warning'); }
  }
  if (seFue()) return;

  const state = {
    periodoElegido: false, // el analista cambió el mes a mano: un archivo nuevo ya no lo mueve
    carga: null,
    reportes: [],          // Axton: cada archivo ya leído (leerArchivoAxton)
    armadoDe: null,        // Axton: de qué período son las tablas armadas
    armado: null,          // Axton: las tablas del mes y sus avisos
    paqueteMeta4: null,    // Axton: las tablas del paquete de Meta4, si es lo que se soltó
    recibidos: new Map(),  // Axton: nombre → lo demás que se soltó, para llevarlo si se pasa a Paquete Meta4
    rutas: {},             // Axton: nombre → de qué carpeta o ZIP vino
    porQueNo: {},          // Axton: por qué no se reconoció cada Excel que quedó sin usar
    topeError: null,
    nombre: null,          // tipo y versión del nombre de la carpeta, o null
    period: previousPeriod(currentPeriod()),
    empresas: [],          // las elegidas; vacío = todas
    avisoEmpresas: null,
    paquete: null,
    // Archivos del período que no vienen en el paquete: tipo → [{ nombre, bytes }].
    archivos: Object.fromEntries(Object.keys(ARCHIVOS_PERIODO).map(k => [k, []])),
    errorCarga: null,      // por qué no se cargó la última carpeta que se soltó
    avisosArchivos: [],    // los que no se pudieron leer
    // Archivos sueltos que la app no sabe qué son: { nombre, bytes, opciones: tipos que podrían ser }.
    sinReconocer: [],
    noUsados: [],
    // Se guarda lo que el analista destildó y no lo tildado: así, un control que deja de poder correr al cambiar el
    // período vuelve tildado cuando el período vuelve.
    destildados: new Set(),
    corriendo: false,
    params: estadoDeParametros(),   // qué parámetros están abiertos y para quién valen: sobrevive a cada redibujo
    netoError: null,
    netoBorrador: { concepto: '', motivo: '' },
    abiertos: new Set(['necesita_dato', 'listo_con_menos']),   // los grupos desplegados; lo que está completo, plegado
    restaurado: false,     // la pantalla se abrió con el paquete que quedó de la corrida anterior (paqueteSession.js)
  };

  /** Axton: los reportes pasan a la forma de las tablas de Meta4. Depende del período, así que se rehace si cambia. */
  function rearmarAxton() {
    state.armadoDe = state.period;
    if (!state.reportes.length) { state.carga = state.armado = state.paquete = null; return; }
    const junto = juntarArchivosAxton(state.reportes);
    state.armado = armarTablasAxton({ ...junto, acreditacion: state.archivos.acreditacion }, {
      period: state.period, legajoKeyMode: client.legajoKeyMode, cliente: client.code,
      topes: Object.entries(topes).map(([mes, valor]) => ({ desde: `${mes}-01`, valor })).filter(t => t.desde.startsWith(state.period)),
    });
    state.carga = { sistema: 'axton', tablas: state.armado.tablas, faltantesPorTabla: state.armado.faltantesPorTabla, cortadas: {}, errores: junto.errores,
      avisos: [], noUsadas: [], resumen: null, carpeta: null, leidos: junto.leidos };
    state.paquete = armarPaquete(state.armado.tablas, { legajoKeyMode: client.legajoKeyMode, empresas: [], parametros: parametrosParaAxton(parametros, state.armado) });
  }

  function rearmar() {
    if (AXTON) { rearmarAxton(); return; }
    state.paquete = state.carga
      ? armarPaquete(state.carga.tablas, {
        legajoKeyMode: client.legajoKeyMode, empresas: state.empresas, parametros,
        // Si el portero bajó una sola empresa, lo de las otras no está en el paquete (01 y 07 lo dicen).
        empresaExtraccion: state.carga.resumen?.empresa || null,
      })
      : null;
  }

  function estadoControles() {
    return controles.map(ctrl => ({
      ctrl,
      ...(state.carga
        ? (AXTON ? evaluarAxton(ctrl.id, { armado: state.armado, carga: state.carga, paquete: state.paquete, period: state.period, archivos: state.archivos })
          : evaluarNecesidades(ctrl.id, state.carga, state.paquete, state.period, state.archivos))
        : { estado: 'no_puede', motivos: [AXTON ? 'todavía no se cargó ningún reporte' : 'todavía no se cargó el paquete'], sinMirar: [], noAplica: [], pide: [], faltanArchivos: [], pedirDeNuevo: false }),
    }));
  }

  /** Arrancan tildados los que pueden correr (P4) y los que esperan algo: si no se completa, salen «sin controlar». */
  const estaTildado = (e) => e.estado !== 'no_puede' && !state.destildados.has(e.ctrl.id);
  const esperanAlgo = () => new Set(estadoControles().filter(e => !CORREN.has(e.estado)).map(e => e.ctrl.id));
  /** Al que esperaba algo y ya lo tiene se lo vuelve a tildar: si el analista se lo cargó, es para correrlo. */
  function tildarLosQueYaPueden(esperaban) {
    for (const e of estadoControles()) if (esperaban.has(e.ctrl.id) && CORREN.has(e.estado)) state.destildados.delete(e.ctrl.id);
  }

  /** P1: un paquete de otro cliente no se corre (usaría los parámetros de este cliente sobre datos de otro). */
  function frenoPorCliente() {
    return motivoFrenoCliente(state.carga?.resumen, client);
  }

  function avisos() {
    const out = [];
    const r = state.carga?.resumen;
    if (!state.carga) return out;
    if (AXTON) {
      const empresas = empresasDe(state.carga.leidos);
      if (empresas.length > 1) out.push(`REVISAR: los reportes son de empresas distintas (${empresas.join(' y ')}). Subí sólo los de este cliente.`);
      return [...out, ...state.carga.errores, ...state.armado.avisos,
        // El lector del Tabulado no nombra el archivo: con diez meses cargados, sin eso no se sabe de cuál habla.
        ...state.carga.leidos.flatMap(l => l.avisos.map(a => (a.startsWith(l.archivo) ? a : `${l.archivo}: ${a}`)))];
    }
    if (!r) out.push('El paquete no trae resumen.json: no se puede confirmar de qué cliente y período es. Revisá la carpeta antes de correr.');
    if (r?.period && r.period !== state.period) {
      out.push(`El paquete es de ${periodToLabel(r.period)} y vas a controlar ${periodToLabel(state.period)}.`);
    }
    const otroMes = avisoOtroMes(state.carga.carpeta, r?.period);
    if (otroMes) out.push(otroMes);
    for (const e of r?.errores || []) out.push(`La extracción informó un error: ${typeof e === 'string' ? e : JSON.stringify(e)}`);
    if (state.avisoEmpresas) out.push(state.avisoEmpresas);
    for (const e of state.carga.errores) out.push(e);
    for (const a of state.carga.avisos || []) out.push(a);
    for (const a of state.paquete?.parametros?.avisos || []) out.push(a);
    return out;
  }

  const botonQuitar = (nombre) => `<button type="button" class="rsm-link js-quitar-reporte" data-nombre="${esc(nombre)}" aria-label="Quitar ${esc(nombre)}">Quitar</button>`;

  /** Axton: qué reportes se leyeron, en un renglón, y abajo mes por mes con el neto de cada uno para cotejar. */
  function htmlReportesAxton() {
    const { leidos } = state.carga;
    const cuantos = (rep) => leidos.filter(l => l.reporte === rep).length;
    const empresas = empresasDe(leidos);
    const datos = [
      empresas.length ? empresas.join(' y ') : `Los reportes no dicen de qué empresa son: fijate que sean de ${client.name}`,
      ...['tabulado', 'totales', 'legajos', ...DE_LO_CARGADO, ...DE_GANANCIAS].filter(cuantos).map(rep => `${REPORTES_AXTON[rep].replace(/ \(.*/, '')}: ${cuantos(rep)}`),
    ];
    return `
      <div class="paq-cargado js-identificacion">
        <strong>Reportes de Axton</strong>${datos.map(d => `<span>${esc(d)}</span>`).join('')}
        ${botonVerTablas('Ver qué se leyó', 'Ocultar qué se leyó')}
      </div>`;
  }

  const botonVerTablas = (ver, ocultar) => `<button type="button" class="rsm-link js-ver-tablas" aria-expanded="${state.abiertos.has('tablas')}">${state.abiertos.has('tablas') ? ocultar : ver}</button>`;

  /** Axton: los que se leyeron y no se pueden usar (dos del mismo mes, por ejemplo). Es algo para resolver: va en el medio y no al costado. */
  function htmlNoEntraron() {
    const noEntraron = AXTON ? state.reportes.filter(r => !state.carga.leidos.some(l => l.archivo === r.nombre)) : [];
    return noEntraron.length ? `<p class="paq-nota js-no-entraron">No entraron, y abajo dice por qué: ${noEntraron.map(r => `${esc(r.nombre)} ${botonQuitar(r.nombre)}`).join('; ')}</p>` : '';
  }

  function htmlMesesAxton() {
    const { leidos } = state.carga;
    const archivo = (rep, mes) => { const l = leidos.find(x => x.reporte === rep && x.period === mes); return l ? `${esc(l.archivo)} ${botonQuitar(l.archivo)}` : '<span class="text-muted">no vino</span>'; };
    const meses = [...new Set(leidos.filter(l => ['tabulado', 'totales'].includes(l.reporte)).map(l => l.period))].sort().reverse();
    const filas = meses.map(mes => {
      const m = state.armado.meses.find(x => x.period === mes);
      return `<tr><td>${esc(periodToLabel(mes))}</td><td>${archivo('tabulado', mes)}</td><td>${archivo('totales', mes)}</td>
        <td>${m ? `${fmtInt(m.legajos)} legajos, ${fmtInt(m.recibos)} recibos` : 'no entra'}</td><td>${m ? formatAmount(m.neto) : ''}</td></tr>`;
    }).join('');
    const fichas = leidos.filter(l => l.reporte === 'legajos');
    const otros = [['Del mes', DE_LO_CARGADO], ['De Ganancias', DE_GANANCIAS]].map(([que, reps]) => [que, leidos.filter(l => reps.includes(l.reporte))]).filter(([, ls]) => ls.length);
    return `<table><thead><tr><th scope="col">Mes</th><th scope="col">Tabulado</th><th scope="col">Totales de Concepto</th><th scope="col">Cuántos</th><th scope="col">Neto del Tabulado</th></tr></thead>
        <tbody>${filas}</tbody></table>
      ${fichas.length ? `<p class="form-hint">Reporte de Legajos: ${fichas.map(l => `${esc(l.archivo)}, ${fmtInt(l.filas)} filas ${botonQuitar(l.archivo)}`).join('; ')}</p>` : ''}
      ${otros.map(([que, ls]) => `<p class="form-hint">${que}: ${ls.map(l => `${esc(REPORTES_AXTON[l.reporte])}${l.period ? ` de ${esc(periodToLabel(l.period))}` : ''}, ${esc(l.archivo)}, ${fmtInt(l.filas)} filas ${botonQuitar(l.archivo)}`).join('; ')}</p>`).join('')}`;
  }

  /** Axton: el tope de aportes del mes. Ningún reporte lo trae. */
  function htmlTope() {
    const valor = topes[state.period];
    return `<div class="paq-periodo">
        <label class="form-label" for="js-tope">Tope de aportes de ${esc(periodToLabel(state.period))}</label>
        <input type="text" inputmode="decimal" id="js-tope" class="form-input js-tope" value="${valor ? esc(formatAmount(valor)) : ''}" placeholder="importe">
        <button type="button" class="btn btn--secondary btn--sm js-tope-guardar">Guardar</button>
        ${valor ? '' : '<span class="form-hint">La base imponible máxima que publica ANSES para ese mes. La usa Aportes con tope y queda guardada en esta computadora para todos los clientes.</span>'}
        ${state.topeError ? `<div role="alert" class="alert alert--danger">${esc(state.topeError)}</div>` : ''}
      </div>`;
  }

  /** Qué paquete es: cliente y período, y abajo tipo, versión y empresa. Lo demás (meses, tablas) está en «Ver qué trae». */
  function htmlIdentificacion(frenado) {
    if (AXTON) return htmlReportesAxton();
    const r = state.carga.resumen, n = state.nombre;
    const periodo = r?.period || n?.period || null;
    const datos = [
      n ? `${n.tipo}, versión ${n.version}` : 'Paquete de Meta4',
      r?.empresa ? `Empresa ${r.empresa}` : '',
      state.paquete?.mesesConPagos?.length ? '' : 'Sin pagos en el acumulado',
    ].filter(Boolean);
    return `
      <div class="paq-cargado ${frenado ? 'paq-cargado--error' : ''} js-identificacion">
        <strong>${esc(r?.cliente ? `${r.cliente}${clienteCoincide(r.cliente, client) === true ? '' : ' (no es el cliente elegido)'}` : 'No dice de qué cliente es')} · ${esc(periodo ? periodToLabel(periodo) : 'no dice de qué período es')}</strong>
        <span>${datos.map(esc).join(' · ')}</span>
        ${botonVerTablas('Ver qué trae', 'Ocultar qué trae')}
      </div>`;
  }

  function htmlTablas() {
    const c = state.carga;
    const filas = Object.entries(PAQUETE_TABLAS).map(([t, def]) => {
      let badge;
      if (c.cortadas?.[t]) badge = `<span class="badge badge--danger">${esc(comoLlego(c.cortadas[t]))}</span>`;
      else if (!c.tablas[t]) badge = '<span class="badge badge--neutral">No vino en este paquete. Si lo necesitás, pedilo de nuevo en monday.</span>';
      else if (vinoVacia(t, c.tablas[t])) badge = '<span class="badge badge--danger">vino vacía: vale como si no hubiera venido</span>';
      else if (c.faltantesPorTabla[t]) badge = `<span class="badge badge--danger">le faltan ${esc(c.faltantesPorTabla[t].join(', '))}</span>`;
      else badge = `<span class="badge badge--success">${fmtInt(c.tablas[t].length)} filas</span>`;
      return `<tr><td><code>${esc(t)}</code></td>
        <td class="text-sm text-muted">${esc(def.label)}</td>
        <td>${badge}</td></tr>`;
    }).join('');
    const otras = c.noUsadas || [];
    return `
      ${state.paquete?.mesesConPagos?.length ? `<p class="form-hint">Meses con pagos en el acumulado: ${esc(state.paquete.mesesConPagos.map(periodToLabel).join(', '))}.</p>` : ''}
      <table>${filas}</table>
      ${otras.length ? `<p class="form-hint">También vinieron ${otras.length} tablas que esta versión no usa: ${esc(otras.join(', '))}.</p>` : ''}
      ${state.paquete?.colsRlDerivadas ? '<p class="form-hint">El paquete no trae rl_columnas: las columnas del acumulado se deducen de las que tienen algún valor.</p>' : ''}`;
  }

  /** Los archivos que se soltaron y ningún control sabe leer (un PDF, una nota): se nombran, para que nadie crea que se usaron. */
  function htmlNoUsados() {
    const nombres = [...new Set(state.noUsados)];
    if (!nombres.length) return '';
    const TOPE = 12;
    const uno = nombres.length === 1;
    const lista = nombres.slice(0, TOPE).map(esc).join(', ') + (nombres.length > TOPE ? ` y ${nombres.length - TOPE} más` : '');
    const motivos = nombres.map(n => state.porQueNo[n]).filter(Boolean);
    return `<div class="paq-item js-no-usados" role="status"><span class="paq-marca" aria-hidden="true">–</span>
      <div class="paq-item__txt"><strong>No usé ${uno ? 'este archivo' : 'estos archivos'}: ${lista}</strong><span>Ningún control ${uno ? 'lo' : 'los'} leyó.</span>${
        motivos.length ? `<details><summary class="text-sm">Por qué</summary><ul class="text-sm">${motivos.map(m => `<li>${esc(m)}</li>`).join('')}</ul></details>` : ''}</div></div>`;
  }

  /** Qué controles de este cliente leen un tipo de archivo del período. */
  const lee = (c, kind) => (NECESIDADES[c.id]?.archivos || []).includes(kind) || kind in (NECESIDADES[c.id]?.archivosOpcionales || {});
  const quienesLeen = (kind) => controles.filter(c => lee(c, kind)).map(nombreDe);
  const tiposEnUso = () => Object.keys(ARCHIVOS_PERIODO).filter(k => quienesLeen(k).length);

  /** El botón que abre el selector de archivos de un tipo (la etiqueta lleva adentro el <input>, así anda con el teclado). */
  const botonArchivo = (kind, texto) => `
    <label class="btn btn--secondary btn--sm paq-elegir">${esc(texto)}<input type="file" class="sr-only js-archivo-input" data-kind="${esc(kind)}"
      accept="${esc([...new Set([...ARCHIVOS_PERIODO[kind].acepta.split(','), '.zip'])].join(','))}" ${ARCHIVOS_PERIODO[kind].varios ? 'multiple' : ''} aria-label="${esc(`${texto}: ${ARCHIVOS_PERIODO[kind].label}`)}"></label>`;

  /** Los archivos del mes ya cargados, para la columna del costado. */
  const htmlArchivosCargados = () => tiposEnUso().filter(k => state.archivos[k].length).map(kind => `
        <div class="paq-cargado js-archivo" data-kind="${esc(kind)}">
          <strong>${esc(ARCHIVOS_PERIODO[kind].label)}</strong>
          ${state.archivos[kind].map((a, i) => `<span class="paq-cargado__archivo"><span>${esc(a.nombre)}</span> <button type="button" class="rsm-link js-quitar-archivo" data-kind="${esc(kind)}" data-i="${i}" aria-label="Quitar ${esc(a.nombre)}">Quitar</button></span>`).join('')}
          ${ARCHIVOS_PERIODO[kind].varios ? botonArchivo(kind, 'Sumar otro') : ''}
        </div>`).join('');

  /** Los que faltan y a quién le faltan, y los que la app no reconoce. */
  function htmlArchivosPendientes(est) {
    const noVan = new Set(est.filter(e => state.carga && e.estado === 'no_puede').map(e => e.ctrl.id));
    // Un archivo que sólo leen controles que este paquete no deja correr no se pide.
    const sirve = (k) => !state.archivos[k].length && controles.some(c => !noVan.has(c.id) && lee(c, k));
    const faltan = tiposEnUso().filter(sirve).map(kind => {
      const leen = quienesLeen(kind);
      return `
        <div class="paq-item paq-item--warn js-archivo" data-kind="${esc(kind)}">
          <span class="paq-marca" aria-hidden="true">▲</span>
          <div class="paq-item__txt"><strong>${esc(ARCHIVOS_PERIODO[kind].label)}<span class="js-que-archivo" data-kind="${esc(kind)}"></span></strong>
            <span>Falta. Lo ${leen.length === 1 ? 'espera' : 'esperan'}: ${esc(enLista(leen))}.</span>
          </div>
          ${botonArchivo(kind, 'Elegir archivo')}
        </div>`;
    }).join('') + htmlF572Anterior(est);
    const dudosos = state.sinReconocer.map((a, i) => `
      <div class="paq-item paq-item--info js-sin-reconocer">
        <span class="paq-marca" aria-hidden="true">?</span>
        <div class="paq-item__txt"><strong>${esc(a.nombre)}</strong><span>No lo reconozco. ¿Qué es?</span>${
          state.porQueNo[a.nombre] ? `<details class="paq-ayuda"><summary>Por qué</summary><p>${esc(state.porQueNo[a.nombre])}</p></details>` : ''}</div>
        <div class="paq-opciones">${a.opciones.map(k => `<button type="button" class="btn btn--secondary btn--sm js-es" data-i="${i}" data-kind="${esc(k)}">${esc(ES_UN[k] || ARCHIVOS_PERIODO[k].label)}</button>`).join('')}
          <button type="button" class="btn btn--sm btn--ghost js-es" data-i="${i}" data-kind="">No es del mes</button></div>
      </div>`).join('');
    return faltan || dudosos ? `<section class="paq-panel"><header class="paq-panel__cab"><h3>Archivos del período</h3></header>${dudosos}${faltan}</section>` : '';
  }

  /**
   * Con el F.572 del mes ya cargado, se ofrece sumar el del mes anterior: SIRADIG dice qué cambió cada empleado de uno a
   * otro (pedido de Guille, 29/12/2026, D-229). No frena nada.
   */
  function htmlF572Anterior(est) {
    const zips = state.archivos.siradig;
    if (!zips.length || !est.some(e => e.ctrl.id === 'm4p_siradig' && CORREN.has(e.estado))) return '';
    if (zips.length > 1 && presentacionesDelZip(zips, Number(state.period.slice(0, 4))).anterior) return '';
    return `
        <div class="paq-item js-f572-anterior">
          <span class="paq-marca" aria-hidden="true">+</span>
          <div class="paq-item__txt"><strong>ZIP del F.572 del mes anterior</strong>
            <span>${zips.length > 1 ? 'Entre los ZIP cargados no hay uno del mes anterior: son del mismo mes, o no dicen cuándo se bajaron de ARCA.'
              : 'Opcional. Si lo sumás, SIRADIG te muestra qué cambió cada empleado de un mes al otro.'}</span></div>
          ${botonArchivo('siradig', 'Elegir archivo')}
        </div>`;
  }

  function htmlEmpresas() {
    if (AXTON) return '';   // cada bajada es de una sola empresa
    const base = state.paquete?.empresasDeLaBase || [];
    if (base.length <= 1) return '';
    return `
      <div class="paq-periodo" role="group" aria-label="Empresas de la base">
        <span class="form-label">Empresas de la base</span>
        <div class="paq-empresas">
          ${base.map(e => `<label class="text-sm"><input type="checkbox" class="js-empresa" value="${esc(e)}" ${state.empresas.includes(e) ? 'checked' : ''}> ${esc(e)}</label>`).join('')}
        </div>
        <span class="form-hint">Sin ninguna marcada se controlan todas juntas.</span>
      </div>`;
  }

  /**
   * Los parámetros que usa un control, con su valor y de dónde sale: la norma,
   * el cliente o una empresa de la base (que pisa al cliente para sus legajos).
   */
  function htmlParametrosDe(ctrlId) {
    const nombres = Object.keys(PARAM_DEFS).filter(k => PARAM_DEFS[k].controles.includes(ctrlId) && (!AXTON || PARAMETROS_EN_AXTON.includes(k)));
    if (!nombres.length) return '';
    const p = state.paquete;
    const porEmpresa = p ? p.parametrosPorNivel().filter(d => String(d.origen).startsWith('empresa ')) : [];
    const valor = (nombre, v) => {
      // Sin parámetro, el neto es el concepto de siempre (9000): se dice el número, no "—".
      if (nombre === 'neto_por_concepto' && (v === null || v === undefined)) return META4_ANCLAS.neto.ids.join('/');
      if (PARAM_DEFS[nombre].tipo !== 'legajos') return textoValor(v);
      const n = (v || []).length;
      return n ? `${n} cargado${n === 1 ? '' : 's'}` : 'ninguno';
    };
    const chip = (texto, origen) => {
      const badge = origen === 'norma' ? 'neutral' : origen === 'cliente' ? 'primary' : 'warning';
      return `<span class="badge badge--${badge}" style="white-space:normal;">${esc(texto)} · ${esc(origen)}</span>`;
    };
    const chips = [];
    for (const nombre of nombres) {
      const def = PARAM_DEFS[nombre];
      const v = p ? p.parametros.valores[nombre] : def.default;
      const origen = p?.parametros.origen[nombre] ? 'cliente' : 'norma';
      const local = def.soloLocal && (v || []).length ? ' (sólo en esta PC)' : '';
      // Lo que es igual a la regla general no se muestra: sólo lo que este cliente hace distinto.
      if (origen !== 'norma') chips.push(chip(`${def.label}: ${valor(nombre, v)}${local}`, origen));
      for (const d of porEmpresa.filter(x => x.nombre === nombre)) chips.push(chip(`${def.label}: ${valor(nombre, d.valor)}`, d.origen));
    }
    if (!chips.length) return '';
    return `<span class="text-sm text-muted">Parámetros que usa:</span> ${chips.join(' ')}
      <button type="button" class="btn btn--ghost btn--sm js-cambiar-param" style="margin-left:var(--sp-1);">cambiar</button>`;
  }

  /** El campo del concepto del neto (01 y 17), dentro del control que lo muestra primero. */
  function htmlPideNeto(e, frenado) {
    const dis = frenado ? 'disabled' : '';
    // Lo que tiene cargado una empresa no lo arregla el concepto del cliente: se dice dónde corregirlo.
    const diag = state.paquete ? diagnosticoNeto(state.paquete, state.period) : { cliente: true, empresas: [] };
    const deEmpresas = diag.empresas.map(x => `La empresa ${x.empresa} tiene cargado ${x.concepto == null ? 'el 9000 (la norma)' : `el concepto ${x.concepto}`} como neto, que no está en el paquete: corregilo desde el editor de parámetros (Parámetros del cliente, nivel empresa ${x.empresa}).`);
    const avisoEmpresas = deEmpresas.length
      ? `<div class="text-sm js-neto-empresas" style="margin-bottom:var(--sp-2);">${deEmpresas.map(esc).join('<br>')}
          <button type="button" class="btn btn--ghost btn--sm js-cambiar-param" style="margin-left:var(--sp-1);">abrir el editor</button></div>`
      : '';
    if (!diag.cliente) {
      return `<div style="margin-top:var(--sp-2);padding:var(--sp-3);border-radius:var(--radius-sm);background:var(--color-warning-bg);">${avisoEmpresas}</div>`;
    }
    return `
      <div style="margin-top:var(--sp-2);padding:var(--sp-3);border-radius:var(--radius-sm);background:var(--color-warning-bg);">
        ${avisoEmpresas}
        <div class="text-sm" style="margin-bottom:var(--sp-2);">${esc(e.motivos.join('; '))}. ¿En qué concepto se graba el neto de este cliente?</div>
        <div style="display:grid;grid-template-columns:minmax(140px,180px) 1fr;gap:var(--sp-2) var(--sp-3);align-items:center;">
          <label class="form-label" for="js-neto-concepto" style="margin:0;">Concepto del neto</label>
          <input type="number" min="1" step="1" id="js-neto-concepto" class="form-input js-neto-concepto" style="max-width:180px;" value="${esc(state.netoBorrador.concepto)}" placeholder="número de concepto" ${dis}>
          <label class="form-label" for="js-neto-motivo" style="margin:0;">Por qué es distinto</label>
          <input type="text" id="js-neto-motivo" class="form-input js-neto-motivo" value="${esc(state.netoBorrador.motivo)}" placeholder="por qué este cliente no usa el 9000 (obligatorio)" ${dis}>
        </div>
        ${state.netoError ? `<div role="alert" class="alert alert--danger" style="margin-top:var(--sp-2);">${esc(state.netoError)}</div>` : ''}
        <div style="display:flex;gap:var(--sp-3);align-items:center;flex-wrap:wrap;margin-top:var(--sp-2);">
          <button type="button" class="btn btn--secondary btn--sm js-neto-guardar" ${dis}>Guardar para el cliente</button>
          <span class="form-hint" style="margin:0;">Queda como parámetro del cliente, vale para todos los controles que miran el neto y viaja en la configuración del equipo.</span>
        </div>
      </div>`;
  }

  /** Lo que se dice de un control: una sola línea con lo que le falta o su salvedad. */
  function detalleDe(e, frenado, hostNeto) {
    if (e.estado === 'listo_con_menos') return `<div class="paq-ctrl__nota">${esc(capitalizar(e.sinMirar.join('; ')))}.</div>`;
    if (e.estado === 'no_puede') return `<div class="paq-ctrl__nota">${esc(capitalizar(e.motivos.join('; ')))}.${e.pedirDeNuevo ? ` ${esc(REPEDIR)}` : ''}</div>`;
    if (e.estado !== 'necesita_dato') return '';
    if (e.pide.includes('tope')) return `<div class="paq-ctrl__nota">${esc(capitalizar(e.motivos.join('; ')))}. Se escribe arriba, en «Tope de aportes».</div>`;
    const archivos = (e.faltanArchivos || []).length
      ? `<div class="paq-ctrl__nota js-pide-archivos">Falta: ${esc(e.faltanArchivos.map(k => ARCHIVOS_PERIODO[k]?.label || k).join('; '))}.</div>` : '';
    const neto = !e.pide.includes('neto') ? ''
      : hostNeto === e.ctrl.id ? htmlPideNeto(e, frenado)
        : `<div class="paq-ctrl__nota">Espera lo mismo que ${esc(nombreDe(CONTROL_REGISTRY[hostNeto]))}: el concepto del neto.</div>`;
    return archivos + neto;
  }

  function htmlControl(e, frenado, hostNeto) {
    const { ctrl, estado } = e;
    const elegible = estado !== 'no_puede' && !frenado;
    const nombre = nombreDe(ctrl);
    const parametros = htmlParametrosDe(ctrl.id);
    return `
      <li class="paq-ctrl js-control" data-control="${esc(ctrl.id)}" data-estado="${esc(estado)}">
        <input type="checkbox" class="js-ctrl" id="ctrl-${esc(ctrl.id)}" value="${esc(ctrl.id)}" ${elegible ? '' : 'disabled'} ${elegible && estaTildado(e) ? 'checked' : ''}>
        <div class="paq-ctrl__txt">
          <label for="ctrl-${esc(ctrl.id)}" title="${esc(ctrl.description)}">${esc(nombre)}</label>
          ${detalleDe(e, frenado, hostNeto)}
          ${parametros ? `<div class="paq-ctrl__params">${parametros}</div>` : ''}
        </div>
        <button type="button" class="guide-link" data-guide="${esc(ctrl.id)}" aria-label="Ver la guía de ${esc(nombre)}">▶ Guía</button>
      </li>`;
  }

  function htmlQueCorre(est, frenado) {
    const hostNeto = est.find(e => e.estado === 'necesita_dato' && e.pide.includes('neto'))?.ctrl.id || null;
    const grupos = ORDEN_GRUPOS.map(k => {
      const del = est.filter(e => grupoDe(e) === k);
      if (!del.length) return '';
      const g = (AXTON ? ESTADOS_AXTON : ESTADOS)[k];
      return `
        <details class="paq-grupo paq-grupo--${g.tono} js-grupo" data-estado="${k}" ${state.abiertos.has(k) ? 'open' : ''}>
          <summary><span class="paq-marca" aria-hidden="true">${g.marca}</span><b>${del.length}</b> <strong>${esc(del.length === 1 ? g.uno : g.titulo)}</strong>
            <span class="paq-grupo__sub">${esc(g.sub)}</span></summary>
          <ul>${del.map(e => htmlControl(e, frenado, hostNeto)).join('')}</ul>
        </details>`;
    }).join('');
    const noAplica = est.flatMap(e => (e.noAplica || []).map(t => `<p class="js-no-aplica"><b>${esc(nombreDe(e.ctrl))}:</b> ${esc(t)}.</p>`)).join('');
    return AXTON ? `<div class="paq-grupos">${grupos}</div>` : `<div class="paq-grupos">${grupos}</div>
      <div class="paq-panel__pie">${noAplica}<p>Todavía no están en la app: ${esc(TODAVIA_NO.map(([num, nom]) => nom || `el ${num} del catálogo`).join(' y '))}.</p></div>`;
  }

  /** "Corren 17 de 21 · 3 esperan algo y salen «sin controlar» · 1 no se puede con este paquete" */
  function textoDelPie(est, elegidos, esperan, frenado) {
    if (frenado) return 'No corre ninguno: el paquete es de otro cliente.';
    const son = (k) => est.filter(e => grupoDe(e) === k).length;
    const no = son('no_puede'), todavia = son('todavia'), dudas = state.sinReconocer.length;
    return [
      `<b>Corren ${elegidos.length} de ${est.length}</b>`,
      esperan.length ? `${esperan.length} ${esperan.length === 1 ? 'espera algo y va a salir' : 'esperan algo y van a salir'} «sin controlar»` : '',
      no ? (AXTON ? `a ${no} no ${no === 1 ? 'le' : 'les'} alcanza con lo que subiste` : `${no} no se ${no === 1 ? 'puede' : 'pueden'} con este paquete`) : '',
      todavia ? `${todavia} todavía no ${todavia === 1 ? 'corre' : 'corren'} con Axton` : '',
      dudas ? `falta decir qué ${dudas === 1 ? 'es 1 archivo' : `son ${dudas} archivos`}` : '',
    ].filter(Boolean).join(' · ');
  }

  /** Los avisos. En Axton la lectura deja muchos: a la vista van los que hay que mirar y el resto, plegado. */
  function htmlAvisos() {
    const uno = (a) => `<div class="alert alert--warning">${icon('aviso')} <div>${esc(a)}</div></div>`;
    const todos = avisos();
    if (!AXTON) return todos.map(uno).join('');
    const mirar = todos.filter(a => /REVISAR/.test(a) || state.carga.errores.includes(a));
    const resto = todos.filter(a => !mirar.includes(a));
    return mirar.map(uno).join('') + (resto.length ? `<details class="paq-tablas js-avisos-lectura"><summary>Cómo se leyeron los reportes: ${resto.length} ${resto.length === 1 ? 'nota' : 'notas'}</summary>
      <ul>${resto.map(a => `<li>${esc(a)}</li>`).join('')}</ul></details>` : '');
  }

  /** Antes de tener con qué correr, la barra está igual y dice qué falta: sin ella no se sabía cómo seguir (D-215). */
  function htmlBarraSinCargar() {
    const pasar = state.paqueteMeta4 && client.sourceSystem === 'meta4';
    return `
          <div class="paq-barra">
            <span class="js-pie">${pasar ? '<b>Es el paquete de Meta4.</b>' : `<b>Todavía no corre ningún control.</b> ${AXTON
              ? 'Falta subir los reportes de Axton: como mínimo, el Tabulado del mes.' : 'Falta subir el paquete de Meta4: la carpeta o su ZIP.'}`}</span>
            ${pasar ? '<button class="btn btn--primary js-pasar-a-meta4">Seguir en Paquete Meta4</button>'
              : '<button class="btn btn--primary js-run" disabled>▶ Correr los controles</button>'}
          </div>`;
  }

  function render() {
    if (seFue()) return;
    const c = state.carga;
    const rotas = tablasRotas(c);
    const est = estadoControles();
    const frenado = frenoPorCliente();
    const tildados = frenado ? [] : est.filter(estaTildado);
    const elegidos = tildados.filter(e => CORREN.has(e.estado));
    const esperan = tildados.filter(e => e.estado === 'necesita_dato');
    // Cada cambio redibuja todo: sin esto, tildar un control del final volvía la pantalla arriba.
    const scroll = root.querySelector('.page-content')?.scrollTop || 0;

    root.innerHTML = `
      <div class="page-content paq">
        <div class="paq-cabeza"><h1>${TITULO}</h1>
        ${client.sourceSystem === 'meta4' ? `<p class="paq-nota">${AXTON ? `¿Es la carpeta de la extracción de Meta4? <a href="#/paquete-meta4/${client.id}">Ir al Paquete Meta4</a>`
          : `¿Este mes se liquidó en Axton? <a href="#/paquete-axton/${client.id}">Subir los reportes de Axton</a>`}</p>` : ''}</div>

        ${c ? `<div class="paq-cuerpo">
          <aside class="paq-lado" aria-label="Ya cargado">${htmlYaCargado(frenado)}</aside>
          <div class="paq-centro">${htmlCentro(est, frenado, rotas)}</div>
        </div>
        <div class="js-parametros"></div>` : `${htmlZona()}${htmlAlertasDeCarga()}${htmlNoUsados()}
          ${htmlArchivosCargados() && `<section class="paq-panel"><header class="paq-panel__cab"><h3>Ya cargado</h3></header>${htmlArchivosCargados()}</section>`}
          ${state.sinReconocer.length || Object.values(state.archivos).some(a => a.length) ? htmlArchivosPendientes(est) : ''}
          ${AXTON ? '' : '<div class="js-parametros"></div>'}`}

        ${c ? `
          <div class="paq-barra">
            <span class="js-pie">${textoDelPie(est, elegidos, esperan, frenado)}</span>
            <button class="btn btn--primary js-run" ${elegidos.length && !frenado ? '' : 'disabled'}>▶ Correr ${elegidos.length} control${elegidos.length === 1 ? '' : 'es'}</button>
          </div>` : htmlBarraSinCargar()}
      </div>`;
    root.querySelector('.page-content').scrollTop = scroll;
    const slot = root.querySelector('.js-parametros');
    if (slot) {
      renderMeta4ParametrosEditor(slot, {
        config: parametros,
        estado: state.params,
        empresas: AXTON ? [] : state.paquete?.empresasDeLaBase || [],
        ...(AXTON ? { solo: PARAMETROS_EN_AXTON } : {}),
        onSave: async (cfg) => {
          await saveControlConfig(client.code, PARAMETROS_CONFIG_ID, { params: cfg });
          parametros = cfg;
          // Un parámetro cambia qué puede correr (neto_por_concepto) y los avisos: se redibuja todo.
          const esperaban = esperanAlgo();
          rearmar();
          tildarLosQueYaPueden(esperaban);
          if (seFue() || state.corriendo) return;
          conElFoco(render);
        },
      });
    }
    wire();
  }

  /** Redibuja sin sacar al analista del campo en el que ya estaba escribiendo. */
  function conElFoco(redibujar) {
    const antes = document.activeElement, foco = root.contains(antes) ? antes.dataset.foco : null;
    redibujar();
    const ahora = foco && root.querySelector(`[data-foco="${foco}"]`);
    if (!ahora) return;
    if (ahora.type === 'text') ahora.value = antes.value;
    ahora.focus({ preventScroll: true });
  }

  /** Dónde se suelta todo. Con el paquete cargado va al costado y ocupa lo justo. */
  function htmlZona() {
    const c = state.carga;
    const texto = !c ? (AXTON
      ? ['Soltá acá los reportes que bajaste de Axton', 'De cada mes, el Tabulado y el Totales de Concepto (Listado Tabular). Del mes que controlás, sumá los que tengas: legajos, acreditación, novedades, conceptos fijos, asiento y los de Ganancias. Sueltos o en un ZIP: se reconocen por lo que traen, no por el nombre. Se leen en tu navegador y no se guardan, sólo los resultados.']
      : ['Soltá acá todo lo del mes', 'La carpeta del paquete (la de «Controles automáticos») o su ZIP, la planilla del cliente, el archivo del banco y el ZIP de ARCA, juntos o de a uno. Se leen en tu navegador y no se guardan, sólo los resultados.'])
      : AXTON ? ['Sumá más reportes', 'Uno con el mismo nombre reemplaza al anterior.']
        : ['Sumá otro archivo', `O soltá otra carpeta para reemplazar ${c.carpeta || 'el paquete'}.`];
    return `
        <div class="paq-zona ${c ? 'paq-zona--chica' : ''} js-drop">
          ${c ? '' : `<span class="paq-zona__icono" aria-hidden="true">${icon('paquete', '26px')}</span>`}
          <div class="paq-zona__txt file-drop__text"><strong>${texto[0]}</strong> <span>${esc(texto[1])}</span></div>
          <label class="btn btn--sm paq-elegir btn--${c || state.paqueteMeta4 ? 'secondary' : 'primary'}">Elegir la carpeta<input type="file" class="sr-only js-input" webkitdirectory multiple></label>
          <label class="btn btn--secondary btn--sm paq-elegir">Elegir archivos<input type="file" class="sr-only js-input-sueltos" multiple></label>
        </div>`;
  }

  /** La columna del costado (pedido de Guille, 29/12/2026, D-229): lo que ya está no ocupa el lugar de lo que falta hacer. */
  function htmlYaCargado(frenado) {
    return `
          <section class="paq-panel"><header class="paq-panel__cab"><h3>Ya cargado</h3></header>
            ${htmlIdentificacion(frenado)}
            ${htmlArchivosCargados()}
            <div class="paq-cargado">
              <label class="form-label" for="js-period">Período a controlar</label>
              <input type="month" id="js-period" class="form-input" value="${esc(state.period)}">
            </div>
            ${AXTON && !pideTope() ? htmlTope() : ''}
            ${htmlEmpresas()}
          </section>
          ${htmlZona()}
          ${state.restaurado ? `<p class="paq-nota js-sigue-cargado" role="status">${AXTON ? 'Son los reportes' : 'Es el paquete'} de la corrida que acabás de ver. ${AXTON ? 'Quedan cargados' : 'Queda cargado'} mientras no cierres ni recargues esta pestaña.</p>` : ''}`;
  }

  /** El tope va en el medio mientras falta, o si el que se escribió no sirve; una vez guardado pasa al costado. */
  const pideTope = () => !topes[state.period] || !!state.topeError;

  function htmlAlertasDeCarga() {
    const c = state.carga;
    return `
        ${state.errorCarga ? `<div role="alert" class="alert alert--danger js-error-carga">${icon('aviso')} <div>${esc(state.errorCarga)}${c ? ` Sigue cargado el paquete que estaba${c.carpeta ? ` (${esc(c.carpeta)})` : ''}.` : ''}</div></div>` : ''}
        ${state.avisosArchivos.map(a => `<div role="alert" class="alert alert--warning">${icon('aviso')} <div>${esc(a)}</div></div>`).join('')}
        ${state.paqueteMeta4 ? `<div role="alert" class="alert alert--warning js-es-de-meta4">${icon('aviso')} <div><strong>Lo que subiste es el paquete de Meta4.</strong> ${client.sourceSystem === 'meta4'
          ? `Esta pantalla lee los reportes de Axton. Podés pasar a Paquete Meta4 con lo que ya cargaste.${c ? ' <button type="button" class="btn btn--secondary btn--sm js-pasar-a-meta4">Seguir en Paquete Meta4</button>' : ''}`
          : `${esc(client.name)} está cargado como cliente de Axton: fijate que sea el cliente correcto.`}</div></div>` : ''}`;
  }

  function htmlCentro(est, frenado, rotas) {
    return `
        ${htmlAlertasDeCarga()}
        ${frenado ? `<div role="alert" class="alert alert--danger js-freno"><div><strong>No se puede correr: el paquete es de otro cliente.</strong> ${esc(frenado)}</div></div>` : ''}
        ${rotas.length ? `<div role="alert" class="alert alert--danger js-tablas-rotas">${icon('aviso')} <div><strong>El paquete no llegó entero.</strong> ${rotas.map(esc).join('<br>')}<br>Bajá la carpeta de nuevo y volvé a soltarla. En SharePoint, entrá a la carpeta y tocá «Descargar» sin elegir ningún archivo: si los elegís, puede bajar sólo una parte. Si sigue igual, ${esc(REPEDIR.charAt(0).toLowerCase() + REPEDIR.slice(1))}</div></div>` : ''}
        ${htmlNoEntraron()}
        ${state.abiertos.has('tablas') ? `<div class="paq-tablas js-tablas">${AXTON ? htmlMesesAxton() : htmlTablas()}</div>` : ''}
        ${htmlAvisos()}
        ${htmlNoUsados()}
        ${AXTON && pideTope() ? `<section class="paq-panel">${htmlTope()}</section>` : ''}
        ${htmlArchivosPendientes(est)}
        <section class="paq-panel"><header class="paq-panel__cab"><h3>Qué va a correr</h3></header>${htmlQueCorre(est, frenado)}</section>`;
  }

  /** Guarda el concepto del neto como el parámetro neto_por_concepto del cliente, con su motivo (P3). */
  async function guardarNeto() {
    const concepto = String(root.querySelector('.js-neto-concepto')?.value ?? '').trim();
    const motivo = String(root.querySelector('.js-neto-motivo')?.value ?? '').trim();
    state.netoBorrador = { concepto, motivo };
    // D-111: con un paquete de otro cliente tampoco se guarda nada, aunque el botón se habilite por otro lado.
    if (frenoPorCliente()) { state.netoError = 'No se guardó: el paquete es de otro cliente.'; render(); return; }
    const v = validarNetoParaGuardar(concepto, motivo, state.paquete);
    state.netoError = v.error || null;
    if (state.netoError) { render(); return; }
    const n = v.valor;
    const cfg = JSON.parse(JSON.stringify(parametros || {}));
    cfg.cliente = { ...(cfg.cliente || {}), neto_por_concepto: n };
    cfg.motivos = { ...(cfg.motivos || cfg._motivos || {}), neto_por_concepto: v.motivo };
    delete cfg._motivos;
    const esperaban = esperanAlgo();
    try {
      await saveControlConfig(client.code, PARAMETROS_CONFIG_ID, { params: cfg });
    } catch (err) {
      state.netoError = `No se pudo guardar. ${mensajeError(err)}`;
      render();
      return;
    }
    parametros = cfg;
    state.netoBorrador = { concepto: '', motivo: '' };
    rearmar();
    tildarLosQueYaPueden(esperaban);
    showToast(`Guardado para ${client.name}: el neto se toma del concepto ${n}.`, 'success');
    render();
  }

  /** Lee el paquete y deja la pantalla como corresponde a lo que trae. No redibuja: lo hace `recibir()`. */
  async function cargar(files, carpeta = null) {
    if (!files.length) return false;
    const reemplaza = !!state.carga;
    // El acumulado de un cliente grande pesa más de 100 MB: se lee por partes y
    // la pantalla muestra por dónde va, en vez de quedar congelada.
    const texto = root.querySelector('.file-drop__text');
    const avance = (archivo, x) => {
      if (texto) texto.innerHTML = `<strong>Leyendo ${esc(archivo)}…</strong> ${Math.round(x * 100)} %`;
    };
    try {
      state.carga = await leerCarga(files, { onProgress: avance, carpeta });
    } catch (err) {
      // Queda escrito en la pantalla y no en un cartel que se va: hay que saber qué paquete está cargado antes de correr.
      state.errorCarga = `No se pudo leer la carpeta. ${mensajeError(err)}`;
      return false;
    }
    const r = state.carga.resumen;
    state.nombre = leerNombreCarpeta(state.carga.carpeta);
    // El período a controlar sale del paquete (resumen.json, o el nombre de la carpeta); sigue editable.
    if (r?.period) state.period = r.period;
    else if (state.nombre?.period) state.period = state.nombre.period;
    state.netoError = null;
    state.restaurado = false;
    // Los archivos del período son de un paquete y de un período: con otro paquete se vuelven a cargar.
    if (reemplaza) {
      for (const k of Object.keys(state.archivos)) state.archivos[k] = [];
      state.sinReconocer = []; state.noUsados = [];
    }
    // Si el paquete se pidió para una empresa de una base compartida, arranca marcada.
    state.empresas = r?.empresa ? String(r.empresa).split(',').map(s => s.trim()).filter(Boolean) : [];
    rearmar();
    // Una empresa del pedido que no aparece en la historia de empresas no se
    // descarta en silencio: se avisa, y se sigue con las que sí están.
    const base = state.paquete.empresasDeLaBase;
    const ausentes = state.empresas.filter(e => !base.includes(e));
    state.avisoEmpresas = ausentes.length
      ? `La extracción se pidió para la empresa ${state.empresas.join(', ')}, pero ${ausentes.join(', ')} no aparece en la historia de empresas del paquete.`
        + (ausentes.length === state.empresas.length ? ' Se controlan todas las empresas juntas: elegí la que corresponde abajo.' : '')
      : null;
    if (ausentes.length) { state.empresas = state.empresas.filter(e => base.includes(e)); rearmar(); }
    const est = estadoControles();
    state.destildados = new Set();
    state.abiertos = new Set(['necesita_dato', 'listo_con_menos', ...(est.filter(e => e.estado === 'no_puede').length > 3 ? [] : ['no_puede'])]);
    return true;
  }

  /**
   * Si lo que se soltó es un paquete y no una tabla suelta. Con un paquete ya cargado sólo lo reemplaza otra carpeta, o
   * archivos que traigan el resumen o el acumulado: un CSV solo borraría lo cargado y dejaría todo sin poder correr.
   */
  function esUnPaquete(files, deCarpeta) {
    const tablas = files.map(f => tablaDeArchivo(f.name)).filter(t => t === 'resumen' || PAQUETE_TABLAS[t]);
    return tablas.length > 0 && (!state.carga || deCarpeta || tablas.includes('resumen') || tablas.includes('acumulado_largo'));
  }

  /** Los reportes de Axton que se soltaron. Se leen de a uno: el Totales de un mes tarda unos segundos y la pantalla dice por dónde va. */
  async function recibirAxton(recibidos) {
    const esDeMeta4 = recibidos.some(f => ['resumen', 'acumulado_largo'].includes(tablaDeArchivo(f.name)));
    if (esDeMeta4) state.paqueteMeta4 = recibidos.filter(f => tablaDeArchivo(f.name));
    const files = esDeMeta4 ? recibidos.filter(f => !tablaDeArchivo(f.name)) : recibidos;
    state.restaurado = false;
    const esperaban = esperanAlgo();
    const vistos = new Set();
    const visibles = files.filter(f => !/^(~\$|\.)/.test(f.name));   // los temporales que deja un Excel abierto
    for (const [i, f] of visibles.entries()) {
      const texto = root.querySelector('.file-drop__text');
      if (texto) texto.innerHTML = `<strong>Leyendo ${esc(f.name)}…</strong> ${i + 1} de ${visibles.length}`;
      await new Promise(r => setTimeout(r));
      if (seFue()) return;
      let nombre = f.name;
      for (let n = 2; vistos.has(nombre); n++) nombre = f.name.replace(/(\.[^.]*)$/, ` (${n})$1`);
      vistos.add(nombre);
      // «Tabulado.xlsx» de octubre.zip y el de noviembre.zip son dos archivos: el segundo no reemplaza al primero.
      const ruta = f.webkitRelativePath || '';
      if (ruta && state.rutas[nombre] && state.rutas[nombre] !== ruta) nombre = `${ruta.split('/').at(-2)} - ${nombre}`;
      state.rutas[nombre] = ruta;
      state.recibidos.set(nombre, f);
      const delBanco = !ES_EXCEL.test(f.name) && ARCHIVOS_PERIODO.acreditacion.acepta.split(',').includes(`.${f.name.split('.').pop().toLowerCase()}`);
      if (/\.zip$/i.test(f.name)) { await sumarArchivos('siradig', [{ name: nombre, arrayBuffer: () => f.arrayBuffer() }]); continue; }
      if (!ES_EXCEL.test(f.name) && !delBanco) { state.noUsados.push(nombre); continue; }
      // Uno con el mismo nombre reemplaza al anterior, haya sido lo que haya sido.
      const queda = (x) => x.nombre !== nombre;
      state.reportes = state.reportes.filter(queda);
      state.archivos.acreditacion = state.archivos.acreditacion.filter(queda);
      state.sinReconocer = state.sinReconocer.filter(queda);
      state.noUsados = state.noUsados.filter(x => x !== nombre);
      let bytes;
      try { bytes = new Uint8Array(await f.arrayBuffer()); }
      catch (err) { state.avisosArchivos.push(`No se pudo leer ${nombre}: ${mensajeErrorSeguido(err)}`); continue; }
      if (delBanco) {   // un .txt no dice qué es: se pregunta, igual que en el Paquete Meta4
        state.sinReconocer.push({ nombre, bytes, opciones: ['acreditacion'] });
        continue;
      }
      const leido = leerArchivoAxton({ name: nombre, bytes });
      if (!leido.reporte) {   // no es un reporte de Axton: puede ser la planilla del cliente
        state.porQueNo[nombre] = leido.error;
        if (tiposEnUso().includes('planilla')) state.sinReconocer.push({ nombre, bytes, opciones: ['planilla'] });
        else state.noUsados.push(nombre);
      }
      else if (leido.reporte === 'acreditacion' && !leido.error) {
        state.archivos.acreditacion.push({ nombre, bytes, mes: leido.period });
      } else state.reportes.push(leido);
    }
    // El mes a controlar es el último que trae Tabulado (o Control de Ganancias, si no hay ninguno), salvo que el analista ya haya elegido otro.
    const mesesDe = (rep) => state.reportes.filter(r => r.reporte === rep && r.period).map(r => r.period).sort();
    const meses = mesesDe('tabulado').length ? mesesDe('tabulado') : mesesDe('controlGanancias');
    if (!state.periodoElegido && meses.length) state.period = meses.at(-1);
    rearmar();
    tildarLosQueYaPueden(esperaban);
    render();
  }

  /** Guarda el tope de aportes del mes, para todos los clientes. */
  async function guardarTope() {
    const escrito = root.querySelector('.js-tope').value;
    const valor = toNum(escrito);
    // Un tope real tiene siete cifras o más: uno más chico es una coma o un punto corrido.
    if (escrito.trim() && !(/^[\s$\d.,]+$/.test(escrito) && valor >= 1e6)) { state.topeError = `No se guardó «${escrito.trim()}»: el tope de aportes es un importe de millones. Revisá los puntos y la coma.`; render(); return; }
    const nuevos = { ...topes };
    if (valor > 0) nuevos[state.period] = valor; else delete nuevos[state.period];
    const esperaban = esperanAlgo();
    try { await setConfig(TOPES_CONFIG, nuevos); }
    catch (err) { state.topeError = `No se pudo guardar. ${mensajeError(err)}`; render(); return; }
    topes = nuevos;
    state.topeError = null;
    rearmar();
    tildarLosQueYaPueden(esperaban);
    render();
  }

  /**
   * Lo que se soltó en la zona, mezclado: los CSV y el resumen.json son del paquete; el resto, archivos del mes. Los ZIP se
   * abren primero; el que queda como ZIP es el de ARCA (`abrirZips`). De los demás, la extensión no alcanza para saber (un .xlsx puede ser la planilla o el
   * del banco) y se pregunta.
   */
  async function recibir(elegidos, carpeta = null) {
    if (!elegidos.length) return;
    const soltoCarpeta = !!carpeta || elegidos.some(f => (f.webkitRelativePath || '').includes('/'));
    const { files, errores } = await abrirZips(elegidos, { onProgress: (nombre) => {
      const texto = root.querySelector('.file-drop__text');
      if (texto) texto.innerHTML = `<strong>Abriendo el ZIP…</strong> ${esc(nombre)}`;
    } });
    if (seFue()) return;
    state.avisosArchivos = errores;
    state.errorCarga = null;
    if (AXTON) { await recibirAxton(files); return; }
    let csv = files.filter(f => tablaDeArchivo(f.name));
    const sueltos = files.filter(f => !tablaDeArchivo(f.name));
    if (esUnPaquete(csv, soltoCarpeta)) {
      if (!await cargar(csv, carpeta)) { render(); return; }
      if (seFue()) return;
      csv = [];
    } else if (soltoCarpeta) {
      showToast('En esa carpeta no hay ningún CSV del paquete. ¿Es la carpeta correcta?', 'warning');
    }
    if (csv.length) {
      state.avisosArchivos.push(`No sumé ${enLista(csv.map(f => f.name))}: las tablas del paquete van juntas. Para cambiarlo, soltá la carpeta entera.`);
    }
    const vistos = new Set();
    for (const f of sueltos) {
      const ext = `.${f.name.split('.').pop().toLowerCase()}`;
      const opciones = tiposEnUso().filter(k => ARCHIVOS_PERIODO[k].acepta.split(',').includes(ext));
      if (!opciones.length) { state.noUsados.push(f.name); continue; }
      // Dos archivos con el mismo nombre en subcarpetas distintas son dos archivos: el segundo se numera, no pisa al primero.
      let nombre = f.name;
      for (let n = 2; vistos.has(nombre); n++) nombre = f.name.replace(/(\.[^.]*)$/, ` (${n})$1`);
      vistos.add(nombre);
      const archivo = { name: nombre, arrayBuffer: () => f.arrayBuffer() };
      if (ext === '.zip') { await sumarArchivos(opciones[0], [archivo]); continue; }
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        state.sinReconocer = [...state.sinReconocer.filter(a => a.nombre !== nombre), { nombre, bytes, opciones }];
        state.noUsados = state.noUsados.filter(x => x !== nombre);
      } catch (err) { state.avisosArchivos.push(`No se pudo leer ${nombre}: ${mensajeErrorSeguido(err)}`); }
    }
    render();
  }

  /** Suma archivos del período de un tipo (bytes en memoria; nada se sube). Uno con el mismo nombre se reemplaza. No redibuja. */
  async function sumarArchivos(kind, files) {
    const leidos = [];
    for (const f of files) {
      try {
        const a = { nombre: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
        if (AXTON && ES_EXCEL.test(f.name)) {   // el listado de Axton dice de qué mes es; otro reporte cargado acá no es del banco
          const { reporte, period } = leerArchivoAxton({ name: a.nombre, bytes: a.bytes });
          if (reporte && reporte !== 'acreditacion') { state.avisosArchivos.push(`${f.name} es ${REPORTES_AXTON[reporte]}, no el archivo de acreditación: sumalo arriba, con los reportes.`); continue; }
          a.mes = period ?? null;
        }
        leidos.push(a);
      }
      catch (err) { state.avisosArchivos.push(`No se pudo leer ${f.name}: ${mensajeErrorSeguido(err)}`); }
    }
    const esperaban = esperanAlgo();
    const nombres = new Set(leidos.map(a => a.nombre));
    state.archivos[kind] = [...(state.archivos[kind] || []).filter(a => !nombres.has(a.nombre)), ...leidos];
    state.noUsados = state.noUsados.filter(n => !nombres.has(n));
    if (AXTON) rearmar();   // el listado de acreditación trae el CBU que mira Datos bancarios
    tildarLosQueYaPueden(esperaban);
  }

  async function correr() {
    if (frenoPorCliente()) return;
    // El cambio de período rearma con una demora: apretar Correr antes mezclaría las tablas de un mes con el otro.
    if (AXTON && state.armadoDe !== state.period) rearmar();
    const tildados = estadoControles().filter(estaTildado);
    if (!tildados.some(e => CORREN.has(e.estado))) return;
    const ids = tildados.map(e => e.ctrl.id);
    // Lo que sigue esperando un archivo o el neto queda en la corrida como «sin controlar», con el motivo: si no, nadie
    // se entera de que faltó.
    const esperan = new Map(tildados.filter(e => !CORREN.has(e.estado)).map(e => [e.ctrl.id, e.motivos.join('; ')]));
    // Qué empresas miró: si el mes se controla de a una, la corrida de una no reemplaza a la de la otra en el inicio.
    // En un cliente que liquida el mismo mes en los dos sistemas, la de Axton y la de Meta4 tampoco se reemplazan.
    const empresas = AXTON ? ['Axton'] : state.empresas.length ? state.empresas : state.paquete.empresasDeLaBase;
    state.corriendo = true;
    try {
      const tol = resolveClientTolerance(client);
      const notes = AXTON ? TITULO : `Paquete Meta4${state.carga.carpeta ? `: ${state.carga.carpeta}` : ''}`
        + (state.empresas.length ? ` · empresa ${state.empresas.join(', ')}` : '');
      const mapping = { paquete: state.paquete, period: state.period, carga: state.carga, archivos: state.archivos, clientCode: client.code };
      // Lo que ya se aceptó en otra corrida vale para ésta: la tarjeta sale del color que después muestran los resultados.
      const [umbral, corridas] = await Promise.all([getConfig('semaforoThresholdPct'), getControlRuns(client.code)]);
      const aceptados = heredarAceptados(corridas, { period: state.period, empresas });
      const avance = seFue() ? null : montarCorridaDePaquete(root, { cliente: client.name, period: state.period, umbral: umbral ?? DEFAULT_SEMAFORO_THRESHOLD_PCT,
        controles: ids.map(id => ({ id, ctrl: CONTROL_REGISTRY[id], label: nombreDe(CONTROL_REGISTRY[id]) })) });
      const results = [];
      for (const controlId of ids) {
        const alaVista = avance && !seFue();
        if (alaVista) { avance.empieza(controlId); await dejarDibujar(); }
        let res;
        if (esperan.has(controlId)) res = { error: `Sin controlar: ${esperan.get(controlId)}.`, controlId, period: state.period };
        else try { res = CONTROL_REGISTRY[controlId].run([], [], mapping); }
        catch { res = { roto: true, error: BROKEN_CONTROL_TEXT }; }
        if (AXTON) res = resultadoEnAxton(controlId, res, state.armado, state.period);
        res = stampTolerance(res, tol);
        results.push({ controlId, results: res });
        if (alaVista) avance.termina(controlId, conAceptados(controlId, res, aceptados));
      }
      if (avance && !seFue()) { avance.guardando(); await dejarDibujar(); }
      // Todo junto: si no se puede guardar, no queda una corrida a medias tapando la anterior.
      const runId = await saveCompleteControlRun({
        clientCode: client.code, period: state.period, selectedControls: ids, notes, warnings: [...tablasRotas(state.carga), ...avisos()], diffTolerance: tol, results, empresas,
      });
      marcarCorridos(cargados());
      elegirMes(state.period);
      // El paquete queda en memoria para "Volver al paquete" desde los resultados (no se guarda en disco).
      savePaqueteSession({ clientId: client.id, sistema, reportes: state.reportes, runId, carga: state.carga, nombre: state.nombre, period: state.period,
        empresas: state.empresas, avisoEmpresas: state.avisoEmpresas, archivos: state.archivos,
        sinReconocer: state.sinReconocer, noUsados: state.noUsados, destildados: state.destildados });
      if (seFue()) { showToast(`Los controles de ${client.name} terminaron y quedaron guardados: los ves en Resultados.`, 'success'); return; }
      const verResultados = () => { window.location.hash = `#/control-results/${runId}`; };
      if (avance.hayAbierto()) avance.listo(verResultados); else verResultados();
    } catch (err) {
      state.corriendo = false;
      render();
      showToast(saveErrorMessage(err), 'danger', 0);
    }
  }

  // El paquete ya leído (de Axton, cada archivo: las tablas se rearman solas al cambiar el mes) y los del período.
  function cargados() { return [...(AXTON ? state.reportes : [state.carga]), ...Object.values(state.archivos).flat()]; }
  vigilarSinCorrer(root, cargados);

  let ultimaRespuesta = 0;
  const alternar = (k) => (state.abiertos.has(k) ? state.abiertos.delete(k) : state.abiertos.add(k));

  function wire() {
    const drop = root.querySelector('.js-drop');
    const input = root.querySelector('.js-input');
    input.addEventListener('change', () => recibir([...input.files]));
    const sueltos = root.querySelector('.js-input-sueltos');
    sueltos.addEventListener('change', () => recibir([...sueltos.files]));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('paq-zona--encima'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('paq-zona--encima'));
    drop.addEventListener('drop', async (e) => {
      e.preventDefault();
      drop.classList.remove('paq-zona--encima');
      try {
        const { files, carpeta } = await filesFromDrop(e.dataTransfer);
        await recibir(files, carpeta);
      } catch (err) {
        state.errorCarga = `No se pudo leer lo que soltaste. ${mensajeError(err)} No se cargó nada nuevo.`;
        render();
      }
    });
    // Escrito con el teclado, el «1» de «12» ya es un mes válido: el período se toma en el momento, y la pantalla se
    // rearma cuando se deja de escribir para no sacarle el foco al campo por la mitad.
    let espera = null;
    root.querySelector('#js-period')?.addEventListener('change', (e) => {
      const campo = e.target;
      if (!/^\d{4}-\d{2}$/.test(campo.value)) return;
      state.period = campo.value;
      state.periodoElegido = true;
      clearTimeout(espera);
      espera = setTimeout(() => { if (!campo.isConnected) return; if (AXTON) { state.topeError = null; rearmar(); } render(); }, 700);
    });
    root.querySelectorAll('.js-empresa').forEach(cb => cb.addEventListener('change', () => {
      state.empresas = [...root.querySelectorAll('.js-empresa:checked')].map(x => x.value);
      rearmar();
      render();
    }));
    root.querySelectorAll('.js-que-archivo').forEach(s => renderHelpPopover(s, { label: 'Qué archivo es', bodyHtml: esc(ARCHIVOS_PERIODO[s.dataset.kind].ayuda) }));
    root.querySelectorAll('.js-ctrl').forEach(cb => cb.addEventListener('change', () => {
      if (cb.checked) state.destildados.delete(cb.value); else state.destildados.add(cb.value);
      render();
    }));
    // "cambiar" abre el editor de parámetros del cliente (el mismo de siempre).
    root.querySelectorAll('.js-cambiar-param').forEach(b => b.addEventListener('click', () => {
      root.querySelector('.js-parametros')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    root.querySelectorAll('.js-archivo-input').forEach(inp => inp.addEventListener('change', async () => {
      if (!inp.files.length) return;
      const { kind } = inp.dataset;
      // Un ZIP puede traer cualquier cosa: con un solo archivo es el de este lugar; con varios, se reparte como en la zona.
      if (hayZip(inp.files)) {
        const { files, errores } = await abrirZips(inp.files);
        if (seFue()) return;
        if (kind === 'siradig' || files.length !== 1 || hayZip(files)) { await recibir([...inp.files]); return; }
        state.avisosArchivos = errores;
        await sumarArchivos(kind, files);
      } else {
        state.avisosArchivos = [];
        await sumarArchivos(kind, [...inp.files]);
      }
      render();
    }));
    root.querySelectorAll('.js-quitar-archivo').forEach(b => b.addEventListener('click', () => {
      // Una lista nueva y no la misma sin uno: lo leído de los ZIP se recuerda por lista (`presentacionesDelZip`).
      state.archivos[b.dataset.kind] = state.archivos[b.dataset.kind].filter((_, i) => i !== Number(b.dataset.i));
      if (AXTON) rearmar();
      render();
    }));
    root.querySelectorAll('.js-es').forEach(b => b.addEventListener('click', async () => {
      // Al contestar, la pregunta de abajo sube al mismo lugar: el segundo clic de un doble clic contestaría también ésa.
      if (Date.now() - ultimaRespuesta < 500) return;
      ultimaRespuesta = Date.now();
      const [a] = state.sinReconocer.splice(Number(b.dataset.i), 1);
      if (b.dataset.kind) await sumarArchivos(b.dataset.kind, [{ name: a.nombre, arrayBuffer: async () => a.bytes }]);
      else state.noUsados.push(a.nombre);
      render();
    }));
    root.querySelector('.js-ver-tablas')?.addEventListener('click', () => { alternar('tablas'); render(); root.querySelector('.js-ver-tablas').focus(); });
    root.querySelectorAll('.js-grupo').forEach(d => d.addEventListener('toggle', () => {
      if (d.open) state.abiertos.add(d.dataset.estado); else state.abiertos.delete(d.dataset.estado);
    }));
    root.querySelector('.js-tope-guardar')?.addEventListener('click', guardarTope);
    root.querySelector('.js-tope')?.addEventListener('change', guardarTope);   // salir del campo también guarda: si no, se corre sin el tope escrito
    root.querySelectorAll('.js-quitar-reporte').forEach(b => b.addEventListener('click', () => {
      state.reportes = state.reportes.filter(x => x.nombre !== b.dataset.nombre);
      rearmar();
      render();
    }));
    root.querySelector('.js-neto-guardar')?.addEventListener('click', guardarNeto);
    root.querySelector('.js-run')?.addEventListener('click', correr);
    root.querySelector('.js-pasar-a-meta4')?.addEventListener('click', () => {
      // Los reportes de Axton no van; lo que ya tiene su lugar o su pregunta viaja aparte.
      const yaVan = new Set([...Object.values(state.archivos).flat(), ...state.sinReconocer, ...state.reportes].map(a => a.nombre));
      const otros = [...state.recibidos].filter(([nombre]) => !yaVan.has(nombre)).map(([, f]) => f);
      dejarTraspaso({ clientId: client.id, files: [...state.paqueteMeta4, ...otros], archivos: state.archivos, sinReconocer: state.sinReconocer });
      window.location.hash = `#/paquete-meta4/${client.id}`;
    });
  }

  // Se vuelve de los resultados con el paquete en memoria: la pantalla queda como se dejó.
  // Si se viene del Paquete de Axton con el paquete de Meta4 en la mano, vale lo que se trae.
  const traido = AXTON ? null : tomarTraspaso(client.id);
  if (traido) {
    for (const k of Object.keys(state.archivos)) state.archivos[k] = [...(traido.archivos[k] || [])];
    state.sinReconocer = [...traido.sinReconocer];
    render();
    await recibir(traido.files);
    return;
  }
  const previa = getPaqueteSession(client.id, sistema);
  if (previa) {
    state.carga = previa.carga;
    state.reportes = [...previa.reportes];
    state.periodoElegido = true;
    state.nombre = previa.nombre;
    state.period = previa.period;
    state.empresas = [...previa.empresas];
    state.avisoEmpresas = previa.avisoEmpresas;
    for (const k of Object.keys(state.archivos)) state.archivos[k] = [...(previa.archivos[k] || [])];
    state.sinReconocer = [...previa.sinReconocer];
    state.noUsados = [...previa.noUsados];
    state.destildados = new Set(previa.destildados);
    state.restaurado = true;
    rearmar();
  }
  render();
  // "Ejecutar de nuevo" desde los resultados: vuelve a correr con lo mismo que estaba tildado.
  if (previa && tomarCorrerDeNuevo(client.id, sistema)) await correr();
}
