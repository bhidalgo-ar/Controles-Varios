// importSeed.js — Import del seed de configuración (T3 de PLAN_v2.md)
//
// El seed es un JSON con la cartera de clientes de H&A, distribuido por
// fuera del repo (SharePoint — ver DECISIONS.md D-010). Acá vive la lógica
// para: validar que el schema sea compatible, avisar si el seed es más
// viejo que el que ya está cargado, y aplicar el merge sin tocar nunca el
// historial local (controlRuns / controlRunFiles / controlRunResults /
// clientCatalogs — ver ARCHITECTURE.md §6).

import { getClients, createClient, updateClient, getConfig, setConfig, getControlConfig, saveControlConfig } from '../db.js';
import { normalizeTolerance } from '../controls/tolerance.js';
import { DEFAULT_LEGAJO_KEY_MODE, isValidLegajoKeyMode } from '../utils/legajo.js';
import { PARAMETROS_CONFIG_ID, parametrosParaSeed } from '../controls/meta4Parametros.js';

export const SEED_SCHEMA_VERSION = 1;

const SEED_META_KEY = 'seedMeta';

/**
 * Intenta cargar el seed desde `./config/hya-controles-config.json` en
 * silencio (útil el día que la app se sirva desde infraestructura propia
 * de H&A — ver ARCHITECTURE.md §6). En GitHub Pages este archivo no existe
 * a propósito (el seed real no se versiona, D-010), así que esto falla
 * siempre hoy — y eso está bien: no se muestra ningún error, se cae al
 * import manual.
 */
export async function tryAutoLoadSeed(url = './config/hya-controles-config.json') {
  try {
    const res = await fetch(url);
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
 * Aplica el seed: upsert de clients/sourceSystems/teams por `code`, y de
 * controlConfigs por [clientCode+controlId] (T5). Nunca toca
 * controlRuns/controlRunFiles/controlRunResults/clientCatalogs — el
 * historial local de corridas sobrevive siempre a un import.
 *
 * No procesa todavía `catalogs` del seed (T6).
 *
 * @returns {{ created: string[], updated: string[],
 *             nameConflicts: {code:string, localName:string, seedName:string}[],
 *             configOverrides: {clientCode:string, controlId:string}[] }}
 */
export async function applySeed(seed) {
  const existing = await getClients();
  const byCode = new Map(existing.filter(c => c.code).map(c => [c.code, c]));

  const created = [];
  const updated = [];
  const nameConflicts = [];
  const configOverrides = [];

  for (const sc of seed.clients) {
    const local = byCode.get(sc.code);
    const attrs = {
      sourceSystem: sc.sourceSystem,
      legajoKeyMode: isValidLegajoKeyMode(sc.legajoKeyMode) ? sc.legajoKeyMode : DEFAULT_LEGAJO_KEY_MODE,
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

    if (!local) {
      await createClient(sc.name, '', { code: sc.code, ...attrs });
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

    await updateClient(local.id, attrs);
    updated.push(sc.code);
  }

  // controlConfigs: si no hay nada local todavía, se aplica tal cual trae el
  // seed. Si ya hay una config local distinta, se deja como está (puede ser
  // un ajuste que hizo un analista) y se marca como override visible — no
  // se pisa en silencio (mismo criterio que el conflicto de nombre arriba).
  for (const cc of (seed.controlConfigs || [])) {
    const local = await getControlConfig(cc.clientCode, cc.controlId);
    if (!local) {
      await saveControlConfig(cc.clientCode, cc.controlId, {
        status: cc.status || 'activo',
        overrideReason: cc.overrideReason ?? null,
        params: cc.params || {},
      });
      continue;
    }
    // Los parámetros que son legajos no viajan en el seed (D-110): que el
    // navegador los tenga no es un ajuste distinto del seed.
    const localParams = cc.controlId === PARAMETROS_CONFIG_ID ? parametrosParaSeed(local.params) : local.params;
    const localDiffers = local.status !== (cc.status || 'activo')
      || JSON.stringify(localParams) !== JSON.stringify(cc.params || {});
    if (localDiffers) {
      configOverrides.push({ clientCode: cc.clientCode, controlId: cc.controlId });
    }
  }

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

  return { created, updated, nameConflicts, configOverrides };
}
