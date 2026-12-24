// dbBackup.test.js — Tests de exportDbBackup()/importDbBackup() (T1 de PLAN_v2.md)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/dbBackup.test.js
//
// Usa Dexie real (la misma librería que carga la app) sobre una IndexedDB
// simulada en memoria (fake-indexeddb), así que ejercita el código real de
// db.js, no una reimplementación de su lógica.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';

globalThis.Dexie = Dexie;

const { inspectDbBackup, countStoredData, setConfig, getConfig, ADMIN_PASSWORD_CONFIG_KEY } = await import('./js/db.js');
const { exportDbBackup, importDbBackup, createClient, getClient, getClients, createControlRun, getControlRuns, db } =
  await import('./js/db.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// Un cliente con dos corridas guardadas, como tendría un analista real.
const clientCode = (await getClient(await createClient('Cliente Demo', 'CUIT 20-12345678-9'))).code;
await createControlRun(clientCode, '2026-06', ['brutos', 'nr'], 'corrida de prueba');
await createControlRun(clientCode, '2026-07', ['brutos'], '');

assert('hay 1 cliente antes de exportar', (await getClients()).length === 1);
assert('hay 2 corridas antes de exportar', (await getControlRuns(clientCode)).length === 2);

// Exportar
const backup = await exportDbBackup();
assert('el backup tiene el tipo esperado', backup.kind === 'controles-nomina-backup');
assert('el backup guarda la versión de schema vigente', backup.schemaVersion === db.verno);
assert('el backup incluye el cliente', backup.tables.clients.length === 1);
assert('el backup incluye las 2 corridas', backup.tables.controlRuns.length === 2);

// Simular que se guardó algo más encima (lo que reemplazaría un import real)
await createClient('Cliente que no debería sobrevivir al import');
assert('ahora hay 2 clientes (el real + el de prueba)', (await getClients()).length === 2);

// Importar debe reemplazar todo por lo que había en el backup
await importDbBackup(backup);
const clientsAfter = await getClients();
const runsAfter = await getControlRuns(clientCode);
assert('después de importar hay 1 solo cliente', clientsAfter.length === 1);
assert('el cliente restaurado es el correcto', clientsAfter[0].name === 'Cliente Demo');
assert('las 2 corridas siguen intactas después de importar', runsAfter.length === 2);
assert('las notas de la corrida se preservaron', runsAfter.some(r => r.notes === 'corrida de prueba'));

// Un archivo que no es un backup válido se rechaza con un error claro
{
  let threw = null;
  try { await importDbBackup({ foo: 'bar' }); }
  catch (e) { threw = e; }
  assert('importDbBackup rechaza un archivo inválido', threw !== null && /respaldo válido/.test(threw.message));
}

// Lo que se le muestra al analista antes de confirmar
{
  const i = await inspectDbBackup(backup);
  assert('un respaldo de esta versión se puede restaurar', i.restorable === true);
  assert('dice cuántos clientes y corridas trae, y de cuándo es', i.clientCount === 1 && i.runCount === 2 && i.exportedAt === backup.exportedAt);
  const hay = await countStoredData();
  assert('y cuántos hay ahora en el navegador', hay.clientCount === 1 && hay.runCount === 2);
}

// Un respaldo que no se va a leer bien no se restaura, y la base queda como estaba
{
  const { sessions, ...sinUnaTabla } = backup.tables;
  const casos = [
    ['de una versión vieja', { ...backup, schemaVersion: 5 }, /versión vieja/],
    ['de una versión más nueva', { ...backup, schemaVersion: db.verno + 1 }, /más nueva/],
    ['que no dice de qué versión es', { ...backup, schemaVersion: undefined }, /no dice con qué versión/],
    ['sin tablas', { ...backup, tables: {} }, /incompleto/],
    ['con una tabla de menos', { ...backup, tables: sinUnaTabla }, /incompleto/],
    ['con una tabla que no es una lista', { ...backup, tables: { ...backup.tables, controlRuns: 'x' } }, /incompleto/],
  ];
  for (const [nombre, malo, motivo] of casos) {
    const i = await inspectDbBackup(malo);
    assert(`un respaldo ${nombre} no se ofrece para restaurar, y dice por qué`, i.restorable === false && motivo.test(i.reason));
    const err = await importDbBackup(malo).catch(e => e);
    assert(`…y no se restaura (${nombre})`, err instanceof Error && (await getClients()).length === 1 && (await getControlRuns(clientCode)).length === 2);
  }
  const repetida = { ...backup, tables: { ...backup.tables, clients: [backup.tables.clients[0], backup.tables.clients[0]] } };
  const err = await importDbBackup(repetida).catch(e => e);
  assert('si falla a mitad de camino, queda todo como estaba', err instanceof Error && (await getControlRuns(clientCode)).length === 2);
}

// La contraseña de admin es de cada navegador
{
  await setConfig(ADMIN_PASSWORD_CONFIG_KEY, 'huella-de-otro');
  await setConfig('otra', 1);
  const conClave = await exportDbBackup();
  assert('el respaldo no lleva la contraseña de admin, y sí el resto de la configuración',
    !JSON.stringify(conClave).includes('huella-de-otro') && conClave.tables.appConfig.some(r => r.key === 'otra'));

  const deAntes = { ...conClave, tables: { ...conClave.tables, appConfig: [...conClave.tables.appConfig, { key: ADMIN_PASSWORD_CONFIG_KEY, value: 'huella-de-otro' }] } };
  await setConfig(ADMIN_PASSWORD_CONFIG_KEY, 'huella-propia');
  await importDbBackup(deAntes);
  assert('al restaurar queda la contraseña propia', (await getConfig(ADMIN_PASSWORD_CONFIG_KEY)) === 'huella-propia');
  await db.appConfig.delete(ADMIN_PASSWORD_CONFIG_KEY);
  await importDbBackup(deAntes);
  assert('…y si no había una propia, no entra la del archivo', (await getConfig(ADMIN_PASSWORD_CONFIG_KEY)) === null);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
