// lecturaComun.test.js — Cómo se lee un importe, una hoja y el mes de un archivo, en un solo lugar.
//
// Un importe que no se puede leer nunca vale 0 ni se adivina: queda sin dato. La tabla
// de casos es el contrato de `toNum()`, que usan todos los controles. Datos inventados.

import * as XLSXmod from 'xlsx';
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.XLSX = XLSXmod;
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {} };

const { toNum, isUnreadableAmount } = await import('./js/utils/currency.js');
const { errorCells, sheetsWithData, severalSheetsText } = await import('./js/parsers/leerHoja.js');
const { periodMismatch, periodMismatchText } = await import('./js/controls/otroMes.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else     { console.error('✗', desc); fail++; }
}
const eq = (desc, got, want) => assert(`${desc} → ${JSON.stringify(want)}${Object.is(got, want) ? '' : ` (dio ${JSON.stringify(got)})`}`, Object.is(got, want));

// ── 1. toNum(): la tabla ─────────────────────────────────────────────────────
const NB = '\u00a0';
const LEGIBLES = [
  // [celda, importe]
  [1234.56, 1234.56], [0, 0], [-5, -5],
  ['1.234,56', 1234.56], ['1234,56', 1234.56], ['0,00', 0], [',50', 0.5], ['1.234.567,89', 1234567.89],
  ['1,234.56', 1234.56], ['1,234,567.89', 1234567.89], ['1,234,567', 1234567],
  ['1234.56', 1234.56], ['1.5', 1.5], ['1,5', 1.5], ['1234', 1234], ['007', 7],
  // tres decimales con punto: son miles, salvo que adelante haya un cero solo
  ['1.234', 1234], ['980.000', 980000], ['12.345.678', 12345678], ['0.125', 0.125], ['-0.125', -0.125], ['1,234', 1.234],
  // negativos: adelante, atrás, después de la moneda, contables y con menos tipográfico
  ['-1.234,56', -1234.56], ['1.234,56-', -1234.56], ['1.234,56 -', -1234.56], ['- 1.234,56', -1234.56],
  ['$ -1.234,56', -1234.56], ['-$ 1.234,56', -1234.56], ['$ 1.234,56-', -1234.56],
  ['\u22121.234,56', -1234.56], ['\u20131.234,56', -1234.56],
  ['(1.234,56)', -1234.56], ['($ 1.234,56)', -1234.56], ['$ (1.234,56)', -1234.56], ['(-1.234,56)', -1234.56], ['+1.234,56', 1234.56],
  // sin centavos: el guion que sigue al punto o a la coma del final no es un menos
  ['500.-', 500], ['1.234,-', 1234], ['1.234.-', 1234], ['1,234.-', 1234], ['1.234.567.-', 1234567], ['$ 500.-', 500], ['500,--', 500], ['500.- $', 500], ['1.234,\u2013', 1234],
  ['-500.-', -500], ['(500.-)', -500], ['500-', -500], ['1.234-', -1234],
  // moneda, espacios y porcentaje
  ['$ 1.234', 1234], ['$1.234,56', 1234.56], ['ARS 1.234,56', 1234.56], ['U$S 1.234,56', 1234.56], ['1.234,56 USD', 1234.56],
  [`1${NB}234,56`, 1234.56], [`${NB}1.234,56${NB}`, 1234.56], ['1 234 567,89', 1234567.89], ['8,5%', 8.5], ['21 %', 21],
  // notación científica
  ['1,5E+06', 1500000], ['1.23E+11', 123000000000], ['5E-2', 0.05], ['-1,5E+03', -1500],
];
for (const [celda, importe] of LEGIBLES) {
  eq(`toNum(${JSON.stringify(celda)})`, toNum(celda), importe);
  if (isUnreadableAmount(celda)) assert(`isUnreadableAmount(${JSON.stringify(celda)}) tiene que ser false`, false);
}

// Sin dato: la celda está vacía o dice que no hay nada. No se avisa.
for (const celda of [null, undefined, '', '   ', NB, '-', ' - ', '--', '\u2013', 'Null', 'null']) {
  eq(`toNum(${JSON.stringify(celda)})`, toNum(celda), null);
  eq(`  …y no es ilegible: ${JSON.stringify(celda)}`, isUnreadableAmount(celda), false);
}

// Algo escrito que no es un importe: sin dato, y se avisa. Antes varios salían como un número inventado.
for (const celda of [
  'S/D', 'abc', '#N/A', '#N/D', '12-B', 'A12', 'Sector 12', '12 días', '1E5', '03-12-2026', '03/12/2026', '2026-12-03', '8:30',
  ['20', '12345678', '3'].join('-'), '20 345678', '1.234.56', '1,234,56', '12.34,56', '1.2.3', '.', ',', '$', '()', "1'234",
  true, false, new Date(2026, 11, 3), NaN, Infinity,
]) {
  eq(`toNum(${String(celda)})`, toNum(celda), null);
  eq(`  …y es ilegible: ${String(celda)}`, isUnreadableAmount(celda), true);
}

