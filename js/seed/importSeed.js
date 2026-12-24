// importSeed.js — Import del seed de configuración (T3 de PLAN_v2.md)
//
// El seed es un JSON con la cartera de clientes de H&A, distribuido por
// fuera del repo (SharePoint — ver DECISIONS.md D-010). Acá vive la lógica
// para: validar que el schema sea compatible, avisar si el seed es más
// viejo que el que ya está cargado, y aplicar el merge sin tocar nunca el
// historial local (controlRuns / controlRunFiles / controlRunResults /
// clientCatalogs — ver ARCHITECTURE.md §6).

import { getClients, getInactiveClients, createClient, updateClient, getConfig, setConfig, getControlConfig, saveControlConfig } from '../db.js';
import { DEFAULT_DIFF_TOLERANCE, normalizeTolerance } from '../controls/tolerance.js';
import { DEFAULT_LEGAJO_KEY_MODE, isValidLegajoKeyMode } from '../utils/legajo.js';
import { baseDelSeed, claveConfig, elegirValor, fusionarConfig, mismoValor } from './fusionSeed.js';

export const SEED_SCHEMA_VERSION = 1;

const SEED_META_KEY = 'seedMeta';

// Lo que trajo el último seed aplicado, para saber después qué cambió el
// analista y qué quedó como vino (D-150, ver fusionSeed.js).
const SEED_BASE_KEY = 'seedBase';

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
    return await res.json();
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
  if (inspection.seedConfigVersion !== meta.configVersion) {
    return { hayNovedad: inspection.seedConfigVersion > meta.configVersion, primeraVez: false, inspection };
  }
  const base = await getConfig(SEED_BASE_KEY);
  if (!base) {
    await setConfig(SEED_BASE_KEY, baseDelSeed(seed));
    return { hayNovedad: false, primeraVez: false, inspection };
  }
  // Mismo número y otro contenido: se corrigió el archivo sin subirle la versión.
  return { hayNovedad: !mismoValor(base, baseDelSeed(seed)), primeraVez: false, inspection };
}

/**
 * Los controles que en este navegador están configurados distinto de lo que
 * trajo el último seed aplicado.
 * @returns {Promise<{clientCode:string, controlId:string}[]>}
 */
export async function getAjustesPropios() {
  const base = await getConfig(SEED_BASE_KEY);
  const out = [];
  for (const [clave, cfg] of Object.entries(base?.controlConfigs || {})) {
    const [clientCode, controlId] = clave.split('|');
    const local = await getControlConfig(clientCode, controlId);
    // Fusionar contra un seed igual al local no cambia nada: si contra la base
    // cambiaría, es que hay un ajuste.
    if (local && fusionarConfig(controlId, local, cfg, local).cambio) out.push({ clientCode, controlId });
  }
  return out;
}

// Lo que define cómo se calcula: si el seed trae otro valor y no se sabe quién
// puso el local, no se pisa.
const ATRIBUTOS_DE_CALCULO = {
  legajoKeyMode: { normalizar: v => (isValidLegajoKeyMode(v) ? v : DEFAULT_LEGAJO_KEY_MODE), porDefecto: DEFAULT_LEGAJO_KEY_MODE },
  diffTolerance: { normalizar: normalizeTolerance, porDefecto: DEFAULT_DIFF_TOLERANCE },
};

function atributosDelSeed(sc) {
  return {
    sourceSystem: sc.sourceSystem,
    legajoKeyMode: ATRIBUTOS_DE_CALCULO.legajoKeyMode.normalizar(sc.legajoKeyMode),
    diffTolerance: normalizeTolerance(sc.diffTolerance),
    meta4Clave: String(sc.meta4Clave || '').trim(),
    team: sc.team || '',
    consultant: sc.consultant || '',
    ccts: sc.ccts || [],
    pays: sc.pays ?? null,
    entityCount: sc.entityCount || 1,
    active: sc.active !== undefined ? sc.active : true,
    attributes: sc.attributes || {},
  };
}

function fusionarCliente(local, sc, scBase) {
  const nuevo = atributosDelSeed(sc);
  const base = scBase ? atributosDelSeed(scBase) : null;
  const cambios = {};
  const avisos = [];
  for (const [campo, valorSeed] of Object.entries(nuevo)) {
    const calculo = ATRIBUTOS_DE_CALCULO[campo];
    const valorLocal = calculo ? calculo.normalizar(local[campo]) : local[campo];
    if (mismoValor(valorLocal, valorSeed)) continue;
    if (!base) {
      // Que el archivo no traiga el dato no es una novedad.
      if (calculo && sc[campo] === undefined) continue;
      if (calculo && !mismoValor(valorLocal, calculo.porDefecto)) { avisos.push(campo); continue; }
      // Un cliente oculto lo ocultó alguien en este navegador: sigue oculto.
      if (campo === 'active' && valorLocal === false) continue;
      cambios[campo] = valorSeed;
      continue;
    }
    const r = elegirValor({ local: valorLocal, seed: valorSeed, base: base[campo], hayBase: true });
    if (r.avisar) avisos.push(campo);
    if (!mismoValor(r.valor, valorLocal)) cambios[campo] = r.valor;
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
 * @returns {{ created: string[], updated: string[],
 *             nameConflicts: {code:string, localName:string, seedName:string}[],
 *             clientOverrides: {code:string, campos:string[]}[],
 *             configUpdated: {clientCode:string, controlId:string}[],
 *             configOverrides: {clientCode:string, controlId:string, claves:string[]}[] }}
 */
export async function applySeed(seed) {
  // Los ocultos también: su `code` sigue ocupado (D-037), y sin verlos cada
  // import creaba un cliente duplicado.
  const existing = [...await getClients(), ...await getInactiveClients()];
  const byCode = new Map(existing.filter(c => c.code).map(c => [c.code, c]));
  const base = await getConfig(SEED_BASE_KEY);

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
    await updateClient(local.id, cambios);
    if (avisos.length) clientOverrides.push({ code: sc.code, campos: avisos });
    updated.push(sc.code);
  }

  for (const cc of (seed.controlConfigs || [])) {
    const local = await getControlConfig(cc.clientCode, cc.controlId);
    const nueva = { status: cc.status || 'activo', overrideReason: cc.overrideReason ?? null, params: cc.params || {} };
    if (!local) {
      await saveControlConfig(cc.clientCode, cc.controlId, nueva);
      continue;
    }
    const quien = { clientCode: cc.clientCode, controlId: cc.controlId };
    const { config, cambio, avisos } = fusionarConfig(cc.controlId, local, nueva, base?.controlConfigs?.[claveConfig(cc)]);
    if (cambio) {
      await saveControlConfig(cc.clientCode, cc.controlId, config);
      configUpdated.push(quien);
    }
    if (avisos.length) configOverrides.push({ ...quien, claves: avisos });
  }

  await setConfig(SEED_BASE_KEY, baseDelSeed(seed));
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

  return { created, updated, nameConflicts, clientOverrides, configUpdated, configOverrides };
}
