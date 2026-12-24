// meta4PaqueteView.js — Pantalla "Paquete Meta4" (#/paquete-meta4/:clientId)
//
// El analista suelta la carpeta que dejó la extracción de Meta4 (un CSV por
// tabla + resumen.json). La pantalla:
//   1. lee los archivos y reconoce cada tabla por el nombre y por sus columnas;
//   2. identifica el paquete (cliente, período, tipo y versión de la carpeta,
//      meses del acumulado). Si el paquete es de otro cliente, FRENA: no deja
//      correr nada, porque usaría los parámetros de este cliente sobre los datos
//      de otro (D-111);
//   3. pone cada control en uno de cuatro estados —listo, listo con menos,
//      necesita un dato, no puede— con los parámetros del cliente que usa, y
//      pide ahí mismo el concepto del neto cuando es lo único que falta;
//   4. corre los elegidos y guarda la corrida como cualquier otra, así los
//      resultados se ven en la pantalla de siempre y entran al Estado mensual.
//
// Los datos no salen del navegador: se leen con `File.text()` y lo único que se
// guarda son los resultados de cada control (no el paquete). Ver
// specs/importador-paquete-meta4.md y specs/paquete-meta4-que-corre.md.

import { getClient, saveCompleteControlRun, saveErrorMessage, getControlConfig, saveControlConfig } from '../db.js';
import { CONTROL_REGISTRY } from '../controls/registry.js';
import { filterControlsForClient } from '../controls/scope.js';
import { resolveClientTolerance, stampTolerance } from '../controls/tolerance.js';
import { armarPaquete, evaluarNecesidades, diagnosticoNeto, validarNetoParaGuardar, META4_ANCLAS, ARCHIVOS_PERIODO } from '../controls/meta4Paquete.js';
import { PARAMETROS_CONFIG_ID, PARAM_DEFS, textoValor } from '../controls/meta4Parametros.js';
import { renderMeta4ParametrosEditor } from './meta4ParametrosEditor.js';
import { PAQUETE_TABLAS, leerCarga, clienteCoincide, leerNombreCarpeta, motivoFrenoCliente } from '../parsers/meta4PaqueteParser.js';
import { currentPeriod, previousPeriod, periodToLabel } from '../utils/dates.js';
import { setHeader } from './appHeader.js';
import { savePaqueteSession, getPaqueteSession, tomarCorrerDeNuevo } from './paqueteSession.js';
import { showToast } from './toast.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const fmtInt = (n) => Number(n).toLocaleString('es-AR');

/** Número del control en el catálogo de controles ADP (el que usa el equipo). */
const NUMERO = {
  m4p_netos: '01', m4p_aportes: '02', m4p_sobregiros: '04', m4p_vacaciones: '05', m4p_bancarios: '06',
  m4p_dotacion: '07', m4p_vencimientos: '16', m4p_netos_imposibles: '17', m4p_negativos: '18',
  m4p_aportes_sac: '03', m4p_siradig: '13', m4p_cargas_familia: '14', m4p_parametros_vigencia: '19',
  m4p_novedades: '09', m4p_forzados: '11', m4p_desglosada: '22',
  m4p_contribuciones: '08', m4p_planilla_novedades: '10', m4p_ausentismo: '12', m4p_planilla_ausencias: '12 (planilla)', m4p_acreditacion: '20',
};

/** Los cuatro estados de `evaluarNecesidades`, con sus colores (tokens), en el orden de los grupos. */
const ESTADOS = {
  necesita_dato: { titulo: 'Necesitan un dato', sub: 'corren cuando lo completás acá abajo', badge: 'warning', texto: 'necesita un dato',
    bg: 'var(--warn-bg)', fg: 'var(--warn-tx)', dot: 'warn' },
  listo: { titulo: 'Listos', sub: 'tienen todo lo que necesitan', badge: 'success', texto: 'listo',
    bg: 'var(--ok-bg)', fg: 'var(--ok-tx)', dot: 'ok' },
  listo_con_menos: { titulo: 'Listos con menos', sub: 'corren, y dicen qué no van a mirar', badge: 'primary', texto: 'listo con menos',
    bg: 'var(--info-bg)', fg: 'var(--info-tx)', dot: null },
  no_puede: { titulo: 'No pueden', sub: 'hay que volver a pedir el paquete', badge: 'neutral', texto: 'no puede',
    bg: 'var(--neutral-bg)', fg: 'var(--neutral-tx)', dot: 'neutral' },
};
const ORDEN_GRUPOS = ['necesita_dato', 'listo', 'listo_con_menos', 'no_puede'];
const ORDEN_CONTADORES = ['listo', 'listo_con_menos', 'necesita_dato', 'no_puede'];
const CORREN = new Set(['listo', 'listo_con_menos']);

