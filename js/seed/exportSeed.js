// exportSeed.js — Export del seed actualizado desde el modo admin (T6)
//
// Arma el mismo shape que importSeed.js sabe leer (mismo schemaVersion,
// mismos campos) a partir de lo que hay en la base local: clientes,
// controlConfigs, y los catálogos (sourceSystems/teams/consultants) que ya
// se guardaron acá al importar un seed anterior. No inventa un formato
// paralelo — ver guardrail de T6 en specs/plan-v2-t0-t6.md.
//
// El archivo se comparte con todo el equipo: los campos de empleados de cada
// configuración no salen (camposPersonales.js). Y lo que el último seed traía y
// la app no usa —complejidad, fecha de migración, notas— vuelve a salir igual.

import { getClients, getInactiveClients, getControlConfigsForClient, getConfig } from '../db.js';
import { normalizarForma } from '../controls/formaDeVer.js';
import { normalizeTolerance } from '../controls/tolerance.js';
import { DEFAULT_LEGAJO_KEY_MODE } from '../utils/legajo.js';
import { dateSuffix } from '../utils/dates.js';
import { leerBase, leerResto, SEED_SCHEMA_VERSION } from './importSeed.js';
import { PARAMETROS_CONFIG_ID } from '../controls/meta4Parametros.js';
import { sinPersonales } from './camposPersonales.js';
import { dotacion } from './fusionSeed.js';

/**
 * @param {string} updatedBy  quién exporta (para dejarlo en el archivo)
 * @returns {object} seed con la misma forma que applySeed() espera
 */
export async function buildSeedExport(updatedBy = 'admin') {
  const [activos, ocultos, sourceSystems, teams, consultants, loadedMeta, base, resto] = await Promise.all([
    getClients(),
    getInactiveClients(),
    getConfig('seedSourceSystems'),
    getConfig('seedTeams'),
    getConfig('seedConsultants'),
    getConfig('seedMeta'),
    leerBase(),
    leerResto(),
  ]);

  // Ocultar un cliente es de cada navegador (D-150): el que ya estaba en la
  // cartera publicada sale igual, y como activo o no según lo publicado, así no
  // se le esconde a nadie más. El que sólo existe acá y está oculto no sale.
  const publicado = (c) => base?.clients?.[c.code];
  const clients = [...activos, ...ocultos.filter(publicado)]
    .filter(c => c.code)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const seedClients = clients.map(c => ({
    ...publicado(c),
    code:         c.code,
    name:         c.name,
    team:         c.team || '',
    consultant:   c.consultant || '',
    pays:         dotacion(c.pays),
    ccts:         c.ccts || [],
    entityCount:  c.entityCount || 1,
    sourceSystem: c.sourceSystem || 'meta4',
    // Cómo se compara el legajo en este cliente (D-038): viaja en el seed para
    // que la decisión se tome una vez y valga para todo el equipo, no una vez
    // por navegador.
    legajoKeyMode: c.legajoKeyMode || DEFAULT_LEGAJO_KEY_MODE,
    // De cuánto para arriba una diferencia es una diferencia (D-069). Viaja por
    // la misma razón que el modo de legajo: se decide una vez con el cliente y
    // vale para todo el equipo, no una vez por navegador.
    diffTolerance: normalizeTolerance(c.diffTolerance),
    // Cómo nombra a este cliente el paquete de extracción de Meta4 cuando no es
    // su código (specs/importador-paquete-meta4.md, D2).
    meta4Clave:   c.meta4Clave || '',
    vistaResultados: normalizarForma(c.vistaResultados),
    active:       publicado(c)?.active ?? true,
    attributes:   { ...publicado(c)?.attributes, ...c.attributes },
  }));

  const controlConfigs = [];
  for (const c of clients) {
    const configs = await getControlConfigsForClient(c.code);
    for (const cfg of configs) {
      const params = sinPersonales(cfg.controlId, cfg.params);
      // Sin los datos de empleados no queda nada que compartir.
      const soloHabiaPersonales = sinContenido(params) && !sinContenido(cfg.params || {});
      if (cfg.restoDeFabrica || soloHabiaPersonales) continue;
      controlConfigs.push({
        clientCode:     cfg.clientCode,
        controlId:      cfg.controlId,
        status:         cfg.status,
        overrideReason: cfg.overrideReason ?? null,
        params,
      });
    }
  }

  return {
    schemaVersion: SEED_SCHEMA_VERSION,
    configVersion: (loadedMeta?.configVersion || 0) + 1,
    updatedAt:     dateSuffix().replace(/^(....)(..)/, '$1-$2-'),
    updatedBy,
    catalogs:      [],
    ...resto,
    sourceSystems: sourceSystems || [],
    teams:         teams || [],
    consultants:   consultants || [],
    clients:       seedClients,
    controlConfigs,
  };
}

/** Un objeto vacío, o que por dentro sólo tiene objetos vacíos (las capas de los parámetros del paquete Meta4). */
function sinContenido(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(sinContenido);
}

/**
 * Los textos escritos a mano que lleva el archivo: los motivos de los parámetros
 * del paquete Meta4 y los de los controles forzados. Nadie puede saber por
 * programa si uno nombra a una persona, así que se muestran antes de exportar.
 * @returns {{cliente: string, donde: string, texto: string}[]}  `donde`: la clave
 *   del parámetro, o el id del control.
 */
export function textosLibres(seed) {
  const nombre = new Map(seed.clients.map(c => [c.code, c.name]));
  const out = [];
  for (const { clientCode, controlId, overrideReason, params } of seed.controlConfigs) {
    const agregar = (donde, texto) => {
      if (String(texto ?? '').trim()) out.push({ cliente: nombre.get(clientCode) || clientCode, donde, texto: String(texto) });
    };
    agregar(controlId, overrideReason);
    if (controlId !== PARAMETROS_CONFIG_ID) continue;
    for (const [param, texto] of Object.entries(params.motivos || params._motivos || {})) agregar(param, texto);
  }
  return out;
}
