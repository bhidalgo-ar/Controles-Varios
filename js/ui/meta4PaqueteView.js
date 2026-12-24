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

import { getClient, saveCompleteControlRun, saveErrorMessage, getControlConfig, saveControlConfig } from '../db.js';
import { CONTROL_REGISTRY } from '../controls/registry.js';
import { filterControlsForClient } from '../controls/scope.js';
import { resolveClientTolerance, stampTolerance } from '../controls/tolerance.js';
import { armarPaquete, evaluarNecesidades, NECESIDADES, diagnosticoNeto, validarNetoParaGuardar, META4_ANCLAS, ARCHIVOS_PERIODO } from '../controls/meta4Paquete.js';
import { PARAMETROS_CONFIG_ID, PARAM_DEFS, textoValor } from '../controls/meta4Parametros.js';
import { renderMeta4ParametrosEditor } from './meta4ParametrosEditor.js';
import { PAQUETE_TABLAS, leerCarga, tablaDeArchivo, clienteCoincide, leerNombreCarpeta, motivoFrenoCliente, vinoVacia } from '../parsers/meta4PaqueteParser.js';
import { currentPeriod, previousPeriod, periodToLabel } from '../utils/dates.js';
import { setHeader } from './appHeader.js';
import { savePaqueteSession, getPaqueteSession, tomarCorrerDeNuevo } from './paqueteSession.js';
import { icon } from './icons.js';
import { showToast } from './toast.js';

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
};

/** Los cuatro estados de `evaluarNecesidades`, en el orden de la pantalla. `marca` acompaña al color, que solo no alcanza. */
const ESTADOS = {
  necesita_dato: { titulo: 'Te piden algo', uno: 'Te pide algo', sub: 'corren cuando lo completás', marca: '!', tono: 'warn' },
  listo_con_menos: { titulo: 'Corren con una salvedad', uno: 'Corre con una salvedad', sub: 'miran menos de lo habitual, y lo dicen en el resultado', marca: '✓', tono: 'info' },
  listo: { titulo: 'Listos', uno: 'Listo', sub: 'tienen todo lo que necesitan', marca: '✓', tono: 'ok' },
  no_puede: { titulo: 'No se pueden con este paquete', uno: 'No se puede con este paquete', sub: 'hay que pedirlo de nuevo', marca: '–', tono: 'neutral' },
};
const ORDEN_GRUPOS = ['necesita_dato', 'listo_con_menos', 'listo', 'no_puede'];
const CORREN = new Set(['listo', 'listo_con_menos']);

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

