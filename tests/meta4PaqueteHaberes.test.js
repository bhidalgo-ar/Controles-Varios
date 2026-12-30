// meta4PaqueteHaberes.test.js — Controles 23 (SAC liquidado contra recalculado), 24 (concepto que falta) y
// 25 (aumento sin retroactivo) del paquete Meta4, y el CBU o CUIL repetido del 06 (D-180). Un caso por regla.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteHaberes.test.js
//
// Datos inventados: legajos 1 a 25, importes redondos, jugadores de Banfield.

globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const {
  armarPaquete, NECESIDADES, evaluarNecesidades,
  runM4pSac, runM4pConceptoFalta, runM4pAumentoSinRetro, runM4pBancarios,
} = await import('./js/controls/meta4Paquete.js');
const { NECESIDADES_HABERES, TITULOS_HABERES, COLUMNAS_HABERES } = await import('./js/controls/meta4PaqueteHaberes.js');
const { PARAM_DEFS } = await import('./js/controls/meta4Parametros.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { legajosAlertaIncoherente, corridasRevisadas } = await import('./tests/helpers/legajosAlerta.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const correr = (fn, tablas, { period, ...opts }) => {
  const r = fn([], [], { paquete: armarPaquete(tablas, opts), period, carga: { tablas } });
  const problema = legajosAlertaIncoherente(r);
  if (problema) assert(`legajosAlerta de ${r?.controlId || 'un control'} coincide con sus alertas`, false, problema);
  return r;
};
const del = (r, leg) => (r.filas || []).filter(f => f.legajo === leg);

const COLS = {
  1002: ['PRECIO SUELDO', 'PR_SUELDO'], 1000: ['SUELDO', 'SUELDO'], 1100: ['ANTIGUEDAD', 'ANTIG'], 1200: ['PRESENTISMO', 'PRESEN'],
  1300: ['ADICIONAL ZONA', 'ZONA'], 1310: ['ADICIONAL ZONA NUEVO', 'ZONA2'], 1400: ['HORAS EXTRAS 50%', 'HE50'], 1500: ['RETROACTIVO SUELDO', 'RETRO'],
  4110: ['ENFERMEDAD', 'ENFER'], 1600: ['COMISIONES', 'COMIS'],
  3600: ['TOTAL PRECIOS PAGAS EXTRAS', 'BASE_SAC'], 580: ['DIAS DESCUENTO AGUINALDO', 'DTO_AGUI'], 5840: ['TOTAL REMUNERATIVO', 'TOT_REM'],
  3613: ['S.A.C. 1er. SEMESTRE', 'SAC1'], 3623: ['S.A.C. 2do. SEMESTRE', 'SAC2'], 3813: ['EGRESO S.A.C. 1er. SEMESTRE', 'SACE1'],
  3633: ['AJUSTE SAC 2do SEMESTRE', 'AJU'], 3643: ['AJUSTE SAC 1er SEMESTRE', 'AJU1'], 3556: ['PLUS VACACIONAL', 'PLUS_VAC'], 9000: ['LIQUIDO', 'NETO'],
};
const HABERES = ['1000', '1100', '1200', '1300', '1310', '1400', '1500', '4110', '1600', '3613', '3623', '3813', '3633', '3643'];
const BASE = {
  conceptos: Object.entries(COLS).map(([ID_CONCEPTO, [NOMBRE_LARGO, N_ACUMULADO]]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO })),
  rl_columnas: Object.values(COLS).map(([, columna]) => ({ tabla: 'RL', columna })),
  totales: [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }],
  normas: HABERES.map(ID_CONCEPTO => ({ ID_CONCEPTO, SALIDA_TOTAL: '1', ID_TOTAL: '' })),
};
const finDe = (mes) => `${mes}-${{ '02': 28, '04': 30, '06': 30, '09': 30, 11: 30 }[mes.slice(5)] || 31}`;
/** Una paga: { columna: valor } de un legajo en un mes, imputada a ese mes o a otro. */
const paga = (legajo, mes, valores, imput = mes, dia = finDe(mes)) => Object.entries(valores).map(([columna, valor]) => ({
  legajo, fec_pago: `${dia} 00:00:00`, fec_imputacion: `${finDe(imput)} 00:00:00`, columna, valor: String(valor) }));
const fase = (ID_EMPLEADO, alta, baja = '', antiguedad = alta) => ({ ID_EMPLEADO, FEC_ALTA_EMPLEADO: `${alta} 00:00:00`, FEC_BAJA: baja && `${baja} 00:00:00`, FEC_ANTIGUEDAD: `${antiguedad} 00:00:00` });
const SEM = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'];
/** Un semestre entero con la misma remuneración, salvo los meses de `otros`. */
const semestre = (leg, v, otros = {}) => SEM.flatMap(m => (otros[m] === null ? [] : paga(leg, m, { BASE_SAC: otros[m] ?? v, TOT_REM: otros[m] ?? v, SUELDO: otros[m] ?? v })));

// ── Registro ────────────────────────────────────────────────────────────────
for (const id of ['m4p_sac', 'm4p_concepto_falta', 'm4p_aumento_sin_retro']) {
  const c = CONTROL_REGISTRY[id];
  assert(`${id}: en el registry, con run, summarize y render`, c?.paquete === true && [c.run, c.summarize, c.renderResults].every(f => typeof f === 'function'));
  assert(`${id}: necesidades, título y columnas`, NECESIDADES[id] === NECESIDADES_HABERES[id] && c.label === TITULOS_HABERES[id] && typeof COLUMNAS_HABERES[id] === 'function');
}

