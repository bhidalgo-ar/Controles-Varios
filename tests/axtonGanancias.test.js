// axtonGanancias.test.js — Ganancias: lo liquidado contra lo tomado, con los reportes de Axton
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/axtonGanancias.test.js
//
// Contrato: specs/importador-paquete-axton.md, «Ganancias». Los datos son inventados; lo que se
// reproduce es la forma de los reportes.

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;
globalThis.document = { addEventListener: () => {} };

const { leerCarpetaAxton, leerArchivoAxton, empresasDe } = await import('./js/parsers/axtonPaqueteParser.js');
const { armarTablasAxton, evaluarAxton, resultadoEnAxton } = await import('./js/controls/axtonPaquete.js');
const { armarPaquete, runM4pGanancias, summarizeM4pGanancias, columnasDe } = await import('./js/controls/meta4Paquete.js');
const { renglonesDelConcepto } = await import('./js/controls/axtonGanancias.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');

let ok = 0, fail = 0;
function assert(desc, val, extra) {
  if (val) { console.log('✓', desc); ok++; }
  else     { console.error('✗', desc, extra === undefined ? '' : JSON.stringify(extra)); fail++; }
}
function xlsx(aoa) {
  const wb = XLSXmod.utils.book_new();
  XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(aoa), 'Hoja1');
  return new Uint8Array(XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' }));
}

// ── Fixtures ────────────────────────────────────────────────────────────────

const REM = 'Remunerativos', EXE = 'Exentos', RET = 'Retención', PAT = 'Patronales';
const BRUTO = 'Rem. Gravada por Gcias (Ac1100 o Ac1101)', NO_HAB = 'Retribuciones no habituales (Ac1107)', T_SAC = 'SAC (Ac1108 o AC1109)';
/** código → [nombre, grupo, Ganancias, tipo, excluye SAC teórico]; sin los tres últimos, no está en el Reporte de conceptos. */
const CONCEPTOS = {
  1000: ['Sueldo Basico', REM, 'Si', BRUTO], 1400: ['Premio', REM, 'Si', BRUTO], 1500: ['Premio nuevo', REM],
  2251: ['Descuento Vacaciones', REM, 'Si', ''], 2505: ['Bono', REM, 'Si', BRUTO, 'Si'], 2800: ['SAC', REM, 'Si', T_SAC], 2910: ['SAC s/Bono', REM, 'Si', BRUTO],
  1900: ['Gratificacion', REM, 'No', ''], 502005: ['Guarderia', EXE, 'Si', NO_HAB, 'Si'], 503818: ['Suma no remunerativa', EXE, 'Si', BRUTO],
  600000: ['Cuota Sindical', RET, 'Si', ''], 605110: ['JUBILACION', RET, 'Si', 'Aportes a fondos de jub (Ac1120)'],
  605130: ['OBRA SOCIAL', RET, 'Si', 'Aportes a obra sociales (Ac1122)'], 609995: ['Impuesto a los Ingresos Personales', RET, 'Si', 'Retencion Ganancia (Ac1150)'],
  880011: ['Contribucion Jubilacion', PAT, 'No', ''],
};
const PERSONAS = { 1: 'SANGUINETTI JAVIER', 2: 'FALCIONI JULIO CESAR', 3: 'ERVITI WALTER', 4: 'CVITANICH DARIO' };
const recibo = (legajo, items, desc = 'Mensuales 11-2026', tipo = 'Mensual') => ({ legajo, items, desc, tipo });
const de = (r, grupo) => Object.entries(r.items).reduce((t, [c, v]) => t + (CONCEPTOS[c][1] === grupo ? v : 0), 0);

