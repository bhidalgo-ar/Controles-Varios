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
import { normalizarForma } from '../controls/formaDeVer.js';
import { normalizeTolerance } from '../controls/tolerance.js';
import { DEFAULT_LEGAJO_KEY_MODE, isValidLegajoKeyMode } from '../utils/legajo.js';
import { configDeFabrica, sinPersonales, soloPersonales } from './camposPersonales.js';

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
 * Igualdad de un dato de un cliente. Guardar la ficha en admin sin cambiar nada deja los convenios ordenados y los atributos
 * destildados en `false`: no es un ajuste, y tomarlo por uno frenaría la próxima corrección (D-184).
 */
export function mismoDato(campo, a, b) {
  const parejo = (v) => {
    if (campo === 'ccts') return [...(v || [])].sort();
    if (campo === 'vistaResultados') return normalizarForma(v);
    if (campo === 'attributes') return Object.fromEntries(Object.entries(v || {}).filter(([, x]) => x !== false));
    return v;
  };
  return mismoValor(parejo(a), parejo(b));
}

/**
 * Elige entre el valor local y el del seed para UN dato.
 * @param {{local: any, seed: any, base: any, hayBase: boolean, igual?: Function}} v  `undefined` = no está
 * @returns {{valor: any, avisar: boolean}}
 */
export function elegirValor({ local, seed, base, hayBase, igual = mismoValor }) {
  if (igual(local, seed)) return { valor: local, avisar: false };
  if (!hayBase) return { valor: local, avisar: true };
  if (igual(local, base)) return { valor: seed, avisar: false };
  return { valor: local, avisar: !igual(seed, base) };
}

// ── En qué partes se decide ─────────────────────────────────────────────────
// Los parámetros del paquete Meta4 son independientes entre sí: se decide uno
// por uno, y un ajuste en uno no frena la corrección de otro. Cada parámetro va
// entero —su valor en la capa del cliente y en la de cada empresa, con su
// motivo—, porque mezclar capas de dos orígenes hace correr un valor que nadie
// eligió (la de la empresa pisa a la del cliente).
//
// Las demás configuraciones van enteras: sus claves dependen unas de otras. En
// la agrupación de conceptos, tomar una lista del seed y dejar otra local puede
// poner el mismo código en las dos, y el control lo suma dos veces.
//
// Los campos de empleados (`personalFields` en el registry) quedan afuera de la
// comparación: no viajan, así que tenerlos acá no es una diferencia con el seed,
// y lo que traiga un archivo en esos campos no se toma.

const ESTADO = 'estado';
const CONTENIDO = 'configuración';

function partir(controlId, cfg) {
  const out = new Map([[ESTADO, { status: cfg?.status || 'activo', overrideReason: cfg?.overrideReason ?? null }]]);
  const params = cfg?.params || {};
  if (controlId !== PARAMETROS_CONFIG_ID) {
    return out.set(CONTENIDO, cfg?.restoDeFabrica ? {} : sinPersonales(controlId, params));
  }
  const de = (nombre) => {
    if (!out.has(nombre)) out.set(nombre, { empresas: {} });
    return out.get(nombre);
  };
  for (const [nombre, v] of Object.entries(params.cliente || {})) de(nombre).cliente = v;
  for (const [empresa, capa] of Object.entries(params.empresas || {})) {
    for (const [nombre, v] of Object.entries(capa || {})) de(nombre).empresas[empresa] = v;
  }
  return out;
}

// «Sin configurar» es lo mismo que «Activo»: los dos dejan que decida el alcance del control. Guardar la tabla de controles en
// admin deja una fila así por cada control que nadie tocó.
const mismaParte = (nombre) => (nombre !== ESTADO ? mismoValor : (a, b) => {
  const parejo = (e) => (e?.status === 'sin_configurar' ? { ...e, status: 'activo' } : e);
  return mismoValor(parejo(a), parejo(b));
});

const motivoDe = (cfg, nombre) => cfg?.params?.motivos?.[nombre];

