// contaMerge.test.js — Tests unitarios de mergeContaFiles (carga múltiple de CONTA)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/contaMerge.test.js
//
// Nota: los fixtures se generan en memoria con datos inventados. Nunca incluir
// datos personales reales de empleados en estos tests.

import * as XLSX from './node_modules/xlsx/xlsx.mjs';
globalThis.XLSX = XLSX; // el parser usa el global XLSX (como en browser)

import { parseConta, mergeContaFiles, centerNameColumn } from './js/parsers/contaExcel.js';

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

const HEADERS = ['ID_EMPLEADO', 'NOMBRE', 'APELLIDO_1', 'ID_CONCEPTO', 'NOMBRE_LARGO',
  'CUENTA_CONTAB', 'ID_CONTA', 'ID_CENTRO_COSTO', 'CC_NOMBRE', 'DEBE', 'HABER', 'N_CUENTA_CONTABLE'];

function buildConta(rows) {
  const ws = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'CONTA');
  const ab = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return parseConta(ab);
}

// ── Dos archivos de meses distintos (mismo empleado/concepto/importe, ID_CONTA
// distinto — así viene realmente de M4, cada corrida contable tiene su propio
// ID_CONTA) no deberían marcarse como duplicados entre sí ────────────────────

{
  const abril = buildConta([
    [1001, 'MARÍA', 'GÓMEZ', '8001', 'SUELDO BASE', '9990001', 'A-04-1', '10', 'CENTRO UNO', 1000, 0, 'REMUNERACIONES'],
  ]);
  const mayo = buildConta([
    [1001, 'MARÍA', 'GÓMEZ', '8001', 'SUELDO BASE', '9990001', 'A-05-1', '10', 'CENTRO UNO', 1000, 0, 'REMUNERACIONES'],
  ]);

  const merged = mergeContaFiles([
    { fileName: 'CONTA 04-2026.xlsx', parsedRows: abril.parsedRows, parseMetadata: abril.parseMetadata },
    { fileName: 'CONTA 05-2026.xlsx', parsedRows: mayo.parsedRows,  parseMetadata: mayo.parseMetadata },
  ]);

  assert('dos meses: filas concatenadas (2)', merged.parsedRows.length === 2);
  assert('dos meses: totalRows combinado (2)', merged.parseMetadata.totalRows === 2);
  assert('dos meses: NO se marcan como duplicados (ID_CONTA distinto)', merged.parseMetadata.duplicates.length === 0);
  assert('dos meses: metadata por archivo (2 entradas)', merged.parseMetadata.files.length === 2);
}

// ── El mismo archivo subido dos veces por error: todas las filas del segundo
// archivo deben marcarse como duplicadas ─────────────────────────────────────

{
  const abril = buildConta([
    [1001, 'MARÍA', 'GÓMEZ', '8001', 'SUELDO BASE', '9990001', 'A-04-1', '10', 'CENTRO UNO', 1000, 0, 'REMUNERACIONES'],
    [1002, 'JAVIER',  'SANGUINETTI', '8002', 'PROV CARGAS', '9990005', 'A-04-2', '10', 'CENTRO UNO',  200, 50, 'PROVISIONES'],
  ]);
  const abrilDeNuevo = buildConta([
    [1001, 'MARÍA', 'GÓMEZ', '8001', 'SUELDO BASE', '9990001', 'A-04-1', '10', 'CENTRO UNO', 1000, 0, 'REMUNERACIONES'],
    [1002, 'JAVIER',  'SANGUINETTI', '8002', 'PROV CARGAS', '9990005', 'A-04-2', '10', 'CENTRO UNO',  200, 50, 'PROVISIONES'],
  ]);

  const merged = mergeContaFiles([
    { fileName: 'CONTA 04-2026.xlsx',      parsedRows: abril.parsedRows,        parseMetadata: abril.parseMetadata },
    { fileName: 'CONTA 04-2026 (1).xlsx',  parsedRows: abrilDeNuevo.parsedRows, parseMetadata: abrilDeNuevo.parseMetadata },
  ]);

  assert('archivo duplicado: filas concatenadas igual (4, aunque repetidas)', merged.parsedRows.length === 4);
  assert('archivo duplicado: se marca UN archivo con duplicados', merged.parseMetadata.duplicates.length === 1);
  assert(
    'archivo duplicado: el marcado es el segundo, con sus 2 filas',
    merged.parseMetadata.duplicates[0].fileName === 'CONTA 04-2026 (1).xlsx'
      && merged.parseMetadata.duplicates[0].count === 2
  );
}

