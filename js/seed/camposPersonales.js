// camposPersonales.js — Qué parte de una configuración es de empleados
//
// El seed es un archivo que se comparte con todo el equipo y se publica junto con
// la app, así que un legajo o un mail cargado en una configuración no puede salir
// en él: queda en el navegador de quien lo cargó. Cada control declara en el
// registry cuáles son esos campos (`config[].personalFields`); los parámetros del
// paquete Meta4 los declaran aparte (`PARAMS_SOLO_LOCALES`, D-110).

import { CONTROL_REGISTRY } from '../controls/registry.js';
import { PARAMETROS_CONFIG_ID, parametrosParaSeed } from '../controls/meta4Parametros.js';

const declaracion = (key) => Object.values(CONTROL_REGISTRY)
  .flatMap(c => c.config || [])
  .find(cfg => cfg.key === key);

const camposDe = (key) => declaracion(key)?.personalFields || [];

/** La configuración sin los campos de empleados. No modifica `params`. */
export function sinPersonales(key, params) {
  if (key === PARAMETROS_CONFIG_ID) return parametrosParaSeed(params);
  const campos = camposDe(key);
  return Object.fromEntries(Object.entries(params || {}).filter(([k]) => !campos.includes(k)));
}

/**
 * Sólo los campos de empleados que la configuración tiene. Uno que no está no se
 * inventa: para algunos controles "no está" y "está vacío" no son lo mismo.
 */
export function soloPersonales(key, params) {
  const campos = camposDe(key);
  return Object.fromEntries(Object.entries(params || {}).filter(([k]) => campos.includes(k)));
}

/** La configuración con la que arranca un control que el cliente nunca configuró. */
export function configDeFabrica(key) {
  return declaracion(key)?.default() || {};
}
