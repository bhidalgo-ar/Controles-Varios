// meta4PaqueteFiscal.test.js — Controles 03 (aportes sobre SAC), 13 (SIRADIG
// deducciones), 14 (cargas de familia) y 19 (parámetros con vigencia) del paquete
// Meta4 (specs/importador-paquete-meta4.md §13). Un caso por regla. El 13 y el 14
// leen el ZIP del F.572 de ARCA (criterio del Control IG): acá se arma a mano.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteFiscal.test.js
//
// Datos inventados: legajos 1 a 18, empresa A, sociedades S1, S2 y S9, importes redondos.
// Los CUIL se arman con una función (no hay ninguno escrito entero en el archivo) y los
// nombres del XML son de jugadores de Banfield.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;   // la base del navegador, que el registro de controles necesita para cargar
globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
globalThis.XLSX = await import('xlsx');   // el ZIP del F.572 se abre con SheetJS, como en el navegador

const { armarPaquete: _armarPaquete, evaluarNecesidades, NECESIDADES, ARCHIVOS_PERIODO } = await import('./js/controls/meta4Paquete.js');
const { parseXml, presentationFromXml, readSiradigZip, choosePresentations, totalByType, accumulatedToMonth, totalOtherJobs, AVISOS_XML } = await import('./js/parsers/siradigXmlParser.js');
const { expectedDependents, CARGAS_POR_ANIO } = await import('./js/controls/siradigArca.js');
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

// Cada corrida que arma este test pasa por la regla de `legajosAlerta` (tests/helpers/legajosAlerta.js).
const { legajosAlertaIncoherente, corridasRevisadas } = await import('./tests/helpers/legajosAlerta.js');
const { vigilar, sinDeclarar } = await import('./tests/helpers/tablasLeidas.js');
const armarPaquete = (...a) => vigilar(_armarPaquete(...a));
const revisar = (corrida) => {
  const { res: r, tablas } = sinDeclarar(corrida);
  if (tablas.length) assert(`${r.controlId} declara todas las tablas que lee`, false, tablas);
  const problema = legajosAlertaIncoherente(r);
  if (problema) assert(`legajosAlerta de ${r?.controlId || 'un control'} coincide con sus alertas`, false, problema);
  return r;
};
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
  revisar(() => fn([], [], { paquete: armarPaquete(tablas, opts), period, carga: { tablas, faltantesPorTabla } }));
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
    ['siradig_deducciones', 'siradig_familiares', 'siradig_retenciones', 'siradig_anterior', 'siradig_familiares_anterior', 'rl_fechas', 'val_empresa', 'sociedades', 'empleados']
      .every(t => PAQUETE_TABLAS[t]), Object.keys(PAQUETE_TABLAS));
  assert('paquete: las que sumó la v3 se marcan como extra (un paquete viejo no las trae); las de SIRADIG vigentes no',
    ['siradig_retenciones', 'siradig_anterior', 'siradig_familiares_anterior', 'rl_fechas', 'val_empresa', 'sociedades'].every(t => PAQUETE_TABLAS[t].extra)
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
  assert('lectura: a siradig_deducciones sin las fechas de la importación le faltan columnas (no se adivina qué presentación quedó importada)',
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
  assert('03: con el acumulado cortado no corre por ningún camino, y lo dice',
    runM4pAportesSac([], [], { paquete: armarPaquete(tablas, {}), period: '2026-06', carga: { tablas, cortadas: { acumulado_largo: 'la última fila está incompleta' } } }).error?.includes('la tabla acumulado_largo llegó cortada'));
  assert('03: con todo lo que usa, la pantalla lo da por listo', estado('m4p_aportes_sac', tablas, '2026-06').estado === 'listo', estado('m4p_aportes_sac', tablas, '2026-06'));

  // El mismo número de legajo en dos sociedades: se tomó como una sola persona, y ahora se avisa también acá.
  const sana = { conceptos: CONC_SAC, val_sociedad: ['S1', 'S2'].map(ID_SOCIEDAD => ({ ...TOPE[0], ID_SOCIEDAD })), acumulado_largo: [
    ...sac('1', 600000, 180, 500000), fila('2', '2026-06-18', 'SUELDO', 100, { sociedad: 'S1' }), fila('2', '2026-06-28', 'SUELDO', 100, { sociedad: 'S2' })] };
  const dudoso = correr(runM4pAportesSac, sana, { period: '2026-06' }), sd = summarizeM4pAportesSac(dudoso);
  assert('03: el mismo legajo en dos sociedades avisa en amarillo, sin contarlo para revisar',
    !dudoso.error && dudoso.variasSociedades?.length === 1 && dudoso.variasSociedades[0].legajo === '2' && dudoso.conteos.alertas === 0
    && semaforoTierOf(sd) === 'warn' && sd.unitsWithDiff === 0 && sd.insights.some(i => i.type === 'warning' && i.label.includes('S1 y S2')), dudoso.error || sd);
  const vieja = summarizeM4pAportesSac({ ...dudoso, variasSociedades: undefined });
  assert('03: una corrida guardada antes de ese aviso se resume igual', semaforoTierOf(vieja) === 'ok' && vieja.unitsTotal === sd.unitsTotal, vieja);
  const hs = (ID_SOCIEDAD, FEC_INICIO, FEC_FIN) => ({ ID_EMPLEADO: '2', ID_EMPRESA: 'A', ID_SOCIEDAD, FEC_INICIO, FEC_FIN });
  const conPase = correr(runM4pAportesSac, { ...sana, hist_empresas: [hs('S1', '2020-01-01', '2026-06-20'), hs('S2', '2026-06-21', '')] }, { period: '2026-06' });
  assert('03: si la historia muestra que pasó de una sociedad a la otra, no avisa', !conPase.error && !conPase.variasSociedades, conPase.error || conPase.variasSociedades);

  const sinFases = { ...tablas, fases_alta: undefined };
  delete sinFases.fases_alta;
  const e = estado('m4p_aportes_sac', sinFases, '2026-06');
  const r2 = correr(runM4pAportesSac, sinFases, { period: '2026-06' });
  assert('03: sin altas y bajas corre con menos, y el resultado repite lo que la pantalla avisó',
    e.estado === 'listo_con_menos' && r2.sinMirar?.join() === e.sinMirar.join() && porLegajo(r2)['10'].alerta, [e, r2.sinMirar]);

  const sinSacEnElMes = correr(runM4pAportesSac, tablas, { period: '2026-05' });
  assert('03: sin pagos del mes no corre (es el paquete equivocado)', /Sin controlar/.test(sinSacEnElMes.error || ''), sinSacEnElMes);
  const mesSinSac = correr(runM4pAportesSac, { ...tablas, acumulado_largo: [fila('6', '2026-06-28', 'SUELDO', 100), fila('6', '2026-06-28', 'TOT_SAC', 0)] }, { period: '2026-06' });
  const enMayo = correr(runM4pAportesSac, { ...tablas, acumulado_largo: [fila('6', '2026-05-28', 'SUELDO', 100), fila('6', '2026-05-28', 'TOT_SAC', 0)] }, { period: '2026-05' });
  assert('03: sin SAC en mayo es sin movimientos; en junio, que es cuando se paga, hay que mirarlo (D-234)', enMayo.sinMovimientos === true && mesSinSac.sinMovimientos === false, [enMayo, mesSinSac]);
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
  const chocan = correr(runM4pAportesSac, { conceptos: [...conceptos, conc(3811, 'Unidades SAC egreso 1er semestre', 'U_SAC_EGR_1')], val_sociedad: TOPE,
    acumulado_largo: [...ap('1', 55000, 15000, 15000), fila('1', '2026-06-28', 'U_SAC_EGR_1', '0.5000')] }, { period: '2026-06' });
  assert('03: sin SAC imponible, los días que se contradicen también salen (180 en la columna, 90 en las unidades)', chocan.filas[0].alerta || chocan.filas[0].aviso, chocan.filas);
  assert('03: sin SAC imponible y sin una columna de aportes del SAC no corre', /4993/.test(sinCol.error || ''), sinCol);
}

// ── El ZIP del F.572 de ARCA, armado a mano para los tests del 13 y el 14 ────

/** CUIL de mentira del legajo n (11 dígitos): se arma con una función, no hay ninguno escrito entero. */
const cuil = (n) => `20${String(n).padStart(8, '0')}${n % 10}`;
const empleados = (legs) => legs.map(l => ({ ID_EMPLEADO: String(l), CUIL: `${cuil(l).slice(0, 2)}-${cuil(l).slice(2, 10)}-${cuil(l).slice(10)}` }));
const deduccionXml = ([tipo, total, extra = '']) => `<deduccion tipo="${tipo}"><montoTotal>${total}</montoTotal>${extra}</deduccion>`;
const cargaXml = (c) => `<cargaFamilia><nroDoc>${c.doc ?? ''}</nroDoc><apellido>SANGUINETTI</apellido><nombre>JAVIER</nombre>`
  + `${c.nac ? `<fechaNac>${c.nac}</fechaNac>` : ''}<mesDesde>${c.desde ?? 1}</mesDesde><mesHasta>${c.hasta ?? 12}</mesHasta>`
  + `<parentesco>${c.par}</parentesco><porcentajeDeduccion>${c.pct ?? 100}</porcentajeDeduccion></cargaFamilia>`;
/** Una presentación del F.572. `b`: eligió otro agente (sección B). */
function f572(leg, { nro = 1, fecha = '2026-11-05', anio = 2026, ded = [], cargas = [], otros = '', b = false, cuilDe = cuil(leg) } = {}) {
  return {
    nombre: `${cuilDe}_${anio}_presentacion_${String(nro).padStart(3, '0')}${b ? '_b' : ''}.xml`,
    xml: `<?xml version="1.0" encoding="UTF-8"?><presentacion version="1.24"><periodo>${anio}</periodo><nroPresentacion>${nro}</nroPresentacion>`
      + `<fechaPresentacion>${fecha}</fechaPresentacion><empleado><cuit>${cuilDe}</cuit><apellido>FALCIONI</apellido><nombre>JULIO CESAR</nombre></empleado>`
      + (b ? `<agenteRetencion><cuit>${cuil(900)}</cuit><denominacion>OTRO EMPLEADOR</denominacion></agenteRetencion>` : '')
      + (cargas.length ? `<cargasFamilia>${cargas.map(cargaXml).join('')}</cargasFamilia>` : '')
      + otros
      + (ded.length ? `<deducciones>${ded.map(deduccionXml).join('')}</deducciones>` : '')
      + '</presentacion>',
  };
}
/** Arma el ZIP (con la fecha de bajada adentro, como el de ARCA) y lo devuelve como archivo del período. */
function zipF572(presentaciones, { bajada = '2026-11-20', nombre = 'resultadosXML.zip' } = {}) {
  const CFB = globalThis.XLSX.CFB || globalThis.XLSX.default.CFB;
  const cfb = CFB.utils.cfb_new();
  const [a, m, d] = bajada.split('-').map(Number);
  for (const p of presentaciones) CFB.utils.cfb_add(cfb, p.nombre, new TextEncoder().encode(p.xml), { mt: new Date(a, m - 1, d, 12, 0, 0) });
  return { nombre, bytes: new Uint8Array(CFB.write(cfb, { fileType: 'zip', type: 'buffer' })) };
}
const correrConZip = (fn, tablas, zips, { period = '2026-11', faltantesPorTabla, ...opts } = {}) =>
  revisar(() => fn([], [], { paquete: armarPaquete(tablas, opts), period, carga: { tablas, faltantesPorTabla }, archivos: { siradig: zips } }));
const estadoConZip = (id, tablas, zips, period = '2026-11') => evaluarNecesidades(id, { tablas }, armarPaquete(tablas, {}), period, { siradig: zips });

// ── Lector del ZIP del F.572 ─────────────────────────────────────────────────

{
  const p = presentationFromXml(f572(1, { nro: 3, fecha: '2026-11-05',
    ded: [[1, 600], [1, '400.50', '<periodos><periodo mesDesde="1" mesHasta="2" montoMensual="200.25"/></periodos>'], [25, 90],
      [99, 70, '<detalles><detalle nombre="mes" valor="4"/><detalle nombre="motivo" valor="9"/></detalles>'],
      [21, 100, '<periodos><periodo mesDesde="1" mesHasta="1" montoMensual="30"/></periodos>'], [7, '']],
    cargas: [{ par: 3, doc: cuil(501), nac: '2015-03-02', desde: 6, hasta: 12, pct: 50 }],
    otros: `<ganLiqOtrosEmpEnt><empEnt><cuit>${cuil(900)}</cuit><ingresosAportes><ingAp mes="1"><ganBrut>100</ganBrut><sac>10</sac></ingAp><ingAp mes="2"><ganBrut>150.5</ganBrut><retGan>5</retGan></ingAp></ingresosAportes></empEnt></ganLiqOtrosEmpEnt>`,
  }).xml, 'x_2026_presentacion_003.xml');
  assert('lector: lee la presentación (sección A, año, número y fecha) y el CUIL sólo con dígitos',
    p.section === 'A' && p.year === 2026 && p.number === 3 && p.date === '2026-11-05' && p.cuil === cuil(1) && p.isWithholdingAgent, p);
  assert('lector: el total de un rubro es la suma de todos sus elementos', cerca(totalByType(p)['1'], 1000.5), totalByType(p));
  assert('lector: un importe que no viene es null, no cero (y no suma al total)', p.deductions.find(d => d.type === '7').total === null && !('7' in totalByType(p)), p.deductions);
  assert('lector: un tipo sin detalle mensual queda sin detalle y lo avisa; acumulado al mes = null, nunca cero',
    p.deductions.find(d => d.type === '25').byMonth === null && p.deductions.find(d => d.type === '25').notices.includes(AVISOS_XML.sinDetalleMensual)
    && accumulatedToMonth(p, 25, 11) === null && accumulatedToMonth(p, 3, 11) === 0);
  assert('lector: el tipo 99 trae el mes y el motivo en los detalles', p.deductions.find(d => d.type === '99').byMonth[4] === 70 && p.deductions.find(d => d.type === '99').reason === '9');
  assert('lector: si el detalle por mes no suma el total, lo avisa', p.deductions.find(d => d.type === '21').notices.includes(AVISOS_XML.mesesNoSuman));
  assert('lector: la carga de familia va con el código de ARCA, sus meses, su porcentaje y la fecha de nacimiento; el nombre no se guarda',
    p.dependents.length === 1 && p.dependents[0].relationship === '3' && p.dependents[0].monthFrom === 6 && p.dependents[0].monthTo === 12
    && p.dependents[0].percentage === 50 && p.dependents[0].birthDate === '2015-03-02' && p.dependents[0].document === cuil(501)
    && !JSON.stringify(p).includes('SANGUINETTI') && !JSON.stringify(p).includes('FALCIONI'), p.dependents);
  assert('lector: otros empleos sumados por campo', cerca(totalOtherJobs(p).ganBrut, 250.5) && totalOtherJobs(p).sac === 10 && totalOtherJobs(p).retGan === 5, totalOtherJobs(p));
  const b = presentationFromXml(f572(2, { b: true }).xml, 'x.xml');
  assert('lector: con agente de retención es sección B', b.section === 'B' && !b.isWithholdingAgent && b.otherAgentCuil === cuil(900), b);
  assert('lector: el nombre del archivo terminado en _b.xml también es sección B', presentationFromXml('<presentacion><empleado><cuit>1</cuit></empleado></presentacion>', 'a_2026_presentacion_001_b.xml').section === 'B');
  assert('lector: si falta el año en el XML se toma del nombre del archivo',
    presentationFromXml('<presentacion><empleado><cuit>1</cuit></empleado></presentacion>', 'a_2025_presentacion_001.xml').year === 2025);
  assert('lector: un XML que no es una presentación devuelve null', presentationFromXml('<otra/>', 'x.xml') === null);
  assert('lector XML: atributos, entidades y prefijos de namespace', parseXml('<n:a x="1 &amp; 2"><n:b>t&lt;</n:b></n:a>').attrs.x === '1 & 2' && parseXml('<n:a><n:b>t&lt;</n:b></n:a>').children[0].text === 't<');

  const z = readSiradigZip(zipF572([f572(1), f572(2, { b: true }), { nombre: 'leeme.txt', xml: 'hola' }, { nombre: 'roto.xml', xml: '<otra/>' }]).bytes);
  assert('ZIP: lee los XML, saltea lo que no es XML y dice cuál no pudo leer', z.files === 3 && z.presentations.length === 2 && z.errors.length === 1 && z.errors[0].includes('roto.xml'), z);
  {
    const bytes = zipF572([f572(1)], { bajada: '2026-11-20' }).bytes, Real = Date;
    globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [2026, 11, 31, 12])); } };
    try { assert('ZIP: la fecha de bajada no cambia si se lee un día 31', readSiradigZip(bytes).downloadDate === '2026-11-20'); } finally { globalThis.Date = Real; }
  }
  assert('ZIP: la fecha de bajada es la fecha interna de los archivos', z.downloadDate === '2026-11-20' && z.presentations.every(x => x.zipDate === '2026-11-20'), z.downloadDate);
  let error = '';
  try { readSiradigZip(new TextEncoder().encode('esto no es un zip')); } catch (err) { error = err.message; }
  assert('ZIP: un archivo que no es un ZIP corta con un error que dice qué se esperaba', /no es un ZIP/.test(error), error);

  const mk = (n, nro, sec = 'A', fileName = `f${nro}${sec}.xml`) => ({ cuil: cuil(n), number: nro, section: sec, fileName, notices: [] });
  const e = choosePresentations([mk(1, 2), mk(1, 5), mk(1, 3), mk(2, 4, 'B'), mk(2, 4, 'A'), mk(3, 1), mk(3, 1)]);
  assert('elegir: por CUIL gana la presentación de número más alto', e.byCuil.get(cuil(1)).number === 5);
  assert('elegir: si empatan una A y una B, gana la A', e.byCuil.get(cuil(2)).section === 'A');
  assert('elegir: dos presentaciones distintas del mismo empleado avisan; el mismo XML en dos ZIP no',
    e.byCuil.get(cuil(1)).notices.includes(AVISOS_XML.duplicado) && !e.byCuil.get(cuil(3)).notices.length && e.duplicates === 3, e.duplicates);
}

