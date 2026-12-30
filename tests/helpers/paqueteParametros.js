// paqueteParametros.js — Un paquete inventado para «Parámetros con vigencia» (D-243): dónde impacta cada parámetro y a quién.
//   · 647: sin valor de enero a noviembre, y nadie declaró seguro de retiro. No le cambió la cuenta a nadie.
//   · 9202: sin valor desde marzo, y el último pago en dólares fue en febrero, con valor.
//   · 649: sin valor de enero a noviembre, y tres legajos declararon gastos de sepelio.
//   · 6049: sin valor en noviembre, y su fórmula tiene condiciones: pueden ser los doce.
//   · 710: dos valores que se pisan, y multiplica las horas de dos legajos.
//   · 606: bien cargado.
const NOMBRES = ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'FALCIONI JULIO CESAR', 'SILVA SANTIAGO', 'LUCCHETTI CRISTIAN', 'ERVITI WALTER',
  'RODRIGUEZ JAMES', 'PALACIO RODRIGO', 'CVITANICH DARIO', 'DATOLO JESUS', 'URZI AGUSTIN', 'CARRANZA JULIAN'];
const dia = (d) => (d ? `${d} 00:00:00` : '');

export const CONCEPTOS = [[606, 'Tope de aportes', ''], [647, 'Tope seguro retiro', ''], [649, 'Tope gastos sepelio', ''], [710, 'Valor hora guardia', ''], [900, 'Horas de guardia', 'HS_GUARDIA'],
  [901, 'Guardias', 'GUARDIAS'], [4900, 'Seguro retiro declarado', 'JUR_RET'], [4902, 'Gastos sepelio declarados', 'JUR_SEP'], [5002, 'Base del impuesto', 'BASE_IG'], [6005, 'Jubilación', 'JUB_TOT'],
  [6049, 'Valor ART fijo', ''], [6050, 'Aporte ART', 'ART'], [9201, 'Pago en pesos a convertir', 'A_DOLAR'], [9202, 'Tipo de cambio oficial dólar', ''], [9206, 'Neto en dólares', 'NETO_USD']];

export const FORMULAS = {
  5002: 'retjur = 0\nretjur = #4900\ntsr = limmax(retjur,#647)\nsep = #4902\nts = limmax(sep, #649)\nacaba(tsr + ts)',
  6050: 'si #6005 > 0 entonces acaba(#6049)',
  6005: 'acaba(limmax(base, #606))',
  901: 'acaba(#900 * #710)',
  9206: 'importe = 0\nsi #9201 > 0 entonces importe = #9201/#9202\nacaba(importe)',
};

export function paqueteParametros() {
  const legajos = NOMBRES.map((_, i) => String(1001 + i)), meses = ['2025-12', ...['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map(m => `2026-${m}`)];
  const paga = (legajo, m, columna, valor) => ({ legajo, fec_pago: dia(`${m}-28`), fec_imputacion: dia(`${m}-28`), columna, valor: String(valor), sociedad: '01', tp_pago: '1' });
  const val = (id, ini, fin, valor) => ({ ID_SOCIEDAD: '01', ID_CONCEPTO: String(id), NOMBRE_LARGO: CONCEPTOS.find(c => c[0] === id)[1], FEC_INICIO: dia(ini), FEC_FIN: dia(fin), VALOR: String(valor) });
  return {
    conceptos: CONCEPTOS.map(([id, nombre, col]) => ({ ID_CONCEPTO: String(id), NOMBRE_LARGO: nombre, N_ACUMULADO: col })),
    formulas_vigentes: Object.entries(FORMULAS).map(([id, LONG_INFO]) => ({ ID_CONCEPTO: id, LONG_INFO })),
    acumulado_largo: legajos.flatMap((l, i) => meses.flatMap(m => [paga(l, m, 'JUB_TOT', 110000), paga(l, m, 'ART', 1200),
      paga(l, m, 'JUR_RET', 0), paga(l, m, 'JUR_SEP', i < 3 ? 35000 : 0), paga(l, m, 'BASE_IG', i < 5 ? 900000 : 0),
      paga(l, m, 'HS_GUARDIA', i > 9 ? 12 : 0), paga(l, m, 'GUARDIAS', i > 9 ? 96000 : 0), paga(l, m, 'A_DOLAR', m === '2026-02' && i < 4 ? 500000 : 0)])),
    val_sociedad: [val(606, '2025-01-01', '', 4000000),
      val(647, '2025-01-01', '2025-12-31', 1000), val(647, '2026-12-01', '', 1500), val(649, '2025-01-01', '2025-12-31', 996), val(649, '2026-12-01', '', 1200),
      val(6049, '2026-10-28', '2026-10-28', 1200), val(710, '2025-01-01', '2026-12-31', 8000), val(710, '2026-06-01', '2026-12-31', 9000),
      val(9202, '2025-01-01', '2026-02-28', 1400), val(9202, '2026-12-01', '', 1500)],
    hist_empresas: legajos.map(l => ({ ID_EMPLEADO: l, FEC_INICIO: dia('2020-01-01'), FEC_FIN: '', ID_EMPRESA: 'A', ID_SOCIEDAD: '01' })),
    empleados: legajos.map((l, i) => ({ ID_EMPLEADO: l, APELLIDO_1: NOMBRES[i], APELLIDO_2: '', NOMBRE: '' })),
  };
}
