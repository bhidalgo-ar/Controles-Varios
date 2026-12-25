// exportSeed.test.js — Test de buildSeedExport() (T6 de PLAN_v2.md)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/exportSeed.test.js
//
// Confirma que lo que arma el modo admin para exportar tiene exactamente el
// shape que importSeed.js (T3) sabe leer — no un formato paralelo — y que
// un re-import de ese mismo archivo no rompe nada (ni duplica clientes ni
// pierde corridas ya guardadas).

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
// El registry de controles, que dice qué campos son de empleados, trae pantallas.
globalThis.document = { addEventListener: () => {} };

const { createClient, createControlRun, getControlRuns, getClientByCode, saveControlConfig, getControlConfig } = await import('./js/db.js');
const { applySeed, SEED_SCHEMA_VERSION } = await import('./js/seed/importSeed.js');
const { buildSeedExport } = await import('./js/seed/exportSeed.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// 1) Un cliente con datos completos + una config de control guardada.
await createClient('Acme Demo SA', '', {
  code: 'ACME', sourceSystem: 'meta4', team: 'EQ_TEST', consultant: 'Alguien',
  ccts: ['Comercio'], pays: 50, attributes: { pluriempleo: true },
});
await saveControlConfig('ACME', 'brutos', { status: 'activo', params: { SUELDO: 'COL_A' } });
await createControlRun('ACME', '2026-06', ['brutos'], 'corrida real de ACME');

const seed = await buildSeedExport('willy');

assert('el seed exportado usa el mismo schemaVersion que espera el import', seed.schemaVersion === SEED_SCHEMA_VERSION);
assert('configVersion arranca en 1 cuando nunca se importó nada antes', seed.configVersion === 1);
assert('trae el cliente con sus datos', seed.clients.some(c => c.code === 'ACME' && c.team === 'EQ_TEST' && c.consultant === 'Alguien' && c.pays === 50));
assert('trae los atributos del cliente', seed.clients.find(c => c.code === 'ACME').attributes.pluriempleo === true);
assert('trae la config de control guardada', seed.controlConfigs.some(c => c.clientCode === 'ACME' && c.controlId === 'brutos' && c.params.SUELDO === 'COL_A'));

// 2) Editar algo (como haría un admin) y volver a exportar: configVersion avanza.
await applySeed(seed); // simula que este mismo navegador ya "cargó" un seed antes
const acmeBefore = await getClientByCode('ACME');
await createClient('Cliente Nuevo Desde Admin', '', { code: 'NUEVO', sourceSystem: 'axton' });

const seed2 = await buildSeedExport('willy');
assert('configVersion avanza respecto del último seed cargado', seed2.configVersion === seed.configVersion + 1);
assert('el segundo export ya incluye el cliente agregado después del primero', seed2.clients.some(c => c.code === 'NUEVO'));

// 3) Re-importar el export (como haría el segundo navegador) no duplica
//    clientes ni pierde la corrida real ya guardada.
const result = await applySeed(seed2);
assert('re-importar el propio export no crea clientes de más ni cambia nada', result.created.length === 0 && result.updated.length === 0);

const runsAfter = await getControlRuns('ACME');
assert('la corrida real de ACME sigue intacta después del roundtrip', runsAfter.length === 1 && runsAfter[0].notes === 'corrida real de ACME');

const acmeCfgAfter = await getControlConfig('ACME', 'brutos');
assert('la config de control de ACME sigue intacta después del roundtrip', acmeCfgAfter.params.SUELDO === 'COL_A');

// 4) Lo que es de empleados no sale, y lo demás de esa configuración sí.
const { db, getClients, hideClient, updateClient, getConfig } = await import('./js/db.js');
const { revisarSeedPublicado, getAjustesPropios } = await import('./js/seed/importSeed.js');
const { textosLibres } = await import('./js/seed/exportSeed.js');
const { resolveRvaConfig } = await import('./js/controls/rendVsAsiento.js');

const RVA = { cuentaCats: { precio: ['1'] }, ccPorPersona: [], legajoAreas: [{ legajo: '9001', to: 'Legales', motivo: 'lo pidió Erviti' }] };
const NETOS = { tolerancia: 5, jubilados: { tab: ['9002'], tab2: [], tab3: [] } };
const GTN = { asignaciones: { 1000: { columna: 'monthlySalary', origen: 'analista' } }, pafEmail: 'contacto@ejemplo.test' };
const PARAMS = {
  cliente: { acredita_por_cuil: true, cuenta_sueldo_excepciones: ['9003'] },
  empresas: { A: { cuenta_sueldo_excepciones: ['9004'] } },
  motivos: { acredita_por_cuil: 'así acredita el banco', cuenta_sueldo_excepciones: 'cuenta aparte de Cvitanich' },
};
{
  await saveControlConfig('ACME', 'rva_config', { params: RVA });
  await saveControlConfig('ACME', 'control_netos_config', { params: NETOS });
  await saveControlConfig('ACME', 'gtn_gsma_config', { params: GTN });
  await saveControlConfig('ACME', 'm4p_parametros', { params: PARAMS });
  await saveControlConfig('ACME', 'nr', { status: 'forzado_activo', overrideReason: 'lo pide el cliente' });
  const exp = await buildSeedExport('willy');
  const texto = JSON.stringify(exp);
  assert('ningún legajo, mail ni motivo sobre un legajo sale en el archivo',
    !/900[1-4]|ejemplo\.test|Erviti|Cvitanich/.test(texto));
  const params = (id) => exp.controlConfigs.find(c => c.clientCode === 'ACME' && c.controlId === id).params;
  assert('el resto de cada configuración sí sale', params('rva_config').cuentaCats.precio[0] === '1'
    && params('control_netos_config').tolerancia === 5 && params('gtn_gsma_config').asignaciones[1000].columna === 'monthlySalary'
    && params('m4p_parametros').cliente.acredita_por_cuil === true && params('m4p_parametros').motivos.acredita_por_cuil === 'así acredita el banco');
  assert('los campos de empleados no salen vacíos: no salen', !('legajoAreas' in params('rva_config')) && !('jubilados' in params('control_netos_config')));
  assert('…y lo que quedó vacío a propósito sigue vacío', JSON.stringify(resolveRvaConfig(params('rva_config')).ccPorPersona) === '[]');
  assert('en el navegador siguen estando', (await getControlConfig('ACME', 'rva_config')).params.legajoAreas[0].legajo === '9001');
  assert('los textos escritos a mano se listan para revisarlos antes de exportar',
    textosLibres(exp).map(t => `${t.cliente}|${t.donde}|${t.texto}`).sort().join() === 'Acme Demo SA|acredita_por_cuil|así acredita el banco,Acme Demo SA|nr|lo pide el cliente');

  assert('exportar y publicar no deja nada pendiente en este navegador', !(await revisarSeedPublicado(exp)).hayNovedad);
  assert('…ni cuenta los datos de empleados como ajuste propio', (await getAjustesPropios()).length === 0);
}

// 5) Ida y vuelta: lo que se exporta, importado en otra base, da lo mismo.
{
  const meta = await getConfig('seedMeta');
  const publicado = {
    ...await buildSeedExport('willy'), configVersion: meta.configVersion + 1,
    _about: 'Seed de prueba', _pendingReview: ['falta confirmar un dato'], catalogs: [{ clientCode: 'ACME' }],
    teams: [{ code: 'EQ_TEST', lead: 'Alguien' }],
  };
  const acme = publicado.clients.find(c => c.code === 'ACME');
  Object.assign(acme, { complexity: 4, migratedAt: '2026-10-01', attributes: { ...acme.attributes, confidential: true } });
  publicado.clients.push({ code: 'OCULTO', name: 'Cliente Oculto', complexity: 2, pays: 10, active: true, attributes: {} });
  publicado.controlConfigs.push({ clientCode: 'OCULTO', controlId: 'pop_variaciones_config', status: 'activo', overrideReason: null, params: { valorHoraCode: '1' } });
  await applySeed(publicado);
  await hideClient((await getClientByCode('OCULTO')).id);
  await hideClient(await createClient('Prueba Mía', '', { code: 'PRUEBA' }));
  // Un navegador al que se le perdió un atributo que la app no edita.
  await updateClient((await getClientByCode('ACME')).id, { attributes: { pluriempleo: true } });

  const ida = await buildSeedExport('willy');
  const de = (seed, code) => seed.clients.find(c => c.code === code);
  assert('salen los datos del cliente que la app no usa', de(ida, 'ACME').complexity === 4 && de(ida, 'ACME').migratedAt === '2026-10-01' && de(ida, 'ACME').attributes.confidential === true);
  assert('…y las notas del nivel superior', ida._about === 'Seed de prueba' && ida._pendingReview.length === 1 && ida.catalogs.length === 1);
  assert('un cliente de la cartera oculto acá sale igual, con su configuración y como activo', de(ida, 'OCULTO')?.active === true
    && ida.controlConfigs.some(c => c.clientCode === 'OCULTO' && c.params.valorHoraCode === '1'));
  assert('uno que sólo existe acá y está oculto no sale', !de(ida, 'PRUEBA'));
  assert('exportar con un cliente oculto no le deja una novedad a quien exportó', !(await revisarSeedPublicado(ida)).hayNovedad);
  assert('…ni lo hace reaparecer', (await getClientByCode('OCULTO')).active === false);

  await db.delete();
  await db.open();
  await applySeed(ida);
  const vuelta = await buildSeedExport('willy');
  assert('en la otra base el cliente está a la vista', (await getClients()).some(c => c.code === 'OCULTO'));
  const sinVersion = ({ configVersion, ...resto }) => resto;
  const ordenado = (v) => JSON.stringify(sinVersion(v), (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  assert('exportar, importar en otra base y volver a exportar da el mismo archivo', ordenado(vuelta) === ordenado(ida));
  assert('…con la versión siguiente', vuelta.configVersion === ida.configVersion + 1);
}

// La fecha del archivo es la de acá, no la de Londres: el 31 a las 22:30 todavía es 31.
{
  const tz = process.env.TZ, Fecha = Date;
  process.env.TZ = 'America/Argentina/Buenos_Aires';
  globalThis.Date = class extends Fecha { constructor(...a) { super(...(a.length ? a : ['2027-01-01T01:30:00Z'])); } };
  const { updatedAt } = await buildSeedExport();
  globalThis.Date = Fecha;
  if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
  assert('exportado de noche, sale con la fecha del día', updatedAt === '2026-12-31', updatedAt);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
