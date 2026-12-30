// meta4GananciasFilas.test.js — Ganancias con el paquete de Meta4: el impuesto recalculado y contra los meses anteriores
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4GananciasFilas.test.js
//
// Contrato: specs/importador-paquete-meta4.md §17. La cuenta de los dos controles se prueba en gananciasRecalculo.test.js;
// acá, que con las tablas de Meta4 lleguen las filas que esa cuenta espera. Los datos son inventados.

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;
globalThis.document = { addEventListener: () => {} };

const { armarPaquete, evaluarNecesidades, runM4pGananciasImpuesto, runM4pGananciasVariaciones, summarizeM4pGananciasImpuesto, summarizeM4pGananciasVariaciones } = await import('./js/controls/meta4Paquete.js');
const { filasDeGanancias } = await import('./js/controls/meta4GananciasFilas.js');
const { recalcular } = await import('./js/controls/gananciasImpuesto.js');
const { FINAL_PRIMER_SEMESTRE, JULIO_SIN_TABLA_NUEVA, deduccionesDeTabla } = await import('./js/controls/gananciasTablas.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { legajosAlertaIncoherente } = await import('./tests/helpers/legajosAlerta.js');
const { vigilar, sinDeclarar } = await import('./tests/helpers/tablasLeidas.js');
const { NOV, NOMBRES, cuil, r2, xml, zip } = await import('./tests/helpers/ganancias.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else     { console.error('✗', desc, detalle === undefined ? '' : JSON.stringify(detalle)); fail++; }
}
const cerca = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.015;

// ── Las tablas del paquete ──────────────────────────────────────────────────

const TOTALES = { 1: 'Haberes', 3: 'Conceptos Tributables (Impuesto)', 5: 'Conceptos Exentos  (Impuesto)', 27: 'Total Mensual Seguro Sepelio', 28: 'Total Mensual Seguro Vida', 32: 'IG Total diferencia plan de salud', 50: 'Haberes Imp. Prorr. con  Aporte', 55: 'S.A.C. Pagados' };
/** código → [nombre, columna, totales a los que suma] */
const CONCEPTOS = {
  1003: ['Sueldo Base', 'SUELDO', [1, 3]], 1141: ['Bono', 'BONO', [1, 50]], 3613: ['S.A.C. 1er. Semestre', 'SAC1', [1, 55]], 1700: ['Reintegro Home Office', 'HOME', [1, 5]], 1710: ['Viaticos exentos', 'VIATICOS', [1, 5]],
  8100: ['Seguro de Vida', 'SEG_VIDA', [28]], 8110: ['Sepelio', 'SEPELIO', [27]], 5010: ['Impuesto a las Ganancias', 'IMPUESTO', []], 4999: ['Total conceptos gravados', 'TOT_CON_IMP', []],
  6005: ['Jubilacion', 'TOT_JUB', []], 7545: ['Total Mensual Diferencia de Plan Medico', 'TOT_M_DIF_PLAN', []], 6015: ['Total jubilacion IG', 'TOT_JUBILACION', []],
};
const DE_GANANCIAS = ['IG_TOT_C_IM_ST', 'IG_TOT_JUB_ST', 'IG_T_19032_ST', 'IG_TOT_OB_S_ST', 'IG_RET_PRES', 'IG_SAC_PRES', 'IG_G_NO_IMP', 'IG_DED_ESP', 'BASE_IMPUESTO', 'IMPUESTO_TOTAL', 'ACM_IMPUESTO', 'IG_HIJOS_REM', 'IG_CONYUGE_REM',
  'IG_OCARGAS_REM', 'IG_CMASIS_REMUN', 'IG_SEGURO_REMUN', 'IG_CUOT_PRORRA', 'IG_PROR_AC', 'BASE_ANT_EMP', 'TOT_LEY_19032', 'TOT_OBRA_SOC', 'TOTAL_P_SAC', 'SAC_IMPO', 'IMP_D_IN_HIP_ST', 'IG_DEB_CRED_BAN', 'IMP_ANT_EMP', 'INT_CRED_HIPOT'];
const bitmap = (ids) => Array.from({ length: 60 }, (_, i) => (ids.includes(i + 1) ? '1' : '0')).join('');
const BASE = {
  conceptos: Object.entries(CONCEPTOS).map(([ID_CONCEPTO, [NOMBRE_LARGO, N_ACUMULADO]]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO })),
  totales: Object.entries(TOTALES).map(([id, N_TOTAL]) => ({ ID_TOTAL: id.padStart(2, '0'), N_TOTAL })),
  normas: Object.entries(CONCEPTOS).map(([ID_CONCEPTO, [,, suma]]) => ({ ID_CONCEPTO, SALIDA_TOTAL: bitmap(suma), ID_TOTAL: '' })),
  rl_columnas: [...new Set([...Object.values(CONCEPTOS).map(c => c[1]), ...DE_GANANCIAS])].map(columna => ({ tabla: 'RL', columna })),
};
/** Un pago: `acum` son las columnas del acumulado largo y `recibo` los conceptos de i_acumulado. `gan` es la fecha de pago para Ganancias. */
function tablasDe(pagos, { altas = {}, bajas = {} } = {}) {
  const de = (q, r) => ({ ...r, fec_pago: `${q.dia} 00:00:00`, fec_imputacion: `${q.imput || q.dia} 00:00:00` });
  const legajos = [...new Set(pagos.map(q => q.legajo))];
  return { ...BASE,
    empleados: legajos.map(l => ({ ID_EMPLEADO: l, CUIL: cuil(l), NOMBRE: NOMBRES[l] })),
    fases_alta: legajos.map(l => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: `${altas[l] || '2020-01-01'} 00:00:00`, FEC_BAJA: bajas[l] ? `${bajas[l]} 00:00:00` : '', FEC_ANTIGUEDAD: '' })),
    rl_fechas: pagos.flatMap(q => [...(q.gan === '' ? [] : [['FECHA_PAGO_IG_ST', q.gan || q.dia]]), ...(bajas[q.legajo] ? [['FECHA_BAJA', bajas[q.legajo]]] : [])].map(([columna, v]) => de(q, { legajo: q.legajo, columna, valor: `${v} 00:00:00` }))),
    acumulado_largo: pagos.flatMap(q => Object.entries(q.acum).map(([columna, v]) => de(q, { legajo: q.legajo, columna, valor: String(v) }))),
    i_acumulado: pagos.flatMap(q => Object.entries(q.recibo || {}).map(([ID_CONCEPTO, v]) => ({ ID_EMPLEADO: q.legajo, FEC_PAGO: `${q.dia} 00:00:00`, FEC_IMPUTACION: `${q.imput || q.dia} 00:00:00`, ID_CONCEPTO, IMPORTE: String(v), TIPO: Number(ID_CONCEPTO) >= 5000 ? 'D' : 'H' }))),
  };
}
const CONTROLES = { impuesto: [runM4pGananciasImpuesto, summarizeM4pGananciasImpuesto], variaciones: [runM4pGananciasVariaciones, summarizeM4pGananciasVariaciones] };
function correr(cual, pagos, { period = '2026-11', zips = [], cambio = (t) => t, ...de } = {}) {
  const tablas = cambio(tablasDe(pagos, de)), carga = { tablas, faltantesPorTabla: {}, leidos: [] }, archivos = { siradig: zips };
  const estado = evaluarNecesidades(`m4p_ganancias_${cual}`, carga, armarPaquete(tablas, {}), period, archivos);
  const [run, summarize] = CONTROLES[cual];
  const { res, tablas: sin } = sinDeclarar(() => run([], [], { paquete: vigilar(armarPaquete(tablas, {})), period, carga, archivos }));
  if (sin.length) assert('no lee tablas que no declara', false, sin);
  const mal = res.error ? null : legajosAlertaIncoherente(res);
  if (mal) assert('legajosAlerta coincide con las alertas', false, mal);
  return { res, estado, s: res.error ? null : summarize(res), marcadas: (res.filas || []).filter(f => f.alerta), avisos: (res.filas || []).filter(f => f.aviso), fuera: (res.fueraDeLegajo || []).join('\n') };
}
const filas = (pagos, de = {}) => filasDeGanancias(armarPaquete((de.cambio || (t => t))(tablasDe(pagos, de)), {}), '2026');

/** Un mes que cierra con la cuenta de ARCA. `x` cambia lo que entra; `rompe` pisa lo que el sistema guardó. */
const DIA = (m) => `2026-${String(m).padStart(2, '0')}-25`;
function mes(legajo, m, x = {}, rompe = {}) {
  const v = { sueldo: 5000000, hijos: 0, seguro: 0, antes: null, tabla: m, recibo: {}, ...x };
  const bruto = v.bruto ?? v.sueldo * m, t = deduccionesDeTabla(2026, v.tabla), cargas = v.hijos * t.hijo;
  const cuenta = (n, b) => recalcular({ anio: 2026, mes: n, bruto: b, aportes: r2(b * 0.17), generales: v.seguro, cargas: v.hijos * deduccionesDeTabla(2026, n).hijo });
  const c = cuenta(v.tabla, bruto), antes = v.antes ?? (m > 1 ? cuenta(m - 1, bruto - v.sueldo).determinado : 0);
  return { legajo, dia: DIA(m), recibo: { 1003: v.sueldo, 6005: r2(v.sueldo * 0.17), 5010: r2(c.determinado - antes), ...v.recibo },
    acum: { TOT_CON_IMP: v.sueldo, TOT_JUBILACION: r2(v.sueldo * 0.11), TOT_LEY_19032: r2(v.sueldo * 0.03), TOT_OBRA_SOC: r2(v.sueldo * 0.03), IG_TOT_C_IM_ST: bruto, IG_TOT_JUB_ST: r2(bruto * 0.11), IG_T_19032_ST: r2(bruto * 0.03), IG_TOT_OB_S_ST: r2(bruto * 0.03),
      IG_G_NO_IMP: t.minimo, IG_DED_ESP: t.dedEspecial, IG_HIJOS_REM: cargas, IG_SEGURO_REMUN: v.seguro, BASE_IMPUESTO: c.sujeta, IMPUESTO_TOTAL: c.determinado, ACM_IMPUESTO: c.determinado, IMPUESTO: r2(c.determinado - antes), TOTAL_P_SAC: v.sueldo, ...rompe } };
}
const TODOS = ['1', '2', '3'];
const nov = (cambios = {}) => TODOS.map(l => mes(l, 11, ...(cambios[l] || [])));