/**
 * Controles del catálogo que la app todavía no tiene (P5 de la spec): sólo una
 * lista informativa. Los que no tienen nombre confirmado van sólo con el número.
 */
const TODAVIA_NO = [
  ['15', 'SICORE (Ganancias)'], ['21', null],
];

const REPEDIR = 'Pedí el paquete de nuevo en monday (tablero Extracciones Meta4) con una versión nueva.';

// Recorre lo que se soltó con drag & drop: una carpeta llega como entrada de
// directorio y hay que leerla por dentro (readEntries devuelve de a tandas).
// Así los archivos llegan sin ruta: si se soltó una sola carpeta, su nombre se
// devuelve aparte (`carpeta`), para leer el tipo y la versión.
async function filesFromDrop(dataTransfer) {
  const items = [...(dataTransfer.items || [])];
  const entries = items.map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.length === 0) return { files: [...(dataTransfer.files || [])], carpeta: null };
  const out = [];
  async function walk(entry) {
    if (entry.isFile) {
      out.push(await new Promise((res, rej) => entry.file(res, rej)));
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
  const carpeta = entries.length === 1 && entries[0].isDirectory ? entries[0].name : null;
  return { files: out, carpeta };
}

export async function renderMeta4PaqueteView(root, clientId) {
  const client = await getClient(clientId);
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

  const state = {
    carga: null,
    nombre: null,          // tipo y versión del nombre de la carpeta, o null
    period: previousPeriod(currentPeriod()),
    empresas: [],          // las elegidas; vacío = todas
    avisoEmpresas: null,
    paquete: null,
    // Archivos del período que no vienen en el paquete: tipo → [{ nombre, bytes }].
    archivos: Object.fromEntries(Object.keys(ARCHIVOS_PERIODO).map(k => [k, []])),
    avisoArchivos: null,
    seleccion: new Set(),
    corriendo: false,
    abrirParametros: false,
    netoError: null,
    netoBorrador: { concepto: '', motivo: '' },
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

  /** P1: un paquete de otro cliente no se corre (usaría los parámetros de este cliente sobre datos de otro). */
  function frenoPorCliente() {
    return motivoFrenoCliente(state.carga?.resumen, client);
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
    for (const a of state.paquete?.parametros?.avisos || []) out.push(a);
    return out;
  }

  /** Qué paquete es: cliente, período, tipo y versión (del nombre de la carpeta) y meses del acumulado. */
  function htmlIdentificacion() {
    const r = state.carga.resumen;
    const n = state.nombre;
    const coincide = r ? clienteCoincide(r.cliente, client) : null;
    const meses = state.paquete?.mesesConPagos || [];
    const celda = (label, valor, sub, color) => `
      <div style="border:1px solid var(--color-border);border-radius:var(--radius-sm);padding:var(--sp-2) var(--sp-3);background:var(--color-surface);">
        <div class="text-sm text-muted">${esc(label)}</div>
        <div style="font-weight:var(--fw-bold);">${esc(valor)}</div>
        <div class="text-sm" style="color:${color || 'var(--color-text-muted)'};">${esc(sub)}</div>
      </div>`;
    const periodo = r?.period || n?.period || null;
    // Sin el nombre de la carpeta no se puede decir nada del formato: queda "—" a secas.
    const sinFormato = state.carga.carpeta ? 'la carpeta no tiene el formato «AAAA-MM Tipo vN»' : '';
    return `
      <div class="js-identificacion" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:var(--sp-2);margin-bottom:var(--sp-4);">
        ${celda('Cliente', r?.cliente ?? '—',
          coincide === true ? 'coincide con el elegido' : coincide === false ? 'no coincide con el elegido' : 'no se puede confirmar',
          coincide === true ? 'var(--color-success)' : coincide === false ? 'var(--color-danger)' : null)}
        ${celda('Período', periodo ? periodToLabel(periodo) : '—', r?.period ? 'tomado del paquete' : n?.period ? 'del nombre de la carpeta' : 'el paquete no lo dice')}
        ${celda('Tipo', n ? n.tipo : '—', n ? 'del nombre de la carpeta' : sinFormato)}
        ${celda('Versión', n ? `v${n.version}` : '—', n ? 'del nombre de la carpeta' : sinFormato)}
        ${celda('Acumulado', r?.mesesAcumulado != null ? `${r.mesesAcumulado} meses` : '—',
          meses.length ? `${periodToLabel(meses[0])} a ${periodToLabel(meses[meses.length - 1])}` : 'sin pagos en el acumulado')}
        ${r?.empresa ? celda('Empresa', r.empresa, 'la extracción se pidió para esta empresa') : ''}
      </div>`;
  }

  function htmlTablas() {
    const c = state.carga;
    const filas = Object.entries(PAQUETE_TABLAS).map(([t, def]) => {
      let badge;
      if (!c.tablas[t]) badge = '<span class="badge badge--neutral">No vino en este paquete. Si lo necesitás, pedilo de nuevo en monday.</span>';
      else if (c.faltantesPorTabla[t]) badge = `<span class="badge badge--danger">le faltan ${esc(c.faltantesPorTabla[t].join(', '))}</span>`;
      else badge = `<span class="badge badge--success">${fmtInt(c.tablas[t].length)} filas</span>`;
      return `<tr><td style="padding:var(--sp-1) var(--sp-2);"><code>${esc(t)}</code></td>
        <td style="padding:var(--sp-1) var(--sp-2);" class="text-sm text-muted">${esc(def.label)}</td>
        <td style="padding:var(--sp-1) var(--sp-2);">${badge}</td></tr>`;
    }).join('');
    const otras = c.noUsadas || [];
    return `
      <table style="width:100%;border-collapse:collapse;">${filas}</table>
      ${otras.length ? `<p class="form-hint">También vinieron ${otras.length} tablas que esta versión no usa: ${esc(otras.join(', '))}.</p>` : ''}
      ${state.paquete?.colsRlDerivadas ? '<p class="form-hint">El paquete no trae rl_columnas: las columnas del acumulado se deducen de las que tienen algún valor.</p>' : ''}`;
  }

  /**
   * Los archivos que se soltaron con la carpeta y la app no usó (un PDF, una planilla, una nota):
   * se nombran en pantalla, para que nadie crea que se leyeron. Los CSV del paquete que esta versión
   * no usa se avisan aparte, en la tabla de «Qué trae».
   */
  function htmlNoUsados() {
    const nombres = [...new Set(state.carga?.ignorados || [])];
    if (!nombres.length) return '';
    const TOPE = 12;
    const uno = nombres.length === 1;
    const lista = nombres.slice(0, TOPE).map(esc).join(', ') + (nombres.length > TOPE ? ` y ${nombres.length - TOPE} más` : '');
    return `<div class="alert alert--warning js-no-usados" role="status" style="margin-bottom:var(--sp-5);">⚠ <div><strong>No usé ${uno ? 'este archivo' : 'estos archivos'}:</strong> ${lista}.
      No ${uno ? 'es' : 'son'} del paquete, así que ningún control ${uno ? 'lo' : 'los'} leyó. Si ${uno ? 'lo' : 'los'} necesitás, cargá${uno ? 'lo' : 'los'} en «Archivos del período».</div></div>`;
  }

  /** La zona para soltar los archivos del período que piden algunos controles (planilla del cliente, archivo del banco). */
  function htmlArchivos() {
    const filas = Object.entries(ARCHIVOS_PERIODO).map(([kind, def]) => {
      const cargados = state.archivos[kind] || [];
      const lista = cargados.length
        ? `<ul style="margin:var(--sp-1) 0 0 var(--sp-5);" class="text-sm">${cargados.map((a, i) => `<li>${esc(a.nombre)}
            <button type="button" class="btn btn--ghost btn--sm js-quitar-archivo" data-kind="${esc(kind)}" data-i="${i}">quitar</button></li>`).join('')}</ul>`
        : '<div class="text-sm text-muted">Todavía no se cargó ninguno.</div>';
      return `
        <div class="form-group js-archivo" data-kind="${esc(kind)}">
          <label class="form-label">${esc(def.label)}</label>
          <input type="file" class="js-archivo-input" data-kind="${esc(kind)}" accept="${esc(def.acepta)}" ${def.varios ? 'multiple' : ''}>
          <p class="form-hint">${esc(def.ayuda)}</p>
          ${lista}
        </div>`;
    }).join('');
    return `
      <div class="card" style="margin-bottom:var(--sp-5);">
        <div class="card__header"><h3>Archivos del período</h3></div>
        <div class="card__body">
          <p class="form-hint" style="margin-bottom:var(--sp-3);">Algunos controles comparan el paquete contra un archivo que no viene en él. Se leen en tu navegador y no se guardan:
            en la corrida sólo quedan los resultados. Los resultados llevan legajos e importes, como los demás controles.</p>
          ${state.avisoArchivos ? `<div role="alert" class="alert alert--warning" style="margin-bottom:var(--sp-3);">⚠ ${esc(state.avisoArchivos)}</div>` : ''}
          ${filas}
        </div>
      </div>`;
  }

  function htmlEmpresas() {
    const base = state.paquete?.empresasDeLaBase || [];
    if (base.length <= 1) return '';
    return `
      <div class="form-group">
        <label class="form-label">Empresas de la base</label>
        <div style="display:flex;flex-wrap:wrap;gap:var(--sp-3);">
          ${base.map(e => `<label class="text-sm"><input type="checkbox" class="js-empresa" value="${esc(e)}" ${state.empresas.includes(e) ? 'checked' : ''}> ${esc(e)}</label>`).join('')}
        </div>
        <p class="form-hint">La base tiene ${base.length} empresas. Sin ninguna marcada se controlan todas juntas; cada pago se asigna a la empresa en la que estaba el legajo ese día.</p>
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
          <span class="form-hint" style="margin:0;">Se guarda como parámetro del cliente (el neto se paga por otro concepto), vale para el 01, el 06 y el 17 y viaja en la configuración del equipo.</span>
        </div>
      </div>`;
  }

  function htmlControl(e, frenado, hostNeto) {
    const { ctrl, estado } = e;
    const meta = ESTADOS[estado];
    const corre = CORREN.has(estado);
    const nombre = ctrl.label.replace(/\s*\(paquete Meta4\)\s*$/, '');
    let detalle = '';
    if (estado === 'listo_con_menos') {
      detalle = `<div class="text-sm" style="margin-top:var(--sp-1);padding:var(--sp-2) var(--sp-3);border-radius:var(--radius-sm);background:var(--color-info-bg);">
        Corre con una salvedad: ${esc(e.sinMirar.join('; '))}.</div>`;
    } else if (estado === 'no_puede') {
      detalle = `<div class="text-sm" style="margin-top:var(--sp-1);">${esc(e.motivos.join('; '))}.${e.pedirDeNuevo ? ` <strong>${esc(REPEDIR)}</strong>` : ''}</div>`;
    } else if (estado === 'necesita_dato') {
      const pideArchivos = (e.faltanArchivos || []).length
        ? `<div class="text-sm js-pide-archivos" style="margin-top:var(--sp-1);padding:var(--sp-2) var(--sp-3);border-radius:var(--radius-sm);background:var(--color-warning-bg);">
            Falta cargar en «Archivos del período»: ${esc(e.faltanArchivos.map(k => ARCHIVOS_PERIODO[k]?.label || k).join('; '))}.</div>`
        : '';
      const pideNeto = !e.pide.includes('neto') ? ''
        : hostNeto === ctrl.id
          ? htmlPideNeto(e, frenado)
          : `<div class="text-sm" style="margin-top:var(--sp-1);">Espera lo mismo que el ${esc(NUMERO[hostNeto] || hostNeto)}: el concepto del neto. Cuando se resuelva ahí, pasa a listo.</div>`;
      detalle = pideNeto + pideArchivos;
    }
    return `
      <li class="js-control" data-control="${esc(ctrl.id)}" data-estado="${esc(estado)}" style="display:flex;gap:var(--sp-3);align-items:flex-start;padding:var(--sp-3) var(--sp-4);border-top:1px solid var(--color-border);">
        <input type="checkbox" class="js-ctrl" value="${esc(ctrl.id)}" ${corre && !frenado ? '' : 'disabled'} ${corre && !frenado && state.seleccion.has(ctrl.id) ? 'checked' : ''} style="margin-top:4px;" aria-label="Correr ${esc(nombre)}">
        <div style="flex:1;min-width:0;">
          <div style="display:flex;gap:var(--sp-2);align-items:center;flex-wrap:wrap;">
            <strong>${esc(NUMERO[ctrl.id] ? `${NUMERO[ctrl.id]} · ` : '')}${esc(nombre)}</strong>
            <span class="badge badge--estado badge--${meta.badge}">${esc(meta.texto)}</span>
            <button type="button" class="guide-link" data-guide="${esc(ctrl.id)}" style="margin-left:auto;" aria-label="Ver la guía de ${esc(nombre)}">▶ Guía</button>
          </div>
          <div class="text-sm text-muted">${esc(ctrl.description)}</div>
          <div style="margin-top:var(--sp-1);">${htmlParametrosDe(ctrl.id)}</div>
          ${detalle}
        </div>
      </li>`;
  }

  function htmlQueCorre(est, frenado) {
    const por = Object.fromEntries(ORDEN_GRUPOS.map(k => [k, est.filter(e => e.estado === k)]));
    const hostNeto = por.necesita_dato.find(e => e.pide.includes('neto'))?.ctrl.id || null;
    const contadores = ORDEN_CONTADORES.map(k => `
      <div style="border-radius:var(--radius-md);padding:var(--sp-2) var(--sp-3);background:${ESTADOS[k].bg};">
        <div style="font-size:var(--text-xl);font-weight:var(--fw-bold);color:${ESTADOS[k].fg};">${por[k].length}</div>
        <div class="text-sm" style="font-weight:var(--fw-semibold);color:${ESTADOS[k].fg};">${esc(ESTADOS[k].titulo)}</div>
        <div class="text-sm text-muted">${esc(ESTADOS[k].sub)}</div>
      </div>`).join('');
    const grupos = ORDEN_GRUPOS.filter(k => por[k].length).map(k => {
      const dot = ESTADOS[k].dot
        ? `<span class="status-dot status-dot--${ESTADOS[k].dot} status-dot--xs"></span>`
        : '<span class="status-dot status-dot--xs" style="background:var(--color-primary);"></span>';
      return `
        <div class="js-grupo" data-estado="${esc(k)}" style="border:1px solid var(--color-border);border-radius:var(--radius-md);overflow:hidden;margin-top:var(--sp-3);background:var(--color-surface);">
          <div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-4);background:var(--color-bg-subtle);font-weight:var(--fw-semibold);">
            ${dot}${esc(ESTADOS[k].titulo)} · ${por[k].length}
          </div>
          <ul style="list-style:none;padding:0;margin:0;">${por[k].map(e => htmlControl(e, frenado, hostNeto)).join('')}</ul>
        </div>`;
    }).join('');
    const pendientes = `
      <details class="js-todavia-no" style="margin-top:var(--sp-3);padding:var(--sp-2) var(--sp-4);border:1px solid var(--color-border);border-radius:var(--radius-md);background:var(--color-surface);">
        <summary style="cursor:pointer;font-weight:var(--fw-semibold);">Todavía no están en la app · ${TODAVIA_NO.length}</summary>
        <p class="form-hint" style="margin:var(--sp-2) 0;">Son controles del catálogo que la app todavía no corre. Se listan sólo para que sepas que faltan.</p>
        <ul style="margin:0 0 var(--sp-2) var(--sp-5);" class="text-sm">
          ${TODAVIA_NO.map(([num, nom]) => `<li>${esc(num)}${nom ? ` · ${esc(nom)}` : ''}</li>`).join('')}
        </ul>
      </details>`;
    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:var(--sp-2);">${contadores}</div>
      ${grupos}
      ${pendientes}`;
  }

  function render() {
    const c = state.carga;
    const est = estadoControles();
    const frenado = frenoPorCliente();
    for (const { ctrl, estado } of est) if (!CORREN.has(estado)) state.seleccion.delete(ctrl.id);
    const elegidos = frenado ? [] : est.filter(e => CORREN.has(e.estado) && state.seleccion.has(e.ctrl.id));
    const nListos = elegidos.filter(e => e.estado === 'listo').length;
    const nMenos = elegidos.length - nListos;
    const esperan = est.filter(e => e.estado === 'necesita_dato').map(e => NUMERO[e.ctrl.id] || e.ctrl.id);

    root.innerHTML = `
      <div class="page-content" style="max-width:960px;">
        <h1 style="margin-bottom:var(--sp-2);">Paquete Meta4</h1>
        <p class="text-muted" style="margin-bottom:var(--sp-5);">
          Soltá la carpeta que dejó la extracción (la de <code>Controles automáticos</code>). Se lee en tu
          navegador: el paquete no se sube a ningún lado y no se guarda, sólo los resultados.
        </p>

        <label class="file-drop js-drop" style="margin-bottom:var(--sp-5);">
          <span class="file-drop__icon">📦</span>
          <span class="file-drop__text">
            ${c ? `<strong>${esc(c.carpeta || 'Paquete cargado')}</strong> · ${Object.keys(c.tablas).length} tablas. Soltá otra carpeta para reemplazarlo.`
              : '<strong>Soltá la carpeta acá</strong> o hacé clic para elegirla.'}
          </span>
          <input type="file" class="js-input" webkitdirectory multiple hidden>
        </label>

        ${c && state.restaurado ? `<div class="alert alert--info js-sigue-cargado" role="status" style="margin-bottom:var(--sp-3);">
          <div><strong>El paquete sigue cargado.</strong> Es el de la corrida que acabás de ver: podés sumar un archivo en «Archivos del período» y correr de nuevo.
          Se mantiene mientras no cierres ni recargues esta pestaña; soltar otra carpeta lo reemplaza.</div></div>` : ''}

        ${c ? `
          ${frenado ? `<div role="alert" class="alert alert--danger js-freno" style="margin-bottom:var(--sp-3);"><div><strong>No se puede correr: el paquete es de otro cliente.</strong> ${esc(frenado)}</div></div>` : ''}
          ${htmlIdentificacion()}
          ${avisos().map(a => `<div class="alert alert--warning" style="margin-bottom:var(--sp-3);">⚠ ${esc(a)}</div>`).join('')}` : ''}

        <div class="js-parametros" style="margin-bottom:var(--sp-5);"></div>

        ${c ? `
          <div class="card" style="margin-bottom:var(--sp-5);">
            <div class="card__header"><h3>Qué trae</h3></div>
            <div class="card__body">
              ${state.paquete?.mesesConPagos?.length ? `<p class="form-hint" style="margin-bottom:var(--sp-3);">Meses con pagos en el acumulado: ${esc(state.paquete.mesesConPagos.map(periodToLabel).join(', '))}.</p>` : ''}
              ${htmlTablas()}
            </div>
          </div>

          ${htmlNoUsados()}

          ${htmlArchivos()}

          <div class="card" style="margin-bottom:var(--sp-5);">
            <div class="card__header"><h3>Qué controlar</h3></div>
            <div class="card__body">
              <div class="form-group">
                <label class="form-label" for="js-period">Período a controlar</label>
                <input type="month" id="js-period" class="form-input" style="max-width:220px;" value="${esc(state.period)}">
                <p class="form-hint">Se completa con el del paquete; cambialo sólo si el paquete trae más de un mes liquidado.</p>
              </div>
              ${htmlEmpresas()}
              ${htmlQueCorre(est, frenado)}
            </div>
            <div class="card__footer" style="display:flex;justify-content:space-between;align-items:center;gap:var(--sp-3);">
              <span class="text-sm text-muted js-pie">${frenado ? 'No corre ninguno: el paquete es de otro cliente.'
                : `Corren ${elegidos.length}: ${nListos} listo${nListos === 1 ? '' : 's'} y ${nMenos} listo${nMenos === 1 ? '' : 's'} con menos.`
                  + (esperan.length ? ` ${esperan.length === 1 ? 'El' : 'Los'} ${esc(esperan.join(' y '))} se ${esperan.length === 1 ? 'suma' : 'suman'} cuando completes lo que piden (el concepto del neto o los archivos del período).` : '')}</span>
              <button class="btn btn--primary js-run" ${elegidos.length && !state.corriendo && !frenado ? '' : 'disabled'}>
                ${state.corriendo ? 'Corriendo…' : `▶ Correr ${elegidos.length} control${elegidos.length === 1 ? '' : 'es'}`}
              </button>
            </div>
          </div>` : ''}
      </div>`;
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
    const noCorrian = new Set(estadoControles().filter(e => !CORREN.has(e.estado)).map(e => e.ctrl.id));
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
    // Los que no podían correr y con el neto ya pueden arrancan tildados, como los demás (P4).
    for (const e of estadoControles()) if (noCorrian.has(e.ctrl.id) && CORREN.has(e.estado)) state.seleccion.add(e.ctrl.id);
    showToast(`Guardado para ${client.name}: el neto se toma del concepto ${n}.`, 'success');
    render();
  }

  async function cargar(files, carpeta = null) {
    if (!files.length) return;
    // El acumulado de un cliente grande pesa más de 100 MB: se lee por partes y
    // la pantalla muestra por dónde va, en vez de quedar congelada.
    const texto = root.querySelector('.file-drop__text');
    const avance = (archivo, x) => {
      if (texto) texto.innerHTML = `<strong>Leyendo ${esc(archivo)}…</strong> ${Math.round(x * 100)} %`;
    };
    try {
      state.carga = await leerCarga(files, { onProgress: avance, carpeta });
    } catch (err) {
      showToast(`No se pudo leer la carpeta: ${err.message}`, 'error');
      return;
    }
    if (Object.keys(state.carga.tablas).length === 0) {
      showToast('En lo que soltaste no hay ningún CSV del paquete. ¿Es la carpeta correcta?', 'warning');
    }
    const r = state.carga.resumen;
    state.nombre = leerNombreCarpeta(state.carga.carpeta);
    // El período a controlar sale del paquete (resumen.json, o el nombre de la carpeta); sigue editable.
    if (r?.period) state.period = r.period;
    else if (state.nombre?.period) state.period = state.nombre.period;
    state.netoError = null;
    state.restaurado = false;
    // Los archivos del período son de un paquete y de un período: con otro paquete se vuelven a cargar.
    for (const k of Object.keys(state.archivos)) state.archivos[k] = [];
    state.avisoArchivos = null;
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
    // Listos y listos con menos arrancan tildados (P4).
    state.seleccion = new Set(estadoControles().filter(e => CORREN.has(e.estado)).map(e => e.ctrl.id));
    render();
  }

  /** Suma archivos del período de un tipo (bytes en memoria; nada se sube). Uno con el mismo nombre se reemplaza. */
  async function sumarArchivos(kind, files) {
    if (!files.length) return;
    const leidos = [];
    for (const f of files) {
      try { leidos.push({ nombre: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); }
      catch (err) { state.avisoArchivos = `No se pudo leer ${f.name}: ${err.message}`; }
    }
    const noCorrian = new Set(estadoControles().filter(e => !CORREN.has(e.estado)).map(e => e.ctrl.id));
    const nombres = new Set(leidos.map(a => a.nombre));
    state.archivos[kind] = [...(state.archivos[kind] || []).filter(a => !nombres.has(a.nombre)), ...leidos];
    if (!leidos.length) state.avisoArchivos ||= 'No se pudo leer ningún archivo.'; else if (leidos.length === files.length) state.avisoArchivos = null;
    // Los que no podían correr y con el archivo ya pueden arrancan tildados, como los demás.
    for (const e of estadoControles()) if (noCorrian.has(e.ctrl.id) && CORREN.has(e.estado)) state.seleccion.add(e.ctrl.id);
    render();
  }

  async function correr() {
    if (frenoPorCliente()) return;
    const corren = new Set(estadoControles().filter(e => CORREN.has(e.estado)).map(e => e.ctrl.id));
    const ids = controles.map(c => c.id).filter(id => state.seleccion.has(id) && corren.has(id));
    if (!ids.length) return;
    state.corriendo = true;
    render();
    try {
      const tol = resolveClientTolerance(client);
      const notes = `Paquete Meta4${state.carga.carpeta ? `: ${state.carga.carpeta}` : ''}`
        + (state.empresas.length ? ` · empresa ${state.empresas.join(', ')}` : '');
      const mapping = { paquete: state.paquete, period: state.period, carga: state.carga, archivos: state.archivos, clientCode: client.code };
      const results = ids.map(controlId => {
        let res;
        try { res = CONTROL_REGISTRY[controlId].run([], [], mapping); }
        catch { res = { roto: true, error: 'No se pudo ejecutar: algo del paquete o de la configuración hizo fallar el cálculo, así que no se comparó nada. Revisalo y volvé a correrlo; si sigue pasando, avisá.' }; }
        return { controlId, results: stampTolerance(res, tol) };
      });
      // Todo junto: si no se puede guardar, no queda una corrida a medias tapando la anterior.
      const runId = await saveCompleteControlRun({
        clientCode: client.code, period: state.period, selectedControls: ids, notes, warnings: avisos(), diffTolerance: tol, results,
      });
      // El paquete queda en memoria para "Volver al paquete" desde los resultados (no se guarda en disco).
      savePaqueteSession({ clientId: client.id, runId, carga: state.carga, nombre: state.nombre, period: state.period,
        empresas: state.empresas, avisoEmpresas: state.avisoEmpresas, archivos: state.archivos, seleccion: state.seleccion });
      window.location.hash = `#/control-results/${runId}`;
    } catch (err) {
      state.corriendo = false;
      render();
      showToast(saveErrorMessage(err), 'danger', 0);
    }
  }

  function wire() {
    const drop = root.querySelector('.js-drop');
    const input = root.querySelector('.js-input');
    input.addEventListener('change', () => cargar([...input.files]));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('file-drop--dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('file-drop--dragover'));
    drop.addEventListener('drop', async (e) => {
      e.preventDefault();
      drop.classList.remove('file-drop--dragover');
      const { files, carpeta } = await filesFromDrop(e.dataTransfer);
      cargar(files, carpeta);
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
      if (cb.checked) state.seleccion.add(cb.value); else state.seleccion.delete(cb.value);
      render();
    }));
    // "cambiar" abre el editor de parámetros del cliente (el mismo de siempre).
    root.querySelectorAll('.js-cambiar-param').forEach(b => b.addEventListener('click', () => {
      state.abrirParametros = true;
      render();
      root.querySelector('.js-parametros')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    root.querySelectorAll('.js-archivo-input').forEach(inp => inp.addEventListener('change', () => sumarArchivos(inp.dataset.kind, [...inp.files])));
    root.querySelectorAll('.js-quitar-archivo').forEach(b => b.addEventListener('click', () => {
      state.archivos[b.dataset.kind].splice(Number(b.dataset.i), 1);
      render();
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
    state.seleccion = new Set(previa.seleccion);
    state.restaurado = true;
    rearmar();
  }
  render();
  // "Ejecutar de nuevo" desde los resultados: vuelve a correr con lo mismo que estaba tildado.
  if (previa && tomarCorrerDeNuevo(client.id)) await correr();
}
