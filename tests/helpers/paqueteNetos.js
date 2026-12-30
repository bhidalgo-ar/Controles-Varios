// paqueteNetos.js — Un paquete Meta4 inventado para la Variación de netos, con la liquidación completa de cada legajo.
// Lo usan el test unitario (tests/reciboNetos.test.js) y los de pantalla: legajos e importes son inventados.
//   1000 menos horas extras, con SAC y su anticipo · 1001 un embargo nuevo · 1002 anticipo descontado sin uno pagado
//   1003 alta · 1004 un aumento tapado por un préstamo · 1005 un retroactivo · 1006 casi no cobró
//   1007 aumento, un bono mucho más grande que el del mes anterior y retroactivos · el resto, normales
// Con el nombre, el convenio, la categoría y el puesto de cada uno; a 1006 le falta el puesto y 1003 está fuera de convenio.
const CONCEPTOS = {
  1000: ['Sueldo básico', 'IMP_SUELDO', 'h'], 1010: ['Presentismo', 'IMP_PRES', 'h'], 1110: ['Horas extras al 100 %', 'IMP_HE100', 'h'],
  1300: ['SAC', 'IMP_SAC', 'h'], 2100: ['Bono por objetivos', 'IMP_BONO', 'h'], 2200: ['Bono transporte', 'IMP_BTRANS', 'h'], 1400: ['Anticipo de SAC', 'IMP_ANTSAC', 'h'], 5010: ['Impuesto a las Ganancias', 'IMP_IG', 'd'],
  6000: ['Jubilación', 'IMP_JUB', 'd'], 6010: ['Ley 19032', 'IMP_LEY', 'd'], 6030: ['Obra Social', 'IMP_OS', 'd'], 8000: ['Descuento anticipo de SAC', 'IMP_DESCANT', 'd'],
  8530: ['Embargo judicial', 'IMP_EMB', 'd'], 8820: ['Descuento préstamo', 'IMP_PREST', 'd'], 6005: ['Jubilación total', 'IMP_JUB_T', ''],
  6018: ['Ley 19032 total', 'IMP_LEY_T', ''], 6041: ['Obra Social total', 'IMP_OS_T', ''], 9000: ['Neto a cobrar', 'IMP_NETO', ''],
};
const BANFIELD = ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'SILVA SANTIAGO', 'LUCCHETTI CRISTIAN', 'FALCIONI JULIO CESAR', 'RODRIGUEZ JAMES', 'PALACIO RODRIGO', 'ERVITI WALTER',
  'CVITANICH DARIO', 'DATOLO JESUS', 'URZI AGUSTIN', 'CARRANZA JULIAN'];
const MESES = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const cent = (v) => Math.round(v * 100) / 100;

/** Lo que cobra un legajo en un mes: haberes y descuentos sueltos; los aportes, sus totales y el neto salen de ahí. */
function liquidar(partes) {
  const de = (...cs) => cs.reduce((s, c) => s + (partes[c] || 0), 0);
  const base = de(1000, 1010, 1110, 1300, 2100, 2200);
  const con = { ...partes, 6000: cent(base * 0.11), 6010: cent(base * 0.03), 6030: cent(base * 0.03) };
  Object.assign(con, { 6005: con[6000], 6018: con[6010], 6041: con[6030] });
  const neto = Object.entries(con).reduce((s, [c, v]) => s + (CONCEPTOS[c][2] === 'h' ? v : CONCEPTOS[c][2] === 'd' ? -v : 0), 0);
  return { ...con, 9000: Math.round(neto) };
}

