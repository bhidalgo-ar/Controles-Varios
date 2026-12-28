// rendVsAsientoFal.test.js — el FAL en Rendimiento vs Asiento, por total (D-129),
// y la agrupación de conceptos por defecto de Rendimiento (D-128).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/rendVsAsientoFal.test.js
//
// Lo que este test fija:
//   - el FAL se compara por total: la columna del Rendimiento contra Debe − Haber
//     del concepto en su cuenta, aunque el asiento lo traiga sin centro de costo;
//   - la contrapartida (mismo concepto, otra cuenta) no entra: daría siempre cero;
//   - `null` no es `0`: si un solo lado lo trae no hay diferencia, hay un aviso, y
//     el control no queda en verde;
//   - un mes sin FAL de ningún lado sale igual que antes;
//   - una config guardada antes toma la semilla; una guardada gana;
//   - en el Excel el FAL es una columna más de "Resumen" (D-218): por centro sólo el
//     Rendimiento, y CONTA y CTRL sólo en el total. Nunca repartido.
//
// Datos inventados; nombres de la lista de Banfield (CLAUDE.md).

import * as XLSX from './node_modules/xlsx/xlsx.mjs';
globalThis.XLSX = XLSX;
globalThis.document = { addEventListener: () => {} };

const { runRendVsAsiento, summarizeRendVsAsiento, resolveRvaConfig, resumenParaExcel, DEFAULT_RVA_CONFIG } =
  await import('./js/controls/rendVsAsiento.js');
