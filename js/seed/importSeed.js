// importSeed.js — Import del seed de configuración (T3 de PLAN_v2.md)
//
// El seed es un JSON con la cartera de clientes de H&A, distribuido por
// fuera del repo (SharePoint — ver DECISIONS.md D-010). Acá vive la lógica
// para: validar que el schema sea compatible, avisar si el seed es más
// viejo que el que ya está cargado, y aplicar el merge sin tocar nunca el
// historial local (controlRuns / controlRunFiles / controlRunResults /
// clientCatalogs — ver ARCHITECTURE.md §6).

import { getClients, getInactiveClients, createClient, updateClient, getConfig, setConfig, getControlConfig, saveControlConfig, deleteControlConfig, enTransaccion } from '../db.js';
import { normalizeTolerance } from '../controls/tolerance.js';
import { DEFAULT_LEGAJO_KEY_MODE, isValidLegajoKeyMode } from '../utils/legajo.js';
import {
  baseDelSeed, baseSiguiente, CONFIG_VACIA, configsConPersonales, dotacion, elegirValor, fusionarConfig, mismoValor,
  restoDelSeed, tieneAjustes,
} from './fusionSeed.js';
import { sinPersonales } from './camposPersonales.js';

export const SEED_SCHEMA_VERSION = 1;

const SEED_META_KEY = 'seedMeta';

// Lo que trajo el último seed aplicado, para saber después qué cambió el
// analista y qué quedó como vino (D-150, ver fusionSeed.js).
const SEED_BASE_KEY = 'seedBase';

// Lo que el último seed traía y la app no usa (notas, pendientes): se guarda para
// que exportar desde admin no lo pierda.
const SEED_RESTO_KEY = 'seedResto';

/**
 * La base guardada, sin campos de empleados aunque se haya guardado antes de que
 * se sacaran: si no, el mismo archivo de siempre parecería traer una novedad.
 */
export async function leerBase() {
  return limpiarBase(await getConfig(SEED_BASE_KEY));
}

// Aparte de `leerBase` porque adentro de una transacción sólo se puede esperar a
// la base directamente.
function limpiarBase(base) {
  if (!base) return base;
  return {
    ...base,
    controlConfigs: Object.fromEntries(Object.entries(base.controlConfigs || {})
      .map(([clave, cfg]) => [clave, { ...cfg, params: sinPersonales(clave.split('|')[1], cfg.params) }])),
  };
}

export async function leerResto() {
  return (await getConfig(SEED_RESTO_KEY)) || {};
}

/**
 * Trae la configuración publicada junto con la app (el seed de la raíz del
 * repo, D-010), para comparar su versión con la cargada en este navegador. No
 * aplica nada: eso lo decide el analista desde el aviso del inicio (D-150). Sin
 * archivo o sin red devuelve null y queda el import a mano. `no-cache` obliga a
 * preguntarle al servidor: con la copia guardada por el navegador, una versión
 * recién publicada no se vería.
 */
export async function tryAutoLoadSeed(url = './hya-controles-config.seed.json') {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    // Un archivo que está pero no se puede leer no es lo mismo que no tener
    // archivo: `inspectSeed` lo rechaza y la pantalla lo dice.
    return await res.json().catch(() => ({ ilegible: true }));
  } catch {
    return null;
  }
}

/**
 * Trae la lista de compañías conocidas (nombre, code, equipo, consultor,
 * CCTs, etc.) desde el seed real que hoy vive en la raíz del repo
 * (`hya-controles-config.seed.json` — aceptado ahí temporalmente, D-010).
 * Se usa para autocompletar el alta de cliente (nombre → resto de los
 * datos), no para importar/crear clientes en bulk (eso es applySeed/T3).
 *
 * Cuando el seed real se mude a SharePoint (D-010), esta función va a
 * empezar a devolver [] acá — en ese momento el catálogo de "compañías
 * conocidas" pasa a depender pura y exclusivamente de lo que cada analista
 * ya importó vía T3, no de este archivo del repo.
 */
export async function tryLoadKnownCompanies(url = './hya-controles-config.seed.json') {
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.clients) ? data.clients : [];
  } catch {
    return [];
  }
}

/**
 * Trae el catálogo de consultores conocidos (incluye a quienes todavía no
 * tienen un cliente asignado) desde el mismo seed real — ver
 * tryLoadKnownCompanies() de arriba, mismas condiciones y mismo límite.
 * @returns {string[]} nombres de consultores
 */
