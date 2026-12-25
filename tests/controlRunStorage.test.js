// controlRunStorage.test.js — Una corrida se guarda entera o no se guarda.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/controlRunStorage.test.js
//
// Una corrida a medias se lee como completa (y puede salir en verde), y una vacía
// tapa el rojo de la anterior. Acá se corta el guardado a propósito, como cuando
// el navegador se queda sin espacio, y se mira que no quede nada.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document ??= { addEventListener: () => {} };

let ok = 0, fail = 0;
function assert(desc, val, detail) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detail === undefined ? '' : JSON.stringify(detail)); fail++; }
}
const rejects = async (fn) => { try { await fn(); return null; } catch (err) { return err; } };

const db = await import('./js/db.js');
const { saveRunSession, getRunSession, dropRunSessionTab } = await import('./js/ui/runSession.js');

const clientId = await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
const counts = async () => [
  await db.db.controlRuns.count(), await db.db.controlRunFiles.count(), await db.db.controlRunResults.count(),
].join('/');

const file = (fileType) => ({ fileType, fileName: `${fileType}.xlsx`, parsedRows: [{ Legajo: '1', Nombre: 'SANGUINETTI JAVIER' }], parseMetadata: {}, mapping: {} });
const corrida = (extra = {}) => ({
  clientCode: 'BANFIELD', period: '2026-11', selectedControls: ['brutos', 'gs_pers'], notes: 'nota', warnings: ['un aviso'],
  diffTolerance: 100, files: [file('tab_control'), file('brutos')],
  results: [{ controlId: 'brutos', results: { n: 1 } }, { controlId: 'gs_pers', results: { n: 2 } }], ...extra,
});

// ── Todo junto ───────────────────────────────────────────────────────────────

const runId = await db.saveCompleteControlRun(corrida());
const run = await db.getControlRun(runId);
assert('guarda la corrida con sus archivos y sus resultados', await counts() === '1/2/2', await counts());
assert('la corrida lleva los mismos datos de siempre',
  run.clientCode === 'BANFIELD' && run.period === '2026-11' && run.notes === 'nota' && run.warnings.length === 1
  && run.diffTolerance === 100 && run.isDefinitive === false && run.selectedControls.length === 2, run);

/** Hace que el guardado número `n` en `store` falle como cuando se llena el disco. */
async function conDiscoLleno(store, n, fn) {
  const proto = IDBObjectStore.prototype;
  const { add, put } = proto;
  let i = 0;
  const wrap = orig => function (...args) {
    if (this.name === store && ++i >= n) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return orig.apply(this, args);
  };
  proto.add = wrap(add); proto.put = wrap(put);
  try { return await fn(); } finally { proto.add = add; proto.put = put; }
}

for (const [store, n, cuando] of [['controlRunFiles', 1, 'los archivos'], ['controlRunResults', 2, 'el segundo resultado']]) {
  const err = await conDiscoLleno(store, n, () => rejects(() => db.saveCompleteControlRun(corrida())));
  assert(`sin espacio al guardar ${cuando}: avisa y no queda ni la corrida vacía ni una parte`,
    err !== null && await counts() === '1/2/2', { err: err?.name, counts: await counts() });
  assert(`sin espacio al guardar ${cuando}: el mensaje dice qué pasó y qué hacer, sin inglés`,
    /se quedó sin espacio/.test(db.saveErrorMessage(err)) && /respaldo/.test(db.saveErrorMessage(err))
    && /corridas viejas/.test(db.saveErrorMessage(err)) && !/quota|exceeded/i.test(db.saveErrorMessage(err)), db.saveErrorMessage(err));
}

// ── Dos archivos del mismo tipo ──────────────────────────────────────────────

{
  const { runFilesToSave } = await import('./js/ui/controlsWizard.js');
  const rend = (fileName, precio) => ({ fileType: 'rend_file', fileName, parsedRows: [{ CC: 'C1', PRECIO: precio }], parseMetadata: {}, mapping: { precioColumn: `P${precio}` } });
  const guardar = async (uno, dos) => {
    const files = runFilesToSave({ selectedControls: ['rend_vs_tabu', 'rend_vs_asiento'], controlFiles: { rend_vs_tabu: { rend: uno }, rend_vs_asiento: { rend: dos } }, client: {}, tab: null });
    const id = await db.saveCompleteControlRun(corrida({ files }));
    const vuelta = await db.getControlRunFiles(id);
    await db.deleteControlRun(id);
    return vuelta.map(x => [x.fileName, x.parsedRows[0].PRECIO, x.mapping.precioColumn].join(' ')).join(' | ');
  };
  const distintos = await guardar(rend('REND uno.xlsx', 1), rend('REND dos.xlsx', 2));
  assert('dos Rendimientos distintos quedan guardados los dos, cada uno con lo suyo', distintos === 'REND uno.xlsx 1 P1 | REND dos.xlsx 2 P2', distintos);
  const corregido = await guardar(rend('REND.xlsx', 1), rend('REND.xlsx', 2));
  assert('también si se llaman igual y traen otra cosa', corregido === 'REND.xlsx 1 P1 | REND.xlsx 2 P2', corregido);
  const elMismo = await guardar(rend('REND.xlsx', 1), rend('REND.xlsx', 1));
  assert('el mismo archivo leído por dos controles queda una sola vez', elMismo === 'REND.xlsx 1 P1', elMismo);
}