const { DEFAULT_CONCEPT_CONFIG, agrupacionDeCorrida } = await import('./js/controls/rendVsTabu.js');
const { parseConta } = await import('./js/parsers/contaExcel.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}
const casi = (a, b) => a !== null && a !== undefined && Math.abs(a - b) < 0.005;

const REND = { ccCodeColumn: 'CC', ccNameColumn: 'Nombre CC', precioColumn: 'Precio', falColumn: 'FAL' };
const CONFIG = {
  cuentaCats: { precio: ['5208001'], estimulo: [], cargas: [], provMes: [] },
  provCcssConcepts: [], ccRedirects: [],
};
const rend = [
  { CC: '10', 'Nombre CC': 'Asesoramiento', Precio: 1000, FAL: 30 },
  { CC: '20', 'Nombre CC': 'Sistemas',      Precio: 500,  FAL: 12.5 },
];
const sueldo = (legajo, cc, debe, apellido) => ({
  id_empleado: legajo, id_centro_costo: '', cc_nombre: cc, cuenta_contab: '5208001',
  n_cuenta_contable: 'REMUNERACIONES', id_concepto: '1003', nombre_largo: 'SUELDO',
  debe, haber: 0, apellido_1: apellido, nombre: '',
});
/** El FAL de un legajo como lo trae el asiento: dos filas, sin centro de costo. */
const falDe = (legajo, importe, apellido) => [
  { cuenta_contab: '2120002', debe: null, haber: importe },
  { cuenta_contab: '1230013', debe: importe, haber: null },
].map(f => ({
  id_empleado: legajo, id_centro_costo: null, cc_nombre: null, id_concepto: '6097',
  nombre_largo: 'FAL', n_cuenta_contable: '', apellido_1: apellido, nombre: '', ...f,
}));
const sueldos = [sueldo('1', 'Asesoramiento', 1000, 'SANGUINETTI'), sueldo('2', 'Sistemas', 500, 'FALCIONI')];
const correr = (contaRows, { rendRows = rend, map = REND, config = CONFIG } = {}) =>
  runRendVsAsiento(rendRows, [], { rend: map, contaRows, ccXEeRows: [], rvaConfig: config });

// ── 1) Cierra por total ──────────────────────────────────────────────────────
{
  const res = correr([...sueldos, ...falDe('1', 30, 'SANGUINETTI'), ...falDe('2', 12.5, 'FALCIONI')]);
  const s = summarizeRendVsAsiento(res);
  assert('suma la columna FAL del Rendimiento (42,50)', casi(res.fal.rend, 42.5));
  assert('suma el debe de la cuenta del FAL, sin CC y sin la contrapartida', casi(res.fal.conta, 42.5) && res.fal.filas === 2);
  assert('cierra: diferencia 0, sin aviso y en verde',
    casi(res.fal.dif, 0) && res.fal.aviso === null && s.status === 'success' && semaforoTierOf(s, 2) === 'ok');
  assert('el FAL no crea un centro de costo de más', res.ccsSoloEnConta.length === 0 && res.rows.length === 2);
  assert('el COSTO TOTAL por centro sigue sin el FAL', casi(res.rows[0].rTotal, 1000) && casi(res.rows[0].cTotal, 1000));
}

// ── 2) No cierra ─────────────────────────────────────────────────────────────
{
  const res = correr([...sueldos, ...falDe('1', 30, 'SANGUINETTI')]);
  const s = summarizeRendVsAsiento(res);
  assert('la diferencia es CONTA − Rend (−12,50)', casi(res.fal.dif, -12.5));
  assert('no queda en verde aunque los centros cierren',
    s.unitsWithDiff === 0 && s.status === 'warning' && semaforoTierOf(s, 2) === 'warn');
  assert('el titular lo dice', s.headline.includes('FAL con diferencia de'));
}

// ── 3) Un ajuste en el haber de la misma cuenta resta ────────────────────────
{
  const ajuste = { ...falDe('1', 0, 'SANGUINETTI')[1], debe: null, haber: 5 };
  const res = correr([...sueldos, ...falDe('1', 47.5, 'SANGUINETTI'), ajuste]);
  assert('Debe − Haber: 47,50 − 5,00 = 42,50', casi(res.fal.conta, 42.5) && casi(res.fal.dif, 0));
}

// ── 4) Un solo lado lo trae: aviso, nunca una diferencia contra cero ─────────
{
  const sinConta = correr(sueldos);
  const s = summarizeRendVsAsiento(sinConta);
  assert('Contabilidad sin FAL: no se compara y avisa',
    sinConta.fal.conta === null && sinConta.fal.dif === null && /no se comparó/.test(sinConta.fal.aviso));
  assert('y no queda en verde', semaforoTierOf(s, 2) === 'warn' && s.headline.includes('FAL sin comparar'));

  const { falColumn, ...sinColumna } = REND;
  const sinRend = correr([...sueldos, ...falDe('1', 30, 'SANGUINETTI')], { map: sinColumna });
  assert('Rendimiento sin la columna FAL: no se compara y avisa',
    falColumn === 'FAL' && sinRend.fal.rend === null && sinRend.fal.dif === null && /columna FAL/.test(sinRend.fal.aviso));
}

// ── 5) Un mes sin FAL sale como siempre ──────────────────────────────────────
{
  const viejo = rend.map(({ FAL, ...r }) => r);
  const s = summarizeRendVsAsiento(correr(sueldos, { rendRows: viejo }));
  assert('sin FAL de ningún lado no hay cruce ni aviso', correr(sueldos, { rendRows: viejo }).fal === null);
  assert('y queda en verde', s.status === 'success' && s.semaforoFloor === null);
  assert('la columna FAL en 0 y la Contabilidad sin FAL tampoco avisa',
    correr(sueldos, { rendRows: rend.map(r => ({ ...r, FAL: 0 })) }).fal === null);
}

// ── 5 ter) El FAL como una columna más de la hoja "Resumen" del Excel (D-218) ──
{
  const { EXPORT_CONTRACTS } = await import('./js/exports/contracts.js');
  const claves = EXPORT_CONTRACTS.rend_vs_asiento.columns.map(c => c.key);
  const letraDe = key => String.fromCharCode(65 + claves.indexOf(key));
  assert('el FAL va antes del COSTO TOTAL, como en el reporte de Meta4',
    claves.slice(-6).join() === 'rFal,cFal,dFal,rTotal,cTotal,dTotal');

  const con = correr([...sueldos, ...falDe('1', 30, 'SANGUINETTI')]);
  const { filas, totalRow, notas } = resumenParaExcel(con);
  assert('cada centro lleva su FAL del Rendimiento', filas.map(f => f.rFal).join() === '30,12.5');
  assert('y CONTA y CTRL vacíos: ni repartidos ni en cero', filas.every(f => f.cFal === undefined && f.dFal === undefined));
  assert('el total lleva los dos lados y la diferencia',
    casi(totalRow.rFal.result, 42.5) && casi(totalRow.cFal, 30) && casi(totalRow.dFal.result, -12.5));
  for (const [r, c, d] of [['rFal', 'cFal', 'dFal'], ['rTotal', 'cTotal', 'dTotal'], ['rPrecio', 'cPrecio', 'dPrecio']]) {
    assert(`las fórmulas de ${d} apuntan a su propia columna`,
      totalRow[r].formula === `SUM(${letraDe(r)}3:${letraDe(r)}4)` && totalRow[d].formula === `${letraDe(c)}5-${letraDe(r)}5`);
  }
  assert('el COSTO TOTAL sigue sin el FAL y abajo lo dice',
    totalRow.rTotal.result === 1500 && notas.some(n => /COSTO TOTAL .* no incluye el FAL/.test(n)) && notas.some(n => /sin abrir por centro de costo/.test(n)));

  const unLado = resumenParaExcel(correr(sueldos));
  assert('sin FAL en la Contabilidad: CONTA y CTRL vacíos, y abajo dice que no se comparó',
    unLado.totalRow.cFal === null && unLado.totalRow.dFal === null && /^FAL sin comparar/.test(unLado.notas[0])
    && !unLado.notas.some(n => /se toma por total/.test(n)));

  // Una corrida guardada antes de D-218 trae el total y no el FAL de cada centro.
  const vieja = { ...con, rows: con.rows.map(({ rFal, ...f }) => f) };
  const v = resumenParaExcel(vieja);
  assert('una corrida vieja lleva el total como valor y no como suma de una columna vacía',
    casi(v.totalRow.rFal, 42.5) && v.notas.some(n => /volvé a correr/.test(n)));

  const sinFal = resumenParaExcel(correr(sueldos, { rendRows: rend.map(({ FAL, ...r }) => r) }));
  assert('un mes sin FAL: la columna vacía y ninguna nota',
    sinFal.totalRow.rFal === undefined && sinFal.totalRow.cFal === undefined && sinFal.notas.length === 0);
  const enCero = resumenParaExcel(correr(sueldos, { rendRows: rend.map(r => ({ ...r, FAL: 0 })) }));
  assert('con el FAL en 0 en todos los centros, el total también dice 0', enCero.totalRow.rFal.result === 0);
}

// ── 5 bis) El recorrido entero: desde el Excel, con el FAL sin centro ─────────
{
  const H = ['ID_EMPLEADO', 'NOMBRE', 'APELLIDO_1', 'ID_CONCEPTO', 'NOMBRE_LARGO', 'CUENTA_CONTAB',
    'ID_CONTA', 'ID_CENTRO_COSTO', 'CC_NOMBRE', 'DEBE', 'HABER', 'N_CUENTA_CONTABLE'];
  const aExcel = filas => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([H, ...filas]), 'CONTA');
    return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  };
  const { parsedRows, parseMetadata } = parseConta(aExcel([
    ['1', '', 'SANGUINETTI', '1003', 'SUELDO', 5208001, '', '', 'Asesoramiento', 1000, null, 'REMUNERACIONES'],
    ['2', '', 'FALCIONI',    '1003', 'SUELDO', 5208001, '', '', 'Sistemas',      500,  null, 'REMUNERACIONES'],
    ['1', '', 'SANGUINETTI', 6097, 'FAL', 2120002, 'Null', 'Null', 'Null', null, 30,   'SUSS'],
    ['1', '', 'SANGUINETTI', 6097, 'FAL', 1230013, 'Null', 'Null', 'Null', 30,   null, 'FONDO FAL'],
    ['2', '', 'FALCIONI',    6097, 'FAL', 2120002, 'Null', 'Null', null,   null, 12.5, 'SUSS'],
    ['2', '', 'FALCIONI',    6097, 'FAL', 1230013, 'Null', 'Null', null,   12.5, null, 'FONDO FAL'],
    // Una fila de sueldo sin centro: no puede colarse en ningún área.
    ['2', '', 'FALCIONI',    '1003', 'SUELDO', 5208001, '', '', 'Null', 777, null, 'REMUNERACIONES'],
  ]));
  assert('el lector cuenta 2 filas con CC y 5 sin CC', parseMetadata.totalRows === 2 && parseMetadata.descartadasSinCC === 5);
  const res = correr(parsedRows, { config: { ...CONFIG, legajoAreas: [{ legajo: '2', to: 'Sistemas' }] } });
  assert('el FAL sin centro llega al control y cierra (2 filas, 42,50)',
    res.fal.filas === 2 && casi(res.fal.conta, 42.5) && casi(res.fal.dif, 0));
  assert('lo demás sin centro no entra en ningún área',
    res.rows.every(r => casi(r.dPrecio, 0)) && res.ccsSoloEnConta.length === 0 && res.summary.noCategorizadas === 0);
}

