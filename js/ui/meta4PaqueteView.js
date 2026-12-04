// meta4PaqueteView.js — Pantalla "Paquete Meta4" (#/paquete-meta4/:clientId)
//
// El analista suelta la carpeta que dejó la extracción de Meta4 (un CSV por
// tabla + resumen.json). La pantalla:
//   1. lee los archivos y reconoce cada tabla por el nombre y por sus columnas;
//   2. muestra lo que dice resumen.json y avisa si el cliente o el período no
//      coinciden con lo elegido (supuesto D2 de la spec: manda la pantalla);
//   3. por cada control del paquete dice "listo" o qué le falta;
//   4. corre los elegidos y guarda la corrida como cualquier otra, así los
//      resultados se ven en la pantalla de siempre y entran al Estado mensual.
//
// Los datos no salen del navegador: se leen con `File.text()` y lo único que se
// guarda son los resultados de cada control (no el paquete). Ver
// specs/importador-paquete-meta4.md.

import { getClient, createControlRun, saveControlRunResults, getControlConfig, saveControlConfig } from '../db.js';
import { CONTROL_REGISTRY } from '../controls/registry.js';
import { filterControlsForClient } from '../controls/scope.js';
import { resolveClientTolerance, stampTolerance } from '../controls/tolerance.js';
import { armarPaquete, evaluarNecesidades } from '../controls/meta4Paquete.js';
import { PARAMETROS_CONFIG_ID, textoValor } from '../controls/meta4Parametros.js';
import { renderMeta4ParametrosEditor } from './meta4ParametrosEditor.js';
import { PAQUETE_TABLAS, leerCarga, clienteCoincide } from '../parsers/meta4PaqueteParser.js';
import { currentPeriod, previousPeriod, periodToLabel } from '../utils/dates.js';
import { setHeader } from './appHeader.js';
import { showToast } from './toast.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const fmtInt = (n) => Number(n).toLocaleString('es-AR');