// ── El mismo archivo elegido dos veces, con el mismo nombre ──────────────────

{
  const fila = [1001, 'MARÍA', 'GÓMEZ', '8001', 'SUELDO BASE', '9990001', 'A-04-1', '10', 'CENTRO UNO', 1000, 0, 'REMUNERACIONES'];
  const { parsedRows, parseMetadata } = buildConta([fila]);
  const entry = { fileName: 'CONTA 04-2026.xlsx', parsedRows, parseMetadata: { ...parseMetadata, warnings: ['Aviso del lector'] } };
  const { duplicates, warnings } = mergeContaFiles([entry, { ...entry }]).parseMetadata;
  assert('mismo archivo y mismo nombre: también se marca', duplicates.length === 1 && duplicates[0].count === 1);
  assert('lo que avisó el lector de cada archivo no se pierde al juntarlos', warnings.join() === 'CONTA 04-2026.xlsx: Aviso del lector,CONTA 04-2026.xlsx: Aviso del lector');
}

// ── Repeticiones DENTRO del mismo archivo no cuentan como duplicado cruzado ──

{
  const conFilaRepetida = buildConta([
    [1001, 'MARÍA', 'GÓMEZ', '8001', 'SUELDO BASE', '9990001', 'A-04-1', '10', 'CENTRO UNO', 1000, 0, 'REMUNERACIONES'],
    [1001, 'MARÍA', 'GÓMEZ', '8001', 'SUELDO BASE', '9990001', 'A-04-1', '10', 'CENTRO UNO', 1000, 0, 'REMUNERACIONES'],
  ]);
  const merged = mergeContaFiles([
    { fileName: 'CONTA 04-2026.xlsx', parsedRows: conFilaRepetida.parsedRows, parseMetadata: conFilaRepetida.parseMetadata },
  ]);
  assert('un solo archivo con filas repetidas dentro de sí mismo: sin duplicados cruzados', merged.parseMetadata.duplicates.length === 0);
  assert('un solo archivo: filas conservadas tal cual (2)', merged.parsedRows.length === 2);
}

// ── descartadasSinCC se suma entre archivos ──────────────────────────────────

{
  const conDescarte1 = buildConta([
    [1001, 'MARÍA', 'GÓMEZ', '8001', 'SUELDO BASE', '9990001', 'A-04-1', '10', 'CENTRO UNO', 1000, 0, 'REMUNERACIONES'],
    [1003, 'JESUS',   'DATOLO',  '8001', 'SUELDO BASE', '9990001', 'A-04-3', '',   'Null',      500, 0, 'REMUNERACIONES'],
  ]);
  const conDescarte2 = buildConta([
    [1002, 'JAVIER', 'SANGUINETTI', '8001', 'SUELDO BASE', '9990001', 'A-05-1', '', 'null', 700, 0, 'REMUNERACIONES'],
  ]);
  const merged = mergeContaFiles([
    { fileName: 'CONTA 04-2026.xlsx', parsedRows: conDescarte1.parsedRows, parseMetadata: conDescarte1.parseMetadata },
    { fileName: 'CONTA 05-2026.xlsx', parsedRows: conDescarte2.parsedRows, parseMetadata: conDescarte2.parseMetadata },
  ]);
  assert('descartadasSinCC combinado (1 + 1 = 2)', merged.parseMetadata.descartadasSinCC === 2);
  assert('una sola fila con CC (1 + 0 = 1), y es la que se cuenta',
    merged.parsedRows.filter(r => !r.sin_cc).length === 1 && merged.parseMetadata.totalRows === 1);
  const sinCC = merged.parsedRows.filter(r => r.sin_cc);
  assert('las filas sin CC llegan sumadas por cuenta y concepto, sin legajo ni nombre (500 y 700)',
    sinCC.map(r => r.debe).join() === '500,700' && sinCC.every(r => r.filas === 1 && !('id_empleado' in r) && !('apellido_1' in r)));
}