// ── 23 SAC ──────────────────────────────────────────────────────────────────
{
  const acumulado_largo = [
    // 1: mejor mes abril (1.200.000), SAC 600.000: cierra.
    ...semestre('1', 1000000, { '2026-04': 1200000 }), ...paga('1', '2026-06', { SAC1: 600000 }),
    // 2: el SAC salió con junio y no con abril.
    ...semestre('2', 1000000, { '2026-04': 1200000 }), ...paga('2', '2026-06', { SAC1: 500000 }),
    // 3: cobró sueldo todo el semestre y no tiene SAC.
    ...semestre('3', 1000000),
    // 4: 15 días trabajados, mes mínimo.
    ...semestre('4', 600000, { '2026-01': null, '2026-02': null, '2026-03': null, '2026-04': null, '2026-05': null }), ...paga('4', '2026-06', { SAC1: 50000 }),
    // 5: ingresó el 1/4 (90 días): 1.000.000 / 360 × 90.
    ...semestre('5', 1000000, { '2026-01': null, '2026-02': null, '2026-03': null }), ...paga('5', '2026-06', { SAC1: 250000 }),
    // 6: 30 días de descuento de aguinaldo: 150 días.
    ...semestre('6', 1200000), ...paga('6', '2026-03', { DTO_AGUI: 30 }), ...paga('6', '2026-06', { SAC1: 500000 }),
    // 7: no se le descontaron.
    ...semestre('7', 1200000), ...paga('7', '2026-03', { DTO_AGUI: 30 }), ...paga('7', '2026-06', { SAC1: 600000 }),
    // 8: liquidación final el 28/2 con su SAC y reingreso el 1/3: cada tramo con su mejor mes.
    ...semestre('8', 900000, { '2026-01': 1200000, '2026-02': 900000 }), ...paga('8', '2026-02', { SACE1: 200000 }), ...paga('8', '2026-06', { SAC1: 300000 }),
    // 9: vino de otra empresa del grupo: el alta es de junio y le pagaron desde la antigüedad.
    ...paga('9', '2026-06', { BASE_SAC: 1000000, TOT_REM: 1000000, SUELDO: 1000000, SAC1: 500000 }),
    // 10: el plus vacacional está en la base y el cliente no lo lleva al SAC.
    ...semestre('10', 1000000, { '2026-02': 1300000 }), ...paga('10', '2026-02', { PLUS_VAC: 300000 }), ...paga('10', '2026-06', { SAC1: 500000 }),
    // 11: el SAC se pagó el 20 y la mensual del 30 quedó mejor: falta el ajuste.
    ...semestre('11', 1000000, { '2026-06': 1100000 }), ...paga('11', '2026-06', { SAC1: 500000 }, '2026-06', '2026-06-20'),
    // 12: SAC sin explicación.
    ...semestre('12', 1000000), ...paga('12', '2026-06', { SAC1: 400000 }),
    // 13: medio día de diferencia en un ingreso del semestre, por el redondeo de las unidades.
    ...semestre('13', 1000000, { '2026-01': null, '2026-02': null, '2026-03': null }), ...paga('13', '2026-06', { SAC1: 251000 }),
    // 15: la misma diferencia con el semestre entero es de importe.
    ...semestre('15', 1000000), ...paga('15', '2026-06', { SAC1: 501000 }),
    // 16: haberes con aporte, sin base de SAC (un pasante).
    ...SEM.flatMap(m => paga('16', m, { TOT_REM: 400000, SUELDO: 400000 })),
    // 14: todo lo remunerativo, con comisiones que no suman a la base.
    ...SEM.flatMap(m => paga('14', m, { BASE_SAC: 1000000, TOT_REM: 1500000, SUELDO: 1000000 })), ...paga('14', '2026-06', { SAC1: 750000, TOT_REM: 750000 }),
  ];
  const tablas = { ...BASE, acumulado_largo, fases_alta: [
    ...['1', '2', '3', '6', '7', '10', '11', '12', '14', '15', '16'].map(l => fase(l, '2020-01-01')),
    fase('13', '2026-04-01'), fase('4', '2026-06-16'), fase('5', '2026-04-01'), fase('8', '2020-01-01', '2026-02-28'), fase('8', '2026-03-01', '', '2020-01-01'), fase('9', '2026-06-01', '', '2023-04-01'),
  ] };
  const r = correr(runM4pSac, tablas, { period: '2026-06' });
  const f = (l) => del(r, l)[0] || {};
  assert('SAC: la mejor remuneración del semestre / 360 × días cierra al peso', !f('1').alerta && f('1').esperado === 600000 && f('1').mejorMes === '2026-04' && f('1').dias === 180, f('1'));
  assert('SAC: calculado sobre un mes que no es el mejor, y dice cuál tomó', f('2').alerta && f('2').dif === -100000 && f('2').caso === 'calculado sobre un mes que no es el mejor' && /01\/2026|05\/2026|06\/2026/.test(f('2').obs), f('2'));
  assert('SAC: en junio, quien cobró sueldo y no tiene SAC', f('3').caso === 'no cobró SAC' && f('3').sugerencia === 'real' && f('3').dif === -500000, f('3'));
  assert('SAC: el mínimo de un mes se explica', f('4').caso === 'mínimo de un mes' && f('4').sugerencia === 'explicado' && f('4').dias === 15, f('4'));
  assert('SAC: un ingreso del semestre, proporcional', !f('5').alerta && f('5').dias === 90, f('5'));
  assert('SAC: resta los días de descuento de aguinaldo', !f('6').alerta && f('6').dias === 150, f('6'));
  assert('SAC: sin descontar los días es una diferencia', f('7').caso === 'sin descontar los días' && f('7').sugerencia === 'real' && f('7').dif === 100000, f('7'));
  assert('SAC: liquidación final y reingreso pegado, cada tramo con su mejor mes', !f('8').alerta && f('8').esperado === 500000, f('8'));
  assert('SAC: contado desde la antigüedad reconocida', f('9').caso === 'contado desde la antigüedad reconocida' && f('9').sugerencia === 'explicado', f('9'));
  assert('SAC: sin el plus vacacional en la base', f('10').caso === 'sin las vacaciones en la base' && f('10').dif === -150000, f('10'));
  assert('SAC: el último mes quedó mejor después de pagar el SAC', f('11').caso === 'falta el ajuste del SAC' && f('11').sugerencia === 'explicado' && f('11').dif === -50000, f('11'));
  assert('SAC: sin ninguna explicación, probablemente real y con la cuenta', f('12').caso === 'SAC de menos' && f('12').sugerencia === 'real' && f('12').obs.includes('800.000,00'), f('12'));
  assert('SAC: un día o menos no se marca y se cuenta en las notas', !f('13').alerta && r.notas.some(n => n.includes('1 legajo difiere en 1 día')), r.notas);
  assert('SAC: con el semestre entero, menos de un día es una diferencia de importe', f('15').alerta && f('15').caso === 'SAC de más' && f('15').dif === 1000, f('15'));
  assert('SAC: quien cobra sin base de SAC queda dicho en las notas', !f('16').legajo && r.notas.some(n => n.includes('no hay SAC ni base de SAC') && /Legajos: 16\./.test(n)), r.notas);
  assert('SAC: todo lo remunerativo, sin contar el propio SAC', f('14').caso === 'calculado sobre todo lo remunerativo', f('14'));
  assert('SAC: cuenta legajos', r.conteos.evaluados === 15 && r.conteos.alertas === 10, r.conteos);

  // Si a otros les pagaron el SAC con las vacaciones adentro, no es el criterio del cliente.
  assert('SAC: sin vacaciones y nadie más con vacaciones, se explica', f('10').sugerencia === 'explicado', f('10'));
  const vac = correr(runM4pSac, { ...tablas, fases_alta: [...tablas.fases_alta, fase('17', '2020-01-01')], acumulado_largo: [...acumulado_largo,
    ...semestre('17', 1000000, { '2026-02': 1300000 }), ...paga('17', '2026-02', { PLUS_VAC: 300000 }), ...paga('17', '2026-06', { SAC1: 650000 })] }, { period: '2026-06' });
  assert('SAC: sin vacaciones y a otro sí se las sumaron, lo mira alguien', del(vac, '10')[0].sugerencia === null && del(vac, '10')[0].obs.includes('otro legajo'), del(vac, '10'));

  // El ajuste que quedó pendiente en junio se reclama en julio, y sólo eso.
  const julio = (extra) => correr(runM4pSac, { ...tablas, acumulado_largo: [...acumulado_largo, ...['11', '12'].flatMap(l => paga(l, '2026-07', { BASE_SAC: 1000000, SUELDO: 1000000 })), ...extra] }, { period: '2026-07' });
  const pend = julio([]);
  assert('SAC: en julio, el ajuste pendiente de junio es real y lo demás no se repite', pend.filas.length === 1 && pend.filas[0].legajo === '11' && pend.filas[0].sugerencia === 'real', pend.filas);
  assert('SAC: ...y si se pagó, no aparece', julio(paga('11', '2026-07', { AJU1: 50000 })).conteos.alertas === 0);

  // Con centavos: a quien cobró de más no le "falta un ajuste".
  const deMas = correr(runM4pSac, { ...BASE, fases_alta: [fase('1', '2020-01-01', '2026-05-15')], acumulado_largo: [...semestre('1', 1000000.33, { '2026-05': 700000, '2026-06': null }),
    ...paga('1', '2026-05', { BASE_SAC: -300000 }, '2026-04', '2026-05-31'), ...paga('1', '2026-05', { SACE1: 375000.12 }, '2026-05', '2026-05-31')] }, { period: '2026-05' });
  assert('SAC: nunca reclama un ajuste negativo', !deMas.filas.some(x => x.caso === 'falta el ajuste del SAC' && x.dif > 0), deMas.filas);

  // La baja de quien estaba de licencia: el mes no tiene base, el semestre sí.
  const lic = correr(runM4pSac, { ...BASE, fases_alta: [fase('1', '2020-01-01', '2026-04-30')], acumulado_largo: ['2026-01', '2026-02'].flatMap(m => paga('1', m, { BASE_SAC: 1000000 })).concat(paga('1', '2026-03', { SUELDO: 10 }), paga('1', '2026-04', { SUELDO: 10 })) }, { period: '2026-04' });
  assert('SAC: la baja sin SAC se marca aunque el mes de la baja no tenga base', lic.filas[0]?.caso === 'no cobró SAC' && lic.filas[0].sugerencia === null, lic);

  // Una liquidación final de marzo sin SAC.
  const baja = correr(runM4pSac, { ...BASE, fases_alta: [fase('1', '2020-01-01', '2026-03-31')], acumulado_largo: paga('1', '2026-01', { BASE_SAC: 1000000 }).concat(paga('1', '2026-02', { BASE_SAC: 1000000 }), paga('1', '2026-03', { BASE_SAC: 1000000 })) }, { period: '2026-03' });
  assert('SAC: una baja sin SAC en la liquidación final se marca en cualquier mes', baja.filas[0]?.caso === 'no cobró SAC' && baja.filas[0].dif === -250000 && baja.filas[0].obs.includes('2026-03-31'), baja);

  // El ajuste de un semestre cerrado: un retroactivo de mayo pagado en agosto sube el mejor mes.
  const con = (ajuste) => ({ ...BASE, fases_alta: [fase('1', '2020-01-01')], acumulado_largo: [
    ...semestre('1', 1000000), ...paga('1', '2026-06', { SAC1: 500000 }), ...paga('1', '2026-07', { BASE_SAC: 1000000 }),
    ...paga('1', '2026-08', { BASE_SAC: 1000000 }), ...paga('1', '2026-08', { BASE_SAC: 200000, ...ajuste }, '2026-05') ] });
  const sin = correr(runM4pSac, con({}), { period: '2026-08' });
  assert('SAC: retroactivo de un semestre cerrado sin el ajuste del SAC', del(sin, '1')[0]?.caso === 'falta el ajuste del SAC' && del(sin, '1')[0].sugerencia === 'real' && del(sin, '1')[0].dif === -100000, sin.filas);
  assert('SAC: ...y con el ajuste cierra', correr(runM4pSac, con({ AJU1: 100000 }), { period: '2026-08' }).conteos.alertas === 0);

  // El ajuste del segundo semestre pagado en enero es del año anterior.
  const S2 = ['2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12'];
  const enero = { ...BASE, fases_alta: [fase('1', '2020-01-01')], acumulado_largo: [...S2.flatMap(m => paga('1', m, { BASE_SAC: 1000000 })),
    ...paga('1', '2025-12', { SAC2: 450000 }), ...paga('1', '2026-01', { BASE_SAC: 1000000, AJU: 50000 })] };
  const rE = correr(runM4pSac, enero, { period: '2026-01' });
  assert('SAC: el ajuste del 2.º semestre que se paga en enero es del año anterior', rE.filas.length === 1 && rE.filas[0].semestre === '2.º semestre 2025' && !rE.filas[0].alerta, rE.filas);

  // Un cambio de empresa sin SAC de egreso es la misma relación, aunque después se vaya.
  const pase = { ...BASE, fases_alta: [fase('1', '2020-01-01', '2026-02-28'), fase('1', '2026-03-01', '2026-05-31')], acumulado_largo: [
    ...semestre('1', 900000, { '2026-01': 1200000, '2026-06': null }), ...paga('1', '2026-05', { SACE1: 500000 })] };
  assert('SAC: fases seguidas sin liquidación final en el medio son un solo tramo', correr(runM4pSac, pase, { period: '2026-05' }).conteos.alertas === 0);

  // Los días de descuento salen de las ausencias del mes y se graban en cada paga: el SAC pagado aparte repite los de la mensual.
  const aparte = (leg, dtoSac, dtoMes, sac, v = 1200000) => [...semestre(leg, v), ...paga(leg, '2026-06', { DTO_AGUI: dtoMes }), ...paga(leg, '2026-06', { SAC1: sac, TOT_REM: sac, DTO_AGUI: dtoSac }, '2026-06', '2026-06-18')];
  const legs = (n) => Array.from({ length: n }, (_, i) => fase(String(i + 1), '2020-01-01'));
  const sacAparte = correr(runM4pSac, { ...BASE, fases_alta: legs(7), acumulado_largo: [
    ...aparte('1', 30, 30, 500000),                                        // 150 días: cierra
    ...aparte('2', 30, 30, 600000),                                        // no se los descontaron
    ...aparte('3', 10, 25, 1200000 / 360 * 170),                           // el SAC salió con 10 y el mes cerró con 25
    ...aparte('4', 30, 30, 450000),                                        // le descontaron de más
    ...aparte('6', 45, 30, 1200000 / 360 * 135),                           // una licencia de mayo cargada tarde: sólo la trae la paga del SAC
    ...aparte('7', 45, 30, 1200000 / 360 * 150),                           // la misma, y le pagaron 15 días de más
    // 5: el SAC aparte y el ajuste con la mensual, que tampoco tiene haberes: valen los días de la última.
    ...semestre('5', 1200000, { '2026-06': null }), ...paga('5', '2026-06', { SAC1: 450000, TOT_REM: 450000, DTO_AGUI: 45 }, '2026-06', '2026-06-18'), ...paga('5', '2026-06', { AJU1: 50000, TOT_REM: 50000, DTO_AGUI: 30 }),
  ] }, { period: '2026-06' });
  const a = (l) => del(sacAparte, l)[0];
  assert('SAC pagado aparte: los días de descuento que repite la mensual se cuentan una sola vez', !a('1').alerta && a('1').dias === 150
    && sacAparte.notas.some(n => /^7 legajos cobraron el SAC en una paga aparte que repite los días/.test(n)), [a('1'), sacAparte.notas]);
  assert('SAC pagado aparte: si no se los descontaron, o le descontaron de más, se sigue marcando', a('2').caso === 'sin descontar los días' && a('4').caso === 'SAC de menos' && a('4').dif === -50000, [a('2'), a('4')]);
  assert('SAC pagado aparte: si las dos pagas no dicen los mismos días vale la que trae más, y se muestra la cuenta con los otros', a('3').alerta && a('3').dias === 155 && a('3').dif === 50000 && /tiene 10 días.*la otra del mes 25: la cuenta usa 25\. Con 10 daría 566\.666,67/.test(a('3').obs), a('3'));
  assert('SAC pagado aparte: si la del SAC trae más días, valen ésos: lo pagado de más no sale como de menos', !a('6').alerta && a('6').dias === 135 && a('7').alerta && a('7').dif === 50000, [a('6'), a('7')]);
  assert('SAC pagado aparte: los que no dicen los mismos días se nombran aunque cierren', sacAparte.notas.some(n => /^En 4 legajos la paga del SAC y la otra del mes no dicen los mismos días/.test(n)) && /Con 30 daría 500\.000,00/.test(a('6').obs), [sacAparte.notas, a('6')]);
  assert('SAC pagado aparte: dos pagas de sólo SAC, valen los días de la última', !a('5').alerta && a('5').dias === 150, a('5'));

  // Un segundo pago del mes que trae días de descuento, y Meta4 no los contó para el SAC.
  const seg = (leg, dias, sac) => [...SEM.flatMap(m => paga(leg, m, { BASE_SAC: 1200000, TOT_REM: 1200000, SUELDO: 1200000 }, m, `${m}-25`)), ...paga(leg, '2026-06', { SAC1: 1200000 / 360 * sac }, '2026-06', '2026-06-25'),
    ...Object.entries(dias).flatMap(([k, v]) => { const [mes, dia] = k.split('/'); return paga(leg, mes, { DTO_AGUI: v }, mes, `${mes}-${dia || 25}`); })];
  const segundos = correr(runM4pSac, { ...BASE, fases_alta: [...legs(5), fase('6', '2020-01-01', '2026-06-25'), fase('7', '2020-01-01', '2026-06-25'), fase('8', '2020-01-01'), fase('9', '2020-01-01', '2026-06-25'), fase('10', '2020-01-01')], acumulado_largo: [
    ...seg('1', { '2026-03': 30, '2026-03/28': 30 }, 150),                 // el segundo pago repite el mes entero
    ...seg('2', { '2026-03/28': 9 }, 180),                                 // sólo los trae el segundo pago
    ...seg('3', { '2026-04': 22, '2026-04/28': -22 }, 158),                // los devolvió el segundo pago
    ...seg('4', { '2026-03': 30, '2026-03/28': 30, '2026-05/28': 6 }, 150), // uno repite y otro no
    ...seg('5', { '2026-03': 5, '2026-03/28': 3 }, 160),                   // otra diferencia: no se explica con esto
    ...seg('6', { '2026-06/28': 5 }, 175),                                 // los que van de la baja a fin de mes
    ...seg('7', { '2026-06': 15, '2026-06/28': 5 }, 165),                  // licencia desde el 16 y baja el 25: trabajó 165 días
    // la devolución de marzo sale dos veces, en el segundo pago y como retroactivo de abril
    ...seg('8', { '2026-03': 30, '2026-03/28': -18 }, 168), ...paga('8', '2026-04', { DTO_AGUI: -18 }, '2026-03', '2026-04-25'),
    ...seg('9', { '2026-06/28': 5 }, 180),                                 // la mensual no trae días: cobró 5 de más
    ...seg('10', { '2026-02/27': 5, '2026-03': 30, '2026-03/28': 5 }, 145), // no contó uno de los dos de 5
  ] }, { period: '2026-06' });
  const g = (l) => del(segundos, l)[0], NC = 'no contó los días de un segundo pago';
  const nc = (l, sug, dif) => g(l).caso === NC && g(l).sugerencia === sug && Math.abs(g(l).dif - dif) < 0.02;
  assert('SAC, segundo pago del mes: si la otra paga también trae días, dice cuáles no se contaron y queda a confirmar', nc('1', null, 100000) && /30 días del pago del 2026-03-28\. Si son los mismos días que ya trae la otra paga, está bien/.test(g('1').obs), g('1'));
  assert('...si los trae sólo el segundo pago es una diferencia', nc('2', 'real', 30000) && /9 días del pago del 2026-03-28\. Ninguna otra paga/.test(g('2').obs), g('2'));
  assert('...también si son días devueltos', nc('3', null, -73333.33) && /la devolución de 22 días/.test(g('3').obs), g('3'));
  assert('...con dos segundos pagos, los nombra a los dos', nc('4', null, 120000) && /30 días del pago del 2026-03-28, 6 días del pago del 2026-05-28/.test(g('4').obs), g('4'));
  assert('...otra diferencia se sigue marcando como antes', g('5').caso === 'SAC de menos' && g('5').sugerencia === 'real', g('5'));
  assert('...los días que van de la baja a fin de mes pueden estar ya afuera por la fecha', nc('6', null, 16666.66) && /o los que siguen a la baja/.test(g('6').obs), g('6'));
  assert('...y si la mensual también los descontó, reconoce que se restaban dos veces', nc('7', null, 33333.33) && /Coincide con 165 días/.test(g('7').obs), g('7'));
  assert('...una devolución que sale dos veces', nc('8', null, -60000) && /la devolución de 18 días del pago del 2026-03-28/.test(g('8').obs), g('8'));
  assert('...el que se fue y cobró el semestre entero, sin días en la mensual, no se confunde con lo anterior', g('9').caso === 'SAC de más' && g('9').sugerencia === 'real', g('9'));
  assert('...si hay dos lecturas que dan lo mismo, lo dice', g('10').caso === NC && /más de una combinación/.test(g('10').obs), g('10'));

  // Una licencia que se corrigió al mes siguiente deja días de descuento en negativo: sin SAC aparte, restan igual.
  const devueltos = correr(runM4pSac, { ...BASE, fases_alta: legs(1), acumulado_largo: [...semestre('1', 1200000), ...paga('1', '2026-05', { DTO_AGUI: 10 }), ...paga('1', '2026-06', { DTO_AGUI: -10, SAC1: 600000, TOT_REM: 600000 })] }, { period: '2026-06' });
  assert('SAC: los días de descuento devueltos en otro mes se compensan', !devueltos.conteos.alertas && del(devueltos, '1')[0].dias === 180, devueltos.filas);

  // Por quincena, cada una trae sus días, también la que con todo el período sin goce sólo liquida el SAC.
  const q = (leg, d1, d2, v1, v2, sac) => [...semestre(leg, 1200000, { '2026-06': null }), ...paga(leg, '2026-06', { DTO_AGUI: d1, ...(v1 ? { BASE_SAC: v1, TOT_REM: v1 } : {}) }, '2026-06', '2026-06-15'),
    ...paga(leg, '2026-06', { DTO_AGUI: d2, SAC1: sac, TOT_REM: v2 + sac, ...(v2 ? { BASE_SAC: v2 } : {}) }, '2026-06', '2026-06-20')];
  const quin = correr(runM4pSac, { ...BASE, fases_alta: legs(3), acumulado_largo: [
    ...q('1', 5, 5, 400000, 400000, 1200000 / 360 * 170), ...q('2', 5, 15, 400000, 0, 1200000 / 360 * 160), ...q('3', 5, 5, 400000, 400000, 1200000 / 360 * 175)] }, { period: '2026-06' });
  assert('SAC por quincena: los días de las dos se suman, aunque sean iguales o una traiga sólo el SAC', [['1', 170], ['2', 160]].every(([l, d]) => !del(quin, l)[0].alerta && del(quin, l)[0].dias === d), quin.filas);
  assert('SAC por quincena: si se descontó una sola, se marca', del(quin, '3')[0].alerta && del(quin, '3')[0].dias === 170, del(quin, '3'));
  // Una liquidación final trae los días de su tramo: no repite los de la mensual.
  const fin = correr(runM4pSac, { ...BASE, fases_alta: [fase('1', '2020-01-01', '2026-06-28')], acumulado_largo: [...semestre('1', 1200000), ...paga('1', '2026-06', { DTO_AGUI: 2 }, '2026-06', '2026-06-25'),
    ...paga('1', '2026-06', { SACE1: 1200000 / 360 * 168, TOT_REM: 1200000 / 360 * 168, DTO_AGUI: 8 })] }, { period: '2026-06' });
  assert('SAC de una liquidación final: sus días se suman a los de la mensual', !fin.filas[0].alerta && fin.filas[0].dias === 168, fin.filas);

  const corto = { ...tablas, acumulado_largo: acumulado_largo.filter(x => x.fec_pago > '2026-03') };
  assert('SAC: sin un mes del semestre no corre, y dice cuál', evaluarNecesidades('m4p_sac', { tablas: corto }, armarPaquete(corto), '2026-06').motivos.join().includes('2026-01')
    && correr(runM4pSac, corto, { period: '2026-06' }).error?.startsWith('Sin controlar'));
  const nadie = correr(runM4pSac, { ...tablas, acumulado_largo: semestre('1', 1000000) }, { period: '2026-05' });
  assert('SAC: un mes sin SAC es sin dato, no verde', !!nadie.sinDato && nadie.conteos.evaluados === 0, nadie);
  assert('SAC: en mayo que nadie cobre es lo esperable, y va como sin movimientos (D-234)', nadie.sinMovimientos === true, nadie);
  const enJunio = correr(runM4pSac, { ...tablas, acumulado_largo: [...semestre('1', 1000000), ...paga('1', '2026-06', { TOT_REM: 1000000 })] }, { period: '2026-06' });
  assert('SAC: en junio que nadie cobre se marca, no pasa por sin movimientos', !enJunio.sinMovimientos && enJunio.filas[0]?.alerta, enJunio);
}

