// importSeed.test.js — Tests de inspectSeed()/applySeed() (T3 de PLAN_v2.md)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/importSeed.test.js

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
// El registry de controles, que dice qué campos son de empleados, trae pantallas.
globalThis.document = { addEventListener: () => {} };

const { createClient, createControlRun, getControlRuns, getClientByCode, getControlConfig, saveControlConfig, getConfig } = await import('./js/db.js');
const { hideClient, updateClient, setConfig, getClients, getInactiveClients } = await import('./js/db.js');
const { fusionarConfig } = await import('./js/seed/fusionSeed.js');
const { revisarSeedPublicado, getAjustesPropios } = await import('./js/seed/importSeed.js');
const { inspectSeed, applySeed, getLoadedSeedMeta, tryLoadKnownCompanies, tryLoadKnownConsultants, SEED_SCHEMA_VERSION } = await import('./js/seed/importSeed.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

function baseSeed(overrides = {}) {
  return {
    schemaVersion: SEED_SCHEMA_VERSION,
    configVersion: 1,
    updatedAt: '2026-07-30',
    updatedBy: 'gesposito',
    sourceSystems: [{ id: 'meta4', label: 'Meta4' }, { id: 'axton', label: 'Axton' }],
    teams: [{ code: 'EQ_TEST', lead: 'Alguien' }],
    consultants: [{ name: 'Erviti' }, { name: 'Cvitanich' }],
    clients: [
      { code: 'ACME', name: 'Acme Demo SA', team: 'EQ_TEST', consultant: 'Erviti', complexity: 2, pays: 50, ccts: ['Comercio'], entityCount: 1, sourceSystem: 'meta4', active: true, attributes: { pluriempleo: false } },
      { code: 'DEMOCORP', name: 'Demo Corp SRL', team: 'EQ_TEST', consultant: 'Cvitanich', complexity: 3, pays: 200, ccts: ['Camioneros'], entityCount: 2, sourceSystem: 'axton', active: true, attributes: { paymentUsd: true } },
    ],
    controlConfigs: [],
    catalogs: [],
    ...overrides,
  };
}

// 1) Seed con schemaVersion incompatible se rechaza, con motivo claro
{
  const inspection = inspectSeed(baseSeed({ schemaVersion: 999 }), null);
  assert('schemaVersion incompatible → compatible=false', inspection.compatible === false);
  assert('schemaVersion incompatible → da un motivo', /schemaVersion/.test(inspection.reason));
}

// 2) Un archivo que no tiene forma de seed también se rechaza
{
  const inspection = inspectSeed({ foo: 'bar' }, null);
  assert('archivo sin forma de seed → compatible=false', inspection.compatible === false);
}

// 3) Primer import: crea los clientes del seed
{
  const seed = baseSeed();
  const inspection = inspectSeed(seed, await getLoadedSeedMeta());
  assert('seed válido y primero → compatible=true', inspection.compatible === true);
  assert('primer import → no hay "loaded" previo', inspection.olderThanLoaded === false);

  const result = await applySeed(seed);
  assert('crea los 2 clientes del seed', result.created.length === 2 && result.updated.length === 0);
  assert('sin conflictos de nombre en el primer import', result.nameConflicts.length === 0);

  const acme = await getClientByCode('ACME');
  assert('ACME quedó con los datos del seed', acme.team === 'EQ_TEST' && acme.pays === 50 && acme.sourceSystem === 'meta4');

  const meta = await getLoadedSeedMeta();
  assert('getLoadedSeedMeta refleja el seed recién importado', meta.configVersion === 1);
}

// 4) Historial real de un cliente sobrevive a un re-import (nunca se toca controlRuns)
{
  const acme = await getClientByCode('ACME');
  await createControlRun(acme.code, '2026-06', ['brutos'], 'corrida real de ACME');

  const seedV2 = baseSeed({ configVersion: 2 });
  seedV2.clients[0].pays = 55; // Willy actualizó la dotación
  const result = await applySeed(seedV2);
  assert('el segundo import actualiza en vez de duplicar', result.created.length === 0 && result.updated.length === 1 && result.updated[0].campos.join() === 'pays');

  const acmeAfter = await getClientByCode('ACME');
  assert('el campo actualizado del seed se aplicó', acmeAfter.pays === 55);
  assert('sigue siendo el mismo cliente (mismo id)', acmeAfter.id === acme.id);

  const runs = await getControlRuns(acme.code);
  assert('la corrida real de ACME no se perdió con el re-import', runs.length === 1 && runs[0].notes === 'corrida real de ACME');
}

// 5) Un seed más viejo que el ya cargado se marca, no se rechaza
{
  const olderSeed = baseSeed({ configVersion: 1 }); // ya estamos en v2 local
  const inspection = inspectSeed(olderSeed, await getLoadedSeedMeta());
  assert('seed más viejo → sigue siendo compatible', inspection.compatible === true);
  assert('seed más viejo → olderThanLoaded=true', inspection.olderThanLoaded === true);
}

// 6) Un code que ya existe local con un name distinto se marca como conflicto,
//    y el nombre local NO se pisa en silencio
{
  await createClient('Un Nombre Cualquiera', '', { code: 'CONFLICTIVO' });
  const seedConflict = baseSeed({ configVersion: 3 });
  seedConflict.clients.push({ code: 'CONFLICTIVO', name: 'Nombre Distinto Del Seed', team: '', consultant: '', complexity: 1, pays: 10, ccts: [], entityCount: 1, sourceSystem: 'meta4', active: true, attributes: {} });

  const result = await applySeed(seedConflict);
  assert('el conflicto de nombre se reporta', result.nameConflicts.some(c => c.code === 'CONFLICTIVO'));

  const local = await getClientByCode('CONFLICTIVO');
  assert('el nombre local no se pisó en silencio', local.name === 'Un Nombre Cualquiera');
}

// 7) controlConfigs del seed (T5): se aplican si no hay nada local; si ya
//    hay una config local distinta, se deja como está y se marca como
//    override — no se pisa en silencio (mismo criterio que el nombre).
{
  const seedWithConfigs = baseSeed({
    configVersion: 4,
    controlConfigs: [
      { clientCode: 'ACME', controlId: 'brutos', status: 'activo', overrideReason: null, params: { SUELDO: 'COL_SEED' } },
      { clientCode: 'DEMOCORP', controlId: 'nr', status: 'activo', overrideReason: null, params: { concepto1: 'COL_X' } },
    ],
  });

  // DEMOCORP/nr ya tiene un ajuste local distinto al del seed.
  await saveControlConfig('DEMOCORP', 'nr', { params: { concepto1: 'COL_LOCAL_DISTINTO' } });

  const result = await applySeed(seedWithConfigs);

  const acmeBrutos = await getControlConfig('ACME', 'brutos');
  assert('una config sin nada local se aplica tal cual trae el seed', acmeBrutos.params.SUELDO === 'COL_SEED');

  const democorpNr = await getControlConfig('DEMOCORP', 'nr');
  assert('una config local distinta a la del seed NO se pisa', democorpNr.params.concepto1 === 'COL_LOCAL_DISTINTO');
  assert('el override se reporta en vez de aplicarse en silencio', result.configOverrides.some(o => o.clientCode === 'DEMOCORP' && o.controlId === 'nr'));
  assert('la config que sí se pudo aplicar no aparece como override', !result.configOverrides.some(o => o.clientCode === 'ACME'));
}

// 8) tryLoadKnownCompanies(): trae la lista de compañías conocidas para
//    autocompletar el alta de cliente (ajuste del 2026-07-30). No importa
//    nada a la base — solo lee el archivo, con fetch mockeado acá.
{
  const realFetch = globalThis.fetch;

  globalThis.fetch = async () => ({ ok: true, json: async () => baseSeed() });
  const companies = await tryLoadKnownCompanies();
  assert('trae los clientes del archivo cuando el fetch da OK', companies.length === 2 && companies[0].code === 'ACME');

  globalThis.fetch = async () => ({ ok: false });
  assert('un fetch con status no-ok devuelve lista vacía (sin tirar error)', (await tryLoadKnownCompanies()).length === 0);

  globalThis.fetch = async () => { throw new Error('network down'); };
  assert('un fetch que tira excepción devuelve lista vacía (sin tirar error)', (await tryLoadKnownCompanies()).length === 0);

  globalThis.fetch = async () => ({ ok: true, json: async () => ({ foo: 'bar' }) });
  assert('un archivo sin "clients" devuelve lista vacía', (await tryLoadKnownCompanies()).length === 0);

  globalThis.fetch = realFetch;
}

// 9) tryLoadKnownConsultants(): mismo mecanismo que tryLoadKnownCompanies,
//    pero para el catálogo de consultores (D-012 — consultores sin cliente
//    asignado todavía, como Florencia/Eileen/Laura en el seed real).
{
  const realFetch = globalThis.fetch;

  globalThis.fetch = async () => ({ ok: true, json: async () => baseSeed() });
  const consultants = await tryLoadKnownConsultants();
  assert('trae los nombres de consultants[] cuando el fetch da OK', consultants.length === 2 && consultants.includes('Erviti') && consultants.includes('Cvitanich'));

  globalThis.fetch = async () => ({ ok: true, json: async () => ({ foo: 'bar' }) });
  assert('un archivo sin "consultants" devuelve lista vacía', (await tryLoadKnownConsultants()).length === 0);

  globalThis.fetch = async () => { throw new Error('network down'); };
  assert('un fetch que tira excepción devuelve lista vacía (sin tirar error)', (await tryLoadKnownConsultants()).length === 0);

  globalThis.fetch = realFetch;
}

// 10) applySeed() persiste seed.consultants (igual que ya hace con seed.teams)
//     para que el catálogo sobreviva sin depender de un fetch en vivo.
{
  const seed = baseSeed({ configVersion: 5 });
  await applySeed(seed);
  const stored = await getConfig('seedConsultants');
  assert('seedConsultants queda guardado tras el import', stored?.length === 2 && stored.some(c => c.name === 'Erviti'));
}

// 11) Lo que nadie tocó recibe la corrección; lo que cambió el analista queda,
//     dato por dato (D-150). El caso que lo originó: una corrección de
//     parámetros publicada no le llegaba a quien ya había importado.
{
  const conParams = (configVersion, empresaA, extra = {}) => baseSeed({
    configVersion,
    controlConfigs: [{
      clientCode: 'ACME', controlId: 'm4p_parametros', status: 'activo', overrideReason: null,
      params: { cliente: { tope: true, ...extra }, empresas: { A: empresaA }, motivos: {} },
    }],
  });
  await applySeed(conParams(10, { neto_por_concepto: 9000, sin_acreditacion: true }));

  const r1 = await applySeed(conParams(11, { neto_por_concepto: 8450, sin_acreditacion: true }));
  let cfg = await getControlConfig('ACME', 'm4p_parametros');
  assert('la corrección llega si el analista no tocó nada', cfg.params.empresas.A.neto_por_concepto === 8450);
  assert('…y se informa como cambio, no como ajuste propio', r1.configUpdated.length === 1 && r1.configOverrides.length === 0);
  assert('…sin contar ajustes propios', (await getAjustesPropios()).length === 0);

  // El analista apaga el tope y carga legajos (que no viajan en el seed, D-110).
  cfg.params.cliente = { tope: false, cuenta_sueldo_excepciones: ['1', '2'] };
  await saveControlConfig('ACME', 'm4p_parametros', { params: cfg.params });
  assert('un ajuste del analista se cuenta', (await getAjustesPropios()).length === 1);

  const r2 = await applySeed(conParams(12, { neto_por_concepto: 7000 }));
  cfg = await getControlConfig('ACME', 'm4p_parametros');
  assert('un ajuste en un parámetro no frena la corrección de otro', cfg.params.empresas.A.neto_por_concepto === 7000);
  assert('lo que el seed sacó, se va', !('sin_acreditacion' in cfg.params.empresas.A));
  assert('el ajuste del analista queda', cfg.params.cliente.tope === false);
  assert('…sin avisar si el seed no trajo otro valor', r2.configOverrides.length === 0);
  assert('los legajos cargados acá quedan', cfg.params.cliente.cuenta_sueldo_excepciones.length === 2);

  const r3 = await applySeed(conParams(13, { neto_por_concepto: 7000 }, { tope: 'auto' }));
  cfg = await getControlConfig('ACME', 'm4p_parametros');
  assert('si los dos lo cambiaron, queda el del analista', cfg.params.cliente.tope === false);
  assert('…y se avisa cuál', r3.configOverrides[0]?.claves.join() === 'tope');
}

// 12) Quien importó antes de D-150 no tiene base: si la versión publicada es la
//     misma que ya tiene, se toma como base sin tocar nada.
{
  const meta = await getLoadedSeedMeta();
  const misma = baseSeed({ configVersion: meta.configVersion, controlConfigs: [{ clientCode: 'ACME', controlId: 'brutos', status: 'activo', params: { SUELDO: 'COL_SEED' } }] });
  await setConfig('seedBase', null);
  const r = await revisarSeedPublicado(misma);
  assert('misma versión → sin novedad', r.hayNovedad === false && r.primeraVez === false);
  const nueva = { ...misma, configVersion: meta.configVersion + 1, controlConfigs: [{ ...misma.controlConfigs[0], params: { SUELDO: 'COL_NUEVA' } }] };
  assert('versión más nueva → hay novedad', (await revisarSeedPublicado(nueva)).hayNovedad === true);
  assert('versión más vieja → no se ofrece', (await revisarSeedPublicado({ ...misma, configVersion: 1 })).hayNovedad === false);
  assert('mismo número con otro contenido → hay novedad', (await revisarSeedPublicado({ ...nueva, configVersion: meta.configVersion })).hayNovedad === true);
  assert('un archivo que la app no entiende → no se ofrece', (await revisarSeedPublicado({ ...nueva, schemaVersion: 999 })).hayNovedad === false);
  await applySeed(nueva);
  assert('con la base tomada, la corrección llega', (await getControlConfig('ACME', 'brutos')).params.SUELDO === 'COL_NUEVA');

  await setConfig('seedBase', null);
  await updateClient((await getClientByCode('ACME')).id, { diffTolerance: 100 });
  const sinBase = await applySeed({ ...nueva, configVersion: meta.configVersion + 2, clients: nueva.clients.map(c => ({ ...c, diffTolerance: 0.01 })), controlConfigs: [{ ...misma.controlConfigs[0], params: { SUELDO: 'COL_OTRA' } }] });
  assert('sin base y versión nueva → no se pisa y se avisa', sinBase.configOverrides[0]?.controlId === 'brutos' && (await getControlConfig('ACME', 'brutos')).params.SUELDO === 'COL_NUEVA');
  assert('sin base, el monto de diferencia del analista no se pisa y se avisa', (await getClientByCode('ACME')).diffTolerance === 100 && sinBase.clientOverrides[0]?.campos.join() === 'diffTolerance');
}

// 13) Los atributos del cliente siguen la misma regla, y un cliente oculto no
//     se duplica ni vuelve solo.
{
  const v = (await getLoadedSeedMeta()).configVersion;
  await applySeed(baseSeed({ configVersion: v + 1 }));
  const demo = await getClientByCode('DEMOCORP');
  await updateClient(demo.id, { diffTolerance: 50 });
  await hideClient(demo.id);
  const seed = baseSeed({ configVersion: v + 2 });
  seed.clients[1].pays = 210;
  const r = await applySeed(seed);
  const todos = [...await getClients(), ...await getInactiveClients()];
  assert('un cliente oculto no se duplica al importar', todos.filter(c => c.code.startsWith('DEMOCORP')).length === 1 && r.created.length === 0);
  const despues = await getClientByCode('DEMOCORP');
  assert('…y sigue oculto', despues.active === false);
  assert('el dato que cambió el seed entra', despues.pays === 210);
  assert('el monto de diferencia que puso el analista queda', despues.diffTolerance === 50 && r.clientOverrides.length === 0);
}

// 14) Fuera de los parámetros del paquete, una configuración va entera: mezclar
//     sus claves puede dejar el mismo código en dos listas y sumarlo dos veces.
{
  const cfg = (params) => ({ status: 'activo', overrideReason: null, params });
  const base = cfg({ cargas: ['6134'], provCcss: [] });
  const local = cfg({ cargas: ['6134', '7000'], provCcss: [] });
  const r = fusionarConfig('rendvstabu_concept_grouping', local, cfg({ cargas: [], provCcss: ['6134'] }), base);
  assert('con un ajuste propio no se mezclan las listas', r.config.params.provCcss.length === 0 && r.cambio === false);
  assert('…y se avisa', r.avisos.length === 1);
}

// 15) Un parámetro del paquete va con todas sus capas y con su motivo.
{
  const cfg = (cliente, empresas, motivos) => ({ status: 'activo', overrideReason: null, params: { cliente, empresas, motivos } });
  const base = cfg({}, {}, {});
  const local = cfg({ neto: 9100 }, {}, { neto: 'lo puso el analista' });
  const r = fusionarConfig('m4p_parametros', local, cfg({}, { T1: { neto: 8450 } }, { neto: 'publicado' }), base);
  assert('el valor publicado para una empresa no tapa el del analista', !r.config.params.empresas.T1 && r.config.params.cliente.neto === 9100);
  assert('…queda su motivo, y se avisa', r.config.params.motivos.neto === 'lo puso el analista' && r.avisos.join() === 'neto');
  const n = fusionarConfig('m4p_parametros', cfg({}, {}, {}), cfg({}, { T1: { neto: 8450 } }, { neto: 'publicado' }), base);
  assert('sin ajuste, entran el valor y su motivo', n.config.params.empresas.T1.neto === 8450 && n.config.params.motivos.neto === 'publicado');
}

// 16) Lo que cambia siempre se informa, también lo nuevo y lo que se saca.
{
  const v = (await getLoadedSeedMeta()).configVersion;
  const conf = { clientCode: 'ACME', controlId: 'rva_config', status: 'activo', overrideReason: null, params: { a: 1 } };
  const r1 = await applySeed(baseSeed({ configVersion: v + 1, controlConfigs: [conf] }));
  assert('una configuración nueva de un cliente que ya estaba se informa', r1.configUpdated.some(c => c.controlId === 'rva_config'));
  const r2 = await applySeed(baseSeed({ configVersion: v + 2 }));
  assert('una que se saca del seed se saca acá, y se informa', !(await getControlConfig('ACME', 'rva_config')) && r2.configUpdated.some(c => c.controlId === 'rva_config'));

  await applySeed(baseSeed({ configVersion: v + 3, controlConfigs: [conf] }));
  await saveControlConfig('ACME', 'rva_config', { params: { a: 5 } });
  const r3 = await applySeed(baseSeed({ configVersion: v + 4 }));
  assert('si el analista la ajustó, queda y se avisa', (await getControlConfig('ACME', 'rva_config')).params.a === 5 && r3.configOverrides.length === 1);
}

// 17) Sin base, lo que cargó alguien en el cliente queda y se avisa.
{
  const v = (await getLoadedSeedMeta()).configVersion;
  await setConfig('seedBase', null);
  const acme = await getClientByCode('ACME');
  await updateClient(acme.id, { meta4Clave: 'CLAVE_LOCAL', consultant: 'Otro' });
  const r = await applySeed(baseSeed({ configVersion: v + 1 }));
  const despues = await getClientByCode('ACME');
  assert('un dato que el seed no trae no se toca', despues.meta4Clave === 'CLAVE_LOCAL');
  assert('uno que trae distinto queda como estaba y se avisa', despues.consultant === 'Otro' && r.clientOverrides[0]?.campos.join() === 'consultant');
}

// 19) Que el seed no traiga un cliente (un export de antes salteaba los ocultos) no
//     le saca la configuración a nadie, y cuando vuelve se retoma donde estaba.
{
  let v = (await getLoadedSeedMeta()).configVersion;
  const conf = (neto) => ({ clientCode: 'DEMOCORP', controlId: 'm4p_parametros', status: 'activo', overrideReason: null, params: { cliente: { neto_por_concepto: neto }, empresas: {}, motivos: {} } });
  const sinDemo = (o) => { const s = baseSeed(o); s.clients = s.clients.filter(c => c.code !== 'DEMOCORP'); return s; };
  await applySeed(baseSeed({ configVersion: ++v, controlConfigs: [conf(8450)] }));
  const r = await applySeed(sinDemo({ configVersion: ++v }));
  assert('un cliente ausente del seed conserva su configuración', (await getControlConfig('DEMOCORP', 'm4p_parametros')).params.cliente.neto_por_concepto === 8450 && r.configUpdated.length === 0);
  assert('…y volver a mirar el mismo archivo no inventa una novedad', !(await revisarSeedPublicado(sinDemo({ configVersion: v }))).hayNovedad);
  await applySeed(baseSeed({ configVersion: ++v, controlConfigs: [conf(9000)] }));
  assert('cuando vuelve, la corrección le llega', (await getControlConfig('DEMOCORP', 'm4p_parametros')).params.cliente.neto_por_concepto === 9000);

  // Un cliente sin configuración publicada donde el analista sólo cargó legajos.
  await applySeed(baseSeed({ configVersion: ++v }));
  await saveControlConfig('ACME', 'm4p_parametros', { params: { cliente: { cuenta_sueldo_excepciones: ['1'], umbral_neto_pct: 5 }, empresas: {}, motivos: {} } });
  const r2 = await applySeed(baseSeed({ configVersion: ++v, controlConfigs: [{ ...conf(8450), clientCode: 'ACME' }] }));
  const c = (await getControlConfig('ACME', 'm4p_parametros')).params.cliente;
  assert('la primera configuración publicada entra aunque hubiera algo cargado acá', c.neto_por_concepto === 8450 && c.umbral_neto_pct === 5 && c.cuenta_sueldo_excepciones[0] === '1' && r2.configOverrides.length === 0);
}

// 20) A quien exportó y publicó no se le ofrece lo que ya tiene.
{
  const v = (await getLoadedSeedMeta()).configVersion;
  await saveControlConfig('ACME', 'brutos', { params: { SUELDO: 'DEL_ADMIN' } });
  const { buildSeedExport } = await import('./js/seed/exportSeed.js');
  const propio = await buildSeedExport('admin');
  assert('su propia versión publicada no es novedad', propio.configVersion === v + 1 && !(await revisarSeedPublicado(propio)).hayNovedad);
  assert('…y queda anotada', (await getLoadedSeedMeta()).configVersion === v + 1);
  propio.configVersion++;
  propio.controlConfigs.find(c => c.controlId === 'brutos' && c.clientCode === 'ACME').params = { SUELDO: 'OTRA' };
  assert('con un cambio, sí lo es', (await revisarSeedPublicado(propio)).hayNovedad);
}

// 21) Los datos de empleados de una configuración son del navegador: importar no
//     los cambia, no los cuenta como diferencia y no toma los de otro.
{
  let v = (await getLoadedSeedMeta()).configVersion;
  const conf = (controlId, params) => ({ clientCode: 'ACME', controlId, status: 'activo', overrideReason: null, params });
  const con = (...controlConfigs) => baseSeed({ configVersion: ++v, controlConfigs });
  const guardada = async (id) => (await getControlConfig('ACME', id))?.params;
  const mios = [{ legajo: '9001', to: 'Legales', motivo: '' }];

  // Un archivo de antes que los traía: entra lo demás, y se dice.
  const r0 = await applySeed(con(conf('rva_config', { cuentaCats: { precio: ['1'] }, legajoAreas: [{ legajo: '9009' }] }),
    conf('m4p_parametros', { cliente: { umbral_neto_pct: 5, cuenta_sueldo_excepciones: ['9008'] }, empresas: {}, motivos: {} })));
  assert('los legajos que trae un archivo no se toman', !('legajoAreas' in await guardada('rva_config'))
    && !JSON.stringify(await guardada('m4p_parametros')).includes('9008'));
  assert('…el resto sí', (await guardada('rva_config')).cuentaCats.precio[0] === '1' && (await guardada('m4p_parametros')).cliente.umbral_neto_pct === 5);
  assert('…y se informa dónde venían', r0.personalesIgnorados.map(c => c.controlId).sort().join() === 'm4p_parametros,rva_config');

  await saveControlConfig('ACME', 'rva_config', { params: { cuentaCats: { precio: ['1'] }, legajoAreas: mios } });
  await saveControlConfig('ACME', 'm4p_parametros', { params: { cliente: { umbral_neto_pct: 5, cuenta_sueldo_excepciones: ['9001'] }, empresas: {}, motivos: { cuenta_sueldo_excepciones: 'mío' } } });
  assert('cargar legajos no es un ajuste propio', (await getAjustesPropios()).length === 0);

  const r1 = await applySeed(con(conf('rva_config', { cuentaCats: { precio: ['2'] } }), conf('m4p_parametros', { cliente: { umbral_neto_pct: 7 }, empresas: {}, motivos: {} })));
  assert('con legajos cargados acá, la corrección publicada entra igual', (await guardada('rva_config')).cuentaCats.precio[0] === '2' && r1.configOverrides.length === 0);
  assert('…y los legajos quedan', (await guardada('rva_config')).legajoAreas[0].legajo === '9001');
  assert('…con su motivo, en los parámetros del paquete', (await guardada('m4p_parametros')).motivos.cuenta_sueldo_excepciones === 'mío' && (await guardada('m4p_parametros')).cliente.umbral_neto_pct === 7);

  // El seed deja de traer la configuración: lo demás vuelve a lo de fábrica.
  await applySeed(con());
  const { DEFAULT_RVA_CONFIG } = await import('./js/controls/rendVsAsiento.js');
  let rva = await guardada('rva_config');
  assert('si el seed saca la configuración, los legajos quedan', rva.legajoAreas[0].legajo === '9001');
  assert('…y el control no corre a medias: el resto es lo de fábrica', JSON.stringify(rva.cuentaCats) === JSON.stringify(DEFAULT_RVA_CONFIG.cuentaCats));
  const { buildSeedExport } = await import('./js/seed/exportSeed.js');
  assert('…que no se exporta como si alguien lo hubiera elegido', !(await buildSeedExport('admin')).controlConfigs.some(c => c.clientCode === 'ACME' && c.controlId === 'rva_config'));
  const r2 = await applySeed(con(conf('rva_config', { cuentaCats: { precio: ['3'] } })));
  rva = await guardada('rva_config');
  assert('cuando el seed la vuelve a traer, entra, y los legajos siguen', rva.cuentaCats.precio[0] === '3' && rva.legajoAreas[0].legajo === '9001' && r2.configOverrides.length === 0);

  // Una lista vacía no es lo mismo que no tenerla: se conserva como estaba.
  await saveControlConfig('ACME', 'rva_config', { params: { cuentaCats: { precio: ['3'] }, legajoAreas: [] } });
  await applySeed(con(conf('rva_config', { cuentaCats: { precio: ['4'] } })));
  assert('la lista vacía sigue vacía', JSON.stringify((await guardada('rva_config')).legajoAreas) === '[]');

  // La base guardada antes de que se sacaran no inventa una novedad.
  const conLegajos = con(conf('rva_config', { cuentaCats: { precio: ['5'] }, legajoAreas: [{ legajo: '9009' }] }));
  await applySeed(conLegajos);
  const base = await getConfig('seedBase');
  assert('lo que se guarda para comparar tampoco los lleva', !JSON.stringify(base).includes('9009'));
  base.controlConfigs['ACME|rva_config'].params.legajoAreas = [{ legajo: '9009' }];
  await setConfig('seedBase', base);
  assert('una base de antes, con legajos, no hace aparecer una configuración nueva', !(await revisarSeedPublicado(conLegajos)).hayNovedad);
}

// 22) La dotación tiene que ser un número.
{
  let v = (await getLoadedSeedMeta()).configVersion;
  const seed = baseSeed({ configVersion: ++v });
  seed.clients[0].pays = '"><b>50</b>';
  seed.clients.push({ code: 'NUEVO_PAYS', name: 'Nuevo', pays: 'muchos' });
  const r = await applySeed(seed);
  assert('una dotación que no es número queda vacía', (await getClientByCode('ACME')).pays === null && (await getClientByCode('NUEVO_PAYS')).pays === null);
  assert('…y se informa de qué clientes', r.dotacionInvalida.join() === 'ACME,NUEVO_PAYS');
  await applySeed(baseSeed({ configVersion: ++v }));
  assert('cuando el archivo se corrige, entra', (await getClientByCode('ACME')).pays === 50);
}

// 18) Todo o nada: si falla a la mitad, no queda nada aplicado.
{
  const v = (await getLoadedSeedMeta()).configVersion;
  const seed = baseSeed({ configVersion: v + 1, controlConfigs: [{ clientCode: 'ACME', controlId: 'x', params: { f: () => {} } }] });
  seed.clients[0].pays = 999;
  const err = await applySeed(seed).catch(e => e);
  assert('un error al guardar se informa', err instanceof Error);
  assert('…y no deja nada a medias', (await getClientByCode('ACME')).pays !== 999 && (await getLoadedSeedMeta()).configVersion === v);
}

// 23) Guardar en admin sin cambiar nada no es un ajuste, y no frena la próxima corrección (D-184).
{
  let v = (await getLoadedSeedMeta()).configVersion;
  const seed = (cambios = {}, controlConfigs = []) => ({ schemaVersion: 1, configVersion: ++v, updatedAt: '2026-12-01', controlConfigs,
    clients: [{ code: 'TALADRO', name: 'Taladro', sourceSystem: 'meta4', ccts: ['Sanidad', 'APM', 'FC'], attributes: { paymentUsd: true }, ...cambios }] });
  const taladro = () => getClientByCode('TALADRO');
  // Lo que deja «Guardar cliente»: los convenios en orden alfabético y los atributos destildados en «no».
  const guardarFicha = async (cambios = {}) => {
    const c = await taladro();
    await updateClient(c.id, { ccts: [...c.ccts].sort(), attributes: { ...c.attributes, pluriempleo: false, holding: false, paymentUsd: !!c.attributes.paymentUsd, ...cambios } });
  };
  await applySeed(seed());
  await guardarFicha();
  await saveControlConfig('TALADRO', 'brutos', { status: 'sin_configurar', overrideReason: null });
  let r = await applySeed(seed({ ccts: ['Sanidad', 'APM', 'FC', 'UOM'], attributes: { paymentUsd: true, retroactividad: true } }, [{ clientCode: 'TALADRO', controlId: 'brutos', status: 'no_aplica', params: {} }]));
  assert('entran el convenio y el atributo nuevos', (await taladro()).ccts.includes('UOM') && (await taladro()).attributes.retroactividad === true && !r.clientOverrides.length);
  assert('entra el «No aplica» publicado, y se informa', (await getControlConfig('TALADRO', 'brutos')).status === 'no_aplica' && r.configUpdated.some(c => c.clientCode === 'TALADRO') && !r.configOverrides.length);

  // Lo que sí cambió el analista queda, y si el archivo trae otra cosa se avisa.
  await guardarFicha({ paymentUsd: false });
  await updateClient((await taladro()).id, { ccts: ['APM'] });
  await saveControlConfig('TALADRO', 'brutos', { status: 'activo', overrideReason: null });
  r = await applySeed(seed({ ccts: ['Sanidad'], attributes: { paymentUsd: true, holding: true } }, [{ clientCode: 'TALADRO', controlId: 'brutos', status: 'forzado_no_aplica', overrideReason: 'No lo usa', params: {} }]));
  assert('un convenio sacado y un atributo destildado por el analista no se pisan, y se avisa',
    (await taladro()).ccts.join() === 'APM' && (await taladro()).attributes.paymentUsd === false && r.clientOverrides.some(c => c.code === 'TALADRO' && c.campos.join() === 'ccts,attributes'));
  assert('un control activado por el analista tampoco', (await getControlConfig('TALADRO', 'brutos')).status === 'activo' && r.configOverrides.some(c => c.clientCode === 'TALADRO'));

  // El nombre publicado, con la misma regla.
  const conNombre = (name) => seed({ name });
  const nuevo = conNombre('Club Banfield');
  assert('un nombre corregido es una novedad', (await revisarSeedPublicado(nuevo)).hayNovedad);
  r = await applySeed(nuevo);
  assert('…entra si nadie lo tocó, y se informa', (await taladro()).name === 'Club Banfield' && r.updated.some(c => c.code === 'TALADRO' && c.campos.includes('name')) && !r.nameConflicts.length);
  await updateClient((await taladro()).id, { name: 'Banfield (mío)' });
  r = await applySeed(conNombre('Club Banfield'));
  assert('…si lo cambió el analista y el archivo no trae otro, queda el suyo sin repetir el aviso', (await taladro()).name === 'Banfield (mío)' && !r.nameConflicts.length);
  r = await applySeed(conNombre('Club Atlético Banfield'));
  assert('…y si el archivo trae otro, queda el suyo y se avisa', (await taladro()).name === 'Banfield (mío)' && r.nameConflicts.some(c => c.code === 'TALADRO'));
  await applySeed(conNombre(undefined));
  assert('un archivo sin nombre no lo borra', (await taladro()).name === 'Banfield (mío)');
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