// ── Importes en texto, y los que no se pueden leer ───────────────────────────
{
  const fila = (legajo, cc, debe, haber = null, concepto = '1003') =>
    [legajo, 'JAVIER', 'SANGUINETTI', concepto, 'SUELDO', '5208001', '', '10', cc, debe, haber, 'REMUNERACIONES'];
  const { parsedRows, parseMetadata } = buildConta([
    fila('1', 'Sistemas', '1.234,56'), fila('2', 'Sistemas', null, '500,00'), fila('3', 'Sistemas', 10),
    fila('4', 'Sistemas', 'S/D'), fila('5', null, 'a confirmar', null, '6097'),
  ]);
  assert('un importe escrito como texto argentino vale lo que dice', parsedRows[0].debe === 1234.56 && parsedRows[1].haber === 500);
  assert('la celda vacía del otro lado es 0, sin marca', parsedRows[0].haber === 0 && !('unreadable' in parsedRows[0]));
  assert('el que no se puede leer queda sin dato y con su celda, nunca en 0',
    parsedRows[3].debe === null && parsedRows[3].unreadable[0].ref === 'J5' && parsedRows[3].unreadable[0].value === 'S/D');
  assert('también en las filas sin centro, que llegan sumadas',
    parsedRows[4].sin_cc && parsedRows[4].unreadable[0].ref === 'J6');
  assert('el aviso dice cuántos y en qué celdas, sin nombrar a nadie',
    /2 importes que no se pueden leer \(celdas J5 «S\/D», J6 «a confirmar»\)/.test(parseMetadata.warnings[0])
    && !/SANGUINETTI/.test(parseMetadata.warnings[0]));

  const entrada = fileName => ({ fileName, parsedRows, parseMetadata });
  const m = mergeContaFiles([entrada('CONTA A.xlsx'), entrada('CONTA B.xlsx')]);
  const celdas = m.parsedRows.flatMap(r => r.unreadable || []);
  assert('con dos archivos, cada celda dice de cuál es', celdas.filter(c => c.file === 'CONTA A.xlsx').length === 2
    && celdas.filter(c => c.file === 'CONTA B.xlsx').length === 2 && m.parseMetadata.warnings.length === 2);

  // Una celda con error de Excel: `sheet_to_json` la entrega vacía.
  const ws = XLSX.utils.aoa_to_sheet([HEADERS, fila('1', 'Sistemas', 100)]);
  ws.J2 = { t: 'e', v: 0x2A, w: '#N/A' };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'CONTA');
  const conError = parseConta(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })).parsedRows[0];
  assert('un #N/A no se lee como vacío', conError.debe === null && conError.unreadable[0].value === '#N/A');
}

// ── Sin la columna de cuenta o la de centro no se sigue ──────────────────────
for (const columna of ['CUENTA_CONTAB', 'ID_CENTRO_COSTO']) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([HEADERS.map(h => (h === columna ? 'OTRA' : h)), HEADERS.map(() => 'x')]), 'CONTA');
  let error = '';
  try { parseConta(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })); } catch (e) { error = e.message; }
  assert(`sin ${columna} corta y la nombra`, error.includes(`Faltan columnas obligatorias en CONTA: ${columna}`));
}