// Recorre lo que se soltó con drag & drop: una carpeta llega como entrada de
// directorio y hay que leerla por dentro (readEntries devuelve de a tandas).
async function filesFromDrop(dataTransfer) {
  const items = [...(dataTransfer.items || [])];
  const entries = items.map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.length === 0) return [...(dataTransfer.files || [])];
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
  return out;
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
  );

  // Parámetros del cliente (D-110): lo que liquida distinto de la norma.
  let parametros = null;
  try { parametros = (await getControlConfig(client.code, PARAMETROS_CONFIG_ID))?.params || null; }
  catch (err) { showToast(`No se pudieron leer los parámetros del cliente: ${err.message}. Los controles corren con la norma.`, 'warning'); }

  const state = {
    carga: null,
    period: previousPeriod(currentPeriod()),
    empresas: [],          // las elegidas; vacío = todas
    avisoEmpresas: null,
    paquete: null,
    seleccion: new Set(),
    corriendo: false,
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
      motivos: state.carga ? evaluarNecesidades(ctrl.id, state.carga, state.paquete, state.period) : ['todavía no se cargó el paquete'],
    }));
  }

  function avisos() {
    const out = [];
    const r = state.carga?.resumen;
    if (!state.carga) return out;
    if (!r) out.push('El paquete no trae resumen.json: no se puede confirmar de qué cliente y período es. Revisá la carpeta antes de correr.');
    if (r && clienteCoincide(r.cliente, client) === false) {
      out.push(`El paquete dice que es del cliente "${r.cliente}" y estás en ${client.name}. Si es un error, volvé al inicio y abrí el cliente correcto. Si es el mismo cliente con otro nombre en la extracción, el admin carga esa clave en el cliente (modo admin) y el aviso no vuelve a salir.`);
    }
    if (r?.period && r.period !== state.period) {
      out.push(`El paquete es de ${periodToLabel(r.period)} y vas a controlar ${periodToLabel(state.period)}.`);
    }
    for (const e of r?.errores || []) out.push(`La extracción informó un error: ${typeof e === 'string' ? e : JSON.stringify(e)}`);
    if (state.avisoEmpresas) out.push(state.avisoEmpresas);
    for (const e of state.carga.errores) out.push(e);
    for (const a of state.paquete?.parametros?.avisos || []) out.push(a);
    return out;
  }

  function htmlTablas() {
    const c = state.carga;
    const filas = Object.entries(PAQUETE_TABLAS).map(([t, def]) => {
      let badge;
      if (!c.tablas[t]) badge = def.soloConCorte
        ? `<span class="badge badge--neutral">no vino (${c.resumen?.empresa ? 'el portero corta por empresa y no la bajó: paquete de antes de la v3' : 'viene sólo si el portero corta por empresa'})</span>`
        : def.extra
          ? '<span class="badge badge--neutral">no vino (paquete de antes de la v3 del portero)</span>'
          : '<span class="badge badge--neutral">no vino</span>';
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

  function htmlParametros() {
    const distintos = state.paquete ? state.paquete.parametrosPorNivel() : [];
    if (!distintos.length) return '<p class="form-hint">Parámetros del cliente: todos como la norma.</p>';
    const aplica = (d) => (d.origen && d.origen !== 'cliente' ? `sólo para los legajos de la ${d.origen}` : 'todo el cliente');
    return `<p class="form-hint">Específico del cliente: ${distintos.map(d => `${esc(d.nombre)} = ${esc(textoValor(d.valor))} (${esc(aplica(d))})`).join('; ')}.</p>`;
  }

  function render() {
    const c = state.carga;
    const r = c?.resumen;
    const est = estadoControles();
    for (const { ctrl, motivos } of est) if (motivos.length) state.seleccion.delete(ctrl.id);
    const listos = est.filter(e => e.motivos.length === 0);
    const elegidos = listos.filter(e => state.seleccion.has(e.ctrl.id));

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

        <div class="js-parametros" style="margin-bottom:var(--sp-5);"></div>

        ${c ? `
          ${avisos().map(a => `<div class="alert alert--warning" style="margin-bottom:var(--sp-3);">⚠ ${esc(a)}</div>`).join('')}

          <div class="card" style="margin-bottom:var(--sp-5);">
            <div class="card__header"><h3>Qué trae</h3></div>
            <div class="card__body">
              ${r ? `<p class="text-sm" style="margin-bottom:var(--sp-3);">
                  Cliente <strong>${esc(r.cliente ?? '—')}</strong> ·
                  Período <strong>${esc(r.period ? periodToLabel(r.period) : '—')}</strong> ·
                  ${r.empresa ? `Empresa <strong>${esc(r.empresa)}</strong> · ` : ''}
                  Acumulado de <strong>${esc(r.mesesAcumulado ?? '—')}</strong> meses
                </p>` : ''}
              ${state.paquete?.mesesConPagos?.length ? `<p class="form-hint" style="margin-bottom:var(--sp-3);">Meses con pagos en el acumulado: ${esc(state.paquete.mesesConPagos.map(periodToLabel).join(', '))}.</p>` : ''}
              ${htmlTablas()}
            </div>
          </div>

          <div class="card" style="margin-bottom:var(--sp-5);">
            <div class="card__header"><h3>Qué controlar</h3></div>
            <div class="card__body">
              <div class="form-group">
                <label class="form-label" for="js-period">Período a controlar</label>
                <input type="month" id="js-period" class="form-input" style="max-width:220px;" value="${esc(state.period)}">
              </div>
              ${htmlEmpresas()}
              ${htmlParametros()}
              <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:var(--sp-2);">
                ${est.map(({ ctrl, motivos }) => `
                  <li style="display:flex;gap:var(--sp-3);align-items:flex-start;">
                    <input type="checkbox" class="js-ctrl" value="${esc(ctrl.id)}" ${motivos.length ? 'disabled' : ''} ${state.seleccion.has(ctrl.id) ? 'checked' : ''} style="margin-top:4px;">
                    <div>
                      <strong>${esc(ctrl.label)}</strong>
                      ${motivos.length
                        ? `<span class="badge badge--warning">no puede correr</span><div class="text-sm text-muted">${esc(motivos.join('; '))}.</div>`
                        : '<span class="badge badge--success">listo</span>'}
                      <div class="text-sm text-muted">${esc(ctrl.description)}</div>
                    </div>
                  </li>`).join('')}
              </ul>
            </div>
            <div class="card__footer" style="display:flex;justify-content:space-between;align-items:center;gap:var(--sp-3);">
              <span class="text-sm text-muted">${elegidos.length} de ${listos.length} listos elegidos</span>
              <button class="btn btn--primary js-run" ${elegidos.length && !state.corriendo ? '' : 'disabled'}>
                ${state.corriendo ? 'Corriendo…' : `▶ Correr ${elegidos.length} control${elegidos.length === 1 ? '' : 'es'}`}
              </button>
            </div>
          </div>` : ''}
      </div>`;
    const slot = root.querySelector('.js-parametros');
    if (slot) {
      const recien = state.parametrosGuardados;
      state.parametrosGuardados = false;
      renderMeta4ParametrosEditor(slot, {
        config: parametros,
        empresas: state.paquete?.empresasDeLaBase || [],
        openByDefault: recien,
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

  async function cargar(files) {
    if (!files.length) return;
    // El acumulado de un cliente grande pesa más de 100 MB: se lee por partes y
    // la pantalla muestra por dónde va, en vez de quedar congelada.
    const texto = root.querySelector('.file-drop__text');
    const avance = (archivo, x) => {
      if (texto) texto.innerHTML = `<strong>Leyendo ${esc(archivo)}…</strong> ${Math.round(x * 100)} %`;
    };
    try {
      state.carga = await leerCarga(files, { onProgress: avance });
    } catch (err) {
      showToast(`No se pudo leer la carpeta: ${err.message}`, 'error');
      return;
    }
    if (Object.keys(state.carga.tablas).length === 0) {
      showToast('En lo que soltaste no hay ningún CSV del paquete. ¿Es la carpeta correcta?', 'warning');
    }
    const r = state.carga.resumen;
    if (r?.period) state.period = r.period;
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
    state.seleccion = new Set(estadoControles().filter(e => !e.motivos.length).map(e => e.ctrl.id));
    render();
  }

  async function correr() {
    const ids = controles.map(c => c.id).filter(id => state.seleccion.has(id));
    if (!ids.length) return;
    state.corriendo = true;
    render();
    try {
      const tol = resolveClientTolerance(client);
      const notes = `Paquete Meta4${state.carga.carpeta ? `: ${state.carga.carpeta}` : ''}`
        + (state.empresas.length ? ` · empresa ${state.empresas.join(', ')}` : '');
      const runId = await createControlRun(client.code, state.period, ids, notes, avisos(), tol);
      const mapping = { paquete: state.paquete, period: state.period, carga: state.carga };
      for (const id of ids) {
        let res;
        try { res = CONTROL_REGISTRY[id].run([], [], mapping); }
        catch (err) { res = { error: `El control falló al calcular: ${err.message}` }; }
        stampTolerance(res, tol);
        await saveControlRunResults(runId, id, res);
      }
      window.location.hash = `#/control-results/${runId}`;
    } catch (err) {
      state.corriendo = false;
      render();
      showToast(`No se pudo guardar la corrida: ${err.message}`, 'error');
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
      cargar(await filesFromDrop(e.dataTransfer));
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
    root.querySelector('.js-run')?.addEventListener('click', correr);
  }

  render();
}
