// meta4ParametrosEditor.js — "Parámetros del cliente" de la pantalla Paquete Meta4
//
// Lo que un cliente liquida distinto de la norma (spec del importador §5,
// criterio de Guille del 04/12/2026): se prende acá, queda en la configuración
// del cliente (`controlConfigs`, clave m4p_parametros, D-110) y viaja al equipo
// con el seed. Los controles lo marcan en resultados como "específico del
// cliente", con el motivo que se cargue acá.
//
// Versión mínima: un nivel por vez (todo el cliente o una empresa de la base,
// que pisa al cliente para esa empresa), cada parámetro con el valor de la norma,
// el valor de este nivel y el motivo. Vacío en un nivel = no se carga ahí.
//
// Vive en js/ui/ y no en el módulo de los controles porque es pantalla, no
// cálculo (mismo criterio que pianoAsientoConfigEditor.js).

import { PARAM_DEFS, parametroValido, textoValor } from '../controls/meta4Parametros.js';
import { icon } from './icons.js';
import { mensajeError } from '../utils/mensajeError.js';

const NIVEL_CLIENTE = '__cliente__';

/**
 * @param {HTMLElement} container
 * @param {object} opts
 * @param {object|null} opts.config - lo guardado: { cliente, empresas, motivos }
 * @param {string[]} [opts.empresas] - empresas de la base que se pueden elegir como nivel
 * @param {string[]} [opts.solo] - si viene, sólo se muestran esos parámetros; los demás quedan guardados como estaban
 * @param {boolean} [opts.openByDefault]
 * @param {(config: object) => Promise<void>} opts.onSave
 */