function armarParametros(partes, motivos, paramsLocales) {
  const params = { ...paramsLocales, cliente: {}, empresas: {}, motivos: {} };
  // Las empresas que ya estaban se conservan aunque queden sin parámetros.
  for (const e of Object.keys(paramsLocales?.empresas || {})) params.empresas[e] = {};
  for (const [nombre, parte] of partes) {
    if (nombre === ESTADO || parte === undefined) continue;
    if (parte.cliente !== undefined) params.cliente[nombre] = parte.cliente;
    for (const [e, v] of Object.entries(parte.empresas)) (params.empresas[e] ??= {})[nombre] = v;
  }
  for (const [nombre, m] of Object.entries(motivos)) if (m !== undefined) params.motivos[nombre] = m;
  return params;
}

// La configuración decidida, con los campos de empleados que ya había en el
// navegador. Si no queda nada más que ellos (el seed dejó de traer la
// configuración), lo demás se completa con lo de fábrica —un control no puede
// correr con la mitad de su configuración— y se marca con `restoDeFabrica`, para
// que el próximo seed no lo tome por un ajuste del analista. La marca se va sola
// en cuanto él guarda algo.
function conPersonales(controlId, contenido, paramsLocales) {
  const propios = soloPersonales(controlId, paramsLocales);
  if (Object.keys(contenido).length) return { params: { ...contenido, ...propios } };
  const deFabrica = configDeFabrica(controlId);
  if (Object.entries(propios).every(([k, v]) => mismoValor(v, deFabrica[k]))) return { params: contenido };
  return { params: { ...deFabrica, ...propios }, restoDeFabrica: true };
}

/**
 * Fusiona la configuración local de un control con la del seed.
 * @param {string} controlId
 * @param {object} local  { status, overrideReason, params }
 * @param {object} seed   ídem
 * @param {object|undefined} base  ídem, la del último seed aplicado
 * @returns {{config: object, cambio: boolean, avisos: string[]}}  `avisos`: lo
 *   que el seed trae distinto y quedó como estaba en este navegador.
 */
export function fusionarConfig(controlId, local, seed, base) {
  const l = partir(controlId, local);
  const s = partir(controlId, seed);
  const b = partir(controlId, base);
  const esParametros = controlId === PARAMETROS_CONFIG_ID;
  const out = new Map();
  const motivos = { ...(local?.params?.motivos || {}) };
  const avisos = [];
  for (const nombre of new Set([...l.keys(), ...s.keys()])) {
    // Los parámetros que son legajos no viajan en el seed (D-110): que el
    // navegador los tenga no es una diferencia con él.
    if (esParametros && PARAMS_SOLO_LOCALES.has(nombre)) {
      out.set(nombre, l.get(nombre));
      continue;
    }
    const r = elegirValor({ local: l.get(nombre), seed: s.get(nombre), base: b.get(nombre), hayBase: !!base, igual: mismaParte(nombre) });
    out.set(nombre, r.valor);
    if (r.avisar) avisos.push(nombre);
    if (!esParametros || nombre === ESTADO) continue;
    // El motivo explica al valor: si entró el del seed, viene con el suyo; si
    // quedó el del analista, queda el que escribió. Con el mismo valor en los dos
    // lados, el texto se decide por la misma regla.
    if (!mismoValor(r.valor, l.get(nombre))) motivos[nombre] = motivoDe(seed, nombre);
    else if (mismoValor(l.get(nombre), s.get(nombre))) {
      motivos[nombre] = elegirValor({ local: motivoDe(local, nombre), seed: motivoDe(seed, nombre), base: motivoDe(base, nombre), hayBase: !!base }).valor;
    }
  }
  const config = {
    ...out.get(ESTADO),
    ...(esParametros
      ? { params: armarParametros(out, motivos, local?.params) }
      : conPersonales(controlId, out.get(CONTENIDO), local?.params)),
  };
  const forma = (cfg) => ({ status: cfg.status || 'activo', overrideReason: cfg.overrideReason ?? null, params: sinCapasVacias(controlId, cfg.params) });
  return { config, cambio: !mismoValor(forma(config), forma(local)), avisos };
}

// Que una capa falte o esté vacía es lo mismo para quien la lee.
function sinCapasVacias(controlId, params) {
  if (controlId !== PARAMETROS_CONFIG_ID) return params || {};
  const { cliente = {}, empresas = {}, motivos = {}, ...resto } = params || {};
  return {
    ...resto,
    cliente,
    empresas: Object.fromEntries(Object.entries(empresas).filter(([, capa]) => Object.keys(capa || {}).length)),
    motivos: Object.fromEntries(Object.entries(motivos).filter(([, m]) => m)),
  };
}