// ── Tabla de ARCA de cargas de familia ───────────────────────────────────────

{
  const c = (par, desde = 1, hasta = 12, pct = 100) => ({ relationship: String(par), monthFrom: desde, monthTo: hasta, percentage: pct });
  const nov = { year: 2026, month: 11 };
  assert('tabla ARCA: cónyuge todo el año, a noviembre = acumulado de noviembre', expectedDependents([c(1)], nov).amounts.conyuge === 4788200.27);
  assert('tabla ARCA: unión convivencial (51) es cónyuge; hijastro (30) es hijo', expectedDependents([c(51), c(30)], nov).amounts.conyuge === 4788200.27 && expectedDependents([c(51), c(30)], nov).amounts.hijo === 2414706.87);
  assert('tabla ARCA: desde junio = acumulado de noviembre menos el de mayo, por el porcentaje',
    cerca(expectedDependents([c(3, 6, 12, 50)], nov).amounts.hijo, Math.round((2414706.87 - 1019526.45) * 50) / 100));
  assert('tabla ARCA: hijo incapacitado (31 y 32) con su propia fila de la tabla', expectedDependents([c(31), c(32)], nov).amounts.hijo_incapacitado === Math.round(4829413.73 * 200) / 100);
  assert('tabla ARCA: el mes hasta declarado corta antes que el mes fiscal', expectedDependents([c(1, 1, 5)], nov).amounts.conyuge === 2021651.94);
  assert('tabla ARCA: el 103 (hijo de 18 a 24) no es carga: no suma importe', expectedDependents([c(103)], nov).amounts.hijo === 0 && expectedDependents([c(103)], nov).missing.length === 0);
  assert('tabla ARCA: parentesco desconocido = falta, no se calcula (no es cero)', expectedDependents([c(1), c(77)], nov).amounts === null && expectedDependents([c(77)], nov).missing[0].includes('77'));
  assert('tabla ARCA: liquidación final = tabla anual por los meses declarados sobre doce',
    expectedDependents([c(1)], { ...nov, final: true }).amounts.conyuge === 5669323.06
    && cerca(expectedDependents([c(3, 1, 6)], { ...nov, final: true }).amounts.hijo, Math.round(2859060.31 * 6 / 12 * 100) / 100));
  assert('tabla ARCA: año sin tabla no se calcula y se dice', expectedDependents([c(1)], { year: 2031, month: 3 }).amounts === null
    && expectedDependents([c(1)], { year: 2031, month: 3 }).missing[0].includes('[FALTA: tabla ARCA del año 2031]'));
  assert('tabla ARCA: no hay incremento por zona patagónica (no existe desde 2024)', !JSON.stringify(CARGAS_POR_ANIO).includes('1.22'));
}

// El SAC sobre acuerdos no remunerativos entra en la base si la fórmula del SAC imponible lo suma.
{
  const tablas = (formula) => ({
    conceptos: [...CONC_SAC, conc(4488, 'SAC S/ Acuerdos no Remun', 'SAC_ACUERDOS')], val_sociedad: TOPE, formulas_vigentes: [{ ID_CONCEPTO: '5820', LONG_INFO: formula }],
    acumulado_largo: [['1', 340000], ['2', 300000], ['3', 320000]].flatMap(([l, impo]) => [...sac(l, 300000, 180, impo), fila(l, '2026-06-28', 'SAC_ACUERDOS', 40000)]),
  });
  const con = correr(runM4pAportesSac, tablas('sac = #5845 + #4488'), { period: '2026-06' }), alertas = (r) => r.filas.filter(f => f.alerta).map(f => f.legajo).join();
  assert('03: con el SAC sobre acuerdos en la fórmula, vale la base que lo incluye y la que no (una final), y lo dice', alertas(con) === '3' && con.notas.some(n => /lo incluye en 1 legajo y en 2 no/.test(n)), [con.filas, con.notas]);
  assert('03: si la fórmula no lo suma, la base que lo incluye se marca', alertas(correr(runM4pAportesSac, tablas('sac = #5845'), { period: '2026-06' })) === '1,3');
  assert('03: tampoco si la fórmula lo resta o sólo lo nombra', ['sac = #5845 - #4488', 'si #4488 > 0 entonces sac = #5845'].every(f => alertas(correr(runM4pAportesSac, tablas(f), { period: '2026-06' })) === '1,3'));
}

// ── 13 SIRADIG: el F.572 de ARCA contra lo importado ─────────────────────────

const imp = (leg, importes = {}, { anio = '2026', proc = '2026-11-10', ult = '2026-11-05', empresa = 'A' } = {}) => ({
  CUIL: cuil(Number(leg)), ID_EMPLEADO: String(leg), ANIO: anio, FEC_PROCESO: `${proc} 00:00:00`, FEC_ULT_PRES: `${ult} 00:00:00`,
  ID_SOCIEDAD: 'S1', ID_EMPRESA: empresa,
  ...Object.fromEntries(['CUOTMED', 'SEGVIDA', 'DONAC', 'HIPOT', 'SEPEL', 'HONOR', 'PERDOM', 'AMORT', 'VIATICOS', 'OTRAS', 'ANSES', 'CAJAS', 'SOCGAR', 'ALQUILER',
    'INDUMEN', 'SEGMIX', 'SEGRETPRIV', 'FONDCOMINV', 'GTOSEDU', 'ALQINQUI', 'ALQPROP', 'ACTORES'].map(c => [c, '0.00'])),
  CANT_D_50: '2', ...Object.fromEntries(Object.entries(importes).map(([k, v]) => [k, String(v)])),
});

