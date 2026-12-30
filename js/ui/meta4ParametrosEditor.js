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
// El renglón mide siempre lo mismo: el valor se lee a la derecha y se cambia, con su motivo, en un recuadro que se abre
// encima. Con los campos adentro del renglón, las casillas de al lado se corrían (pedido de Guille, 29/12/2026).
//
// Vive en js/ui/ y no en el módulo de los controles porque es pantalla, no
// cálculo (mismo criterio que pianoAsientoConfigEditor.js).

import { PARAM_DEFS, CATEGORIAS_DE_PARAMETROS, parametroValido, textoValor } from '../controls/meta4Parametros.js';
import { renderHelpPopover } from './helpPopover.js';
import { mensajeError } from '../utils/mensajeError.js';

const NIVEL_CLIENTE = '__cliente__';
const AYUDA_GENERAL = 'Lo que este cliente liquida distinto de la regla general. Se guarda al tildarlo, figura en los resultados como '
  + '«específico del cliente», con su motivo, y se comparte con la configuración del equipo.';

/** Lo que el editor recuerda mientras la pantalla se redibuja: lo guarda quien lo monta. */
export const estadoDeParametros = () => ({ nivel: NIVEL_CLIENTE, abierto: null, errores: {} });

/** Cierra el recuadro abierto: uno solo por pantalla, con un clic afuera o Escape. */
let cerrarOpciones = null;
document.addEventListener('click', (e) => { if (!e.target.closest?.('.js-param-opciones, .js-param-valor, .js-param-check, .js-param label')) cerrarOpciones?.(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarOpciones?.(true); });

/** Guardar redibuja la pantalla: con el botón del mouse apretado, el clic que sacó al analista del campo se perdía. */
let soltar = null;
document.addEventListener('pointerdown', () => { soltar ||= Promise.withResolvers(); });
for (const fin of ['pointerup', 'pointercancel']) document.addEventListener(fin, () => { const s = soltar; soltar = null; if (s) setTimeout(s.resolve); });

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
      estado.errores[nombre] = 'No se guardó: el valor no es válido.';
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
    await soltar?.promise;
    try { await onSave(limpio); }
    catch (e) { estado.errores[nombre] = `No se pudo guardar. ${mensajeError(e)}`; estado.abierto = nombre; dibujar(); }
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

  /** Lo que se lee a la derecha de un parámetro tildado: su valor, o el motivo si es sólo sí o no. */
  function textoDelBoton(nombre, def, cargado, valor) {
    if (conValor(def)) {
      if (!cargado) return 'Completar';
      if (Array.isArray(valor)) return valor.length === 1 ? String(valor[0]) : `${valor.length} cargados`;
      return `${OPCIONES[def.tipo] ? textoOpcion(valor) : textoValor(valor)}${def.tipo === 'porcentaje' ? ' %' : ''}`;
    }
    return cfg.motivos[nombre] ? 'Ver motivo' : 'Agregar motivo';
  }

  function opciones(nombre, def, cargado, valor) {
    const error = estado.errores[nombre];
    return `<div class="paq-param__opciones js-param-opciones" role="dialog" aria-label="${esc(def.label)}">
      ${conValor(def) ? `<label>${esc(TITULO_DEL_VALOR[def.tipo] || 'Valor')}${campo(nombre, def, cargado ? valor : undefined)}</label>` : ''}
      ${error ? `<p class="paq-param__error" role="alert">${esc(error)}</p>` : ''}
      <label>Motivo<input type="text" class="form-input js-param-motivo" data-foco="motivo-${nombre}" value="${esc(cfg.motivos[nombre] || '')}" placeholder="figura en los resultados" ${cargado ? '' : 'disabled'}></label>
      <button type="button" class="btn btn--secondary btn--sm js-param-cerrar">Cerrar</button></div>`;
  }

  function item([nombre, def]) {
    // Uno guardado igual a lo habitual no hace nada distinto: se muestra como si no estuviera.
    const cargado = nombre in capa && !iguales(capa[nombre], heredado(nombre));
    const valor = cargado ? capa[nombre] : heredado(nombre);
    const abierto = estado.abierto === nombre;
    const tildado = def.tipo === 'bool' ? valor === true : cargado || abierto;
    return `
      <li class="paq-param js-param" data-param="${nombre}">
        <input type="checkbox" id="m4p-${nombre}" class="js-param-check" data-foco="check-${nombre}" ${tildado ? 'checked' : ''}>
        <span class="paq-param__nombre"><label for="m4p-${nombre}">${esc(def.label)}</label><span class="js-param-ayuda"></span></span>
        ${cargado || abierto ? `<button type="button" class="rsm-link paq-param__valor js-param-valor" data-foco="valor-${nombre}" aria-expanded="${abierto}" aria-label="${esc(`${def.label}: ${textoDelBoton(nombre, def, cargado, valor)}`)}">${esc(textoDelBoton(nombre, def, cargado, valor))}</button>` : ''}
        ${abierto ? opciones(nombre, def, cargado, valor) : ''}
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
      estado.nivel = e.target.value; estado.abierto = null; estado.errores = {};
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
        estado.abierto = null;
        if (def.tipo === 'bool') { guardar(nombre, checked); return; }
        if (!checked) {
          if (nombre in capa) guardar(nombre, undefined); else dibujar();
          return;
        }
        if (conValor(def)) estado.abierto = nombre;
        // Entre opciones no hay «vacío»: arranca en la primera que no es la habitual.
        const primera = OPCIONES[def.tipo]?.(def, heredado(nombre))[0];
        if (primera !== undefined) { guardar(nombre, primera); return; }
        dibujar();
        wrap.querySelector(`[data-m4p-param="${nombre}"]`).focus();
      });
      li.querySelector('.js-param-valor')?.addEventListener('click', () => {
        const abrir = estado.abierto !== nombre;
        cerrarOpciones?.();
        if (!abrir) return;
        estado.abierto = nombre;
        dibujar();
        wrap.querySelector(`[data-param="${nombre}"] .js-param-opciones .form-input`).focus();
      });
      li.querySelector('.js-param-cerrar')?.addEventListener('click', () => cerrarOpciones?.(true));
      li.querySelector('[data-m4p-param]')?.addEventListener('change', (e) => guardar(nombre, leer(nombre, def, e.target.value)));
      li.querySelector('.js-param-motivo')?.addEventListener('change', (e) => {
        const s = e.target.value.trim();
        if (s) cfg.motivos[nombre] = s; else delete cfg.motivos[nombre];
        persistir(nombre);
      });
    });
  }

  // Se cierra sin perder el foco. Uno que quedó sin valor vuelve a estar sin tildar: corre como lo habitual.
  cerrarOpciones = (volver = false) => {
    const nombre = estado.abierto;
    if (!nombre || !wrap.isConnected) return;
    if (volver && wrap.contains(document.activeElement)) document.activeElement.blur();   // lo escrito se guarda al salir del campo
    estado.abierto = null;
    delete estado.errores[nombre];
    dibujar();
    if (volver) (wrap.querySelector(`[data-param="${nombre}"] .js-param-valor`) || wrap.querySelector(`#m4p-${nombre}`)).focus({ preventScroll: true });
  };

  dibujar();
}

/** Los tipos que se eligen de una lista: qué se ofrece además de lo habitual. */
const OPCIONES = {
  auto: (def, habitual) => [true, false, 'auto'].filter(o => o !== habitual),
  opcion: (def, habitual) => (def.opciones || []).filter(o => o !== habitual),
};
/** Si hay algo para completar además de la casilla: con dos opciones, tildar ya elige la que no es la habitual. */
const conValor = (def) => def.tipo !== 'bool' && !(def.tipo === 'opcion' && def.opciones.length === 2);
const TITULO_DEL_VALOR = { concepto: 'Concepto', conceptos: 'Conceptos', legajos: 'Legajos', columnas: 'Columnas', porcentaje: 'Porcentaje' };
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

const ayudaHtml = (def) => `<div class="paq-ayuda"><p>${esc(def.ayuda)}</p>${def.soloLocal ? `<p>${esc(def.soloLocal)}</p>` : ''}</div>`;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