const totales = (recibos) => xlsx([
  ['Legajo', 'Apellido y Nombre', 'Ingreso', 'Egreso', 'Grupo', 'Nro', 'Concepto', 'Cant 11/2026', 'Importe 11/2026', 'Liquidacion'],
  ...recibos.flatMap(r => Object.entries(r.items).map(([c, v]) => [r.legajo, PERSONAS[r.legajo], '01/03/2020', null, CONCEPTOS[c][1], Number(c), CONCEPTOS[c][0], 1, v, `Liquidación: ${r.tipo} - ${r.desc} - (c)`])),
]);
const tabulado = (recibos, { deja = [] } = {}) => {
  const cods = [...new Set(recibos.flatMap(r => Object.keys(r.items)))].filter(c => !deja.includes(Number(c)));
  return xlsx([
    ['Legajo', 'Apellido y Nombre', 'F.R.P.', 'Ingreso', 'Egreso', 'Bruto', null, 'Retenciones', null, 'Exento', null, 'Neto', null, ...cods.flatMap(c => [`${c} - ${CONCEPTOS[c][0]}`, null]), 'liquidacion'],
    [null, null, null, null, null, ...['Bruto', 'Ret', 'Exe', 'Neto', ...cods].flatMap(() => ['Cant', 'Imp']), null],
    ...recibos.map(r => [r.legajo, PERSONAS[r.legajo], '30/11/2026', '01/03/2020', null, 1, de(r, REM), 1, de(r, RET), 1, de(r, EXE), 1, de(r, REM) + de(r, EXE) - de(r, RET),
      ...cods.flatMap(c => [r.items[c] === undefined ? null : 1, r.items[c] ?? null]), `${r.tipo} Noviembre 2026 (${r.desc}) - (c)`]),
  ]);
};
const conceptosGanancias = (cambios = {}) => xlsx([
  ['Reporte de conceptos ganancias'],
  ['Empresa Administrada:', 'CLIENTE DE PRUEBA SA', 'Usuario', 'erviti', 'Fecha', '01/12/2026 10:00:00'],
  ['Numero', 'Concepto', 'Reducido', 'Tipo', 'Grupo', 'Ganancias', 'Tipo Ing/Ded', 'Excluye SAC T.', 'Prorratea'],
  ...Object.entries({ ...CONCEPTOS, ...cambios }).filter(([, c]) => c[2]).map(([cod, [n, g, si, tipo, exc]]) => [cod, n, '', 'De Carga', g, si, tipo, exc || 'No', 'No']),
]);
const NOMBRES_ACUM = { 1100: 'Bruto para ganancias', 1101: 'No Remunerativo gravado por IIGG', 1107: 'Retribuciones no habituales', 1109: 'SAC segunda cuota', 1120: 'jubilación', 1121: 'sindicato', 1122: 'obra social', 1123: 'Medicina prepaga', 1137: 'Excluye del SAC teorico', 1150: 'Retenciones efectuadas' };
/** porLegajo: { legajo: { acumulador: importe | [uno por liquidación] } } */
const acumuladores = (porLegajo) => xlsx([
  ['Legajo', 'Apellido y Nombre', 'CUIL', 'Ingreso', 'Egreso', 'Nro', 'Acumulador', 'Operacion', 'Valor', 'Empresa'],
  ...Object.entries(porLegajo).flatMap(([l, acs]) => Object.entries(acs).flatMap(([n, v]) => [
    [l, PERSONAS[l], null, '01/03/2020', null, Number(n), NOMBRES_ACUM[n], 'SUMA', 9999999, 'PRUEBA'],
    ...[v].flat().map(x => [l, PERSONAS[l], null, '01/03/2020', null, Number(n), NOMBRES_ACUM[n], null, x, 'PRUEBA']),
  ])),
]);
const formulario = (legajo, acs, { periodo = '11/2026', retiene = 0 } = {}) => [
  ['CLIENTE DE PRUEBA S.A.', null, null, null, 'C.U.I.T:XX', null, null, null, 'Fecha:02/12/2026'],
  ['Control de Retención del Impuesto a las Ganancias', null, null, null, `Periodo:${periodo}`, null, null, null, 'Tabla:noviembre 2026'],
  [`Empleado:${legajo} - ${PERSONAS[Number(legajo)]}`, null, null, null, 'Liquidacion:Mensual - Mensuales 11-2026'],
  ['Rubro', 'Inc', 'Detalle', 'Imp. 572', 'Anterior', 'Actual', 'Total', 'Tope', 'Determinado', 'Importes'],
  [1, 'a', 'Empresa actual'],
  ...['1100', '1101', '1107', '1108', '1109', '1120', '1121', '1122'].map(n => [null, null, `Renglon ${NOMBRES_ACUM[n] || 'SAC'} Ac${n}`, null, 5000000, acs[n] ?? 0, 5000000 + (acs[n] ?? 0)]),
  [11, null, 'A retener s/RG 2437/2008 ART 7: (Todos)', 100, null, '100 * 35,00% =', 35, null, retiene],
  [null, null, 'Excluye del SAC teorico (Ac1137)', 777],
  [],
];