export async function renderMeta4PaqueteView(root, clientId) {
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
    context: { name: client.name, meta: 'Paquete Meta4' },
  });

  const controles = filterControlsForClient(
    Object.values(CONTROL_REGISTRY).filter(c => c.paquete), client,
  ).sort((a, b) => String(NUMERO[a.id] || a.id).localeCompare(String(NUMERO[b.id] || b.id)));

  // Parámetros del cliente (D-110): lo que liquida distinto de la norma.
  let parametros = null;
  try { parametros = (await getControlConfig(client.code, PARAMETROS_CONFIG_ID))?.params || null; }
  catch (err) { showToast(`No se pudieron leer los parámetros del cliente: ${err.message}. Los controles corren con la norma.`, 'warning'); }
  if (seFue()) return;

  const state = {
    carga: null,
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
    abrirParametros: false,
    netoError: null,
    netoBorrador: { concepto: '', motivo: '' },
    abiertos: new Set(['necesita_dato', 'listo_con_menos']),   // los grupos desplegados; lo que está completo, plegado
    restaurado: false,     // la pantalla se abrió con el paquete que quedó de la corrida anterior (paqueteSession.js)
  };

  function rearmar() {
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
        ? evaluarNecesidades(ctrl.id, state.carga, state.paquete, state.period, state.archivos)
        : { estado: 'no_puede', motivos: ['todavía no se cargó el paquete'], sinMirar: [], pide: [], faltanArchivos: [], pedirDeNuevo: false }),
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

  /** Tablas que llegaron cortadas o vacías: van en rojo, porque los controles que las usan no corren. */
  function tablasRotas() {
    const c = state.carga;
    if (!c) return [];
    const cortadas = Object.entries(c.cortadas || {}).map(([t, motivo]) => `La tabla ${t} llegó cortada: ${motivo}. Los controles que la usan no corren.`);
    const vacias = Object.keys(c.tablas).filter(t => vinoVacia(t, c.tablas[t]))
      .map(t => `La tabla ${t} vino vacía y siempre tiene datos: se toma como si no hubiera venido.`);
    return [...cortadas, ...vacias];
  }

  function avisos() {
    const out = [];
    const r = state.carga?.resumen;
    if (!state.carga) return out;
    if (!r) out.push('El paquete no trae resumen.json: no se puede confirmar de qué cliente y período es. Revisá la carpeta antes de correr.');
    if (r?.period && r.period !== state.period) {
      out.push(`El paquete es de ${periodToLabel(r.period)} y vas a controlar ${periodToLabel(state.period)}.`);
    }
    for (const e of r?.errores || []) out.push(`La extracción informó un error: ${typeof e === 'string' ? e : JSON.stringify(e)}`);
    if (state.avisoEmpresas) out.push(state.avisoEmpresas);
    for (const e of state.carga.errores) out.push(e);
    for (const a of state.carga.avisos || []) out.push(a);
    for (const a of state.paquete?.parametros?.avisos || []) out.push(a);
    return out;
  }

  /** Qué paquete es, en un renglón: cliente, período, tipo y versión (del nombre de la carpeta) y meses del acumulado. */
  function htmlIdentificacion(frenado) {
    const r = state.carga.resumen;
    const n = state.nombre;
    const meses = state.paquete?.mesesConPagos || [];
    const periodo = r?.period || n?.period || null;
    const otras = state.carga.noUsadas || [];   // un CSV que no es de ninguna tabla conocida: se nombra sin abrir nada
    const datos = [
      r?.cliente ? `${r.cliente}${clienteCoincide(r.cliente, client) === true ? '' : ' (no es el cliente elegido)'}` : 'no dice de qué cliente es',
      periodo ? periodToLabel(periodo) : 'no dice de qué período es',
      n ? `${n.tipo}, versión ${n.version}` : '',
      r?.empresa ? `empresa ${r.empresa}` : '',
      otras.length ? `la app no usa ${enLista(otras.slice(0, 3).concat(otras.length > 3 ? [`${otras.length - 3} más`] : []))}` : '',
      meses.length ? `${meses.length} ${meses.length === 1 ? 'mes' : 'meses'} con pagos (${periodToLabel(meses[0])} a ${periodToLabel(meses.at(-1))})` : 'sin pagos en el acumulado',
    ].filter(Boolean);
    return `
      <div class="paq-item paq-item--${frenado ? 'error' : 'ok'} js-identificacion">
        <span class="paq-marca" aria-hidden="true">${frenado ? '✕' : '✓'}</span>
        <div class="paq-item__txt"><strong>Paquete de Meta4</strong><span>${esc(datos.join(' · '))}</span></div>
        <button type="button" class="btn btn--secondary btn--sm js-ver-tablas" aria-expanded="${state.abiertos.has('tablas')}">${state.abiertos.has('tablas') ? 'Ocultar qué trae' : 'Ver qué trae'}</button>
      </div>
      ${state.abiertos.has('tablas') ? `<div class="paq-tablas js-tablas">${htmlTablas()}</div>` : ''}`;
  }

  function htmlTablas() {
    const c = state.carga;
    const filas = Object.entries(PAQUETE_TABLAS).map(([t, def]) => {
      let badge;
      if (!c.tablas[t]) badge = '<span class="badge badge--neutral">No vino en este paquete. Si lo necesitás, pedilo de nuevo en monday.</span>';
      else if (c.cortadas?.[t]) badge = `<span class="badge badge--danger">llegó cortada: ${esc(c.cortadas[t])}</span>`;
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
    return `<div class="paq-item js-no-usados" role="status"><span class="paq-marca" aria-hidden="true">–</span>
      <div class="paq-item__txt"><strong>No usé ${uno ? 'este archivo' : 'estos archivos'}: ${lista}</strong><span>Ningún control ${uno ? 'lo' : 'los'} leyó.</span></div></div>`;
  }

  /** Qué controles de este cliente leen un tipo de archivo del período. */
  const quienesLeen = (kind) => controles.filter(c => (NECESIDADES[c.id]?.archivos || []).includes(kind)).map(nombreDe);
  const tiposEnUso = () => Object.keys(ARCHIVOS_PERIODO).filter(k => quienesLeen(k).length);

  /** El botón que abre el selector de archivos de un tipo (la etiqueta lleva adentro el <input>, así anda con el teclado). */
  const botonArchivo = (kind, texto) => `
    <label class="btn btn--secondary btn--sm paq-elegir">${esc(texto)}<input type="file" class="sr-only js-archivo-input" data-kind="${esc(kind)}"
      accept="${esc(ARCHIVOS_PERIODO[kind].acepta)}" ${ARCHIVOS_PERIODO[kind].varios ? 'multiple' : ''} aria-label="${esc(`${texto}: ${ARCHIVOS_PERIODO[kind].label}`)}"></label>`;

  /** Los archivos del mes que no vienen en el paquete: los cargados, los que faltan y a quién le faltan, y los que no se reconocen. */
  function htmlArchivos(est) {
    const noVan = new Set(est.filter(e => state.carga && e.estado === 'no_puede').map(e => e.ctrl.id));
    // Un archivo que sólo leen controles que este paquete no deja correr no se pide.
    const sirve = (k) => state.archivos[k].length || controles.some(c => !noVan.has(c.id) && (NECESIDADES[c.id]?.archivos || []).includes(k));
    const tipos = tiposEnUso().filter(sirve).map(kind => {
      const def = ARCHIVOS_PERIODO[kind];
      const cargados = state.archivos[kind] || [];
      const leen = quienesLeen(kind);
      return `
        <div class="paq-item paq-item--${cargados.length ? 'ok' : 'warn'} js-archivo" data-kind="${esc(kind)}">
          <span class="paq-marca" aria-hidden="true">${cargados.length ? '✓' : '!'}</span>
          <div class="paq-item__txt"><strong>${esc(def.label)}</strong>
            ${cargados.length
              ? cargados.map((a, i) => `<span>${esc(a.nombre)} <button type="button" class="rsm-link js-quitar-archivo" data-kind="${esc(kind)}" data-i="${i}" aria-label="Quitar ${esc(a.nombre)}">Quitar</button></span>`).join('')
              : `<span>Falta. Lo ${leen.length === 1 ? 'espera' : 'esperan'}: ${esc(enLista(leen))}.</span>`}
            <details class="paq-ayuda"><summary>Qué archivo es</summary><p>${esc(def.ayuda)}</p></details>
          </div>
          ${botonArchivo(kind, cargados.length ? 'Sumar otro' : 'Elegir archivo')}
        </div>`;
    }).join('');
    const dudosos = state.sinReconocer.map((a, i) => `
      <div class="paq-item paq-item--info js-sin-reconocer">
        <span class="paq-marca" aria-hidden="true">?</span>
        <div class="paq-item__txt"><strong>${esc(a.nombre)}</strong><span>No lo reconozco. ¿Qué es?</span></div>
        <div class="paq-opciones">${a.opciones.map(k => `<button type="button" class="btn btn--secondary btn--sm js-es" data-i="${i}" data-kind="${esc(k)}">${esc(ES_UN[k] || ARCHIVOS_PERIODO[k].label)}</button>`).join('')}
          <button type="button" class="btn btn--sm btn--ghost js-es" data-i="${i}" data-kind="">No es del mes</button></div>
      </div>`).join('');
    if (!tipos && !dudosos) return '';
    return `
      <h3 class="paq-titulo">Archivos del período</h3>
      ${dudosos}${tipos}`;
  }

  function htmlEmpresas() {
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
    const nombres = Object.keys(PARAM_DEFS).filter(k => PARAM_DEFS[k].controles.includes(ctrlId));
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
          <button type="button" class="btn btn--primary btn--sm js-neto-guardar" ${dis}>Guardar para el cliente</button>
          <span class="form-hint" style="margin:0;">Queda como parámetro del cliente, vale para todos los controles que miran el neto y viaja en la configuración del equipo.</span>
        </div>
      </div>`;
  }

  /** Lo que se dice de un control: una sola línea con lo que le falta o su salvedad. */
  function detalleDe(e, frenado, hostNeto) {
    if (e.estado === 'listo_con_menos') return `<div class="paq-ctrl__nota">${esc(capitalizar(e.sinMirar.join('; ')))}.</div>`;
    if (e.estado === 'no_puede') return `<div class="paq-ctrl__nota">${esc(capitalizar(e.motivos.join('; ')))}.${e.pedirDeNuevo ? ` ${esc(REPEDIR)}` : ''}</div>`;
    if (e.estado !== 'necesita_dato') return '';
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
        ${(e.faltanArchivos || []).map(k => botonArchivo(k, 'Elegir archivo')).join('')}
        <button type="button" class="guide-link" data-guide="${esc(ctrl.id)}" aria-label="Ver la guía de ${esc(nombre)}">▶ Guía</button>
      </li>`;
  }

  function htmlQueCorre(est, frenado) {
    const hostNeto = est.find(e => e.estado === 'necesita_dato' && e.pide.includes('neto'))?.ctrl.id || null;
    const grupos = ORDEN_GRUPOS.map(k => {
      const del = est.filter(e => e.estado === k);
      if (!del.length) return '';
      const g = ESTADOS[k];
      return `
        <details class="paq-grupo paq-grupo--${g.tono} js-grupo" data-estado="${k}" ${state.abiertos.has(k) ? 'open' : ''}>
          <summary><span class="paq-marca" aria-hidden="true">${g.marca}</span><b>${del.length}</b> <strong>${esc(del.length === 1 ? g.uno : g.titulo)}</strong>
            <span class="paq-grupo__sub">${esc(g.sub)}</span></summary>
          <ul>${del.map(e => htmlControl(e, frenado, hostNeto)).join('')}</ul>
        </details>`;
    }).join('');
    return `${grupos}
      <p class="form-hint">Todavía no están en la app: ${esc(TODAVIA_NO.map(([num, nom]) => nom || `el ${num} del catálogo`).join(' y '))}.</p>`;
  }

  /** "Corren 17 de 21 · 3 esperan algo y salen «sin controlar» · 1 no se puede con este paquete" */
  function textoDelPie(est, elegidos, esperan, frenado) {
    if (frenado) return 'No corre ninguno: el paquete es de otro cliente.';
    const no = est.filter(e => e.estado === 'no_puede').length, dudas = state.sinReconocer.length;
    return [
      `<b>Corren ${elegidos.length} de ${est.length}</b>`,
      esperan.length ? `${esperan.length} ${esperan.length === 1 ? 'espera algo y va a salir' : 'esperan algo y van a salir'} «sin controlar»` : '',
      no ? `${no} no se ${no === 1 ? 'puede' : 'pueden'} con este paquete` : '',
      dudas ? `falta decir qué ${dudas === 1 ? 'es 1 archivo' : `son ${dudas} archivos`}` : '',
    ].filter(Boolean).join(' · ');
  }

  function render() {
    if (seFue()) return;
    const c = state.carga;
    const rotas = tablasRotas();
    const est = estadoControles();
    const frenado = frenoPorCliente();
    const tildados = frenado ? [] : est.filter(estaTildado);
    const elegidos = tildados.filter(e => CORREN.has(e.estado));
    const esperan = tildados.filter(e => e.estado === 'necesita_dato');
    // Cada cambio redibuja todo: sin esto, tildar un control del final volvía la pantalla arriba.
    const scroll = root.querySelector('.page-content')?.scrollTop || 0;

    root.innerHTML = `
      <div class="page-content paq">
        <h1>Paquete Meta4</h1>

        <div class="paq-zona js-drop">
          <span class="paq-zona__icono" aria-hidden="true">${icon('paquete', '26px')}</span>
          <div class="paq-zona__txt file-drop__text">
            ${c ? `<strong>${esc(c.carpeta || 'Paquete cargado')}</strong> <span>${Object.keys(c.tablas).length} tablas. Soltá acá cualquier otro archivo del mes, u otra carpeta para reemplazar el paquete.</span>`
              : '<strong>Soltá acá todo lo del mes</strong> <span>La carpeta del paquete (la de «Controles automáticos»), la planilla del cliente, el archivo del banco y el ZIP de ARCA, juntos o de a uno. Se leen en tu navegador y no se guardan, sólo los resultados.</span>'}
          </div>
          <label class="btn btn--sm paq-elegir btn--${c ? 'secondary' : 'primary'}">Elegir la carpeta<input type="file" class="sr-only js-input" webkitdirectory multiple></label>
          <label class="btn btn--secondary btn--sm paq-elegir">Elegir archivos<input type="file" class="sr-only js-input-sueltos" multiple></label>
        </div>

        ${state.errorCarga ? `<div role="alert" class="alert alert--danger js-error-carga">${icon('aviso')} <div>${esc(state.errorCarga)}${c ? ` Sigue cargado el paquete que estaba${c.carpeta ? ` (${esc(c.carpeta)})` : ''}.` : ''}</div></div>` : ''}
        ${c && state.restaurado ? `<p class="paq-nota js-sigue-cargado" role="status"><strong>El paquete sigue cargado.</strong> Es el de la corrida que acabás de ver: podés sumar un archivo y correr de nuevo.
          Se mantiene mientras no cierres ni recargues esta pestaña.</p>` : ''}
        ${frenado ? `<div role="alert" class="alert alert--danger js-freno"><div><strong>No se puede correr: el paquete es de otro cliente.</strong> ${esc(frenado)}</div></div>` : ''}
        ${c ? htmlIdentificacion(frenado) : ''}
        ${rotas.length ? `<div role="alert" class="alert alert--danger js-tablas-rotas">${icon('aviso')} <div><strong>El paquete no llegó entero.</strong> ${rotas.map(esc).join('<br>')}<br>Copiá la carpeta de nuevo y volvé a soltarla. Si sigue igual, ${esc(REPEDIR.charAt(0).toLowerCase() + REPEDIR.slice(1))}</div></div>` : ''}
        ${c ? avisos().map(a => `<div class="alert alert--warning">${icon('aviso')} <div>${esc(a)}</div></div>`).join('') : ''}
        ${state.avisosArchivos.map(a => `<div role="alert" class="alert alert--warning">${icon('aviso')} <div>${esc(a)}</div></div>`).join('')}
        ${htmlNoUsados()}

        ${c ? `
          <div class="paq-periodo">
            <label class="form-label" for="js-period">Período a controlar</label>
            <input type="month" id="js-period" class="form-input" value="${esc(state.period)}">
            <span class="form-hint">Sale del paquete. Cambialo sólo si trae más de un mes liquidado.</span>
          </div>
          ${htmlEmpresas()}` : ''}
        ${c || state.sinReconocer.length || Object.values(state.archivos).some(a => a.length) ? htmlArchivos(est) : ''}
        ${c ? `<h3 class="paq-titulo">Qué va a correr</h3>${htmlQueCorre(est, frenado)}` : ''}

        <div class="js-parametros"></div>

        ${c ? `
          <div class="paq-barra">
            <span class="js-pie">${textoDelPie(est, elegidos, esperan, frenado)}</span>
            <button class="btn btn--primary js-run" ${elegidos.length && !state.corriendo && !frenado ? '' : 'disabled'}>
              ${state.corriendo ? 'Corriendo…' : `▶ Correr ${elegidos.length} control${elegidos.length === 1 ? '' : 'es'}`}
            </button>
          </div>` : ''}
      </div>`;
    root.querySelector('.page-content').scrollTop = scroll;
    const slot = root.querySelector('.js-parametros');
    if (slot) {
      const recien = state.parametrosGuardados;
      const abrir = recien || state.abrirParametros;
      state.parametrosGuardados = false;
      state.abrirParametros = false;
      renderMeta4ParametrosEditor(slot, {
        config: parametros,
        empresas: state.paquete?.empresasDeLaBase || [],
        openByDefault: abrir,
        guardadoRecien: recien,
        onSave: async (cfg) => {
          await saveControlConfig(client.code, PARAMETROS_CONFIG_ID, { params: cfg });
          parametros = cfg;
          // Un parámetro cambia qué puede correr (neto_por_concepto) y los avisos: se redibuja todo.
          rearmar();
          state.parametrosGuardados = true;
          render();
        },
      });
    }
    wire();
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
      state.netoError = `No se pudo guardar: ${err.message}`;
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
      state.errorCarga = `No se pudo leer la carpeta: ${err.message}`;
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

  /**
   * Lo que se soltó en la zona, mezclado: los CSV y el resumen.json son del paquete; el resto, archivos del mes. Un ZIP
   * sólo puede ser el de ARCA; de los demás, la extensión no alcanza para saber (un .xlsx puede ser la planilla o el
   * del banco) y se pregunta.
   */
  async function recibir(files, carpeta = null) {
    if (!files.length) return;
    const deCarpeta = !!carpeta || files.some(f => (f.webkitRelativePath || '').includes('/'));
    let csv = files.filter(f => tablaDeArchivo(f.name));
    const sueltos = files.filter(f => !tablaDeArchivo(f.name));
    state.avisosArchivos = [];
    state.errorCarga = null;
    if (esUnPaquete(csv, deCarpeta)) {
      if (!await cargar(csv, carpeta)) { render(); return; }
      if (seFue()) return;
      csv = [];
    } else if (deCarpeta) {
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
      } catch (err) { state.avisosArchivos.push(`No se pudo leer ${nombre}: ${err.message}`); }
    }
    render();
  }

  /** Suma archivos del período de un tipo (bytes en memoria; nada se sube). Uno con el mismo nombre se reemplaza. No redibuja. */
  async function sumarArchivos(kind, files) {
    const leidos = [];
    for (const f of files) {
      try { leidos.push({ nombre: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); }
      catch (err) { state.avisosArchivos.push(`No se pudo leer ${f.name}: ${err.message}`); }
    }
    const esperaban = esperanAlgo();
    const nombres = new Set(leidos.map(a => a.nombre));
    state.archivos[kind] = [...(state.archivos[kind] || []).filter(a => !nombres.has(a.nombre)), ...leidos];
    state.noUsados = state.noUsados.filter(n => !nombres.has(n));
    tildarLosQueYaPueden(esperaban);
  }

  async function correr() {
    if (frenoPorCliente()) return;
    const tildados = estadoControles().filter(estaTildado);
    if (!tildados.some(e => CORREN.has(e.estado))) return;
    const ids = tildados.map(e => e.ctrl.id);
    // Lo que sigue esperando un archivo o el neto queda en la corrida como «sin controlar», con el motivo: si no, nadie
    // se entera de que faltó.
    const esperan = new Map(tildados.filter(e => !CORREN.has(e.estado)).map(e => [e.ctrl.id, e.motivos.join('; ')]));
    state.corriendo = true;
    render();
    try {
      const tol = resolveClientTolerance(client);
      const notes = `Paquete Meta4${state.carga.carpeta ? `: ${state.carga.carpeta}` : ''}`
        + (state.empresas.length ? ` · empresa ${state.empresas.join(', ')}` : '');
      const mapping = { paquete: state.paquete, period: state.period, carga: state.carga, archivos: state.archivos, clientCode: client.code };
      const results = ids.map(controlId => {
        let res;
        if (esperan.has(controlId)) res = { error: `Sin controlar: ${esperan.get(controlId)}.`, controlId, period: state.period };
        else try { res = CONTROL_REGISTRY[controlId].run([], [], mapping); }
        catch { res = { roto: true, error: 'No se pudo ejecutar: algo del paquete o de la configuración hizo fallar el cálculo, así que no se comparó nada. Revisalo y volvé a correrlo; si sigue pasando, avisá.' }; }
        return { controlId, results: stampTolerance(res, tol) };
      });
      // Todo junto: si no se puede guardar, no queda una corrida a medias tapando la anterior.
      const runId = await saveCompleteControlRun({
        clientCode: client.code, period: state.period, selectedControls: ids, notes, warnings: [...tablasRotas(), ...avisos()], diffTolerance: tol, results,
        // Qué empresas miró: si el mes se controla de a una, la corrida de una no reemplaza a la de la otra en el inicio.
        empresas: state.empresas.length ? state.empresas : state.paquete.empresasDeLaBase,
      });
      // El paquete queda en memoria para "Volver al paquete" desde los resultados (no se guarda en disco).
      savePaqueteSession({ clientId: client.id, runId, carga: state.carga, nombre: state.nombre, period: state.period,
        empresas: state.empresas, avisoEmpresas: state.avisoEmpresas, archivos: state.archivos,
        sinReconocer: state.sinReconocer, noUsados: state.noUsados, destildados: state.destildados });
      if (seFue()) { showToast(`Los controles de ${client.name} terminaron y quedaron guardados: los ves en Resultados.`, 'success'); return; }
      window.location.hash = `#/control-results/${runId}`;
    } catch (err) {
      state.corriendo = false;
      render();
      showToast(saveErrorMessage(err), 'danger', 0);
    }
  }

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
        state.errorCarga = `No se pudo leer lo que soltaste: ${err.message}. No se cargó nada nuevo.`;
        render();
      }
    });
    root.querySelector('#js-period')?.addEventListener('change', (e) => {
      if (/^\d{4}-\d{2}$/.test(e.target.value)) { state.period = e.target.value; render(); }
    });
    root.querySelectorAll('.js-empresa').forEach(cb => cb.addEventListener('change', () => {
      state.empresas = [...root.querySelectorAll('.js-empresa:checked')].map(x => x.value);
      rearmar();
      render();
    }));
    root.querySelectorAll('.js-ctrl').forEach(cb => cb.addEventListener('change', () => {
      if (cb.checked) state.destildados.delete(cb.value); else state.destildados.add(cb.value);
      render();
    }));
    // "cambiar" abre el editor de parámetros del cliente (el mismo de siempre).
    root.querySelectorAll('.js-cambiar-param').forEach(b => b.addEventListener('click', () => {
      state.abrirParametros = true;
      render();
      root.querySelector('.js-parametros')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    root.querySelectorAll('.js-archivo-input').forEach(inp => inp.addEventListener('change', async () => {
      if (!inp.files.length) return;
      state.avisosArchivos = [];
      await sumarArchivos(inp.dataset.kind, [...inp.files]);
      render();
    }));
    root.querySelectorAll('.js-quitar-archivo').forEach(b => b.addEventListener('click', () => {
      state.archivos[b.dataset.kind].splice(Number(b.dataset.i), 1);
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
    root.querySelector('.js-neto-guardar')?.addEventListener('click', guardarNeto);
    root.querySelector('.js-run')?.addEventListener('click', correr);
  }

  // Se vuelve de los resultados con el paquete en memoria: la pantalla queda como se dejó.
  const previa = getPaqueteSession(client.id);
  if (previa) {
    state.carga = previa.carga;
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
  if (previa && tomarCorrerDeNuevo(client.id)) await correr();
}