// ── Los resultados solos, de una vez ─────────────────────────────────────────

const vacia = await db.createControlRun('BANFIELD', '2026-10', ['brutos', 'gs_pers']);
const errBatch = await conDiscoLleno('controlRunResults', 2, () => rejects(() => db.saveControlRunResultsBatch(vacia, corrida().results)));
assert('saveControlRunResultsBatch: si falla el segundo tampoco queda el primero',
  errBatch !== null && (await db.getControlRunResults(vacia)).length === 0);
await db.saveControlRunResultsBatch(vacia, corrida().results);
await db.saveControlRunResultsBatch(vacia, [{ controlId: 'brutos', results: { n: 9 } }]);
const filas = await db.getControlRunResults(vacia);
assert('saveControlRunResultsBatch: guarda todos, y volver a guardar un control lo reemplaza',
  filas.length === 2 && filas.find(f => f.controlId === 'brutos').results.n === 9, filas);

// ── Qué empresas cubrió ──────────────────────────────────────────────────────

{
  const conEmpresas = await db.saveCompleteControlRun({ ...corrida(), empresas: [' B', 'A', 'B', ''] });
  const sinEmpresas = await db.saveCompleteControlRun({ ...corrida(), empresas: [] });
  const a = await db.getControlRun(conEmpresas), b = await db.getControlRun(sinEmpresas);
  assert('la corrida guarda las empresas que cubrió, sin repetir', JSON.stringify(a.empresas) === '["A","B"]', a.empresas);
  assert('sin empresas no se guarda el campo: vale para todo el cliente', !('empresas' in b), b);
  await db.deleteControlRun(conEmpresas); await db.deleteControlRun(sinEmpresas);
}

// ── Borrar una corrida ───────────────────────────────────────────────────────

await db.deleteControlRun(runId);
assert('deleteControlRun borra la corrida con sus archivos y resultados, y no toca las demás',
  await counts() === '1/0/2' && (await db.getControlRun(vacia)) !== undefined, await counts());
const errSinCorrida = await rejects(() => db.saveControlRunResultsBatch(runId, corrida().results));
assert('no guarda resultados de una corrida que se borró', /se borró/.test(db.saveErrorMessage(errSinCorrida)) && await counts() === '1/0/2');

// ── El cliente se borró desde otra pestaña ───────────────────────────────────

await db.deleteClient(clientId);
const errCliente = await rejects(() => db.saveCompleteControlRun(corrida()));
const errSuelta  = await rejects(() => db.createControlRun('BANFIELD', '2026-11', ['brutos']));
assert('sin el cliente no se guarda ninguna corrida', errCliente !== null && errSuelta !== null && await counts() === '0/0/0', await counts());
assert('y el mensaje dice que el cliente se borró', /se borró/.test(db.saveErrorMessage(errCliente)) && /no se guardó/.test(db.saveErrorMessage(errCliente)));
await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
assert('un cliente nuevo con el mismo nombre no hereda nada', (await db.getControlRuns('BANFIELD')).length === 0);

// ── Qué mensaje corresponde a cada falla ─────────────────────────────────────

assert('reconoce la falta de espacio aunque el motivo venga envuelto',
  db.isStorageFullError({ name: 'AbortError', message: 'Transaction aborted', inner: { name: 'QuotaExceededError' } }));
assert('una falla cualquiera no se confunde con falta de espacio ni muestra el texto técnico',
  !db.isStorageFullError(new TypeError('x is undefined')) && !/undefined/.test(db.saveErrorMessage(new TypeError('x is undefined'))));

// ── Almacenamiento persistente: se pide una vez y nunca frena ────────────────

let pedidos = 0;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { storage: {
  persisted: async () => false, persist: async () => { pedidos++; throw new Error('no'); },
} } });
await db.askPersistentStorage();
await db.askPersistentStorage();
assert('pide una sola vez que el navegador no borre la base, y si dice que no sigue igual', pedidos === 1, pedidos);

// ── La corrida en memoria recuerda su propio Tabulado ────────────────────────

const tab = { fileName: 'TAB_NOVIEMBRE.xlsx' };
saveRunSession({ clientId: 1, runId: 7, selectedControls: ['brutos'], tab, controlFiles: {}, period: '2026-11', notes: '' });
assert('volver a la configuración trae el Tabulado con que se corrió', getRunSession(1, 7).tab === tab);
dropRunSessionTab();
assert('cumplido el tiempo en memoria queda vacío, y lo demás sigue',
  getRunSession(1, 7).tab === null && getRunSession(1, 7).selectedControls.length === 1);

const columnas = { tabExtraConfig: { tabSalBaseColumn: '1003-SUELDO' }, tabReconocidasSolas: [], variacionesMap: null };
saveRunSession({ clientId: 1, runId: 8, selectedControls: ['brutos'], tab, controlFiles: {}, period: '2026-11', notes: '', columnas });
assert('y las columnas del Tabulado con que se corrió', getRunSession(1, 8).columnas === columnas);

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
