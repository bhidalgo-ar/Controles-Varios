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

// El archivo que baja el analista: se escribe y se lee por partes, y vuelve todo igual
{
  const { exportDbBackupFile, readBackupFile, saveCompleteControlRun, getControlRunResults, getControlRunFiles } = await import('./js/db.js');
  globalThis.document = { addEventListener: () => {} };
  globalThis.XLSX = await import('xlsx');
  const { parseExpNov } = await import('./js/parsers/expNovParser.js');
  const { DEFAULT_NOVEDADES_CONFIG, runNovedadesImportador, summarizeNovedadesImportador } = await import('./js/controls/novedadesImportador.js');
  const { isDeepStrictEqual } = await import('node:util');
  const { codificar, decodificar, escritorDeRespaldo, leerRespaldo } = await import('./js/utils/respaldo.js');

  // El Importador guarda sus importes en un Map y los legajos en un Set.
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([['Unidad Organizativa', '1132', 'PLANTA NORTE'], ['Legajo', 'Apellido y Nombres', '1000', '1100'],
    ['1', 'SANGUINETTI JAVIER', '1$500', 4], ['2', 'FALCIONI JULIO CESAR', '1$100,50', null]]), 'd  axFiles HidalgoExpNov_1132_2');
  const { parsedRows, parseMetadata } = parseExpNov(XLSX.write(libro, { type: 'array', bookType: 'xlsx' }));
  const novedades = runNovedadesImportador(parsedRows, [], { period: '2026-11', novedadesMeta: parseMetadata, novedadesConfig: DEFAULT_NOVEDADES_CONFIG() });
  const raros = {
    mapa: new Map([['1003', { importe: 1500.55, sin: undefined }], [7, new Map([['a', new Set([1, NaN])]])]]), lista: new Set(['1', '2']), vacio: new Map(),
    dia: new Date('2026-12-24T03:00:00Z'), nan: NaN, infinito: -Infinity, menosCero: -0, nada: undefined, nulo: null, cero: 0,
    arreglo: [undefined, null, 0, ''], $tipo: 'una columna que se llama así', texto: 'comillas " barra \\ llave } corchete ] ñ 😀 \u2028 \ud83d', '': 1,
  };
  const correr = (results) => saveCompleteControlRun({ clientCode, period: '2026-11', selectedControls: ['novedades_importador'],
    files: [{ fileType: 'tab_control', fileName: 'tab.xlsx', parsedRows: [{ LEGAJO: '1', ALTA: new Date('2020-03-01T00:00:00Z'), IMPORTE: undefined }], parseMetadata: raros, mapping: {} }],
    results: [{ controlId: 'novedades_importador', results }] });
  const idNov = await correr(novedades), idRaros = await correr(raros);
  await setConfig(ADMIN_PASSWORD_CONFIG_KEY, 'huella-propia');
  const antes = await exportDbBackup();

  const archivo = await exportDbBackupFile();
  const leido = await readBackupFile(archivo);
  const i = await inspectDbBackup(leido);
  assert('el archivo se puede restaurar y dice qué trae', i.restorable && i.clientCount === 1 && i.runCount === 4 && i.exportedAt === leido.exportedAt, i);
  await createClient('Uno que no va a quedar');
  await importDbBackup(leido);
  const despues = await exportDbBackup();
  assert('lo restaurado es igual a lo que había, campo por campo', isDeepStrictEqual(despues.tables, antes.tables));
  assert('…y queda la contraseña propia', (await getConfig(ADMIN_PASSWORD_CONFIG_KEY)) === 'huella-propia');
  assert('una columna sin valor sigue siendo «sin valor» y no desaparece', 'IMPORTE' in (await getControlRunFiles(idRaros))[0].parsedRows[0]);
  // Para node dos fechas inválidas son distintas entre sí: va aparte.
  assert('una fecha inválida vuelve como fecha inválida', Number.isNaN(decodificar(JSON.parse(JSON.stringify(codificar(new Date(NaN))))).getTime()));
  const vuelta = (await getControlRunResults(idNov))[0].results;
  assert('el Importador de Novedades vuelve con sus importes', vuelta.filas[0].valores instanceof Map && vuelta.filas[0].valores.size > 0
    && summarizeNovedadesImportador(vuelta).headline === summarizeNovedadesImportador(novedades).headline);

  const texto = await archivo.text();
  assert('es un JSON de punta a punta y no lleva la contraseña de admin', JSON.parse(texto).tables.controlRuns.length === 4 && !texto.includes('huella-propia'));

  // Un respaldo de antes: con sangría y sin marcas. Lo que parezca una marca es un dato.
  const deAntes = JSON.parse(JSON.stringify(backup));
  deAntes.tables.appConfig.push({ key: 'columna', value: { $tipo: 'Map', valor: [['a', 1]] } });
  await importDbBackup(await readBackupFile(new Blob([`\ufeff${JSON.stringify(deAntes, null, 2)}\n`])));
  assert('un respaldo de antes se restaura igual que siempre', isDeepStrictEqual((await exportDbBackup()).tables, deAntes.tables));

  for (const [nombre, malo] of [['cortado', texto.slice(0, -200)], ['cortado justo antes del final', texto.trimEnd().slice(0, -1)], ['con algo pegado al final', `${texto}x`], ['vacío', ''],
    ['que no es JSON', 'hola'], ['con una fila mal armada', texto.replace('"code"', 'code')], ['sin una coma', texto.replace(',"exportedAt"', '"exportedAt"')]]) {
    assert(`un archivo ${nombre} no se lee a medias`, await readBackupFile(new Blob([malo])).then(() => false, () => true));
  }
  const masNuevo = await readBackupFile(new Blob([texto.replace('"formato":2', '"formato":3')]));
  assert('uno de una versión más nueva se rechaza y dice por qué', /más nueva/.test((await inspectDbBackup(masNuevo)).reason));
  // Se rompe a mitad de la restauración: el archivo cambió después de mirarlo.
  const seCorta = { ...await readBackupFile(archivo), file: new Blob([texto.slice(0, -200)]) };
  assert('si falla al restaurar, queda todo como estaba', await importDbBackup(seCorta).then(() => false, () => true)
    && isDeepStrictEqual((await exportDbBackup()).tables, deAntes.tables));

  await setConfig('raro', /x/);
  assert('un dato que el archivo no sabe guardar frena el respaldo: no se baja con un hueco', await exportDbBackupFile().then(() => false, () => true));
  await db.appConfig.delete('raro');

  // El corte entre una parte y la otra cae en cualquier lado: en el medio de una letra con tilde, de una comilla o de un número.
  const w = escritorDeRespaldo({ kind: 'x' });
  w.tabla('t');
  const filas = Array.from({ length: 300 }, (_, k) => ({ k, texto: `${'ñ"\\😀'.repeat(k % 7)}\\`, n: k / 7, m: new Map([[k, [k]]]) }));
  filas.forEach(f => w.fila(f));
  const bytes = new Uint8Array(await w.terminar().arrayBuffer());
  const dePocos = { size: bytes.length, slice: (a) => new Blob([bytes.slice(a, a + 13)]) };
  const vistas = [];
  for await (const d of leerRespaldo(dePocos)) if ('fila' in d) vistas.push(d.fila);
  assert('no importa dónde se corte cada parte', isDeepStrictEqual(vistas, filas));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
