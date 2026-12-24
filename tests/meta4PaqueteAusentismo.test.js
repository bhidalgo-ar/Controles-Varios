// meta4PaqueteAusentismo.test.js — Control 12 del paquete Meta4, mitad base:
// ausentismo cargado contra liquidado (`c12_ausentismo` de
// `correr_entregables_v3.py`). Un caso por regla del script.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteAusentismo.test.js
//
// Datos inventados: legajos 1 a 12, empresas A y B, cantidades e importes redondos.

globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { armarPaquete, summarizeM4pAusentismo } = await import('./js/controls/meta4Paquete.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const {
  calcularAusentismo: _calcularAusentismo, esAusencia, nombreEsAusencia, NECESIDADES_AUSENTISMO, TITULOS_AUSENTISMO, PARAMETROS_AUSENTISMO, COLUMNAS_AUSENTISMO,
  VINCULO_MIN_CASOS, VINCULO_CON, VINCULO_SIN, IMPORTE_MINIMO,
} = await import('./js/controls/meta4PaqueteAusentismo.js');
const { PARAM_DEFS } = await import('./js/controls/meta4Parametros.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

// Cada corrida que arma este test pasa por la regla de `legajosAlerta` (tests/helpers/legajosAlerta.js).
const { legajosAlertaIncoherente, corridasRevisadas } = await import('./tests/helpers/legajosAlerta.js');
const revisar = (r) => {
  const problema = legajosAlertaIncoherente(r);
  if (problema) assert(`legajosAlerta de ${r?.controlId || 'un control'} coincide con sus alertas`, false, problema);
  return r;
};
const calcularAusentismo = (...a) => revisar(_calcularAusentismo(...a));

const fila = (legajo, pago, imput, columna, valor, extra = {}) => ({
  legajo, fec_pago: `${pago} 00:00:00`, fec_imputacion: `${imput} 00:00:00`, columna, valor: String(valor), ...extra,
});
const nov = (legajo, concepto, ini, fin, valor) => ({
  ID_EMPLEADO: legajo, ID_CONCEPTO: concepto,
  FEC_INICIO: ini ? `${ini} 00:00:00` : '', FEC_FIN: fin ? `${fin} 00:00:00` : '', VALOR: valor,
});
const hist = (legs, empresa = 'A') => legs.map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: empresa }));
const correr = (tablas, { period = '2026-11', ...opts } = {}) => calcularAusentismo(armarPaquete(tablas, opts), period, []);
const delLegajo = (r, l) => r.filas.filter(x => x.legajo === l);
const notasDe = (r) => r.notas.join(' | ');

const CONCEPTOS = [
  { ID_CONCEPTO: '1000', NOMBRE_LARGO: 'SUELDO BASICO', N_ACUMULADO: 'IMP_SUELDO' },
  { ID_CONCEPTO: '500', NOMBRE_LARGO: 'DIAS ENFERMEDAD', N_ACUMULADO: 'CNT_ENF' },
  { ID_CONCEPTO: '4110', NOMBRE_LARGO: 'HABER DIAS NO TRABAJADOS', N_ACUMULADO: 'IMP_DNT' },   // importe con que se liquida la 500
  { ID_CONCEPTO: '4115', NOMBRE_LARGO: 'CANTIDAD DIAS DESCONTADOS', N_ACUMULADO: 'CNT_DESC' }, // contador que va siempre con la 500
  { ID_CONCEPTO: '510', NOMBRE_LARGO: 'ENFERMEDAD LARGA DIAS', N_ACUMULADO: 'CNT_ENF_L' },     // se liquida siempre con la 500
  { ID_CONCEPTO: '600', NOMBRE_LARGO: 'FALTA INJUSTIFICADA', N_ACUMULADO: 'CNT_FALTA' },
  { ID_CONCEPTO: '700', NOMBRE_LARGO: 'VACACIONES GOZADAS', N_ACUMULADO: 'CNT_VAC' },
  { ID_CONCEPTO: '800', NOMBRE_LARGO: 'LIC. POR EXAMEN', N_ACUMULADO: 'CNT_EXA' },
  { ID_CONCEPTO: '900', NOMBRE_LARGO: 'PERMISO GREMIAL', N_ACUMULADO: '' },                    // no se guarda en el acumulado
  { ID_CONCEPTO: '950', NOMBRE_LARGO: 'ACCIDENTE DE TRABAJO', N_ACUMULADO: '' },               // se guarda por número de concepto
  { ID_CONCEPTO: '1200', NOMBRE_LARGO: 'HORAS EXTRAS', N_ACUMULADO: 'CNT_HE' },
];
const RL = ['IMP_SUELDO', 'CNT_ENF', 'IMP_DNT', 'CNT_DESC', 'CNT_ENF_L', 'CNT_FALTA', 'CNT_VAC', 'CNT_EXA', 'CNT_HE'].map(columna => ({ tabla: 'RL', columna }));