// ── Las filas ───────────────────────────────────────────────────────────────
{
  const [f] = filas(nov()).ganancias_tig;
  assert('una fila por legajo y pago, con el CUIL, el alta y la fecha de pago para Ganancias', f.legajo === '1' && f.CUIL === cuil('1') && f.FEC_PAGO === DIA(11) && f.FECHA_PAGO_IG_ST === DIA(11) && f.FEC_ALTA_EMPLEADO === '2020-01-01', f);
  assert('una deducción que la base no tiene vale cero; un renglón de la cuenta que no tiene no se sabe', f.IG_ALQUILER === 0 && f.IG_RET_PRES === 0 && f.IG_RETIRO_REMUN === 0 && f.BASE_IMPON_SEX === null, f);
  assert('una columna que en esta base se llama de otra manera', f.INT_CRED_HIPOT === 0 && filas([mes('1', 11, {}, { IMP_D_IN_HIP_ST: 1500 })], { cambio: t => ({ ...t, rl_columnas: t.rl_columnas.filter(c => c.columna !== 'INT_CRED_HIPOT') }) }).ganancias_tig[0].INT_CRED_HIPOT === 1500);
  assert('los gastos de educación, con el tercer nombre', filas([mes('1', 11, {}, { GTOS_EDUC: 700 })], { cambio: t => ({ ...t, rl_columnas: [...t.rl_columnas, { tabla: 'RL', columna: 'GTOS_EDUC' }] }) }).ganancias_tig[0].GASTOS_EDUC === 700);
  const sinLista = filas(nov(), { cambio: t => ({ ...t, rl_columnas: undefined }) }).ganancias_tig[0];
  assert('sin la lista de columnas de la base no se inventa el cero', sinLista.IG_ALQUILER === null && sinLista.IG_TOT_C_IM_ST === 55000000, sinLista);
  const { ganancias_tnm: tnm } = filas([mes('1', 11, { recibo: { 3613: 100 } })]);
  assert('cada concepto del recibo va con su renglón, y el SAC marcado', tnm.find(r => r.codigo === '1003').renglon === 'TOT_CON_IMP' && tnm.find(r => r.codigo === '6005').renglon === 'TOT_JUBILACION' && tnm.find(r => r.codigo === '3613').es_sac && !tnm.find(r => r.codigo === '1003').es_sac, tnm);
  assert('sin los conceptos del recibo no se sabe lo liquidado', filas(nov(), { cambio: t => ({ ...t, i_acumulado: undefined }) }).ganancias_tnm === null);
}
// ── El tope: lo cobrado en cada pago ────────────────────────────────────────
{
  const tope = (recibo) => filas([mes('1', 11, { recibo })]).ganancias_tig[0].BRUTO_TOPE;
  assert('el total de lo que se prorratea, con el nombre completo', filas([mes('1', 11)], { cambio: t => ({ ...t, totales: t.totales.map(x => (/Prorr/.test(x.N_TOTAL) ? { ...x, N_TOTAL: 'Haberes imponibles Prorr. con aportes' } : x)) }) }).ganancias_tig[0].BRUTO_TOPE === 5000000);
  assert('el bono y el aguinaldo entran enteros en la base del tope, y el reintegro por trabajo en casa también', tope({ 1141: 900000 }) === 5900000 && tope({ 3613: 700000 }) === 5700000 && tope({ 1700: 50000 }) === 5050000);
  assert('otro exento no entra', tope({ 1710: 50000 }) === 5000000);
  const dos = filas([{ ...mes('1', 11), imput: DIA(9), acum: { TOT_CON_IMP: 100000, TOTAL_P_SAC: 100000 }, recibo: { 1003: 100000 } }, mes('1', 11)]).ganancias_tig;
  const [de9, de11] = [DIA(9), DIA(11)].map(d => dos.find(f => f.FEC_IMPUTACION === d));
  assert('un pago con dos imputaciones: todo lo cobrado va en la última, que es la que retiene', dos.length === 2 && de9.BRUTO_TOPE === 0 && de11.BRUTO_TOPE === 5100000 && de11.BASE_TOPE_SISTEMA === 5100000, dos);
  const sinTotal = (n) => (t) => ({ ...t, totales: t.totales.filter(x => x.N_TOTAL !== n) });
  assert('si falta el total que dice qué entra, o la norma de un haber, tampoco se sabe', filas([mes('1', 11)], { cambio: sinTotal('S.A.C. Pagados') }).ganancias_tig[0].BRUTO_TOPE === null
    && filas([mes('1', 11)], { cambio: t => ({ ...t, normas: t.normas.filter(n => n.ID_CONCEPTO !== '1003') }) }).ganancias_tig[0].BRUTO_TOPE === null);
  const futura = filas([{ ...mes('1', 10), imput: DIA(11), acum: { TOT_CON_IMP: 1 }, recibo: { 1003: 1000 } }, mes('1', 10)]).ganancias_tig;
  assert('algo imputado a un mes posterior no se lleva la base del que retiene', futura.find(f => f.FEC_IMPUTACION === DIA(10)).BRUTO_TOPE === 5001000, futura);
  const retro = filas([{ ...mes('1', 11), imput: DIA(9), gan: '2026-11-30', acum: { TOT_CON_IMP: 100000 }, recibo: { 1003: 100000 } }, { ...mes('1', 11), gan: '2026-11-29' }]).ganancias_tig;
  const soloAtras = filas([{ ...mes('1', 11), imput: DIA(9), acum: { TOT_CON_IMP: 1 }, recibo: { 1003: 1000 } }, { ...mes('1', 11), imput: DIA(12), acum: { TOT_CON_IMP: 1 }, recibo: { 1003: 1000 } }]).ganancias_tig;
  assert('sin nada del mes de pago, la base va en la imputación anterior y no en la futura', soloAtras.find(f => f.FEC_IMPUTACION === DIA(9)).BRUTO_TOPE === 2000, soloAtras);
  assert('un retroactivo que Ganancias ordena después no se lleva la base del mes', retro.find(f => f.FEC_IMPUTACION === DIA(9)).BRUTO_TOPE === 0 && retro.find(f => f.FEC_IMPUTACION === DIA(11)).BRUTO_TOPE === 5100000, retro);
  assert('un pago sin sus conceptos no tiene base del tope: no vale cero', filas([{ ...mes('1', 11), recibo: null }, mes('2', 11)]).ganancias_tig.find(f => f.legajo === '1').BRUTO_TOPE === null);
}
// ── El bono en cuotas, según cómo lo guarda cada base ───────────────────────
{
  const cuotas = (cols) => filas(cols.map((x, i) => mes('1', 8 + i, {}, x))).ganancias_tig.map(f => [f.IG_CUOT_PRORRA, f.IG_PROR_AC]);
  assert('la cuota que viene sólo en el pago del bono y después se suma a un acumulado queda en cada mes',
    JSON.stringify(cuotas([{ IG_CUOT_PRORRA: 100, IG_PROR_AC: 0 }, { IG_PROR_AC: 200 }, { IG_PROR_AC: 300 }])) === '[[100,100],[100,200],[100,300]]', cuotas([{ IG_CUOT_PRORRA: 100, IG_PROR_AC: 0 }, { IG_PROR_AC: 200 }, { IG_PROR_AC: 300 }]));
  const anulado = [{ IG_CUOT_PRORRA: 100 }, { IG_PROR_AC: 200 }, { IG_PROR_AC: 0 }, { IG_CUOT_PRORRA: 50 }];
  assert('un bono anulado y después otro', JSON.stringify(cuotas(anulado)) === '[[100,100],[100,200],[-200,0],[50,50]]', cuotas(anulado));
  const tarde = filas([mes('1', 5, {}, { IG_PROR_AC: 500 }), mes('1', 6, {}, { IG_PROR_AC: 600 })]).ganancias_tig;
  assert('si el paquete arranca con el bono ya empezado, la primera cuota no se sabe', tarde[0].IG_CUOT_PRORRA === null && tarde[1].IG_CUOT_PRORRA === 100, tarde.map(f => [f.IG_CUOT_PRORRA, f.IG_PROR_AC]));
  assert('la que ya viene todos los meses no se toca', JSON.stringify(cuotas([{ IG_CUOT_PRORRA: 100 }, { IG_CUOT_PRORRA: 100 }])) === '[[100,0],[100,0]]', cuotas([{ IG_CUOT_PRORRA: 100 }, { IG_CUOT_PRORRA: 100 }]));
  assert('el mes en que se paga el bono, el acumulado ya lleva la cuota adentro', JSON.stringify(cuotas([{}, { IG_CUOT_PRORRA: 100 }])) === '[[0,0],[100,100]]', cuotas([{}, { IG_CUOT_PRORRA: 100 }]));
}
// ── El seguro de vida y el sepelio del recibo ───────────────────────────────
{
  const con = (m, x) => mes('1', m, { recibo: x });
  const anio = filas([con(1, { 8100: 100, 8110: 10 }), con(2, { 8100: 150 })]).ganancias_tig;
  assert('lo descontado en el recibo va acumulado en el año', anio.map(f => [f.RECIBO_2, f.RECIBO_5].join()).join(' ') === '100,10 250,10', anio);
  assert('si el paquete no arranca en enero no se sabe', filas([con(10, { 8100: 100 }), con(11, { 8100: 100 })]).ganancias_tig.every(f => f.RECIBO_2 === null));
  assert('salvo para quien ingresó después', filas([con(10, { 8100: 100 }), con(11, { 8100: 100 })], { altas: { 1: '2026-10-05' } }).ganancias_tig[1].RECIBO_2 === 200);
}
{
  const plan = (m) => mes('1', m, {}, { TOT_M_DIF_PLAN: 100 });
  assert('la diferencia de plan de salud que sale del recibo, también', filas([plan(1), plan(2)]).ganancias_tig[1].RECIBO_1 === 200);
  const sin = filas([plan(1), plan(2)], { cambio: t => ({ ...t, totales: t.totales.filter(x => !/plan de salud|Seguro Vida/.test(x.N_TOTAL)) }) }).ganancias_tig[1];
  assert('una base sin esos totales: no se sabe, no es cero', sin.RECIBO_1 === null && sin.RECIBO_2 === null && sin.RECIBO_5 === 0, sin);
  const suelta = (v) => filas([mes('1', 1, {}, v), mes('1', 2)], { cambio: t => ({ ...t, totales: t.totales.filter(x => !/plan de salud/.test(x.N_TOTAL)), conceptos: [...t.conceptos.filter(c => c.ID_CONCEPTO !== '7545'), { ID_CONCEPTO: '7110', NOMBRE_LARGO: 'Diferencia prepaga a c/empleado', N_ACUMULADO: 'DIF_PLAN_E' }], rl_columnas: [...t.rl_columnas, { tabla: 'RL', columna: 'DIF_PLAN_E' }] }) }).ganancias_tig[1].RECIBO_1;
  assert('una base que lo descuenta con un concepto suelto: si nadie lo tuvo es cero, si alguien lo tuvo no se sabe', suelta({}) === 0 && suelta({ DIF_PLAN_E: 100 }) === null, [suelta({}), suelta({ DIF_PLAN_E: 100 })]);
  assert('y si falta el recibo de un mes, de ahí en más tampoco', filas([{ ...mes('1', 1), recibo: null }, mes('1', 2, { recibo: { 8100: 100 } }), mes('2', 1)]).ganancias_tig.filter(f => f.legajo === '1').every(f => f.RECIBO_2 === null));
}
// ── El impuesto recalculado ─────────────────────────────────────────────────
{
  const r = correr('impuesto', nov());
  assert('con todo en regla no marca a nadie', !r.res.error && !r.marcadas.length && r.res.conteos.evaluados === 3, r.res);
  assert('y sin el ZIP del F.572 queda en amarillo, igual que con Axton', r.estado.estado === 'listo_con_menos' && semaforoTierOf(r.s) === 'warn' && /falta el ZIP del F\.572/.test(r.fuera), [r.estado, r.fuera]);
  const oct = deduccionesDeTabla(2026, 10);
  const [tabla] = correr('impuesto', nov({ 2: [{}, { IG_G_NO_IMP: oct.minimo, IG_DED_ESP: oct.dedEspecial, ...((c) => ({ BASE_IMPUESTO: c.sujeta + NOV.minimo - oct.minimo }))(recalcular({ anio: 2026, mes: 11, bruto: 55000000, aportes: 9350000, generales: 0, cargas: 0 })) }] })).marcadas;
  assert('la tabla de otro mes', tabla?.legajo === '2' && tabla.caso === 'usó otra tabla de deducciones' && /octubre/.test(tabla.obs), tabla);
  const c = recalcular({ anio: 2026, mes: 11, bruto: 55000000, aportes: 9350000, generales: 0, cargas: 0 });
  const [ret] = correr('impuesto', nov({ 2: [{ antes: 0 }, { IMPUESTO: 1000, ACM_IMPUESTO: 1000 }] })).marcadas;
  assert('una retención que no sale de la cuenta', ret?.legajo === '2' && ret.paso === 'Retención del mes', ret);
  // El 35 % de 5.000.000 es 1.750.000.
  const conTope = (extra, retuvo, base = 5000000) => correr('impuesto', nov({ 2: [{ antes: r2(c.determinado - 1900000), recibo: extra }, { IMPUESTO: retuvo, ACM_IMPUESTO: r2(c.determinado - 1900000 + retuvo), TOTAL_P_SAC: base }] }));
  assert('retener más del 35 % de lo cobrado', conTope({}, 1900000).marcadas[0]?.caso === 'retuvo más del 35 %' && cerca(conTope({}, 1900000).marcadas[0].corresponde, 1750000), conTope({}, 1900000).marcadas);
  assert('con el aguinaldo o el bono pagado ese día no llega al tope: está bien', !conTope({ 3613: 1000000 }, 1900000).marcadas.length && !conTope({ 1141: 1000000 }, 1900000).marcadas.length);
  const propio = conTope({ 3613: 1000000 }, 1750000);
  assert('si Meta4 topó sin contar el aguinaldo es un aviso, no una diferencia', !propio.marcadas.length && propio.avisos.some(f => f.caso === 'el sistema usó un tope más bajo' && /1\.750\.000,00/.test(f.obs)), propio.res.filas);
  assert('retener de menos sin que sea ese tope se marca', conTope({ 3613: 1000000 }, 1700000).marcadas.length === 1);
}
{
  // Dos fechas de pago: en la segunda, a nadie se le retuvo lo que correspondía.
  const seis = ['1', '2', '3', '4', '5', '6'].map((l, i) => ({ ...mes(l, 11, {}, i < 3 ? {} : { IMPUESTO: 0, ACM_IMPUESTO: 0 }), dia: i < 3 ? DIA(11) : '2026-11-28' }));
  const r = correr('impuesto', seis);
  assert('un pago entero al que no se le retuvo nada se controla igual', r.marcadas.map(f => f.legajo).sort().join() === '4,5,6', r.res);
  const sinCuenta = correr('impuesto', seis.map((q, i) => (i < 3 ? q : { ...q, acum: { TOT_CON_IMP: 5000000 } })));
  assert('y si el sistema ni hizo la cuenta, lo dice', /3 legajos cobraron algo en el mes en una corrida de otro mes o sin cálculo de Ganancias, y eso no se controló \(4; 5; 6\)/.test(sinCuenta.fuera), sinCuenta.fuera);
  const ademas = correr('impuesto', [...nov(), ...TODOS.map(l => ({ legajo: l, dia: '2026-11-10', recibo: { 1003: 2000000 }, acum: { TOT_CON_IMP: 2000000 } }))]);
  assert('también si además tuvo la liquidación mensual', /3 legajos cobraron algo/.test(ademas.fuera), ademas.fuera);
  // Dos liquidaciones con la cuenta hecha en el mes: la segunda no se enteró de lo que retuvo la primera.
  const dos = (acumula) => correr('impuesto', nov().flatMap(q => {
    if (q.legajo !== '2') return [q];
    const mitad = 50000, antes = r2(q.acum.IMPUESTO_TOTAL - q.acum.IMPUESTO);
    return [{ ...q, dia: '2026-11-18', acum: { ...q.acum, TOT_CON_IMP: 2500000, IG_TOT_C_IM_ST: 52500000, IMPUESTO: mitad, ACM_IMPUESTO: antes } }, { ...q, acum: { ...q.acum, TOT_CON_IMP: 2500000, IMPUESTO: r2(q.acum.IMPUESTO - (acumula ? mitad : 0)), ACM_IMPUESTO: antes + (acumula ? mitad : 0) } }];
  }).map(q => (q.legajo === '2' ? q : { ...q, acum: { ...q.acum, ACM_IMPUESTO: r2(q.acum.IMPUESTO_TOTAL - q.acum.IMPUESTO) } })));
  assert('dos liquidaciones que se encadenan bien no se marcan', !dos(true).marcadas.length, dos(true).res.filas);
  const [olvido] = dos(false).marcadas;
  assert('si la segunda retiene de nuevo lo que ya retuvo la primera, se marca con el efecto', olvido?.caso === 'no contó todo lo retenido antes' && olvido.efecto === 50000, dos(false).res.filas);
  // La final se calculó como si la mensual, pagada tres días antes, no existiera: ni sus haberes ni lo que retuvo.
  const salteo = (retuvo, sac = 0, previos = 0) => {
    const oct = mes('2', 10), mensual = mes('2', 11), final = mes('2', 11, { bruto: 58000000, sueldo: 8000000, antes: oct.acum.IMPUESTO_TOTAL });
    const previo = { ACM_IMPUESTO: r2(oct.acum.IMPUESTO_TOTAL - previos) }, resto = [1, 3].flatMap(l => [mes(String(l), 10), mes(String(l), 11)]).map(q => ({ ...q, acum: { ...q.acum, ACM_IMPUESTO: r2(q.acum.IMPUESTO_TOTAL - q.acum.IMPUESTO) } }));
    return correr('impuesto', [...resto, { ...oct, acum: { ...oct.acum, IMPUESTO: oct.acum.IMPUESTO_TOTAL, ACM_IMPUESTO: 0 } }, { ...mensual, acum: { ...mensual.acum, ACM_IMPUESTO: oct.acum.IMPUESTO_TOTAL, TOT_SAC_PRORRA: sac } },
      { ...final, dia: '2026-11-28', acum: { ...final.acum, ...previo, IMPUESTO: retuvo ?? r2(final.acum.IMPUESTO + previos) } }], { cambio: t => ({ ...t, rl_columnas: [...t.rl_columnas, { tabla: 'RL', columna: 'TOT_SAC_PRORRA' }] }), altas: { 2: '2026-10-01' }, bajas: { 2: '2026-11-28' } });
  };
  const [salto] = salteo().marcadas, impuestoDe = (bruto) => recalcular({ anio: 2026, mes: 11, bruto, aportes: r2(bruto * 0.17), generales: 0, cargas: 0 }).determinado;
  const deMenos = r2(impuestoDe(58000000) - impuestoDe(63000000) + mes('2', 11).acum.IMPUESTO);
  assert('si la final salteó el pago anterior entero, lo dice y cuenta también sus haberes: se retuvo de menos, no de más',
    salto?.caso === 'no contó el pago anterior' && deMenos < 0 && cerca(salto.efecto, deMenos) && /25\/11/.test(salto.obs) && /de menos/.test(salto.obs), [salteo().res.filas, deMenos]);
  assert('si la retención tampoco sale de la cuenta que hizo, no se lo atribuye a ese pago', salteo(0).marcadas.length > 0 && !salteo(0).marcadas.some(f => f.caso === 'no contó el pago anterior'), salteo(0).res.filas);
  for (const [que, x] of [['ese pago trajo aguinaldo', [undefined, 1000000]], ['falta contar algo más que ese pago', [undefined, 0, 300000]]]) assert(`si ${que}, no da un importe`, salteo(...x).marcadas.length > 0 && !salteo(...x).marcadas.some(f => f.caso === 'no contó el pago anterior'), salteo(...x).res.filas);
  // Un pago especial con la cuenta hecha y sin retener ni devolver a nadie: lo que se marca es que puede faltar la mensual.
  const especial = correr('impuesto', TODOS.map(l => { const q = mes(l, 11); return { ...q, acum: { ...q.acum, IMPUESTO: 0, ACM_IMPUESTO: q.acum.IMPUESTO_TOTAL + 1000 } }; }));
  assert('si a nadie se le retuvo ni devolvió, dice que puede faltar la liquidación del mes', especial.marcadas.length === 3 && especial.marcadas.every(f => /puede faltar la liquidación del mes/.test(f.obs)), especial.marcadas);
  const medio = correr('impuesto', nov().flatMap(q => (q.legajo === '2' ? [{ ...q, dia: '2026-11-18', recibo: null, acum: { ...q.acum, IMPUESTO: 0 } }, q] : [q])));
  assert('dos pagos y uno sin su recibo: no se inventa la base del tope con el otro', !medio.marcadas.some(f => f.caso === 'retuvo más del 35 %') && medio.marcadas.some(f => f.legajo === '2' && f.sinComparar), medio.res.filas);
}
{
  // Un cliente que paga dos veces por mes, el 15 y el 20, y retiene sólo el 15. El 20 la cuenta da menos y no se devuelve nada.
  const DOCE = ['1', '2', '3', '4'], quincenal = (m, retiene20) => DOCE.flatMap(l => {
    const q = mes(l, m), chico = mes(l, m, { bruto: 5000000 * m - 300000 }).acum;
    return [{ ...q, dia: `2026-${String(m).padStart(2, '0')}-15` }, { ...q, dia: `2026-${String(m).padStart(2, '0')}-20`, recibo: { 1003: 100000 }, acum: { ...chico, TOT_CON_IMP: 100000, IMPUESTO: retiene20 ? 1000 : 0, ACM_IMPUESTO: q.acum.IMPUESTO_TOTAL } }];
  });
  const siempre = correr('impuesto', [...quincenal(9), ...quincenal(10), ...quincenal(11)]);
  assert('el pago que nunca le retiene a nadie no se controla: vale el que retiene, y se dice', !siempre.marcadas.length && siempre.res.conteos.evaluados === 4 && !/cobraron algo/.test(siempre.fuera) && /En el pago del 20\/11 el sistema hace la cuenta y no le retiene a nadie.* 4 legajos se controlaron/.test(siempre.res.notas.join()), [siempre.res.filas, siempre.res.notas]);
  assert('si otros meses ese pago retuvo, que este mes no lo haga se marca', correr('impuesto', [...quincenal(9), ...quincenal(10, true), ...quincenal(11)]).marcadas.length === 4);
  const doce = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const de12 = (m) => quincenal(m).filter(q => q.legajo === '2').flatMap(q => doce.map(legajo => ({ ...q, legajo })));
  assert('una devolución suelta en ese pago no cambia lo que hace todos los meses', !correr('impuesto', [...de12(9), ...de12(10).map(q => (q.legajo === '5' && q.dia.endsWith('20') ? { ...q, acum: { ...q.acum, IMPUESTO: -5000 } } : q)), ...de12(11)]).marcadas.some(f => f.legajo !== '5'));
  assert('ni que un mes se pague un día antes', !correr('impuesto', [...quincenal(9), ...quincenal(10).map(q => ({ ...q, dia: q.dia.replace(/20$/, '19') })), ...quincenal(11)]).marcadas.length);
  assert('un pago especial que algún mes no existió no es costumbre: se controla', correr('impuesto', [...quincenal(8), ...quincenal(9), ...quincenal(10).filter(q => q.dia.endsWith('15')), ...quincenal(11)]).marcadas.length === 4);
  const seVa = correr('impuesto', [...quincenal(9), ...quincenal(10), ...quincenal(11)], { bajas: { 4: '2026-11-19' } });
  assert('al que se fue se le mira la final aunque salga en ese pago', seVa.marcadas.length === 1 && seVa.marcadas[0].legajo === '4', seVa.res.filas);
  const cuentaMal = correr('impuesto', [...quincenal(9), ...quincenal(10), ...quincenal(11).map(q => (q.legajo === '2' && q.dia.endsWith('20') ? { ...q, acum: { ...q.acum, IMPUESTO_TOTAL: q.acum.IMPUESTO_TOTAL + 9000 } } : q))]);
  assert('si la cuenta de ese pago no da, se marca sin efecto en la retención', cuentaMal.marcadas.length === 1 && cuentaMal.marcadas[0].caso === 'la cuenta del pago que no retiene no da' && cerca(cuentaMal.marcadas[0].dif, 9000) && cuentaMal.marcadas[0].efecto === 0, cuentaMal.res.filas);
  assert('dice a cuántos les queda algo para el próximo pago que retiene', /para retener más a 0 legajos y para devolver a 4 legajos/.test(siempre.res.notas.join()), siempre.res.notas);
  // En diciembre: el segundo pago ya es de enero para Ganancias, o los dos van con la tabla del año entero.
  const dic = (x) => correr('impuesto', [...quincenal(10), ...quincenal(11), ...x], { period: '2026-12' });
  assert('en diciembre, el pago que para Ganancias es del año que viene no se compara', !dic(quincenal(12).map(q => (q.dia.endsWith('20') ? { ...q, gan: '2027-01-05', acum: { ...q.acum, IG_G_NO_IMP: 1 } } : q))).marcadas.length);
  const anual = quincenal(12).map(q => {
    const t = deduccionesDeTabla(2026, 13), cuenta = (bruto) => recalcular({ anio: 2026, mes: 13, bruto, aportes: r2(bruto * 0.17), generales: 0, cargas: 0 }), c = cuenta(q.acum.IG_TOT_C_IM_ST), retenido = cuenta(60000000).determinado;
    return { ...q, acum: { ...q.acum, IG_G_NO_IMP: t.minimo, IG_DED_ESP: t.dedEspecial, BASE_IMPUESTO: c.sujeta, IMPUESTO_TOTAL: c.determinado, ACM_IMPUESTO: retenido, IMPUESTO: q.dia.endsWith('15') ? r2(retenido - mes('1', 11).acum.IMPUESTO_TOTAL) : 0 } };
  });
  assert('ni se marca si los dos pagos de diciembre van con la tabla del año entero', !dic(anual).marcadas.length, dic(anual).marcadas);
  assert('y si no hay un mes anterior que lo muestre, también', correr('impuesto', quincenal(11)).marcadas.length === 4);
  // Diciembre del año anterior cierra el año: que ahí el segundo pago haya retenido no cambia la costumbre. En enero es lo único que hay.
  const dic25 = (retiene20) => quincenal(1, retiene20).filter(q => q.dia.endsWith('20')).map(q => ({ ...q, gan: '2026-01-05', dia: q.dia.replace('2026-01', '2025-12') }));
  assert('D-194: que el segundo pago de diciembre del año anterior haya retenido no cambia lo que hace todo el año', !correr('impuesto', [...dic25(true), ...quincenal(9), ...quincenal(10), ...quincenal(11)]).marcadas.length);
  const enero = (retiene20) => correr('impuesto', [...dic25(retiene20), ...quincenal(1)], { period: '2026-01' }).marcadas.length;
  assert('D-194: en enero se mira diciembre', enero(false) === 0 && enero(true) === 4, [enero(false), enero(true)]);
  // El pago del 27 se calculó antes que el del 25: así lo dice la fecha de pago para Ganancias, y así se encadena.
  const alReves = (primero, segundo) => TODOS.flatMap(l => {
    const uno = mes(l, 11), dos = mes(l, 11, { sueldo: 1000000, bruto: 56000000, antes: uno.acum.IMPUESTO_TOTAL });
    return [mes(l, 10), { ...uno, dia: '2026-11-27', gan: primero }, { ...dos, gan: segundo }];
  });
  const fiscal = correr('impuesto', alReves('2026-11-20', '2026-11-25')), delPago = correr('impuesto', alReves('2026-11-27', '2026-11-25'));
  assert('D-194: dentro del mes los pagos van en el orden de la fecha de pago para Ganancias', !fiscal.marcadas.length && fiscal.res.conteos.evaluados === 3 && delPago.marcadas.length === 3, [fiscal.marcadas, delPago.marcadas.length]);
  const cuentas = (pagos) => filas(pagos).ganancias_tig.filter(f => f.legajo === '1' && f.FEC_PAGO.startsWith('2026-11')).map(f => f.CUENTA).join();
  const sinGan = alReves('2026-11-20', '2026-11-30').map(q => (q.dia.endsWith('27') ? { ...q, gan: '' } : q));
  assert('D-194: si a un pago le falta la fecha para Ganancias, ese mes va por fecha de pago y no se mezclan', cuentas(alReves('2026-11-20', '2026-11-25')).length === 21 && cuentas(sinGan) === ',', [cuentas(sinGan)]);
  assert('D-194: y el que quedó sin fecha se marca', correr('impuesto', sinGan).marcadas.length === 3, correr('impuesto', sinGan).res.filas);
  // El que retiene se paga el 18 y se calcula antes que el del 15.
  const cruzado = [9, 10, 11].flatMap(m => quincenal(m).map(q => { const mm = q.dia.slice(0, 8), dela15 = q.dia.endsWith('15'); return { ...q, dia: `${mm}${dela15 ? '18' : '15'}`, gan: `${mm}${dela15 ? '11' : '21'}` }; }));
  assert('D-194: el pago que no retiene se busca con el mismo orden', !correr('impuesto', cruzado).marcadas.length, correr('impuesto', cruzado).marcadas.length);
  const corridos = (antes, ahora) => [[9, antes], [10, antes], [11, ahora]].flatMap(([m, [a, b]]) => quincenal(m).map(q => ({ ...q, dia: `${q.dia.slice(0, 8)}${q.dia.endsWith('15') ? a : b}` })));
  assert('D-191: si las fechas de los dos pagos se corren unos días, siguen siendo los mismos', [[['14', '17'], ['15', '20']], [['15', '20'], ['18', '23']]].every(([a, b]) => !correr('impuesto', corridos(a, b)).marcadas.length));
  const conFinal = [9, 10, 11].flatMap(m => quincenal(m)).map(q => ({ ...q, gan: q.legajo === '4' && q.dia === '2026-11-15' ? '2026-11-29' : q.dia }));
  assert('D-194: la fecha para Ganancias de uno solo no cambia el orden de los pagos de todos', !correr('impuesto', conFinal).marcadas.some(f => f.legajo !== '4'), correr('impuesto', conFinal).marcadas);
  // Un SAC del 18 que no retuvo no es el pago del 20: ése está, y es el que no retiene nunca.
  const conSac18 = correr('impuesto', [...quincenal(9), ...quincenal(10), ...quincenal(11).filter(q => q.dia.endsWith('15')), ...quincenal(11).filter(q => q.dia.endsWith('20')).flatMap(q => [{ ...q, dia: '2026-11-18' }, q])]);
  assert('D-191: el pago más cercano a esa altura del mes es el que no retiene, no otro de esos días', !/18/.test(conSac18.res.notas.find(n => /no le retiene a nadie/.test(n)) || ''), conSac18.res.notas);
  const mal = correr('impuesto', [...quincenal(9), ...quincenal(10), ...quincenal(11).map(q => (q.legajo === '2' && q.dia.endsWith('15') ? { ...q, acum: { ...q.acum, IMPUESTO: r2(q.acum.IMPUESTO + 40000) } } : q))]);
  assert('un error en el pago que retiene se sigue viendo', mal.marcadas.length === 1 && mal.marcadas[0].legajo === '2' && mal.marcadas[0].efecto === 40000, mal.res.filas);
  const solo = correr('impuesto', [...quincenal(9), ...quincenal(10), ...quincenal(11).filter(q => q.legajo !== '3' || q.dia.endsWith('20'))]);
  assert('el que sólo tiene la cuenta en el otro pago, y ahí le sobra o le falta, queda sin comparar y se nombra', solo.marcadas.length === 1 && solo.marcadas[0].sinComparar && /le correspondía una devolución de/.test(solo.marcadas[0].obs) && /A 1 legajo que sólo tiene la cuenta en ése.*\(3\)/.test(solo.res.notas.join()), [solo.res.filas, solo.res.notas]);
}
{
  const anio = (rompe) => Array.from({ length: 11 }, (_, i) => mes('1', i + 1, {}, i === 9 ? rompe(mes('1', 10)) : {}));
  const r = correr('impuesto', anio(q => ({ IMPUESTO: q.acum.IMPUESTO - 50000 })));
  assert('lo retenido en el año que no sale de los meses del paquete se avisa aunque falte el F.572', r.avisos.some(f => f.caso === 'retenido antes que no sale de los meses anteriores' && /50\.000,00/.test(f.obs)), r.res.filas);
}
// ── Una corrida que ajusta sólo contribuciones (D-207) ───────────────────────
{
  // El 29 se ajusta la ART: nadie cobra ni se le retiene, y queda la cuenta de Ganancias con lo retenido mal acumulado.
  const conNeto = (t) => ({ ...t, conceptos: [...t.conceptos, { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'Liquido', N_ACUMULADO: 'LIQUIDO' }, { ID_CONCEPTO: '6093', NOMBRE_LARGO: 'Aporte Patronal A.R.T.', N_ACUMULADO: 'ART' }], rl_columnas: [...t.rl_columnas, { tabla: 'RL', columna: 'LIQUIDO' }, { tabla: 'RL', columna: 'ART' }] });
  const mensual = nov().map(q => ({ ...q, acum: { ...q.acum, LIQUIDO: 3000000 } }));
  const ajuste = (x = {}) => TODOS.map(l => ({ ...mes(l, 11, {}, { TOT_CON_IMP: 0, IMPUESTO: 0, ACM_IMPUESTO: 1000, IG_RET_PRES: 0, ART: 500, ...x }), dia: '2026-11-29', imput: DIA(11), recibo: {} }));
  const r = correr('impuesto', [...mensual, ...ajuste()], { cambio: conNeto });
  assert('una corrida en la que nadie cobra ni se le retiene no es la última del mes: se controla la mensual', !r.marcadas.length && filas([...mensual, ...ajuste()], { cambio: conNeto }).ganancias_tig.every(f => f.FEC_PAGO === DIA(11)), r.marcadas);
  assert('y se dice', r.res.notas.some(n => /^La corrida del 29\/11\/2026 no se miró en 3 legajos/.test(n)), r.res.notas);
  const delAjuste = (pagos) => filas(pagos, { cambio: conNeto }).ganancias_tig.filter(f => f.FEC_PAGO === '2026-11-29').map(f => f.legajo).join();
  const conUno = ajuste(); conUno[0].acum.LIQUIDO = 10;
  assert('si uno solo cobró en esa corrida, se mira entera', delAjuste([...mensual, ...conUno]) === '1,2,3');
  assert('y si devolvió impuesto, también', delAjuste([...mensual, ...ajuste({ IMPUESTO: -500 })]) === '1,2,3');
  assert('el que cobró ese día por otro mes no la convierte en una corrida con plata', delAjuste([...mensual, ...ajuste(), { ...mes('4', 11), dia: '2026-11-29', imput: DIA(10) }]) === '4');
  assert('al que no cobró el pago que repite, se lo mira igual', delAjuste([...mensual.slice(1), ...ajuste()]) === '1');
  assert('una reliquidación que no retuvo ni devolvió no trae contribuciones: se mira', delAjuste([...mensual, ...ajuste({ ART: 0 })]) === '1,2,3');
  assert('la liquidación anual no trae plata, pero no repite un pago: se mira', delAjuste([...mensual, ...ajuste().map(q => ({ ...q, imput: '2026-11-29' }))]) === '1,2,3');
}