// ── 23 SAC: el ajuste con otro número y la contratación anterior sin SAC (D-206) ──
{
  const acumulado_largo = [
    // 1: el SAC salió el 20/6 y la mensual de junio quedó mejor; el ajuste se pagó en julio, imputado a junio.
    ...semestre('1', 1000000, { '2026-06': 1100000 }), ...paga('1', '2026-06', { SAC1: 500000 }, '2026-06', '2026-06-20'),
    ...paga('1', '2026-07', { SAC_AJ: 50000 }, '2026-06'), ...paga('1', '2026-07', { BASE_SAC: 1100000, SUELDO: 1100000 }),
    // 2: el mismo ajuste, corto en 20.000.
    ...semestre('2', 1000000, { '2026-06': 1100000 }), ...paga('2', '2026-06', { SAC1: 500000 }, '2026-06', '2026-06-20'),
    ...paga('2', '2026-07', { SAC_AJ: 30000 }, '2026-06'), ...paga('2', '2026-07', { BASE_SAC: 1100000, SUELDO: 1100000 }),
  ];
  const con = (nombre) => ({ ...BASE, conceptos: [...BASE.conceptos, { ID_CONCEPTO: '3855', NOMBRE_LARGO: nombre, N_ACUMULADO: 'SAC_AJ' }], rl_columnas: [...BASE.rl_columnas, { tabla: 'RL', columna: 'SAC_AJ' }],
    acumulado_largo, fases_alta: ['1', '2'].map(l => fase(l, '2020-01-01')) });
  const r = correr(runM4pSac, con('Sac Ajuste'), { period: '2026-07' });
  assert('SAC: el ajuste pagado con el concepto «Sac Ajuste» cuenta como SAC del semestre', del(r, '1')[0]?.alerta === false && del(r, '1')[0].pagado === 550000, del(r, '1'));
  assert('SAC: si ese ajuste quedó corto, la diferencia es sólo lo que falta', del(r, '2')[0]?.alerta && del(r, '2')[0].dif === -20000, del(r, '2'));
  const c = correr(runM4pSac, con('Contingencia SAC'), { period: '2026-07' });
  assert('SAC: el mismo número con otro nombre no es SAC pagado', del(c, '1')[0]?.caso === 'falta el ajuste del SAC' && del(c, '1')[0].pagado === 500000, del(c, '1'));
}
{
  // Pasantía hasta el 9/4 y contrato desde el 10/4: 81 días. 1.000.000 / 360 × 81 = 225.000.
  const pasantia = (l, mas = {}) => ['2026-01', '2026-02', '2026-03'].flatMap(m => paga(l, m, { SUELDO: 400000, NETO: 400000, ...mas }));
  const contrato = (l, sac) => [...['2026-04', '2026-05', '2026-06'].flatMap(m => paga(l, m, { BASE_SAC: 1000000, SUELDO: 1000000, TOT_JUB: 110000 })), ...paga(l, '2026-06', { SAC1: sac })];
  const conJub = { ...BASE, conceptos: [...BASE.conceptos, { ID_CONCEPTO: '6005', NOMBRE_LARGO: 'JUBILACION', N_ACUMULADO: 'TOT_JUB' }], rl_columnas: [...BASE.rl_columnas, { tabla: 'RL', columna: 'TOT_JUB' }] };
  const tablas = { ...conJub, acumulado_largo: [
    ...pasantia('1'), ...contrato('1', 225000), ...pasantia('2'), ...contrato('2', 225000), ...pasantia('3'), ...contrato('3', 200000),
    // 4: antigüedad nueva, pero la contratación anterior sí sumaba a la base del SAC. 5: antes no cobró nada (sólo días).
    ...pasantia('4', { BASE_SAC: 400000 }), ...contrato('4', 225000), ...paga('5', '2026-02', { DTO_AGUI: 0, HE50: 1 }), ...contrato('5', 225000),
    // 6: antes le descontaban jubilación: era un empleado y lo que falta es la base del SAC.
    ...pasantia('6', { TOT_JUB: 44000 }), ...contrato('6', 225000),
  ], fases_alta: ['1', '2', '3', '4', '5', '6'].flatMap(l => [fase(l, '2025-05-19', '2026-04-09'), fase(l, '2026-04-10', '', l === '2' ? '2025-05-19' : '2026-04-10')]) };
  const r = correr(runM4pSac, tablas, { period: '2026-06' });
  const f = (l) => del(r, l)[0] || {};
  assert('SAC: la contratación anterior sin base de SAC no suma días', f('1').alerta === false && f('1').dias === 81 && r.notas.some(n => /contratación nueva/.test(n) && /Legajos: 1, 3\./.test(n)), [f('1'), r.notas]);
  assert('SAC: si conserva la antigüedad, es la misma relación y cuenta el semestre entero', f('2').alerta && f('2').dias === 180, f('2'));
  assert('SAC: con los días de la nueva, una diferencia de importe se sigue marcando', f('3').alerta && f('3').dif === -25000, f('3'));
  assert('SAC: si la contratación anterior llevaba SAC, o no cobró nada en ella, los días cuentan', f('4').dias === 180 && f('5').dias === 180, [f('4'), f('5')]);
  assert('SAC: si antes le descontaban jubilación, no es una pasantía: se sigue marcando', f('6').alerta && f('6').dias === 180, f('6'));
  // Contrato nuevo ya cargado para el semestre que viene: en junio el semestre es todo de la contratación anterior.
  const proximo = correr(runM4pSac, { ...conJub, acumulado_largo: [...SEM.flatMap(m => paga('7', m, { SUELDO: 400000, NETO: 400000 })), ...paga('7', '2026-06', { SAC1: 200000 })],
    fases_alta: [fase('7', '2025-05-19', '2026-06-30'), fase('7', '2026-07-01')] }, { period: '2026-06' });
  assert('SAC: un contrato que empieza el semestre siguiente no cambia los días de éste', del(proximo, '7')[0]?.dias === 180 && !proximo.notas.some(n => /contratación nueva/.test(n)), proximo);
}

