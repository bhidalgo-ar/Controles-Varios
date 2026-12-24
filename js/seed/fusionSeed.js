// fusionSeed.js — Qué hacer con cada dato cuando llega una configuración nueva (D-150)
//
// Al importar un seed, lo que hay en el navegador puede ser distinto por dos
// motivos muy distintos: el analista lo cambió, o es lo que trajo el seed
// anterior y nadie lo tocó. Mirando sólo el valor local y el nuevo no se
// distinguen, y una corrección publicada no le llegaba nunca a quien ya tenía la
// configuración cargada. Con un tercer dato, el valor que trajo el último seed
// aplicado (la "base"), sí:
//
//   el local es igual a la base   → nadie lo tocó: entra el valor nuevo
//   el nuevo es igual a la base   → el seed no trae novedad: queda el local
//   los tres son distintos        → lo cambió el analista: queda el local y se avisa
//   no hay base                   → no se puede saber: queda el local y se avisa
//
// Módulo puro: no toca la base de datos ni la pantalla.

import { PARAMETROS_CONFIG_ID, PARAMS_SOLO_LOCALES } from '../controls/meta4Parametros.js';

/** Igualdad por contenido, sin que importe el orden de las claves de un objeto. */
export function mismoValor(a, b) {
  return canonico(a) === canonico(b);
}

function canonico(v) {
  if (v === undefined) return 'undefined';
  return JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]]))
    : x));
}

/**
 * Elige entre el valor local y el del seed para UN dato.
 * @param {{local: any, seed: any, base: any, hayBase: boolean}} v  `undefined` = no está
 * @returns {{valor: any, avisar: boolean}}
 */
export function elegirValor({ local, seed, base, hayBase }) {
  if (mismoValor(local, seed)) return { valor: local, avisar: false };
  if (!hayBase) return { valor: local, avisar: true };
  if (mismoValor(local, base)) return { valor: seed, avisar: false };
  return { valor: local, avisar: !mismoValor(seed, base) };
}

const esObjeto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Una config como lista de datos sueltos, para que un ajuste del analista en un
// parámetro no frene la corrección de otro. En casi todas, un dato es una clave
// de `params`; en los parámetros del paquete Meta4, es un parámetro dentro de su
// capa (cliente, empresa o motivo), porque ahí la primera clave es la capa.
function aplanar(controlId, cfg) {
  const out = new Map();
  if (!cfg) return out;
  const poner = (ruta, valor) => out.set(JSON.stringify(ruta), valor);
  poner(['status'], cfg.status || 'activo');
  poner(['overrideReason'], cfg.overrideReason ?? null);
  for (const [k, v] of Object.entries(cfg.params || {})) {
    if (controlId !== PARAMETROS_CONFIG_ID || !esObjeto(v)) { poner(['params', k], v); continue; }
    if (k !== 'empresas') {
      for (const [p, x] of Object.entries(v)) poner(['params', k, p], x);
      continue;
    }
    for (const [empresa, capa] of Object.entries(v)) {
      for (const [p, x] of Object.entries(capa || {})) poner(['params', k, empresa, p], x);
    }
  }
  return out;
}

function armar(datos, paramsLocales) {
  const cfg = { params: {} };
  // Las capas que ya existían vacías se conservan (el editor las espera).
  for (const [k, v] of Object.entries(paramsLocales || {})) if (esObjeto(v) && !Object.keys(v).length) cfg.params[k] = {};
  for (const [clave, valor] of datos) {
    if (valor === undefined) continue;
    const ruta = JSON.parse(clave);
    let nodo = cfg;
    for (const paso of ruta.slice(0, -1)) nodo = (nodo[paso] ??= {});
    nodo[ruta.at(-1)] = valor;
  }
  return cfg;
}

/**
 * Fusiona la configuración local de un control con la del seed.
 * @param {string} controlId
 * @param {object} local  { status, overrideReason, params }
 * @param {object} seed   ídem
 * @param {object|undefined} base  ídem, la del último seed aplicado
 * @returns {{config: object, cambio: boolean, avisos: string[]}}  `avisos`: los
 *   datos en los que el seed trae otro valor y quedó el local.
 */
export function fusionarConfig(controlId, local, seed, base) {
  const l = aplanar(controlId, local);
  const s = aplanar(controlId, seed);
  const b = aplanar(controlId, base);
  const out = new Map();
  const avisos = new Set();
  let cambio = false;
  for (const clave of new Set([...l.keys(), ...s.keys()])) {
    const ruta = JSON.parse(clave);
    const nombre = ruta.at(-1);
    // Los parámetros que son legajos no viajan en el seed (D-110): que el
    // navegador los tenga no es una diferencia con él.
    if (controlId === PARAMETROS_CONFIG_ID && PARAMS_SOLO_LOCALES.has(nombre)) {
      out.set(clave, l.get(clave));
      continue;
    }
    const r = elegirValor({ local: l.get(clave), seed: s.get(clave), base: b.get(clave), hayBase: !!base });
    out.set(clave, r.valor);
    if (r.avisar) avisos.add(nombre);
    if (!mismoValor(r.valor, l.get(clave))) cambio = true;
  }
  return { config: armar(out, local.params), cambio, avisos: [...avisos] };
}

/** La parte de un seed que se guarda como base: lo que `applySeed` puede pisar. */
export function baseDelSeed(seed) {
  return {
    configVersion: seed.configVersion,
    clients: Object.fromEntries((seed.clients || []).map(c => [c.code, c])),
    controlConfigs: Object.fromEntries((seed.controlConfigs || []).map(c => [claveConfig(c), {
      status: c.status || 'activo',
      overrideReason: c.overrideReason ?? null,
      params: c.params || {},
    }])),
  };
}

export const claveConfig = (c) => `${c.clientCode}|${c.controlId}`;
