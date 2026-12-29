// meta4ParametrosEditor.js — "Parámetros del cliente" de la pantalla Paquete Meta4
//
// Lo que un cliente liquida distinto de la norma (spec del importador §5,
// criterio de Guille del 04/12/2026): se prende acá, queda en la configuración
// del cliente (`controlConfigs`, clave m4p_parametros, D-110) y viaja al equipo
// con el seed. Los controles lo marcan en resultados como "específico del
// cliente", con el motivo que se cargue acá.
//
// Van todos a la vista, cada uno con su casilla, y la explicación atrás del «?» (pedido de Guille, 29/12/2026, D-229).
// Se guarda al tocarlo: no hay botón de guardar. Lo que es igual a lo habitual no se guarda.
//
// Vive en js/ui/ y no en el módulo de los controles porque es pantalla, no
// cálculo (mismo criterio que pianoAsientoConfigEditor.js).

import { PARAM_DEFS, CATEGORIAS_DE_PARAMETROS, parametroValido, textoValor } from '../controls/meta4Parametros.js';
import { renderHelpPopover } from './helpPopover.js';
import { mensajeError } from '../utils/mensajeError.js';

const NIVEL_CLIENTE = '__cliente__';
const AYUDA_GENERAL = 'Lo que este cliente liquida distinto de lo habitual. Lo que es norma ya está en cada control. Se guarda solo al tocarlo, '
  + 'sale en los resultados como «específico del cliente», con su motivo, y viaja al equipo con la configuración que se publica.';

/** Lo que el editor recuerda mientras la pantalla se redibuja: lo guarda quien lo monta. */
export const estadoDeParametros = () => ({ nivel: NIVEL_CLIENTE, abiertos: new Set(), errores: {} });

const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * @param {HTMLElement} container
 * @param {object} opts
 * @param {object|null} opts.config - lo guardado: { cliente, empresas, motivos }
 * @param {object} opts.estado - `estadoDeParametros()`, el mismo en cada redibujo
 * @param {string[]} [opts.empresas] - empresas de la base que se pueden elegir como nivel
 * @param {string[]} [opts.solo] - si viene, sólo se muestran esos parámetros; los demás quedan guardados como estaban
 * @param {(config: object) => Promise<void>} opts.onSave - guarda y redibuja la pantalla
 */