// ── 24 Concepto que falta ───────────────────────────────────────────────────
{
  const M = ['2026-08', '2026-09', '2026-10', '2026-11'];
  const quienes = Array.from({ length: 25 }, (_, i) => String(i + 1));
  const sinEl = (l, m, c) => m === '2026-11' && ({ '1': 'ANTIG', '2': 'PRESEN', '3': 'ANTIG' }[l] === c || (c === 'ZONA' && Number(l) <= 14));
  const acumulado_largo = quienes.flatMap(l => M.flatMap(m => paga(l, m, Object.fromEntries(
    Object.entries({ SUELDO: 1000000, ANTIG: 100000, PRESEN: 80000, ZONA: 50000, HE50: m === '2026-11' ? 0 : 30000 }).filter(([c, v]) => v && !sinEl(l, m, c))))));
  acumulado_largo.push(...paga('2', '2026-11', { ENFER: 200000 }), ...paga('3', '2026-11', { ZONA2: 100000 }));
  // 4: la antigüedad de noviembre se pagó en otra paga del mismo mes, partida en dos.
  acumulado_largo.push(...paga('4', '2026-11', { ANTIG: -100000 }), ...paga('4', '2026-11', { ANTIG: 100000 }, '2026-11', '2026-11-15'));
  const tablas = { ...BASE, acumulado_largo, fases_alta: quienes.map(l => fase(l, '2020-01-01', l === '20' ? '2026-11-10' : '')) };
  const r = correr(runM4pConceptoFalta, tablas, { period: '2026-11' });
  if (r.error) console.error(r.error);
  assert('falta: a uno de muchos, probablemente real', del(r, '1')[0]?.concepto === '1100 ANTIGUEDAD' && del(r, '1')[0].sugerencia === 'real' && del(r, '1')[0].ultimo === 100000, del(r, '1'));
  assert('falta: el presentismo en un mes con ausencias se explica', del(r, '2')[0]?.caso === 'premio perdido en un mes con ausencias' && del(r, '2')[0].sugerencia === 'explicado', del(r, '2'));
  assert('falta: con otro concepto del mismo importe en su lugar', del(r, '3')[0]?.caso === 'aparece otro concepto en su lugar' && del(r, '3')[0].sugerencia === 'explicado', del(r, '3'));
  assert('falta: suma todas las pagas del mes', del(r, '4').length === 0, del(r, '4'));
  const general = r.filas.filter(f => f.aviso);
  assert('falta: lo que le falta a la mitad o más es un aviso por concepto y no cuenta legajos', general.length === 1 && general[0].concepto === '1300 ADICIONAL ZONA' && !general[0].alerta && r.fueraDeLegajo.length === 1, general);
  assert('falta: las horas extras no se miran', !r.filas.some(f => f.concepto?.includes('HORAS')));
  assert('falta: el egreso del mes no se mira', r.conteos.evaluados === 24 && r.conteos.alertas === 3, r.conteos);
  for (const nombre of ['Bonif Adicional trab. fin de semana', 'Bonif. trab. fin de semana', 'Bonif Adicional trab fin semana No Rem']) {
    const finde = correr(runM4pConceptoFalta, { ...tablas, conceptos: tablas.conceptos.map(c => (c.N_ACUMULADO === 'ANTIG' ? { ...c, NOMBRE_LARGO: nombre } : c)) }, { period: '2026-11' });
    assert(`falta: lo que se paga por trabajar el fin de semana, como un feriado, no se espera todos los meses (${nombre})`, finde.conteos.alertas < r.conteos.alertas, finde.filas);
  }
  const conRedondeo = correr(runM4pConceptoFalta, { ...tablas, conceptos: tablas.conceptos.map(c => (c.N_ACUMULADO === 'ANTIG' ? { ...c, NOMBRE_LARGO: 'REDONDEO' } : c)) }, { period: '2026-11' });
  assert('falta: el redondeo va y viene solo, no se mira', !conRedondeo.filas.some(f => f.concepto?.includes('REDONDEO')) && conRedondeo.conteos.alertas === 1, conRedondeo.filas);
  const conParam = correr(runM4pConceptoFalta, tablas, { period: '2026-11', parametros: { cliente: { conceptos_que_pueden_faltar: [1100] } } });
  assert('falta: el parámetro del cliente saca un concepto que va y viene', !conParam.filas.some(f => f.concepto?.includes('ANTIGUEDAD')) && conParam.conteos.alertas === 1 && conParam.parametrosCliente.length > 0, conParam);
  assert('falta: el parámetro está declarado para este control', PARAM_DEFS.conceptos_que_pueden_faltar.controles.join() === 'm4p_concepto_falta');
  // Comisiones que se pagan siempre imputadas al mes anterior: se miran por mes de pago.
  const comis = (ult) => ({ ...BASE, fases_alta: [fase('1', '2020-01-01')], acumulado_largo: M.flatMap((m, i) => [...paga('1', m, { SUELDO: 1000000 }),
    ...(i < 3 || ult ? paga('1', m, { COMIS: 70000 }, ['2026-07', '2026-08', '2026-09', '2026-10'][i]) : [])]) });
  assert('falta: comisiones imputadas al mes anterior, pagadas: nada', correr(runM4pConceptoFalta, comis(true), { period: '2026-11' }).conteos.alertas === 0);
  assert('falta: ...y si este mes no se pagaron, las marca', correr(runM4pConceptoFalta, comis(false), { period: '2026-11' }).conteos.alertas === 1);
}