export function paqueteNetos({ normales = 40 } = {}) {
  const acumulado_largo = [], legajos = [];
  const poner = (legajo, m, partes, imput = m) => {
    for (const [c, v] of Object.entries(partes)) if (v) acumulado_largo.push({ legajo, fec_pago: `${m}-28 00:00:00`, fec_imputacion: `${imput}-01 00:00:00`, columna: CONCEPTOS[c][1], valor: String(v) });
  };
  const legajo = (id, armar, desde = 0) => { legajos.push(id); MESES.slice(desde).forEach(m => poner(id, m, liquidar(armar(m)))); };
  const dic = (m) => m === '2026-12', nov = (m) => m === '2026-11';

  legajo('1000', m => ({ 1000: 4000000, 1010: 330000, 1110: dic(m) ? 90000 : 1150000, 5010: dic(m) ? 520000 : 610000,
    ...(dic(m) ? { 1300: 2600000, 8000: 1200000 } : nov(m) ? { 1400: 1200000 } : {}) }));
  legajo('1001', m => ({ 1000: 1500000, 1010: 125000, 8530: dic(m) ? 260000 : 0 }));
  legajo('1002', m => ({ 1000: 1200000, 1010: 100000, 8000: dic(m) ? 180000 : 0 }));
  legajo('1003', () => ({ 1000: 1650000, 1010: 137500 }), 4);
  legajo('1004', m => ({ 1000: dic(m) ? 2300000 : 2000000, 8820: dic(m) ? 200000 : 0 }));
  legajo('1005', m => ({ 1000: 1800000, 1010: 150000, 1110: dic(m) ? 420000 : 60000 }));
  poner('1005', '2026-12', { 1000: 90000, 6000: 9900, 6010: 2700, 6030: 2700, 6005: 9900, 6018: 2700, 6041: 2700, 9000: 74700 }, '2026-10');
  legajo('1006', m => ({ 1000: dic(m) ? 250000 : 1600000, 1010: dic(m) ? 0 : 130000 }));
  legajo('1007', m => ({ 1000: dic(m) ? 5050000 : 4600000, 1010: dic(m) ? 420000 : 383000, 5010: dic(m) ? 610000 : 480000, 2100: dic(m) ? 780000 : 0, 2200: nov(m) ? 110000 : 0 }));
  poner('1007', '2026-12', { 1000: 330000, 6000: 36300, 6010: 9900, 6030: 9900, 6005: 36300, 6018: 9900, 6041: 9900, 9000: 273900 }, '2026-11');
  for (let i = 0; i < normales; i++) {
    const sueldo = 1100000 + i * 35000;
    legajo(String(1100 + i), m => ({ 1000: sueldo, 1010: Math.round(sueldo / 12), 1110: 60000 + (dic(m) ? Math.round(Math.sin(i * 7.3) * 55000) : 0) }));
  }
  const ids = Object.keys(CONCEPTOS);
  const quien = (l) => (l < 1100 ? l - 1000 : (l - 1100) % BANFIELD.length), historia = (col, de) => legajos.map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', [col]: de(l) })).filter(x => x[col]);
  return {
    acumulado_largo,
    conceptos: ids.map(id => ({ ID_CONCEPTO: id, NOMBRE_LARGO: CONCEPTOS[id][0], N_ACUMULADO: CONCEPTOS[id][1] })),
    totales: [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }, { ID_TOTAL: '2', N_TOTAL: 'Descuentos' }],
    normas: ids.filter(id => CONCEPTOS[id][2]).map(id => ({ ID_CONCEPTO: id, SALIDA_TOTAL: CONCEPTOS[id][2] === 'h' ? '10' : '01', ID_TOTAL: '' })),
    fases_alta: legajos.map(l => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: l === '1003' ? '2026-12-01 00:00:00' : '2020-01-01 00:00:00', FEC_BAJA: '' })),
    empleados: legajos.map(l => { const [ap, ...nom] = BANFIELD[quien(l)].split(' '); return { ID_EMPLEADO: l, CUIL: '', FEC_NACIMIENTO: '', APELLIDO_1: ap, APELLIDO_2: '', NOMBRE: nom.join(' ') }; }),
    hist_convenios: historia('ID_CONVENIO', l => (l === '1003' ? '99' : '1')), convenios: [{ ID_CONVENIO: '1', N_CONVENIO: 'Comercio' }, { ID_CONVENIO: '99', N_CONVENIO: 'Fuera de convenio' }],
    hist_categor: historia('ID_CATEGORIA', l => (l === '1003' ? '' : quien(l) % 2 ? '2' : '1')), categorias: [{ ID_CATEGORIA: '1', N_CATEGORIA: 'Administrativo B' }, { ID_CATEGORIA: '2', N_CATEGORIA: 'Vendedor A' }],
    hist_puestos: historia('ID_PUESTO', l => (l === '1006' ? '' : l === '1003' ? '30' : quien(l) % 2 ? '20' : '10')),
    puestos: [{ ID_PUESTO: '10', N_PUESTO: 'Analista de cuentas' }, { ID_PUESTO: '20', N_PUESTO: 'Encargado de salón' }, { ID_PUESTO: '30', N_PUESTO: 'Jefe de planta' }],
    hist_empresas: legajos.map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A' })),
  };
}