// ── Una base que guarda el acumulado sin la corrida, y paga a mes vencido ───
{
  const vencido = (m, x, rompe) => { const q = mes('1', m, x, rompe); const s = q.acum.TOT_CON_IMP; return { ...q, dia: DIA(m - 1), gan: DIA(m), acum: { ...q.acum, IG_TOT_C_IM_ST: q.acum.IG_TOT_C_IM_ST - s, IG_TOT_JUB_ST: r2(q.acum.IG_TOT_JUB_ST - s * 0.11), IG_T_19032_ST: r2(q.acum.IG_T_19032_ST - s * 0.03), IG_TOT_OB_S_ST: r2(q.acum.IG_TOT_OB_S_ST - s * 0.03) } }; };
  const de = (m, x, rompe) => TODOS.map(legajo => ({ ...vencido(m, x, rompe), legajo }));
  assert('cierra con las tablas del mes de Ganancias', !correr('impuesto', de(11), { period: '2026-10' }).marcadas.length, correr('impuesto', de(11), { period: '2026-10' }).res);
  // Y a la cuota sindical acumulada le puede faltar también la del mes: 20.000 por mes, con lo de los meses anteriores en su columna.
  const conCuota = (falta) => TODOS.map(legajo => { const b = vencido(11, { seguro: 220000 }); return { ...b, legajo, acum: { ...b.acum, IG_SEGURO_REMUN: 0, IG_O_DEDUC_REM: falta ? 200000 : 220000, TOT_OTRAS_DED: 20000 } }; });
  const conCol = { period: '2026-10', cambio: t => ({ ...t, conceptos: [...t.conceptos, { ID_CONCEPTO: '6070', NOMBRE_LARGO: 'Total Otras Deducciones', N_ACUMULADO: 'TOT_OTRAS_DED' }], rl_columnas: [...t.rl_columnas, { tabla: 'RL', columna: 'IG_O_DEDUC_REM' }, { tabla: 'RL', columna: 'TOT_OTRAS_DED' }] }) };
  const leFalta = correr('impuesto', conCuota(true), conCol), laTrae = correr('impuesto', conCuota(false), conCol);
  assert('a la cuota sindical acumulada le falta la del mes: se la suma, cierra y lo dice', !leFalta.marcadas.length && leFalta.res.conteos.evaluados === 3 && /al bruto, a la cuota sindical y a los aportes acumulados/.test(leFalta.res.notas.join()), leFalta.res);
  const otroMes = vencido(10, { seguro: 200000 }), sinCuotaEseMes = TODOS.map(legajo => ({ ...otroMes, legajo, acum: { ...otroMes.acum, IG_SEGURO_REMUN: 0, IG_O_DEDUC_REM: 200000, TOT_OTRAS_DED: 0 } }));
  assert('un mes en el que el afiliado cierra de las dos maneras no le quita la prueba', !correr('impuesto', [...sinCuotaEseMes, ...conCuota(true)], conCol).marcadas.some(f => !f.sinComparar && f.paso !== 'Retención del mes'));
  const uno = correr('impuesto', conCuota(true).map(q => (q.legajo === '1' ? q : { ...q, acum: { ...q.acum, IG_O_DEDUC_REM: 220000, TOT_OTRAS_DED: 0 } })), conCol);
  assert('si le falta a uno solo no es la manera de la base: se marca', uno.marcadas.length === 1 && uno.marcadas[0].legajo === '1', uno.res.filas);
  assert('si ya la trae, no la suma', !laTrae.marcadas.length && /al bruto y a los aportes acumulados/.test(laTrae.res.notas.join()), laTrae.res);
  // El pago de diciembre es de enero para Ganancias: lo que se retuvo y se descontó ahí es de este año.
  const conDic = (m) => { const q = vencido(m, { recibo: { 8100: 1000 } }); return m === 1 ? { ...q, dia: '2025-12-25' } : q; };
  const dic = Array.from({ length: 6 }, (_, i) => conDic(i + 1));
  assert('el pago de diciembre entra en lo acumulado del año', filas(dic).ganancias_tig.length === 6 && filas(dic).ganancias_tig.at(-1).RECIBO_2 === 6000, filas(dic).ganancias_tig.map(f => [f.FEC_PAGO, f.RECIBO_2]));
  const conZip = correr('impuesto', dic, { period: '2026-05', zips: zip([xml(1)]) });
  assert('y no sale como retenido de otro lado', !conZip.res.filas.some(f => /retenido antes/.test(f.caso)) && !conZip.marcadas.length, conZip.res.filas);
  const alDia = [1, 2, 3, 4, 5].flatMap(m => ['5', '6', '7'].map(legajo => ({ ...vencido(m + 1), legajo, dia: `2026-0${m}-25`, gan: `2026-0${m}-25` })));
  const mezcla = filas([...alDia, ...[2, 3, 4, 5].map(m => vencido(m))]).ganancias_tig;
  assert('en una empresa que paga al día, al que cobra a mes vencido le falta diciembre aunque estén todos los meses desde enero',
    mezcla.length === 19 && mezcla.every(f => f.DESDE_EL_PRINCIPIO === (f.legajo !== '1')), mezcla.map(f => [f.legajo, f.FEC_PAGO, f.DESDE_EL_PRINCIPIO]));
  const cambia = filas([...alDia, vencido(2), ...[3, 4, 5].map(m => ({ ...vencido(m + 1), dia: `2026-0${m}-25`, gan: `2026-0${m}-25` }))]).ganancias_tig.filter(f => f.legajo === '1');
  assert('si empezó el año a mes vencido y después pasó a cobrar al día, le sigue faltando diciembre', cambia.length === 4 && cambia.every(f => !f.DESDE_EL_PRINCIPIO), cambia.map(f => [f.FEC_PAGO, f.DESDE_EL_PRINCIPIO]));
  const especial = { legajo: '2', dia: '2026-01-10', gan: '2026-01-05', recibo: null, acum: { IG_TOT_C_IM_ST: 1 } };
  assert('sin el pago de diciembre, uno especial de enero no hace que el año esté completo', filas([especial, ...[2, 3, 4].map(m => vencido(m))]).ganancias_tig.every(f => !f.DESDE_EL_PRINCIPIO));
  const mitad = filas(['1', '2', '3'].flatMap(legajo => [{ ...vencido(2), legajo, dia: '2026-01-10', gan: '2026-01-10' }, ...[2, 3, 4].map(m => ({ ...vencido(m), legajo }))])).ganancias_tig;
  assert('si en su primer mes tuvo un pago de cada tipo, manda la mayoría de la empresa: falta diciembre', mitad.length === 12 && mitad.every(f => !f.DESDE_EL_PRINCIPIO), mitad.map(f => [f.legajo, f.FEC_PAGO, f.DESDE_EL_PRINCIPIO]));
  assert('en un cliente que paga en el mes, diciembre no es de este año', filas([{ ...mes('1', 1), dia: '2025-12-25', gan: '2025-12-25' }, mes('1', 1)]).ganancias_tig.length === 1);
  // El sueldo de junio es de julio para Ganancias y la tabla de julio todavía no existe.
  const julio = correr('impuesto', de(7, { tabla: JULIO_SIN_TABLA_NUEVA }), { period: '2026-06' });
  assert('julio pagado en junio, con siete meses de la tabla del primer semestre', !julio.res.error && !julio.marcadas.length && julio.res.conteos.evaluados === 3, julio.res);
  const agosto = correr('impuesto', de(8, { tabla: JULIO_SIN_TABLA_NUEVA }), { period: '2026-07' });
  assert('en agosto esa tabla ya no vale', agosto.marcadas.length === 3 && /siete meses de la tabla del primer semestre/.test(agosto.marcadas[0].obs), agosto.marcadas);
}
{
  const final = correr('impuesto', [...['1', '2'].map(l => mes(l, 5)), mes('3', 5, { tabla: FINAL_PRIMER_SEMESTRE, antes: 0 })], { period: '2026-05', bajas: { 3: '2026-05-20' } });
  assert('una baja del primer semestre va con el año entero de la tabla que hay', !final.marcadas.length && !final.avisos.some(f => f.legajo === '3'), final.res.filas);
}
// ── El F.572 ────────────────────────────────────────────────────────────────
{
  const anio = TODOS.flatMap(l => Array.from({ length: 11 }, (_, i) => mes(l, i + 1, { hijos: l === '2' ? 1 : 0 })));
  const zips = zip([xml(1), xml(2, { cargas: ['3'] }), xml(3)]);
  const bien = correr('impuesto', anio, { zips });
  assert('lo que tomó Meta4 es lo que declaró: cierra en verde', !bien.res.filas.length && bien.estado.estado === 'listo' && semaforoTierOf(bien.s) === 'ok', [bien.res, bien.estado]);
  const { marcadas } = correr('impuesto', nov(), { zips }), [f] = marcadas;
  assert('declaró un hijo y Meta4 no lo dedujo', marcadas.length === 1 && f.legajo === '2' && f.paso === 'Ganancia sujeta a impuesto' && cerca(f.dif, r2(NOV.hijo * 13 / 12)) && /Hijos: corresponde 2\.414\.706,87 y se tomó 0,00/.test(f.obs), marcadas);
  const otroEmpleo = correr('impuesto', anio.map(q => (q.legajo === '3' ? { ...q, acum: { ...q.acum, IMP_ANT_EMP: 40000, IMPUESTO: r2(q.acum.IMPUESTO - (q.dia === DIA(1) ? 40000 : 0)) } } : q)));
  assert('lo que retuvo un empleador anterior, si la base lo dice, no se avisa como de origen desconocido', !otroEmpleo.res.filas.length, otroEmpleo.res.filas);
  // Otra base lo guarda aparte: lo retenido en el año no lo trae, y la retención sale de restar los dos.
  const aparte = (r) => anio.map(q => (q.legajo === '3' ? { ...q, acum: { ...q.acum, IMP_ANT_EMP: 40000, ACM_IMPUESTO: r2(q.acum.ACM_IMPUESTO - 40000 - (q.dia === DIA(11) ? r : 0)), IMPUESTO: r2(q.acum.IMPUESTO - (q.dia === DIA(1) ? 40000 : 0) - (q.dia === DIA(11) ? r : 0)) } } : q));
  const queda = correr('impuesto', aparte(0));
  assert('una base que guarda aparte lo que retuvo otro empleador no marca a nadie', !queda.marcadas.length, queda.res.filas);
  assert('y si la retención está mal la marca igual', correr('impuesto', aparte(7000)).marcadas.map(f => f.legajo).join() === '3', correr('impuesto', aparte(7000)).res.filas);
  const anual = aparte(0).map(q => (q.legajo === '3' && q.dia === DIA(11) ? { ...q, acum: { ...q.acum, ACM_IMPUESTO: r2(q.acum.ACM_IMPUESTO + 40000) } } : q));
  assert('en esa base, un pago que ya lo trae adentro no lo suma dos veces', !correr('impuesto', anual).marcadas.length, correr('impuesto', anual).res.filas);
  // Un reingreso: lo que se le retuvo en el período anterior viene también como de otro empleo.
  const VUELTA = { altas: { 3: '2026-09-01' }, cambio: t => ({ ...t, fases_alta: [{ ID_EMPLEADO: '3', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-08-31 00:00:00', FEC_ANTIGUEDAD: '' }, ...t.fases_alta] }) };
  const hastaAgosto = r2(anio.filter(q => q.legajo === '3' && q.dia <= DIA(8)).reduce((a, q) => a + q.acum.IMPUESTO, 0));
  const reingreso = (anterior, deMas = 0, desdeMes = 1) => correr('impuesto', anio.filter(q => q.dia >= DIA(desdeMes)).map(q => (q.legajo === '3' && q.dia >= DIA(9) ? { ...q, acum: { ...q.acum, IMP_ANT_EMP: anterior, IMPUESTO: r2(q.acum.IMPUESTO + (q.dia === DIA(11) ? deMas : 0)) } } : q)), VUELTA);
  for (const m of [1, 5]) assert(`lo retenido antes de la baja no se cuenta dos veces en un reingreso, con los archivos desde el mes ${m}`, !reingreso(hastaAgosto, 0, m).marcadas.length, reingreso(hastaAgosto, 0, m).res.filas);
  const noConto = reingreso(hastaAgosto, 100000).marcadas;
  assert('si el reingreso no contó algo que le retuvieron, se marca', noConto.length === 1 && noConto[0].caso === 'no contó todo lo retenido antes' && noConto[0].efecto === 100000, noConto);
  assert('si lo de otro empleo no es justo lo de antes de la baja, puede ser de otro lado: se marca', reingreso(hastaAgosto + 50000).marcadas.length === 1, reingreso(hastaAgosto + 50000).marcadas);
  // Los archivos arrancan en el mes en que hubo un bono dos días después de la mensual, y Meta4 lo calculó antes: la mensual ya lo trae adentro.
  const conBono = (ganDelBono) => correr('impuesto', anio.filter(q => q.dia >= DIA(5)).flatMap(q => (q.legajo === '3' && q.dia === DIA(5) ? [
    { ...q, gan: '2026-05-29', acum: { ...q.acum, IMPUESTO: r2(q.acum.IMPUESTO - 50000) } },
    { ...q, dia: '2026-05-27', gan: ganDelBono, acum: { ...q.acum, TOT_CON_IMP: 0, IMPUESTO: 50000, ACM_IMPUESTO: r2(q.acum.ACM_IMPUESTO + 80000) } }] : [q]))).marcadas;
  assert('si la mensual y un bono tienen la misma fecha de Ganancias y el año sigue desde la mensual, no falta contar nada', !conBono('2026-05-29').length, conBono('2026-05-29'));
  assert('si el bono es posterior y el año sigue sin él, se marca', conBono('2026-05-30').some(f => f.caso === 'no contó todo lo retenido antes'), conBono('2026-05-30'));
  // Misma fecha de Ganancias, pero el bono ya cuenta lo que retuvo la mensual: vino después, y si el año sigue desde la mensual lo suyo se perdió.
  const seguido = correr('impuesto', anio.filter(q => q.dia >= DIA(5)).flatMap(q => (q.legajo === '3' && q.dia === DIA(5) ? [{ ...q, gan: '2026-05-29' },
    { ...q, dia: '2026-05-27', gan: '2026-05-29', acum: { ...q.acum, TOT_CON_IMP: 0, IMPUESTO: 50000, ACM_IMPUESTO: r2(q.acum.ACM_IMPUESTO + 50000) } }] : [q]))).marcadas;
  assert('si los dos tienen la misma fecha y los acumulados dicen cuál fue el último, no contarlo se marca', seguido.some(f => f.caso === 'no contó todo lo retenido antes'), seguido);
  // Volvió a entrar y el sistema arrancó de cero: lo que cobró y lo que se le retuvo antes de la baja no están en su cuenta.
  const bruto = r2(anio.filter(q => q.legajo === '3' && q.dia <= DIA(8)).reduce((a, q) => a + q.acum.TOT_CON_IMP, 0));
  const deCero = (cobrado) => correr('impuesto', anio.filter(q => q.legajo !== '3' || q.dia <= DIA(8) || q.dia === DIA(11)).map(q => (q.legajo === '3' && q.dia === DIA(11)
    ? { ...q, acum: { ...q.acum, ACM_IMPUESTO: q.acum.IMPUESTO, IMP_ANT_EMP: 0, IG_TOT_C_IM_ST: cobrado } } : q)), VUELTA).marcadas;
  const arranco = deCero(0).filter(f => f.caso === 'volvió a entrar y la cuenta arrancó de cero');
  assert('si volvió a entrar y la cuenta arrancó de cero, se dice y no se pone como importe todo lo retenido antes', arranco.length === 1 && arranco[0].efecto === null && /Volvió a entrar el 01\/09\/2026/.test(arranco[0].obs), deCero(0));
  assert('si contó lo que cobró y no lo que se le retuvo, es una diferencia de retención', deCero(bruto).some(f => f.caso === 'no contó todo lo retenido antes' && f.efecto > 0), deCero(bruto));
  const casiTodo = deCero(r2(bruto - 1000000));
  assert('si contó casi todo lo que cobró antes de la baja, tampoco arrancó de cero', casiTodo.some(f => f.caso === 'no contó todo lo retenido antes' && f.efecto > 0) && !casiTodo.some(f => /arrancó de cero/.test(f.caso)), casiTodo);
  const enParte = correr('impuesto', anio.filter(q => q.legajo !== '3' || q.dia <= DIA(8) || q.dia === DIA(11)).map(q => (q.legajo === '3' && q.dia === DIA(11)
    ? { ...q, acum: { ...q.acum, ACM_IMPUESTO: q.acum.IMPUESTO, IMP_ANT_EMP: 0, IG_TOT_C_IM_ST: 0, BASE_ANT_EMP: 1000000 } } : q)), VUELTA).marcadas;
  assert('si contó una parte de lo que cobró antes de la baja, no arrancó de cero: lo retenido que falta sale con importe', enParte.some(f => f.caso === 'no contó todo lo retenido antes' && f.efecto > 0) && !enParte.some(f => /arrancó de cero/.test(f.caso)), enParte);
  // Se fue después de un solo pago y ya cobró más desde que volvió que antes de irse.
  const PRONTO = { altas: { 3: '2026-02-01' }, cambio: t => ({ ...t, fases_alta: [{ ID_EMPLEADO: '3', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-01-31 00:00:00', FEC_ANTIGUEDAD: '' }, ...t.fases_alta] }) };
  const delTres = anio.filter(q => q.legajo === '3'), deEnero = delTres.find(q => q.dia === DIA(1)).acum;
  const largo = correr('impuesto', anio.map(q => (q.legajo === '3' && q.dia > DIA(1) ? { ...q, acum: { ...q.acum, IMP_ANT_EMP: 0, IG_TOT_C_IM_ST: q.acum.IG_TOT_C_IM_ST - deEnero.TOT_CON_IMP, ACM_IMPUESTO: r2(q.acum.ACM_IMPUESTO - deEnero.IMPUESTO) } } : q)), PRONTO).marcadas;
  assert('también si se fue después de un solo pago y desde que volvió ya cobró más que antes', largo.some(f => f.caso === 'volvió a entrar y la cuenta arrancó de cero') && !largo.some(f => f.caso === 'no contó todo lo retenido antes'), largo);
  // La indumentaria y el seguro mixto se llaman distinto según la base.
  for (const [columna, nombre] of [['IG_INDUMEN', 'indumentaria'], ['IG_INDUMENTARIA', 'indumentaria'], ['IG_SEGURO_MIXT', 'seguro mixto'], ['IG_SEGURO_MIXTO', 'seguro mixto']]) {
    const conDed = nov().map(q => { const c = mes(q.legajo, 11, { seguro: 300000 }).acum; return { ...q, acum: { ...c, IG_SEGURO_REMUN: 0, [columna]: c.IG_SEGURO_REMUN } }; });
    const d = correr('impuesto', conDed, { cambio: t => ({ ...t, rl_columnas: [...t.rl_columnas, { tabla: 'RL3', columna }] }) });
    assert(`lee ${nombre} de la columna ${columna}`, !d.marcadas.length && d.res.conteos?.evaluados === conDed.length, d.res);
  }
  // El sistema se olvida de contar 100.000 que ya retuvo, y los retiene de nuevo.
  const deNuevo = (pagos, x = 100000) => pagos.map(q => (q.legajo === '3' && q.dia === DIA(11) ? { ...q, acum: { ...q.acum, IMPUESTO: r2(q.acum.IMPUESTO + x) } } : q));
  const desde = (m) => anio.filter(q => q.dia >= DIA(m));
  for (const m of [1, 3, 10]) {
    const c = correr('impuesto', deNuevo(desde(m)), { zips });
    assert(`lo retenido antes de menos se marca, con los archivos desde el mes ${m}`, c.marcadas.length === 1 && c.marcadas[0].caso === 'no contó todo lo retenido antes' && c.marcadas[0].efecto === 100000, c.res.filas);
  }
  const cortado = correr('impuesto', desde(3), { zips });
  assert('sin los primeros pagos del año no cierra en verde: dice qué no se sabe', !cortado.marcadas.length && /3 legajos sin los pagos anteriores del año/.test(cortado.fuera) && semaforoTierOf(cortado.s) === 'warn', cortado.fuera);
  assert('ni si falta uno del medio', /3 legajos sin los pagos anteriores/.test(correr('impuesto', anio.filter(q => q.dia !== DIA(3)), { zips }).fuera));
  // El primer pago del archivo es uno especial calculado sin el mes anterior cerrado: de su acumulado no se puede partir.
  const especialDeJunio = TODOS.map(l => { const q = mes(l, 6); return { ...q, dia: '2026-06-06', recibo: { 1003: 1000 }, acum: { ...q.acum, TOT_CON_IMP: 1000, IMPUESTO: 0, ACM_IMPUESTO: 999999 } }; });
  for (const period of ['2026-06', '2026-11']) {
    const c = correr('impuesto', [...especialDeJunio, ...desde(6)].filter(q => q.dia <= `${period}-31`), { zips, period });
    assert(`un pago especial al principio del archivo no marca a nadie (${period})`, !c.res.filas.length, c.res.filas);
  }
  assert('con dos empleados no hay corrida principal, y el año igual está completo', filas(anio.filter(q => q.legajo !== '3' || q.dia >= DIA(6)), { altas: { 3: '2026-06-01' } }).ganancias_tig.every(f => f.DESDE_EL_PRINCIPIO));
  const enCasa = correr('impuesto', [...anio, ...TODOS.map(legajo => ({ legajo, dia: '2026-11-10', recibo: { 1700: 50000 }, acum: {} }))], { zips });
  assert('un pago aparte con sólo el reintegro por trabajo en casa no es gravado: no se nombra', !/cobraron algo/.test(enCasa.fuera), enCasa.fuera);
  const deDiciembre = TODOS.map(l => { const q = mes(l, 1); return { ...q, dia: '2026-01-05', gan: '2025-12-31', acum: { ...q.acum, IMPUESTO: 80000 } }; });
  assert('un pago de enero que para Ganancias es de diciembre no cuenta en el año', !correr('impuesto', [...deDiciembre, ...anio], { zips }).res.filas.length);
  const suelto = correr('impuesto', [...anio, { legajo: '2', dia: '2026-11-10', recibo: { 1003: 2000000 }, acum: { TOT_CON_IMP: 2000000 } }], { zips });
  assert('lo gravado de un pago de un solo legajo sin la cuenta se nombra', /1 legajo cobró algo.*\(2\)/.test(suelto.fuera), suelto.fuera);
  const aCuenta = correr('impuesto', anio.map(q => ({ ...q, acum: { ...q.acum, IG_DEB_CRED_BAN: q.legajo === '3' ? 500000 : 0 } })), { zips });
  assert('un pago a cuenta que tomó el sistema y nadie declaró no cierra en verde', aCuenta.marcadas.some(f => f.legajo === '3' && f.sinComparar && /500\.000,00/.test(f.obs)), aCuenta.res.filas);
  const meses = Array.from({ length: 11 }, (_, i) => TODOS.map(l => (l === '2' && i === 10 ? mes(l, 11, { seguro: 50000, recibo: { 8100: 50000 }, antes: mes(l, 10).acum.IMPUESTO_TOTAL }) : mes(l, i + 1)))).flat();
  const s = correr('impuesto', meses, { zips: zip([xml(1), xml(2), xml(3)]) });
  assert('el seguro de vida que sale del recibo se deduce aunque no lo haya declarado', !s.marcadas.length, s.res.filas);
}
// ── Contra los meses anteriores ─────────────────────────────────────────────
{
  const anio = (hasta, cambio = () => []) => TODOS.flatMap(l => Array.from({ length: hasta }, (_, i) => mes(l, i + 1, ...cambio(l, i + 1))));
  const r = correr('variaciones', anio(11));
  assert('un año parejo no marca a nadie en noviembre, aunque en julio haya cambiado la tabla', !r.res.error && !r.marcadas.length && r.res.conteos.evaluados === 3, r.res);
  const julio = correr('variaciones', anio(7), { period: '2026-07' }).marcadas;
  assert('en julio el impuesto baja con el mismo sueldo, y dice que cambió la tabla de ARCA', julio.length && julio.every(f => /^Impuesto|^Ganancia sujeta/.test(f.renglon) && /cambió la tabla de ARCA/.test(f.obs)), julio);
  const sube = correr('variaciones', anio(11, (l, m) => (l === '2' && m === 11 ? [{ sueldo: 9000000, bruto: 59000000 }] : [])));
  assert('un bruto que sube 80 % se marca, con el concepto que lo explica', sube.marcadas.some(f => f.legajo === '2') && sube.marcadas.some(f => f.renglon === 'Bruto gravado' && /cambió el concepto 1003 Sueldo Base/.test(f.obs)) && sube.marcadas.every(f => f.legajo === '2'), sube.marcadas);
  const enero = correr('variaciones', anio(1), { period: '2026-01' });
  assert('en enero no corre, y dice por qué', enero.estado.estado === 'no_puede' && /primer mes del año/.test(enero.estado.motivos.join()), enero.estado);
  // El 3 cobró sólo enero, y la baja se cargó en su ficha después de liquidarlo: la liquidación no la tiene (D-246).
  const fase = (alta, baja = '') => ({ ID_EMPLEADO: '3', FEC_ALTA_EMPLEADO: `${alta} 00:00:00`, FEC_BAJA: baja && `${baja} 00:00:00`, FEC_ANTIGUEDAD: '' });
  const seFue = (...fases) => correr('variaciones', anio(11).filter(q => q.legajo !== '3' || q.dia < '2026-02'), { cambio: t => ({ ...t, fases_alta: [...t.fases_alta.filter(f => f.ID_EMPLEADO !== '3'), ...fases] }) });
  const falta = /nada en éste, sin baja \(3\)/, yaBaja = seFue(fase('2020-01-01', '2026-01-29'));
  assert('quien se fue en un mes anterior no sale como «sin baja» aunque la liquidación no la traiga', !/en un mes anterior y nada en éste|baja este mes/.test(yaBaja.fuera), yaBaja.fuera);
  assert('si se fue este mes lo dice así', /1 legajo con baja este mes y sin nada de Ganancias \(3\)/.test(seFue(fase('2020-01-01', '2026-11-10')).fuera));
  assert('quien no tiene baja se sigue nombrando, y también quien reingresó', falta.test(seFue(fase('2020-01-01')).fuera) && falta.test(seFue(fase('2026-10-01'), fase('2020-01-01', '2026-01-29')).fuera));
  assert('sin meses anteriores del año tampoco', /ningún mes anterior/.test(correr('variaciones', nov()).estado.motivos.join()));
}
// ── Las percepciones que declaró en el F.572 ────────────────────────────────
{
  const [antes, dic] = [11, 12].map(m => mes('3', m)), determinado = dic.acum.IMPUESTO_TOTAL, retenido = antes.acum.ACM_IMPUESTO;
  const fila = (v, x = {}) => ({ ID_EMPLEADO: '3', ANIO: '2026', FEC_PROCESO: '2026-12-16 10:00:00', FEC_ULT_PRES: '2026-12-10 00:00:00', TOT_OTRAS_RET: v, ...x });
  /** Al 3 el sistema le descontó `p` de percepciones en diciembre: `declaro` son las filas importadas y `retuvo`, lo que le retuvo el sistema. */
  const dePercepciones = (p, declaro, retuvo = r2(determinado - retenido - p)) => correr('impuesto', TODOS.flatMap(l => [mes(l, 11), l === '3' ? { ...dic, acum: { ...dic.acum, IMPUESTO: retuvo, ACM_IMPUESTO: r2(retenido + retuvo), IG_DEB_CRED_BAN: p } } : mes(l, 12)]),
    { period: '2026-12', cambio: t => ({ ...t, ...(declaro ? { siradig_retenciones: declaro } : {}) }) });
  const bien = dePercepciones(100000, [fila('100000.00')]);
  assert('las percepciones declaradas que descontó en diciembre no son una diferencia, y se dice', !bien.marcadas.length && /A 1 legajo se le descontaron del impuesto las percepciones declaradas en el F\.572.*: 3, 100\.000,00\./.test(bien.res.notas.join('\n')), [bien.marcadas, bien.res.notas]);
  const piso = dePercepciones(determinado, [fila(String(determinado + 5000))]);
  assert('entran hasta el impuesto determinado: no devuelve más de lo que retuvo', !piso.marcadas.length && piso.res.notas.some(n => / de .*hasta el impuesto determinado: 3, .* de /.test(n)), [piso.marcadas, piso.res.notas]);
  const una = (r, texto) => r.marcadas.length === 1 && r.marcadas[0].legajo === '3' && r.marcadas[0].paso === 'Retención del mes' && texto.test(r.marcadas[0].obs);
  const otro = dePercepciones(100000, [fila('30000.00')]);
  assert('si descontó otro importe que el declarado se marca, con los dos', una(otro, /declaró percepciones por 30\.000,00, y con ellas la cuenta tampoco cierra: el sistema descontó 100\.000,00/), otro.marcadas);
  assert('si no declaró ninguna también', una(dePercepciones(100000, [fila('0.00')]), /no figuran percepciones: el sistema descontó 100\.000,00/), dePercepciones(100000, [fila('0.00')]).marcadas);
  assert('sin la tabla no se sabe, y no se da por bueno', una(dePercepciones(100000), /No se sabe si declaró percepciones/), dePercepciones(100000).marcadas);
  assert('vale la última importación del año', !dePercepciones(100000, [fila('30000.00', { FEC_PROCESO: '2026-09-01 10:00:00' }), fila('100000.00'), fila('7.00', { ANIO: '2025', FEC_PROCESO: '2027-01-05 10:00:00' })]).marcadas.length);
  assert('un error de otro importe se marca igual y dice cuánto declaró', una(dePercepciones(0, [fila('100000.00')], r2(determinado - retenido - 250000)), /declaró percepciones por 100\.000,00, y con ellas la cuenta tampoco cierra\./));
}
// ── Los aportes del otro empleo: están en cuatro columnas del acumulado ─────
{
  const COLS = ['JUB_ANT_EMP', 'L_19032_ANT_EMP', 'SOC_ANT_EMP', 'AD_O_SOC_ANT_EM'], conCols = (cs) => (t) => ({ ...t, rl_columnas: [...t.rl_columnas, ...cs.map(columna => ({ tabla: 'RL', columna }))] });
  const pagos = nov().map(q => (q.legajo === '1' ? { ...q, acum: { ...q.acum, JUB_ANT_EMP: 300, L_19032_ANT_EMP: 80, SOC_ANT_EMP: 70 } } : q));
  const tomo = (cs) => ['1', '2'].map(l => filas(pagos, { cambio: conCols(cs) }).ganancias_tig.findLast(f => f.legajo === l).APORTES_OTROS_EMP).join();
  assert('se suman, y a quien no tuvo otro empleo le da cero', tomo(COLS) === '450,0', tomo(COLS));
  const sinLista = filas(pagos, { cambio: t => ({ ...t, rl_columnas: undefined }) }).ganancias_tig;
  assert('sin la lista de columnas tampoco: lo que trajo puede ser una parte', sinLista.every(f => f.APORTES_OTROS_EMP === null), sinLista.map(f => f.APORTES_OTROS_EMP));
  // Lo importado se busca por persona: puede estar en su otro legajo.
  const conImportado = (ID_EMPLEADO, CUIL, fecha) => correr('impuesto', nov(), { zips: zip([xml(1, { cargas: ['3'] }), xml(2), xml(3)]), cambio: t => ({ ...t, siradig_retenciones: [{ ID_EMPLEADO, CUIL, ANIO: '2026', FEC_ULT_PRES: `${fecha} 00:00:00`, FEC_PROCESO: '2026-11-25 10:00:00', TOT_OTRAS_RET: '0.00' }] }) });
  const marca = (r) => r.marcadas.find(f => f.legajo === '1');
  assert('un F.572 importado más nuevo que el del ZIP: sin comparar, aunque esté en otro legajo de la persona', [['1', ''], ['77', cuil(1)]].every(([l, c]) => { const f = marca(conImportado(l, c, '2026-11-20')); return f?.sinComparar && /tiene importado uno del 20\/11\/2026/.test(f.obs); }), marca(conImportado('77', cuil(1), '2026-11-20')));
  assert('si lo importado es el del ZIP, se compara', marca(conImportado('1', '', '2026-11-05'))?.caso === 'hijos: distinto del F.572', marca(conImportado('1', '', '2026-11-05')));
  assert('si a la base le falta una columna no se sabe cuánto tomó', tomo(COLS.slice(0, 3)) === ',', tomo(COLS.slice(0, 3)));
}
// ── A mes vencido: el pago de diciembre es de enero del año que viene ───────
{
  const DE_ENERO = { gan: '2027-01-04' }, fiscal = (k) => (k < 12 ? { dia: DIA(k - 1), gan: DIA(k) } : { dia: DIA(11), gan: '2026-12-01' });
  const anioVencido = (l) => Array.from({ length: 11 }, (_, i) => ({ ...mes(l, i + 2), ...fiscal(i + 2) }));
  const minimo = (k) => deduccionesDeTabla(2026, k).minimo;
  const diciembre = (k, x = {}) => TODOS.map(l => { const q = mes(l, 1, x); return { ...q, dia: DIA(12), ...DE_ENERO, acum: { ...q.acum, IG_G_NO_IMP: minimo(k), IMPUESTO: k === 12 ? 0 : q.acum.IMPUESTO } }; });
  const base = TODOS.flatMap(anioVencido);
  const bien = correr('impuesto', [...base, ...diciembre(1)], { period: '2026-12' });
  assert('si dedujo lo de un mes no marca: dice que va con las tablas del año que viene', bien.res.filas.length === 3 && bien.res.filas.every(f => f.sinComparar && /es de 2027/.test(f.obs)), bien.res.filas);
  const mal = correr('impuesto', [...base, ...diciembre(12)], { period: '2026-12' });
  assert('si dedujo el año anterior entero se marca, con lo que dedujo y lo que retuvo', mal.res.conteos.alertas === 3 && mal.marcadas.every(f => f.caso === 'dedujo el mínimo del año anterior' && f.sistema === Math.round(minimo(12) * 100) / 100 && /es de 01\/2027.*lo de 12 meses de 2026.*lo de 1\. Se le retuvo 0,00/.test(f.obs)), mal.res.filas);

  const conBaja = correr('impuesto', [...base, ...diciembre(12)], { period: '2026-12', bajas: { 2: '2026-12-23' } });
  assert('una baja sí deduce el año entero: no se marca por eso', conBaja.marcadas.filter(f => f.caso === 'dedujo el mínimo del año anterior').map(f => f.legajo).join() === '1,3', conBaja.res.filas);
  // El aguinaldo se paga el 18 y para Ganancias es de este año: ése se controla, y del de enero se dice que va con otras tablas.
  const sac = (cambio = {}) => TODOS.map(l => { const q = anioVencido(l).at(-1); return { ...q, dia: '2026-12-18', gan: '2026-12-18', recibo: { 3613: 1000 }, acum: { ...q.acum, TOT_CON_IMP: 0, IMPUESTO: 0, ...(cambio[l] || {}) } }; });
  const delAnio = correr('impuesto', [...base, ...sac({ 1: { IMPUESTO: 300 }, 2: { BASE_IMPUESTO: 1 } }), ...diciembre(1)], { period: '2026-12' });
  assert('en diciembre controla el pago que todavía es de este año', delAnio.marcadas.map(f => f.legajo).join() === '1,2' && /3 legajos cobraron también un pago que para Ganancias es del año que viene/.test(delAnio.fuera), [delAnio.res.filas, delAnio.fuera]);
  const nadie = correr('impuesto', [...base, ...sac({ 2: { ACM_IMPUESTO: base.filter(q => q.legajo === '2').at(-1).acum.ACM_IMPUESTO + 5000 } }), ...diciembre(1)], { period: '2026-12' });
  assert('si ese pago no le retiene ni le devuelve a nadie, lo que falta se dice y queda para la anual', !nadie.res.conteos.alertas && /pago del 18\/12 es el último de 2026 .* a 1 legajo \(2\)\. Se ajusta en la liquidación anual/.test(nadie.fuera), [nadie.res.filas, nadie.fuera]);

  assert('dice de más y de menos con la frase entera', /ese pago le retuvieron de más a 1 legajo/.test(nadie.fuera), nadie.fuera);
  // Al 2 le retuvieron 300.000 de más el 10 y el pago del 18 no le retuvo a nadie: eso no se deja para la anual.
  const conError = correr('impuesto', [...base, { ...sac()[1], dia: '2026-12-10', gan: '2026-12-10', acum: { ...sac()[1].acum, IMPUESTO: 300000 } }, ...sac(), ...diciembre(1)], { period: '2026-12' });
  assert('a quien le retuvieron en el mes se lo controla igual', conError.marcadas.some(f => f.legajo === '2'), [conError.res.filas, conError.fuera]);
  const finalDeEnero = correr('impuesto', [...base, ...sac({ 2: { IMPUESTO_TOTAL: 1 } }), ...diciembre(1)], { period: '2026-12', bajas: { 2: '2026-12-23' } });
  assert('de una baja con la final fechada en enero no se controla el aguinaldo como si fuera la final', finalDeEnero.res.filas.some(f => f.legajo === '2' && f.sinComparar && /es de 2027/.test(f.obs)) && !finalDeEnero.marcadas.some(f => f.legajo === '2' && !f.sinComparar), finalDeEnero.res.filas);

  const v = correr('variaciones', [...base, ...diciembre(1)], { period: '2026-12' });
  assert('contra los meses anteriores no compara la cuenta que arranca de nuevo, y lo dice', !v.marcadas.length && /3 legajos cobraron este mes un pago que para Ganancias es del año que viene/.test(v.fuera) && !/un solo mes anterior/.test(v.fuera) && semaforoTierOf(v.s) !== 'ok', [v.marcadas, v.fuera]);
  const aportes = (x) => TODOS.flatMap(l => [...anioVencido(l).map(q => ({ ...q, acum: { ...q.acum, TOT_SAC_PRORRA: 0 } })), ...diciembre(1).filter(q => q.legajo === l).map(q => ({ ...q, acum: { ...q.acum, TOT_JUBILACION: q.acum.TOT_JUBILACION * 1.5, TOT_SAC_PRORRA: x } }))]);
  const conSac = (x) => correr('variaciones', aportes(x), { period: '2026-12', cambio: t => ({ ...t, rl_columnas: [...t.rl_columnas, { tabla: 'RL', columna: 'TOT_SAC_PRORRA' }] }) });
  assert('si el pago de enero trae el aguinaldo, sus aportes no se comparan y se dice', !conSac(2500000).marcadas.length && /3 legajos cobraron aguinaldo/.test(conSac(2500000).fuera), conSac(2500000).marcadas);
  assert('un ajuste de dos pesos del aguinaldo no tapa un aporte que cambió', conSac(2).marcadas.filter(f => f.renglon === 'Jubilación').length === 3, conSac(2).marcadas);
  const viejo = TODOS.flatMap(l => Array.from({ length: 3 }, (_, i) => mes(l, i + 1, l === '2' && i === 2 ? { sueldo: 9000000, bruto: 19000000 } : {})));
  const conViejo = correr('variaciones', [...viejo, { ...mes('2', 1), dia: '2026-01-05', gan: '2025-12-29', acum: { TOT_CON_IMP: 0 } }], { period: '2026-03' });
  assert('un pago de enero que para Ganancias es del año pasado no saca a enero de la comparación', JSON.stringify(conViejo.marcadas) === JSON.stringify(correr('variaciones', viejo, { period: '2026-03' }).marcadas) && conViejo.marcadas.length > 0, conViejo.marcadas);
  const sube = correr('variaciones', [...base, ...diciembre(1, { sueldo: 9000000, bruto: 9000000 })], { period: '2026-12' });
  assert('pero el bruto que cambia se marca igual, y sólo eso', sube.marcadas.length >= 3 && sube.marcadas.every(f => f.renglon === 'Bruto gravado' || f.renglon === 'Jubilación' || f.renglon === 'Ley 19.032' || f.renglon === 'Obra social') && sube.marcadas.filter(f => f.renglon === 'Bruto gravado').length === 3, sube.marcadas);
}
// ── Lo que hace falta ───────────────────────────────────────────────────────
{
  const sinBruto = correr('impuesto', nov(), { cambio: t => ({ ...t, totales: t.totales.filter(x => !/Tributables/.test(x.N_TOTAL)) }) });
  assert('sin el total que dice qué paga Ganancias no corre', sinBruto.estado.estado === 'no_puede' && /Tributables/.test(sinBruto.estado.motivos.join()), sinBruto.estado);
  const r = correr('impuesto', nov(), { cambio: t => ({ ...t, rl_columnas: t.rl_columnas.filter(c => c.columna !== 'BASE_IMPUESTO') }) });
  assert('una base que guarda lo calculado con otro nombre: no corre y dice qué columna falta', r.estado.estado === 'no_puede' && /BASE_IMPUESTO/.test(r.estado.motivos.join()), r.estado);
  const s = correr('impuesto', nov(), { cambio: t => ({ ...t, empleados: undefined }) });
  assert('sin el CUIL corre y dice que no puede buscar el F.572', s.estado.sinMirar.some(x => /CUIL/.test(x)) && !s.res.error, s.estado);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
