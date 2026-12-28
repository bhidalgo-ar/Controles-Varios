// db.js — La base de datos local de la app
//
// Usamos Dexie.js, que es una capa amigable sobre IndexedDB.
// IndexedDB es como el "cajón de archivos" del navegador: guarda datos
// aunque el usuario cierre la pestaña o apague la computadora.
//
// Dexie (cargado desde el CDN en index.html) está disponible como variable global.
/* global Dexie */

import { DEFAULT_LEGAJO_KEY_MODE, isValidLegajoKeyMode } from './utils/legajo.js';
import { normalizarForma } from './controls/formaDeVer.js';
import { normalizeTolerance } from './controls/tolerance.js';
import { conAceptados, heredarAceptados } from './controls/aceptados.js';
import { escritorDeRespaldo, FORMATO_RESPALDO, leerRespaldo } from './utils/respaldo.js';

const db = new Dexie('controles-nomina');

// Acá definimos las "tablas" de la base de datos y qué campos se pueden buscar.
// El '++id' significa que el id se genera automáticamente (1, 2, 3...).
db.version(1).stores({
  clients:         '++id, name, createdAt',
  groupers:        '++id, clientId, name',
  grouperConcepts: '++id, grouperId, conceptCode, [grouperId+conceptCode]',
  fileProfiles:    '++id, clientId, fileType, [clientId+fileType]',
  sessions:        '++id, clientId, period, isDefinitive, [clientId+period]',
  sessionFiles:    '++id, sessionId, fileType',
  sessionResults:  '++id, sessionId',
  appConfig:       'key',
});

// v2 — agrega las tablas del sistema de controles
db.version(2).stores({
  clients:           '++id, name, createdAt',
  groupers:          '++id, clientId, name',
  grouperConcepts:   '++id, grouperId, conceptCode, [grouperId+conceptCode]',
  fileProfiles:      '++id, clientId, fileType, [clientId+fileType]',
  sessions:          '++id, clientId, period, isDefinitive, [clientId+period]',
  sessionFiles:      '++id, sessionId, fileType',
  sessionResults:    '++id, sessionId',
  appConfig:         'key',
  controlRuns:       '++id, clientId, period, isDefinitive, createdAt, [clientId+period]',
  controlRunFiles:   '++id, controlRunId, fileType, [controlRunId+fileType]',
  controlRunResults: '++id, controlRunId, controlId, [controlRunId+controlId]',
});

// v3 — agrega tabla de Catálogo de Conceptos por cliente
db.version(3).stores({
  clients:           '++id, name, createdAt',
  groupers:          '++id, clientId, name',
  grouperConcepts:   '++id, grouperId, conceptCode, [grouperId+conceptCode]',
  fileProfiles:      '++id, clientId, fileType, [clientId+fileType]',
  sessions:          '++id, clientId, period, isDefinitive, [clientId+period]',
  sessionFiles:      '++id, sessionId, fileType',
  sessionResults:    '++id, sessionId',
  appConfig:         'key',
  controlRuns:       '++id, clientId, period, isDefinitive, createdAt, [clientId+period]',
  controlRunFiles:   '++id, controlRunId, fileType, [controlRunId+fileType]',
  controlRunResults: '++id, controlRunId, controlId, [controlRunId+controlId]',
  clientCatalogs:    'clientId',  // uno por cliente, clientId es la clave primaria
});

// v4 — agrega `code` como identidad estable de cliente (D-004), en paralelo a
// `++id` (que sigue siendo la clave primaria interna — migración aditiva,
// ver PLAN_v2.md §1 / DECISIONS.md D-011). El resto de las tablas no cambia:
// `clientId` sigue siendo la FK que usan groupers/sessions/controlRuns/etc.
db.version(4).stores({
  clients:           '++id, &code, name, sourceSystem, active, team',
  groupers:          '++id, clientId, name',
  grouperConcepts:   '++id, grouperId, conceptCode, [grouperId+conceptCode]',
  fileProfiles:      '++id, clientId, fileType, [clientId+fileType]',
  sessions:          '++id, clientId, period, isDefinitive, [clientId+period]',
  sessionFiles:      '++id, sessionId, fileType',
  sessionResults:    '++id, sessionId',
  appConfig:         'key',
  controlRuns:       '++id, clientId, period, isDefinitive, createdAt, [clientId+period]',
  controlRunFiles:   '++id, controlRunId, fileType, [controlRunId+fileType]',
  controlRunResults: '++id, controlRunId, controlId, [controlRunId+controlId]',
  clientCatalogs:    'clientId',
}).upgrade(tx => {
  // Backfill: a cada cliente existente le asignamos un code único (slug del
  // name, con sufijo numérico si dos clientes generan el mismo slug) y los
  // defaults del resto de los campos nuevos. No toca ninguna otra tabla.
  const usedCodes = new Set();
  return tx.table('clients').toCollection().modify(client => {
    const base = slugifyClientCode(client.name);
    let code = base;
    let n = 2;
    while (usedCodes.has(code)) { code = `${base}_${n}`; n++; }
    usedCodes.add(code);

    client.code          = code;
    client.sourceSystem   = client.sourceSystem || 'meta4';
    client.active         = client.active !== undefined ? client.active : true;
    client.attributes     = client.attributes || {};
    client.ccts           = client.ccts || [];
    client.entityCount    = client.entityCount || 1;
  });
});

// v5 — agrega controlConfigs: config de controles por cliente, separada de
// fileProfiles (que vuelve a ser solo mapeo de columnas — ARCHITECTURE.md
// §4). Migra las 3 claves que hoy viven mal en fileProfiles
// ('brutos_tab_config', 'rendvstabu_concept_grouping', 'rva_config',
// compartidas entre varios controles — ver controlsWizard.js) resolviendo
// clientId → clientCode. No borra fileProfiles: sigue existiendo para
// mapeo de columnas real, y las 3 claves viejas quedan sin usarse (cleanup
// posterior, no bloquea T5 — ver specs/plan-v2-t0-t6.md).
const LEGACY_CONTROL_CONFIG_KEYS = ['brutos_tab_config', 'rendvstabu_concept_grouping', 'rva_config'];