// ── 25 Aumento sin retroactivo ──────────────────────────────────────────────
{
  const M = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const sueldos = {
    1: [1000, 1000, 1000, 1000, 1100],       // aumento de noviembre, pagado
    2: [1000, 1000, 1000, 1000, 1000],       // aumento de noviembre, cargado después de la paga
    3: [1000, 1000, 1000, 1100, 1100],       // vigencia septiembre, cobrado desde octubre, sin la diferencia
    4: [1000, 1000, 1000, 1100, 1100],       // igual, con el retroactivo imputado a septiembre
    5: [1000, 1000, 1000, 1000, 1000],       // baja del valor: no es un aumento
    6: [null, null, null, null, 1000],       // ingreso
    7: [1000, 1000, 1000, 1100, 1100],       // vigencia noviembre, pero octubre ya cobró el valor nuevo
    8: [1000, 1000, 1000, 1000, 1000.5],     // aumento de 0,05 %, pagado
    9: [1000, 1000, 1000, 1000, 900],      // aumento de noviembre con la paga más baja (días)
  };
  const acumulado_largo = Object.entries(sueldos).flatMap(([l, xs]) => M.flatMap((m, i) => (xs[i] === null ? [] : paga(l, m, { SUELDO: xs[i] * 1000, PR_SUELDO: xs[i] * 1000 }))));
  acumulado_largo.push(...paga('4', '2026-10', { SUELDO: 100000 }, '2026-09'));
  const val = (ID_EMPLEADO, valor, desde, hasta = '', modificado = desde) => ({ ID_EMPLEADO, FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', ID_CONCEPTO: '1002', FEC_INICIO: `${desde} 00:00:00`, FEC_FIN: hasta && `${hasta} 00:00:00`, VALOR: String(valor), FEC_ULT_ACTUALIZAC: `${modificado} 00:00:00` });
  const tablas = { ...BASE, acumulado_largo,
    formulas_vigentes: [{ ID_CONCEPTO: '1000', LONG_INFO: 'acaba(@1002)' }],
    fases_alta: Object.keys(sueldos).map(l => fase(l, l === '6' ? '2026-11-01' : '2020-01-01')),
    val_fase_alta: [
      ...['1', '2'].flatMap(l => [val(l, 1000000, '2025-01-01', '2026-10-31'), val(l, 1100000, '2026-11-01', '', l === '2' ? '2026-12-02' : '2026-11-05')]),
      ...['3', '4'].flatMap(l => [val(l, 1000000, '2025-01-01', '2026-08-31'), val(l, 1100000, '2026-09-01')]),
      val('5', 1000000, '2025-01-01', '2026-10-31'), val('5', 900000, '2026-11-01'), val('6', 1000000, '2026-11-01'),
      ...[['7', 1100000], ['8', 1000500], ['9', 1100000]].flatMap(([l, v]) => [val(l, 1000000, '2025-01-01', '2026-10-31'), val(l, v, '2026-11-01')]),
    ] };
  const r = correr(runM4pAumentoSinRetro, tablas, { period: '2026-11' });
  assert('aumento: pagado en el mes, no se marca', del(r, '1').length === 1 && !del(r, '1')[0].alerta, del(r, '1'));
  assert('aumento: cargado después de la paga, con la fecha y la diferencia estimada', del(r, '2')[0]?.alerta && del(r, '2')[0].caso === 'aumento del mes que no está en la paga'
    && del(r, '2')[0].obs.includes('después de la paga del 2026-11-30') && Math.abs(del(r, '2')[0].estimada - 100000) < 0.02, del(r, '2'));
  assert('aumento: de un mes anterior que se empezó a pagar tarde', del(r, '3')[0]?.caso === 'aumento anterior sin la diferencia pagada' && del(r, '3')[0].sugerencia === 'real', del(r, '3'));
  assert('aumento: con el retroactivo imputado al mes, no se marca', del(r, '4').length === 1 && !del(r, '4')[0].alerta, del(r, '4'));
  assert('aumento: una baja del valor y un ingreso no son aumentos', !del(r, '5').length && !del(r, '6').length);
  assert('aumento: cuenta los legajos con aumento', r.conteos.evaluados === 6 && r.conteos.alertas === 2, r.conteos);
  assert('aumento: si el valor nuevo ya se cobraba, no se marca', del(r, '7').length === 1 && !del(r, '7')[0].alerta, del(r, '7'));
  assert('aumento: uno chico pagado entero no es "la paga no se movió"', del(r, '8').length === 1 && !del(r, '8')[0].alerta, del(r, '8'));
  assert('aumento: si la paga bajó no se da por pagado: queda para mirar a mano', !del(r, '9').length && r.notas.some(n => n.startsWith('Para mirar a mano') && n.includes('Legajos: 9.')), r.notas);
  const sinFormulas = { ...tablas }; delete sinFormulas.formulas_vigentes;
  const sf = correr(runM4pAumentoSinRetro, sinFormulas, { period: '2026-11' });
  assert('aumento: sin fórmulas no puede seguir el sueldo cargado, y no sale en verde', !!sf.sinDato && sf.notas.some(n => n.includes('no llevan a ningún haber')), sf);
}

// ── 06 CBU o CUIL repetido ──────────────────────────────────────────────────
{
  function armarCbu(b1, b2) {
    const dv = (b, w) => (10 - (w.reduce((a, x, i) => a + Number(b[i]) * x, 0) % 10)) % 10;
    return b1 + dv(b1, [7, 1, 3, 9, 7, 1, 3]) + b2 + dv(b2, [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]);
  }
  const cbu = (n) => armarCbu('0000003', String(n).padStart(13, '0'));
  const cuil = (n) => String(n).repeat(11);
  const pago = (ID_EMPLEADO, CBU, extra = {}) => ({ ID_EMPLEADO, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_BANCO: '3', ID_FORMA_PAGO: '1', CBU, ...extra });
  const legs = ['1', '2', '3', '4', '5', '6', '8', '9'];
  const tablas = { ...BASE, rl_columnas: BASE.rl_columnas,
    acumulado_largo: legs.flatMap(l => ['2026-10', '2026-11'].flatMap(m => paga(l, m, { SUELDO: 1000000, NETO: 800000 }))),
    fases_alta: [...legs, '7'].map(l => fase(l, '2020-01-01')),
    hist_empresas: [...legs, '7'].map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: l === '6' ? 'B' : 'A' })),
    formas_pago: [{ ID_FORMA_PAGO: '1', N_FORMA_PAGO: 'TRANSFERENCIA' }],
    empleados: [['1', 1], ['2', 2], ['3', 3], ['4', 3], ['5', 5], ['6', 5], ['7', 7], ['8', 8]].map(([ID_EMPLEADO, c]) => ({ ID_EMPLEADO, CUIL: cuil(c) })),
    datos_pago: [
      pago('1', cbu(1)), pago('2', cbu(1)),          // dos personas, la misma cuenta
      pago('3', cbu(3)), pago('4', cbu(4)),          // el mismo CUIL cobrando dos veces en la misma empresa
      pago('5', cbu(5)), pago('6', cbu(5)),          // pluriempleo: otra empresa, misma persona
      pago('7', cbu(8)), pago('8', cbu(8)),          // la cuenta es de alguien que no cobró en el mes
      pago('9', cbu(9)), pago('1', cbu(9), { FEC_FIN: '2025-12-31 00:00:00' }),   // un dato viejo no cuenta
    ] };
  const r = correr(runM4pBancarios, tablas, { period: '2026-11' });
  const rep = r.filas.filter(f => f.repetido);
  assert('bancarios: el mismo CBU en dos personas se marca en las dos', ['1', '2'].every(l => rep.some(f => f.legajo === l && f.repetido === 'cbu' && f.sugerencia === 'real' && /otro CUIL/.test(f.obs))), rep);
  assert('bancarios: el mismo CUIL con dos legajos de la misma empresa', ['3', '4'].every(l => rep.some(f => f.legajo === l && f.repetido === 'cuil' && f.sugerencia === null)), rep);
  assert('bancarios: el pluriempleo (otra empresa) no se marca y queda en la nota', !rep.some(f => ['5', '6'].includes(f.legajo)) && r.notas.some(n => n.includes('2 legajos repiten')), r.notas);
  assert('bancarios: la cuenta de quien no cobró en el mes, y lo dice', rep.some(f => f.legajo === '8' && f.obs.includes('7 (no cobró en el mes)')) && !rep.some(f => f.legajo === '7'), rep);
  assert('bancarios: un dato de pago vencido no cuenta', !rep.some(f => f.legajo === '9') && rep.filter(f => f.legajo === '1').length === 1, rep);
  assert('bancarios: la observación no muestra el CBU', !r.filas.some(f => /\d{10}/.test(f.obs)));
  const sinCuil = { ...tablas }; delete sinCuil.empleados;
  const s = correr(runM4pBancarios, sinCuil, { period: '2026-11' });
  assert('bancarios: sin la tabla empleados, el CBU repetido se marca sin decir que son dos personas', s.filas.some(f => f.legajo === '1' && f.repetido === 'cbu' && f.sugerencia === null) && s.notas.some(n => n.includes('no trae el CUIL')), s.filas);
}

assert('las corridas pasaron por la regla de legajosAlerta', corridasRevisadas() > 10);
console.log(`\n${ok} ok, ${fail} fallaron`);
if (fail) process.exit(1);