const EN_REGLA = [
  recibo('1', { 1000: 1000000, 2251: -100000, 503818: 50000, 600000: 20000, 605110: 110000, 605130: 30000, 880011: 160000 }),
  recibo('2', { 1000: 2000000, 1400: 200000, 2800: 300000, 502005: 40000, 605110: 220000, 605130: 60000, 609995: 90000 }),
  recibo('3', { 1000: 1500000, 605110: 165000, 605130: 45000 }),
];
const TOMADO = {
  1: { 1100: 900000, 1101: 50000, 1120: 110000, 1121: 20000, 1122: 30000 },
  2: { 1100: 2200000, 1107: 40000, 1109: 300000, 1120: 220000, 1122: 60000, 1137: 40000, 1150: 90000 },
  3: { 1100: 1500000, 1120: 165000, 1122: 45000 },
};
const cambiar = (l, x) => ({ ...TOMADO, [l]: { ...TOMADO[l], ...x } });

function correr({ recibos = EN_REGLA, tomado = TOMADO, archivos, conceptos = conceptosGanancias(), clave } = {}) {
  const files = archivos || [
    { name: 'tot.xlsx', bytes: totales(recibos) }, { name: 'tab.xlsx', bytes: tabulado(recibos) },
    { name: 'con.xlsx', bytes: conceptos }, { name: 'acu.xlsx', bytes: acumuladores(tomado) },
  ];
  const carpeta = leerCarpetaAxton(files);
  const armado = armarTablasAxton(carpeta, { period: '2026-11', legajoKeyMode: clave });
  const carga = { sistema: 'axton', tablas: armado.tablas, faltantesPorTabla: {}, leidos: carpeta.leidos };
  const paquete = armarPaquete(armado.tablas, { legajoKeyMode: clave });
  const estado = evaluarAxton('m4p_ganancias', { armado, carga, paquete, period: '2026-11' });
  const res = resultadoEnAxton('m4p_ganancias', runM4pGanancias([], [], { paquete, period: '2026-11', carga }), armado, '2026-11');
  return { carpeta, armado, estado, res, marcadas: (res.filas || []).filter(f => f.alerta), avisos: (res.filas || []).filter(f => f.aviso) };
}