export async function tryLoadKnownConsultants(url = './hya-controles-config.seed.json') {
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.consultants) ? data.consultants.map(c => c.name).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/** Metadata del último seed aplicado (o null si nunca se importó ninguno). */
export async function getLoadedSeedMeta() {
  return getConfig(SEED_META_KEY);
}

/**
 * Chequea un seed contra lo que ya está cargado, sin tocar la base.
 * @returns {{ compatible: boolean, reason?: string, olderThanLoaded: boolean,
 *             loadedConfigVersion: number|null, seedConfigVersion: number, clientCount: number }}
 */
export function inspectSeed(seed, loadedMeta) {
  if (!seed || typeof seed !== 'object' || !Array.isArray(seed.clients)) {
    return { compatible: false, reason: 'El archivo no tiene la forma de un seed de Controles Nómina.', olderThanLoaded: false, loadedConfigVersion: loadedMeta?.configVersion ?? null, seedConfigVersion: null, clientCount: 0 };
  }
  if (seed.schemaVersion !== SEED_SCHEMA_VERSION) {
    return {
      compatible: false,
      reason: `Este seed usa schemaVersion ${seed.schemaVersion}, pero esta versión de la app solo entiende schemaVersion ${SEED_SCHEMA_VERSION}.`,
      olderThanLoaded: false,
      loadedConfigVersion: loadedMeta?.configVersion ?? null,
      seedConfigVersion: seed.schemaVersion,
      clientCount: seed.clients.length,
    };
  }
  const olderThanLoaded = !!loadedMeta && typeof seed.configVersion === 'number' && seed.configVersion < loadedMeta.configVersion;
  return {
    compatible: true,
    olderThanLoaded,
    loadedConfigVersion: loadedMeta?.configVersion ?? null,
    seedConfigVersion: seed.configVersion,
    clientCount: seed.clients.length,
  };
}

/**
 * ¿La configuración publicada trae algo que este navegador no tiene?
 *
 * Quien importó un seed antes de D-150 no tiene guardada la base. Si la versión
 * publicada es la misma que ya tiene, ese archivo ES la base: se guarda acá, sin
 * tocar nada más, y la próxima corrección le llega completa.
 *
 * @returns {Promise<{hayNovedad: boolean, primeraVez: boolean, inspection: object}>}
 */
export async function revisarSeedPublicado(seed) {
  const meta = await getLoadedSeedMeta();
  const inspection = inspectSeed(seed, meta);
  if (!inspection.compatible) return { hayNovedad: false, primeraVez: false, inspection };
  if (!meta) return { hayNovedad: true, primeraVez: true, inspection };
  const base = await leerBase();
  // Quien importó antes de que se guardara: se anota una vez, y nada más.
  if (inspection.seedConfigVersion <= meta.configVersion && !await getConfig(SEED_RESTO_KEY)) {
    await setConfig(SEED_RESTO_KEY, restoDelSeed(seed));
  }
  if (inspection.seedConfigVersion !== meta.configVersion) {
    const nueva = inspection.seedConfigVersion > meta.configVersion;
    // Es el caso de quien exportó y publicó: ya tiene todo lo que el archivo
    // trae, así que se anota la versión y no hay nada que ofrecerle.
    const yaEsta = nueva && await enTransaccion(async () => {
      if (!await yaTieneTodo(seed, base)) return false;
      await aplicar(seed);
      return true;
    });
    return { hayNovedad: nueva && !yaEsta, primeraVez: false, inspection };
  }
  if (!base) {
    await setConfig(SEED_BASE_KEY, baseDelSeed(seed));
    return { hayNovedad: false, primeraVez: false, inspection };
  }
  // Mismo número y otro contenido: se corrigió el archivo sin subirle la versión.
  return { hayNovedad: !mismoValor(base, baseSiguiente(seed, base)), primeraVez: false, inspection };
}