export function renderMeta4ParametrosEditor(container, opts = {}) {
  const { config = null, solo = null, empresas = [], openByDefault = false, guardadoRecien = false, onSave = async () => {} } = opts;
  // Copia de trabajo; lo que no se edita acá (otros parámetros del script) se conserva.
  const cfg = {
    ...(config || {}),
    cliente: { ...(config?.cliente || {}) },
    empresas: Object.fromEntries(Object.entries(config?.empresas || {}).map(([e, v]) => [e, { ...v }])),
    motivos: { ...(config?.motivos || config?._motivos || {}) },
  };
  delete cfg._motivos;
  let nivel = NIVEL_CLIENTE;
  let error = null;
  let guardado = guardadoRecien;

  const wrap = document.createElement('div');
  container.appendChild(wrap);

  const capa = () => (nivel === NIVEL_CLIENTE ? cfg.cliente : (cfg.empresas[nivel] ||= {}));
  const niveles = () => [...new Set([...empresas, ...Object.keys(cfg.empresas)])].sort();
  const cargados = () => {
    const n = Object.keys(cfg.cliente).filter(k => PARAM_DEFS[k]).length
      + Object.values(cfg.empresas).reduce((s, c) => s + Object.keys(c).filter(k => PARAM_DEFS[k]).length, 0);
    return n;
  };

  function control(nombre, def, valor) {
    const tiene = valor !== undefined;
    if (def.tipo === 'bool' || def.tipo === 'auto') {
      const ops = [['', `como la norma (${textoValor(def.default)})`], ['true', 'sí'], ['false', 'no']];
      if (def.tipo === 'auto') ops.push(['auto', 'automático']);
      const actual = tiene ? String(valor) : '';
      return `<select class="form-input" data-m4p-param="${nombre}" style="max-width:220px;">
        ${ops.map(([v, l]) => `<option value="${v}" ${v === actual ? 'selected' : ''}>${esc(l)}</option>`).join('')}
      </select>`;
    }
    if (def.tipo === 'opcion') {
      const ops = [['', `como la norma (${textoValor(def.default)})`], ...(def.opciones || []).map(o => [o, o.replace(/_/g, ' ')])];
      return `<select class="form-input" data-m4p-param="${nombre}" style="max-width:260px;">
        ${ops.map(([v, l]) => `<option value="${esc(v)}" ${v === (tiene ? String(valor) : '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}
      </select>`;
    }
    const texto = !tiene ? '' : Array.isArray(valor) ? valor.join(', ') : valor === null ? '' : def.tipo === 'porcentaje' ? textoValor(valor) : String(valor);
    const ph = def.tipo === 'concepto' ? 'número de concepto' : def.tipo === 'porcentaje' ? `porcentaje (${textoValor(def.default)})` : def.tipo === 'conceptos' ? 'números de concepto separados por coma' : def.tipo === 'legajos' ? 'legajos separados por coma' : nombre === 'no_son_ausencia' ? 'números de concepto separados por coma' : 'columnas separadas por coma';
    return `<input type="text" class="form-input" data-m4p-param="${nombre}" value="${esc(texto)}" placeholder="${esc(ph)}" style="max-width:220px;">`;
  }

  /** Lo escrito en pantalla → valor del parámetro (undefined = no se carga en este nivel). */
  function leer(def, raw) {
    const s = String(raw ?? '').trim();
    if (def.tipo === 'bool' || def.tipo === 'auto') return s === '' ? undefined : s === 'auto' ? 'auto' : s === 'true';
    if (s === '') return undefined;
    if (def.tipo === 'opcion') return s;
    if (def.tipo === 'concepto') return /^\d+$/.test(s) ? Number(s) : s;
    if (def.tipo === 'porcentaje') return /^\d+([.,]\d+)?\s*%?$/.test(s) ? Number(s.replace('%', '').trim().replace(',', '.')) : s;
    if (def.tipo === 'conceptos') return s.split(',').map(x => x.trim()).filter(Boolean).map(x => (/^\d+$/.test(x) ? Number(x) : x));
    return s.split(',').map(x => (def.tipo === 'columnas' ? x.trim().toUpperCase() : x.trim())).filter(Boolean);
  }

  function dibujar(abierto) {
    const c = capa();
    const filas = Object.entries(PARAM_DEFS).filter(([k]) => !solo || solo.includes(k)).map(([nombre, def]) => `
      <tr style="border-top:1px solid var(--color-border);vertical-align:top;">
        <td style="padding:var(--sp-2);">
          <div style="font-weight:var(--fw-semibold);">${esc(def.label)}</div>
          <div class="text-sm text-muted">${esc(ayudaParaAnalista(def.ayuda))}</div>
          ${def.soloLocal ? `<div class="text-sm" style="color:var(--color-warning);">${icon('candado')} ${esc(def.soloLocal)}</div>` : ''}
          <div class="text-sm text-muted">Regla general: ${esc(textoValor(def.default))}</div>
        </td>
        <td style="padding:var(--sp-2);">${control(nombre, def, c[nombre])}</td>
        <td style="padding:var(--sp-2);">
          <input type="text" class="form-input" data-m4p-motivo="${nombre}" value="${esc(cfg.motivos[nombre] || '')}" placeholder="por qué el cliente lo hace distinto">
        </td>
      </tr>`).join('');
    const nCargados = cargados();
    // Un parámetro cargado sin motivo no frena, pero se avisa: el motivo es lo que lee el analista en resultados.
    const sinMotivo = Object.keys(PARAM_DEFS).filter(k => (k in cfg.cliente || Object.values(cfg.empresas).some(e => k in e)) && !cfg.motivos[k]);
    const aviso = sinMotivo.length ? `Sin motivo: ${sinMotivo.join(', ')}. En resultados va a salir "sin motivo cargado".` : null;
    wrap.innerHTML = `
      <details ${abierto ? 'open' : ''} style="padding:var(--sp-3) var(--sp-4);border:1px solid var(--color-border);
        border-radius:var(--radius-md);background:var(--color-surface);">
        <summary style="cursor:pointer;font-weight:var(--fw-semibold);color:var(--accion);list-style:none;">
          ▸ Parámetros del cliente · ${nCargados ? `${nCargados} cargado${nCargados === 1 ? '' : 's'}` : 'todos como la norma'}
        </summary>
        <p class="text-sm text-muted" style="margin:var(--sp-2) 0;max-width:720px;">
          Lo que este cliente liquida distinto de la norma. Lo normativo ya está en cada control: acá va sólo lo
          propio del cliente, con su motivo. Sale en los resultados como "específico del cliente" y viaja al equipo
          con la configuración que se publica.
        </p>
        <div class="form-group" style="margin-bottom:var(--sp-2);" ${solo ? 'hidden' : ''}>
          <label class="form-label" for="js-m4p-nivel">Se carga para</label>
          <select id="js-m4p-nivel" class="form-input" style="max-width:320px;">
            <option value="${NIVEL_CLIENTE}" ${nivel === NIVEL_CLIENTE ? 'selected' : ''}>Todo el cliente</option>
            ${niveles().map(e => `<option value="${esc(e)}" ${nivel === e ? 'selected' : ''}>Empresa ${esc(e)} (pisa al cliente)</option>`).join('')}
          </select>
          ${niveles().length ? '' : '<p class="form-hint">Cargá el paquete para poder elegir una empresa de la base.</p>'}
        </div>
        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
            <thead><tr>
              <th style="text-align:left;padding:var(--sp-2);">Parámetro</th>
              <th style="text-align:left;padding:var(--sp-2);">Valor ${nivel === NIVEL_CLIENTE ? 'del cliente' : `de la empresa ${esc(nivel)}`}</th>
              <th style="text-align:left;padding:var(--sp-2);">Motivo</th>
            </tr></thead>
            <tbody>${filas}</tbody>
          </table>
        </div>
        ${error ? `<div role="alert" class="alert alert--danger" style="margin-top:var(--sp-2);">${esc(error)}</div>` : ''}
        ${aviso ? `<div role="status" class="alert alert--warning" style="margin-top:var(--sp-2);">${esc(aviso)}</div>` : ''}
        ${guardado && !error ? '<p class="form-hint" style="margin-top:var(--sp-2);">Guardado. Se usa en la próxima corrida.</p>' : ''}
        <div style="margin-top:var(--sp-3);text-align:right;">
          <button type="button" class="btn btn--secondary btn--sm js-m4p-guardar">Guardar parámetros</button>
        </div>
      </details>`;

    wrap.querySelector('#js-m4p-nivel').addEventListener('change', (e) => {
      const errores = tomarPantalla();
      nivel = e.target.value; error = errores.length ? `Quedó sin tomar: ${errores.join('; ')}.` : null; guardado = false; dibujar(true);
    });
    wrap.querySelector('.js-m4p-guardar').addEventListener('click', guardar);
  }

  /** Pasa lo que está en pantalla al nivel elegido; devuelve los errores de tipo. */
  function tomarPantalla() {
    const c = capa();
    const errores = [];
    wrap.querySelectorAll('[data-m4p-param]').forEach(el => {
      const nombre = el.dataset.m4pParam;
      const v = leer(PARAM_DEFS[nombre], el.value);
      if (v === undefined) { delete c[nombre]; return; }
      if (!parametroValido(nombre, v)) { errores.push(`${PARAM_DEFS[nombre].label}: "${el.value}" no es un valor válido`); return; }
      c[nombre] = v;
    });
    wrap.querySelectorAll('[data-m4p-motivo]').forEach(el => {
      const s = el.value.trim();
      if (s) cfg.motivos[el.dataset.m4pMotivo] = s; else delete cfg.motivos[el.dataset.m4pMotivo];
    });
    if (nivel !== NIVEL_CLIENTE && !Object.keys(c).length) delete cfg.empresas[nivel];
    return errores;
  }

  async function guardar() {
    const errores = tomarPantalla();
    if (errores.length) { error = `No se guardó: ${errores.join('; ')}.`; guardado = false; dibujar(true); return; }
    try {
      await onSave(JSON.parse(JSON.stringify(cfg)));
      error = null;
      guardado = true;
    } catch (e) {
      error = `No se pudo guardar. ${mensajeError(e)}`;
      guardado = false;
    }
    dibujar(true);
  }

  dibujar(openByDefault);
}

/**
 * La ayuda de un parámetro tal como la lee el analista: las notas internas («A revisar: se decidió sin …») quedan en
 * el código y en DECISIONS, no en la pantalla.
 */
function ayudaParaAnalista(ayuda) {
  return String(ayuda ?? '').replace(/\s*A revisar:[^.]*\.?/g, '').trim();
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