/** ¿La config local tiene algo distinto de lo que trajo el último seed? (el texto de un motivo no cuenta) */
export function tieneAjustes(controlId, local, base) {
  const l = partir(controlId, local);
  const b = partir(controlId, base);
  return [...new Set([...l.keys(), ...b.keys()])].some(nombre =>
    !(controlId === PARAMETROS_CONFIG_ID && PARAMS_SOLO_LOCALES.has(nombre)) && !mismaParte(nombre)(l.get(nombre), b.get(nombre)));
}

/** Lo que queda cuando el seed deja de traer una configuración. */
export const CONFIG_VACIA = { status: 'activo', overrideReason: null, params: {} };

/** La dotación, si es un número; `null` si no hay o si el archivo trae otra cosa. */
export function dotacion(pays) {
  return Number.isFinite(pays) && pays >= 0 ? pays : null;
}

/** Los datos de un cliente que viajan en el seed, completos: un archivo que no trae uno vale lo mismo que su valor de siempre. */
export function atributosDelSeed(sc) {
  return {
    sourceSystem: sc.sourceSystem || 'meta4',
    legajoKeyMode: isValidLegajoKeyMode(sc.legajoKeyMode) ? sc.legajoKeyMode : DEFAULT_LEGAJO_KEY_MODE,
    diffTolerance: normalizeTolerance(sc.diffTolerance),
    meta4Clave: String(sc.meta4Clave || '').trim(),
    vistaResultados: normalizarForma(sc.vistaResultados),
    team: sc.team || '',
    consultant: sc.consultant || '',
    ccts: sc.ccts || [],
    pays: dotacion(sc.pays),
    entityCount: sc.entityCount || 1,
    active: sc.active !== undefined ? sc.active : true,
    attributes: sc.attributes || {},
  };
}

/**
 * La parte de un seed que se guarda como base: lo que `applySeed` puede pisar.
 * El cliente se guarda entero, también con los datos que la app no usa: de ahí
 * los toma el export para no perderlos.
 */
export function baseDelSeed(seed) {
  return {
    configVersion: seed.configVersion,
    clients: Object.fromEntries((seed.clients || []).map(c => [c.code, 'pays' in c ? { ...c, pays: dotacion(c.pays) } : c])),
    controlConfigs: Object.fromEntries((seed.controlConfigs || []).map(c => [claveConfig(c), {
      status: c.status || 'activo',
      overrideReason: c.overrideReason ?? null,
      params: sinPersonales(c.controlId, c.params),
    }])),
  };
}

/** Las configuraciones de un seed que traen datos de empleados (un archivo armado antes de que se sacaran). */
export function configsConPersonales(seed) {
  return (seed.controlConfigs || [])
    .filter(c => !mismoValor(c.params || {}, sinPersonales(c.controlId, c.params)))
    .map(({ clientCode, controlId }) => ({ clientCode, controlId }));
}

// Lo que la app lee del nivel superior del seed. El resto (notas, pendientes) se
// guarda aparte y vuelve a salir en el export tal como vino.
const CLAVES_DEL_SEED = new Set(['schemaVersion', 'configVersion', 'updatedAt', 'updatedBy',
  'sourceSystems', 'teams', 'consultants', 'clients', 'controlConfigs']);

export function restoDelSeed(seed) {
  return Object.fromEntries(Object.entries(seed).filter(([k]) => !CLAVES_DEL_SEED.has(k)));
}

/**
 * La base que queda después de aplicar un seed. Un cliente que el seed no trae
 * conserva la suya: que falte en un archivo (borrado en el navegador de quien
 * exportó, o un export de antes, que salteaba los ocultos) no es una orden de
 * borrarle la configuración a todos.
 */
export function baseSiguiente(seed, anterior) {
  const nueva = baseDelSeed(seed);
  const viene = new Set(Object.keys(nueva.clients));
  const deAusentes = (entradas) => Object.fromEntries(Object.entries(entradas || {}).filter(([clave]) => !viene.has(clave.split('|')[0])));
  return {
    ...nueva,
    clients: { ...deAusentes(anterior?.clients), ...nueva.clients },
    controlConfigs: { ...deAusentes(anterior?.controlConfigs), ...nueva.controlConfigs },
  };
}

export const claveConfig = (c) => `${c.clientCode}|${c.controlId}`;
