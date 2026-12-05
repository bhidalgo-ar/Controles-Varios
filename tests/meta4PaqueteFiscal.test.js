// meta4PaqueteFiscal.test.js — Controles 03 (aportes sobre SAC), 13 (SIRADIG
// deducciones), 14 (cargas de familia) y 19 (parámetros con vigencia) del paquete
// Meta4 (specs/importador-paquete-meta4.md §13). Un caso por regla del script.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteFiscal.test.js
//
// Datos inventados: legajos 1 a 12, empresa A, sociedades S1, S2 y S9, importes redondos.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;   // la base del navegador, que el registro de controles necesita para cargar
globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { armarPaquete, evaluarNecesidades, NECESIDADES } = await import('./js/controls/meta4Paquete.js');
const {
  runM4pAportesSac, runM4pSiradig, runM4pCargasFamilia, runM4pParametrosVigencia,
  summarizeM4pAportesSac, summarizeM4pSiradig, summarizeM4pCargasFamilia, summarizeM4pParametrosVigencia,
  renderM4pParametrosVigenciaResults, NECESIDADES_FISCAL,
} = await import('./js/controls/meta4PaqueteFiscal.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { leerCarga, PAQUETE_TABLAS, columnasFaltantes } = await import('./js/parsers/meta4PaqueteParser.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { UNIT_NAMES } = await import('./js/ui/controlsResults.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const cerca = (a, b) => a !== null && a !== undefined && Math.abs(a - b) < 1e-6;

const fila = (legajo, pago, columna, valor, extra = {}) => ({
  legajo, fec_pago: `${pago} 00:00:00`, fec_imputacion: `${extra.imput || pago} 00:00:00`, columna, valor: String(valor),
  sociedad: 'S1', tp_pago: '1', ...extra,
});
const conc = (id, nombre, col) => ({ ID_CONCEPTO: String(id), NOMBRE_LARGO: nombre, N_ACUMULADO: col });
const vs = (id, nombre, ini, fin, valor, soc = 'S1') => ({
  ID_SOCIEDAD: soc, ID_CONCEPTO: String(id), NOMBRE_LARGO: nombre,
  FEC_INICIO: `${ini} 00:00:00`, FEC_FIN: fin ? `${fin} 00:00:00` : '', VALOR: String(valor),
});
const fecha = (legajo, pago, columna, valor) => ({
  legajo, sociedad: 'S1', fec_pago: `${pago} 00:00:00`, fec_imputacion: `${pago} 00:00:00`, columna, valor,
});
const correr = (fn, tablas, { period = '2026-11', faltantesPorTabla, ...opts } = {}) =>
  fn([], [], { paquete: armarPaquete(tablas, opts), period, carga: { tablas, faltantesPorTabla } });
const porLegajo = (r) => Object.fromEntries(r.filas.map(x => [x.legajo, x]));
const estado = (id, tablas, period = '2026-11') => evaluarNecesidades(id, { tablas }, armarPaquete(tablas, {}), period);

// ── Integración: registry, necesidades y tablas del paquete ──────────────────

{
  const ids = ['m4p_aportes_sac', 'm4p_siradig', 'm4p_cargas_familia', 'm4p_parametros_vigencia'];
  assert('registry: los cuatro controles están, son del paquete y traen run, summarize y render',
    ids.every(id => CONTROL_REGISTRY[id]?.paquete && ['run', 'summarize', 'renderResults'].every(k => typeof CONTROL_REGISTRY[id][k] === 'function')));
  assert('necesidades: las de estos controles entran en las del paquete (la pantalla las evalúa)',
    ids.every(id => NECESIDADES[id] === NECESIDADES_FISCAL[id]));
  assert('paquete: las tablas que leen estos controles están declaradas',
    ['siradig_deducciones', 'siradig_familiares', 'siradig_anterior', 'siradig_familiares_anterior', 'rl_fechas', 'val_empresa', 'sociedades']
      .every(t => PAQUETE_TABLAS[t]), Object.keys(PAQUETE_TABLAS));
  assert('paquete: las que sumó la v3 se marcan como extra (un paquete viejo no las trae); las de SIRADIG vigentes no',
    ['siradig_anterior', 'siradig_familiares_anterior', 'rl_fechas', 'val_empresa', 'sociedades'].every(t => PAQUETE_TABLAS[t].extra)
    && !PAQUETE_TABLAS.siradig_deducciones.extra && !PAQUETE_TABLAS.siradig_familiares.extra);
  assert('paquete: val_empresa sin la sociedad no se rechaza (el portero todavía no la baja)',
    columnasFaltantes('val_empresa', ['ID_EMPRESA', 'ID_CONCEPTO', 'NOMBRE_LARGO', 'FEC_INICIO', 'FEC_FIN', 'VALOR']).length === 0);
  assert('unidad: "parametro" tiene nombre en la pantalla de resultados', UNIT_NAMES.parametro?.many === 'parámetros');

  const csv = (rows) => rows.map(r => r.join(';')).join('\n');
  const archivo = (name, text) => ({ name, text: async () => text });
  const carga = await leerCarga([
    archivo('siradig_familiares.csv', csv([['cuil', 'id_empleado', 'anio', 'fec_proceso', 'fec_ult_pres', 'parentesco', 'mes_desde', 'mes_hasta', 'porcentaje'], ['', '1', '2026', '2026-11-10', '2026-11-01', 'H', '1', '12', '100']])),
    archivo('rl_fechas.csv', csv([['legajo', 'sociedad', 'fec_pago', 'fec_imputacion', 'tp_pago', 'tp_imput', 'tabla', 'columna', 'valor'], ['1', 'S1', '2026-11-28', '2026-11-28', '1', '1', 'T', 'FECHA_PAGO_IG_ST', '2026-11-28']])),
    archivo('siradig_deducciones.csv', csv([['ID_EMPLEADO', 'ANIO'], ['1', '2026']])),
  ]);
  assert('lectura: las columnas se leen sin distinguir mayúsculas, con el nombre que usan los controles',
    carga.tablas.siradig_familiares[0].PARENTESCO === 'H' && carga.tablas.siradig_familiares[0].ID_EMPLEADO === '1' && carga.tablas.rl_fechas.length === 1, carga.tablas);
  assert('lectura: a siradig_deducciones sin las fechas de la importación le faltan columnas (no se adivina contra qué pago comparar)',
    carga.faltantesPorTabla.siradig_deducciones?.join() === 'FEC_PROCESO,FEC_ULT_PRES', carga.faltantesPorTabla);
}

// ── 03 Aportes sobre SAC ─────────────────────────────────────────────────────

const CONC_SAC = [
  conc(5845, 'Tot. SAC', 'TOT_SAC'), conc(5820, 'SAC imponible', 'SAC_IMPO'),
  conc(3614, 'Días SAC 1er semestre', 'DIAS_SAC_1'), conc(3624, 'Días SAC 2do semestre', 'DIAS_SAC_2'),
  conc(3811, 'Unidades SAC egreso 1er semestre', 'U_SAC_EGR_1'),
];
const TOPE = [vs(606, 'Tope de aportes', '2026-01-01', '', 1000000)];
const sac = (leg, total, dias, impo, pago = '2026-06-28') => [
  fila(leg, pago, 'TOT_SAC', total), ...(dias === null ? [] : [fila(leg, pago, 'DIAS_SAC_1', dias)]), fila(leg, pago, 'SAC_IMPO', impo),
];

{
  const tablas = {
    conceptos: CONC_SAC, val_sociedad: TOPE,
    fases_alta: [{ ID_EMPLEADO: '10', FEC_ALTA_EMPLEADO: '2026-03-01 00:00:00', FEC_BAJA: '2026-06-15 00:00:00' }],
    acumulado_largo: [
      ...sac('1', 600000, 180, 500000),                 // tope × 180 / 360 = 500.000: la base es el tope
      // dos pagos en el mes: SAC, días y base se SUMAN por legajo (300.000, 90 días, 250.000)
      ...sac('2', 200000, 90, 150000, '2026-06-18'), fila('2', '2026-06-28', 'TOT_SAC', 100000), fila('2', '2026-06-28', 'SAC_IMPO', 100000),
      ...sac('3', 600000, 180, 600000),                 // Meta4 no aplicó el tope
      ...sac('4', 600000, 180, 500001),                 // 1 peso: adentro de la tolerancia
      ...sac('5', 600000, 180, 500001.01),              // 1,01: afuera
      fila('6', '2026-06-28', 'SUELDO', 100),           // sin SAC: no se evalúa
      ...sac('7', 50000, null, 50000),                  // SAC sin días por ningún lado
      ...sac('8', 100000, null, 100000), fila('8', '2026-06-28', 'U_SAC_EGR_1', '0.5000'),          // final: unidades de egreso × 180 = 90 días
      ...sac('9', 400000, null, 166666.67), fila('9', '2026-06-28', 'DIAS_SAC_EGR_1', 60),          // final: días de egreso
      ...sac('10', 400000, null, 297222.22),                                                        // final: del alta (01/03) a la baja (15/06) = 107 días
      ...sac('11', 100000, null, 100000), fila('11', '2026-06-28', 'DIAS_SAC_2', 180),              // días cargados en el otro semestre
    ],
  };
  const r = correr(runM4pAportesSac, tablas, { period: '2026-06' });
  const f = porLegajo(r);
  assert('03: corre y evalúa sólo a quien cobró SAC en el mes', !r.error && r.conteos.evaluados === 10 && !f['6'], r.error || r.conteos);
  assert('03: base esperada = menor entre el SAC y tope × días / 360', cerca(f['1'].baseEsp, 500000) && !f['1'].alerta, f['1']);
  assert('03: dos pagos del mes se suman por legajo (SAC, días y base), no se pisan',
    cerca(f['2'].sac, 300000) && f['2'].dias === 90 && cerca(f['2'].baseEsp, 250000) && cerca(f['2'].baseM4, 250000) && !f['2'].alerta, f['2']);
  assert('03: base de Meta4 distinta de la esperada se marca como probablemente real, con la diferencia',
    f['3'].alerta && f['3'].sugerencia === 'real' && cerca(f['3'].dif, 100000) && f['3'].obs.includes('SAC_IMPO'), f['3']);
  assert('03: tolerancia de 1 peso (1,00 no marca; 1,01 marca)', !f['4'].alerta && f['5'].alerta, [f['4'], f['5']]);
  assert('03: SAC sin días del semestre sale para revisar, sin calcular una base', f['7'].alerta && f['7'].baseEsp === null && f['7'].obs.includes('sin días'), f['7']);
  assert('03: liquidación final, días = unidades de egreso × 180', f['8'].dias === 90 && f['8'].fuente.includes('unidades de egreso') && !f['8'].alerta, f['8']);
  assert('03: liquidación final, días de egreso (DIAS_SAC_EGR)', f['9'].dias === 60 && cerca(f['9'].baseEsp, 166666.67) && !f['9'].alerta, f['9']);
  assert('03: sin días cargados, del inicio del semestre o el alta a la baja del mes', f['10'].dias === 107 && f['10'].fuente.includes('baja') && !f['10'].alerta, f['10']);
  assert('03: si el semestre del mes no tiene días, mira los del otro semestre', f['11'].dias === 180 && f['11'].fuente.includes('otro semestre'), f['11']);
  assert('03: cuenta legajos (3 y 5 por la base, 7 sin días)', r.conteos.alertas === 3, r.conteos);
  const s = summarizeM4pAportesSac(r);
  assert('03: resumen en legajos, 3 de 10', s.unit === 'legajo' && s.unitsTotal === 10 && s.unitsWithDiff === 3 && !!s.resumen, s);
  assert('03: con todo lo que usa, la pantalla lo da por listo', estado('m4p_aportes_sac', tablas, '2026-06').estado === 'listo', estado('m4p_aportes_sac', tablas, '2026-06'));

  const sinFases = { ...tablas, fases_alta: undefined };
  delete sinFases.fases_alta;
  const e = estado('m4p_aportes_sac', sinFases, '2026-06');
  const r2 = correr(runM4pAportesSac, sinFases, { period: '2026-06' });
  assert('03: sin altas y bajas corre con menos, y el resultado repite lo que la pantalla avisó',
    e.estado === 'listo_con_menos' && r2.sinMirar?.join() === e.sinMirar.join() && porLegajo(r2)['10'].alerta, [e, r2.sinMirar]);

  const sinSacEnElMes = correr(runM4pAportesSac, tablas, { period: '2026-05' });
  assert('03: sin pagos del mes no corre (es el paquete equivocado)', /No corrió/.test(sinSacEnElMes.error || ''), sinSacEnElMes);
  const mesSinSac = correr(runM4pAportesSac, { ...tablas, acumulado_largo: [fila('6', '2026-06-28', 'SUELDO', 100), fila('6', '2026-06-28', 'TOT_SAC', 0)] }, { period: '2026-06' });
  const sm = summarizeM4pAportesSac(mesSinSac);
  assert('03: un mes sin SAC no aplica: lo dice y no sale verde', !!mesSinSac.sinDato && sm.status === 'info' && semaforoTierOf(sm) === 'warn', [mesSinSac, sm]);

  const sinTope = correr(runM4pAportesSac, { ...tablas, val_sociedad: [] }, { period: '2026-06' });
  assert('03: sin tope vigente no corre', /tope de aportes: sin valor/.test(sinTope.error || ''), sinTope);
  const topeVacio = correr(runM4pAportesSac, { ...tablas, val_sociedad: [vs(606, 'Tope de aportes', '2026-01-01', '', '')] }, { period: '2026-06' });
  assert('03: un tope con el valor vacío no es cero: no corre y lo dice', /vacío o ilegible/.test(topeVacio.error || ''), topeVacio);
  const otroConcepto = correr(runM4pAportesSac, { ...tablas, val_sociedad: [vs(606, 'Mínimo no imponible', '2026-01-01', '', 5)] }, { period: '2026-06' });
  assert('03: si el 606 de la base no es el tope, no lo usa', /no es "tope"/.test(otroConcepto.error || ''), otroConcepto);
  const sinSoc = { ...tablas, acumulado_largo: tablas.acumulado_largo.map(x => ({ ...x, sociedad: '' })) };
  const eSoc = estado('m4p_aportes_sac', sinSoc, '2026-06');
  assert('03: sin la sociedad de cada legajo no puede (el tope es por sociedad), antes de correr y al correr',
    eSoc.estado === 'no_puede' && eSoc.motivos.some(x => x.includes('sociedad')) && /sociedad/.test(correr(runM4pAportesSac, sinSoc, { period: '2026-06' }).error || ''), eSoc);
}

{
  // La base no tiene el 5845: el SAC pagado sale de la fórmula del SAC imponible (5820).
  const conceptos = [conc(5820, 'SAC imponible', 'SAC_IMPO'), conc(3614, 'Días SAC 1er semestre', 'DIAS_SAC_1'),
    conc(4500, 'SAC 1er semestre', 'SAC_1S'), conc(4501, 'Días SAC proporcional', 'DIAS_PROP'), conc(4502, 'Tope SAC', 'TOPE_SAC'),
    conc(4999, 'SAC viejo', 'SAC_VIEJO')];
  const acumulado_largo = [fila('1', '2026-06-28', 'SAC_1S', 200000), fila('1', '2026-06-28', 'DIAS_SAC_1', 180),
    fila('1', '2026-06-28', 'SAC_IMPO', 200000), fila('1', '2026-06-28', 'DIAS_PROP', 180), fila('1', '2026-06-28', 'TOPE_SAC', 500000),
    fila('1', '2026-06-28', 'SAC_VIEJO', 999)];
  const formulas_vigentes = [{ ID_CONCEPTO: '5820', LONG_INFO: "x = #4500 + #4501 + #4502 + ##60 ' antes sumaba #4999\nsi x > 0 entonces" }];
  const tablas = { conceptos, val_sociedad: TOPE, acumulado_largo, formulas_vigentes };
  const r = correr(runM4pAportesSac, tablas, { period: '2026-06' });
  assert('03: sin el 5845, el SAC son los importes de SAC de la fórmula del 5820 (no días, topes ni lo comentado)',
    !r.error && cerca(r.filas[0].sac, 200000) && r.notas.some(n => n.includes('columnas SAC_1S (')), r.error || r.notas);
  const sinFormulas = correr(runM4pAportesSac, { conceptos, val_sociedad: TOPE, acumulado_largo }, { period: '2026-06' });
  assert('03: sin el 5845 y sin fórmulas no corre, y dice por qué', /5845/.test(sinFormulas.error || '') && /fórmulas vigentes/.test(sinFormulas.error || ''), sinFormulas);
  assert('03: y la pantalla avisa antes que sin fórmulas no reconoce ese SAC',
    estado('m4p_aportes_sac', { conceptos, val_sociedad: TOPE, acumulado_largo }, '2026-06').sinMirar.some(x => x.includes('SAC pagado por conceptos propios')));
}

{
  // La base no tiene el SAC imponible: se controlan los aportes de las columnas de SAC.
  const conceptos = [conc(5845, 'Tot. SAC', 'TOT_SAC'), conc(3614, 'Días SAC 1er semestre', 'DIAS_SAC_1'),
    conc(4992, 'Jubilación s/SAC', 'JUB_SAC'), conc(4993, 'Ley 19032 s/SAC', 'LEY_SAC'), conc(4994, 'Obra social s/SAC', 'OS_SAC')];
  const ap = (leg, jub, ley, os) => [fila(leg, '2026-06-28', 'TOT_SAC', 600000), fila(leg, '2026-06-28', 'DIAS_SAC_1', 180),
    fila(leg, '2026-06-28', 'JUB_SAC', jub), fila(leg, '2026-06-28', 'LEY_SAC', ley), fila(leg, '2026-06-28', 'OS_SAC', os)];
  const tablas = { conceptos, val_sociedad: TOPE, acumulado_largo: [...ap('1', 55000, 15000, 15000), ...ap('2', 66000, 15000, 15000)] };
  const r = correr(runM4pAportesSac, tablas, { period: '2026-06' });
  const f = porLegajo(r);
  assert('03: sin SAC imponible compara los aportes sobre el SAC (11 %, 3 % y 3 % de la base topeada)',
    !r.error && !f['1'].alerta && f['2'].alerta && cerca(f['2'].dif, 11000) && f['2'].baseM4 === null, r.error || f);
  const sinCol = correr(runM4pAportesSac, { ...tablas, conceptos: conceptos.filter(c => c.ID_CONCEPTO !== '4993') }, { period: '2026-06' });
  assert('03: sin SAC imponible y sin una columna de aportes del SAC no corre', /4993/.test(sinCol.error || ''), sinCol);
}

// ── 13 SIRADIG deducciones ───────────────────────────────────────────────────

const pres = (leg, importes = {}, { anio = '2026', proc = '2026-11-10', ult = '2026-11-05' } = {}) => ({
  CUIL: '', ID_EMPLEADO: leg, ANIO: anio, FEC_PROCESO: `${proc} 00:00:00`, FEC_ULT_PRES: `${ult} 00:00:00`,
  ID_SOCIEDAD: 'S1', ID_EMPRESA: 'A', CUOTMED: '0.00', SEGVIDA: '0.00', DONAC: '0.00', HONOR: '0.00', PERDOM: '0.00',
  SEGMIX: '0.00', SEGRETPRIV: '0.00', CANT_D_50: '2', ...Object.fromEntries(Object.entries(importes).map(([k, v]) => [k, String(v)])),
});
const jur = (leg, cols, pago = '2026-11-28') => Object.entries(cols).map(([c, v]) => fila(leg, pago, c, v));
const BASE_JUR = { JUR_CUOTA_MED: 0, JUR_SEG_VIDA: 0, JUR_SERV_DOMES: 0, IG_SERV_DOMES: 0, JUR_HONOR_MED: 0, JUR_DONAC: 0, ACUM_GNI: 0 };

{
  const tablas = {
    conceptos: [conc(5040, 'I.G. Ganancia no impon.', 'ACUM_GNI')],
    acumulado_largo: [
      // 1: dos pagos del mes. Las deducciones vienen acumuladas: vale la del ÚLTIMO pago, no la suma.
      ...jur('1', { ...BASE_JUR, JUR_CUOTA_MED: 800 }, '2026-11-15'), ...jur('1', { ...BASE_JUR, JUR_CUOTA_MED: 1000 }),
      ...jur('2', { ...BASE_JUR, JUR_CUOTA_MED: 300 }),
      ...jur('3', { ...BASE_JUR, JUR_SEG_VIDA: 200 }),
      ...jur('4', { ...BASE_JUR, JUR_SERV_DOMES: 5000, IG_SERV_DOMES: 5000 }),
      ...jur('5', { ...BASE_JUR, IG_SERV_DOMES: 3000, ACUM_GNI: 3000 }),
      ...jur('6', { ...BASE_JUR, JUR_HONOR_MED: 1000 }),
      ...jur('7', { ...BASE_JUR, JUR_CUOTA_MED: 100 }),
      ...jur('8', BASE_JUR),
      ...jur('9', { ...BASE_JUR, JUR_CUOTA_MED: 222 }),
      ...jur('10', { ...BASE_JUR, JUR_CUOTA_MED: 50 }),
      ...jur('11', { ...BASE_JUR, JUR_CUOTA_MED: 70 }),
      ...jur('12', { ...BASE_JUR, JUR_SEG_VIDA: 200 }),
    ],
    siradig_deducciones: [
      pres('1', { CUOTMED: 1000 }),
      pres('2', { DONAC: 500 }),                                        // declaró donaciones y no están; hay cuota médica cargada sin declarar
      pres('3', { SEGVIDA: 200, SEGMIX: 200, SEGRETPRIV: 200 }),          // el mismo seguro repetido en tres campos
      pres('4', { PERDOM: 5000 }),
      pres('5', { PERDOM: 5000 }),                                      // la columna calculada viene con el tope de la ganancia no imponible
      pres('6', { HONOR: 400 }),                                        // 40 % deducible de 1.000 facturados
      pres('8', { CUOTMED: 999 }, { anio: '2025' }),                    // presentación de otro año: no cuenta
      pres('9', { CUOTMED: 111 }, { proc: '2026-08-01' }), pres('9', { CUOTMED: 222 }),   // dos importaciones: vale la más nueva
      pres('10', { CUOTMED: 50 }, { proc: '2026-11-29', ult: '2026-11-01' }),             // importada después del pago, presentada antes
      pres('11', { CUOTMED: 70 }, { proc: '2026-11-29', ult: '2026-11-29' }),             // importada y presentada después del pago
      pres('12', { SEGVIDA: 200, SEGMIX: 350 }),                                          // dos seguros distintos y una sola columna
    ],
  };
  const r = correr(runM4pSiradig, tablas);
  const de = (l) => r.filas.filter(x => x.legajo === l);
  assert('13: corre', !r.error, r.error);
  assert('13: toma el último pago del mes, no la suma de los pagos (son acumulados del año)', de('1').length === 0, de('1'));
  assert('13: lo declarado que no está cargado y lo cargado que no se declaró salen los dos',
    de('2').length === 2 && de('2').some(x => x.caso === 'Declarado y no cargado' && cerca(x.importe, 500))
    && de('2').some(x => x.caso === 'Cargado y no declarado' && cerca(x.importe, 300)), de('2'));
  assert('13: el seguro repetido en vida, mixto y retiro se cuenta una vez', de('3').length === 0, de('3'));
  assert('13: servicio doméstico contra sus columnas propias, sin contarlas dos veces', de('4').length === 0, de('4'));
  assert('13: servicio doméstico topeado por la ganancia no imponible acumulada cierra', de('5').length === 0, de('5'));
  assert('13: honorarios médicos cierran con la relación del 40 % deducible', de('6').length === 0, de('6'));
  assert('13: deducciones cargadas sin presentación del año se marcan', de('7').length === 1 && de('7')[0].caso === 'Deducciones sin presentación', de('7'));
  assert('13: una presentación de otro año no cuenta (y sin nada cargado no marca)', de('8').length === 0, de('8'));
  assert('13: con dos importaciones vale la más nueva', de('9').length === 0, de('9'));
  assert('13: importada después del pago pero presentada antes: se compara igual', de('10').length === 0, de('10'));
  assert('13: importada y presentada después del pago, sin importación anterior: no se puede comparar',
    de('11').length === 1 && de('11')[0].caso === 'No se puede comparar' && de('11')[0].obs.includes('no trae la importación anterior'), de('11'));
  assert('13: dos seguros distintos y una sola columna: marca el que no está', de('12').length === 1 && cerca(de('12')[0].importe, 350), de('12'));
  assert('13: evaluados = los que tienen presentación más el marcado sin presentación; alertas en legajos',
    r.conteos.evaluados === 11 && r.conteos.alertas === 4 && r.conPresentacion === 10 && r.sinImportacion === 1, [r.conteos, r.conPresentacion]);
  assert('13: todo sale "a revisar", sin sugerencia', r.filas.every(x => x.alerta && x.sugerencia === null));
  const s = summarizeM4pSiradig(r);
  assert('13: resumen en legajos', s.unit === 'legajo' && s.unitsTotal === 11 && s.unitsWithDiff === 4 && !!s.resumen, s);
  const e = estado('m4p_siradig', tablas);
  assert('13: sin la importación anterior corre con menos, y el resultado lo repite',
    e.estado === 'listo_con_menos' && e.sinMirar.some(x => x.includes('importación anterior')) && r.sinMirar?.join() === e.sinMirar.join(), e);

  // Con la importación anterior, el 11 cierra contra ella.
  const conAnterior = { ...tablas, siradig_anterior: [pres('11', { CUOTMED: 70 }, { proc: '2026-08-01', ult: '2026-07-20' })] };
  const r2 = correr(runM4pSiradig, conAnterior);
  assert('13: con la importación anterior procesada antes del pago, cierra contra ella',
    r2.filas.filter(x => x.legajo === '11').length === 0 && r2.notas.some(n => n.includes('1 legajo cerró contra la anterior')) && estado('m4p_siradig', conAnterior).estado === 'listo', r2.notas);
  const anteriorNoCierra = { ...tablas, siradig_anterior: [pres('11', { CUOTMED: 71 }, { proc: '2026-08-01', ult: '2026-07-20' })] };
  const r3 = correr(runM4pSiradig, anteriorNoCierra).filas.filter(x => x.legajo === '11');
  assert('13: si tampoco cierra contra la anterior, sale la diferencia contra ella', r3.length === 2 && r3.every(x => x.obs.includes('importación anterior')), r3);

  const sinGni = correr(runM4pSiradig, { ...tablas, conceptos: [] });
  assert('13: sin el concepto de la ganancia no imponible, el doméstico topeado no cierra (y se marca)', sinGni.filas.some(x => x.legajo === '5'), sinGni.filas);
  const nadie = correr(runM4pSiradig, { ...tablas, siradig_deducciones: [] });
  assert('13: nadie con presentación en el año: no hay nada que medir, y no sale verde',
    !!nadie.sinDato && semaforoTierOf(summarizeM4pSiradig(nadie)) === 'warn', nadie);
  const sinJur = correr(runM4pSiradig, { ...tablas, acumulado_largo: [fila('1', '2026-11-28', 'SUELDO', 100)] });
  assert('13: sin columnas JUR_* en el acumulado no corre', /JUR_/.test(sinJur.error || ''), sinJur);
  const sinTabla = { acumulado_largo: tablas.acumulado_largo };
  assert('13: sin la tabla de SIRADIG no puede, y dice cuál falta',
    estado('m4p_siradig', sinTabla).estado === 'no_puede' && /falta la tabla siradig_deducciones/.test(correr(runM4pSiradig, sinTabla).error || ''));
}

// ── 14 Cargas de familia ─────────────────────────────────────────────────────

const fam = (leg, par, desde, hasta, porc = 100, { anio = '2026', proc = '2026-11-10', ult = '2026-11-05' } = {}) => ({
  CUIL: '', ID_EMPLEADO: leg, ANIO: anio, FEC_PROCESO: `${proc} 00:00:00`, FEC_ULT_PRES: `${ult} 00:00:00`,
  PARENTESCO: par, MES_DESDE: String(desde), MES_HASTA: String(hasta), PORCENTAJE: String(porc),
});
const CONC_FAM = [conc(5055, 'Ded. cónyuge', 'DED_CONY'), conc(5054, 'Ded. cónyuge no rem', 'DED_CONY_NR'), conc(5057, 'Ded. hijos', 'DED_HIJO')];
const VAL_FAM = [
  vs(655, 'Deducción cónyuge', '2026-01-01', '2026-06-30', 100), vs(655, 'Deducción cónyuge', '2026-07-01', '', 200),
  vs(657, 'Deducción hijo', '2026-01-01', '', 50),
];
const ded = (leg, cony, hijo, pago = '2026-11-28', extra = {}) => [
  fila(leg, pago, 'DED_CONY', cony, extra), fila(leg, pago, 'DED_CONY_NR', 0, extra), fila(leg, pago, 'DED_HIJO', hijo, extra),
];

{
  const tablas = {
    conceptos: CONC_FAM, val_sociedad: VAL_FAM,
    fases_alta: [{ ID_EMPLEADO: '12', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-11-20 00:00:00' }],
    acumulado_largo: [
      // 1: cónyuge todo el año. 6 meses a 100 + 5 a 200 = 1.600, en dos conceptos (rem y no rem) y con dos pagos en el mes.
      ...ded('1', 1400, 0, '2026-11-15'), fila('1', '2026-11-28', 'DED_CONY', 1000), fila('1', '2026-11-28', 'DED_CONY_NR', 600), fila('1', '2026-11-28', 'DED_HIJO', 0),
      ...ded('2', 0, 1325),          // hijo al 50 % desde marzo (9 × 50 × 0,5 = 225) + hijo incapacitado (11 × 50 × 2 = 1.100)
      ...ded('3', 0, 600),           // cobra el 28 con fecha de pago de Ganancias en diciembre: 12 meses
      ...ded('4', 0, 0),             // parentesco sin regla
      ...ded('5', 300, 0),           // deducción computada sin familiares
      ...ded('6', 0, 500),           // esperada 550
      ...ded('7', 2400, 0),          // liquidación final: año entero al valor vigente a la fecha de Ganancias
      ...ded('8', 0, 100),           // porcentaje vacío
      ...ded('9', 0, 600),           // fecha de pago de Ganancias del año siguiente: 12 meses
      ...ded('10', 0, 550),          // cierra contra la importación anterior
      ...ded('11', 0, 550, '2026-11-28', { sociedad: 'S2' }),   // su sociedad no tiene el valor cargado
      ...ded('12', 0, 600),          // final por la baja del mes, sin fecha de baja en el pago
    ],
    siradig_familiares: [
      fam('1', 'C', 1, 12),
      fam('2', 'H', 3, 12, 50), fam('2', 'HI', 1, 12),
      fam('3', 'H', 1, 12), fam('4', 'P', 1, 12), fam('6', 'H', 1, 12), fam('7', 'C', 1, 12),
      fam('8', 'H', 1, 12, ''), fam('9', 'H', 1, ''),
      fam('10', 'H', 1, 12, 100, { proc: '2026-11-29', ult: '2026-11-29' }),
      fam('11', 'H', 1, 12), fam('12', 'H', 1, 12),
    ],
    siradig_familiares_anterior: [
      fam('10', '', 1, 12, 100, { proc: '2026-08-01', ult: '2026-07-20' }),      // fila sin parentesco: no es una carga de familia
      fam('10', 'H', 1, 12, 100, { proc: '2026-08-01', ult: '2026-07-20' }),
    ],
    rl_fechas: [
      ...['1', '2', '4', '5', '6', '8', '10', '11'].map(l => fecha(l, '2026-11-28', 'FECHA_PAGO_IG_ST', '2026-11-28')),
      fecha('1', '2026-11-15', 'FECHA_PAGO_IG_ST', '2026-11-15'),
      fecha('3', '2026-11-28', 'FECHA_PAGO_IG_ST', '2026-12-01'),
      fecha('7', '2026-11-28', 'FECHA_PAGO_IG_ST', '2026-12-25'), fecha('7', '2026-11-28', 'FECHA_BAJA', '2026-11-20'),
      fecha('9', '2026-11-28', 'FECHA_PAGO_IG_ST', '2027-01-02'),
      fecha('12', '2026-11-28', 'FECHA_PAGO_IG_ST', '2026-12-25'),
    ],
  };
  const r = correr(runM4pCargasFamilia, tablas);
  const f = porLegajo(r);
  assert('14: corre', !r.error, r.error);
  assert('14: cónyuge = valor vigente de cada mes × meses, sumando los dos conceptos y tomando el último pago (no la suma)',
    cerca(f['1'].espC, 1600) && cerca(f['1'].compC, 1600) && !f['1'].alerta, f['1']);
  assert('14: hijo con porcentaje y meses declarados, e hijo incapacitado al doble', cerca(f['2'].espH, 1325) && !f['2'].alerta && f['2'].familiares === 2, f['2']);
  assert('14: los meses van hasta el mes de la fecha de pago de Ganancias, no el del pago', f['3'].mesTope === 12 && cerca(f['3'].espH, 600) && !f['3'].alerta, f['3']);
  assert('14: un parentesco que no es cónyuge ni hijo sale "sin regla", sin calcular', f['4'].alerta && f['4'].obs.includes("parentesco 'P' sin regla") && f['4'].espH === null, f['4']);
  assert('14: deducción computada sin familiares declarados se marca', f['5'].alerta && f['5'].familiares === 0 && f['5'].obs.includes('sin familiares'), f['5']);
  assert('14: esperada distinta de la computada se marca, con la diferencia y el aviso de zona patagónica',
    f['6'].alerta && cerca(f['6'].difH, -50) && f['6'].obs.includes('1,22') && f['6'].sugerencia === null, f['6']);
  assert('14: liquidación final: el año entero al valor vigente a la fecha de pago de Ganancias', f['7'].final && cerca(f['7'].espC, 2400) && !f['7'].alerta, f['7']);
  assert('14: un porcentaje vacío no es cero: no se calcula y se dice', f['8'].alerta && f['8'].obs.includes('porcentaje vacío') && f['8'].espH === null, f['8']);
  assert('14: fecha de pago de Ganancias del año siguiente: 12 meses; mes hasta vacío: diciembre', f['9'].mesTope === 12 && cerca(f['9'].espH, 600) && !f['9'].alerta, f['9']);
  assert('14: importada después del pago: cierra contra la anterior, sin contar la fila sin parentesco',
    !f['10'].alerta && f['10'].contra === 'anterior' && f['10'].familiares === 1, f['10']);
  assert('14: sin valor de la deducción en la sociedad del legajo no se calcula (no se toma cero)',
    f['11'].alerta && f['11'].obs.includes('sin valor del concepto 657') && f['11'].obs.includes('S2'), f['11']);
  assert('14: liquidación final reconocida por la baja del mes', f['12'].final && cerca(f['12'].espH, 600) && !f['12'].alerta, f['12']);
  assert('14: cuenta legajos (12 con fila; 5 para revisar) y familiares aparte (12)',
    r.conteos.evaluados === 12 && r.conteos.alertas === 5 && r.familiares === 12 && r.finales === 2, [r.conteos, r.familiares, r.finales]);
  const s = summarizeM4pCargasFamilia(r);
  assert('14: resumen en legajos', s.unit === 'legajo' && s.unitsTotal === 12 && s.unitsWithDiff === 5 && !!s.resumen, s);
  assert('14: con todo, listo', estado('m4p_cargas_familia', tablas).estado === 'listo', estado('m4p_cargas_familia', tablas));

  // Sin rl_fechas: criterio anterior (mes del pago) y se avisa.
  const sinFechas = { ...tablas };
  delete sinFechas.rl_fechas;
  const r2 = correr(runM4pCargasFamilia, sinFechas);
  const f2 = porLegajo(r2);
  const e2 = estado('m4p_cargas_familia', sinFechas);
  assert('14: sin las fechas del acumulado cuenta hasta el mes del pago (y quien cobra con fecha de Ganancias de diciembre sale marcado)',
    f2['3'].mesTope === 11 && cerca(f2['3'].espH, 550) && f2['3'].alerta && f2['3'].obs.includes('[FALTA: sin FECHA_PAGO_IG_ST'), f2['3']);
  assert('14: y lo avisa antes de correr y en el resultado',
    e2.estado === 'listo_con_menos' && e2.sinMirar.some(x => x.includes('fecha de pago de Ganancias')) && r2.sinMirar?.join() === e2.sinMirar.join()
    && r2.notas.some(n => n.includes('12 legajos sin fecha de pago de Ganancias')), [e2, r2.notas]);

  const sinAnterior = { ...tablas };
  delete sinAnterior.siradig_familiares_anterior;
  const f3 = porLegajo(correr(runM4pCargasFamilia, sinAnterior));
  assert('14: sin la importación anterior, quien tiene la vigente posterior al pago no se puede comparar',
    f3['10'].alerta && f3['10'].obs.includes('no se puede comparar') && f3['10'].familiares === 1, f3['10']);

  const nadie = correr(runM4pCargasFamilia, { ...tablas, siradig_familiares: [], acumulado_largo: [...ded('1', 0, 0)] });
  assert('14: nadie declaró cargas ni tiene deducción: no hay nada que medir', !!nadie.sinDato && semaforoTierOf(summarizeM4pCargasFamilia(nadie)) === 'warn', nadie);
  const sinConcepto = correr(runM4pCargasFamilia, { ...tablas, conceptos: CONC_FAM.filter(c => c.ID_CONCEPTO !== '5057') });
  assert('14: sin el concepto de la deducción por hijos no corre', /5057/.test(sinConcepto.error || ''), sinConcepto);
  const dosValores = correr(runM4pCargasFamilia, { ...tablas, val_sociedad: [...VAL_FAM, vs(657, 'Deducción hijo', '2026-03-01', '', 60)] });
  assert('14: dos valores distintos vigentes el mismo mes: no elige uno, no calcula', porLegajo(dosValores)['6'].obs.includes('dos valores distintos'), porLegajo(dosValores)['6']);
}

// ── 19 Parámetros con vigencia ───────────────────────────────────────────────

const CONC_PAR = [conc(6005, 'Jubilación', 'JUB_TOT'), conc(800, 'Adicional por tabla', 'ADIC'), conc(704, 'Valor del día', 'VAL_DIA')];
// Una paga con aportes el 28 de cada mes, de junio a noviembre.
const PAGAS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map(m => fila('1', `${m}-28`, 'JUB_TOT', 1000));
const dia = (id, nombre, d, valor = 1) => vs(id, nombre, d, d, valor);
const VAL_PAR = [
  vs(606, 'Tope de aportes', '2026-01-01', '', 1000000),
  vs(700, 'Dos valores', '2026-01-01', '', 10), vs(700, 'Dos valores', '2026-01-01', '', 20),
  vs(701, 'Superpuestos', '2026-01-01', '2026-12-31', 5), vs(701, 'Superpuestos', '2026-06-01', '2026-12-31', 7),
  vs(702, 'Hueco con paga', '2026-01-01', '2026-09-30', 1), vs(702, 'Hueco con paga', '2026-11-01', '', 1),
  vs(703, 'Hueco sin paga', '2026-01-01', '2026-10-28', 1), vs(703, 'Hueco sin paga', '2026-10-30', '', 1),
  dia(704, 'Por fecha de pago', '2026-10-28'), dia(704, 'Por fecha de pago', '2026-11-28'),
  dia(705, 'Por fecha de pago, falta este mes', '2026-10-28'),
  dia(706, 'De un pago puntual', '2026-09-28'),
  vs(707, 'Sólo en diciembre', '2025-12-01', '2026-06-30', 1),
  vs(708, 'Dejó de cargarse', '2020-01-01', '2020-12-31', 1),
  vs(709, 'Mismo valor superpuesto', '2026-01-01', '2026-12-31', 5), vs(709, 'Mismo valor superpuesto', '2026-06-01', '', 5),
  vs(606, 'Tope de aportes', '2026-01-01', '', 1, 'S9'), vs(700, 'Dos valores', '2026-01-01', '', 1, 'S9'),
];
const HIST = [{ ID_EMPLEADO: '1', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A', ID_SOCIEDAD: 'S1' }];

{
  const tablas = { conceptos: CONC_PAR, acumulado_largo: PAGAS, val_sociedad: VAL_PAR, hist_empresas: HIST };
  const r = correr(runM4pParametrosVigencia, tablas);
  const de = (c) => r.filas.filter(x => x.concepto === String(c));
  assert('19: corre', !r.error, r.error);
  assert('19: un parámetro sin defectos no aparece', de(606).length === 0 && de(709).length === 0, [de(606), de(709)]);
  assert('19: dos filas con el mismo período y distinto valor', de(700).length === 1 && de(700)[0].alerta && de(700)[0].obs.includes('con valores distintos (10,00, 20,00)'), de(700));
  assert('19: vigencias superpuestas con distinto valor', de(701).length === 1 && de(701)[0].obs.includes('superpuestas'), de(701));
  assert('19: un hueco en el que cayó una paga se marca, con el tramo y las pagas',
    de(702).length === 1 && de(702)[0].alerta && de(702)[0].obs.includes('del 2026-10-01 al 2026-10-31') && de(702)[0].obs.includes('2026-10-28'), de(702));
  assert('19: un hueco en el que no cayó ninguna paga se avisa y no cuenta (Guille, 04/12/2026)',
    de(703).length === 1 && de(703)[0].aviso && !de(703)[0].alerta && de(703)[0].caso === 'Hueco sin efecto', de(703));
  assert('19: cargado por fecha de pago, con valor en cada paga del mes: bien', de(704).length === 0, de(704));
  assert('19: cargado por fecha de pago, sin valor en una paga del mes (y el mes anterior lo tenía): se marca',
    de(705).length === 1 && de(705)[0].alerta && de(705)[0].obs.includes('2026-11-28') && de(705)[0].obs.includes('el mes anterior sí tenía'), de(705));
  assert('19: de un pago puntual (el mes anterior no lo tenía): no se pide', de(706).length === 0 && r.notas.some(n => n.includes('De pago puntual') && n.includes('706')), r.notas);
  assert('19: el que se carga sólo en diciembre no se pide el resto del año', de(707).length === 0 && r.notas.some(n => n.includes('sólo en diciembre') && n.includes('707')), r.notas);
  assert('19: el que se dejó de cargar hace tiempo no se pide ni se cuenta', de(708).length === 0 && r.notas.some(n => n.includes('se dejaron de cargar') && n.includes('708')), r.notas);
  assert('19: la sociedad sin legajos se informa aparte y no se controla',
    r.filas.every(x => x.sociedad === 'S1') && r.notas.some(n => n.includes('Sociedad S9 (sin legajos): 2 filas')), r.notas);
  assert('19: cuenta parámetros (sociedad + concepto): 10 evaluados, 4 para revisar, 1 con aviso',
    r.conteos.evaluados === 10 && r.conteos.alertas === 4 && r.conteos.avisos === 1, r.conteos);
  const s = summarizeM4pParametrosVigencia(r);
  assert('19: la unidad es el parámetro, no el legajo', s.unit === 'parametro' && s.unitsTotal === 10 && s.unitsWithDiff === 4 && !!s.resumen && s.headline.includes('4 de 10 parámetros'), s);
  assert('19: avisa sin frenar: 4 de 10 no sale en rojo', s.semaforoCeiling === 'warn' && semaforoTierOf(s) === 'warn', semaforoTierOf(s));
  const e = estado('m4p_parametros_vigencia', tablas);
  assert('19: sin fórmulas, sin lo cargado por empresa y sin fechas corre con menos, y lo dice',
    e.estado === 'listo_con_menos' && e.sinMirar.length === 3 && r.sinMirar?.join() === e.sinMirar.join()
    && r.notas.some(n => n.includes('Sin fórmulas vigentes')), e);

  // Diciembre: el parámetro que se carga sólo en diciembre sí se pide.
  const dic = correr(runM4pParametrosVigencia, { ...tablas, acumulado_largo: [...PAGAS, fila('1', '2026-12-28', 'JUB_TOT', 1000)] }, { period: '2026-12' });
  assert('19: en diciembre el que se carga sólo en diciembre sí se pide', dic.filas.some(x => x.concepto === '707' && x.alerta), dic.filas.filter(x => x.concepto === '707'));

  // Pantalla: se dibuja y escapa lo que viene de la base.
  const prevDoc = globalThis.document;
  globalThis.document = { ...prevDoc, createElement: () => ({ className: '', innerHTML: '' }) };
  const hijos = [];
  renderM4pParametrosVigenciaResults({ controlId: 'm4p_parametros_vigencia', period: '2026-11', sinDato: 'sociedad <img src=x onerror=alert(1)>', conteos: { evaluados: 0, alertas: 0 }, filas: [] },
    { innerHTML: '', appendChild: (el) => hijos.push(el) });
  globalThis.document = prevDoc;
  const html = hijos.map(h => h.innerHTML).join('');
  assert('19: el texto de "nada que medir" se escapa antes de ir al HTML', html.includes('&lt;img') && !html.includes('<img'), html);
}

{
  // Con fórmulas: sólo se controlan los parámetros que usa alguna fórmula vigente.
  const formulas_vigentes = [
    { ID_CONCEPTO: '800', LONG_INFO: "x = #702 * 2\ny = VAL_SOC.VALOR(1, 705, 2)\nz = #703 + @606 + #704 + #706 + #707 + #709 ' y antes #700" },
    { ID_CONCEPTO: '701', LONG_INFO: 'acaba(3 * 2)' },                 // tiene código propio que no lee la tabla
    { ID_CONCEPTO: '801', LONG_INFO: 'w = #701' },
    { ID_CONCEPTO: '705', LONG_INFO: 'acaba(RESULTADO)' },             // RESULTADO es el valor de la tabla
    { ID_CONCEPTO: '702', LONG_INFO: "' sólo un comentario" },
    { ID_CONCEPTO: '7020', LONG_INFO: 'v = #7000 + #7010' },           // #7000 no es el 700
  ];
  const tablas = { conceptos: CONC_PAR, acumulado_largo: PAGAS, val_sociedad: VAL_PAR, hist_empresas: HIST, formulas_vigentes };
  const r = correr(runM4pParametrosVigencia, tablas);
  const de = (c) => r.filas.filter(x => x.concepto === String(c));
  assert('19: el parámetro que ninguna fórmula usa (ni en un comentario, ni por un número que lo contiene) se avisa y no se controla',
    de(700).length === 1 && de(700)[0].aviso && !de(700)[0].alerta && de(700)[0].obs.includes('ninguna otra fórmula vigente lo usa'), de(700));
  assert('19: el que tiene fórmula propia que no lee la tabla tampoco se controla', de(701).length === 1 && de(701)[0].aviso && de(701)[0].obs.includes('sin leer la tabla'), de(701));
  assert('19: el que se lee con VAL_x.VALOR y su fórmula usa RESULTADO sí se controla', de(705).some(x => x.alerta), de(705));
  assert('19: el usado con # o @ se sigue controlando', de(702).some(x => x.alerta) && de(606).length === 0, de(702));
  assert('19: con fórmulas, los no usados no cuentan como evaluados (8) y salen como aviso (700, 701, 708 y el hueco del 703)',
    r.conteos.evaluados === 8 && r.conteos.alertas === 2 && r.conteos.avisos === 4, [r.conteos, r.filas.filter(f => f.aviso).map(f => [f.concepto, f.caso])]);
}

{
  // Una paga sin aportes (anticipo) no pide parámetros, salvo que ahí se haya calculado una fórmula que lo lee.
  const formulas_vigentes = [{ ID_CONCEPTO: '800', LONG_INFO: 'x = #704' }, { ID_CONCEPTO: '801', LONG_INFO: 'y = #710' }];
  const val_sociedad = [
    dia(704, 'Por fecha de pago', '2026-10-28'), dia(704, 'Por fecha de pago', '2026-11-28'),
    dia(710, 'Otro por fecha de pago', '2026-10-28'), dia(710, 'Otro por fecha de pago', '2026-11-28'),
  ];
  const anticipo = (col) => fila('1', '2026-11-10', col, 500, { tp_pago: '8' });
  const base = { conceptos: [...CONC_PAR, conc(801, 'Otro adicional', 'ADIC2')], val_sociedad, hist_empresas: HIST, formulas_vigentes };
  const sinLectura = correr(runM4pParametrosVigencia, { ...base, acumulado_largo: [...PAGAS, anticipo('ANTICIPO')] });
  assert('19: la paga de anticipo, que no calcula aportes, no pide valor', sinLectura.filas.filter(x => x.alerta).length === 0, sinLectura.filas);
  const conLectura = correr(runM4pParametrosVigencia, { ...base, acumulado_largo: [...PAGAS, anticipo('ADIC')] });
  const al = conLectura.filas.filter(x => x.alerta);
  assert('19: pero si en esa paga se calculó un concepto cuya fórmula lee el parámetro, sí lo pide (sólo a ese parámetro)',
    al.length === 1 && al[0].concepto === '704' && al[0].obs.includes('2026-11-10') && conLectura.notas.some(n => n.includes('sin aportes que igual leen')), conLectura.filas);
  // El propio concepto del parámetro con importe en la paga también cuenta como lectura.
  const propio = correr(runM4pParametrosVigencia, { ...base, acumulado_largo: [...PAGAS, anticipo('VAL_DIA')] });
  assert('19: y también si el propio concepto del parámetro tiene importe en esa paga', propio.filas.some(x => x.alerta && x.concepto === '704'), propio.filas);
  // Por tipo de pago: si el concepto lector tuvo importe en un tipo de pago, todas las pagas de ese tipo piden el valor.
  const porTipo = correr(runM4pParametrosVigencia, { ...base,
    acumulado_largo: [...PAGAS, fila('1', '2026-09-10', 'ADIC', 500, { tp_pago: '8' }), anticipo('ANTICIPO')] });
  assert('19: una paga del mismo tipo de pago donde el concepto lector tuvo importe otro mes también lo pide',
    porTipo.filas.some(x => x.alerta && x.concepto === '704' && x.obs.includes('2026-11-10')), porTipo.filas);
  const sinJub = correr(runM4pParametrosVigencia, { ...base, conceptos: [], acumulado_largo: [...PAGAS, anticipo('ANTICIPO')] });
  assert('19: sin el concepto de jubilación no distingue los anticipos: pide en todas las pagas y lo dice',
    sinJub.filas.some(x => x.alerta && x.obs.includes('2026-11-10')) && sinJub.notas.some(n => n.includes('se toman todas las pagas')), sinJub.notas);
}

{
  // La fecha de pago de Ganancias de una paga también lee los parámetros.
  const val_sociedad = [vs(703, 'Hueco de un día', '2026-01-01', '2026-10-28', 1), vs(703, 'Hueco de un día', '2026-10-30', '', 1)];
  const tablas = { conceptos: CONC_PAR, acumulado_largo: PAGAS, val_sociedad, hist_empresas: HIST,
    rl_fechas: [fecha('1', '2026-10-28', 'FECHA_PAGO_IG_ST', '2026-10-29'), fecha('1', '2026-11-28', 'FECHA_PAGO_IG_ST', '2026-12-01')] };
  const r = correr(runM4pParametrosVigencia, tablas);
  assert('19: si la fecha de pago de Ganancias de una paga cae en el hueco, deja de ser un hueco sin efecto',
    r.filas.length === 1 && r.filas[0].alerta && r.filas[0].obs.includes('2026-10-29'), r.filas);
  assert('19: y la pantalla ya no avisa que le faltan las fechas', !estado('m4p_parametros_vigencia', tablas).sinMirar.some(x => x.includes('fecha de pago de Ganancias')));
}

{
  // Lo cargado por empresa completa lo de la sociedad.
  const val_sociedad = [vs(710, 'Con tramo por empresa', '2026-01-01', '2026-09-30', 1)];
  const ve = (extra = {}) => ({ ID_EMPRESA: 'A', ID_CONCEPTO: '710', NOMBRE_LARGO: 'Con tramo por empresa', FEC_INICIO: '2026-10-01 00:00:00', FEC_FIN: '', VALOR: '1', ...extra });
  const base = { conceptos: CONC_PAR, acumulado_largo: PAGAS, val_sociedad, hist_empresas: HIST };
  const conEmpresa = correr(runM4pParametrosVigencia, { ...base, val_empresa: [ve({ ID_SOCIEDAD: 'S1', ID_TIPO_APLICACION: '1' })] });
  assert('19: el tramo cargado para la empresa del legajo cubre el hueco de la sociedad', conEmpresa.filas.filter(x => x.alerta).length === 0, conEmpresa.filas);
  const otraEmpresa = correr(runM4pParametrosVigencia, { ...base, val_empresa: [ve({ ID_SOCIEDAD: 'S1', ID_EMPRESA: 'B' })] });
  assert('19: lo cargado para otra empresa no cuenta', otraEmpresa.filas.some(x => x.alerta && x.concepto === '710'), otraEmpresa.filas);
  const sinSoc = { ...base, val_empresa: [ve()] };
  const r = correr(runM4pParametrosVigencia, sinSoc);
  assert('19: val_empresa sin la sociedad de cada fila no se usa: lo dice y no adivina',
    r.filas.some(x => x.alerta && x.concepto === '710') && r.notas.some(n => n.includes('no trae la sociedad') && n.includes('1 fila'))
    && estado('m4p_parametros_vigencia', sinSoc).sinMirar.some(x => x.includes('por empresa')), r.notas);
  const vacia = { ...base, val_empresa: [] };
  assert('19: val_empresa vacía (el cliente no carga por empresa) no es "corre con menos" por esa tabla',
    !estado('m4p_parametros_vigencia', vacia).sinMirar.some(x => x.includes('por empresa')), estado('m4p_parametros_vigencia', vacia));
  const valorVacio = correr(runM4pParametrosVigencia, { ...base, val_sociedad: [vs(711, 'Valor vacío', '2026-01-01', '', ''), vs(711, 'Valor vacío', '2026-01-01', '', 3)] });
  assert('19: una fila con el valor vacío no se compara como cero: se dice cuántas hay',
    valorVacio.filas.filter(x => x.alerta).length === 0 && valorVacio.notas.some(n => n.includes('1 fila de parámetros con el valor vacío')), valorVacio.notas);
}

{
  const sinSoc = { conceptos: CONC_PAR, val_sociedad: VAL_PAR, acumulado_largo: PAGAS.map(x => ({ ...x, sociedad: '' })) };
  const e = estado('m4p_parametros_vigencia', sinSoc);
  assert('19: sin la sociedad de cada legajo no puede, con su propio motivo',
    e.estado === 'no_puede' && e.motivos.some(x => x.includes('los parámetros con vigencia son por sociedad')), e);
  assert('19: sin la tabla de parámetros por sociedad no puede', estado('m4p_parametros_vigencia', { acumulado_largo: PAGAS }).estado === 'no_puede');
  const nada = correr(runM4pParametrosVigencia, { conceptos: CONC_PAR, acumulado_largo: PAGAS, val_sociedad: [vs(606, 'Tope', '2026-01-01', '', 1, 'S9')] });
  assert('19: sin parámetros de la sociedad liquidada no hay nada que medir, y no sale verde',
    !!nada.sinDato && semaforoTierOf(summarizeM4pParametrosVigencia(nada)) === 'warn', nada);
}

console.log(`\n${ok} ok · ${fail} fallas`);
if (fail > 0) process.exit(1);