// ── 2. La hoja: celdas con error y hojas con datos ───────────────────────────
const libro = (hojas) => {
  const wb = XLSXmod.utils.book_new();
  for (const [nombre, aoa] of hojas) XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(aoa), nombre);
  return wb;
};
const deIdaYVuelta = wb => XLSXmod.read(XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array' });

const conError = libro([['Hoja1', [['LEGAJO', 'IMPORTE'], ['1', 100], ['2', 200]]]]);
conError.Sheets.Hoja1.B3 = { t: 'e', v: 0x2A };
const leido = deIdaYVuelta(conError);
eq('sheet_to_json devuelve vacía la celda con error (por eso hace falta errorCells)',
  XLSXmod.utils.sheet_to_json(leido.Sheets.Hoja1, { defval: null })[1].IMPORTE, null);
const errores = errorCells(leido.Sheets.Hoja1);
assert('errorCells la encuentra, con fila y columna contadas desde 1', errores.length === 1
  && errores[0].row === 3 && errores[0].col === 2 && errores[0].ref === 'B3' && errores[0].value === '#N/A');
eq('una hoja sana no trae ninguna', errorCells(libro([['A', [['X'], [1]]]]).Sheets.A).length, 0);
eq('una hoja vacía tampoco rompe', errorCells({}).length, 0);

const varias = deIdaYVuelta(libro([['Mayo', [['LEGAJO'], ['1']]], ['Notas', [['Recordatorio']]], ['Junio', [['LEGAJO'], ['1']]]]));
eq('sheetsWithData: sólo las que tienen más de una fila', sheetsWithData(varias).join(), 'Mayo,Junio');
assert('severalSheetsText dice cuál se leyó y cuál no', /«Mayo».*No se leyó: «Junio»/.test(severalSheetsText(varias, 'Mayo')));
eq('…y con una sola hoja con datos no dice nada', severalSheetsText(libro([['A', [['X'], [1]]], ['Notas', [['y']]]]), 'A'), null);

// ── 3. El mes del archivo contra el de la corrida ────────────────────────────
for (const [fuente, periodo, esperado] of [
  ['2026-05', '2026-05', null], ['2026-05', '2026-06', '2026-05'],
  ['Periodo: 05/2026 - 05/2026', '2026-06', '2026-05'], ['Periodo: 05/2026 - 05/2026', '2026-05', null],
  ['del 01/05/2026 al 31/05/2026', '2026-06', '2026-05'], ['Mayo 2026', '2026-06', '2026-05'], ['may-26', '2026-05', null],
  ['Liquidación de Septiembre de 2026', '2026-09', null], ['SETIEMBRE 2026', '2026-10', '2026-09'],
  [{ desde: '01/05/2026', hasta: '31/05/2026' }, '2026-05', null], [{ desde: '2026-05-01', hasta: '2026-05-31' }, '2026-06', '2026-05'],
  // abarca varios meses: coincide si el de la corrida está adentro
  [{ desde: '2026-01-01', hasta: '2026-06-30' }, '2026-05', null], [{ desde: '2026-01', hasta: '2026-04' }, '2026-05', '2026-04'],
  // no se sabe: no se avisa
  [null, '2026-05', null], ['', '2026-05', null], ['Todas', '2026-05', null], [{ desde: null, hasta: null }, '2026-05', null],
  ['2026-05', null, null], ['99/2026', '2026-05', null],
]) {
  eq(`periodMismatch(${JSON.stringify(fuente)}, ${periodo})`, periodMismatch(fuente, periodo)?.filePeriod ?? null, esperado);
}
const texto = periodMismatchText({ fileLabel: 'Tabulado', filePeriod: '2026-05', period: '2026-06' });
assert('el aviso nombra el archivo y los dos meses', /^Tabulado: .*Mayo 2026.*Junio 2026/.test(texto));

// ── 4. Los lectores ──────────────────────────────────────────────────────────
const { parseTabuladoControl, detectHeaders } = await import('./js/parsers/tabuladoControl.js');
const { parseNominaMaestra } = await import('./js/parsers/nominaMaestra.js');
const { parseResumenLargo } = await import('./js/parsers/resumenLargoExcel.js');
const { parseTabAxton } = await import('./js/parsers/tabAxtonParser.js');

const xlsx = (...hojas) => XLSXmod.write(libro(hojas.map((aoa, i) => [`Hoja${i + 1}`, aoa])), { type: 'array', bookType: 'xlsx' });
const htmlXls = (...filas) => new TextEncoder().encode(
  `<html><body><span>EA: Banfield S.A. | Periodo: 05/2026 - 06/2026 | Tipo: Mensual |</span><table>${filas.join('')}</table></body></html>`).buffer;
const tr = (tag, celdas) => `<tr>${celdas.map(c => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
const corta = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const avisosDe = r => (r.parseMetadata.warnings || []).join(' | ');

// Nómina: una columna sin título no corre los importes de las que siguen.
{
  const mapping = { legajoColumn: 'LEGAJO', conceptColumnsStartAt: '100' };
  const r = parseNominaMaestra(xlsx([
    ['LEGAJO', '100', null, '200', '300', '300'],
    ['1', 10, 999, 20, 30, 5],
    ['2', 'S/D', null, null, 0, null],
    ['Total general', 10, 999, 20, 30, 5],
  ]), mapping);
  const [uno, dos] = r.parsedRows;
  assert('nómina: cada concepto trae su propio importe aunque haya una columna sin título antes', uno['100'] === 10 && uno['200'] === 20);
  assert('nómina: dos columnas con el mismo título se suman, y se dice', uno['300'] === 35 && /mismo título \(«300»\).*se sumaron/.test(avisosDe(r)));
  assert('nómina: vacío es "sin dato" y cero es cero', dos['200'] === null && dos['300'] === 0);
  assert('nómina: lo ilegible no vale 0 y se avisa con la celda', dos['100'] === null && /S\/D/.test(avisosDe(r)) && /B3/.test(avisosDe(r)));
  assert('nómina: la fila de totales no es un empleado', r.parsedRows.length === 2);
}

// Resumen largo
{
  const r = parseResumenLargo(xlsx([
    ['LEGAJO', 'CONCEPTO', 'IMPORTE'],
    ['1', '100', '1.234,56'], ['1', '100', 100], ['1', '200', 'S/D'], ['2', '200', null], ['TOTAL', '100', 1334.56],
  ]), { legajoColumnLong: 'LEGAJO', conceptCodeColumn: 'CONCEPTO', importColumn: 'IMPORTE' });
  assert('resumen largo: suma lo legible y deja sin dato lo que no se puede leer', r.parsedRows.length === 2
    && r.parsedRows[0]['100'] === 1334.56 && r.parsedRows[0]['200'] === null && r.parsedRows[1]['200'] === null);
  assert('resumen largo: avisa lo ilegible', /S\/D/.test(avisosDe(r)) && /C4/.test(avisosDe(r)));
}

// Tabulado: el de Axton con Cantidad e Importe por concepto. Se lee el importe, igual en las tres formas en que llega.
{
  const SUELDO = '1000 - Sueldo Básico', COCHERA = '8805 - Dto Cochera';
  const mapping = { empleadoColumn: 'Legajo' };
  // Los títulos de ficha tapan las dos filas (`rowspan`) y los de concepto las dos columnas (`colspan`).
  const enHtml = ({ titulos, subs, filas, total }) => {
    const arriba = titulos.flatMap((t, i) => {
      if (t === null) return [];
      if (subs[i] === null) return [`<th rowspan='2'>${t}</th>`];
      return [`<th colspan='${titulos[i + 1] === null ? 2 : 1}'>${t}</th>`];
    });
    const celda = v => (v === null ? '&nbsp;' : typeof v === 'number' ? v.toLocaleString('es-AR', { minimumFractionDigits: 2 }) : v);
    return htmlXls(
      `<tr>${arriba.join('')}</tr>`, tr('th', subs.filter(x => x !== null)), ...filas.map(f => tr('td', f.map(celda))),
      `<tr><td colspan='3'>TOTAL GENERAL</td>${total.slice(3).map(v => `<td>${celda(v)}</td>`).join('')}</tr>`);
  };
  const BANNER = 'EA: Banfield S.A. | Periodo: 05/2026 - 06/2026 | Tipo: Mensual |';
  const ramas = {
    'Excel': t => xlsx([t.titulos, t.subs, ...t.filas, t.total]),
    'Excel con preámbulo': t => xlsx([[BANNER], t.total, t.titulos, t.subs, ...t.filas, t.total]),
    '.xls HTML': enHtml,
  };
  const caso = {
    titulos: ['Legajo', 'Apellido y Nombre', 'CUIL', 'Ingreso', 'Bruto', null, SUELDO, null, COCHERA, null, 'Neto', null, 'liquidacion'],
    subs:    [null, null, null, null, 'Cant', 'Imp', 'Cant', 'Imp', 'Imp', 'Cant', 'Cant', 'Imp', null],
    filas: [
      ['1', 'SANGUINETTI JAVIER', null, '01/03/2020', null, 500000, 30, 500000, -1500, 1, null, 498500, 'Mayo'],
      ['A12', 'FALCIONI JULIO CESAR', null, '01/04/2021', null, 400000, 15, null, -2500, 1, null, 397500, 'Mayo'],
      ['3', 'ALBELLA GUSTAVO', null, '01/05/2022', null, 300000, 30, 'S/D', null, null, null, 300000, 'Mayo'],
      ['4', 'ERVITI WALTER', null, '01/05/2022', null, 0, 30, 0, null, null, null, 0, 'Mayo'],
    ],
    total: ['TOTAL GENERAL', null, null, null, null, 1200000, 105, 900000, -4000, 2, null, 1196000, null],
  };
  const TITULOS = ['Legajo', 'Apellido y Nombre', 'CUIL', 'Ingreso', 'Bruto', SUELDO, COCHERA, 'Neto', 'liquidacion'];

  for (const [rama, armar] of Object.entries(ramas)) {
    const buf = armar(caso);
    const { headers, preview } = detectHeaders(buf);
    eq(`${rama}, Cantidad e Importe: un título por concepto, igual que con una sola columna`, headers.join('|'), TITULOS.join('|'));
    assert(`${rama}: la muestra trae personas con el importe, no los subtítulos`, String(preview[0][0]) === '1' && toNum(preview[0][5]) === 500000);
    const r = parseTabuladoControl(buf, mapping);
    eq(`${rama}: ni los subtítulos ni el total son empleados`, r.parsedRows.map(f => f.Legajo).join(), '1,A12,3,4');
    eq(`${rama}: ninguna columna de más`, Object.keys(r.parsedRows[0]).join('|'), TITULOS.join('|'));
    const [uno, dos, tres, cuatro] = r.parsedRows;
    assert(`${rama}: importe del concepto y de los totales, también con el orden invertido (Imp / Cant)`,
      toNum(uno[SUELDO]) === 500000 && toNum(uno[COCHERA]) === -1500 && toNum(uno.Bruto) === 500000 && toNum(uno.Neto) === 498500);
    assert(`${rama}: la ficha sigue en su columna`, uno['Apellido y Nombre'] === 'SANGUINETTI JAVIER' && uno.Ingreso === '01/03/2020' && uno.liquidacion === 'Mayo');
    assert(`${rama}: con cantidad y sin importe queda sin dato, y el cero es cero`, dos[SUELDO] === null && toNum(cuatro[SUELDO]) === 0);
    assert(`${rama}: el importe ilegible llega tal cual, para que se avise`, tres[SUELDO] === 'S/D' && isUnreadableAmount(tres[SUELDO]));
    eq(`${rama}: ningún aviso de más`, avisosDe(r), '');
    const { totalRow, totalRowOffset, headers: enMeta } = r.parseMetadata;
    eq(`${rama}: el TOTAL GENERAL queda alineado con los títulos`,
      [SUELDO, COCHERA, 'Neto'].map(t => toNum(totalRow?.[enMeta.indexOf(t) - totalRowOffset])).join(), '900000,-4000,1196000');
    if (rama !== 'Excel') {
      eq(`${rama}: y se lee el período`, r.parseMetadata.period, '2026-05');
    } else {
      // El Excel que guarda el equipo no trae el encabezado con el período: lo dice la columna de la liquidación.
      eq(`${rama}: «Mayo» solo no alcanza para saber el mes`, r.parseMetadata.period ?? null, null);
      const conAnio = caso.filas.map(f => [...f.slice(0, -1), 'Mensual Mayo 2026 (Mensuales 05-2026)']);
      eq(`${rama}: el período sale de la liquidación`, parseTabuladoControl(armar({ ...caso, filas: conAnio }), mapping).parseMetadata.period, '2026-05');
    }

    const unoSolo = armar({
      titulos: ['Legajo', 'Apellido y Nombre', 'CUIL', SUELDO, null, COCHERA], subs: [null, null, null, 'Cant', 'Imp', 'Imp'],
      filas: [['1', 'SANGUINETTI JAVIER', null, 30, 500000, -1500], ['2', 'FALCIONI JULIO CESAR', null, 15, 400000, -2500]],
      total: ['TOTAL GENERAL', null, null, 45, 900000, -4000] });
    const f = parseTabuladoControl(unoSolo, mapping).parsedRows;
    assert(`${rama}: un solo concepto con las dos columnas`, f.length === 2 && toNum(f[1][SUELDO]) === 400000 && toNum(f[1][COCHERA]) === -2500);

    // Hay dos columnas y nada dice cuál es el importe: no se adivina.
    const sinSubtitulos = armar({ ...caso, subs: caso.subs.map(s => (s === null ? null : '')) });
    assert(`${rama}: sin subtítulos corta, al leer los títulos y las filas`, corta(() => detectHeaders(sinSubtitulos), /dos columnas en «1000 - Sueldo Básico»/)
      && corta(() => parseTabuladoControl(sinSubtitulos, mapping), /dos columnas en «1000 - Sueldo Básico»/));
    const aMedias = armar({ ...caso, subs: caso.subs.map((s, i) => (i === 7 ? '' : s)) });
    assert(`${rama}: y si a uno le falta el subtítulo del importe, también`, corta(() => detectHeaders(aMedias), /dos columnas en «1000 - Sueldo Básico»/));

    const sinImporte = parseTabuladoControl(armar({
      titulos: ['Legajo', 'Apellido y Nombre', 'CUIL', SUELDO, COCHERA], subs: [null, null, null, 'Cant', 'Imp'],
      filas: [['1', 'SANGUINETTI JAVIER', null, 30, -1500], ['2', 'FALCIONI JULIO CESAR', null, 15, -2500]],
      total: ['TOTAL GENERAL', null, null, 45, -4000] }), mapping);
    assert(`${rama}: un concepto que trae sólo la cantidad no se ofrece como importe, y se avisa`,
      !(SUELDO in sinImporte.parsedRows[0]) && toNum(sinImporte.parsedRows[0][COCHERA]) === -1500 && /columna D .*sólo la cantidad/.test(avisosDe(sinImporte)));
  }

  // El título repetido en las dos (la celda combinada, separada y rellenada a mano)
  const repetido = parseTabuladoControl(xlsx([['Legajo', SUELDO, SUELDO], ['Legajo', 'Cantidad', 'Importe'], ['1', 30, 500000]]), mapping).parsedRows;
  assert('con el título repetido en las dos columnas también toma el importe', repetido.length === 1 && repetido[0][SUELDO] === 500000);
  // El legajo con ceros adelante se recupera aunque la columna se haya corrido
  const conCeros = libro([['Hoja1', [['Empresa', SUELDO, null, 'Legajo'], [null, 'Cant', 'Imp', null], ['Banfield', 30, 500000, 7]]]]);
  conCeros.Sheets.Hoja1.D3.z = '0000';
  eq('el legajo a la derecha de un concepto conserva los ceros',
    parseTabuladoControl(XLSXmod.write(conCeros, { type: 'array', bookType: 'xlsx' }), mapping).parsedRows[0].Legajo, '0007');

  assert('si a un total le faltan los dos subtítulos corta: el importe se perdería sin aviso', corta(() => parseTabuladoControl(xlsx([
    ['Legajo', 'Bruto', null, SUELDO, null], [null, null, null, 'Cant', 'Imp'], ['1', null, 500000, 30, 500000]]), mapping), /dos columnas en «Bruto»/));
  assert('y si es un concepto, también', corta(() => parseTabuladoControl(xlsx([
    ['Legajo', SUELDO, null, COCHERA, null], [null, 'Cant', 'Imp', null, null], ['1', 30, 500000, 1, -1500]]), mapping), /dos columnas en «8805 - Dto Cochera»/));
  const sinCategoria = parseTabuladoControl(xlsx([['CATEGORIA', 'EMPLEADO', '1003-SUELDO', '1004-X'], [null, '1', 'Cant', 5], ['B', '2', 10, 7]]), { empleadoColumn: 'EMPLEADO' }).parsedRows;
  assert('una persona sin categoría con «Cant» en un dato no es la fila de subtítulos', sinCategoria.length === 2 && sinCategoria[1]['1003-SUELDO'] === 10);

  assert('una columna sin título y sin datos no frena nada', !corta(() => detectHeaders(xlsx([
    ['EMPLEADO', '1003-SUELDO', null, 'NETO'], ['1', 100, null, 100]])), /./));
}

// Tabulado: totales, encabezado repetido, varias hojas, celdas con error
{
  const wb = libro([['Mayo', [['EMPLEADO', '1003-SUELDO'], ['1', 100], ['A12', 200], ['EMPLEADO', '1003-SUELDO'], ['3', 0], ['Total general', 300]]],
    ['Junio', [['EMPLEADO', '1003-SUELDO'], ['1', 999]]]]);
  wb.Sheets.Mayo.B5 = { t: 'e', v: 0x2A };
  const r = parseTabuladoControl(XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' }), { empleadoColumn: 'EMPLEADO' });
  eq('Tabulado: ni el total ni el encabezado repetido son empleados', r.parsedRows.map(f => f.EMPLEADO).join(), '1,A12,3');
  assert('Tabulado: dice qué hoja leyó y qué celda trae un error de Excel', /«Mayo»/.test(avisosDe(r)) && /«Junio»/.test(avisosDe(r)) && /B5/.test(avisosDe(r)));
}

// Los demás reportes de una sola hoja también dicen cuál leyeron
{
  const { parseCuentasRedefinicion } = await import('./js/parsers/cuentasRedefinicionParser.js');
  const { parseVacaciones } = await import('./js/parsers/saldoVacacionesParser.js');
  const cuentas = [['Nombre', 'Codigo'], ['Sueldos', 610101]];
  const vacaciones = [['Legajo', 'Apellido y Nombre', 'Ingreso', 'Egreso', 'Dias', 'Gozados'], ['1', 'SANGUINETTI JAVIER', '01/01/2020', '', 14, 0]];
  for (const [nombre, leer, hoja] of [['cuentas de redefinición', parseCuentasRedefinicion, cuentas], ['vacaciones', parseVacaciones, vacaciones]]) {
    eq(`${nombre}: con una sola hoja no hay aviso`, avisosDe(leer(xlsx(hoja))), '');
    assert(`${nombre}: con dos, dice cuál leyó y cuál no`, /«Hoja1».*No se leyó: «Hoja2»/.test(avisosDe(leer(xlsx(hoja, hoja)))));
  }
}

// Tabulado en HTML: un legajo con letras es un empleado
{
  const ancho = 8, relleno = Array(ancho - 3).fill('0,00');
  const buf = htmlXls(
    tr('th', ['Legajo', 'Apellido y Nombre', 'CUIL', ...relleno.map((_, i) => `${1000 + i} - C${i}`)]),
    tr('td', ['1', 'SANGUINETTI JAVIER', '', ...relleno]), tr('td', ['A12', 'FALCIONI JULIO CESAR', '', ...relleno]),
    tr('td', ['Sucursal Sur', '', '', ...relleno]), tr('td', ['Total sector', '', '', ...relleno]));
  const r = parseTabuladoControl(buf, { empleadoColumn: 'Legajo' });
  eq('Tabulado HTML: entra el legajo con letras', r.parsedRows.map(f => f.Legajo).join(), '1,A12');
  assert('…y la fila que no se pudo ubicar se avisa (el total no)', /\b1 fila/.test(avisosDe(r)));
  assert('…y dice hasta qué mes abarca', r.parseMetadata.period === '2026-05' && r.parseMetadata.periodTo === '2026-06');
}

// Tabulado de Axton (cantidad e importe)
{
  const r = parseTabAxton(xlsx([
    ['Legajo', 'Apellido y Nombre', '1000 - Sueldo', null, 'Neto', null],
    [null, null, 'Cant', 'Imp', 'Cant', 'Imp'],
    ['A12', 'SANGUINETTI JAVIER', 30, 'S/D', null, 100], ['Subtotal', null, 30, 1, null, 1], ['Sucursal Sur', null, null, null, null, null],
    ['TOTAL GENERAL', null, 30, 1, null, 100],
  ]));
  const filas = r.parsedRows.filter(f => !f.esTotalGeneral);
  assert('Tabulado de Axton: ni subtotales ni separadores son empleados; el legajo con letras sí', filas.length === 1 && filas[0].legajo === 'A12');
  assert('…lo ilegible queda sin dato y se avisa', filas[0].imp_1000 === null && filas[0].cant_1000 === 30 && /S\/D/.test(avisosDe(r)));
}

// ── 5. El Tabulado de otro mes o de otra empresa ─────────────────────────────
const { tabPeriodNotice, tabCompanyNotice } = await import('./js/ui/tabOrigin.js');
const { db } = await import('./js/db.js');
{
  const tab = (parseMetadata) => ({ parseMetadata });
  assert('Tabulado de otro mes: avisa', /Mayo 2026.*Junio 2026/.test(tabPeriodNotice(tab({ period: '2026-05' }), '2026-06')));
  eq('…si abarca el mes de la corrida, no', tabPeriodNotice(tab({ period: '2026-05', periodTo: '2026-06' }), '2026-06'), null);
  eq('…y si no dice de qué mes es, tampoco', tabPeriodNotice(tab({}), '2026-06'), null);

  const cliente = { code: 'BANFIELD', name: 'Banfield' };
  eq('Tabulado del cliente: no avisa', await tabCompanyNotice(tab({ empresa: 'Club Banfield S.A.' }), cliente), null);
  const otra = tab({ empresa: 'Taladro del Sur S.A.' });
  assert('Tabulado de otra empresa: avisa', /«Taladro del Sur S\.A\.».*Banfield/.test(await tabCompanyNotice(otra, cliente)));
  const runId = await db.controlRuns.add({ clientCode: 'BANFIELD', period: '2026-05', runAt: '2026-06-01T00:00:00Z' });
  await db.controlRunFiles.add({ controlRunId: runId, fileType: 'tab_control', fileName: 't.xls', parsedRows: [], parseMetadata: otra.parseMetadata });
  eq('…y si esa razón social ya vino en una corrida guardada, no vuelve a avisar', await tabCompanyNotice(otra, cliente), null);
}

// Un archivo que armó la propia app no es el del cliente (D-184): lo dice el autor que deja escrito adentro.
{
  const { loArmoLaApp } = await import('./js/ui/fileTypes.js');
  const { default: ExcelJS } = await import('exceljs');
  const armado = async (creator) => {
    const wb = new ExcelJS.Workbook();
    if (creator) wb.creator = creator;
    wb.addWorksheet('Brutos').addRow(['LEGAJO', 'SAL_BASE']);
    return wb.xlsx.writeBuffer();
  };
  const deLaApp = await armado('H&A Controles Nómina'), delCliente = await armado('Meta4');
  eq('El que armó la app se reconoce por dentro, aunque le cambien el nombre', loArmoLaApp('brutos_file', 'BRUTOS dic.xlsx', deLaApp), 'autor');
  eq('…y vuelto a guardar en .xls también', loArmoLaApp('brutos_file', 'BRUTOS.xls',
    XLSXmod.write(XLSXmod.read(deLaApp, { type: 'array' }), { type: 'array', bookType: 'xls' })), 'autor');
  for (const n of ['Brutos_Reporte_122026.xlsx', 'GsPers_Control_122026 (1).xlsx', 'NR_Reporte_122026.xls']) eq(`…si adentro no lo dice, el nombre alcanza para preguntar: ${n}`, loArmoLaApp('nr_file', n, delCliente), 'nombre');
  for (const n of ['BRUTOS 12-2026.xlsx', 'Reporte_Brutos_122026.xlsx', 'Brutos_Reporte_Banfield.xlsx', 'Marval_NR_2026-12.xlsx']) eq(`Un reporte real que se llama parecido no: ${n}`, loArmoLaApp('brutos_file', n, delCliente), null);
  // Un HTML o un XML no lo armó la app, y abrirlo de más tarda segundos en un export grande.
  let abiertos = 0;
  globalThis.XLSX = { ...XLSXmod, read: (...a) => { abiertos++; return XLSXmod.read(...a); } };
  const libro = XLSXmod.read(delCliente, { type: 'array' });
  for (const bookType of ['html', 'xlml']) {
    const bytes = new TextEncoder().encode(XLSXmod.write(libro, { type: 'string', bookType })).buffer;
    eq(`Un .xls que por dentro es ${bookType}: no es de la app`, loArmoLaApp('brutos_file', 'BRUTOS dic.xls', bytes), null);
    eq('…y se sigue mirando el nombre', loArmoLaApp('brutos_file', 'Brutos_Reporte_122026.xls', bytes), 'nombre');
  }
  eq('…sin abrirlo', abiertos, 0);
  globalThis.XLSX = XLSXmod;
  eq('Donde se pide el que armó la app, no se pregunta', loArmoLaApp('f2_armado_file', 'F2_Consolidada_BANFIELD_122026.xlsx', deLaApp), null);
  eq('Un archivo que no se puede abrir lo dice el lector, no esto', loArmoLaApp('brutos_file', 'BRUTOS.xlsx', new Uint8Array([0x50, 0x4b, 3, 4, 9, 9]).buffer), null);
}

// Sin títulos o sin filas no hay columnas para elegir: se dice, en vez de abrir el formulario (D-184).
{
  const { revisarQueTraigaDatos } = await import('./js/ui/fileUpload.js');
  const { detectHeadersFor } = await import('./js/ui/fileTypes.js');
  const mirar = (tipo, buffer) => () => revisarQueTraigaDatos(tipo, detectHeadersFor(tipo, buffer));
  const texto = (s) => new TextEncoder().encode(s).buffer;
  assert('Un archivo de 0 bytes está vacío', corta(mirar('nr_file', new ArrayBuffer(0)), /está vacío/));
  assert('Una hoja en blanco también', corta(mirar('rend_file', xlsx([])), /está vacío/));
  assert('Títulos sin ninguna fila', corta(mirar('gs_pers_file', xlsx([['LEGAJO', 'GTOS_PERSONALES', 'DTO_COCHERA']])), /ninguna fila/));
  assert('Un texto con extensión de Excel no es una planilla', corta(mirar('gs_pers_file', texto('hola\nqué tal\n')), /una sola columna/));
  assert('Un reporte con datos pasa, y el Rendimiento con la primera columna sin título también', !corta(mirar('gs_pers_file', xlsx([['LEGAJO', 'GTOS_PERSONALES'], ['1', 10]])), /./)
    && !corta(mirar('rend_file', xlsx([['', 'CENTRO COSTO', 'PRECIO'], ['10', 'VENTAS', 1]])), /./));
  assert('Un formato sin columnas para elegir lo revisa su propio lector', !corta(mirar('acreditaciones_file', xlsx([['un título suelto']])), /./));
}

// Una columna suelta sin título no es el Tabulado de Axton
{
  const suelta = xlsx([['EMPLEADO', '1003-SUELDO', null, '8805-DTO_COCHERA'], ['1', 1500, 30, -10], ['2', 1000, 30, -20]]);
  const r = parseTabuladoControl(suelta, { empleadoColumn: 'EMPLEADO' });
  assert('Tabulado: una columna suelta sin título, con números, no frena y se avisa cuál es',
    r.parsedRows.length === 2 && r.parsedRows[0]['1003-SUELDO'] === 1500 && /columna C .*«1003-SUELDO»/.test(avisosDe(r)) && !corta(() => detectHeaders(suelta), /./));
  assert('…y si se repite en la mayoría de los conceptos, frena aunque no diga Cant', corta(() => detectHeaders(xlsx([
    ['EMPLEADO', '1003-SUELDO', null, '8805-DTO_COCHERA', null, '9000-NETO'], ['1', 30, 1500, 1, -10, 1490]])), /dos columnas en «1003-SUELDO»/));
  assert('…y si dice Cant pero no cuál es el importe, alcanza con un concepto', corta(() => detectHeaders(xlsx([
    ['EMPLEADO', '1003-SUELDO', null, '8805-DTO_COCHERA', '9000-NETO'], [null, 'Cant', null, 'Imp', 'Imp'], ['1', 30, 1500, -10, 1490]])), /dos columnas/));
}

// La tabla que no empieza en A1. SheetJS escribe siempre desde A1, así que el archivo se arma con ExcelJS.
{
  const { default: ExcelJS } = await import('exceljs');
  const { parseAcreditaciones } = await import('./js/parsers/acreditacionesParser.js');
  const { parseTotalesConcepto } = await import('./js/parsers/totalesConceptoParser.js');
  const { parseExpNov, detectHeaders: titulosExpNov } = await import('./js/parsers/expNovParser.js');
  const { readTabAxton } = await import('./js/parsers/tabAxtonReader.js');
  const { parseRendimiento } = await import('./js/parsers/rendimientoParser.js');
  const { sheetRows } = await import('./js/parsers/leerHoja.js');
  const NA = { error: '#N/A' };
  const desdeC2 = async (filas, hoja = 'Hoja1') => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(hoja);
    filas.forEach((f, i) => f.forEach((v, j) => { if (v !== null) ws.getCell(2 + i, 3 + j).value = v; }));
    const b = await wb.xlsx.writeBuffer();
    return new Uint8Array(b).buffer;
  };

  const chica = await desdeC2([['a', NA]]);
  const hoja = XLSXmod.read(chica, { type: 'array' }).Sheets.Hoja1;
  eq('el archivo de prueba empieza de verdad en C2', hoja['!ref'], 'C2:D2');
  assert('sheetRows: cada celda queda en su lugar del Excel, y el error con su texto',
    JSON.stringify(sheetRows(hoja, { errorTexts: true })) === JSON.stringify([[null, null, null, null], [null, null, 'a', '#N/A']]));

  const a = parseAcreditaciones(await desdeC2([['----'], ['Legajo', 'Apellido y Nombre', 'Liquidacion', 'Neto', 'Listado', 'Fecha Acreditacion'],
    ['1', 'SANGUINETTI JAVIER', 'Mensual', NA, '10', '05/06/2026'], ['2', 'ALBELLA GUSTAVO', 'Mensual', 1000, '10', '05/06/2026'], ['TOTAL GENERAL', null, null, 2500]]));
  assert('acreditaciones: el error queda en el Neto, no pisa la fecha, y se dice la fila del Excel',
    a.parsedRows[0].neto_texto === '#N/A' && a.parsedRows[0].fecha_acreditacion === '2026-06-05' && /fila 4\)/.test(avisosDe(a)));

  const t = parseTotalesConcepto(await desdeC2([['Legajo', 'Centro de Costo', 'Nro', 'Concepto', 'Importe', 'Cuenta Debe', 'Cuenta Haber', 'Liquidacion'],
    ['1', 'ADMIN', '1000', 'Sueldo', NA, '5101', '2101', 'Mensual'], ['2', 'ADMIN', '1000', 'Sueldo', 1000, '5101', '2101', 'Mensual']]));
  assert('totales de concepto: el error queda en el Importe y no pisa la cuenta', t.parsedRows[0].importe === '#N/A'
    && t.parsedRows[0].cuenta_haber === '2101' && /fila 3\)/.test(avisosDe(t)));

  const planilla = await desdeC2([['Legajo', 'Apellido y Nombres', 'Sueldo', 'Premio', 'Horas'], [null, null, 1000, 2000, 3000],
    ['1', 'SANGUINETTI JAVIER', NA, 500, 8], ['2', 'ALBELLA GUSTAVO', 100, 200, NA]], 'HidalgoExpNov_1');
  const n = parseExpNov(planilla);
  eq('novedades: cada error en su concepto, con la fila y la columna del Excel',
    n.parseMetadata.noParseables.map(x => `${x.codigo}:${x.letraCol}${x.fila}`).join(), '1000:E4,3000:G5');
  eq('…las novedades sanas no se pisan', n.parsedRows.map(x => `${x.legajo}/${x.codigo}=${x.cantidad}@${x.letraCol}${x.fila}`).join(),
    '1/2000=500@F4,1/3000=8@G4,2/1000=100@E5,2/2000=200@F5');
  assert('…ni aparecen columnas de más', n.parseMetadata.columnasSinCodigo.length === 0 && titulosExpNov(planilla).headers.length === 5
    && titulosExpNov(planilla).preview[0][0] === '1');

  const x = readTabAxton(await desdeC2([['Legajo', 'Apellido y Nombre', 'liquidacion', '1000 - Sueldo', null], [null, null, null, 'Cant', 'Imp'],
    ['1', 'SANGUINETTI JAVIER', 'Mensual', 30, 1000], [null, 'suelta', null, null, 5], ['TOTAL GENERAL', null, null, 30, 1000]]));
  assert('Tabulado de Axton: la fila y la letra son las del Excel', x.parsedRows[0].fila === 4 && x.parsedRows[0].imp_1000 === 1000
    && x.parseMetadata.conceptos[0].letra === 'F' && x.parseMetadata.avisos.some(v => /fila 5\)/.test(v)));

  const mapa = { ccNameColumn: 'CC', precioColumn: 'PRECIO' };
  assert('rendimiento: los títulos no entran como una fila más',
    parseRendimiento(await desdeC2([['CC', 'PRECIO'], ['ADMIN', 100]]), mapa).parsedRows.map(f => f.CC).join() === 'ADMIN');
  const repetido = await desdeC2([['CC', 'PRECIO', 'PRECIO'], ['ADMIN', 100, 5]]);
  assert('…y las columnas repetidas se nombran con su letra', corta(() => parseRendimiento(repetido, mapa), /\(D y E\)/));
}

// La hoja que no se leyó, o la que sí, puede estar oculta: el analista no la ve y hay que decírselo.
{
  const wb = libro([['Mayo', [['a'], ['1']]], ['Junio', [['a'], ['1']]], ['Julio', [['a'], ['1']]]]);
  wb.Workbook = { Sheets: [{ name: 'Mayo', Hidden: 0 }, { name: 'Junio', Hidden: 1 }, { name: 'Julio', Hidden: 2 }] };
  const leido = deIdaYVuelta(wb);
  const aviso = severalSheetsText(leido, 'Mayo');
  assert('varias hojas: dice cuál está oculta', /sólo «Mayo»\./.test(aviso) && /«Junio» \(oculta\), «Julio» \(oculta\)/.test(aviso));
  assert('…también si la oculta es la que se leyó', /sólo «Junio» \(oculta\)/.test(severalSheetsText(leido, 'Junio')) && /No se leyó: «Mayo», «Julio»/.test(severalSheetsText(leido, 'Junio')));
}

// ── 6. Dos crudos del mismo mes ──────────────────────────────────────────────
const { repeatedPeriods, withoutRepeatedPeriods } = await import('./js/ui/fileUpload.js');
{
  const crudo = (fileName, period, v, extra) => ({ fileName, period, parsedRows: [{ legajo: '1', v }], ...extra });
  const dicen = entries => repeatedPeriods(entries).map(t => (t === null ? '-' : /mismo archivo/.test(t) ? 'gemelo' : 'repetido')).join();
  eq('dos meses distintos: nada que decir', dicen([crudo('a', '2026-05', 1), crudo('b', '2026-06', 2)]), '-,-');
  eq('el mismo mes dos veces: se marcan los dos', dicen([crudo('a', '2026-05', 1), crudo('b', '2026-05', 2)]), 'repetido,repetido');
  eq('declarado de otra empresa: conviven', dicen([crudo('a', '2026-05', 1), crudo('b', '2026-05', 2, { otraEmpresa: true })]), '-,-');
  eq('el mismo archivo dos veces no convive aunque se declare', dicen([crudo('a', '2026-05', 1), crudo('a', '2026-05', 1, { otraEmpresa: true })]), '-,gemelo');
  eq('sin período todavía no hay nada que repetir', dicen([crudo('a', '', 1), crudo('b', '', 2)]), '-,-');

  const propuestos = (ya, nuevos) => withoutRepeatedPeriods(ya, nuevos).map(e => e.period || '-').join();
  eq('no se propone el mes que ya tiene otro archivo', propuestos([crudo('a', '2026-07', 1)], [crudo('b', '2026-07', 2)]), '-');
  eq('ni el mismo para dos que se suben juntos', propuestos([], [crudo('a', '2026-07', 1), crudo('b', '2026-07', 2), crudo('c', '2026-06', 3)]), '-,-,2026-06');
}

// ── 6b. El error de Excel en un importe llega escrito (D-184) ─────────────────
// Como celda vacía, el control sumaba las otras liquidaciones y cerraba con un total a medias.
{
  const { parseTabuladoControl } = await import('./js/parsers/tabuladoControl.js');
  const { parseBrutos } = await import('./js/parsers/brutosParser.js');
  const { parseGsPers } = await import('./js/parsers/gsPersParser.js');
  const { parseNr }     = await import('./js/parsers/nrParser.js');
  const { parseRendimiento } = await import('./js/parsers/rendimientoParser.js');
  const hoja = (aoa) => {
    const ws = XLSXmod.utils.aoa_to_sheet(aoa);
    aoa.forEach((f, r) => f.forEach((c, k) => { if (c === '#N/A') ws[XLSXmod.utils.encode_cell({ r, c: k })] = { t: 'e', v: 42, w: '#N/A' }; }));
    const wb = XLSXmod.utils.book_new();
    XLSXmod.utils.book_append_sheet(wb, ws, 'H');
    return XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' });
  };
  const T = ['EMPLEADO', 'APELLIDO Y NOMBRE', 'FEC_ALTA', '1003-SUELDO', 'NETO'];
  const datos = [T, [1, 'SANGUINETTI JAVIER', '#N/A', '#N/A', 10], [2, '#N/A', 'x', 5, '#N/A'], [3, 'ERVITI WALTER', 'x', null, 7]];
  const tm = { empleadoColumn: 'EMPLEADO', apellidoNombreColumn: 'APELLIDO Y NOMBRE' };
  for (const [caso, aoa] of [['títulos en la primera fila', datos], ['con filas arriba', [['Empresa'], [null], ...datos]]]) {
    const [a, b, c] = parseTabuladoControl(hoja(aoa), tm).parsedRows;
    eq(`Tabulado, ${caso}: el #N/A de un concepto`, a['1003-SUELDO'], '#N/A');
    eq(`Tabulado, ${caso}: el #N/A de una columna de números sin código`, b.NETO, '#N/A');
    eq(`Tabulado, ${caso}: el de una columna que no es de importe sigue vacío`, a.FEC_ALTA || null, null);
    eq(`Tabulado, ${caso}: el del nombre también`, b['APELLIDO Y NOMBRE'] || null, null);
    eq(`Tabulado, ${caso}: la celda vacía sigue vacía`, c['1003-SUELDO'] || null, null);
  }
  const dos = [['LEG', 'IMP'], [1, 100], [1, '#N/A']];
  eq('Brutos',  parseBrutos(hoja(dos), { legajoColumn: 'LEG', salBaseColumn: 'IMP' }).parsedRows[1]?.IMP, '#N/A');
  eq('GS Pers', parseGsPers(hoja(dos), { legajoColumn: 'LEG', gtosPersonalesColumn: 'IMP' }).parsedRows[1]?.IMP, '#N/A');
  eq('NR',      parseNr(hoja(dos), { legajoColumn: 'LEG', asigPasColumn: 'IMP' }).parsedRows[1]?.IMP, '#N/A');
  eq('Rendimiento', parseRendimiento(hoja([['CC', 'NOM', 'IMP'], [1, 'Ventas', 100], [1, 'Ventas', '#N/A']]),
    { ccCodeColumn: 'CC', ccNameColumn: 'NOM', precioColumn: 'IMP' }).parsedRows[1]?.IMP, '#N/A');
}

// ── 7. Un solo lector de importes ────────────────────────────────────────────
// Una copia local vuelve a leer "1.234,56-" en positivo o "S/D" como 0.
{
  const { readdirSync, readFileSync } = await import('node:fs');
  const js = readdirSync('js', { recursive: true }).map(String).filter(f => f.endsWith('.js'));
  const copias = js.filter(f => f.replaceAll('\\', '/') !== 'utils/currency.js'
    && /(?:function|const|let)\s+(?:toNum|parseAmount)\b\s*(?:\(|=)/.test(readFileSync(`js/${f}`, 'utf8')));
  assert(`nadie define su propio toNum()${copias.length ? `: ${copias.join()}` : ''}`, copias.length === 0);
}

console.log(`\n${ok} OK, ${fail} FAIL`);
if (fail > 0) process.exit(1);