// ── El centro titulado NOMBRE, y la hoja del asiento que trae el archivo real ──
{
  const fila = ['1', 'JAVIER', 'SANGUINETTI', '1000', 'Sueldo', '6010101', '1-2-3', '1-1-10', 'Sistemas', 100, null, 'Sueldos'];
  const leer = (titulos, otras = [], f = fila) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([titulos, f]), 'Contabilidad desglosada');
    for (const [nombre, filas] of otras) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), nombre);
    return parseConta(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
  };
  const conNombre = leer(HEADERS.map(h => (h === 'CC_NOMBRE' ? 'NOMBRE' : h))).parsedRows[0];
  assert('el nombre del centro se lee aunque la columna se llame NOMBRE, sin confundirlo con el del empleado',
    conNombre.cc_nombre === 'Sistemas' && conNombre.nombre === 'JAVIER');
  let error = '';
  try { leer(HEADERS.map(h => (h === 'CC_NOMBRE' ? 'OTRA' : h))); } catch (e) { error = e.message; }
  assert('con el NOMBRE del empleado solo, falta el del centro', error.includes('Faltan columnas obligatorias en CONTA: CC_NOMBRE'));
  assert('CC_NOMBRE manda aunque haya un NOMBRE a la derecha del centro',
    centerNameColumn(['CC_NOMBRE', 'ID_CENTRO_COSTO', 'NOMBRE']) === 0);
  assert('un NOMBRE suelto a la derecha, sin otro a la izquierda ni pegado al centro, no se toma',
    centerNameColumn(['ID_CENTRO_COSTO', 'DEBE', 'NOMBRE']) === -1 && centerNameColumn(['NOMBRE', 'ID_CENTRO_COSTO', 'DEBE', 'NOMBRE']) === 3);

  const asiento = ['Asiento 11-2026', [[], [], ['Valores'], ['CUENTA_CONTAB', 'N_CUENTA_CONTABLE', 'ID_CONTA', 'Suma de DEBE', 'Suma de HABER'],
    ['6010101', 'Sueldos', '1-2-3', 100, 0]]];
  assert('la hoja del asiento no es "otra hoja con datos"', !leer(HEADERS, [asiento]).parseMetadata.warnings);
  const avisos = leer(HEADERS, [asiento, ['Contabilidad 10-2026', [HEADERS, fila]]]).parseMetadata.warnings?.join() || '';
  assert('otra hoja con la forma de la contabilidad sí se avisa, y se nombra sólo ésa',
    /No se leyó: «Contabilidad 10-2026»/.test(avisos) && !avisos.includes('Asiento'));

  const conAsientoAdelante = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(conAsientoAdelante, XLSX.utils.aoa_to_sheet(asiento[1]), 'Hoja1');
  XLSX.utils.book_append_sheet(conAsientoAdelante, XLSX.utils.aoa_to_sheet([HEADERS, fila]), 'Contabilidad desglosada');
  const segunda = parseConta(XLSX.write(conAsientoAdelante, { bookType: 'xlsx', type: 'array' }));
  assert('con el asiento en la primera hoja, lee la desglosada de la segunda y no avisa nada',
    segunda.parsedRows.length === 1 && segunda.parsedRows[0].debe === 100 && !segunda.parseMetadata.warnings);
  const conOculta = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(conOculta, XLSX.utils.aoa_to_sheet([HEADERS, fila.map(v => (v === 100 ? 7 : v))]), 'Vieja');
  XLSX.utils.book_append_sheet(conOculta, XLSX.utils.aoa_to_sheet([HEADERS, fila]), 'Actual');
  XLSX.utils.book_set_sheet_visibility(conOculta, 0, 1);
  assert('entre una hoja oculta y una a la vista, lee la que se ve',
    parseConta(XLSX.write(conOculta, { bookType: 'xlsx', type: 'array' })).parsedRows[0].debe === 100);
}

// ── Resultado ─────────────────────────────────────────────────────────────────

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