// ¿Este navegador ya tiene, tal cual, lo que trae el seed?
async function yaTieneTodo(seed, base) {
  const clientes = [...await getClients(), ...await getInactiveClients()];
  for (const sc of seed.clients) {
    const local = clientes.find(c => c.code === sc.code);
    if (!local) return false;
    const actual = atributosDelSeed(local);
    const nuevo = atributosDelSeed(sc);
    const deBase = base?.clients?.[sc.code] && atributosDelSeed(base.clients[sc.code]);
    // Un dato que el archivo trae igual que el anterior no es una novedad, aunque
    // acá sea otro: es un ajuste de este navegador (un cliente oculto, por ejemplo).
    const sinCambios = campo => deBase && mismoValor(deBase[campo], nuevo[campo]);
    if (Object.keys(nuevo).some(campo => sc[campo] !== undefined && !sinCambios(campo) && !mismoValor(actual[campo], nuevo[campo]))) return false;
  }
  for (const [clave, cfg] of Object.entries(baseSiguiente(seed, base).controlConfigs)) {
    const local = await getControlConfig(...clave.split('|'));
    if (!local || tieneAjustes(clave.split('|')[1], local, cfg)) return false;
  }
  const nuevas = baseDelSeed(seed).controlConfigs;
  // Lo que el seed sacó y acá sigue estando es una novedad.
  return Object.keys(base?.controlConfigs || {}).every(clave => clave in nuevas || !seed.clients.some(c => c.code === clave.split('|')[0]));
}

/**
 * Los controles que en este navegador están configurados distinto de lo que
 * trajo el último seed aplicado.
 * @returns {Promise<{clientCode:string, controlId:string}[]>}
 */
export async function getAjustesPropios() {
  const base = await leerBase();
  const out = [];
  for (const [clave, cfg] of Object.entries(base?.controlConfigs || {})) {
    const [clientCode, controlId] = clave.split('|');
    const local = await getControlConfig(clientCode, controlId);
    if (local && tieneAjustes(controlId, local, cfg)) out.push({ clientCode, controlId });
  }
  return out;
}

function atributosDelSeed(sc) {
  return {
    sourceSystem: sc.sourceSystem || 'meta4',
    legajoKeyMode: isValidLegajoKeyMode(sc.legajoKeyMode) ? sc.legajoKeyMode : DEFAULT_LEGAJO_KEY_MODE,
    diffTolerance: normalizeTolerance(sc.diffTolerance),
    meta4Clave: String(sc.meta4Clave || '').trim(),
    team: sc.team || '',
    consultant: sc.consultant || '',
    ccts: sc.ccts || [],
    pays: dotacion(sc.pays),
    entityCount: sc.entityCount || 1,
    active: sc.active !== undefined ? sc.active : true,
    attributes: sc.attributes || {},
  };
}

// Un cliente sin tocar: contra esto se sabe si un atributo local lo cargó alguien
// cuando todavía no hay base con qué comparar.
const CLIENTE_SIN_TOCAR = atributosDelSeed({});

function fusionarCliente(local, sc, scBase) {
  const nuevo = atributosDelSeed(sc);
  const actual = atributosDelSeed(local);
  const base = scBase ? atributosDelSeed(scBase) : null;
  const cambios = {};
  const avisos = [];
  for (const [campo, seed] of Object.entries(nuevo)) {
    // Que el archivo no traiga el dato no es una novedad.
    if (sc[campo] === undefined && scBase?.[campo] === undefined) continue;
    // El sistema de origen no tiene un "sin tocar": 'meta4' también se elige a mano.
    const sinTocar = !base && campo !== 'sourceSystem' && mismoValor(actual[campo], CLIENTE_SIN_TOCAR[campo]);
    const r = sinTocar
      ? { valor: seed, avisar: false }
      : elegirValor({ local: actual[campo], seed, base: base?.[campo], hayBase: !!base });
    if (!mismoValor(r.valor, actual[campo])) cambios[campo] = r.valor;
    // Ocultar un cliente es de cada navegador: no hace falta avisar que sigue así.
    else if (r.avisar && campo !== 'active') avisos.push(campo);
  }
  return { cambios, avisos };
}

/**
 * Aplica el seed: upsert de clients/sourceSystems/teams por `code`, y de
 * controlConfigs por [clientCode+controlId] (T5). Nunca toca
 * controlRuns/controlRunFiles/controlRunResults/clientCatalogs — el
 * historial local de corridas sobrevive siempre a un import.
 *
 * Entra todo lo que nadie tocó en este navegador; lo que cambió el analista
 * queda como está, y se informa si el seed traía otro valor (D-150).
 *
 * No procesa todavía `catalogs` del seed (T6).
 *
 * Es todo o nada: si algo falla a mitad de camino no queda nada aplicado, así la
 * versión y la base que se guardan son siempre las de lo que hay.
 *
 * @returns {Promise<{ created: string[],
 *             updated: {code:string, campos:string[]}[],
 *             nameConflicts: {code:string, localName:string, seedName:string}[],
 *             clientOverrides: {code:string, campos:string[]}[],
 *             configUpdated: {clientCode:string, controlId:string, sacada?:boolean}[],
 *             configOverrides: {clientCode:string, controlId:string, claves:string[]}[],
 *             dotacionInvalida: string[],
 *             personalesIgnorados: {clientCode:string, controlId:string}[] }>}  los dos
 *   últimos: lo que el archivo traía y no se tomó, para decirlo en pantalla.
 */