// ── Los lectores ────────────────────────────────────────────────────────────
{
  const leer = (bytes) => leerArchivoAxton({ name: 'x.xlsx', bytes });
  const con = leer(conceptosGanancias());
  assert('reconoce el Reporte de conceptos ganancias, sin columna Legajo', con.reporte === 'conceptosGanancias' && !con.error, con.error);
  assert('lee la empresa, la fecha y las marcas de cada concepto', con.dato.empresa === 'CLIENTE DE PRUEBA SA' && con.dato.fecha === '01/12/2026 10:00:00'
    && con.dato.filas.find(c => c.codigo === '502005').excluyeSac === true && con.dato.filas.find(c => c.codigo === '1900').ganancias === false);
  const acu = leer(acumuladores(TOMADO));
  assert('reconoce el Reporte de Acumuladores y deja afuera lo que venía acumulado (SUMA)', acu.reporte === 'acumuladores' && acu.period === null
    && acu.dato.filas.length === 15 && !acu.dato.filas.some(f => f.importe === 9999999), acu.error);
  const ctl = leer(xlsx([...formulario('0001', { 1100: 900000 }, { retiene: -5000 }), ...formulario('0002', { 1100: 10 })]));
  assert('el Control de Ganancias dice su mes y trae la columna Actual', ctl.reporte === 'controlGanancias' && ctl.period === '2026-11'
    && ctl.dato.filas.find(f => f.legajo === '0001' && f.acumulador === '1100').importe === 900000, ctl.error);
  assert('la retención es lo determinado, y una devolución queda negativa', ctl.dato.filas.find(f => f.legajo === '0001' && f.acumulador === '1150').importe === -5000);
  assert('un renglón que no informa el mes no entra como cero', !ctl.dato.filas.some(f => f.acumulador === '1137'));
  assert('un Control de Ganancias de dos meses no se acepta', /más de un mes/.test(leer(xlsx([...formulario('1', {}), ...formulario('2', {}, { periodo: '10/2026' })])).error));
  const corrido = formulario('1', { 1100: 1 }); corrido[3] = ['Rubro', 'Inc', 'Detalle', 'Anterior', 'Actual', 'Total'];
  assert('ni uno con las columnas en otro lugar', /«Actual» y «Determinado»/.test(leer(xlsx(corrido)).error));
  const ilegible = formulario('1', { 1100: 'S/D' });
  assert('ni uno con un importe que no se puede leer', /no se pueden leer \(legajo 1/.test(leer(xlsx(ilegible)).error));
  assert('sólo lo acumulado de antes no es el mes', /nada del mes/.test(leer(xlsx([['Legajo', 'Nro', 'Acumulador', 'Operacion', 'Valor'], ['1', 1100, 'Bruto', 'SUMA', 5]])).error));
  const dos = leerCarpetaAxton([{ name: 'a.xlsx', bytes: acumuladores(TOMADO) }, { name: 'b.xlsx', bytes: acumuladores(TOMADO) }]);
  assert('dos Reportes de Acumuladores no se suman: no dicen de qué mes son', dos.errores.length === 1 && /hay dos Reporte de Acumuladores/.test(dos.errores[0]) && dos.leidos.length === 0 && dos.ganancias.acumuladores === null);
}

// ── A qué renglón va un concepto ────────────────────────────────────────────
{
  const va = (grupo, tipo, extra = {}) => renglonesDelConcepto({ ganancias: true, grupo, tipo, excluyeSac: false, ...extra })?.join();
  assert('«Ac1100 o Ac1101»: el remunerativo al bruto y el exento al no remunerativo', va('rem', BRUTO) === '1100' && va('exe', BRUTO) === '1101');
  assert('el SAC de las dos cuotas es un solo renglón', va('rem', T_SAC) === '1108');
  assert('sin tipo, por el grupo: bruto, no remunerativo, sindicato', va('rem', '') === '1100' && va('exe', '') === '1101' && va('ret', '') === '1121');
  assert('el que se excluye del SAC teórico suma además ahí', va('exe', NO_HAB, { excluyeSac: true }) === '1107,1137');
  assert('el código con un espacio en el medio también se lee', va('ret', 'Devolución cuota Decreto (Ac 1152)') === '1152');
  assert('el que no entra a Ganancias no va a ninguno, y el que no está en el reporte no se sabe', renglonesDelConcepto({ ganancias: false, tipo: '', grupo: 'rem' }).length === 0 && renglonesDelConcepto(undefined) === null);
}

// ── El control ──────────────────────────────────────────────────────────────
{
  const r = correr();
  assert('con los cuatro reportes puede correr', r.estado.estado === 'listo', r.estado);
  assert('si Ganancias tomó lo liquidado, no marca a nadie', !r.res.error && r.marcadas.length === 0 && r.res.conteos.evaluados === 3 && !r.avisos.length, r.res.filas);
  assert('sale en verde', summarizeM4pGanancias(r.res).status === 'success');
  assert('las notas dan los totales de control de los dos lados', r.res.notas.some(n => /1100 Bruto, 4\.600\.000,00 y 4\.600\.000,00/.test(n)), r.res.notas);
  assert('y la prueba de que el Reporte de Acumuladores es del mes', r.res.notas.some(n => /jubilación coincide en 3 de 3/.test(n)));
}
{
  const r = correr({ tomado: cambiar(2, { 1100: 2000000 }) });
  const [f] = r.marcadas;
  assert('un concepto que Ganancias no tomó: una fila, con el concepto y la diferencia', r.marcadas.length === 1 && f.legajo === '2' && f.renglon === '1100 Bruto' && f.dif === -200000 && f.caso === '1400 Premio: no se tomó en 1100 Bruto', r.marcadas);
  assert('cuenta el legajo una vez', r.res.conteos.alertas === 1 && r.res.legajosAlerta.join() === '2');
  assert('las columnas de la planilla y del Excel muestran los dos lados', columnasDe(r.res).map(c => c.csv(f)).join('|').startsWith('2|1100 Bruto|2.200.000,00|2.000.000,00|-200.000,00|'), columnasDe(r.res).map(c => c.csv(f)));
}
{
  // Dos liquidaciones en el mes: los dos lados se suman por legajo.
  const quincenas = [recibo('1', { 1000: 400000, 605110: 44000 }, '1ra quinc 11-2026'), recibo('1', { 1000: 500000, 605110: 55000 }, '2da quinc 11-2026'), EN_REGLA[1], EN_REGLA[2]];
  const r = correr({ recibos: quincenas, tomado: { ...TOMADO, 1: { 1100: [400000, 500000], 1120: [44000, 55000] } } });
  assert('con dos quincenas se suma cada lado antes de comparar', r.marcadas.length === 0 && r.res.conteos.evaluados === 3, r.marcadas);
  const ceros = correr({ tomado: { '001': TOMADO[1], '002': TOMADO[2], '003': TOMADO[3] } });
  assert('el legajo con ceros adelante es el mismo', ceros.marcadas.length === 0 && ceros.res.conteos.evaluados === 3, ceros.marcadas);
}
{
  const nuevo = [...EN_REGLA.slice(0, 2), recibo('3', { 1000: 1500000, 1500: 80000, 605110: 165000, 605130: 45000 })];
  const r = correr({ recibos: nuevo, tomado: cambiar(3, { 1100: 1580000 }) });
  assert('un concepto que no está en el reporte no se suma: se marca y se nombra', r.marcadas.length === 1 && r.marcadas[0].dif === 80000 && /^1500 Premio nuevo: se tomó en/.test(r.marcadas[0].caso), r.marcadas);
  assert('y sale en los conceptos para revisar, así que no queda verde', r.avisos.length === 1 && /No está en el Reporte de conceptos/.test(r.avisos[0].obs) && summarizeM4pGanancias(r.res).status === 'warning');
  // Con el mismo importe en otro concepto, manda el que no está en el reporte.
  const empate = [...EN_REGLA.slice(0, 2), recibo('3', { 1000: 1500000, 1400: 80000, 1500: -80000, 605110: 165000, 605130: 45000 })];
  const e = correr({ recibos: empate, tomado: cambiar(3, { 1100: 1500000 }) });
  assert('si dos conceptos dan el importe, se nombra el que no está en el reporte', e.marcadas.length === 1 && /^1500 Premio nuevo/.test(e.marcadas[0].caso), e.marcadas);
}
{
  const conBono = [...EN_REGLA.slice(0, 2), recibo('3', { 1000: 1500000, 2910: 70000, 1900: 10000, 605110: 165000, 605130: 45000 })];
  const r = correr({ recibos: conBono, tomado: cambiar(3, { 1100: 1570000 }) });
  assert('un SAC que va a bruto y un remunerativo que no entra no dan diferencia, y se avisan', r.marcadas.length === 0 && r.avisos.length === 2
    && r.avisos.some(f => /2910/.test(f.renglon) && /no al renglón del SAC/.test(f.obs)) && r.avisos.some(f => /1900/.test(f.renglon) && /no entrar a Ganancias/.test(f.obs)), r.avisos);
  assert('fuera de la cuenta de legajos, en amarillo', r.res.conteos.alertas === 0 && /2 conceptos para revisar/.test(r.res.fueraDeLegajo[0]) && summarizeM4pGanancias(r.res).semaforoFloor === 'warn');
  const ley = correr({ conceptos: conceptosGanancias({ 605110: ['JUBILACION', RET, 'No', ''] }), tomado: { 1: { ...TOMADO[1], 1120: 0 }, 2: { ...TOMADO[2], 1120: 0 }, 3: { ...TOMADO[3], 1120: 0 } } });
  assert('una retención de ley que no entra se avisa aunque los dos lados den igual', ley.marcadas.length === 0 && ley.avisos.some(f => /605110/.test(f.renglon) && /Tendría que ir a 1120/.test(f.obs)), ley.res);
}
{
  const r = correr({ tomado: cambiar(2, { 1122: 45000, 1123: 15000 }) });
  assert('la obra social que pasó a medicina prepaga no se marca, y se dice', r.marcadas.length === 0 && r.res.notas.some(n => /1 legajo tiene parte de la obra social/.test(n)), r.marcadas);
  const s = correr({ tomado: cambiar(2, { 1122: 45000, 1123: 14000 }) });
  assert('si no es por el mismo importe, se marca', s.marcadas.length === 1 && s.marcadas[0].renglon === '1122 Obra social');
}
{
  const { 3: _sin, ...sinErviti } = TOMADO;
  const r = correr({ tomado: { ...sinErviti, 4: { 1100: 700000 } } });
  assert('quien cobró y no está en Ganancias, y quien está y no cobró, son una fila cada uno', r.marcadas.length === 2 && r.marcadas.every(f => f.renglon === 'Todos' && f.dif === null)
    && /1000 Sueldo Basico/.test(r.marcadas[0].obs) && r.marcadas[1].legajo === '4' && r.res.conteos.evaluados === 4, r.marcadas);
}
{
  const otroMes = { 1: { 1100: 1, 1120: 1 }, 2: { 1100: 1, 1120: 1 }, 3: { 1100: 1500000, 1120: 165000 } };
  const r = correr({ tomado: otroMes });
  assert('un Reporte de Acumuladores de otro mes no se compara', /no parece ser del mes/.test(r.res.error) && /1 de 3 legajos/.test(r.res.error) && summarizeM4pGanancias(r.res).sinControlar === true, r.res);
}
{
  const formularios = Object.entries(TOMADO).flatMap(([l, acs]) => formulario(l, acs, { retiene: acs[1150] || 0 }));
  const r = correr({ archivos: [{ name: 'tot.xlsx', bytes: totales(EN_REGLA) }, { name: 'tab.xlsx', bytes: tabulado(EN_REGLA) }, { name: 'con.xlsx', bytes: conceptosGanancias() }, { name: 'ctl.xlsx', bytes: xlsx(formularios) }] });
  assert('sin el de Acumuladores corre con el Control de Ganancias y da lo mismo', r.estado.estado === 'listo' && r.marcadas.length === 0 && r.res.conteos.evaluados === 3, r.res);
  assert('y dice qué renglón ese reporte no trae', r.res.notas.some(n => /no trae 1137/.test(n)), r.res.notas);
}
{
  const falta = correr({ archivos: [{ name: 'tab.xlsx', bytes: tabulado(EN_REGLA, { deja: [1400] }) }] });
  assert('sin los reportes dice cuáles bajar, todos juntos', falta.estado.estado === 'no_puede' && ['Totales de Concepto', 'Reporte de conceptos ganancias', 'Reporte de Acumuladores'].every(x => falta.estado.motivos[0].includes(x)), falta.estado);
  assert('un Tabulado al que le faltan conceptos no alcanza', !falta.armado.tablas.ganancias_liquidado);
}

// ── Lo que encontró la auditoría ────────────────────────────────────────────
{
  const r = correr({ conceptos: conceptosGanancias({ 502005: ['Guarderia', EXE, 'No', ''] }), tomado: cambiar(2, { 1137: 0 }) });
  assert('lo tomado en un renglón al que no va ningún concepto se avisa con su legajo', r.marcadas.length === 0 && r.avisos.some(f => /1107/.test(f.renglon) && f.tomado === 40000 && /1 legajo: 2\./.test(f.obs))
    && r.res.fueraDeLegajo.some(t => /1107/.test(t)) && summarizeM4pGanancias(r.res).semaforoFloor === 'warn', r.res);
}
{
  const r = correr({ tomado: cambiar(1, { 1120: 99000 }) });
  assert('con la jubilación igual en 2 de 3 corre, pero no afirma que sea el mes y sale en amarillo o peor', !r.res.error && r.res.notas.some(n => /2 de 3 legajos: no alcanza para asegurar/.test(n))
    && r.res.fueraDeLegajo.some(t => /no se pudo confirmar/.test(t)), r.res.notas);
}
{
  CONCEPTOS[605133] = ['Descuento Prepaga', RET, 'Si', 'Medicina prepaga (Ac1123)'];
  const recibos = EN_REGLA.map(x => (x.legajo === '3' ? recibo('3', { ...x.items, 605133: 45000 }) : x));
  const r = correr({ recibos, tomado: cambiar(3, { 1122: 0, 1123: 45000 }) });
  assert('la prepaga que sale de un concepto no tapa una obra social que no se tomó', r.marcadas.length === 1 && r.marcadas[0].renglon === '1122 Obra social', r.res);
  delete CONCEPTOS[605133];
  const s = correr({ tomado: cambiar(2, { 1122: 40000, 1123: 15000 }) });
  assert('prepaga más otra diferencia: dice cuánto queda sin explicar', /tomó 15\.000,00, que Axton saca de la obra social: quedan -5\.000,00/.test(s.marcadas[0].obs), s.marcadas);
}
{
  const leer = (bytes) => leerArchivoAxton({ name: 'x.xlsx', bytes });
  assert('un importe ilegible del Reporte de Acumuladores corta y dice la celda', /1 importe que no se puede leer \(celda I3 «S\/D»\)/.test(leer(acumuladores(cambiar(1, { 1100: 'S/D' }))).error), leer(acumuladores(cambiar(1, { 1100: 'S/D' }))).error);
  const dos = correr({ archivos: [{ name: 'tot.xlsx', bytes: totales(EN_REGLA) }, { name: 'tab.xlsx', bytes: tabulado(EN_REGLA) }, { name: 'con.xlsx', bytes: conceptosGanancias() },
    { name: 'ctl.xlsx', bytes: xlsx([...formulario('1', { 1100: 5 }), ...formulario('1', { 1100: 9 })]) }] });
  assert('con dos formularios del mismo legajo no corre: no se sabe si uno incluye al otro', dos.estado.estado === 'no_puede' && /más de un formulario de un mismo legajo \(1\)/.test(dos.estado.motivos[0]) && !dos.armado.tablas.ganancias_tomado, dos.estado);
  const repetido = [['Numero', 'Concepto', 'Grupo', 'Ganancias', 'Tipo Ing/Ded', 'Excluye SAC T.', 'Prorratea'], [1000, 'Sueldo', REM, 'Si', BRUTO, 'No', 'No'], [1000, 'Sueldo', REM, 'No', '', 'No', 'No']];
  assert('un concepto repetido con marcas distintas corta', /dos veces el concepto 1000/.test(leer(xlsx(repetido)).error));
}
{
  const e = (...xs) => empresasDe(xs.map(empresa => ({ empresa })));
  assert('la misma empresa escrita de dos formas es una', e('PRUEBA S.R.L.', 'PRUEBA SRL COD', null).length === 1);
  assert('un reporte de otro cliente se nota', e('PRUEBA S.R.L.', 'OTRA EMPRESA SA').length === 2);
}
{
  const recibos = [...EN_REGLA, recibo('4', { 1500: 80000 })];
  const r = correr({ recibos, tomado: { ...TOMADO, 4: { 1100: 80000 } } });
  assert('quien cobró sólo algo que no está en el reporte: lo nombra y no dice que no tiene recibo', /1500 Premio nuevo 80\.000,00/.test(r.marcadas[0]?.obs) && !/ningún recibo/.test(r.marcadas[0].obs), r.marcadas);
}
{
  const sinRet = EN_REGLA.map(x => recibo(x.legajo, Object.fromEntries(Object.entries(x.items).filter(([c]) => CONCEPTOS[c][1] !== RET))));
  const con = (tot) => correr({ archivos: [{ name: 'tot.xlsx', bytes: totales(tot) }, { name: 'tab.xlsx', bytes: tabulado(EN_REGLA) }, { name: 'con.xlsx', bytes: conceptosGanancias() }, { name: 'acu.xlsx', bytes: acumuladores(TOMADO) }] });
  const r = con(sinRet);
  assert('con un Totales al que le faltan las retenciones no corre, y dice por qué', r.estado.estado === 'no_puede' && /en 3 de 3 recibos/.test(r.estado.motivos.join()), r.estado);
  const uno = con([sinRet[0], EN_REGLA[1], EN_REGLA[2]]);
  assert('si le pasa a un solo legajo, corre y lo dice en su fila', uno.estado.estado === 'listo' && uno.marcadas.length > 0 && uno.marcadas.every(f => f.legajo === '1' && /no suman lo que dice el Tabulado/.test(f.obs)), uno.marcadas);
}

{
  const r = correr({ tomado: cambiar(1, { 1123: 500000 }) });
  assert('una prepaga que no sale de la obra social se avisa', r.marcadas.length === 0 && r.avisos.some(f => /^1123/.test(f.renglon) && f.tomado === 500000 && /1 legajo: 1\./.test(f.obs)), r.res);
  CONCEPTOS[605133] = ['Descuento Prepaga', RET, 'Si', 'Medicina prepaga (Ac1123)'];
  const s = correr({ tomado: cambiar(2, { 1122: 45000, 1123: 15000 }) });
  assert('si el cliente tiene un concepto de prepaga, lo que pasó de obra social tampoco se marca', s.marcadas.length === 0 && s.res.notas.some(n => /1 legajo tiene parte/.test(n)), s.marcadas);
  delete CONCEPTOS[605133];
}
{
  // El Totales no trae el premio de un legajo y Ganancias tampoco lo tomó: los dos lados dan igual.
  const sinPremio = EN_REGLA.map(x => (x.legajo === '2' ? recibo('2', { ...x.items, 1400: 0 }) : x));
  const con = (tomado, tot = sinPremio, tab = EN_REGLA) => correr({ archivos: [{ name: 'tot.xlsx', bytes: totales(tot) }, { name: 'tab.xlsx', bytes: tabulado(tab) }, { name: 'con.xlsx', bytes: conceptosGanancias() }, { name: 'acu.xlsx', bytes: acumuladores(tomado) }] });
  const r = con(cambiar(2, { 1100: 2000000 }));
  assert('un recibo que no cierra no sale en verde aunque los dos lados den igual', r.marcadas.length === 0 && summarizeM4pGanancias(r.res).semaforoFloor === 'warn' && r.avisos.some(f => /1 legajo: 2\./.test(f.obs)), r.res);
  const conGrati = (rs) => rs.map(x => (x.legajo === '2' ? recibo('2', { ...x.items, 1900: 200000 }) : x));
  const s = con(TOMADO, conGrati(sinPremio), conGrati(EN_REGLA));
  assert('y si la diferencia tiene explicación, igual lo dice en la fila', /1900 Gratificacion/.test(s.marcadas[0]?.obs) && /no suman lo que dice el Tabulado/.test(s.marcadas[0].obs), s.marcadas);
}
{
  const r = correr({ conceptos: conceptosGanancias({ 605110: ['JUBILACION', RET] }) });
  assert('si falta la jubilación en el Reporte de conceptos, corre con aviso y no culpa al mes', !r.res.error && r.avisos.some(f => /605110/.test(f.renglon)), r.res);
  CONCEPTOS[605120] = ['LEY 19032', RET, 'Si', 'Aportes a fondos de jub (Ac1120)'];
  const recibos = EN_REGLA.map(x => recibo(x.legajo, { ...x.items, 605120: 7000 }));
  const s = correr({ recibos, conceptos: conceptosGanancias({ 605120: ['LEY 19032', RET] }), tomado: Object.fromEntries(Object.entries(TOMADO).map(([l, a]) => [l, { ...a, 1120: a[1120] + 7000 }])) });
  assert('y si falta sólo la ley 19.032, dice que el que hay que bajar es el de conceptos', /605120 LEY 19032 no va a 1120/.test(s.res.error) && /Bajá de nuevo el de conceptos/.test(s.res.error), s.res);
  delete CONCEPTOS[605120];
}
{
  const recibos = [...EN_REGLA, recibo('4', { 1000: 100000, 2251: -100000 })];
  const r = correr({ recibos, tomado: { ...TOMADO, 4: { 1100: 100000 } } });
  assert('conceptos que se anulan: no dice que no entran a Ganancias a secas', /suma cero/.test(r.marcadas[0]?.obs), r.marcadas);
}

const ctrl = CONTROL_REGISTRY.m4p_ganancias;
assert('en el registry, con run, summarize y render', ctrl?.paquete === true && [ctrl.run, ctrl.summarize, ctrl.renderResults].every(f => typeof f === 'function'));

console.log(`\n${ok} OK, ${fail} con error`);
if (fail) process.exit(1);