export function renderMeta4ParametrosEditor(container, { config = null, estado, solo = null, empresas = [], onSave }) {
  // Copia de trabajo; lo que no se edita acá (otros parámetros del script) se conserva.
  const cfg = JSON.parse(JSON.stringify(config || {}));
  cfg.cliente ||= {};
  cfg.empresas ||= {};
  cfg.motivos = { ...(cfg.motivos || cfg._motivos || {}) };
  delete cfg._motivos;
  const niveles = [...new Set([...empresas, ...Object.keys(cfg.empresas)])].sort();
  // Con una sola empresa, cargarlo para ella o para el cliente es lo mismo: no se pregunta.
  const elegirNivel = !solo && (niveles.length > 1 || Object.keys(cfg.empresas).length > 0);
  if (!elegirNivel || !niveles.includes(estado.nivel)) estado.nivel = NIVEL_CLIENTE;
  const { nivel } = estado;
  const enCliente = nivel === NIVEL_CLIENTE;
  const capa = enCliente ? cfg.cliente : (cfg.empresas[nivel] ||= {});
  const heredado = (nombre) => (!enCliente && nombre in cfg.cliente ? cfg.cliente[nombre] : PARAM_DEFS[nombre].default);

  const wrap = document.createElement('div');
  container.appendChild(wrap);

  async function guardar(nombre, valor) {
    if (valor !== undefined && !parametroValido(nombre, valor)) {
      estado.errores[nombre] = 'No se guardó: revisá lo que escribiste.';
      dibujar();
      return;
    }
    delete estado.errores[nombre];
    if (valor === undefined || iguales(valor, heredado(nombre))) delete capa[nombre]; else capa[nombre] = valor;
    // El motivo es uno por parámetro: se va con el último lugar donde estaba cargado.
    if (!(nombre in cfg.cliente) && !Object.values(cfg.empresas).some(e => nombre in e)) delete cfg.motivos[nombre];
    await persistir(nombre);
  }

  async function persistir(nombre) {
    const limpio = JSON.parse(JSON.stringify(cfg));
    for (const [e, c] of Object.entries(limpio.empresas)) if (!Object.keys(c).length) delete limpio.empresas[e];
    try { await onSave(limpio); }
    catch (e) { estado.errores[nombre] = `No se pudo guardar. ${mensajeError(e)}`; dibujar(); }
  }

  /** El campo de un parámetro que no es sí o no, sólo con la casilla tildada. */
  function campo(nombre, def, valor) {
    const attrs = `data-m4p-param="${nombre}" data-foco="param-${nombre}" aria-label="${esc(def.label)}"`;
    if (OPCIONES[def.tipo]) {
      return `<select class="form-input" ${attrs}>${OPCIONES[def.tipo](def, heredado(nombre)).map(o => `<option value="${esc(o)}" ${o === valor ? 'selected' : ''}>${esc(textoOpcion(o))}</option>`).join('')}</select>`;
    }
    const texto = valor === undefined || valor === null ? '' : Array.isArray(valor) ? valor.join(', ') : def.tipo === 'porcentaje' ? textoValor(valor) : String(valor);
    return `<input type="text" class="form-input" ${attrs} value="${esc(texto)}" placeholder="${esc(pista(nombre, def))}">`;
  }

  function item([nombre, def]) {
    // Uno guardado igual a lo habitual no hace nada distinto: se muestra como si no estuviera.
    const cargado = nombre in capa && !iguales(capa[nombre], heredado(nombre));
    const valor = cargado ? capa[nombre] : heredado(nombre);
    const esSiNo = def.tipo === 'bool';
    const tildado = esSiNo ? valor === true : cargado || estado.abiertos.has(nombre);
    const conCampo = tildado && !esSiNo;
    const error = estado.errores[nombre];
    return `
      <li class="paq-param js-param" data-param="${nombre}">
        <input type="checkbox" id="m4p-${nombre}" class="js-param-check" data-foco="check-${nombre}" ${tildado ? 'checked' : ''}>
        <span class="js-param-ayuda"></span>
        <label for="m4p-${nombre}">${esc(def.label)}</label>
        ${conCampo || cargado ? `<div class="paq-param__campos">${conCampo ? campo(nombre, def, cargado ? valor : undefined) : ''}
          ${cargado ? `<input type="text" class="form-input js-param-motivo" data-foco="motivo-${nombre}" aria-label="Por qué: ${esc(def.label)}" value="${esc(cfg.motivos[nombre] || '')}" placeholder="¿Por qué? Sale en los resultados">` : ''}</div>` : ''}
        ${conCampo && !cargado && !error ? `<div class="paq-param__nota">Sin completar, corre como lo habitual.</div>` : ''}
        ${error ? `<div class="paq-param__nota paq-param__nota--error" role="alert">${esc(error)}</div>` : ''}
      </li>`;
  }

  function dibujar() {
    const grupos = CATEGORIAS_DE_PARAMETROS.map(([titulo, nombres]) => [titulo, nombres.filter(k => !solo || solo.includes(k))]).filter(([, nombres]) => nombres.length);
    wrap.innerHTML = `
      <section class="paq-panel"><header class="paq-panel__cab"><h3>Parámetros del cliente<span class="js-ayuda-general"></span></h3>
      ${elegirNivel ? `<div class="paq-nivel">
        <label for="js-m4p-nivel">Valen para</label>
        <select id="js-m4p-nivel" class="form-input" data-foco="nivel">
          <option value="${NIVEL_CLIENTE}">Todo el cliente</option>
          ${niveles.map(e => `<option value="${esc(e)}" ${nivel === e ? 'selected' : ''}>Sólo la empresa ${esc(e)}</option>`).join('')}
        </select></div>` : ''}</header>
      <div class="paq-params">${grupos.map(([titulo, nombres], i) => `<section class="paq-params__grupo" aria-labelledby="m4p-cat-${i}">
        <h4 id="m4p-cat-${i}">${esc(titulo)}</h4><ul>${nombres.map(n => item([n, PARAM_DEFS[n]])).join('')}</ul></section>`).join('')}</div></section>`;

    renderHelpPopover(wrap.querySelector('.js-ayuda-general'), { label: 'Parámetros del cliente', bodyHtml: esc(AYUDA_GENERAL) });
    wrap.querySelector('#js-m4p-nivel')?.addEventListener('change', (e) => {
      estado.nivel = e.target.value; estado.abiertos.clear(); estado.errores = {};
      wrap.remove();
      renderMeta4ParametrosEditor(container, { config, estado, solo, empresas, onSave });
      container.querySelector('#js-m4p-nivel').focus();
    });
    wrap.querySelectorAll('.js-param').forEach(li => {
      const nombre = li.dataset.param, def = PARAM_DEFS[nombre];
      renderHelpPopover(li.querySelector('.js-param-ayuda'), { label: def.label, bodyHtml: ayudaHtml(def) });
      li.querySelector('.js-param-check').addEventListener('change', (e) => {
        const { checked } = e.target;
        delete estado.errores[nombre];
        if (def.tipo === 'bool') { guardar(nombre, checked); return; }
        if (!checked) {
          estado.abiertos.delete(nombre);
          if (nombre in capa) guardar(nombre, undefined); else dibujar();
          return;
        }
        estado.abiertos.add(nombre);
        // Entre opciones no hay «vacío»: arranca en la primera que no es la habitual.
        const primera = OPCIONES[def.tipo]?.(def, heredado(nombre))[0];
        if (primera !== undefined) { guardar(nombre, primera); return; }
        dibujar();
        wrap.querySelector(`[data-m4p-param="${nombre}"]`).focus();
      });
      li.querySelector('[data-m4p-param]')?.addEventListener('change', (e) => guardar(nombre, leer(nombre, def, e.target.value)));
      li.querySelector('.js-param-motivo')?.addEventListener('change', (e) => {
        const s = e.target.value.trim();
        if (s) cfg.motivos[nombre] = s; else delete cfg.motivos[nombre];
        persistir(nombre);
      });
    });
  }

  dibujar();
}

