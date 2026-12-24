// runWarnings.test.js — Los avisos de la corrida (aditivo 2 del rediseño)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/runWarnings.test.js
//
// Dos cosas que sólo se ven cuando ya es tarde, y por eso están acá como
// assert:
//
//   1. Qué frase queda registrada de cada aviso de "avisa, no traba" (D-036):
//      el que revisa la corrida un mes después lee esto y nada más.
//   2. Que el campo `warnings` del run sea **aditivo de verdad**: una corrida
//      creada como siempre (sin pasar avisos) tiene que seguir guardándose, y
//      una vieja —sin el campo— tiene que seguir leyéndose.

// El aviso de columna sale del tipo declarado en js/exports/contracts.js, que
// arrastra los controles y con ellos módulos de UI que se enganchan al
// `document` al cargar — mismo stub que tests/exportContracts.test.js.
globalThis.document = { addEventListener: () => {} };

import 'fake-indexeddb/auto';
import Dexie from 'dexie';

globalThis.Dexie = Dexie;

const { collectRunWarnings, columnWarningsOf } = await import('./js/ui/runWarnings.js');
const { createControlRun, getControlRun, getControlRuns, createClient, getClient, db } = await import('./js/db.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// ── Qué avisos se registran ──────────────────────────────────────────────────

// Un Tabulado donde la columna elegida para SUELDO trae texto, no importes.
const tabRows = [
  { 'ID_EMPLEADO': '1', '1003-SUELDO': 'MENSUAL', 'APELLIDO_NOMBRE': 'Sanguinetti' },
  { 'ID_EMPLEADO': '2', '1003-SUELDO': 'JORNAL',  'APELLIDO_NOMBRE': 'Falcioni' },
];

const avisosColumna = columnWarningsOf([
  { fileType: 'tab_control', parsedRows: tabRows, mapping: { tabSalBaseColumn: '1003-SUELDO' } },
]);
assert('la columna con texto donde van importes sale como aviso', avisosColumna.length === 1);
assert('el aviso dice de qué columna habla', avisosColumna[0]?.columna === '1003-SUELDO');

// Los conceptos de Variaciones se eligen en su propio panel: no están en el mapeo del archivo, y sin esto un "S/D" se
// tomaba como "no lo cobró" sin que nadie lo dijera (D-143).
{
  const { runWarningSources } = await import('./js/ui/controlsWizard.js');
  const PREMIO = '2519 - Premio Productividad';
  const tab = (importe) => {
    const conImporte = { Legajo: '1', [PREMIO]: 1000 }, otra = { Legajo: '2', [PREMIO]: importe };
    Object.defineProperty(otra, '__rowNum__', { value: 6 });
    return { fileName: 'tabulado.xlsx', mapping: { empleadoColumn: 'Legajo' }, parsedRows: [conImporte, otra] };
  };
  const avisos = (anterior, actual, selectedControls = ['variaciones_conceptos']) => collectRunWarnings(runWarningSources({
    selectedControls, tab: tab(actual), controlFiles: { variaciones_conceptos: { tab_prev: tab(anterior) } },
    variacionesMap: { anterior: { 2519: PREMIO }, actual: { 2519: PREMIO } },
  }));
  const enElActual = avisos(500, 'S/D');
  assert('un concepto de Variaciones con un importe ilegible se avisa, con la columna y la fila',
    enElActual.length === 1 && enElActual[0].includes(`«${PREMIO}»`) && /1 importe no se puede leer \(fila 7 «S\/D»\)/.test(enElActual[0]));
  assert('…y el del otro archivo dice que es el del período anterior',
    /Tabulado del período anterior/.test(avisos('S/D', 500)[0]) && avisos('S/D', 'S/D').length === 2);
  assert('con todos los importes legibles no dice nada', avisos(500, 600).length === 0);
  assert('si Variaciones no está elegido, tampoco', avisos(500, 'S/D', []).length === 0);
}

const conSigla = collectRunWarnings([
  { fileType: 'brutos', fileName: 'listado_final.xlsx', siglaMismatch: true },
]);
assert('el archivo con sigla que no coincide queda registrado', conSigla.length === 1);
assert('el aviso de sigla nombra el tipo de archivo y dice que se usó igual',
  /sigla del nombre no coincide/.test(conSigla[0]) && /criterio/.test(conSigla[0]));

const completo = collectRunWarnings([
  { fileType: 'brutos', fileName: 'listado_final.xlsx', siglaMismatch: true },
  { fileType: 'tab_control', parsedRows: tabRows, mapping: { tabSalBaseColumn: '1003-SUELDO' } },
]);
assert('los dos tipos de aviso conviven, el del archivo primero', completo.length === 2
  && /sigla/.test(completo[0]) && /1003-SUELDO/.test(completo[1]));

// El Tabulado entra dos veces (el archivo y las columnas del Paso 2, que viajan
// aparte en tabExtraConfig): el mismo aviso no se cuenta dos veces.
const duplicado = collectRunWarnings([
  { fileType: 'tab_control', parsedRows: tabRows, mapping: { tabSalBaseColumn: '1003-SUELDO' } },
  { fileType: 'tab_control', parsedRows: tabRows, mapping: { tabSalBaseColumn: '1003-SUELDO' } },
]);
assert('un aviso repetido se dice una sola vez', duplicado.length === 1);

assert('sin nada raro no hay avisos que inventar', collectRunWarnings([
  { fileType: 'tab_control', fileName: 'TAB.xlsx', siglaMismatch: false, parsedRows: tabRows, mapping: { apellidoNombreColumn: 'APELLIDO_NOMBRE' } },
]).length === 0);
assert('sin archivos no rompe', collectRunWarnings(undefined).length === 0);

// Lo que avisó el lector del archivo (varias hojas, celdas con error) queda con la corrida.
const delLector = collectRunWarnings([{ fileType: 'tab_control', fileName: 'TAB.xlsx', readerWarnings: ['El archivo trae varias hojas'] }]);
assert('lo que avisó el lector viaja con la corrida, con el nombre del archivo',
  delLector.length === 1 && /^Tabulado.*: El archivo trae varias hojas/.test(delLector[0]));

// Un importe suelto que no se puede leer: la columna es la correcta, pero esa celda quedó sin dato.
const conIlegibles = [100, 200, 'S/D', null, '-', '1.234,56-', '12-B'].map((v, i) => ({ ID_EMPLEADO: String(i + 1), '1003-SUELDO': v }));
const ilegibles = collectRunWarnings([{ fileType: 'tab_control', parsedRows: conIlegibles, mapping: { tabSalBaseColumn: '1003-SUELDO' } }]);
assert('los importes ilegibles se cuentan y se muestran; lo vacío y el menos al final no son ilegibles',
  ilegibles.length === 1 && /1003-SUELDO/.test(ilegibles[0]) && /2 importes no se pueden leer/.test(ilegibles[0])
  && ilegibles[0].includes('«S/D»') && ilegibles[0].includes('«12-B»') && /sin dato/.test(ilegibles[0]));

// Una columna declarada ausente (⊘) o una clave que no es columna no son avisos.
assert('una clave de mapeo que no es una columna del archivo no genera aviso',
  columnWarningsOf([{ fileType: 'tab_control', parsedRows: tabRows, mapping: { period: '2026-08' } }]).length === 0);

// ── El campo `warnings` del run ──────────────────────────────────────────────

const clientCode = (await getClient(await createClient('Cliente Demo', 'CUIT 20-12345678-9'))).code;

const runConAvisos = await createControlRun(clientCode, '2026-08', ['brutos'], '', completo);
assert('el run guarda los avisos con los que se corrió',
  (await getControlRun(runConAvisos)).warnings?.length === 2);

const runSinAvisos = await createControlRun(clientCode, '2026-07', ['brutos'], 'sin avisos');
assert('crear un run como siempre (sin pasar avisos) sigue funcionando',
  Array.isArray((await getControlRun(runSinAvisos)).warnings)
  && (await getControlRun(runSinAvisos)).warnings.length === 0);

const runBasura = await createControlRun(clientCode, '2026-05', ['brutos'], '', ['   ', null, 'un aviso']);
assert('no se guardan avisos vacíos ni basura', (await getControlRun(runBasura)).warnings.length === 1);

// Un run guardado ANTES de que el campo existiera: la pantalla lo lee como
// "sin avisos", no se rompe.
const idViejo = await db.controlRuns.add({
  clientCode, period: '2026-04', selectedControls: ['brutos'], notes: '',
  isDefinitive: false, createdAt: '2026-04-30T10:00:00.000Z', updatedAt: '2026-04-30T10:00:00.000Z',
});
const viejo = await getControlRun(idViejo);
assert('un run viejo no tiene el campo y se sigue leyendo', viejo.warnings === undefined);
assert('un run viejo se muestra como "sin avisos"', (viejo.warnings || []).length === 0);
assert('los runs del cliente se listan igual que antes', (await getControlRuns(clientCode)).length === 4);

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
