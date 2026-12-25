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

const TOTALES = { 1: 'Haberes', 3: 'Conceptos Tributables (Impuesto)', 5: 'Conceptos Exentos  (Impuesto)', 27: 'Total Mensual Seguro Sepelio', 28: 'Total Mensual Seguro Vida', 50: 'Haberes Imp. Prorr. con  Aporte', 55: 'S.A.C. Pagados' };
/** código → [nombre, columna, totales a los que suma] */
const CONCEPTOS = {
  1003: ['Sueldo Base', 'SUELDO', [1, 3]], 1141: ['Bono', 'BONO', [1, 50]], 3613: ['S.A.C. 1er. Semestre', 'SAC1', [1, 55]], 1700: ['Reintegro Home Office', 'HOME', [1, 5]], 1710: ['Viaticos exentos', 'VIATICOS', [1, 5]],
  8100: ['Seguro de Vida', 'SEG_VIDA', [28]], 8110: ['Sepelio', 'SEPELIO', [27]], 5010: ['Impuesto a las Ganancias', 'IMPUESTO', []], 4999: ['Total conceptos gravados', 'TOT_CON_IMP', []],
  6005: ['Jubilacion', 'TOT_JUB', []], 6015: ['Total jubilacion IG', 'TOT_JUBILACION', []],
};
const DE_GANANCIAS = ['IG_TOT_C_IM_ST', 'IG_TOT_JUB_ST', 'IG_T_19032_ST', 'IG_TOT_OB_S_ST', 'IG_RET_PRES', 'IG_SAC_PRES', 'IG_G_NO_IMP', 'IG_DED_ESP', 'BASE_IMPUESTO', 'IMPUESTO_TOTAL', 'ACM_IMPUESTO', 'IG_HIJOS_REM', 'IG_CONYUGE_REM',
  'IG_OCARGAS_REM', 'IG_CMASIS_REMUN', 'IG_SEGURO_REMUN', 'IG_CUOT_PRORRA', 'IG_PROR_AC', 'BASE_ANT_EMP', 'TOT_LEY_19032', 'TOT_OBRA_SOC', 'TOTAL_P_SAC', 'SAC_IMPO', 'IMP_D_IN_HIP_ST'];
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
    rl_fechas: pagos.flatMap(q => [['FECHA_PAGO_IG_ST', q.gan || q.dia], ...(bajas[q.legajo] ? [['FECHA_BAJA', bajas[q.legajo]]] : [])].map(([columna, v]) => de(q, { legajo: q.legajo, columna, valor: `${v} 00:00:00` }))),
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
  assert('una columna que en esta base se llama de otra manera', f.INT_CRED_HIPOT === 0 && filas([mes('1', 11, {}, { IMP_D_IN_HIP_ST: 1500 })]).ganancias_tig[0].INT_CRED_HIPOT === 1500);
  const sinLista = filas(nov(), { cambio: t => ({ ...t, rl_columnas: undefined }) }).ganancias_tig[0];
  assert('sin la lista de columnas de la base no se inventa el cero', sinLista.IG_ALQUILER === null && sinLista.IG_TOT_C_IM_ST === 55000000, sinLista);
  const { ganancias_tnm: tnm } = filas([mes('1', 11, { recibo: { 3613: 100 } })]);
  assert('cada concepto del recibo va con su renglón, y el SAC marcado', tnm.find(r => r.codigo === '1003').renglon === 'TOT_CON_IMP' && tnm.find(r => r.codigo === '6005').renglon === 'TOT_JUBILACION' && tnm.find(r => r.codigo === '3613').es_sac && !tnm.find(r => r.codigo === '1003').es_sac, tnm);
  assert('sin los conceptos del recibo no se sabe lo liquidado', filas(nov(), { cambio: t => ({ ...t, i_acumulado: undefined }) }).ganancias_tnm === null);
}
// ── El tope: lo cobrado en cada pago ────────────────────────────────────────
{
  const tope = (recibo) => filas([mes('1', 11, { recibo })]).ganancias_tig[0].BRUTO_TOPE;
  assert('el bono y el aguinaldo entran enteros en la base del tope, y el reintegro por trabajo en casa también', tope({ 1141: 900000 }) === 5900000 && tope({ 3613: 700000 }) === 5700000 && tope({ 1700: 50000 }) === 5050000);
  assert('otro exento no entra', tope({ 1710: 50000 }) === 5000000);
  const dos = filas([{ ...mes('1', 11), imput: DIA(9), acum: { TOT_CON_IMP: 100000, TOTAL_P_SAC: 100000 }, recibo: { 1003: 100000 } }, mes('1', 11)]).ganancias_tig;
  const [de9, de11] = [DIA(9), DIA(11)].map(d => dos.find(f => f.FEC_IMPUTACION === d));
  assert('un pago con dos imputaciones: todo lo cobrado va en la última, que es la que retiene', dos.length === 2 && de9.BRUTO_TOPE === 0 && de11.BRUTO_TOPE === 5100000 && de11.BASE_TOPE_SISTEMA === 5100000, dos);
  assert('un pago sin sus conceptos no tiene base del tope: no vale cero', filas([{ ...mes('1', 11), recibo: null }, mes('2', 11)]).ganancias_tig.find(f => f.legajo === '1').BRUTO_TOPE === null);
}
// ── El bono en cuotas, según cómo lo guarda cada base ───────────────────────
{
  const cuotas = (cols) => filas(cols.map((x, i) => mes('1', 8 + i, {}, x))).ganancias_tig.map(f => [f.IG_CUOT_PRORRA, f.IG_PROR_AC]);
  assert('la cuota que viene sólo en el pago del bono y después se suma a un acumulado queda en cada mes',
    JSON.stringify(cuotas([{ IG_CUOT_PRORRA: 100, IG_PROR_AC: 0 }, { IG_PROR_AC: 200 }, { IG_PROR_AC: 300 }])) === '[[100,100],[100,200],[100,300]]', cuotas([{ IG_CUOT_PRORRA: 100, IG_PROR_AC: 0 }, { IG_PROR_AC: 200 }, { IG_PROR_AC: 300 }]));
  assert('la que ya viene todos los meses no se toca', JSON.stringify(cuotas([{ IG_CUOT_PRORRA: 100 }, { IG_CUOT_PRORRA: 100 }])) === '[[100,0],[100,0]]', cuotas([{ IG_CUOT_PRORRA: 100 }, { IG_CUOT_PRORRA: 100 }]));
}
// ── El seguro de vida y el sepelio del recibo ───────────────────────────────
{
  const con = (m, x) => mes('1', m, { recibo: x });
  const anio = filas([con(1, { 8100: 100, 8110: 10 }), con(2, { 8100: 150 })]).ganancias_tig;
  assert('lo descontado en el recibo va acumulado en el año', anio.map(f => [f.RECIBO_2, f.RECIBO_5].join()).join(' ') === '100,10 250,10', anio);
  assert('si el paquete no arranca en enero no se sabe', filas([con(10, { 8100: 100 }), con(11, { 8100: 100 })]).ganancias_tig.every(f => f.RECIBO_2 === null));
  assert('salvo para quien ingresó después', filas([con(10, { 8100: 100 }), con(11, { 8100: 100 })], { altas: { 1: '2026-10-05' } }).ganancias_tig[1].RECIBO_2 === 200);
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
// ── Una base que guarda el acumulado sin la corrida, y paga a mes vencido ───
{
  const vencido = (m, x, rompe) => { const q = mes('1', m, x, rompe); const s = q.acum.TOT_CON_IMP; return { ...q, dia: DIA(m - 1), gan: DIA(m), acum: { ...q.acum, IG_TOT_C_IM_ST: q.acum.IG_TOT_C_IM_ST - s, IG_TOT_JUB_ST: r2(q.acum.IG_TOT_JUB_ST - s * 0.11), IG_T_19032_ST: r2(q.acum.IG_T_19032_ST - s * 0.03), IG_TOT_OB_S_ST: r2(q.acum.IG_TOT_OB_S_ST - s * 0.03) } }; };
  const de = (m, x, rompe) => TODOS.map(legajo => ({ ...vencido(m, x, rompe), legajo }));
  assert('cierra con las tablas del mes de Ganancias', !correr('impuesto', de(11), { period: '2026-10' }).marcadas.length, correr('impuesto', de(11), { period: '2026-10' }).res);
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
  const seguro = { 2: [{ seguro: 50000, recibo: { 8100: 50000 } }] };
  const meses = [...TODOS.map(l => mes(l, 1)), ...nov(seguro)];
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
  assert('sin meses anteriores del año tampoco', /ningún mes anterior/.test(correr('variaciones', nov()).estado.motivos.join()));
}
// ── Lo que hace falta ───────────────────────────────────────────────────────
{
  const r = correr('impuesto', nov(), { cambio: t => ({ ...t, rl_columnas: t.rl_columnas.filter(c => c.columna !== 'BASE_IMPUESTO') }) });
  assert('una base que guarda lo calculado con otro nombre: no corre y dice qué columna falta', r.estado.estado === 'no_puede' && /BASE_IMPUESTO/.test(r.estado.motivos.join()), r.estado);
  const s = correr('impuesto', nov(), { cambio: t => ({ ...t, empleados: undefined }) });
  assert('sin el CUIL corre y dice que no puede buscar el F.572', s.estado.sinMirar.some(x => /CUIL/.test(x)) && !s.res.error, s.estado);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