/** Los tipos que se eligen de una lista: qué se ofrece además de lo habitual. */
const OPCIONES = {
  auto: (def, habitual) => [true, false, 'auto'].filter(o => o !== habitual),
  opcion: (def, habitual) => (def.opciones || []).filter(o => o !== habitual),
};
const textoOpcion = (o) => (o === true || o === false || o === 'auto' ? textoValor(o) : o.replace(/_/g, ' ').replace('ultima', 'última'));

const pista = (nombre, def) => (def.tipo === 'concepto' ? 'número de concepto' : def.tipo === 'porcentaje' ? textoValor(def.default)
  : def.tipo === 'legajos' ? 'legajos separados por coma'
    : def.tipo === 'conceptos' || nombre === 'no_son_ausencia' ? 'números de concepto separados por coma' : 'columnas separadas por coma');

/** Lo escrito en pantalla → valor del parámetro (undefined = vacío, vale lo habitual). */
function leer(nombre, def, raw) {
  const s = String(raw ?? '').trim();
  if (s === '') return undefined;
  if (def.tipo === 'auto') return s === 'auto' ? s : s === 'true';
  if (def.tipo === 'opcion') return s;
  if (def.tipo === 'concepto') return /^\d+$/.test(s) ? Number(s) : s;
  if (def.tipo === 'porcentaje') return /^\d+([.,]\d+)?\s*%?$/.test(s) ? Number(s.replace('%', '').trim().replace(',', '.')) : s;
  const partes = s.split(',').map(x => x.trim()).filter(Boolean);
  if (def.tipo === 'conceptos') return partes.map(x => (/^\d+$/.test(x) ? Number(x) : x));
  return def.tipo === 'columnas' ? partes.map(x => x.toUpperCase()) : partes;
}

/**
 * La ayuda de un parámetro tal como la lee el analista. Las notas internas (quién lo confirmó, qué falta revisar) quedan
 * en el código y en DECISIONS, y el «Sí / No» de la definición se dice como lo que se ve: la casilla.
 */
export function ayudaParaAnalista(def) {
  const frases = String(def.ayuda ?? '').split(/(?<=\.\)?)\s+(?=[A-ZÁÉÍÓÚ"(])/).filter(f => !/guille|\ba revisar\b/i.test(f)).join(' ').trim();
  return def.tipo !== 'bool' ? frases : frases.replace(/(^|\. )Sí( \([^)]*\))?:/g, '$1Tildado$2:').replace(/(^|\. )No( \([^)]*\))?:/g, '$1Sin tildar$2:');
}

function ayudaHtml(def) {
  const habitual = def.tipo === 'bool' ? (def.default ? 'tildado' : 'sin tildar') : def.tipo === 'opcion' ? textoOpcion(def.default)
    : def.tipo === 'porcentaje' ? `${textoValor(def.default)} %` : def.tipo === 'auto' ? textoValor(def.default) : '';
  const ayuda = ayudaParaAnalista(def);
  return `${esc(ayuda)}${habitual && !ayuda.includes('por defecto') ? `<p class="help-popover__note">Lo habitual: ${esc(habitual)}.</p>` : ''}${def.soloLocal ? `<p class="help-popover__note">${esc(def.soloLocal)}</p>` : ''}`;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