{
  const LEGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
  const tablas = {
    empleados: empleados(LEGS),
    fases_alta: [...LEGS.filter(l => l !== 7).map(l => ({ ID_EMPLEADO: String(l), FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '' })),
      { ID_EMPLEADO: '7', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-08-31 00:00:00' }],
    siradig_deducciones: [
      imp(1, { CUOTMED: 1000 }),                                  // dos elementos del tipo 1 que suman 1000: coincide
      imp(2, { CUOTMED: 900 }),                                   // misma fecha de presentación y otro importe
      imp(3, { DONAC: 50 }, { ult: '2026-10-01', proc: '2026-10-20' }),   // presentó después de la importación
      imp(4, { DONAC: 50 }, { ult: '2026-10-01', proc: '2026-11-10' }),   // se importó después y quedó la vieja
      imp(5, { DONAC: 80 }, { ult: '2026-11-18', proc: '2026-11-25' }),   // Meta4 más nueva que el ZIP (bajado el 20)
      imp(8, { SEGVIDA: 300 }),                                   // eligió otro agente y tiene deducciones
      imp(10, { HIPOT: 10 }),                                     // importado y no está en el ZIP
      imp(11, { VIATICOS: 40 }),                                  // tipo 11: coincide, pero no se deduce en 2026
      imp(12, { SEPEL: 101 }),                                    // a un peso: adentro de la tolerancia
      imp(13, { SEPEL: 101.01 }),                                 // un peso y un centavo: afuera
      imp(14, { ANSES: 10, CAJAS: 20, OTRAS: 30 }),               // el 99 se reparte en tres columnas
      imp(15, { CUOTMED: 70 }),                                   // dos presentaciones en dos ZIP: vale la 4
      imp(16, { CUOTMED: 5 }),                                    // otros empleos
      imp(17, {}, { ult: '2026-11-05' }),                         // retrocedió respecto de la importación anterior
      imp(18, { ACTORES: 15 }),                                   // columna sin rubro medido
      imp(1, { CUOTMED: 999999 }, { anio: '2025' }),              // otro año: no cuenta
    ],
    siradig_retenciones: [{ CUIL: cuil(16), ID_EMPLEADO: '16', ANIO: '2026', FEC_PROCESO: '2026-11-10 00:00:00', FEC_ULT_PRES: '2026-11-05 00:00:00', ID_EMPRESA: 'A',
      GAN_BRUTA: '400', SAC: '10', RET_GAN: '0' }],
    siradig_anterior: [imp(17, {}, { ult: '2026-11-09', proc: '2026-11-09' })],
  };
  const otros = `<ganLiqOtrosEmpEnt><empEnt><cuit>${cuil(900)}</cuit><ingresosAportes><ingAp mes="1"><ganBrut>500</ganBrut><sac>10</sac></ingAp></ingresosAportes></empEnt></ganLiqOtrosEmpEnt>`;
  const zipNov = zipF572([
    f572(1, { ded: [[1, 600], [1, 400]] }), f572(2, { ded: [[1, 1000]] }),
    f572(3, { fecha: '2026-11-05', ded: [[3, 50]] }), f572(4, { fecha: '2026-11-05', ded: [[3, 50]] }),
    f572(5, { fecha: '2026-11-10', ded: [[3, 99]] }),
    f572(6, { ded: [[1, 10]] }), f572(7, { ded: [[1, 10]] }),
    f572(8, { b: true }), f572(9, { b: true }),
    f572(11, { ded: [[11, 40]] }), f572(12, { ded: [[5, 100]] }), f572(13, { ded: [[5, 100]] }),
    f572(14, { ded: [[99, 60, '<detalles><detalle nombre="mes" valor="3"/><detalle nombre="motivo" valor="1"/></detalles>']] }),
    f572(15, { nro: 4, ded: [[1, 70]] }), f572(16, { ded: [[1, 5]], otros }), f572(17), f572(18, { ded: [[45, 20]] }),
    f572(99, { ded: [[1, 1]] }),                                  // un CUIL que no es de ningún legajo
    f572(1, { anio: 2025, nro: 9, ded: [[1, 5]] }),               // presentación de otro año
  ]);
  const zipOct = zipF572([f572(15, { nro: 2, fecha: '2026-10-01', ded: [[1, 60]] })], { bajada: '2026-11-12', nombre: 'resultadosXML (otro).zip' });
  const r = correrConZip(runM4pSiradig, tablas, [zipNov, zipOct]);
  const de = (l) => r.filas.filter(x => x.legajo === String(l));
  const casos = (l) => de(l).map(x => x.caso).join(' | ');
  assert('13: corre', !r.error, r.error);
  assert('13: el total del rubro (dos elementos del mismo tipo) contra su columna: coincide', casos(1) === 'Coincide' && !de(1)[0].alerta, de(1));
  assert('13: importe distinto con la misma fecha de presentación: posible rectificación del mismo día, con la diferencia ARCA − Meta4',
    de(2).length === 1 && de(2)[0].caso === 'Posible rectificación del mismo día' && de(2)[0].alerta && cerca(de(2)[0].dif, 100) && de(2)[0].arca === 1000 && de(2)[0].meta4 === 900, de(2));
  assert('13: el empleado presentó después de la importación: falta reimportar', casos(3) === 'Posterior a la importación: reimportar' && de(3)[0].alerta, de(3));
  assert('13: la importación es posterior y quedó una presentación más vieja: importó una vieja', casos(4) === 'Importó una presentación vieja', de(4));
  assert('13: Meta4 tiene una presentación más nueva y el ZIP se bajó antes de la importación: ZIP viejo, y los rubros quedan sin comparar (no como diferencia de importe)',
    de(5).length === 2 && de(5)[0].caso === 'El ZIP es más viejo que la importación' && de(5)[1].caso === 'Presentaciones distintas: no se compara'
    && de(5).every(x => x.alerta && x.sinComparar && x.dif === null), de(5));
  assert('13: presentó, está activo y no quedó importado: se marca', casos(6) === 'No quedó importado' && de(6)[0].alerta, de(6));
  assert('13: presentó, tiene baja y no quedó importado: aviso, no cuenta para el semáforo', casos(7) === 'No quedó importado (tiene baja)' && !de(7)[0].alerta && de(7)[0].aviso, de(7));
  assert('13: eligió otro agente (sección B) y Meta4 le tiene deducciones importadas: se marca', casos(8) === 'Meta4 tiene deducciones de alguien que eligió otro agente' && de(8)[0].alerta, de(8));
  assert('13: eligió otro agente y no tiene nada importado: aviso', casos(9) === 'Eligió otro agente de retención (sección B)' && !de(9)[0].alerta && de(9)[0].aviso, de(9));
  assert('13: importado en Meta4 y no está en ningún ZIP: se marca', casos(10) === 'Sin presentación en el ZIP' && de(10)[0].alerta, de(10));
  assert('13: guarda lo que declaró cada uno, también si coincide', de(1).at(-1).cuenta?.some(([que, a, m]) => /tipo 1\)/.test(que) && a === 1000 && m === 1000), de(1));
  assert('13: el tipo 11 no se deduce en 2026: lo avisa, y lo importado igual coincide', casos(11) === 'No se deduce este año | Coincide' && !de(11).some(x => x.alerta), de(11));
  assert('13: un peso de diferencia entra en la tolerancia', casos(12) === 'Coincide', de(12));
  assert('13: un peso y un centavo no', de(13).length === 1 && de(13)[0].alerta && cerca(de(13)[0].dif, -1.01), de(13));
  assert('13: el tipo 99 se compara contra la suma de ANSES, CAJAS y OTRAS', casos(14) === 'Coincide', de(14));
  assert('13: con varios ZIP vale la presentación de número más alto, y avisa que venía dos veces',
    casos(15) === 'Dos XML del mismo empleado en el ZIP | Coincide' && !de(15).some(x => x.alerta) && de(15)[1].presentacion.startsWith('nro 4'), de(15));
  assert('13: otros empleos: ganancia bruta declarada contra la importada (el SAC coincide y no sale)',
    de(16).length === 1 && de(16)[0].rubro === 'Otros empleos, ganancia bruta' && cerca(de(16)[0].dif, 100), de(16));
  assert('13: la presentación importada es más vieja que la de la importación anterior: retrocedió', casos(17) === 'La importación retrocedió respecto de la anterior', de(17));
  assert('13: un tipo sin columna medida y una columna sin rubro medido salen sin comparar',
    casos(18) === 'Tipo de deducción sin correspondencia | Columna de Meta4 sin rubro medido' && de(18).every(x => x.sinComparar), de(18));
  const desconocido = r.filas.filter(x => x.caso === 'CUIL que no está en Meta4');
  assert('13: el CUIL del ZIP que no es de ningún legajo queda fuera de la cuenta de legajos',
    desconocido.length === 1 && desconocido[0].legajo === '' && desconocido[0].alerta && r.fueraDeLegajo.some(x => x.includes('CUIL que Meta4 no conoce')), [desconocido, r.fueraDeLegajo]);
  assert('13: la presentación de otro año no se compara y se dice', r.notas.some(n => n.includes('1 presentación del ZIP es de otro año')), r.notas);
  assert('13: cuenta legajos: 18 con formulario de algún lado; 9 para revisar; 2 sólo sin comparar (no cuentan); 4 sólo con aviso',
    r.conteos.evaluados === 18 && r.conteos.alertas === 9 && r.conteos.sinComparar === 2 && r.conteos.avisos === 4, r.conteos);
  assert('13: "sin comparar" se sigue mostrando como hallazgo y deja el control sin verde', r.sinControlar === true
    && r.filas.filter(f => f.sinComparar).every(f => f.alerta && f.obs.startsWith('Sin comparar')), r.filas.filter(f => f.sinComparar));
  const s = summarizeM4pSiradig(r);
  assert('13: resumen en legajos, y el CUIL desconocido pinta rojo por sí solo', s.unit === 'legajo' && s.unitsTotal === 18 && s.unitsWithDiff === 9 && s.semaforoFloor === 'error' && !!s.resumen
    && s.headline.includes('fuera de la cuenta de legajos'), s);
  const sSinRojo = summarizeM4pSiradig({ ...r, pisoRojo: false, fueraDeLegajo: undefined, conteos: { evaluados: 18, alertas: 0, avisos: 0, sinComparar: 2 } });
  assert('13: sólo "sin comparar" = amarillo, no rojo ni verde (Guille, 06/12/2026)',
    sSinRojo.unitsWithDiff === 0 && sSinRojo.semaforoFloor === 'warn' && sSinRojo.insights.some(i => i.label.includes('sin poder comparar')), sSinRojo);
  assert('13: nada de lo que sale lleva el nombre del empleado', !JSON.stringify(r).includes('FALCIONI'));
  assert('13: con todo, listo', estadoConZip('m4p_siradig', tablas, [zipNov]).estado === 'listo', estadoConZip('m4p_siradig', tablas, [zipNov]));

  // Lo que el CUIL desconocido hace solo: sin diferencias de legajo, igual no sale verde.
  const soloDesconocido = correrConZip(runM4pSiradig, { empleados: empleados([1]), siradig_deducciones: [imp(1, { CUOTMED: 10 })] },
    [zipF572([f572(1, { ded: [[1, 10]] }), f572(99, { ded: [[1, 1]] })])]);
  assert('13: todos los legajos coinciden y hay un CUIL desconocido: no sale verde (rojo)',
    soloDesconocido.conteos.alertas === 0 && semaforoTierOf(summarizeM4pSiradig(soloDesconocido)) === 'error', soloDesconocido.conteos);
  const todoBien = correrConZip(runM4pSiradig, { empleados: empleados([1]), siradig_deducciones: [imp(1, { CUOTMED: 10 })] }, [zipF572([f572(1, { ded: [[1, 10]] })])]);
  assert('13: todos coinciden: verde', semaforoTierOf(summarizeM4pSiradig(todoBien)) === 'ok' && todoBien.conteos.evaluados === 1, summarizeM4pSiradig(todoBien));
  const enDos = [['S1', '2026-11-18'], ['S2', '2026-11-28']].map(([sociedad, dia]) => fila('1', dia, 'SUELDO', 100, { sociedad }));
  const dudoso = correrConZip(runM4pSiradig, { empleados: empleados([1]), siradig_deducciones: [imp(1, { CUOTMED: 10 })], acumulado_largo: enDos }, [zipF572([f572(1, { ded: [[1, 10]] })])]);
  assert('13: con el mismo legajo en dos sociedades avisa en amarillo, sin contarlo',
    dudoso.variasSociedades?.length === 1 && dudoso.conteos.alertas === 0 && semaforoTierOf(summarizeM4pSiradig(dudoso)) === 'warn', dudoso.error || summarizeM4pSiradig(dudoso));

  // El ZIP es un archivo del período: sin él, el control lo pide.
  const sinZip = estadoConZip('m4p_siradig', tablas, []);
  assert('13: sin el ZIP del F.572 queda en "necesita un dato" y pide el archivo', sinZip.estado === 'necesita_dato' && sinZip.faltanArchivos.join() === 'siradig' && sinZip.pide.includes('archivos'), sinZip);
  assert('13: y si se corre igual, no corre y dice qué falta', /falta el archivo del período: ZIP del F\.572/.test(correrConZip(runM4pSiradig, tablas, []).error || ''));
  assert('13: el ZIP lo sabe pedir la pantalla', ARCHIVOS_PERIODO.siradig?.acepta === '.zip' && ARCHIVOS_PERIODO.siradig.varios && !!ARCHIVOS_PERIODO.siradig.label);
  const sinEmpleados = { ...tablas }; delete sinEmpleados.empleados;
  assert('13: sin la tabla de empleados (legajo y CUIL) no puede, y dice cuál falta',
    estadoConZip('m4p_siradig', sinEmpleados, [zipNov]).estado === 'no_puede' && /falta la tabla empleados/.test(correrConZip(runM4pSiradig, sinEmpleados, [zipNov]).error || ''));
  const sinDed = { ...tablas }; delete sinDed.siradig_deducciones;
  assert('13: sin la tabla de SIRADIG no puede', estadoConZip('m4p_siradig', sinDed, [zipNov]).estado === 'no_puede');
  const menos = { empleados: tablas.empleados, siradig_deducciones: tablas.siradig_deducciones };
  const eMenos = estadoConZip('m4p_siradig', menos, [zipNov]);
  const rMenos = correrConZip(runM4pSiradig, menos, [zipNov, zipOct]);
  assert('13: sin otros empleos y sin altas y bajas corre con menos, y el resultado lo repite; la importación anterior no se reclama',
    eMenos.estado === 'listo_con_menos' && eMenos.sinMirar.length === 2 && rMenos.sinMirar?.length === 2, [eMenos, rMenos.sinMirar]);
  const otros16 = rMenos.filas.filter(x => x.legajo === '16');
  assert('13: sin la tabla de otros empleos, quien los declaró sale "sin comparar" (ganancia bruta y SAC), no como coincidencia ni como diferencia de importe',
    otros16.length === 2 && otros16.every(x => x.alerta && x.sinComparar && x.dif === null && x.rubro.startsWith('Otros empleos') && x.obs.includes('siradig_retenciones'))
    && !otros16.some(x => x.caso === 'Coincide'), otros16);
  assert('13: y quien no declaró otros empleos sigue coincidiendo sin esa tabla', rMenos.filas.filter(x => x.legajo === '1').map(x => x.caso).join() === 'Coincide');
  assert('13: sin altas y bajas, quien no quedó importado cuenta como activo', rMenos.filas.find(x => x.legajo === '7').alerta, rMenos.filas.filter(x => x.legajo === '7'));
  assert('13: la ayuda del ZIP avisa que no se mezclen empresas', ARCHIVOS_PERIODO.siradig.ayuda.includes('empresas distintas'));
  const malo = { nombre: 'otra_cosa.zip', bytes: new TextEncoder().encode('esto no es un zip') };
  const conMalo = correrConZip(runM4pSiradig, { empleados: empleados([1]), siradig_deducciones: [imp(1, { CUOTMED: 10 })] }, [zipF572([f572(1, { ded: [[1, 10]] })]), malo]);
  assert('13: un archivo que no se pudo leer queda a la vista y no deja el control en verde',
    conMalo.fueraDeLegajo?.length === 1 && semaforoTierOf(summarizeM4pSiradig(conMalo)) === 'warn' && conMalo.notas.some(n => n.includes('otra_cosa.zip')), conMalo.notas);
  assert('13: si ningún archivo es un ZIP legible, no corre', /no se pudo abrir ningún ZIP/.test(correrConZip(runM4pSiradig, tablas, [malo]).error || ''));
  const nadie = correrConZip(runM4pSiradig, { empleados: empleados([1]), siradig_deducciones: [] }, [zipF572([f572(1, { anio: 2025 })])]);
  assert('13: nadie presentó en el año ni tiene importado: no hay nada que medir, y no sale verde', !!nadie.sinDato && semaforoTierOf(summarizeM4pSiradig(nadie)) === 'warn', nadie);

  // El ZIP del mes anterior: qué cambió cada empleado en su declaración. Avisa, no marca.
  assert('13: con un solo ZIP dice cómo ver los cambios de un mes a otro', todoBien.notas.some(n => n.includes('sumá también el ZIP del F.572 del mes anterior')), todoBien.notas);
  const carga = (nac, desde, hasta) => `<cargasFamilia><cargaFamilia><tipoDoc>96</tipoDoc><nroDoc>${nac}</nroDoc><fechaNac>2015-01-01</fechaNac><mesDesde>${desde}</mesDesde><mesHasta>${hasta}</mesHasta><parentesco>3</parentesco><porcentajeDeduccion>50</porcentajeDeduccion></cargaFamilia></cargasFamilia>`;
  const L6 = [1, 2, 3, 4, 5, 6];
  const nov = zipF572([
    f572(1, { nro: 2, ded: [[1, 1500], [3, 50]] }), f572(2, { ded: [[1, 10]] }), f572(3, { nro: 2, otros: carga(11, 1, 12) }),
    f572(4, { nro: 1, fecha: '2026-11-04' }), f572(5, { nro: 3 }), f572(6, { nro: 2, b: true }),
  ]);
  const oct = zipF572([
    f572(1, { nro: 1, fecha: '2026-10-01', ded: [[1, 1000], [32, 80]] }), f572(2, { ded: [[1, 10]] }), f572(3, { nro: 1, fecha: '2026-10-01', otros: carga(11, 1, 6) }), f572(6, { nro: 1, fecha: '2026-10-01' }),
  ], { bajada: '2026-10-21', nombre: 'octubre.zip' });
  const deCambios = { empleados: empleados(L6), siradig_deducciones: [imp(1, { CUOTMED: 1500, DONAC: 50 }), imp(2, { CUOTMED: 10 }), ...[3, 4, 5].map(l => imp(l))] };
  const cambio = correrConZip(runM4pSiradig, deCambios, [oct, nov]), sinCambio = correrConZip(runM4pSiradig, deCambios, [nov]);
  const dice = (l) => cambio.filas.filter(x => x.legajo === String(l) && x.caso === 'Cambió desde el mes anterior').map(x => x.obs).join();
  assert('13: cambios contra el mes anterior: el importe que pasó de uno a otro, lo que agregó y lo que sacó',
    ['pasó de 1.000,00 a 1.500,00', 'agregó donaciones por 50,00', 'sacó', 'que era de 80,00', 'bajado el 2026-10-21'].every(t => dice(1).includes(t)), dice(1));
  assert('13: quien declaró lo mismo no sale', dice(2) === '', dice(2));
  assert('13: el mismo familiar con otros meses es un cambio, no una baja y un alta', /cambió una carga de familia \(.*meses 1 a 6.*meses 1 a 12/.test(dice(3)) && !/agregó|sacó/.test(dice(3)), dice(3));
  assert('13: la primera presentación del año se dice', dice(4).includes('es su primera presentación del año'), dice(4));
  assert('13: si falta la presentación anterior no se inventa el cambio, y se cuenta en las notas',
    dice(5) === '' && cambio.notas.some(n => n.includes('4 empleados cambiaron su declaración') && n.includes('De 1 empleado no está la presentación anterior')), [dice(5), cambio.notas]);
  assert('13: pasó a elegir otro agente de retención', dice(6).includes('otro empleador como agente de retención'), dice(6));
  assert('13: los cambios avisan: el semáforo da igual con y sin el ZIP anterior',
    cambio.conteos.alertas === sinCambio.conteos.alertas && cambio.conteos.sinComparar === sinCambio.conteos.sinComparar && cambio.filas.filter(x => x.caso === 'Cambió desde el mes anterior').every(x => x.aviso && !x.alerta), [cambio.conteos, sinCambio.conteos]);

  // Empresas elegidas: entran los legajos que estuvieron en ellas según la historia de empresas.
  const dosEmpresas = {
    empleados: empleados([1, 2]),
    hist_empresas: [{ ID_EMPLEADO: '1', FEC_INICIO: '2020-01-01', FEC_FIN: '', ID_EMPRESA: 'A' }, { ID_EMPLEADO: '2', FEC_INICIO: '2020-01-01', FEC_FIN: '', ID_EMPRESA: 'B' }],
    // la fila del SIRADIG del legajo de la empresa A dice ID_EMPRESA 'B': no se usa para decidir de qué empresa es
    siradig_deducciones: [imp(1, { CUOTMED: 10 }, { empresa: 'B' }), imp(2, { CUOTMED: 10 }, { empresa: 'A' })],
  };
  const soloA = correrConZip(runM4pSiradig, dosEmpresas, [zipF572([f572(1, { ded: [[1, 10]] }), f572(2, { ded: [[1, 999]] })])], { empresas: ['A'] });
  assert('13: con una empresa elegida entran sólo sus legajos (por la historia de empresas, no por el ID_EMPRESA de la tabla del SIRADIG)',
    soloA.conteos.evaluados === 1 && soloA.filas.every(x => x.legajo === '1') && !soloA.fueraDeLegajo, soloA.filas);
}

// ── 14 Cargas de familia ─────────────────────────────────────────────────────

{
  const conceptos = [conc(5055, 'I.G. Cónyuge s/ remun.', 'IG_CONY_REM'), conc(5054, 'I.G. Cónyuge s/ no remun.', 'IG_CONY_NOREM'),
    conc(5057, 'I.G. Hijos s/ remun.', 'IG_HIJOS_REM'), conc(5056, 'I.G. Hijos s/ no remun.', 'IG_HIJOS_NOREM'), conc(5059, 'I.G. Otras Cargas s/ remun.', 'IG_OCARGAS_REM')];
  const ded = (leg, cony, hijos, pago = '2026-11-28', otras = 0) => [fila(leg, pago, 'IG_CONY_REM', cony), fila(leg, pago, 'IG_HIJOS_REM', hijos), fila(leg, pago, 'SUELDO', 100),
    ...(otras ? [fila(leg, pago, 'IG_OCARGAS_REM', otras)] : [])];
  const famM4 = (leg, par, desde, hasta, pct, extra = {}) => ({ CUIL: cuil(Number(leg)), ID_EMPLEADO: String(leg), ANIO: '2026', FEC_PROCESO: '2026-11-10 00:00:00',
    FEC_ULT_PRES: '2026-11-05 00:00:00', ID_EMPRESA: 'A', PARENTESCO: par, MES_DESDE: `${desde}.00`, MES_HASTA: `${hasta}.00`, PORCENTAJE: String(pct), ...extra });
  const nac = (f) => ({ FEC_NAC: `${f} 00:00:00` });
  const HIJO_NOV = 2414706.87, CONY_NOV = 4788200.27;
  const medioDesdeJunio = Math.round((HIJO_NOV - 1019526.45) * 50) / 100;
  const LEGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const tablas = {
    conceptos, empleados: empleados(LEGS),
    fases_alta: [{ ID_EMPLEADO: '7', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-11-15 00:00:00' }],
    acumulado_largo: [
      // dos pagos en el mes: la deducción es acumulada del año, se toma el último pago (no la suma)
      ...ded('1', 4000000, 0, '2026-11-10'), ...ded('1', CONY_NOV, 0),
      ...ded('2', 0, medioDesdeJunio + 4829413.73),
      ...ded('3', 0, HIJO_NOV - 5000),
      ...ded('4', 0, HIJO_NOV), ...ded('5', 0, 0),
      ...ded('6', 0, 500),
      ...ded('7', 5669323.06, 0),
      ...ded('8', 0, HIJO_NOV), ...ded('9', 0, HIJO_NOV), ...ded('10', 0, HIJO_NOV),
      ...ded('11', 0, 2652961.9),
      ...ded('12', 0, 2 * HIJO_NOV),
      ...ded('13', 0, HIJO_NOV - 100, '2026-11-28', 100),
      fila('14', '2026-11-28', 'SUELDO', 100),
    ],
    rl_fechas: [...LEGS.filter(l => l !== 11).map(l => fecha(String(l), '2026-11-28', 'FECHA_PAGO_IG_ST', '2026-11-28 00:00:00')),
      fecha('11', '2026-11-28', 'FECHA_PAGO_IG_ST', '2026-12-05 00:00:00'),
      fecha('7', '2026-11-28', 'FECHA_BAJA', '2026-11-15 00:00:00')],
    siradig_familiares: [
      famM4(1, 'C', 1, 12, 100),
      famM4(2, 'H', 6, 12, 50, nac('2015-03-02')), famM4(2, 'HI', 1, 12, 100, nac('2010-01-01')),
      famM4(3, 'H', 1, 12, 100),
      famM4(4, 'H', 1, 12, 100, nac('2014-04-04')),   // el hijo de 18 a 24 (103) declarado no quedó importado
      famM4(7, 'C', 1, 12, 100),
      famM4(8, '3', 1, 12, 100),                    // quedó el número de ARCA en vez de la letra
      famM4(9, 'H', 1, 10, 100),                    // otros meses que en el XML
      famM4(10, 'H', 1, 12, 100), famM4(10, 'C', 1, 12, 100),   // una carga de más en Meta4
      famM4(11, 'H', 1, 12, 100),
      // dos hijos con lo mismo declarado salvo los meses, en otro orden: se emparejan por la fecha de nacimiento
      famM4(12, 'H', 1, 12, 100, nac('2012-02-02')), famM4(12, 'H', 1, 11, 100, nac('2011-01-01')),
      famM4(13, 'H', 1, 12, 100),
    ],
  };
  const zip = zipF572([
    f572(1, { cargas: [{ par: 1 }] }),
    f572(2, { cargas: [{ par: 31, nac: '2010-01-01' }, { par: 3, desde: 6, hasta: 12, pct: 50, nac: '2015-03-02' }] }),
    f572(3, { cargas: [{ par: 3 }] }),
    f572(4, { cargas: [{ par: 3, nac: '2014-04-04' }, { par: 103, nac: '2005-05-05' }] }),
    f572(5, { cargas: [{ par: 77 }] }),
    f572(7, { cargas: [{ par: 51 }] }),
    f572(8, { cargas: [{ par: 3 }] }), f572(9, { cargas: [{ par: 3 }] }), f572(10, { cargas: [{ par: 30 }] }), f572(11, { cargas: [{ par: 3 }] }),
    f572(12, { cargas: [{ par: 3, hasta: 11, nac: '2011-01-01' }, { par: 3, nac: '2012-02-02' }] }),
    f572(13, { cargas: [{ par: 3 }] }),
    f572(14, { cargas: [{ par: 1 }] }),
  ]);
  const r = correrConZip(runM4pCargasFamilia, tablas, [zip]);
  const f = porLegajo(r);
  assert('14: corre', !r.error, r.error);
  const conRoto = correrConZip(runM4pCargasFamilia, tablas, [zip, { nombre: 'roto.zip', bytes: new Uint8Array([1, 2, 3, 4]) }]);
  assert('14: el total de lo que corresponde dice si no se pudo leer un F.572 (D-226)', r.totalSin === '' && conRoto.totalSin === 'sin 1 archivo del F.572', conRoto.totalSin);
  assert('14: cónyuge todo el año = acumulado de la tabla de ARCA al mes fiscal, contra el último pago del mes (no la suma)',
    f['1'].espC === CONY_NOV && f['1'].compC === CONY_NOV && !f['1'].alerta && f['1'].mesTope === 11, f['1']);
  assert('14: hijo al 50 % desde junio más hijo incapacitado, emparejados por fecha de nacimiento aunque vengan en otro orden',
    cerca(f['2'].espH, medioDesdeJunio + 4829413.73) && !f['2'].alerta && f['2'].familiares === 2 && f['2'].enMeta4 === 2, f['2']);
  assert('14: lo computado distinto de lo que corresponde se marca, con la diferencia', f['3'].alerta && cerca(f['3'].difH, -5000) && f['3'].obs.includes('Deducción por hijos'), f['3']);
  assert('14: el 103 (hijo de 18 a 24) no es carga: no suma importe', cerca(f['4'].espH, HIJO_NOV) && f['4'].espC === 0 && cerca(f['4'].difH, 0), f['4']);
  assert('14: el 103 declarado y no importado en Meta4 se marca como carga no importada (Guille, 06/12/2026: es un error)',
    f['4'].alerta && !f['4'].sinComparar && f['4'].obs.includes('Carga no importada') && f['4'].obs.includes('parentesco 103'), f['4']);
  assert('14: parentesco desconocido: no se calcula el importe (no es cero) y se marca', f['5'].alerta && f['5'].espH === null && f['5'].obs.includes('parentesco desconocido (77)'), f['5']);
  assert('14: deducción computada y el empleado no está en el ZIP: se marca', f['6'].alerta && f['6'].familiares === null && f['6'].obs.includes('no está en ningún ZIP'), f['6']);
  assert('14: liquidación final (la baja cae en el mes fiscal): tabla anual; la unión convivencial es cónyuge', f['7'].final && f['7'].espC === 5669323.06 && !f['7'].alerta, f['7']);
  assert('14: la carga quedó en Meta4 con el número de ARCA y no con la letra: se marca aunque el resto coincida',
    f['8'].alerta && f['8'].obs.includes('Quedó el número de ARCA, no la letra') && cerca(f['8'].difH, 0), f['8']);
  assert('14: una carga con otros meses que los declarados: carga distinta', f['9'].alerta && f['9'].obs.includes('Carga distinta'), f['9']);
  assert('14: una carga en Meta4 que no está en el XML: de más (el hijastro, 30, es hijo)', f['10'].alerta && f['10'].obs.includes('Carga en Meta4 que no está en el XML') && !f['10'].obs.includes('Carga distinta'), f['10']);
  assert('14: los meses van hasta el mes de la fecha de pago de Ganancias, no el del pago', f['11'].mesTope === 12 && f['11'].espH === 2652961.9 && !f['11'].alerta, f['11']);
  assert('14: dos hijos que difieren sólo en los meses se emparejan por la fecha de nacimiento', !f['12'].alerta && cerca(f['12'].espH, 2 * HIJO_NOV), f['12']);
  assert('14: lo computado como "otras cargas" se suma a hijos', !f['13'].alerta && cerca(f['13'].compH, HIJO_NOV), f['13']);
  assert('14: declaró una carga, está activo y no quedó importado: se marca (y lo computado en cero no cierra)',
    f['14'].alerta && f['14'].obs.includes('No quedó importado') && f['14'].obs.includes('(en cero)'), f['14']);
  assert('14: nadie menciona la zona patagónica ni el 1,22', !JSON.stringify(r).toLowerCase().includes('patag') && !JSON.stringify(r).includes('1,22'));
  assert('14: cuenta legajos (14 con cargas de algún lado; 8 para revisar) y cargas declaradas aparte',
    r.conteos.evaluados === 14 && r.conteos.alertas === 8 && r.familiares === 16, [r.conteos, r.familiares]);
  // Meta4 tiene una presentación más nueva que la del ZIP: las cargas no se comparan; se muestra y queda amarillo, sin contar como para revisar.
  const viejo = correrConZip(runM4pCargasFamilia, { ...tablas, empleados: empleados([1]), acumulado_largo: ded('1', CONY_NOV, 0),
    siradig_familiares: [famM4(1, 'C', 6, 12, 100, { FEC_ULT_PRES: '2026-11-20 00:00:00', FEC_PROCESO: '2026-11-21 00:00:00' })] }, [zip]);
  const conLoNuevo = (cony, fam = ['C', 1, 12, 100], pres = '2026-11-20') => correrConZip(runM4pCargasFamilia, { ...tablas, empleados: empleados([1]), acumulado_largo: ded('1', cony, 0),
    siradig_familiares: [famM4(1, ...fam, { FEC_ULT_PRES: `${pres} 00:00:00`, FEC_PROCESO: '2026-11-21 00:00:00' })] }, [zip]).filas.find(x => x.legajo === '1');
  assert('14: otra presentación con las mismas cargas se compara igual: si coincide no se marca y si no, sí', !conLoNuevo(CONY_NOV)?.alerta && conLoNuevo(0).alerta && !conLoNuevo(0).sinComparar && conLoNuevo(0).obs.includes('corresponde'), [conLoNuevo(CONY_NOV), conLoNuevo(0)]);
  const conNumero = conLoNuevo(0, ['1', 1, 12, 100]);
  assert('14: la misma carga importada con el número de ARCA: se marca por las dos cosas', conNumero.alerta && !conNumero.sinComparar && conNumero.obs.includes('corresponde') && conNumero.obs.includes('Quedó el número de ARCA'), conNumero);
  const lasDos = correrConZip(runM4pCargasFamilia, { ...tablas, empleados: empleados([1]), acumulado_largo: ded('1', 0, 0), siradig_familiares: [['1', 1, 12, 100], ['H', 1, 12, 100]].map(f => famM4(1, ...f, { FEC_ULT_PRES: '2026-11-20 00:00:00', FEC_PROCESO: '2026-11-21 00:00:00' })) }, [zip]).filas.find(x => x.legajo === '1');
  assert('14: el número de ARCA se marca aunque además haya otras cargas', lasDos.alerta && !lasDos.sinComparar && lasDos.obs.includes('Quedó el número de ARCA'), lasDos);
  assert('14: con otras cargas, el importe no se compara contra el ZIP viejo', conLoNuevo(1, ['C', 6, 12, 100]).sinComparar && !conLoNuevo(1, ['C', 6, 12, 100]).obs.includes('corresponde'), conLoNuevo(1, ['C', 6, 12, 100]));
  assert('14: si esa presentación es posterior al pago, el importe sí se compara', conLoNuevo(1, ['C', 6, 12, 100], '2026-11-30').obs.includes('corresponde'), conLoNuevo(1, ['C', 6, 12, 100], '2026-11-30'));
  const fv = viejo.filas.find(x => x.legajo === '1');
  assert('14: sólo "sin comparar" se muestra pero no cuenta como para revisar y deja el control en amarillo (Guille, 06/12/2026)',
    fv && fv.sinComparar && fv.alerta && fv.obs.includes('Sin comparar') && viejo.conteos.alertas === 0 && viejo.conteos.sinComparar === 1
    && viejo.sinControlar === true && summarizeM4pCargasFamilia(viejo).semaforoFloor === 'warn', [viejo.conteos, fv]);
  const s = summarizeM4pCargasFamilia(r);
  assert('14: resumen en legajos; quien no se pudo calcular impide el verde', s.unit === 'legajo' && s.unitsTotal === 14 && s.unitsWithDiff === 8 && !!s.resumen, s);
  assert('14: con todo, listo', estadoConZip('m4p_cargas_familia', tablas, [zip]).estado === 'listo', estadoConZip('m4p_cargas_familia', tablas, [zip]));
  assert('14: sin el ZIP del F.572 queda en "necesita un dato"', estadoConZip('m4p_cargas_familia', tablas, []).estado === 'necesita_dato');

  // Sin rl_fechas: meses hasta el mes del pago, y se avisa.
  const sinFechas = { ...tablas }; delete sinFechas.rl_fechas;
  const r2 = correrConZip(runM4pCargasFamilia, sinFechas, [zip]);
  const enDos = [['S1', '2026-11-18'], ['S2', '2026-11-28']].map(([sociedad, dia]) => fila('1', dia, 'SUELDO', 100, { sociedad }));
  const dudoso = correrConZip(runM4pCargasFamilia, { ...tablas, acumulado_largo: [...tablas.acumulado_largo, ...enDos] }, [zip]);
  assert('14: el mismo legajo en dos sociedades se avisa y no cambia la cuenta',
    !r.variasSociedades && dudoso.variasSociedades?.[0]?.legajo === '1' && dudoso.conteos.alertas === r.conteos.alertas
    && summarizeM4pCargasFamilia(dudoso).insights.some(i => i.label.includes('S1 y S2')), dudoso.error || dudoso.variasSociedades);
  const e2 = estadoConZip('m4p_cargas_familia', sinFechas, [zip]);
  assert('14: sin las fechas del acumulado cuenta hasta el mes del pago (y quien cobra con fecha de Ganancias de diciembre sale marcado)',
    porLegajo(r2)['11'].mesTope === 11 && porLegajo(r2)['11'].alerta, porLegajo(r2)['11']);
  assert('14: y lo avisa antes de correr y en el resultado',
    e2.estado === 'listo_con_menos' && e2.sinMirar.some(x => x.includes('fecha de pago de Ganancias')) && r2.sinMirar?.length >= 1
    && r2.notas.some(n => n.includes('sin fecha de pago de Ganancias')), [e2, r2.notas]);
  assert('14: sin rl_fechas la liquidación final se reconoce por la baja del mes', porLegajo(r2)['7'].final, porLegajo(r2)['7']);

  // Meta4 con una presentación más nueva que el ZIP: las cargas quedan sin comparar.
  const masNueva = { ...tablas, siradig_familiares: [famM4(1, 'C', 1, 6, 100, { FEC_ULT_PRES: '2026-11-19 00:00:00', FEC_PROCESO: '2026-11-25 00:00:00' })] };
  const r3 = porLegajo(correrConZip(runM4pCargasFamilia, masNueva, [zip]))['1'];
  assert('14: si Meta4 tiene una presentación más nueva que el ZIP, las cargas no se comparan y se marca', r3.alerta && r3.obs.includes('Sin comparar') && !r3.obs.includes('Carga distinta'), r3);

  // OTR-5: el hijo de 18 a 24 (103) importado como 103 con los mismos datos no es una carga distinta.
  {
    const corre103 = (fam, cargas) => porLegajo(correrConZip(runM4pCargasFamilia, { ...tablas, empleados: empleados([4]), acumulado_largo: ded('4', 0, HIJO_NOV), siradig_familiares: fam }, [zipF572([f572(4, { cargas })])]))['4'];
    const con = corre103([famM4(4, 'H', 1, 12, 100, { FEC_NAC: '2014-04-04' }), famM4(4, '103', 1, 12, 100, { FEC_NAC: '2005-05-05' })], [{ par: 3, nac: '2014-04-04' }, { par: 103, nac: '2005-05-05' }]);
    assert('14: el 103 importado como 103, con los mismos datos, es un aviso y no una carga distinta', !con.alerta && con.aviso && con.obs.includes('18 a 24') && con.obs.includes('No se pudo confirmar'), con);
    const sin = corre103([famM4(4, 'H', 1, 12, 100), famM4(4, '103', 1, 12, 100)], [{ par: 3 }, { par: 103 }]);
    assert('14: sin fecha de nacimiento tampoco sale "no importada" y "de más"', !sin.alerta && sin.aviso, sin);
    const otros = corre103([famM4(4, 'H', 1, 12, 100), famM4(4, '103', 1, 6, 100)], [{ par: 3 }, { par: 103 }]);
    assert('14: el 103 con otros meses que los declarados sigue siendo una carga distinta', otros.alerta && otros.obs.includes('Carga distinta'), otros);
  }

  // Con el documento del familiar en el paquete (CUIL_F) se empareja por él.
  const conDoc = { ...tablas, siradig_familiares: [famM4(12, 'H', 1, 12, 100, { CUIL_F: cuil(602) }), famM4(12, 'H', 1, 11, 100, { CUIL_F: cuil(601) })] };
  const zipDoc = zipF572([f572(12, { cargas: [{ par: 3, hasta: 11, doc: cuil(601) }, { par: 3, doc: cuil(602) }] })]);
  assert('14: si el paquete trae el documento del familiar, se empareja por él', !porLegajo(correrConZip(runM4pCargasFamilia, conDoc, [zipDoc]))['12'].alerta);

  // Año sin tabla de ARCA: el importe no se calcula y se dice.
  const t2031 = { conceptos, empleados: empleados([1]), acumulado_largo: ded('1', 100, 0, '2031-03-28'),
    siradig_familiares: [{ ...famM4(1, 'C', 1, 12, 100), ANIO: '2031', FEC_ULT_PRES: '2031-03-05 00:00:00', FEC_PROCESO: '2031-03-10 00:00:00' }] };
  const r4 = correrConZip(runM4pCargasFamilia, t2031, [zipF572([f572(1, { anio: 2031, fecha: '2031-03-05', cargas: [{ par: 1 }] })], { bajada: '2031-03-20' })], { period: '2031-03' });
  assert('14: año sin tabla de ARCA: no calcula el importe, lo dice y no sale verde',
    r4.filas[0].espC === null && r4.filas[0].alerta && r4.notas.some(n => n.includes('[FALTA: tabla ARCA del año 2031]')) && semaforoTierOf(summarizeM4pCargasFamilia(r4)) !== 'ok', [r4.filas, r4.notas]);

  const nadie = correrConZip(runM4pCargasFamilia, { conceptos, empleados: empleados([1]), siradig_familiares: [], acumulado_largo: ded('1', 0, 0) }, [zipF572([f572(1)])]);
  assert('14: nadie declaró cargas ni tiene deducción: no hay nada que medir', !!nadie.sinDato && semaforoTierOf(summarizeM4pCargasFamilia(nadie)) === 'warn', nadie);
  const sinConcepto = correrConZip(runM4pCargasFamilia, { ...tablas, conceptos: conceptos.filter(c => !['5057', '5056'].includes(c.ID_CONCEPTO)) }, [zip]);
  assert('14: sin el concepto de la deducción por hijos no corre', /5057/.test(sinConcepto.error || ''), sinConcepto);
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
  assert('19: cuenta parámetros por sociedad, no legajos: el aviso de dos sociedades no le toca',
    !correr(runM4pParametrosVigencia, { ...tablas, acumulado_largo: [...tablas.acumulado_largo, fila('1', '2026-11-28', 'SUELDO', 1, { sociedad: 'S2' })] }).variasSociedades);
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
  const conFuturo = correr(runM4pParametrosVigencia, { ...tablas, val_sociedad: [...VAL_PAR, vs(710, 'Recién en diciembre', '2026-12-01', '2026-12-31', 1), vs(711, 'Vuelve en diciembre', '2020-01-01', '2020-12-31', 1), vs(711, 'Vuelve en diciembre', '2026-12-01', '', 1)] });
  const dejaron = conFuturo.notas.find(n => n.includes('se dejaron de cargar')) || '';
  assert('19: el que empieza después del mes no dice que se dejó de cargar',
    dejaron.includes('708') && !dejaron.includes('710') && !dejaron.includes('711') && conFuturo.conteos.evaluados === r.conteos.evaluados
    && conFuturo.notas.some(n => n.includes('empieza después del mes') && n.includes('710 (desde el 2026-12-01)') && n.includes('711 (desde el 2026-12-01; antes, hasta el 2020-12-31)')), conFuturo.notas);
  const cortado = (tabla) => runM4pParametrosVigencia([], [], { paquete: armarPaquete(tablas, {}), period: '2026-11', carga: { tablas, cortadas: { [tabla]: 'la última fila está incompleta' } } });
  assert('19: con el acumulado o una tabla opcional cortada no corre, y dice cuál', ['acumulado_largo', 'hist_empresas', 'hist_empresas_base'].every(t => cortado(t).error?.includes(`la tabla ${t} llegó cortada`)), cortado('acumulado_largo').error);
  assert('19: una tabla cortada que no usa no lo frena', !cortado('datos_pago').error);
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
  assert('19: val_empresa sin la sociedad de cada fila, con una sola sociedad con legajos: el hueco cargado por empresa es un aviso y no cuenta',
    r.filas.length === 1 && r.filas[0].aviso && !r.filas[0].alerta && r.filas[0].caso === 'Cargado por empresa' && r.conteos.alertas === 0
    && r.notas.some(n => n.includes('no trae la sociedad') && n.includes('1 fila')) && r.notas.some(n => n.includes('cargados por empresa') && n.includes('710'))
    && estado('m4p_parametros_vigencia', sinSoc).sinMirar.some(x => x.includes('por empresa')), [r.filas, r.notas]);
  const marca = (val_empresa, extra = {}) => correr(runM4pParametrosVigencia, { ...base, ...extra, val_empresa }).filas.some(x => x.alerta && x.concepto === '710');
  assert('19: si lo cargado por empresa es de otra empresa, no llega a la paga o no tiene valor, se sigue marcando',
    marca([ve({ ID_EMPRESA: 'B' })]) && marca([ve({ FEC_INICIO: '2026-11-01 00:00:00' })]) && marca([ve({ VALOR: '' })]));
  assert('19: con legajos en dos empresas y el valor cargado en una sola, se sigue marcando',
    marca([ve()], { hist_empresas: [...HIST, { ...HIST[0], ID_EMPLEADO: '2', ID_EMPRESA: 'B' }], acumulado_largo: [...PAGAS, ...PAGAS.map(x => ({ ...x, legajo: '2' }))] }));
  const deB = (fin) => ({ hist_empresas: [...HIST, { ...HIST[0], ID_EMPLEADO: '2', ID_EMPRESA: 'B', FEC_FIN: fin }], acumulado_largo: [...PAGAS, fila('2', '2026-10-28', 'JUB_TOT', 1000)] });
  assert('19: el que cobró en el tramo desde otra empresa sin el valor cargado cuenta aunque ya no esté en el mes; y el que no tiene empresa, también',
    marca([ve()], deB('2026-10-31 00:00:00')) && marca([ve()], { acumulado_largo: [...PAGAS, fila('2', '2026-10-28', 'JUB_TOT', 1000)] }));
  assert('19: al que se le paga unos días antes de su fecha de alta le vale la empresa en que entra',
    !marca([ve()], { hist_empresas: [...HIST, { ...HIST[0], ID_EMPLEADO: '2', FEC_INICIO: '2026-10-29 00:00:00' }], acumulado_largo: [...PAGAS, fila('2', '2026-10-28', 'JUB_TOT', 1000)] }));
  assert('19: la fila de empresa que venció, la de otro concepto y la que tiene dos valores para la misma fecha no cubren el hueco',
    marca([ve({ FEC_FIN: '2026-10-31 00:00:00' })]) && marca([ve({ ID_CONCEPTO: '711' })]) && marca([ve(), ve({ VALOR: '9' })]));
  assert('19: si esa empresa también está en otra sociedad, no se sabe de cuál es el valor: se sigue marcando',
    marca([ve()], { hist_empresas: [...HIST, { ...HIST[0], ID_SOCIEDAD: 'S2', ID_EMPLEADO: '7' }] }));
  const enDosSociedades = { hist_empresas: [...HIST, { ...HIST[0], ID_SOCIEDAD: 'S2', ID_EMPLEADO: '2' }], acumulado_largo: [...PAGAS, ...PAGAS.map(x => ({ ...x, legajo: '2', sociedad: 'S2' }))] };
  assert('19: con dos sociedades con legajos no se sabe de cuál es: no se usa, lo dice y no adivina',
    marca([ve()], enDosSociedades) && correr(runM4pParametrosVigencia, { ...base, ...enDosSociedades, val_empresa: [ve()] }).notas.some(n => n.includes('no se miraron')));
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

// ── Lo que quedaba en verde o se comparaba contra la fila equivocada ─────────

{
  // 03: los días del semestre en dos pagas. Iguales: Meta4 los repitió y valen una vez. Distintos: se suman, y si pasan de 180 se avisa.
  const dosPagas = (impo, dias) => correr(runM4pAportesSac, { conceptos: CONC_SAC, val_sociedad: TOPE, acumulado_largo: [
    ...sac('1', 900000, dias[0], impo - 50000, '2026-06-18'), ...sac('1', 100000, dias[1], 50000, '2026-06-28')] }, { period: '2026-06' });
  const conTope = dosPagas(500000, [180, 180]), sinTope = dosPagas(1000000, [180, 180]);
  assert('03: 180 días repetidos en dos pagas son 180 y no 360: con el tope bien aplicado queda verde, y dice que los contó una vez',
    conTope.filas[0].dias === 180 && conTope.filas[0].baseEsp === 500000 && !conTope.filas[0].alerta && !conTope.fueraDeLegajo
    && /igual en 2 pagas del mes: se cuenta una vez/.test(conTope.filas[0].fuente) && semaforoTierOf(summarizeM4pAportesSac(conTope)) === 'ok', conTope.filas);
  assert('03: y si Meta4 no aplicó el tope, ahora se marca (con 360 días no se veía)',
    sinTope.filas[0].alerta && sinTope.filas[0].sugerencia === 'real' && sinTope.filas[0].dif === 500000, sinTope.filas);
  // Una baja con la final en dos pagas: las unidades de egreso vienen enteras en las dos.
  const final = correr(runM4pAportesSac, { conceptos: CONC_SAC, val_sociedad: TOPE, acumulado_largo: [
    ...sac('1', 600000, null, 250000, '2026-06-18'), fila('1', '2026-06-18', 'U_SAC_EGR_1', '0.5000'), fila('1', '2026-06-28', 'U_SAC_EGR_1', '0.5000'),
    ...sac('2', 100000, 180, 100000, '2026-06-18')] }, { period: '2026-06' });
  assert('03: liquidación final en dos pagas: 90 días y no 180', final.filas[0].dias === 90 && final.filas[0].baseEsp === 250000 && !final.filas[0].alerta, final.filas);
  const unidades = (...us) => correr(runM4pAportesSac, { conceptos: CONC_SAC, val_sociedad: TOPE, acumulado_largo: [
    ...sac('1', 600000, null, 500000, '2026-06-18'), ...us.map(([dia, u]) => fila('1', `2026-06-${dia}`, 'U_SAC_EGR_1', u)), ...sac('2', 100000, 180, 100000, '2026-06-18')] },
  { period: '2026-06' }).filas[0];
  assert('03: unidades distintas que pasan de un semestre: 180 días y avisa', unidades(['18', '0.6000'], ['28', '0.7000']).dias === 180
    && /A confirmar: los días del semestre vienen en 2 pagas del mes y suman 234/.test(unidades(['18', '0.6000'], ['28', '0.7000']).obs));
  const distintos = dosPagas(1000000, [150, 100]);
  assert('03: valores distintos que suman más de 180: avisa "a confirmar" y no queda verde',
    distintos.filas[0].dias === 250 && distintos.filas[0].diasRepetidos && /A confirmar: los días del semestre vienen en 2 pagas del mes y suman 250/.test(distintos.filas[0].obs)
    && semaforoTierOf(summarizeM4pAportesSac(distintos)) !== 'ok', distintos.filas);
  const repartidos = dosPagas(1000000, [100, 80]);
  assert('03: dos pagas con 100 y 80 días (180 en total) es lo normal: sin aviso', !repartidos.filas[0].diasRepetidos && !repartidos.fueraDeLegajo, repartidos.filas);
}
{
  // 03 (D-179): de dónde salen los días, lo ya tomado en el semestre y el SAC que viene sin días.
  // El legajo '2' está para que el acumulado traiga la columna de días y pagas desde julio de 2025; lo que se mira es el '1'.
  const TOPES = [vs(606, 'Tope de aportes', '2025-07-01', '2025-12-31', 900000), ...TOPE];
  const alta = (leg, desde, hasta = '') => ({ ID_EMPLEADO: leg, FEC_ALTA_EMPLEADO: `${desde} 00:00:00`, FEC_BAJA: hasta ? `${hasta} 00:00:00` : '' });
  const conFases = (fases, period, ...filas) => correr(runM4pAportesSac, { conceptos: CONC_SAC, val_sociedad: TOPES, fases_alta: fases,
    acumulado_largo: [fila('2', '2025-07-28', 'SUELDO', 100), ...sac('2', 1000, 180, 1000, `${period}-28`), fila('2', `${period}-28`, 'DIAS_SAC_2', 180), ...filas.flat()] }, { period });
  const mes = (period, ...filas) => conFases([alta('1', '2020-01-01')], period, ...filas);
  /** SAC de un mes imputado a otro: total y base. */
  const ajuste = (leg, pago, imput, total, impo) => [fila(leg, pago, 'TOT_SAC', total, { imput }), fila(leg, pago, 'SAC_IMPO', impo, { imput })];
  const una = (r) => porLegajo(r)['1'];

  const final = una(mes('2026-04', sac('1', 400000, 1, 250000, '2026-04-10'), fila('1', '2026-04-10', 'U_SAC_EGR_1', '0.5000')));
  assert('03: en la final con la columna de días en 1 valen las unidades de egreso (90 días), que es lo que usa Meta4',
    final.dias === 90 && final.baseEsp === 250000 && !final.alerta, final);
  const finalMal = una(mes('2026-04', sac('1', 400000, 1, 400000, '2026-04-10'), fila('1', '2026-04-10', 'U_SAC_EGR_1', '0.5000')));
  assert('03: …y si Meta4 no topeó esa final, se marca', finalMal.alerta && finalMal.sugerencia === 'real' && finalMal.dif === 150000, finalMal);
  // Semestre de 181 días: 31 días son 0,1713 del semestre, 30,83 de 180.
  const u181 = una(mes('2026-01', sac('1', 400000, null, 85650, '2026-01-31'), fila('1', '2026-01-31', 'U_SAC_EGR_1', '0.1713')));
  assert('03: unidades de un semestre de 181 días: la base sale de las unidades sin redondear a días enteros', !u181.alerta && u181.baseEsp === 85650, u181);
  const u181Mal = una(mes('2026-01', sac('1', 400000, null, 87000, '2026-01-31'), fila('1', '2026-01-31', 'U_SAC_EGR_1', '0.1713')));
  assert('03: …y una base que no sale ni de los días ni de las unidades se marca', u181Mal.alerta && u181Mal.sugerencia === 'real', u181Mal);

  const conAnticipo = (impo) => una(mes('2026-06', ajuste('1', '2026-04-15', '2026-04-15', 200000, 200000), sac('1', 600000, 180, impo)));
  assert('03: el SAC ya tomado antes en el semestre se descuenta del tope (200.000 en abril: en junio entran 300.000)',
    conAnticipo(300000).baseEsp === 300000 && !conAnticipo(300000).alerta, conAnticipo(300000));
  assert('03: …y si en junio Meta4 toma otra vez el tope entero, se marca y dice lo que ya estaba tomado',
    conAnticipo(500000).alerta && conAnticipo(500000).dif === 200000 && /Ya se habían tomado 200\.000,00 en el semestre/.test(conAnticipo(500000).obs), conAnticipo(500000));
  const deOtro = (impo) => una(mes('2026-06', ajuste('1', '2026-01-31', '2025-12-31', 80000, 80000), sac('1', 600000, 180, impo)));
  assert('03: un ajuste de diciembre pagado en enero no gasta el tope de enero a junio: si Meta4 lo descuenta, sale para revisar con la explicación y sin decir que es real',
    !deOtro(500000).alerta && deOtro(420000).alerta && deOtro(420000).sugerencia === null && /80\.000,00 de un ajuste de 2025-12 pagado en este semestre/.test(deOtro(420000).obs), deOtro(420000));
  assert('03: …y una diferencia que ese ajuste no explica sigue siendo real', deOtro(300000).sugerencia === 'real' && !/ajuste de/.test(deOtro(300000).obs), deOtro(300000));

  const quincena = una(mes('2026-04', ajuste('1', '2026-04-15', '2026-04-15', 50000, 50000)));
  assert('03: SAC pagado con la quincena, sin días y tomado entero: si no llega al tope de los días corridos es un aviso, no una diferencia', !quincena.alerta && quincena.aviso && quincena.baseEsp === 50000
    && /no llega al tope de 291\.666,67 de los 105 días corridos/.test(quincena.obs), quincena);
  assert('03: …y el control queda en amarillo, no en verde', semaforoTierOf(summarizeM4pAportesSac(mes('2026-04', ajuste('1', '2026-04-15', '2026-04-15', 50000, 50000)))) === 'warn');
  const quincenaPasa = una(mes('2026-04', ajuste('1', '2026-02-15', '2026-02-15', 250000, 250000), ajuste('1', '2026-04-15', '2026-04-15', 50000, 50000)));
  assert('03: …pero si con lo ya tomado pasa el tope, sale con la cuenta', quincenaPasa.alerta && quincenaPasa.baseEsp === null
    && /con 250\.000,00 ya tomado en ese semestre pasa el tope de 291\.666,67 \(105 días\)/.test(quincenaPasa.obs), quincenaPasa);
  const viejo = (total, yaTomado) => una(mes('2026-01', ajuste('1', '2025-12-18', '2025-12-18', yaTomado, yaTomado), ajuste('1', '2026-01-31', '2025-12-31', total, total)));
  assert('03: un ajuste del semestre anterior se mira contra el tope de ese semestre, y si lo pasa pregunta el criterio',
    !viejo(300000, 100000).alerta && viejo(300000, 200000).alerta && /con 200\.000,00 ya tomado en ese semestre pasa el tope de 450\.000,00 \(180 días\)\. Confirmar si el ajuste de un semestre anterior/.test(viejo(300000, 200000).obs), viejo(300000, 200000));
  const noEntero = una(mes('2026-04', ajuste('1', '2026-04-15', '2026-04-15', 50000, 30000)));
  assert('03: sin días y con una base que no es el SAC entero, se sigue marcando', noEntero.alerta && noEntero.obs.includes('sin días'), noEntero);
  assert('03: el SAC de junio sin días se sigue marcando aunque entre en el tope', una(mes('2026-06', sac('1', 50000, null, 50000))).alerta);
  assert('03: …y también el pagado en junio e imputado a mayo, y el de junio pagado en julio sin nada tomado antes',
    una(mes('2026-06', ajuste('1', '2026-06-05', '2026-05-31', 50000, 50000))).alerta && una(mes('2026-07', ajuste('1', '2026-07-02', '2026-06-30', 50000, 50000))).alerta);

  // Los días que hubo terminan en la baja, y sin la fecha de alta no se pueden saber.
  const abril = ajuste('1', '2026-04-15', '2026-04-15', 250000, 250000);
  assert('03: sin días y entero, con baja el 20/01: el tope es el de esos 20 días y no el de los 105 hasta la paga',
    !una(mes('2026-04', abril)).alerta && una(conFases([alta('1', '2020-01-01', '2026-01-20')], '2026-04', abril)).alerta, una(conFases([alta('1', '2020-01-01', '2026-01-20')], '2026-04', abril)));
  assert('03: …con alta el 01/04 el tope es el de 15 días, y sin la fecha de alta se revisa',
    una(conFases([alta('1', '2026-04-01')], '2026-04', abril)).alerta && una(conFases([], '2026-04', abril)).alerta);

  // Días que se contradicen: que la base de Meta4 salga de uno no prueba que sea el bueno.
  const conDias = (cols, impo) => conFases([alta('1', '2020-01-01')], '2026-06', sac('1', 600000, null, impo), ...cols.map(([c, v]) => [fila('1', '2026-06-28', c, v)]));
  const choca = conDias([['DIAS_SAC_1', 60], ['U_SAC_EGR_1', '1.0000']], 500000);
  assert('03: columna de 60 días y unidades de un semestre entero: no es diferencia pero avisa y el control no queda verde',
    !una(choca).alerta && una(choca).aviso && /también trae 60 \(columna DIAS_SAC_1\)/.test(una(choca).obs) && semaforoTierOf(summarizeM4pAportesSac(choca)) === 'warn', una(choca));
  const deEgreso = conDias([['U_SAC_EGR_1', '0.6444'], ['DIAS_SAC_EGR_1', 30]], 322222.22);
  assert('03: con las unidades, los días de egreso (30) no son una contradicción: Meta4 no los usa', !una(deEgreso).alerta && !una(deEgreso).aviso, una(deEgreso));
  const con1 = conDias([['DIAS_SAC_1', 1], ['U_SAC_EGR_1', '0.5000']], 2777.78);
  assert('03: si Meta4 topeó con la columna en 1 y las unidades dicen 90 días, avisa', !una(con1).alerta && una(con1).aviso && /también trae 90/.test(una(con1).obs), una(con1));
  const otroSem = conDias([['DIAS_SAC_1', 60], ['DIAS_SAC_2', 180]], 500000);
  assert('03: los días del otro semestre no valen si el propio trae los suyos', una(otroSem).alerta && una(otroSem).sugerencia === 'real', una(otroSem));

  // Lo ya tomado: una devolución no agranda el tope y un reingreso arranca de cero.
  const devolucion = una(mes('2026-06', ajuste('1', '2026-01-31', '2026-01-31', -100000, -100000), sac('1', 700000, 180, 600000)));
  assert('03: una devolución de SAC en el semestre no agranda el tope', devolucion.alerta && devolucion.baseEsp === 500000, devolucion);
  const reingreso = una(conFases([alta('1', '2020-01-01', '2026-02-09'), alta('1', '2026-04-10')], '2026-06', ajuste('1', '2026-02-10', '2026-02-10', 111111.11, 111111.11), sac('1', 600000, 80, 222222.22)));
  assert('03: en un reingreso no se descuenta lo tomado en el ingreso anterior', !reingreso.alerta && reingreso.baseEsp === 222222.22, reingreso);
  const finalTarde = una(conFases([alta('1', '2020-01-01', '2026-02-09'), alta('1', '2026-03-01')], '2026-06', ajuste('1', '2026-03-05', '2026-02-09', 111111.11, 111111.11), sac('1', 600000, 120, 333333.33)));
  assert('03: …tampoco si la final del ingreso anterior se pagó después del reingreso', !finalTarde.alerta && finalTarde.baseEsp === 333333.33, finalTarde);
  const mismoMes = (impo) => una(conFases([alta('1', '2020-01-01', '2026-03-05'), alta('1', '2026-03-20')], '2026-06', ajuste('1', '2026-03-10', '2026-03-05', 100000, 100000), sac('1', 600000, 101, impo)));
  assert('03: …aunque la baja y el reingreso sean del mismo mes', !mismoMes(280555.56).alerta && mismoMes(180555.56).alerta, mismoMes(280555.56));
  const pasado = una(mes('2026-06', ajuste('1', '2026-03-15', '2026-03-15', 600000, 600000), sac('1', 50000, 180, 0)));
  assert('03: si antes ya se había tomado más que el tope del semestre, avisa aunque este mes Meta4 no tome nada', !pasado.alerta && pasado.aviso && /ya se habían tomado 600\.000,00/.test(pasado.obs), pasado);
  const ajusteViejo = una(conFases([alta('1', '2020-01-01', '2026-02-09'), alta('1', '2026-03-01')], '2026-04', ajuste('1', '2026-02-10', '2026-02-10', 111111.11, 111111.11), ajuste('1', '2026-04-15', '2026-02-10', 50000, 50000)));
  assert('03: …y un ajuste sin días del ingreso anterior se revisa: no se mide con los días del nuevo', ajusteViejo.alerta, ajusteViejo);
  const deNov = una(conFases([alta('1', '2020-01-01', '2025-12-31'), alta('1', '2026-01-15')], '2026-01', ajuste('1', '2025-12-18', '2025-12-18', 450000, 450000), ajuste('1', '2026-01-31', '2025-11-30', 100000, 100000)));
  assert('03: …y si es de otro semestre, se le suma lo que el ingreso anterior ya había tomado', deNov.alerta && /con 450\.000,00 ya tomado/.test(deNov.obs), deNov);
  const otraSoc = [fila('1', '2026-03-15', 'TOT_SAC', 190000, { sociedad: 'S2' }), fila('1', '2026-03-15', 'SAC_IMPO', 190000, { sociedad: 'S2' })];
  assert('03: un ajuste sin días de quien cobró en otra sociedad en el semestre se revisa', una(mes('2026-04', otraSoc, ajuste('1', '2026-04-15', '2026-04-15', 50000, 50000))).alerta);
}
{
  // 13: con más de una importación del mismo legajo vale la más nueva, vengan en el orden que vengan.
  const vieja = imp(1, { CUOTMED: 400 }, { proc: '2026-10-10', ult: '2026-10-05' }), nueva = imp(1, { CUOTMED: 1000 });
  const cruzar = (filas) => correrConZip(runM4pSiradig, { empleados: empleados([1]), siradig_deducciones: filas }, [zipF572([f572(1, { ded: [[1, 1000]] })])]);
  for (const [t, filas] of [['la vieja primero', [vieja, nueva]], ['la nueva primero', [nueva, vieja]]]) {
    const r = cruzar(filas);
    assert(`13: dos importaciones, ${t}: se compara contra la de proceso más nuevo, y la nota lo dice`, r.conteos.alertas === 0 && r.conteos.sinComparar === 0 && r.notas.some(n => /más de una importación de deducciones de 2026/.test(n)), r.filas);
  }
  const empate = cruzar([nueva, imp(1, { CUOTMED: 400 })]);
  assert('13: dos importaciones con la misma fecha y distinto importe: "sin comparar", no se elige en silencio',
    empate.filas.some(x => x.sinComparar && /misma fecha/.test(x.obs)) && semaforoTierOf(summarizeM4pSiradig(empate)) !== 'ok', empate.filas);
  assert('13: dos filas idénticas no son un problema', cruzar([nueva, imp(1, { CUOTMED: 1000 })]).conteos.sinComparar === 0);
}
{
  // Lo que se ve al abrir el control: un container mínimo que guarda el HTML que se escribe. La solapa Resumen se dibuja al abrirla.
  const clicks = [];
  class El {
    constructor() { this.h = []; this.children = []; this.rows = []; this.cells = []; this.tHead = { rows: [] }; this.tBodies = [{ rows: [] }]; this.style = {}; this.dataset = {}; this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
    set innerHTML(v) { this.h.push(String(v)); } get innerHTML() { return this.h.join(''); }
    set className(v) { this.h.push(`<${v}>`); } get className() { return ''; }
    set textContent(v) { this.h.push(String(v)); } get textContent() { return ''; }
    appendChild(c) { this.children.push(c); return c; } append(...c) { this.children.push(...c); }
    insertAdjacentHTML(_, v) { this.h.push(v); } insertAdjacentElement(_, c) { this.children.push(c); return c; } replaceWith() {} replaceChildren() {} remove() {}
    setAttribute() {} getAttribute() { return null; } removeAttribute() {} addEventListener(t, fn) { if (t === 'click') clicks.push([this, fn]); } querySelector() { return new El(); } querySelectorAll() { return []; } closest() { return null; } contains() { return false; }
    todo() { return this.h.join('') + this.children.map(c => (c.todo ? c.todo() : '')).join(''); }
  }
  const { renderM4pSiradigResults } = await import('./js/controls/meta4PaqueteFiscal.js');
  const antes = { createElement: globalThis.document.createElement, localStorage: globalThis.localStorage };
  globalThis.document.createElement = () => new El();
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const pintar = (r) => {
    clicks.length = 0;
    const c = new El();
    renderM4pSiradigResults(r, c);
    for (const [el, fn] of clicks.filter(([el]) => /Resumen/.test(el.todo()))) fn({ target: el, preventDefault() {} });
    return c.todo();
  };

  const masNuevo = { ult: '2026-11-22', proc: '2026-11-25' };
  const soloSin = correrConZip(runM4pSiradig, { empleados: empleados([1, 2]), siradig_deducciones: [imp(1, { CUOTMED: 1000 }, masNuevo), imp(2, { CUOTMED: 10 }, masNuevo)] },
    [zipF572([f572(1, { ded: [[1, 5000]] }), f572(2, { ded: [[1, 700]] })])]);
  assert('13: el caso arma dos legajos sin comparar y ninguno para revisar', soloSin.conteos.alertas === 0 && soloSin.conteos.sinComparar === 2, soloSin.conteos);
  const adentro = pintar(soloSin);
  assert('13: adentro, lo que no se pudo comparar se puede elegir en la lista y no hay ningún tilde verde (D-233)',
    !/rb-verdict--ok/.test(adentro) && /No se pudo comprobar/.test(adentro), adentro.slice(0, 600));

  const roto = { nombre: 'roto.zip', bytes: zipF572([f572(1, { anio: 2025 })]).bytes };
  const conRoto = correrConZip(runM4pSiradig, { empleados: empleados([1]), siradig_deducciones: [] }, [roto, { nombre: 'ilegible.zip', bytes: new TextEncoder().encode('no es un zip') }]);
  const vista = pintar(conRoto);
  assert('13: "no hay nada que medir" con un archivo ilegible: cuál no se pudo leer sale como aviso, no plegado en las notas (D-219)',
    !!conRoto.sinDato && /quedó algo sin leer/.test(vista)
      && summarizeM4pSiradig(conRoto).insights.some(i => i.type === 'warning' && /ilegible\.zip/.test(i.label)), [conRoto.sinDato, vista.slice(0, 600)]);
  Object.assign(globalThis.document, { createElement: antes.createElement }); globalThis.localStorage = antes.localStorage;
}

assert(`legajosAlerta: ${corridasRevisadas()} corridas revisadas, ninguna con conteo incoherente`, corridasRevisadas() > 0, corridasRevisadas());

console.log(`\n${ok} ok · ${fail} fallas`);
if (fail > 0) process.exit(1);