export async function applySeed(seed) {
  return enTransaccion(() => aplicar(seed));
}

async function aplicar(seed) {
  // Los ocultos también: su `code` sigue ocupado (D-037), y sin verlos cada
  // import creaba un cliente duplicado.
  const existing = [...await getClients(), ...await getInactiveClients()];
  const byCode = new Map(existing.filter(c => c.code).map(c => [c.code, c]));
  const base = limpiarBase(await getConfig(SEED_BASE_KEY));

  const created = [];
  const updated = [];
  const nameConflicts = [];
  const clientOverrides = [];
  const configUpdated = [];
  const configOverrides = [];

  for (const sc of seed.clients) {
    const local = byCode.get(sc.code);
    if (!local) {
      await createClient(sc.name, '', { code: sc.code, ...atributosDelSeed(sc) });
      created.push(sc.code);
      continue;
    }

    // Un `code` que ya existe local con un `name` distinto es un conflicto de
    // datos real (no un tema de versión) — se avisa, no se pisa en silencio
    // el nombre a favor de ninguno de los dos lados (ver T3 en
    // specs/plan-v2-t0-t6.md, sección Autonomía).
    if (local.name !== sc.name) {
      nameConflicts.push({ code: sc.code, localName: local.name, seedName: sc.name });
    }

    const { cambios, avisos } = fusionarCliente(local, sc, base?.clients?.[sc.code]);
    const campos = Object.keys(cambios);
    if (campos.length) {
      await updateClient(local.id, cambios);
      updated.push({ code: sc.code, campos });
    }
    if (avisos.length) clientOverrides.push({ code: sc.code, campos: avisos });
  }

  const nuevas = baseSiguiente(seed, base);
  // Las que el seed anterior traía y éste no: sacarlas también es una corrección.
  const claves = new Set([...Object.keys(nuevas.controlConfigs), ...Object.keys(base?.controlConfigs || {})]);
  for (const clave of claves) {
    const [clientCode, controlId] = clave.split('|');
    const nueva = nuevas.controlConfigs[clave];
    const local = await getControlConfig(clientCode, controlId);
    if (!local) {
      if (!nueva) continue;
      await saveControlConfig(clientCode, controlId, nueva);
      // En un cliente recién creado no es un cambio: viene con él. Y guardar la
      // grilla de admin deja una fila vacía por cada control sin configurar.
      const vacia = nueva.status === 'sin_configurar' && mismoValor(nueva.params, {});
      if (byCode.has(clientCode) && !vacia) configUpdated.push({ clientCode, controlId });
      continue;
    }
    const { config, cambio, avisos } = fusionarConfig(controlId, local, nueva || CONFIG_VACIA,
      // Con base, que el seed anterior no la trajera también es un dato: estaba vacía.
      base ? base.controlConfigs[clave] || CONFIG_VACIA : undefined);
    if (cambio) {
      if (!nueva && mismoValor(config.params, {})) await deleteControlConfig(clientCode, controlId);
      else await saveControlConfig(clientCode, controlId, config);
      configUpdated.push({ clientCode, controlId, ...(nueva ? {} : { sacada: true }) });
    }
    if (avisos.length) configOverrides.push({ clientCode, controlId, claves: avisos });
  }

  await setConfig(SEED_BASE_KEY, nuevas);
  await setConfig(SEED_RESTO_KEY, restoDelSeed(seed));
  await setConfig(SEED_META_KEY, {
    schemaVersion: seed.schemaVersion,
    configVersion: seed.configVersion,
    updatedAt: seed.updatedAt || null,
    updatedBy: seed.updatedBy || null,
    importedAt: new Date().toISOString(),
  });
  if (Array.isArray(seed.sourceSystems)) await setConfig('seedSourceSystems', seed.sourceSystems);
  if (Array.isArray(seed.teams))         await setConfig('seedTeams', seed.teams);
  if (Array.isArray(seed.consultants))   await setConfig('seedConsultants', seed.consultants);

  return {
    created, updated, nameConflicts, clientOverrides, configUpdated, configOverrides,
    dotacionInvalida: seed.clients.filter(c => c.pays != null && dotacion(c.pays) === null).map(c => c.code),
    personalesIgnorados: configsConPersonales(seed),
  };
}