/** Una paga con la enfermedad (500) liquidada como siempre: días, importe y contador. */
const pagaEnferma = (leg, pago, imput, dias) => [
  fila(leg, pago, imput, 'IMP_SUELDO', 1000), fila(leg, pago, imput, 'CNT_ENF', dias),
  fila(leg, pago, imput, 'IMP_DNT', 30000.5), fila(leg, pago, imput, 'CNT_DESC', dias),
];
const MESES_HISTORIA = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
/** Historia: el legajo 1 tuvo enfermedad todos los meses; el 2 y el 3, sólo sueldo. */
const historia = (meses = MESES_HISTORIA) => meses.flatMap(m => [
  ...pagaEnferma('1', `${m}-28`, `${m}-01`, 2),
  fila('2', `${m}-28`, `${m}-01`, 'IMP_SUELDO', 1000), fila('3', `${m}-28`, `${m}-01`, 'IMP_SUELDO', 1000),
]);
const NOVIEMBRE = [
  // 1: cargó 3 días y se liquidaron 3, con su importe.
  ...pagaEnferma('1', '2026-11-28', '2026-11-01', 3),
  // 2: cargó 2 días y la liquidación no los tomó.
  fila('2', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000),
  // 3 y 4: enfermedad liquidada sin novedad cargada (el 3 tiene un ausentismo de ese tipo en la tabla).
  ...pagaEnferma('3', '2026-11-28', '2026-11-01', 1), ...pagaEnferma('4', '2026-11-28', '2026-11-01', 1),
  // 5: cargó 2, se liquidaron 3, y en la paga falta el importe (está sólo el contador).
  fila('5', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('5', '2026-11-28', '2026-11-01', 'CNT_ENF', 3), fila('5', '2026-11-28', '2026-11-01', 'CNT_DESC', 3),
  // 6: una falta cargada (como '006') y liquidada; la novedad no tiene historia.
  fila('6', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('6', '2026-11-28', '2026-11-01', 'CNT_FALTA', 1),
  // 7: sólo vacaciones, cargadas y liquidadas distinto: no es de este control.
  fila('7', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('7', '2026-11-28', '2026-11-01', 'CNT_VAC', 5),
  // 9: lo del mes se pagó en diciembre (cuenta: imputado al mes); en noviembre cobró un retroactivo de octubre (no cuenta).
  ...pagaEnferma('9', '2026-12-05', '2026-11-01', 1), ...pagaEnferma('9', '2026-11-10', '2026-10-01', 7),
  // 10: la enfermedad en dos pagas imputadas al mes: se suman.
  ...pagaEnferma('10', '2026-11-15', '2026-11-01', 1), ...pagaEnferma('10', '2026-11-28', '2026-11-01', 2),
  // 11: un permiso cargado, que no se guarda en el acumulado.
  fila('11', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000),
  // 12: un accidente guardado por número de concepto (sin columna).
  fila('12', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('12', '2026-11-28', '2026-11-01', '', 4, { id_concepto: '950' }),
];
const NOVEDADES = [
  nov('1', '500', '2026-11-03', '2026-11-05', '3.0000'),
  nov('2', '500', '2026-11-10', '', '2.0000'),                 // sin fecha de fin: entra
  nov('5', '500', '2026-11-01', '2026-11-30', '2.0000'),
  nov('006', '600', '2026-11-01', '2026-11-30', '1.0000'),
  nov('7', '700', '2026-11-01', '2026-11-30', '9.0000'),       // vacaciones: afuera
  nov('8', '500', '2026-11-01', '2026-11-30', '4.0000'),       // legajo sin pagas imputadas al mes
  nov('9', '500', '2026-11-01', '2026-11-30', '1.0000'),
  nov('10', '500', '2026-10-20', '2026-11-02', '1.0000'),      // vigencia que toca el mes: entra
  nov('10', '500', '2026-11-20', '2026-11-21', '2.0000'),      // otra fila de la misma novedad: se suman
  nov('10', '500', '2026-12-01', '2026-12-02', '8.0000'),      // empieza después del mes: no entra
  nov('10', '500', '2026-09-01', '2026-10-31', '8.0000'),      // terminó antes del mes: no entra
  nov('11', '900', '2026-11-01', '2026-11-30', '1.0000'),
  nov('12', '950', '2026-11-01', '2026-11-30', '4.0000'),
  nov('1', '1200', '2026-11-01', '2026-11-30', '10.0000'),     // horas extras: no es ausencia
];
const TABLAS = {
  conceptos: CONCEPTOS, rl_columnas: RL,
  acumulado_largo: [...historia(), ...NOVIEMBRE],
  val_incidencia: NOVEDADES,
  ausentismos: [
    { ID_EMPLEADO: '3', FEC_INICIO: '2026-11-10 00:00:00', FEC_FIN: '2026-11-10 00:00:00', ID_TIPO_AUSENTISMO: 'E1' },
    { ID_EMPLEADO: '4', FEC_INICIO: '2026-09-01 00:00:00', FEC_FIN: '2026-09-02 00:00:00', ID_TIPO_AUSENTISMO: 'E1' },   // terminó antes del mes
  ],
  tipos_ausentismo: [{ ID_TIPO_AUSENTISMO: 'E1', N_TIPO_AUSENTISMO: 'Enfermedad inculpable' }, { ID_TIPO_AUSENTISMO: 'M1', N_TIPO_AUSENTISMO: 'Mudanza' }],
};

// ── Qué es una ausencia ──────────────────────────────────────────────────────

{
  for (const n of ['Dias enfermedad', 'ENF. INCULPABLE', 'Falta injustificada', 'Ausencia con aviso', 'Accidente de trabajo', 'Licencia por examen',
    'LIC. MATERNIDAD', 'Permiso gremial', 'Dia de mudanza', 'Suspension', 'Lic por duelo', 'Donacion de sangre', 'Excedencia', 'Inasistencias', 'Nacimiento hijo']) {
    assert(`ausencia por el nombre: "${n}"`, nombreEsAusencia(n));
  }
  for (const n of ['Vacaciones gozadas', 'Licencia por vacaciones', 'Indemnizacion por enfermedad', 'Subsidio por nacimiento', 'Sueldo basico', 'Horas extras', 'Publicidad', '']) {
    assert(`no es ausencia: "${n}"`, !nombreEsAusencia(n));
  }
  const p = armarPaquete(TABLAS);
  assert('esAusencia(p, id) decide por el nombre del concepto en el catálogo; un concepto que no está en el catálogo no es ausencia',
    esAusencia(p, '500') && esAusencia(p, 500) && esAusencia(p, '500.0') && !esAusencia(p, '700') && !esAusencia(p, '1000') && !esAusencia(p, '99999'));
  assert('esAusencia con excluidos: lo que el cliente declaró que no es ausencia, no lo es', !esAusencia(p, '800', ['800']) && !esAusencia(p, '800', [800]) && esAusencia(p, '800', ['500']));
}

// ── Exports para integrar ────────────────────────────────────────────────────

{
  const nec = NECESIDADES_AUSENTISMO.m4p_ausentismo;
  assert('necesidades: acumulado, conceptos y novedades; el mes controlado; ausentismos y sus tipos son optativos',
    nec.tablas.join() === 'acumulado_largo,conceptos,val_incidencia' && nec.meses === 1 && nec.anclas.length === 0
    && nec.opcionales.map(o => o.tabla).join() === 'ausentismos,tipos_ausentismo' && nec.opcionales.every(o => typeof o.falta === 'function' && o.sinElla));
  const p = armarPaquete(TABLAS), sinAus = armarPaquete({ ...TABLAS, ausentismos: undefined, tipos_ausentismo: undefined }), sinTipos = armarPaquete({ ...TABLAS, tipos_ausentismo: undefined });
  assert('necesidades: avisa antes de correr lo mismo que el control dice al correr',
    nec.opcionales.every(o => !o.falta(p)) && nec.opcionales[0].falta(sinAus) && !nec.opcionales[1].falta(sinAus) && nec.opcionales[1].falta(sinTipos));
  assert('título y columnas', TITULOS_AUSENTISMO.m4p_ausentismo === 'Ausentismo cargado contra liquidado' && typeof COLUMNAS_AUSENTISMO.m4p_ausentismo === 'function');
  const def = PARAMETROS_AUSENTISMO.no_son_ausencia;
  assert('parámetro nuevo con la forma de PARAM_DEFS', Array.isArray(def.default) && def.default.length === 0 && def.tipo === 'columnas'
    && def.controles.includes('m4p_ausentismo') && !!def.label && !!def.ayuda && Object.keys(def).every(k => k in PARAM_DEFS.columnas_negativas_por_diseno));
  assert('constantes del script', VINCULO_MIN_CASOS === 5 && VINCULO_CON === 0.9 && VINCULO_SIN === 0.05 && IMPORTE_MINIMO === 1000);
}

// ── El caso completo ─────────────────────────────────────────────────────────

const r = correr(TABLAS);
{
  assert('devuelve la forma de los controles del paquete', r.controlId === 'm4p_ausentismo' && r.period === '2026-11' && Array.isArray(r.filas) && Array.isArray(r.notas)
    && Array.isArray(r.parametrosCliente) && r.parametrosCliente.length === 0 && !r.sinDato && !r.sinComparables && !r.error, r);

  const l1 = delLegajo(r, '1');
  assert('cargado igual a liquidado, con su importe: sin alerta', l1.length === 1 && !l1[0].alerta && l1[0].cargado === 3 && l1[0].liquidado === 3 && l1[0].diferencia === 0 && l1[0].novedad === 'DIAS ENFERMEDAD (500)', l1);
  assert('una novedad que no es ausencia (horas extras) no entra', r.filas.every(f => !f.novedad.includes('1200')));

  const l2 = delLegajo(r, '2');
  assert('ausencia cargada sin liquidar: alerta, sugerida como real', l2.length === 1 && l2[0].alerta && l2[0].sugerencia === 'real' && l2[0].cargado === 2 && l2[0].liquidado === null
    && l2[0].obs.includes('la liquidación del mes no lo tomó'), l2);

  const l3 = delLegajo(r, '3');
  assert('liquidada sin carga, con un ausentismo del mismo tipo en la tabla: alerta sugerida como explicada', l3.length === 1 && l3[0].alerta && l3[0].sugerencia === 'explicado'
    && l3[0].cargado === null && l3[0].liquidado === 1 && l3[0].obs.includes('Enfermedad inculpable (tipo E1, desde 2026-11-10)'), l3);
  const l4 = delLegajo(r, '4');
  assert('liquidada sin carga y sin ausentismo vigente en el mes: alerta sin sugerencia', l4.length === 1 && l4[0].alerta && l4[0].sugerencia === null
    && l4[0].obs.includes('sin novedad cargada con vigencia en el mes ni ausentismo en la tabla'), l4);

  const l5 = delLegajo(r, '5');
  assert('cantidad distinta: alerta real con la diferencia (liquidado − cargado)', l5.length === 1 && l5[0].alerta && l5[0].sugerencia === 'real' && l5[0].diferencia === 1
    && l5[0].obs.includes('Cargó 2,00 de DIAS ENFERMEDAD (500) y la liquidación del mes tomó 3,00'), l5);
  assert('vínculo deducido: en la paga falta el importe con que se liquida siempre (el contador de días no alcanza)',
    l5[0].obs.includes('falta HABER DIAS NO TRABAJADOS (4110)') && !l5[0].obs.includes('4115') && l5[0].conQue === '4110', l5);
  assert('la nota dice con qué se liquida: el importe 4110 y las unidades 4115', notasDe(r).includes('DIAS ENFERMEDAD (500) (8 legajos; se liquida con importes 4110; unidades 4115)'), r.notas);

  const l6 = delLegajo(r, '6');
  assert("'006' y '6' son el mismo legajo: la falta cargada y liquidada cierra", l6.length === 1 && !l6[0].alerta && l6[0].cargado === 1 && l6[0].liquidado === 1 && delLegajo(r, '006').length === 0, l6);
  assert('vínculo sin casos suficientes: no se deduce nada y se dice', l6[0].conQue === 'historia insuficiente' && notasDe(r).includes('FALTA INJUSTIFICADA (600) (1 legajo; historia insuficiente: 1 paga)'), r.notas);

  assert('vacaciones excluidas: ni lo cargado ni lo liquidado de vacaciones entra', delLegajo(r, '7').length === 0 && r.filas.every(f => !f.novedad.includes('VACACIONES')));

  const l8 = delLegajo(r, '8');
  assert('cargada a un legajo sin pagas imputadas al mes: alerta sin sugerencia', l8.length === 1 && l8[0].alerta && l8[0].sugerencia === null && l8[0].obs.includes('no tiene pagas imputadas al mes'), l8);

  const l9 = delLegajo(r, '9');
  assert('pagas imputadas al mes con cualquier fecha de pago; un retroactivo pagado en el mes no cuenta', l9.length === 1 && !l9[0].alerta && l9[0].liquidado === 1, l9);

  const l10 = delLegajo(r, '10');
  assert('se suma por legajo de los dos lados: dos filas de novedad vigentes y dos pagas del mes', l10.length === 1 && !l10[0].alerta && l10[0].cargado === 3 && l10[0].liquidado === 3, l10);

  const l11 = delLegajo(r, '11');
  assert('concepto que no se guarda en el acumulado: sale para revisar como no comparable, no como "no se liquidó"', l11.length === 1 && l11[0].alerta && l11[0].noComparable && l11[0].sugerencia === null
    && l11[0].obs.includes('no se puede saber si la liquidación lo tomó'), l11);
  const l12 = delLegajo(r, '12');
  assert('concepto guardado por número de concepto (sin columna): se compara igual', l12.length === 1 && !l12[0].alerta && l12[0].liquidado === 4, l12);

  assert('unidad legajo: evaluados y con alerta contados por legajo', r.conteos.evaluados === 11 && r.conteos.alertas === 6
    && r.conteos.evaluados === new Set(r.filas.map(f => f.legajo)).size && r.conteos.alertas === new Set(r.filas.filter(f => f.alerta).map(f => f.legajo)).size, r.conteos);
  assert('conteos por caso', r.conteos.sinLiquidar === 2 && r.conteos.sinCarga === 2 && r.conteos.distintos === 1 && r.conteos.sinImporte === 1 && r.conteos.noComparables === 1, r.conteos);
  assert('siempre dice que falta la planilla del cliente', notasDe(r).includes('[FALTA: lo que informó el cliente'));
  assert('la nota de ausentismos cuenta sólo los vigentes en el mes', notasDe(r).includes('Tabla de ausentismos de Meta4: 1 licencia con vigencia en el mes'), r.notas);
}

// ── Vínculos: con y sin historia suficiente ──────────────────────────────────

{
  // Con 2 meses de historia la 500 tiene casos de sobra por noviembre; se acorta todo: historia de 1 mes y sin los demás legajos.
  const corta = correr({ ...TABLAS, acumulado_largo: [...pagaEnferma('1', '2026-10-28', '2026-10-01', 2), ...NOVIEMBRE.filter(f => ['1', '2', '5'].includes(f.legajo))] });
  const l5 = delLegajo(corta, '5');
  assert('sin casos suficientes (menos de 5 pagas con la novedad) no se exige ningún importe: queda sólo la diferencia de cantidad',
    l5.length === 1 && l5[0].alerta && !l5[0].obs.includes('falta') && l5[0].conQue === 'historia insuficiente' && corta.conteos.sinImporte === 0
    && notasDe(corta).includes('historia insuficiente: 3 pagas'), { l5, notas: corta.notas });

  // El importe aparece también en pagas SIN la novedad (más del 5 %): no es un concepto que se liquide con ella.
  const ruido = correr({ ...TABLAS, acumulado_largo: [...TABLAS.acumulado_largo, ...MESES_HISTORIA.map(m => fila('2', `${m}-28`, `${m}-01`, 'IMP_DNT', 500.25))] });
  assert('un concepto que también aparece sin la novedad (más del 5 % de las demás pagas) no queda vinculado',
    !delLegajo(ruido, '5')[0].obs.includes('falta') && notasDe(ruido).includes('se liquida con unidades 4115'), ruido.notas);

  // El importe falta en más del 10 % de las pagas con la novedad: tampoco.
  const flojo = correr({ ...TABLAS, acumulado_largo: TABLAS.acumulado_largo.filter(f => !(f.columna === 'IMP_DNT' && f.fec_pago.startsWith('2026-06'))) });
  assert('un concepto que está en menos del 90 % de las pagas con la novedad no queda vinculado', !delLegajo(flojo, '5')[0].obs.includes('falta'), flojo.notas);

  // Un vinculado que es un contador (enteros chicos) no se exige aunque falte.
  const soloContador = correr({ ...TABLAS, acumulado_largo: TABLAS.acumulado_largo.filter(f => !(f.legajo === '5' && f.columna === 'CNT_DESC')) });
  assert('importe contra contador de días: si falta el contador no hay hallazgo por eso', !delLegajo(soloContador, '5')[0].obs.includes('4115'));
}

// ── Novedades que se liquidan siempre juntas: una sola ───────────────────────

{
  // La 510 va siempre con la 500 (y la 500 siempre con la 510): la principal es la que más filas tiene en la tabla de novedades.
  const con510 = (f) => (f.columna === 'CNT_ENF' && f.fec_imputacion >= '2026-06' ? [f, { ...f, columna: 'CNT_ENF_L' }] : [f]);
  const juntas = correr({
    ...TABLAS, acumulado_largo: TABLAS.acumulado_largo.flatMap(con510),
    val_incidencia: [...NOVEDADES, nov('2', '510', '2026-11-01', '2026-11-30', '2.0000')],
  });
  assert('la dependiente no se compara como novedad propia, aunque alguien la haya cargado en el mes', juntas.filas.every(f => !f.novedad.includes('(510)'))
    && juntas.conteos.dependientes === 1 && notasDe(juntas).includes('ENFERMEDAD LARGA DIAS (510), con la 500; 1 legajo la cargó directo este mes'), juntas.notas);
  assert('la principal se sigue comparando igual', delLegajo(juntas, '2').length === 1 && delLegajo(juntas, '2')[0].sugerencia === 'real' && delLegajo(juntas, '1')[0].alerta === false);
}

// ── Vacaciones excluidas y "no aplica" ───────────────────────────────────────

{
  const soloVac = correr({ ...TABLAS, acumulado_largo: TABLAS.acumulado_largo.filter(f => ['IMP_SUELDO', 'CNT_VAC'].includes(f.columna)),
    val_incidencia: [nov('7', '700', '2026-11-01', '2026-11-30', '9.0000'), nov('1', '1200', '2026-11-01', '2026-11-30', '10.0000'), nov('1', '500', '2026-10-01', '2026-10-05', '5.0000')] });
  assert('no aplica: sin ausencias cargadas ni liquidadas en el mes (sólo vacaciones) se informa como dato, no como error ni como "no se pudo comparar"',
    soloVac.sinDato === 'ninguna novedad de ausencia cargada ni liquidada en el mes.' && soloVac.filas.length === 0 && soloVac.conteos.evaluados === 0 && !soloVac.sinComparables && !soloVac.error, soloVac);

  // Un concepto de ausencia liquidado que nadie carga nunca como novedad no es una novedad: no entra.
  const nuncaCargado = correr({ ...TABLAS, val_incidencia: NOVEDADES.filter(n => n.ID_CONCEPTO !== '600') });
  assert('un concepto de ausencia que no está en la tabla de novedades no se mira como novedad', delLegajo(nuncaCargado, '6').length === 0);
}

// ── Lo que no se puede leer no es cero ───────────────────────────────────────

{
  const ilegible = correr({ ...TABLAS, val_incidencia: [nov('1', '500', '2026-11-03', '2026-11-05', 'tres'), nov('2', '500', '2026-11-xx', '', '2.0000'), nov('2', 'ABC', '2026-11-01', '', '2.0000')] });
  const l1 = delLegajo(ilegible, '1');
  assert('valor cargado ilegible: sale para revisar como no comparable, no como cero', l1.length === 1 && l1[0].alerta && l1[0].noComparable && l1[0].cargado === null && l1[0].obs.includes('no se puede leer'), l1);
  assert('fecha de vigencia ilegible: se cuenta, se dice y el control no sale limpio', ilegible.fueraDeLegajo?.some(t => t.includes('fecha de vigencia ilegible')) && notasDe(ilegible).includes('no se sabe si es del mes'), ilegible);
  assert('concepto ilegible en la tabla de novedades: se dice', notasDe(ilegible).includes('1 fila de val_incidencia sin un número de concepto legible'));

  // Sólo hay ausencias que no se pueden comparar: nadie comparado.
  const nadie = correr({ ...TABLAS, acumulado_largo: TABLAS.acumulado_largo.filter(f => f.columna === 'IMP_SUELDO'), val_incidencia: [nov('11', '900', '2026-11-01', '2026-11-30', '1.0000')] });
  assert('si ninguna ausencia se pudo comparar, lo dice con sinComparables (el semáforo va a rojo)', nadie.sinComparables === true && nadie.conteos.comparados === 0 && nadie.conteos.evaluados === 1
    && nadie.fueraDeLegajo?.some(t => t.includes('ninguna ausencia del mes se pudo comparar')), nadie);
  const soloFechaMala = correr({ ...TABLAS, acumulado_largo: TABLAS.acumulado_largo.filter(f => f.columna === 'IMP_SUELDO'), val_incidencia: [nov('2', '500', '2026-11-xx', '', '2.0000')] });
  assert('si lo único que hay es una ausencia que no se pudo leer, no es "no aplica"', !soloFechaMala.sinDato && soloFechaMala.sinComparables === true, soloFechaMala);
}

// ── Tabla de ausentismos ─────────────────────────────────────────────────────

{
  const otroTipo = correr({ ...TABLAS, ausentismos: [{ ID_EMPLEADO: '3', FEC_INICIO: '2026-11-10 00:00:00', FEC_FIN: '', ID_TIPO_AUSENTISMO: 'M1' }] });
  const l3 = delLegajo(otroTipo, '3');
  assert('un ausentismo de otro tipo no explica lo liquidado sin carga', l3[0].alerta && l3[0].sugerencia === null && l3[0].obs.includes('Mudanza (tipo M1, desde 2026-11-10), que no es de ese tipo'), l3);

  const sinTipos = correr({ ...TABLAS, tipos_ausentismo: undefined });
  assert('sin los nombres de los tipos, el ausentismo no explica nada y se dice por qué', delLegajo(sinTipos, '3')[0].sugerencia === null
    && delLegajo(sinTipos, '3')[0].obs.includes('no se puede saber si es de ese tipo') && notasDe(sinTipos).includes('[FALTA: nombres de los tipos de ausentismo'), sinTipos.notas);

  const sinTabla = correr({ ...TABLAS, ausentismos: undefined, tipos_ausentismo: undefined });
  assert('sin la tabla de ausentismos lo dice en el hallazgo', delLegajo(sinTabla, '3')[0].sugerencia === null && delLegajo(sinTabla, '3')[0].obs.includes('el paquete no trae la tabla de ausentismos'));

  const otroNombre = correr({ ...TABLAS, tipos_ausentismo: undefined, tipos_ausentis: TABLAS.tipos_ausentismo });
  assert('los tipos también se leen si la tabla vino con el nombre corto', delLegajo(otroNombre, '3')[0].sugerencia === 'explicado');
}

// ── Parámetros por cliente ───────────────────────────────────────────────────

{
  const conParam = correr(TABLAS, { parametros: { cliente: { ausencias_en_liquidacion: true }, motivos: { ausencias_en_liquidacion: 'las ausencias entran por la liquidación' } } });
  const l4 = delLegajo(conParam, '4');
  assert('ausencias_en_liquidacion: lo liquidado sin novedad cargada sigue saliendo, sugerido como explicado y marcado específico del cliente',
    l4[0].alerta && l4[0].sugerencia === 'explicado' && l4[0].especifico === true && l4[0].obs.includes('específico del cliente')
    && conParam.parametrosCliente.some(x => x.nombre === 'ausencias_en_liquidacion' && x.valor === true), { l4, pc: conParam.parametrosCliente });
  assert('ausencias_en_liquidacion no cambia el conjunto de legajos ni toca los demás hallazgos', conParam.conteos.alertas === r.conteos.alertas
    && delLegajo(conParam, '2')[0].sugerencia === 'real' && delLegajo(conParam, '3')[0].obs.includes('tabla de ausentismos'));
  assert('sin el parámetro no aparece como específico del cliente', r.parametrosCliente.length === 0 && r.filas.every(f => !f.especifico));

  // no_son_ausencia todavía no está en PARAM_DEFS (lo suma quien integra): se prueba con un paquete que ya lo trae.
  const p = armarPaquete(TABLAS);
  const conExcluidos = {
    ...p, parametros: { ...p.parametros, valores: { ...p.parametros.valores, no_son_ausencia: ['600'] } },
    usarParam: (nombre, lista, ...resto) => {
      if (nombre !== 'no_son_ausencia') return p.usarParam(nombre, lista, ...resto);
      lista.push({ nombre, valor: ['600'], motivo: '', origen: 'cliente', empresas: [] });
      return ['600'];
    },
  };
  const ex = calcularAusentismo(conExcluidos, '2026-11', []);
  assert('no_son_ausencia: el concepto declarado sale del control, se dice en una nota y queda como específico del cliente',
    delLegajo(ex, '6').length === 0 && ex.conteos.evaluados === r.conteos.evaluados - 1 && notasDe(ex).includes('FALTA INJUSTIFICADA (600)') && notasDe(ex).includes('no_son_ausencia (específico del cliente)')
    && ex.parametrosCliente.some(x => x.nombre === 'no_son_ausencia'), ex.notas);
  assert('sin el parámetro declarado en la app, el control corre con el valor por defecto (no revienta)', delLegajo(r, '6').length === 1);
}

// ── Corte por empresa ────────────────────────────────────────────────────────

{
  const multi = { ...TABLAS, hist_empresas: [...hist(['1', '2', '3', '4', '5', '6', '7', '9', '10', '11', '12'], 'A'), ...hist(['8'], 'B')] };
  const soloA = correr(multi, { empresas: ['A'] });
  assert('con corte por empresa, la ausencia cargada a un legajo de otra empresa no sale como "sin pagas"', delLegajo(soloA, '8').length === 0
    && soloA.conteos.evaluados === r.conteos.evaluados - 1 && notasDe(soloA).includes('1 novedad de ausencia de legajos de otra empresa'), soloA.notas);
  const sinCorte = correr(multi);
  assert('sin corte por empresa, el legajo sin pagas sigue saliendo', delLegajo(sinCorte, '8').length === 1);
}

// ── Planilla ─────────────────────────────────────────────────────────────────

{
  const cols = COLUMNAS_AUSENTISMO.m4p_ausentismo({ legajo: { key: 'legajo' }, obs: { key: 'obs' }, sug: { key: 'sugerencia' } });
  assert('planilla: novedad, cargado, liquidado, diferencia y con qué se liquida', cols.map(c => c.key).join() === 'legajo,novedad,cargado,liquidado,diferencia,conQue,obs,sugerencia');
  const liq = cols.find(c => c.key === 'liquidado');
  assert('planilla: una cantidad que no existe sale como "—" y vacía en el CSV, no como cero', liq.cell({ liquidado: null }) === '—' && liq.csv({ liquidado: null }) === '' && liq.csv({ liquidado: 0 }) === '0,00');
  assert('planilla: el texto se escapa', cols.find(c => c.key === 'novedad').cell({ novedad: '<b>x</b>' }) === '&lt;b&gt;x&lt;/b&gt;');
}

// ── La licencia que cruza el fin de mes ──────────────────────────────────────

{
  const sueldo = (m) => ['1', '2', '3'].map(l => fila(l, `${m}-28`, `${m}-01`, 'IMP_SUELDO', 1000));
  const enf = (l, m, d) => pagaEnferma(l, `${m}-28`, `${m}-01`, d).slice(1);
  const licencia = nov('2', '500', '2026-10-20', '2026-11-10', '22');
  const de2 = (period, extra, { cargas = [licencia], conOctubre = true } = {}) => {
    const r = correr({ conceptos: CONCEPTOS, rl_columnas: RL, val_incidencia: cargas,
      acumulado_largo: [...historia(['2026-05', '2026-06', '2026-07', '2026-08', '2026-09']), ...(conOctubre ? sueldo('2026-10') : []), ...sueldo('2026-11'), ...extra] }, { period });
    return { r, f: delLegajo(r, '2').find(x => /\(500\)$/.test(x.novedad)) };
  };
  for (const period of ['2026-10', '2026-11']) {
    const { r, f } = de2(period, [...enf('2', '2026-10', 12), ...enf('2', '2026-11', 10)]);
    assert(`licencia de 22 días repartida 12 y 10: en ${period} sale "probablemente explicado", con las fechas y los dos meses`,
      f.alerta && f.sugerencia === 'explicado' && /cruza de mes \(del 20\/10\/2026 al 10\/11\/2026\)/.test(f.obs) && /12,00 en 10\/2026, 10,00 en 11\/2026/.test(f.obs) && r.conteos.cruzanDeMes === 1 && r.conteos.pagadasDeMas === 0, f);
    const doble = de2(period, [...enf('2', '2026-10', 22), ...enf('2', '2026-11', 22)]);
    assert(`los 22 días liquidados en los dos meses: ${period} cierra solo y se marca igual, como una cantidad distinta`,
      doble.f.alerta && !doble.f.aviso && doble.f.sugerencia === 'real' && doble.f.diferencia === 0
      && /tomó lo mismo\. La licencia cruza de mes .* se cargó 22,00 y se liquidó 44,00 \(22,00 en 10\/2026, 22,00 en 11\/2026\), más de lo cargado: ¿se pagó dos veces\?$/.test(doble.f.obs)
      && doble.r.conteos.pagadasDeMas === 1 && doble.r.conteos.distintos === 1 && doble.r.conteos.alertas === 1 && doble.r.legajosAlerta.join() === '2'
      && !doble.r.fueraDeLegajo && semaforoTierOf(summarizeM4pAusentismo(doble.r)) === 'error', { f: doble.f, c: doble.r.conteos });
    assert('…y la nota dice que la cantidad cargada es la de toda la licencia, sin dudarlo',
      doble.r.notas.some(n => /la cantidad cargada es la de toda la licencia/.test(n)) && !doble.r.notas.some(n => /falta verificarlo|sale como aviso/.test(n)), doble.r.notas);
  }
  const tres = de2('2026-11', [...enf('2', '2026-09', 30), ...enf('2', '2026-10', 30), ...enf('2', '2026-11', 30)], { cargas: [nov('2', '500', '2026-09-01', '2026-11-30', '30')] });
  assert('una licencia de tres meses con 30 días cargados y 30 liquidados en cada mes: se marca', tres.f.alerta && tres.f.sugerencia === 'real' && tres.r.conteos.alertas === 1 && /90,00/.test(tres.f.obs), tres.f);
  const noCierra = de2('2026-11', [...enf('2', '2026-10', 22), ...enf('2', '2026-11', 20)]);
  assert('si el mes no cierra y encima se liquidó de más, se sigue marcando', noCierra.f.alerta && /¿se pagó dos veces\?/.test(noCierra.f.obs), noCierra.f);
  const todaOct = [...enf('2', '2026-10', 22)];
  assert('los 22 días liquidados enteros en octubre: octubre cierra y noviembre sale explicado', !de2('2026-10', todaOct).f.alerta && de2('2026-11', todaOct).f.sugerencia === 'explicado', de2('2026-11', todaOct).f);
  assert('…y el motivo no dice que el mes no la tomó', de2('2026-11', todaOct).f.caso === 'licencia repartida entre dos o más meses');
  const falta = de2('2026-11', [...enf('2', '2026-10', 12), ...enf('2', '2026-11', 5)]).f;
  assert('repartida 12 y 5 sobre 22: falta liquidar, sigue "probablemente real"', falta.sugerencia === 'real' && /falta liquidar la diferencia/.test(falta.obs), falta);
  const sinOct = de2('2026-10', [], { conOctubre: false }).f;
  assert('sin nada liquidado no hay reparto que lo explique', sinOct.alerta && sinOct.sugerencia !== 'explicado', sinOct);
  const sinDic = de2('2026-11', [...enf('2', '2026-11', 10)], { cargas: [nov('2', '500', '2026-11-21', '2026-12-05', '15')] }).f;
  assert('la licencia sigue en un mes que el paquete no trae: explicado, y dice que no se pudo confirmar', sinDic.sugerencia === 'explicado' && /No se pudo confirmar: el paquete no trae pagas de 12\/2026/.test(sinDic.obs), sinDic);
  const permanente = de2('2026-11', [...enf('2', '2026-11', 10)], { cargas: [nov('2', '500', '2020-01-01', '2999-12-31', '15')] });
  assert('una novedad con vigencia permanente (31/12/2999) no es una licencia que cruza de mes: como siempre', permanente.f.sugerencia === 'real' && permanente.r.conteos.cruzanDeMes === 0, permanente.f);
}

assert(`legajosAlerta: ${corridasRevisadas()} corridas revisadas, ninguna con conteo incoherente`, corridasRevisadas() > 0, corridasRevisadas());

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