// ── 5 ter) Una Contabilidad sin ninguna fila con centro no se da por buena ───
{
  const soloFal = { sin_cc: true, filas: 2, cuenta_contab: '1230013', id_concepto: '6097', debe: 42.5, haber: 0 };
  assert('sólo filas sin centro: error, no verde, aunque el FAL cierre', !!correr([soloFal]).error);
}

// ── 6) La config guardada ────────────────────────────────────────────────────
{
  assert('una config guardada sin FAL toma la semilla',
    JSON.stringify(resolveRvaConfig(CONFIG).fal) === JSON.stringify(DEFAULT_RVA_CONFIG.fal));
  const propia = { ...CONFIG, fal: { cuentas: ['999'], conceptos: ['6097'] } };
  assert('la cuenta que guardó el analista gana',
    correr([...sueldos, ...falDe('1', 42.5, 'SANGUINETTI')], { config: propia }).fal.conta === null);
}

// ── 7) La agrupación por defecto (D-128) ─────────────────────────────────────
{
  const signo = (cat, code) => DEFAULT_CONCEPT_CONFIG[cat].find(e => e.code === code)?.sign;
  assert('6110 y 6130 suman en CARGAS', signo('cargas', '6110') === 1 && signo('cargas', '6130') === 1);
  assert('6165 y 6166 restan en CARGAS', signo('cargas', '6165') === -1 && signo('cargas', '6166') === -1);
  assert('4089 y 4899 suman en PRECIO', signo('precio', '4089') === 1 && signo('precio', '4899') === 1);
  const codes = Object.values(DEFAULT_CONCEPT_CONFIG).flat().map(e => e.code);
  assert('ningún concepto está dos veces', new Set(codes).size === codes.length);
  const guardada = { precio: [], estimulo: [], cargas: [{ code: '6110', sign: -1 }], provMes: [], provCcss: [], fal: [] };
  assert('una agrupación guardada no se toca (D-039)',
    agrupacionDeCorrida(guardada).cargas.length === 1 && agrupacionDeCorrida(guardada).cargas[0].sign === -1);
}

console.log(`\n${ok} pasaron, ${fail} fallaron`);
if (fail > 0) process.exit(1);
