// filasPorTitulo.test.js — Un espacio de más en el título de una columna no puede dejar el importe sin leer
// (LEC-4): la pantalla muestra el título recortado y el lector tiene que encontrar la misma columna.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/filasPorTitulo.test.js
//
// Datos 100% inventados.

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod.utils ? XLSXmod : XLSXmod.default;
globalThis.document = { addEventListener: () => {} };

const { parseBrutos }          = await import('./js/parsers/brutosParser.js');
const { parseGsPers }          = await import('./js/parsers/gsPersParser.js');
const { parseNr }              = await import('./js/parsers/nrParser.js');
const { parseCatEmpleados }    = await import('./js/parsers/catEmpleados.js');
const { parseTabuladoControl } = await import('./js/parsers/tabuladoControl.js');

let ok = 0, fail = 0;
function assert(desc, val, extra) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, extra ?? ''); fail++; }
}
const libro = (filas) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), 'Hoja1');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
};
const errorDe = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };

const casos = [
  ['Brutos',   parseBrutos,          'LEGAJO',   { legajoColumn: 'LEGAJO', salBaseColumn: 'IMPORTE' }],
  ['GS Pers',  parseGsPers,          'LEGAJO',   { legajoColumn: 'LEGAJO', gtosPersonalesColumn: 'IMPORTE' }],
  ['NR',       parseNr,              'LEGAJO',   { legajoColumn: 'LEGAJO', asigPasColumn: 'IMPORTE' }],
  ['CAT',      parseCatEmpleados,    'ID_EMP',   { idEmpColumn: 'ID_EMP', fBajaColumn: 'F. BAJA', puestoColumn: 'IMPORTE' }],
  ['Tabulado', parseTabuladoControl, 'EMPLEADO', { empleadoColumn: 'EMPLEADO' }],
];
for (const [nombre, parse, id, mapping] of casos) {
  const { parsedRows, parseMetadata } = parse(libro([[`${id} `, ' IMPORTE', 'F. BAJA'], [1, 1000, null], [2, 2000, null]]), mapping);
  assert(`${nombre}: con espacios en los títulos se leen el legajo y el importe`,
    parsedRows.length === 2 && parsedRows[1][id] === 2 && parsedRows[1].IMPORTE === 2000, JSON.stringify(parsedRows));
  assert(`${nombre}: sin títulos repetidos no hay aviso, y las columnas quedan en su orden`,
    !parseMetadata.warnings && Object.keys(parsedRows[0]).join() === `${id},IMPORTE,F. BAJA`);

  const sinLegajos = errorDe(() => parse(libro([[id, 'IMPORTE', 'F. BAJA'], [null, 1000, null]]), mapping));
  assert(`${nombre}: si ninguna fila trae legajo corta y dice qué columna revisar`,
    sinLegajos.includes(`«${id}»`), sinLegajos);
}

// ── El formato de la columna de legajo ───────────────────────────────────────
// Los ceros de adelante son parte del legajo; el separador de miles y los decimales, no.
{
  const conFormato = (id, z) => {
    const ws = XLSX.utils.aoa_to_sheet([[id, 'F. BAJA'], [1234, null], [870, null]]);
    ws.A2.z = z; ws.A3.z = z;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Hoja1');
    return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  };
  for (const [nombre, parse, id, mapping] of casos) {
    const ids = z => parse(conFormato(id, z), mapping).parsedRows.map(r => String(r[id])).join();
    assert(`${nombre}: con separador de miles o decimales el legajo es el número`,
      ids('#,##0') === '1234,870' && ids('0.00') === '1234,870', `${ids('#,##0')} / ${ids('0.00')}`);
    assert(`${nombre}: con formato de cuatro dígitos conserva el cero de adelante`, ids('0000') === '1234,0870', ids('0000'));
  }
}

// ── Los dos lados del cruce leen igual el legajo con ceros ───────────────────
// Con la clave «Tal cual viene en el archivo», 0870 y 870 son dos empleados: si un solo lado conserva el
// cero, no coincide nadie.
{
  const { makeLegajoKey } = await import('./js/utils/legajo.js');
  const hoja = (filas, celda, z) => {
    const ws = XLSX.utils.aoa_to_sheet(filas);
    ws[celda].z = z;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Hoja1');
    return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  };
  const tab = parseTabuladoControl(hoja([['EMPLEADO', 'X'], [870, 1]], 'A2', '0000'), { empleadoColumn: 'EMPLEADO' }).parsedRows[0].EMPLEADO;
  const pre = parseTabuladoControl(hoja([['EA: Banfield | Periodo: 11/2026', null], ['TOTAL GENERAL', 1], ['Legajo', 'X'], [870, 1]], 'A4', '0000'),
    { empleadoColumn: 'Legajo' }).parsedRows[0].Legajo;
  assert('el Tabulado con renglones arriba de los títulos también conserva el cero', pre === '0870', JSON.stringify(pre));
  for (const [nombre, parse, id, mapping] of casos.slice(0, 3)) {
    const rep = parse(hoja([[id, 'IMPORTE'], [870, 1]], 'A2', '0000'), mapping).parsedRows[0][id];
    assert(`${nombre}: 0870 coincide con el Tabulado con cualquiera de las dos claves`,
      ['trim', 'sin_ceros'].every(m => makeLegajoKey(m)(rep) === makeLegajoKey(m)(tab)), `${rep} / ${tab}`);
    const adorno = parse(hoja([[id, 'IMPORTE'], [870, 1]], 'A2', '"L-"0'), mapping).parsedRows[0][id];
    assert(`${nombre}: un adorno del formato que no son ceros no se toma como parte del legajo`, adorno === 870, adorno);
  }
}

// ── Dos títulos que quedan iguales al recortar ───────────────────────────────
{
  const dos = libro([['LEGAJO', 'SAL_BASE ', 'SAL_BASE'], [1, 111, 222]]);
  const e = errorDe(() => parseBrutos(dos, { legajoColumn: 'LEGAJO', salBaseColumn: 'SAL_BASE' }));
  assert('si la repetida es una columna que se usa, corta en vez de elegir una', /más de una columna «SAL_BASE»/.test(e), e);

  const { parsedRows, parseMetadata } = parseTabuladoControl(
    libro([['EMPLEADO', '1003-SUELDO ', '1003-SUELDO'], [1, 111, 222]]), { empleadoColumn: 'EMPLEADO' });
  assert('en el Tabulado quedan las dos, la exacta con el nombre y la otra numerada',
    parsedRows[0]['1003-SUELDO'] === 222 && parsedRows[0]['1003-SUELDO__2'] === 111, JSON.stringify(parsedRows));
  assert('…y lo avisa', parseMetadata.warnings?.length === 1);
}

// ── El legajo con ceros adelante no se pierde por el espacio del título ──────
{
  const hoja = XLSX.utils.aoa_to_sheet([['EMPLEADO ', 'X'], [870, 1]]);
  hoja.A2.z = '0000';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hoja, 'Hoja1');
  const { parsedRows } = parseTabuladoControl(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { empleadoColumn: 'EMPLEADO' });
  assert('0870 sigue siendo 0870', parsedRows[0].EMPLEADO === '0870', JSON.stringify(parsedRows));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