db.version(5).stores({
  clients:           '++id, &code, name, sourceSystem, active, team',
  groupers:          '++id, clientId, name',
  grouperConcepts:   '++id, grouperId, conceptCode, [grouperId+conceptCode]',
  fileProfiles:      '++id, clientId, fileType, [clientId+fileType]',
  sessions:          '++id, clientId, period, isDefinitive, [clientId+period]',
  sessionFiles:      '++id, sessionId, fileType',
  sessionResults:    '++id, sessionId',
  appConfig:         'key',
  controlRuns:       '++id, clientId, period, isDefinitive, createdAt, [clientId+period]',
  controlRunFiles:   '++id, controlRunId, fileType, [controlRunId+fileType]',
  controlRunResults: '++id, controlRunId, controlId, [controlRunId+controlId]',
  clientCatalogs:    'clientId',
  controlConfigs:    '[clientCode+controlId], clientCode, controlId, status',
}).upgrade(async tx => {
  const clients  = await tx.table('clients').toArray();
  const byId     = new Map(clients.map(c => [c.id, c]));
  const profiles = await tx.table('fileProfiles').where('fileType').anyOf(LEGACY_CONTROL_CONFIG_KEYS).toArray();

  const orphaned = [];
  for (const p of profiles) {
    const client = byId.get(p.clientId);
    if (!client || !client.code) {
      // Cliente borrado, o sin code por algún motivo — no hay a quién
      // migrarle esta config. No se descarta en silencio: queda anotado
      // en appConfig (ver abajo) para que se pueda revisar si hace falta.
      orphaned.push({ clientId: p.clientId, fileType: p.fileType });
      continue;
    }
    await tx.table('controlConfigs').put({
      clientCode: client.code,
      controlId: p.fileType,
      status: 'activo',
      overrideReason: null,
      params: p.mapping,
    });
  }
  if (orphaned.length) {
    await tx.table('appConfig').put({ key: 'controlConfigsMigrationOrphaned', value: orphaned });
  }
});

// v6 — cierre de la migración a `clientCode` (T10, opcional, ver PLAN_v2.md
// §T10 / DECISIONS.md D-011 y D-015). Las FK de `groupers`, `fileProfiles`,
// `sessions` y `controlRuns` pasan de `clientId` a `clientCode`: se agrega
// `clientCode` como índice nuevo y se saca `clientId` del índice (Dexie no
// permite dejar de indexar un campo "a medias" — o está en la lista de
// índices de `stores()` o no lo está). El campo `clientId` sigue presente en
// los objetos ya guardados (Dexie no borra datos al sacar un índice), pero
// ninguna escritura nueva lo llena ni ninguna consulta lo usa.
//
// `clientCatalogs` es la excepción: hoy su primary key ES `clientId` (no hay
// `++id`), y Dexie no soporta cambiar la primary key de una tabla existente
// (`UpgradeError: Not yet support for changing primary key` — confirmado
// probándolo antes de escribir esta migración). Se agrega `clientCode` como
// índice secundario y la tabla sigue usando `clientId` como primary key por
// dentro; `getClientCatalog`/`saveClientCatalog`/`deleteClientCatalog` siguen
// hablando en `clientCode` hacia afuera, resolviendo el `clientId` real sólo
// para la operación de bajo nivel.
db.version(6).stores({
  clients:           '++id, &code, name, sourceSystem, active, team',
  groupers:          '++id, clientCode, name',
  grouperConcepts:   '++id, grouperId, conceptCode, [grouperId+conceptCode]',
  fileProfiles:      '++id, clientCode, fileType, [clientCode+fileType]',
  sessions:          '++id, clientCode, period, isDefinitive, [clientCode+period]',
  sessionFiles:      '++id, sessionId, fileType',
  sessionResults:    '++id, sessionId',
  appConfig:         'key',
  controlRuns:       '++id, clientCode, period, isDefinitive, createdAt, [clientCode+period]',
  controlRunFiles:   '++id, controlRunId, fileType, [controlRunId+fileType]',
  controlRunResults: '++id, controlRunId, controlId, [controlRunId+controlId]',
  clientCatalogs:    'clientId, clientCode',
  controlConfigs:    '[clientCode+controlId], clientCode, controlId, status',
}).upgrade(async tx => {
  const clients = await tx.table('clients').toArray();
  const byId    = new Map(clients.map(c => [c.id, c]));
  const orphaned = [];

  // Resuelve clientId → code; si el cliente ya no existe (o quedó sin code
  // por algún motivo), no se descarta en silencio — se anota para revisar,
  // mismo criterio que usó la migración de v5.
  const resolveCode = (clientId, table) => {
    const client = byId.get(clientId);
    if (client?.code) return client.code;
    orphaned.push({ table, clientId });
    return null;
  };

  await tx.table('groupers').toCollection().modify(row => {
    const code = resolveCode(row.clientId, 'groupers');
    if (code) row.clientCode = code;
  });
  await tx.table('fileProfiles').toCollection().modify(row => {
    const code = resolveCode(row.clientId, 'fileProfiles');
    if (code) row.clientCode = code;
  });
  await tx.table('sessions').toCollection().modify(row => {
    const code = resolveCode(row.clientId, 'sessions');
    if (code) row.clientCode = code;
  });
  await tx.table('controlRuns').toCollection().modify(row => {
    const code = resolveCode(row.clientId, 'controlRuns');
    if (code) row.clientCode = code;
  });
  await tx.table('clientCatalogs').toCollection().modify(row => {
    const code = resolveCode(row.clientId, 'clientCatalogs');
    if (code) row.clientCode = code;
  });

  if (orphaned.length) {
    await tx.table('appConfig').put({ key: 'clientCodeMigrationOrphaned', value: orphaned });
  }
});

// Convierte un nombre de cliente en un `code` legible (MAYÚSCULAS, sin
// acentos, sin espacios). Usado tanto por el backfill de arriba como por
// createClient() para clientes nuevos.
function slugifyClientCode(name) {
  const slug = String(name || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // saca acentos
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'CLIENTE';
}

// Encuentra un `code` libre a partir de uno candidato, contra la tabla real
// (a diferencia del backfill de la migración, esto corre en vivo).
/** El código que le quedaría a un cliente con ese nombre, para mostrarlo antes de crearlo. */
export async function previewClientCode(nameOrCode) {
  return uniqueClientCode(slugifyClientCode(nameOrCode));
}

async function uniqueClientCode(candidate) {
  let code = candidate;
  let n = 2;
  while (await db.clients.where('code').equals(code).count()) {
    code = `${candidate}_${n}`;
    n++;
  }
  return code;
}

// ── CLIENTES ────────────────────────────────────────────────────────────

/** Sólo clientes activos — los ocultos (`active: false`) no aparecen en la lista. */
export async function getClients() {
  return (await db.clients.orderBy('name').toArray()).filter(c => c.active !== false);
}

/** Clientes ocultos — para el panel de "Clientes ocultos" (reactivar o borrar definitivamente). */
export async function getInactiveClients() {
  return (await db.clients.orderBy('name').toArray()).filter(c => c.active === false);
}

export async function getClient(id) {
  return db.clients.get(Number(id));
}

export async function getClientByCode(code) {
  return db.clients.where('code').equals(code).first();
}

// Resuelve un cliente por `id` numérico (uso interno existente, ej. rutas
// `#/controls/:clientId`) o por `code` (uso nuevo, ej. el seed). Acepta
// ambos porque conviven durante toda la migración aditiva (ver T2 en
// specs/plan-v2-t0-t6.md).
export async function resolveClient(codeOrId) {
  if (codeOrId === null || codeOrId === undefined) return undefined;
  if (typeof codeOrId === 'number' || /^\d+$/.test(String(codeOrId))) {
    return getClient(codeOrId);
  }
  return getClientByCode(String(codeOrId));
}

export async function createClient(name, notes = '', extra = {}) {
  const now = new Date().toISOString();
  const trimmedName = name.trim();
  const code = await uniqueClientCode(slugifyClientCode(extra.code?.trim() || trimmedName));
  return db.clients.add({
    name: trimmedName,
    notes,
    code,
    sourceSystem: extra.sourceSystem || 'meta4',
    team:         extra.team || '',
    consultant:   extra.consultant || '',
    ccts:         extra.ccts || [],
    pays:         extra.pays ?? null,
    entityCount:  extra.entityCount || 1,
    active:       true,
    attributes:   extra.attributes || {},
    // Cómo se compara el legajo en este cliente (D-038). Se declara acá y no se
    // deja salir del `extra` sin default: un cliente sin el campo haría que cada
    // control caiga en su propio criterio, que es justo lo que esto cierra.
    legajoKeyMode: isValidLegajoKeyMode(extra.legajoKeyMode)
      ? extra.legajoKeyMode
      : DEFAULT_LEGAJO_KEY_MODE,
    // De cuánto para arriba una diferencia es una diferencia, para TODOS los
    // controles de este cliente (D-069). Se edita en el panel "Umbrales" del
    // wizard. Sin valor, manda el default ($ 0,01, el redondeo de Excel) — un
    // cliente viejo sin el campo mide exactamente como medía antes.
    diffTolerance: normalizeTolerance(extra.diffTolerance),
    // Cómo nombra a este cliente el paquete de extracción de Meta4 si no es su
    // código (D2 de specs/importador-paquete-meta4.md). Vacío = el código.
    meta4Clave: String(extra.meta4Clave || '').trim(),
    // Con qué vista arrancan los resultados de este cliente (D-221).
    vistaResultados: normalizarForma(extra.vistaResultados),
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateClient(id, changes) {
  return db.clients.update(Number(id), { ...changes, updatedAt: new Date().toISOString() });
}

/**
 * "Borrar cliente" de todos los días: no borra nada, sólo lo saca de la
 * lista y reserva su `code` (uniqueClientCode sigue viéndolo porque la fila
 * de `clients` no se toca) — así un cliente nuevo con el mismo nombre no
 * puede terminar heredando las corridas del oculto. Reversible con
 * unhideClient. Ver DECISIONS.md sobre por qué esto y no un borrado directo.
 */
export async function hideClient(id) {
  return db.clients.update(Number(id), { active: false, updatedAt: new Date().toISOString() });
}

export async function unhideClient(id) {
  return db.clients.update(Number(id), { active: true, updatedAt: new Date().toISOString() });
}

/**
 * Borrado DEFINITIVO e irreversible — cascada completa por las 12 tablas
 * que dependen de un cliente. Sólo se llama desde el panel de "Clientes
 * ocultos" con confirmación de tipeo (ver clientsList.js); el borrado del
 * día a día es hideClient(), no esto.
 */
export async function deleteClient(id) {
  const cid = Number(id);
  const client = await db.clients.get(cid);
  const code = client?.code;
  // Borramos en cascada: primero los hijos, después el padre
  await db.transaction('rw',
    [db.clients, db.groupers, db.grouperConcepts, db.fileProfiles, db.clientCatalogs,
     db.sessions, db.sessionFiles, db.sessionResults,
     db.controlRuns, db.controlRunFiles, db.controlRunResults, db.controlConfigs],
    async () => {
      if (code) {
        const grouperIds = (await db.groupers.where('clientCode').equals(code).toArray()).map(g => g.id);
        if (grouperIds.length) await db.grouperConcepts.where('grouperId').anyOf(grouperIds).delete();
        await db.groupers.where('clientCode').equals(code).delete();
        await db.fileProfiles.where('clientCode').equals(code).delete();
        const sessionIds = (await db.sessions.where('clientCode').equals(code).toArray()).map(s => s.id);
        if (sessionIds.length) {
          await db.sessionFiles.where('sessionId').anyOf(sessionIds).delete();
          await db.sessionResults.where('sessionId').anyOf(sessionIds).delete();
        }
        await db.sessions.where('clientCode').equals(code).delete();

        // controlRuns/controlRunFiles/controlRunResults/controlConfigs se
        // habían quedado afuera de esta cascada — los datos de empleados de
        // un cliente borrado sobrevivían y podían reaparecerle a un cliente
        // nuevo que reusara el mismo code (ver auditoría de escalabilidad).
        const controlRunIds = (await db.controlRuns.where('clientCode').equals(code).toArray()).map(r => r.id);
        if (controlRunIds.length) {
          await db.controlRunFiles.where('controlRunId').anyOf(controlRunIds).delete();
          await db.controlRunResults.where('controlRunId').anyOf(controlRunIds).delete();
        }
        await db.controlRuns.where('clientCode').equals(code).delete();
        await db.controlConfigs.where('clientCode').equals(code).delete();
      }
      // clientCatalogs sigue indexado por clientId (su primary key real —
      // Dexie no permite cambiarla, ver el comentario en db.version(6)).
      await db.clientCatalogs.delete(cid);
      await db.clients.delete(cid);
    }
  );
}

// ── AGRUPADORES ─────────────────────────────────────────────────────────

export async function getGroupers(clientCode) {
  return db.groupers.where('clientCode').equals(clientCode).sortBy('name');
}

export async function createGrouper(clientCode, name, color = '') {
  const now = new Date().toISOString();
  return db.groupers.add({ clientCode, name: name.trim(), color, createdAt: now, updatedAt: now });
}

export async function updateGrouper(id, changes) {
  return db.groupers.update(Number(id), { ...changes, updatedAt: new Date().toISOString() });
}

export async function deleteGrouper(id) {
  const gid = Number(id);
  await db.transaction('rw', [db.groupers, db.grouperConcepts], async () => {
    await db.grouperConcepts.where('grouperId').equals(gid).delete();
    await db.groupers.delete(gid);
  });
}

// ── CONCEPTOS DE AGRUPADOR ──────────────────────────────────────────────

export async function getGrouperConcepts(grouperId) {
  return db.grouperConcepts.where('grouperId').equals(Number(grouperId)).toArray();
}

export async function addConceptToGrouper(grouperId, conceptCode, conceptLabel = '') {
  const gid = Number(grouperId);
  const code = String(conceptCode).trim();
  // Si ya existe ese código en este agrupador, no lo duplicamos
  const exists = await db.grouperConcepts
    .where('[grouperId+conceptCode]').equals([gid, code]).first();
  if (exists) return exists.id;
  return db.grouperConcepts.add({ grouperId: gid, conceptCode: code, conceptLabel });
}

export async function removeConceptFromGrouper(grouperId, conceptCode) {
  return db.grouperConcepts
    .where('[grouperId+conceptCode]').equals([Number(grouperId), String(conceptCode)]).delete();
}

// ── PERFILES DE ARCHIVO ─────────────────────────────────────────────────
// Un "perfil" es el mapeo de columnas que el usuario configuró la primera vez
// que cargó ese tipo de archivo para ese cliente. Se reutiliza automáticamente.

export async function getFileProfile(clientCode, fileType) {
  return db.fileProfiles
    .where('[clientCode+fileType]').equals([clientCode, fileType]).first();
}

/** Los archivos de un cliente cuyas columnas ya se confirmaron alguna vez en este navegador. */
export async function getFileProfiles(clientCode) {
  return db.fileProfiles.where('clientCode').equals(clientCode).toArray();
}

export async function saveFileProfile(clientCode, fileType, mapping) {
  const now = new Date().toISOString();
  const existing = await getFileProfile(clientCode, fileType);
  if (existing) {
    return db.fileProfiles.update(existing.id, { mapping, updatedAt: now });
  }
  return db.fileProfiles.add({ clientCode, fileType, mapping, createdAt: now, updatedAt: now });
}

// ── CATÁLOGO DE CONCEPTOS POR CLIENTE ───────────────────────────────────
// Cada cliente puede tener su propio catálogo de conceptos (códigos, descripciones,
// clasificaciones y alias). Si no lo cargó, los parsers caen al CATALOGO_SEED.

export async function getClientCatalog(clientCode) {
  return db.clientCatalogs.where('clientCode').equals(clientCode).first();
}

// clientCatalogs sigue usando `clientId` como primary key real por dentro
// (Dexie no permite cambiar la primary key de una tabla existente — ver el
// comentario en db.version(6)). Se resuelve acá para que nada fuera de este
// archivo tenga que saberlo.
export async function saveClientCatalog(clientCode, data) {
  const client = await getClientByCode(clientCode);
  if (!client) throw new Error(`Cliente "${clientCode}" no encontrado.`);
  const now = new Date().toISOString();
  const existing = await getClientCatalog(clientCode);
  const record = {
    clientId:   client.id,
    clientCode,
    rows:       data.rows,
    fileName:   data.fileName,
    parseMetadata: data.parseMetadata,
    createdAt:  existing?.createdAt || now,
    updatedAt:  now,
  };
  return db.clientCatalogs.put(record);
}

export async function deleteClientCatalog(clientCode) {
  const client = await getClientByCode(clientCode);
  if (!client) return;
  return db.clientCatalogs.delete(client.id);
}

// ── SESIONES ─────────────────────────────────────────────────────────────

export async function getSessions(clientCode) {
  const rows = await db.sessions.where('clientCode').equals(clientCode).toArray();
  return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function getSession(id) {
  return db.sessions.get(Number(id));
}

export async function createSession(data) {
  const now = new Date().toISOString();
  return db.sessions.add({ ...data, createdAt: now, updatedAt: now });
}

export async function updateSession(id, changes) {
  return db.sessions.update(Number(id), { ...changes, updatedAt: new Date().toISOString() });
}

export async function getDefinitiveSession(clientCode, period) {
  return db.sessions
    .where('[clientCode+period]').equals([clientCode, period])
    .filter(s => s.isDefinitive === true).first();
}

// ── ARCHIVOS DE SESIÓN ──────────────────────────────────────────────────

export async function saveSessionFile(sessionId, fileType, originalFileName, parsedRows, parseMetadata) {
  const sid = Number(sessionId);
  const existing = await db.sessionFiles
    .where('sessionId').equals(sid).filter(f => f.fileType === fileType).first();
  const data = { sessionId: sid, fileType, originalFileName, parsedRows, parseMetadata };
  if (existing) {
    await db.sessionFiles.update(existing.id, data);
    return existing.id;
  }
  return db.sessionFiles.add(data);
}

export async function getSessionFiles(sessionId) {
  return db.sessionFiles.where('sessionId').equals(Number(sessionId)).toArray();
}

// ── RESULTADOS DE SESIÓN ────────────────────────────────────────────────

export async function saveSessionResults(sessionId, results) {
  const sid = Number(sessionId);
  const existing = await db.sessionResults.where('sessionId').equals(sid).first();
  const data = { sessionId: sid, ...results, computedAt: new Date().toISOString() };
  if (existing) {
    await db.sessionResults.update(existing.id, data);
    return existing.id;
  }
  return db.sessionResults.add(data);
}

export async function getSessionResults(sessionId) {
  return db.sessionResults.where('sessionId').equals(Number(sessionId)).first();
}

// ── CONFIGURACIÓN GENERAL ───────────────────────────────────────────────

export async function getConfig(key) {
  const row = await db.appConfig.get(key);
  return row ? row.value : null;
}

export async function setConfig(key, value) {
  return db.appConfig.put({ key, value });
}

// ── CONTROL RUNS ────────────────────────────────────────────────────────────
// Un "control run" es una ejecución de uno o más controles para un cliente/período.

/**
 * @param {string[]} [warnings] - los avisos de "avisa, no traba" que el analista
 *   pasó por alto al ejecutar (ver js/ui/runWarnings.js). **Campo aditivo:** no
 *   está indexado, así que no hace falta subir la versión de Dexie, y un run
 *   guardado antes de que existiera simplemente no lo trae — la pantalla lo lee
 *   como "sin avisos" en vez de romperse.
 * @param {string[]} [empresas] - las empresas de la base que cubrió la corrida
 *   (paquete Meta4). También aditivo: sin el dato no se guarda nada, y la corrida
 *   vale para todo el cliente, como siempre (ver js/controls/runCompleteness.js).
 */
export async function createControlRun(clientCode, period, selectedControls, notes = '', warnings = [], diffTolerance = undefined, empresas = undefined) {
  const now = new Date().toISOString();
  const cubre = [...new Set((Array.isArray(empresas) ? empresas : []).map(e => String(e ?? '').trim()).filter(Boolean))].sort();
  // La pregunta y el guardado van juntos: si no, otra pestaña podría borrar al
  // cliente justo en el medio y la corrida quedaría suelta, con sus datos adentro.
  return db.transaction('rw', db.clients, db.controlRuns, async () => {
    await assertClientExists(clientCode);
    // Lo que el liquidador ya aceptó en otra corrida de este cliente y sigue valiendo para ésta.
    const aceptados = heredarAceptados(await db.controlRuns.where('clientCode').equals(clientCode).toArray(), { period, empresas: cubre })
      .filter(m => (selectedControls || []).includes(m.controlId));
    return db.controlRuns.add({
      clientCode, period, selectedControls, notes,
      // El monto de diferencia vigente al ejecutar. Se guarda con la corrida para
      // que cambiar el del cliente hoy no reescriba lo que ya se revisó (D-069);
      // el de cada control queda estampado además en sus propios resultados.
      diffTolerance: normalizeTolerance(diffTolerance),
      warnings: Array.isArray(warnings)
        ? warnings.filter(w => typeof w === 'string' && w.trim() !== '')
        : [],
      ...(cubre.length ? { empresas: cubre } : {}),
      ...(aceptados.length ? { aceptados } : {}),
      isDefinitive: false, createdAt: now, updatedAt: now,
    });
  });
}

/** Un error cuyo texto ya está escrito para el analista (ver `saveErrorMessage`). */
function userError(message) {
  return Object.assign(new Error(message), { userMessage: message });
}

/**
 * Corta si el cliente ya no está (se borró desde otra pestaña). Una corrida
 * guardada igual quedaría suelta y la heredaría, con los datos de los empleados
 * adentro, el próximo cliente que se cree con el mismo nombre.
 */
export async function assertClientExists(clientCode) {
  if (await db.clients.where('code').equals(String(clientCode ?? '')).count()) return;
  throw userError('Este cliente ya no está en la app: se borró, seguramente desde otra pestaña. '
    + 'La corrida no se guardó. Volvé al Inicio para ver los clientes que hay.');
}

/**
 * Guarda una corrida entera —la corrida, sus archivos y sus resultados— como
 * todo o nada. Si algo falla (lo típico: el navegador se quedó sin espacio) no
 * queda una corrida vacía ni a medias tapando la anterior.
 *
 * @param {object}   run
 * @param {Array<{fileType, fileName, parsedRows, parseMetadata, mapping}>} [run.files]
 * @param {Array<{controlId: string, results: any}>} [run.results]
 * @param {string[]} [run.empresas]  las empresas que cubrió, si se sabe (ver `createControlRun`)
 * @returns {Promise<number>} el id de la corrida
 */
export async function saveCompleteControlRun({
  clientCode, period, selectedControls, notes = '', warnings = [], diffTolerance, files = [], results = [], empresas,
}) {
  return db.transaction('rw', db.clients, db.controlRuns, db.controlRunFiles, db.controlRunResults, async () => {
    const runId = await createControlRun(clientCode, period, selectedControls, notes, warnings, diffTolerance, empresas);
    for (const f of files) {
      await saveControlRunFile(runId, f.fileType, f.fileName, f.parsedRows, f.parseMetadata, f.mapping);
    }
    await saveControlRunResultsBatch(runId, results);
    return runId;
  });
}

/** Borra una corrida con sus archivos y sus resultados, todo o nada. */
export async function deleteControlRun(runId) {
  const rid = Number(runId);
  await db.transaction('rw', db.controlRuns, db.controlRunFiles, db.controlRunResults, async () => {
    await db.controlRunFiles.where('controlRunId').equals(rid).delete();
    await db.controlRunResults.where('controlRunId').equals(rid).delete();
    await db.controlRuns.delete(rid);
  });
}

export async function getControlRuns(clientCode) {
  const rows = await db.controlRuns.where('clientCode').equals(clientCode).toArray();
  return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function getControlRun(id) {
  return db.controlRuns.get(Number(id));
}

export async function updateControlRun(id, changes) {
  return db.controlRuns.update(Number(id), { ...changes, updatedAt: new Date().toISOString() });
}

/**
 * Cambia las decisiones del modo revisión de una corrida (js/controls/decisiones.js). Lee y escribe en la misma
 * transacción: con la corrida abierta en dos pestañas, una no pisa lo que decidió la otra.
 *
 * @param {(decisiones:object[]) => object[]} cambiar
 * @returns {Promise<object[]>} cómo quedaron guardadas
 */
export async function updateRunDecisions(id, cambiar) {
  return db.transaction('rw', db.controlRuns, async () => {
    const run = await db.controlRuns.get(Number(id));
    if (!run) throw userError('La corrida ya no está guardada: se borró, seguramente desde otra pestaña.');
    if (run.isDefinitive) throw userError('La corrida está marcada como revisada. Para cambiar una respuesta, volvela a borrador.');
    const decisiones = cambiar(run.decisiones || []);
    await db.controlRuns.update(run.id, { decisiones, updatedAt: new Date().toISOString() });
    return decisiones;
  });
}

/**
 * Cambia los avisos aceptados de una corrida (js/controls/aceptados.js), igual que `updateRunDecisions`. No toca las
 * demás corridas: las que ya están guardadas no cambian de color solas.
 *
 * @param {(aceptados:object[]) => object[]} cambiar
 * @returns {Promise<object[]>} cómo quedaron guardados
 */
export async function updateRunAceptados(id, cambiar) {
  return db.transaction('rw', db.controlRuns, async () => {
    const run = await db.controlRuns.get(Number(id));
    if (!run) throw userError('La corrida ya no está guardada: se borró, seguramente desde otra pestaña.');
    if (run.isDefinitive) throw userError('La corrida está marcada como revisada. Para cambiar un aviso, primero volvela a borrador.');
    const aceptados = cambiar(run.aceptados || []);
    await db.controlRuns.update(run.id, { aceptados, updatedAt: new Date().toISOString() });
    return aceptados;
  });
}

// ── ARCHIVOS DE CONTROL RUN ─────────────────────────────────────────────────

export async function saveControlRunFile(controlRunId, fileType, fileName, parsedRows, parseMetadata, mapping) {
  // Siempre suma: dos controles pueden haber usado dos archivos distintos del mismo tipo, y tienen que quedar los dos.
  return db.controlRunFiles.add({ controlRunId: Number(controlRunId), fileType, fileName, parsedRows, parseMetadata, mapping });
}

export async function getControlRunFiles(controlRunId) {
  return db.controlRunFiles.where('controlRunId').equals(Number(controlRunId)).toArray();
}

/**
 * Devuelve el archivo de un tipo dado, tal como quedó cargado en la corrida de
 * controles de un período anterior del mismo cliente. Lo usa el control de
 * Variaciones, que compara el Tabulado del período actual contra el del período
 * anterior: si ese mes ya se corrió, el archivo no hace falta pedirlo de nuevo.
 *
 * Si hay más de una corrida para el mismo período (pasa: se corre varias veces
 * durante el mes) se toma la más reciente que tenga el archivo.
 *
 * @param {string} clientCode
 * @param {string} period  'AAAA-MM'
 * @param {string} fileType
 * @returns {Promise<{parsedRows: object[], parseMetadata: object, mapping: object, fileName: string}|null>}
 */
export async function getRunFileFromPeriod(clientCode, period, fileType) {
  if (!clientCode || !period) return null;
  const runs = await db.controlRuns
    .where('[clientCode+period]').equals([clientCode, period]).toArray();
  if (runs.length === 0) return null;

  runs.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  for (const run of runs) {
    const file = await db.controlRunFiles
      .where('[controlRunId+fileType]').equals([run.id, fileType]).first();
    if (file && Array.isArray(file.parsedRows) && file.parsedRows.length > 0) return file;
  }
  return null;
}

// ── RESULTADOS DE CONTROL RUN ───────────────────────────────────────────────

export async function saveControlRunResults(controlRunId, controlId, results) {
  const rid = Number(controlRunId);
  const existing = await db.controlRunResults
    .where('[controlRunId+controlId]').equals([rid, controlId]).first();
  const data = { controlRunId: rid, controlId, results, computedAt: new Date().toISOString() };
  if (existing) {
    await db.controlRunResults.update(existing.id, data);
    return existing.id;
  }
  return db.controlRunResults.add(data);
}

/**
 * Guarda los resultados de varios controles juntos, todo o nada: con una parte
 * sola, la corrida se leería como completa y podría salir en verde.
 */
export async function saveControlRunResultsBatch(controlRunId, items) {
  const rid = Number(controlRunId);
  await db.transaction('rw', db.controlRuns, db.controlRunResults, async () => {
    if (!await db.controlRuns.get(rid)) {
      throw userError('La corrida ya no está guardada: se borró, seguramente desde otra pestaña. Los resultados no se guardaron.');
    }
    for (const { controlId, results } of items || []) {
      await saveControlRunResults(rid, controlId, results);
    }
  });
}

/**
 * Los resultados de una corrida, con lo que el liquidador aceptó en ELLA ya fuera del color. Se aplica acá y no en cada
 * pantalla para que ninguna se lo pueda olvidar; lo guardado queda como lo calculó el control.
 */
export async function getControlRunResults(controlRunId) {
  const rid = Number(controlRunId);
  const [run, rows] = await Promise.all([
    db.controlRuns.get(rid), db.controlRunResults.where('controlRunId').equals(rid).toArray(),
  ]);
  return run?.aceptados?.length ? rows.map(r => ({ ...r, results: conAceptados(r.controlId, r.results, run.aceptados) })) : rows;
}

// ── CONFIGURACIÓN DE CONTROLES (por cliente) ────────────────────────────────
// Config de un control para un cliente puntual — clave [clientCode+controlId].
// Reemplaza el uso de fileProfiles para esto (que vuelve a ser solo mapeo de
// columnas). status default 'activo': si algo guarda params, es porque el
// control está configurado y en uso; el resto de los status (no_aplica,
// forzado_*) se manejan desde el modo admin (T6), no desde acá.

export async function getControlConfig(clientCode, controlId) {
  return db.controlConfigs.get([clientCode, controlId]);
}

export async function getControlConfigsForClient(clientCode) {
  return db.controlConfigs.where('clientCode').equals(clientCode).toArray();
}

export async function saveControlConfig(clientCode, controlId, changes) {
  const existing = await getControlConfig(clientCode, controlId);
  const data = {
    clientCode,
    controlId,
    status:         existing?.status ?? 'activo',
    overrideReason: existing?.overrideReason ?? null,
    params:         existing?.params ?? {},
    ...changes,
  };
  return db.controlConfigs.put(data);
}

export async function deleteControlConfig(clientCode, controlId) {
  return db.controlConfigs.where({ clientCode, controlId }).delete();
}

/**
 * Corre `fn` como todo o nada sobre la cartera y su configuración: si algo
 * falla, no queda nada guardado. Adentro sólo se puede esperar a la base.
 */
export function enTransaccion(fn) {
  return db.transaction('rw', db.clients, db.controlConfigs, db.appConfig, fn);
}

// ── CUANDO NO SE PUEDE GUARDAR ──────────────────────────────────────────

/**
 * ¿El navegador se quedó sin espacio? El motivo puede venir envuelto: cuando el
 * disco se llena al cerrar el guardado, la base informa "se canceló" y deja el
 * motivo de verdad en `inner`.
 */
export function isStorageFullError(err) {
  for (let e = err, i = 0; e && i < 5; e = e.inner || e.cause, i++) {
    if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
    if (/quota|full disk|disk full|no space/i.test(String(e.message || ''))) return true;
  }
  return false;
}

/** Qué decirle al analista cuando una corrida no se pudo guardar. */
export function saveErrorMessage(err) {
  if (err?.userMessage) return err.userMessage;
  if (isStorageFullError(err)) {
    return 'El navegador se quedó sin espacio y esta corrida no se guardó. Lo que ya tenías guardado sigue como estaba. '
      + 'Para hacer lugar, bajá primero un respaldo desde el Inicio (menú «Datos», opción «Respaldo»), borrá las corridas '
      + 'viejas que ya no uses (abrí cada una y buscá «Borrar esta corrida» en «Detalles de la corrida») y volvé a ejecutar.';
  }
  return 'La corrida no se pudo completar y no se guardó nada. Volvé a ejecutarla; si sigue pasando, recargá la página y avisá.';
}

let persistenceAsked = false;

/**
 * Le pide al navegador que no borre la base por su cuenta cuando le falta
 * lugar. Una sola vez por visita, y sin frenar nada si dice que no.
 */
export async function askPersistentStorage() {
  if (persistenceAsked) return;
  persistenceAsked = true;
  try {
    const storage = globalThis.navigator?.storage;
    if (!storage?.persist || await storage.persisted?.()) return;
    await storage.persist();
  } catch {
    // El navegador no lo ofrece o no quiso: se sigue igual que siempre.
  }
}

// ── RESPALDO COMPLETO (export/import de toda la base) ───────────────────
// Volcado plano de todas las tablas de la versión de Dexie vigente. Sirve
// como red de seguridad antes de correr una migración de schema (upgrade()),
// y como forma de mover el historial local de un navegador a otro.
// Importar es todo-o-nada: reemplaza la base completa, no fusiona.

// El respaldo más viejo que se puede restaurar. Antes de la versión 6 las corridas
// se guardaban atadas al número interno del cliente y no a su código: restauradas
// tal cual quedarían en la base sin que ninguna pantalla las encuentre.
const MIN_BACKUP_SCHEMA_VERSION = 6;

// Las tablas que trae todo respaldo desde la versión 6. Si falta una, el archivo
// está incompleto, y restaurarlo borraría lo que hay sin poner nada en su lugar.
const BACKUP_TABLES = [
  'clients', 'groupers', 'grouperConcepts', 'fileProfiles', 'clientCatalogs',
  'sessions', 'sessionFiles', 'sessionResults', 'appConfig',
  'controlRuns', 'controlRunFiles', 'controlRunResults', 'controlConfigs',
];

/** Dónde se guarda la huella de la contraseña de #/admin (D-013). */
export const ADMIN_PASSWORD_CONFIG_KEY = 'adminPasswordHash';

// La contraseña de admin es de cada navegador: no viaja.
const viajaEnElRespaldo = (tabla, fila) => tabla !== 'appConfig' || fila.key !== ADMIN_PASSWORD_CONFIG_KEY;

const encabezadoDelRespaldo = () => ({ kind: 'controles-nomina-backup', schemaVersion: db.verno, exportedAt: new Date().toISOString() });

/** Toda la base en un objeto. Para el archivo que baja el analista va `exportDbBackupFile`, que no la carga entera. */
export async function exportDbBackup() {
  const tables = {};
  for (const table of db.tables) {
    tables[table.name] = (await table.toArray()).filter(row => viajaEnElRespaldo(table.name, row));
  }
  return { ...encabezadoDelRespaldo(), tables };
}

/** El archivo de respaldo, armado fila por fila: con muchas corridas no entra en un solo texto. */
export async function exportDbBackupFile() {
  if (!db.isOpen()) await db.open();
  const archivo = escritorDeRespaldo(encabezadoDelRespaldo());
  await db.transaction('r', db.tables, async () => {
    for (const table of db.tables) {
      archivo.tabla(table.name);
      // `each` se traga lo que falla adentro: sin guardarlo aparte, la fila faltaría en el archivo y nadie se enteraría.
      let error = null;
      await table.each(row => {
        try { if (!error && viajaEnElRespaldo(table.name, row)) archivo.fila(row); } catch (err) { error = err; }
      });
      if (error) throw error;
    }
  });
  return archivo.terminar();
}

/**
 * Lee un archivo de respaldo entero, para saber si está sano, sin quedarse con sus filas: `tables` trae cuántas hay de cada
 * tabla. Lo que devuelve sirve para `inspectDbBackup` y para `importDbBackup`, que las vuelve a leer del archivo.
 */
export async function readBackupFile(file) {
  const backup = {};
  for await (const dato of leerRespaldo(file)) {
    if ('clave' in dato) backup[dato.clave] = dato.valor;
    else if ('fila' in dato) backup.tables[dato.tabla].length++;
    else backup.tables[dato.tabla] = [];
  }
  return { ...backup, file };
}

/**
 * Mira un respaldo sin tocar la base: si se puede restaurar y, si no, por qué.
 * @returns {Promise<{restorable: boolean, reason: string, clientCount: number, runCount: number, exportedAt: string|null}>}
 */
export async function inspectDbBackup(backup) {
  const no = (reason) => ({ restorable: false, reason, clientCount: 0, runCount: 0, exportedAt: null });
  if (!backup || backup.kind !== 'controles-nomina-backup' || !backup.tables || typeof backup.tables !== 'object') {
    return no('El archivo no es un respaldo válido de Controles Nómina.');
  }
  if (!db.isOpen()) await db.open();
  const version = backup.schemaVersion;
  if (!Number.isInteger(version)) {
    return no('El respaldo no dice con qué versión de la app se hizo, así que no se puede saber si se va a leer bien.');
  }
  if (version < MIN_BACKUP_SCHEMA_VERSION) {
    return no('El respaldo es de una versión vieja de la app, que guardaba las corridas de otra forma: si se restaurara, no se verían.');
  }
  if (version > db.verno || backup.formato > FORMATO_RESPALDO) {
    return no('El respaldo se hizo con una versión más nueva de la app que la que tenés abierta. Recargá la página para actualizarla y volvé a probar.');
  }
  if (BACKUP_TABLES.some(name => !Array.isArray(backup.tables[name]))) {
    return no('El respaldo está incompleto: le falta una parte de los datos. Puede haberse cortado al bajarlo o al copiarlo.');
  }
  return {
    restorable: true,
    reason: '',
    clientCount: backup.tables.clients.length,
    runCount: backup.tables.controlRuns.length,
    exportedAt: backup.exportedAt || null,
  };
}

/** Cuántos clientes (con los ocultos) y cuántas corridas hay guardados acá. */
export async function countStoredData() {
  return { clientCount: await db.clients.count(), runCount: await db.controlRuns.count() };
}

// Cuánto texto de respaldo se guarda por vez.
const LOTE_AL_RESTAURAR = 8 * 1024 * 1024;

/** Guarda las filas del archivo a medida que las lee. Va adentro de la transacción de `importDbBackup`. */
async function importRowsFromFile(file) {
  const filas = leerRespaldo(file);
  let tabla = null, lote = [], largo = 0;
  const guardar = async () => {
    if (lote.length && db.tables.some(t => t.name === tabla)) await db.table(tabla).bulkAdd(lote);
    lote = [];
    largo = 0;
  };
  for (;;) {
    // Mientras se espera al archivo la base cerraría la transacción: `waitFor` la mantiene abierta.
    const { value, done } = await Dexie.waitFor(filas.next());
    if (done) break;
    if (value.tabla !== tabla) { await guardar(); tabla = value.tabla; }
    if ('fila' in value) { lote.push(value.fila); largo += value.largo; }
    if (largo >= LOTE_AL_RESTAURAR) await guardar();
  }
  await guardar();
}

/** @param {object} backup  lo que devuelve `readBackupFile` o `exportDbBackup` */
export async function importDbBackup(backup) {
  const inspection = await inspectDbBackup(backup);
  if (!inspection.restorable) throw new Error(inspection.reason);
  await db.transaction('rw', db.tables, async () => {
    const ownPassword = await db.appConfig.get(ADMIN_PASSWORD_CONFIG_KEY);
    for (const table of db.tables) {
      await table.clear();
      const rows = backup.tables[table.name];
      if (!backup.file && rows?.length) await table.bulkAdd(rows);
    }
    if (backup.file) await importRowsFromFile(backup.file);
    // Un respaldo de antes puede traer la contraseña de otro navegador: queda la
    // de éste, o ninguna si no tenía.
    await db.appConfig.delete(ADMIN_PASSWORD_CONFIG_KEY);
    if (ownPassword) await db.appConfig.put(ownPassword);
  });
}

export { db };
