// meta4PaqueteEntregables.test.js — Controles 09 (novedades cargadas contra
// liquidadas), 11 (valores forzados y permanentes) y 22 (contabilidad
// desglosada) del paquete Meta4 (specs/importador-paquete-meta4.md §14). Un caso
// por regla del script (`correr_entregables_v3.py`) y uno por parámetro.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteEntregables.test.js
//
// Datos inventados: legajos 1 a 9, empresas A y B, importes redondos.

globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const {
  armarPaquete: _armarPaquete, evaluarNecesidades, NECESIDADES,
  runM4pNovedades, runM4pForzados, runM4pDesglosada,
  summarizeM4pNovedades, summarizeM4pForzados, summarizeM4pDesglosada,
} = await import('./js/controls/meta4Paquete.js');
const { mapeoNovedades, COLUMNAS_ENTREGABLES, TITULOS_ENTREGABLES, NECESIDADES_ENTREGABLES } = await import('./js/controls/meta4PaqueteEntregables.js');
const { PARAM_DEFS } = await import('./js/controls/meta4Parametros.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { leerCarga, PAQUETE_TABLAS, columnasFaltantes } = await import('./js/parsers/meta4PaqueteParser.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');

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

const fila = (legajo, pago, imput, columna, valor, extra = {}) => ({
  legajo, fec_pago: `${pago} 00:00:00`, fec_imputacion: `${imput} 00:00:00`, columna, valor: String(valor), ...extra,
});
const correr = (fn, tablas, { period = '2026-11', ...opts } = {}) =>
  revisar(() => fn([], [], { paquete: armarPaquete(tablas, opts), period, carga: { tablas } }));
const hist = (legs, empresa = 'A') => legs.map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: empresa }));
const delLegajo = (r, l) => r.filas.filter(x => x.legajo === l);

const CONCEPTOS = [
  { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' },
  { ID_CONCEPTO: '8450', NOMBRE_LARGO: 'NETO A PAGAR', N_ACUMULADO: 'IMP_NETO2' },
  { ID_CONCEPTO: '1000', NOMBRE_LARGO: 'SUELDO BASICO', N_ACUMULADO: 'IMP_SUELDO' },
  { ID_CONCEPTO: '1500', NOMBRE_LARGO: 'IMPORTE BONO', N_ACUMULADO: '' },            // novedad: no graba en el acumulado
  { ID_CONCEPTO: '2000', NOMBRE_LARGO: 'BONO ANUAL', N_ACUMULADO: 'IMP_BONO' },
  { ID_CONCEPTO: '2001', NOMBRE_LARGO: 'SAC SOBRE BONO', N_ACUMULADO: 'IMP_SAC_BONO' },
  { ID_CONCEPTO: '1600', NOMBRE_LARGO: 'HORAS EXTRAS CANTIDAD', N_ACUMULADO: 'CNT_HE' }, // novedad con columna propia
  { ID_CONCEPTO: '1700', NOMBRE_LARGO: 'INDICADOR VIEJO', N_ACUMULADO: '' },          // nadie la usa y no graba
  { ID_CONCEPTO: '1800', NOMBRE_LARGO: 'ADICIONAL FIJO', N_ACUMULADO: 'IMP_ADIC' },
  { ID_CONCEPTO: '1900', NOMBRE_LARGO: 'MARCA VIEJA', N_ACUMULADO: 'IMP_MARCA' },
];
const RL = ['IMP_NETO', 'IMP_NETO2', 'IMP_SUELDO', 'IMP_BONO', 'IMP_SAC_BONO', 'CNT_HE', 'IMP_ADIC', 'IMP_MARCA'].map(columna => ({ tabla: 'RL', columna }));

// ── Registro, pantalla y parser ─────────────────────────────────────────────

{
  for (const id of ['m4p_novedades', 'm4p_forzados', 'm4p_desglosada']) {
    const c = CONTROL_REGISTRY[id];
    assert(`${id}: está en el registry como control del paquete, con run, summarize y render`,
      c && c.paquete === true && typeof c.run === 'function' && typeof c.summarize === 'function' && typeof c.renderResults === 'function');
    assert(`${id}: declara lo que necesita y tiene título y columnas`, NECESIDADES[id] === NECESIDADES_ENTREGABLES[id] && !!TITULOS_ENTREGABLES[id] && typeof COLUMNAS_ENTREGABLES[id] === 'function');
  }
  assert('parser: las tres tablas nuevas están declaradas con sus columnas',
    ['val_incidencia', 'val_fase_alta', 'contab_desg'].every(t => PAQUETE_TABLAS[t]?.columnas.length >= 5 && !PAQUETE_TABLAS[t].extra));
  assert('parser: una desglosada sin DEBE y HABER se informa como columnas que faltan (el script: "no trae las columnas DEBE y HABER")',
    columnasFaltantes('contab_desg', ['ID_EMPLEADO', 'FEC_PAGO', 'ID_CONCEPTO', 'IMPORTE']).join() === 'DEBE,HABER');
  const csv = (name, text) => ({ name, text: async () => text });
  const carga = await leerCarga([
    csv('val_incidencia.csv', 'ID_EMPLEADO;FEC_ALTA_EMPLEADO;ID_CONCEPTO;FEC_INICIO;FEC_FIN;VALOR\n1;2020-01-01 00:00:00;1500;2026-11-01 00:00:00;;100.0000\n'),
    csv('val_fase_alta.csv', 'ID_EMPLEADO;FEC_ALTA_EMPLEADO;ID_CONCEPTO;FEC_INICIO;FEC_FIN;VALOR\n1;2020-01-01 00:00:00;1000;2026-01-01 00:00:00;;1000.0000\n'),
    csv('contab_desg.csv', 'ID_SOCIEDAD;ID_EMPLEADO;FEC_PAGO;ID_CONCEPTO;IMPORTE;DEBE_HABER;debe;haber\nS1;1;2026-11-28 00:00:00;9000;800.0000;H;0.0000;800.0000\n'),
  ]);
  assert('parser: lee las tres tablas, y las columnas en minúscula quedan con el nombre que leen los controles',
    carga.tablas.val_incidencia?.length === 1 && carga.tablas.val_fase_alta?.length === 1 && carga.tablas.contab_desg?.[0].HABER === '800.0000'
    && Object.keys(carga.faltantesPorTabla).length === 0 && carga.noUsadas.length === 0, carga.faltantesPorTabla);
  assert('parámetros: neto_por_concepto declara que también lo usa la desglosada', PARAM_DEFS.neto_por_concepto.controles.includes('m4p_desglosada'));
}

// ── 09 Novedades cargadas contra liquidadas ─────────────────────────────────

const nov = (legajo, concepto, ini, fin, valor) => ({
  ID_EMPLEADO: legajo, FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', ID_CONCEPTO: concepto,
  FEC_INICIO: ini ? `${ini} 00:00:00` : '', FEC_FIN: fin ? `${fin} 00:00:00` : '', VALOR: valor,
});
const FORMULAS = [
  // El bono y su SAC usan la novedad 1500. Un comentario y los datos del sistema (## y @@) no cuentan.
  { ID_CONCEPTO: '2000', LONG_INFO: "valor = #1500 * ##60\n' también #1700 pero en un comentario" },
  { ID_CONCEPTO: '2001', LONG_INFO: 'base = @1500' },
  { ID_CONCEPTO: '2001', LONG_INFO: 'valor = base / 12 + @@74' },
  { ID_CONCEPTO: '1600', LONG_INFO: 'valor = #1600' },        // se nombra a sí mismo: no es "otro que la usa"
];
/** Una norma cualquiera, sin total: la tabla viene siempre, y sin ella no se sigue la cadena de una novedad. */
const NORMAS = [{ ID_CONCEPTO: '9000', SALIDA_TOTAL: '00', ID_TOTAL: '' }];
const NOV_TABLAS = {
  normas: NORMAS,
  conceptos: CONCEPTOS, rl_columnas: RL, formulas_vigentes: FORMULAS,
  acumulado_largo: [
    // 1: la novedad 1500 se liquidó en el SAC sobre bono (no en un concepto con su nombre).
    fila('1', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('1', '2026-11-28', '2026-11-01', 'IMP_SAC_BONO', 50),
    // 2: tiene la novedad y no se liquidó en ninguno.
    fila('2', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('2', '2026-11-28', '2026-11-01', 'IMP_BONO', 0),
    // 3: la novedad se liquidó en una paga retroactiva del mes (todas las pagas cuentan).
    fila('3', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('3', '2026-11-10', '2026-10-01', 'IMP_BONO', 300),
    // 4: novedad con columna propia (horas), liquidada en ella misma.
    fila('4', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('4', '2026-11-28', '2026-11-01', 'CNT_HE', 5),
    // 5: sólo tiene novedades que no entran. '007' y '7' son el mismo legajo.
    fila('5', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('007', '2026-11-28', '2026-11-01', 'IMP_BONO', 10),
  ],
  val_incidencia: [
    nov('1', '1500', '2026-11-01', '2026-11-30', '100.0000'),
    nov('2', '1500', '2026-11-05', '', '100.0000'),              // sin fecha de fin: entra
    nov('2', '1500', '2026-10-01', '2026-11-02', '20.0000'),     // misma novedad, otra fila: se suman
    nov('3', '1500', '2026-11-01', '2026-11-30', '100.0000'),
    nov('4', '1600', '2026-11-01', '2026-11-30', '5.0000'),
    nov('5', '1500', '2026-11-01', '2026-11-30', '0.0000'),      // valor cero: no hay nada que liquidar
    nov('5', '1500', '2026-09-01', '2026-10-31', '100.0000'),    // terminó antes del mes
    nov('5', '1500', '2026-12-01', '', '100.0000'),              // empieza después del mes
    nov('5', '1700', '2026-11-01', '2026-11-30', '1.0000'),      // nadie la usa y no graba: no evaluable
    nov('7', '1500', '2026-11-01', '2026-11-30', '100.0000'),
    nov('8', '1500', '2026-11-01', '2026-11-30', '100.0000'),    // legajo sin ninguna paga en el mes
    nov('8', '1600', '2026-11-01', '2026-11-30', '2.0000'),
  ],
};

{
  const p = armarPaquete(NOV_TABLAS);
  const { mapa } = mapeoNovedades(p);
  assert('09 mapeo: la novedad se asocia a los conceptos que la usan en su fórmula (# o @), juntando las partes de la fórmula',
    [...(mapa.get('1500') || [])].sort().join() === '2000,2001', [...mapa]);
  assert('09 mapeo: no cuentan los comentarios, los datos del sistema (## y @@) ni el concepto que se nombra a sí mismo',
    !mapa.has('1700') && !mapa.has('60') && !mapa.has('74') && !mapa.has('1600'), [...mapa.keys()]);

  const r = correr(runM4pNovedades, NOV_TABLAS);
  const f1 = delLegajo(r, '1')[0], f2 = delLegajo(r, '2')[0], f3 = delLegajo(r, '3')[0], f4 = delLegajo(r, '4')[0];
  assert('09: la novedad liquidada en un concepto que la usa (el SAC del bono) no se marca', f1 && !f1.alerta && f1.buscados === '1500, 2000, 2001' && f1.liquidado.startsWith('2001:'), f1);
  assert('09: la novedad cargada sin importe en ninguno de sus conceptos sale "cargada y no liquidada", probablemente real',
    f2 && f2.alerta && f2.sugerencia === 'real' && f2.obs.includes('1500, 2000, 2001'), f2);
  const conCambio = (cuando) => delLegajo(correr(runM4pNovedades, { ...NOV_TABLAS, val_incidencia: NOV_TABLAS.val_incidencia.map(x => ({ ...x, FEC_ULT_ACTUALIZAC: cuando })) }), '2')[0];
  const tarde = conCambio('2027-02-11 09:55:23.903000'), aTiempo = conCambio('2026-11-02 10:00:00');
  assert('09: si la novedad se cargó o se modificó después del último pago del mes, lo dice', tarde.alerta && /por última vez el 11\/02\/2027; el último pago del mes tiene fecha \d\d\/11\/2026/.test(tarde.obs), tarde);
  assert('09: la que se cargó antes de pagar, no', aTiempo.alerta && !/Se cargó/.test(aTiempo.obs), aTiempo);
  assert('09: dos filas de la misma novedad se suman, con la vigencia más amplia y "sin fin" si alguna no termina',
    delLegajo(r, '2').length === 1 && f2.valor === 120 && f2.vigencia === '2026-10-01 a sin fin', f2);
  assert('09: se suman todas las pagas del mes, también la retroactiva', f3 && !f3.alerta && f3.liquidado === '2000: 300,00', f3);
  assert('09: una novedad con columna propia se busca en ella misma', f4 && !f4.alerta && f4.buscados === '1600', f4);
  assert('09: valor cero, vigencia terminada o que empieza después del mes no entran; la no evaluable tampoco',
    delLegajo(r, '5').length === 0, delLegajo(r, '5'));
  assert('09: la novedad que ningún concepto usa y no graba en el acumulado se dice en las notas (no evaluable)',
    r.conteos.noEvaluables === 1 && r.notas.some(n => n.includes('1700 INDICADOR VIEJO (1)')), r.notas);
  const f7 = delLegajo(r, '7')[0];
  assert('09: la clave de legajo es la del cliente ("007" y "7" son el mismo): la novedad se encuentra liquidada', f7 && !f7.alerta, r.filas.map(x => x.legajo));
  const f8 = delLegajo(r, '8');
  assert('09: novedad cargada a un legajo sin ninguna paga en el mes: un hallazgo por legajo, con todas sus novedades',
    f8.length === 1 && f8[0].alerta && f8[0].sugerencia === null && f8[0].novedad.includes('1500') && f8[0].novedad.includes('1600') && f8[0].obs.includes('sin ninguna paga'), f8);
  assert('09: cuenta legajos (evaluados y para revisar) y, aparte, novedades', r.conteos.evaluados === 6 && r.conteos.alertas === 2 && r.conteos.novedades === 5
    && r.conteos.sinLiquidar === 1 && r.conteos.sinPaga === 1, r.conteos);
  assert('09: deja dicho lo que falta (cantidad liquidada)',
    r.notas.some(n => n.startsWith('[FALTA:')), r.notas);
  const s = summarizeM4pNovedades(r);
  assert('09: resumen en legajos', s.unit === 'legajo' && s.unitsTotal === 6 && s.unitsWithDiff === 2 && s.status === 'warning', s.headline);

  // La novedad la usa un precio que no se guarda en el acumulado, y al precio lo usa el concepto que se paga
  // (guardia pasiva). El precio y otro intermedio se nombran entre sí: el recorrido tiene que cortar.
  const guardia = {
    normas: NORMAS,
    conceptos: [...CONCEPTOS, { ID_CONCEPTO: '3100', NOMBRE_LARGO: 'INDICADOR GUARDIA', N_ACUMULADO: '' }, { ID_CONCEPTO: '3101', NOMBRE_LARGO: 'PRECIO GUARDIA', N_ACUMULADO: '' },
      { ID_CONCEPTO: '3102', NOMBRE_LARGO: 'GUARDIA', N_ACUMULADO: 'IMP_GUARDIA' }, { ID_CONCEPTO: '3103', NOMBRE_LARGO: 'AUXILIAR GUARDIA', N_ACUMULADO: '' }],
    rl_columnas: [...RL, { tabla: 'RL', columna: 'IMP_GUARDIA' }],
    formulas_vigentes: [
      { ID_CONCEPTO: '3101', LONG_INFO: 'valor = 1000 * #3100 + #3103' }, { ID_CONCEPTO: '3103', LONG_INFO: 'valor = #3101' }, { ID_CONCEPTO: '3102', LONG_INFO: 'acaba(#3101)' },
      { ID_CONCEPTO: '2000', LONG_INFO: 'valor = #1500' }, { ID_CONCEPTO: '9000', LONG_INFO: 'valor = #2000 + #3102' },
    ],
    acumulado_largo: [
      fila('1', '2026-11-28', '2026-11-01', 'IMP_NETO', 2000), fila('1', '2026-11-28', '2026-11-01', 'IMP_GUARDIA', 2000),
      fila('2', '2026-11-28', '2026-11-01', 'IMP_NETO', 1000), fila('3', '2026-11-28', '2026-11-01', 'IMP_NETO', 1000),
    ],
    val_incidencia: [nov('1', '3100', '2026-11-01', '', '2'), nov('2', '3100', '2026-11-01', '', '4'), nov('3', '1500', '2026-11-01', '', '100')],
  };
  const rg = correr(runM4pNovedades, guardia);
  const [g1, g2, g3] = ['1', '2', '3'].map(l => delLegajo(rg, l)[0]);
  assert('09: si el concepto que usa la novedad no se guarda en el acumulado, se busca en el que lo usa a él, y dice en cuál la encontró',
    g1 && !g1.alerta && g1.liquidado === '3102: 2.000,00' && g1.obs.includes('3102 GUARDIA') && g1.obs.includes('3101 PRECIO GUARDIA'), g1);
  assert('09: …si ahí tampoco hay importe, sigue saliendo como no liquidada (el neto, que usa a la guardia, no la da por pagada)', g2?.alerta && g2.buscados === '3100, 3101, 3102, 3103', g2);
  assert('09: …y si el concepto que usa la novedad sí se guarda, no se sigue de largo', g3?.alerta && g3.buscados === '1500, 2000', g3);
  // La novedad también la usa un concepto que sí se guarda y no se liquidó: ahí se mira, y el que se alcanza por el precio
  // (la guardia, que otro motivo sí pagó) no la da por pagada.
  const conDirecto = correr(runM4pNovedades, { ...guardia,
    conceptos: [...guardia.conceptos, { ID_CONCEPTO: '3104', NOMBRE_LARGO: 'ADICIONAL GUARDIA', N_ACUMULADO: 'IMP_AD_GUARDIA' }],
    rl_columnas: [...guardia.rl_columnas, { tabla: 'RL', columna: 'IMP_AD_GUARDIA' }],
    formulas_vigentes: [...guardia.formulas_vigentes, { ID_CONCEPTO: '3104', LONG_INFO: 'valor = 500 * #3100' }] });
  const d1 = delLegajo(conDirecto, '1')[0];
  assert('09: …tampoco si la novedad tiene un concepto guardado y otro sin guardar: manda el guardado', d1?.alerta && d1.buscados === '3100, 3101, 3104', d1);
  // El precio también entra directo en el neto: el neto tiene importe siempre y no prueba que la guardia se pagó.
  const alNeto = correr(runM4pNovedades, { ...guardia, formulas_vigentes: [...guardia.formulas_vigentes.filter(f => f.ID_CONCEPTO !== '9000'), { ID_CONCEPTO: '9000', LONG_INFO: 'valor = #2000 + #3102 + #3101' }] });
  assert('09: …por la cadena no se llega al neto', delLegajo(alNeto, '2')[0]?.alerta && !delLegajo(alNeto, '2')[0].buscados.includes('9000') && !delLegajo(alNeto, '1')[0].alerta, delLegajo(alNeto, '2'));
  const { rl_columnas: _r, ...sinRl } = guardia;
  assert('09: …y sin la lista de columnas no se sigue: no se sabe cuál no se guarda', delLegajo(correr(runM4pNovedades, sinRl), '2')[0]?.alerta);

  // La guardia también entra en un total, que tiene importe siempre. Cuáles son los totales lo dice `normas`: con la tabla cortada
  // el control no corre, y sin ella no se sigue la cadena (D-184).
  const conTotal = { ...guardia,
    conceptos: [...guardia.conceptos, { ID_CONCEPTO: '5800', NOMBRE_LARGO: 'TOTAL REMUNERATIVO', N_ACUMULADO: 'IMP_REMUN' }],
    rl_columnas: [...guardia.rl_columnas, { tabla: 'RL', columna: 'IMP_REMUN' }],
    acumulado_largo: [...guardia.acumulado_largo, fila('2', '2026-11-28', '2026-11-01', 'IMP_REMUN', 1000)],
    formulas_vigentes: [...guardia.formulas_vigentes, { ID_CONCEPTO: '5800', LONG_INFO: 'valor = #3101 + #1000' }] };
  const conSuNorma = { ...conTotal, normas: [{ ID_CONCEPTO: '5800', SALIDA_TOTAL: '0', ID_TOTAL: '1' }] };
  const { normas: _n, ...sinNormas } = conTotal;
  const marcado = (t) => delLegajo(correr(runM4pNovedades, t), '2')[0]?.alerta;
  assert('09: una novedad sin liquidar que por la cadena llega a un total no se da por liquidada', marcado(conSuNorma) === true);
  assert('09: …tampoco si falta la tabla normas o vino vacía', marcado(sinNormas) === true && marcado({ ...conTotal, normas: [] }) === true);
  const cortada = runM4pNovedades([], [], { paquete: armarPaquete(conTotal), period: '2026-11', carga: { tablas: conTotal, cortadas: { normas: 'la última fila está incompleta' } } });
  assert('09: …y con normas cortada no corre', /la tabla normas llegó cortada/.test(cortada.error || ''), cortada.error);
  const evN = evaluarNecesidades('m4p_novedades', { tablas: sinNormas }, armarPaquete(sinNormas), '2026-11');
  assert('09: …y la pantalla dice qué cambia sin normas', evN.estado === 'listo_con_menos' && /no identifica qué conceptos son un total/.test(evN.sinMirar.join()), evN);

  // Sin las fórmulas vigentes no hay mapeo: no corre y dice qué falta.
  const { formulas_vigentes: _f, ...sinFormulas } = NOV_TABLAS;
  const sf = correr(runM4pNovedades, sinFormulas);
  assert('09: sin formulas_vigentes no corre y dice que falta la tabla', !!sf.error && sf.error.includes('formulas_vigentes'), sf.error);
  const ev = evaluarNecesidades('m4p_novedades', { tablas: sinFormulas }, armarPaquete(sinFormulas), '2026-11');
  assert('09: sin formulas_vigentes la pantalla lo deja en "no puede", para pedir el paquete de nuevo', ev.estado === 'no_puede' && ev.pedirDeNuevo, ev);
  assert('09: con todo, la pantalla lo deja "listo"', evaluarNecesidades('m4p_novedades', { tablas: NOV_TABLAS }, p, '2026-11').estado === 'listo');

  // Un valor que no se puede leer no es cero: se cuenta y se dice.
  const il = correr(runM4pNovedades, { ...NOV_TABLAS, val_incidencia: [nov('1', '1500', '2026-11-01', '', '1.234,56'), nov('2', '1500', '2026-11-01', '', '')] });
  assert('09: un valor ilegible no se toma como cero (se avisa); uno vacío no es una novedad con valor',
    il.filas.length === 0 && il.notas.some(n => n.includes('1 fila de val_incidencia')), il.notas);

  // Base con varias empresas: la novedad de un legajo de otra empresa no sale como "sin paga".
  const multi = {
    ...NOV_TABLAS, hist_empresas: [...hist(['1', '2', '3', '4', '5', '7', '8'], 'A'), ...hist(['9'], 'B')],
    acumulado_largo: [...NOV_TABLAS.acumulado_largo, fila('9', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000)],
    val_incidencia: [...NOV_TABLAS.val_incidencia, nov('9', '1500', '2026-11-01', '2026-11-30', '100.0000')],
  };
  const soloA = correr(runM4pNovedades, multi, { empresas: ['A'] });
  assert('09 con corte por empresa: la novedad de un legajo de otra empresa queda afuera, y se dice',
    delLegajo(soloA, '9').length === 0 && delLegajo(soloA, '8').length === 1 && soloA.notas.some(n => n.includes('otra empresa')), soloA.notas);
  assert('09 sin corte: ese legajo se controla como cualquiera', delLegajo(correr(runM4pNovedades, multi), '9')[0]?.alerta === true);
}

// ── 11 Valores forzados y permanentes ───────────────────────────────────────

const forz = (legajo, concepto, valor, { ini = '2026-01-01', fin = '', alta = '2020-01-01' } = {}) => ({
  ID_EMPLEADO: legajo, FEC_ALTA_EMPLEADO: `${alta} 00:00:00`, ID_CONCEPTO: concepto,
  FEC_INICIO: ini ? `${ini} 00:00:00` : '', FEC_FIN: fin ? `${fin} 00:00:00` : '', VALOR: valor,
});
const fase = (legajo, alta, baja = '') => ({ ID_EMPLEADO: legajo, FEC_ALTA_EMPLEADO: `${alta} 00:00:00`, FEC_BAJA: baja ? `${baja} 00:00:00` : '' });
const FORZ_TABLAS = {
  conceptos: CONCEPTOS, rl_columnas: RL,
  fases_alta: [fase('1', '2020-01-01'), fase('2', '2020-01-01'), fase('3', '2020-01-01'), fase('4', '2020-01-01'),
    fase('5', '2015-01-01', '2019-12-31'), fase('5', '2020-01-01'), fase('6', '2020-01-01'), fase('7', '2020-01-01')],
  acumulado_largo: [
    // 1: dos quincenas, el sueldo cargado sale entero en cada una. La suma del mes es el doble.
    fila('1', '2026-11-15', '2026-11-01', 'IMP_SUELDO', 1000), fila('1', '2026-11-30', '2026-11-01', 'IMP_SUELDO', 1000),
    // 2: liquidó otro importe.
    fila('2', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 900),
    // 3: la paga del mes tiene otro importe; el cargado aparece sólo en un retroactivo, que no cuenta.
    fila('3', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 900), fila('3', '2026-11-28', '2026-10-01', 'IMP_SUELDO', 1000),
    // 4 y 6: tienen paga, pero el concepto de la marca vieja no tiene importe.
    fila('4', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('6', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000),
    fila('6', '2026-11-28', '2026-11-01', 'IMP_MARCA', 0),
    // 5: reingreso; la fase vigente es la de 2020.
    fila('5', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000),
    // 7: el valor empieza a regir en diciembre de imputación; la paga del mes es de noviembre.
    fila('7', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000),
    // La paga partida en dos tipos de pago se suma antes de comparar.
    fila('1', '2026-11-30', '2026-11-01', 'IMP_ADIC', 60, { tp_pago: '1' }), fila('1', '2026-11-30', '2026-11-01', 'IMP_ADIC', 40, { tp_pago: '2' }),
  ],
  val_fase_alta: [
    forz('1', '1000', '1000.0000'),
    forz('1', '1800', '100.0000'),
    forz('2', '1000', '1000.0000'),
    forz('3', '1000', '1000.0000'),
    forz('4', '1900', '1.0000'), forz('6', '1900', '1.0000'),     // valor que no se usa, en dos legajos
    forz('4', '1800', '0.0000'),                                  // cargado en cero y sin importe: igual
    forz('5', '1000', '700.0000', { alta: '2015-01-01' }),        // fase de alta vieja
    forz('5', '1000', '1000.0000'),
    forz('7', '1000', '1000.0000', { ini: '2026-11-15' }),        // vigente en el mes, pero la paga se imputa antes
    forz('2', '1000', '555.0000', { ini: '2025-01-01', fin: '2025-12-31' }),  // no vigente en el mes
    forz('8', '1000', '1000.0000'),                               // sin paga en el mes
    forz('2', '1500', '10.0000'),                                 // concepto sin columna: no comparable
    forz('2', '1800', ''),                                        // valor vacío: no se toma como cero
  ],
};

{
  const r = correr(runM4pForzados, FORZ_TABLAS);
  const de = (l, c) => r.filas.find(x => x.legajo === l && x.concepto.startsWith(`${c} `));
  assert('11: se compara POR PAGA: dos quincenas con el sueldo cargado en cada una dan "igual", no el doble',
    de('1', '1000') && !de('1', '1000').alerta && de('1', '1000').liquidado.includes('2026-11-15') && de('1', '1000').liquidado.includes('2026-11-30'), de('1', '1000'));
  assert('11: una paga partida en dos tipos de pago se suma antes de comparar', de('1', '1800') && !de('1', '1800').alerta, de('1', '1800'));
  assert('11: valor cargado distinto de lo liquidado en la paga: para revisar', de('2', '1000')?.alerta === true && de('2', '1000').cargado === 1000, de('2', '1000'));
  assert('11: los retroactivos no cuentan: si el importe cargado sólo está en un retroactivo, es distinto',
    de('3', '1000')?.alerta === true && !de('3', '1000').liquidado.includes('1.000,00'), de('3', '1000'));
  const avisos = r.filas.filter(x => x.aviso);
  assert('11: el valor que no se usa es UN aviso por concepto (no una alerta por legajo), con los legajos adentro',
    avisos.length === 1 && avisos[0].legajo === '' && !avisos[0].alerta && avisos[0].quien === 'Concepto 1900 MARCA VIEJA'
    && avisos[0].obs.includes('2 legajos') && avisos[0].obs.includes('4 (1,00, cargado desde ') && avisos[0].obs.includes('6 (1,00, cargado desde '), avisos);
  assert('11: un valor cargado en cero cuyo concepto no tiene importe es igual, no "sin uso"', de('4', '1800') && !de('4', '1800').alerta && !de('4', '1800').aviso);
  assert('11: sólo la fase de alta vigente: el valor de una fase vieja no se compara', r.filas.filter(x => x.legajo === '5').length === 1 && !de('5', '1000').alerta && de('5', '1000').cargado === 1000, delLegajo(r, '5'));
  assert('11: sin paga del mes dentro de la vigencia del valor no se compara', delLegajo(r, '7').length === 0 && r.conteos.detalle['sin paga del mes dentro de la vigencia'] === 1, r.conteos.detalle);
  assert('11: lo que no entra queda contado (no vigente, sin paga, fase vieja, sin columna, valor vacío)',
    r.conteos.detalle['no vigente en el mes'] === 1 && r.conteos.detalle['legajo sin paga en el mes'] === 1 && r.conteos.detalle['fase de alta vieja'] === 1
    && r.conteos.detalle['concepto sin columna en el acumulado (no comparable)'] === 1 && r.conteos.detalle['valor vacío o ilegible (no se toma como cero)'] === 1, r.conteos.detalle);
  assert('11: unidades en legajos: 6 comparados, 2 para revisar; los conteos por valor van aparte',
    r.conteos.evaluados === 6 && r.conteos.alertas === 2 && r.conteos.iguales === 4 && r.conteos.distintos === 2 && r.conteos.sinUso === 2 && r.conteos.conceptosSinUso === 1, r.conteos);
  assert('11: las notas dicen "por paga, sin retroactivos" y lo que falta', r.notas.some(n => n.includes('por paga (sin retroactivos), nunca contra la suma del mes')) && r.notas.some(n => n.startsWith('[FALTA:')));

  // Sólo avisos: no hay legajos para revisar, pero el control no sale verde (amarillo como mínimo,
  // criterio de Guille del 05/12/2026) y el aviso dice desde cuándo está cargado cada valor.
  const soloAviso = correr(runM4pForzados, { ...FORZ_TABLAS, val_fase_alta: [forz('1', '1000', '1000.0000'), forz('4', '1900', '1.0000')] });
  const s = summarizeM4pForzados(soloAviso);
  const av = soloAviso.filas.find(f => f.aviso);
  assert('11: con sólo un valor sin uso no hay legajos para revisar, y el semáforo queda en amarillo con el aviso a la vista',
    soloAviso.conteos.alertas === 0 && s.unitsWithDiff === 0 && semaforoTierOf(s) === 'warn' && s.headline.includes('1 concepto con un valor cargado que no se usa'), s.headline);
  assert('11: el aviso del valor sin uso dice desde cuándo está cargado', !!av && /cargado desde \d{4}-\d{2}-\d{2}/.test(av.obs) && !!av.desde, av);
  const todoBien = correr(runM4pForzados, { ...FORZ_TABLAS, val_fase_alta: [forz('1', '1000', '1000.0000')] });
  assert('11: todo igual sale verde', semaforoTierOf(summarizeM4pForzados(todoBien)) === 'ok' && !todoBien.fueraDeLegajo.length);

  // Sin fases_alta corre con menos, y lo dice antes y después de correr.
  const { fases_alta: _fa, ...sinFases } = FORZ_TABLAS;
  const ev = evaluarNecesidades('m4p_forzados', { tablas: sinFases }, armarPaquete(sinFases), '2026-11');
  const sf = correr(runM4pForzados, sinFases);
  assert('11: sin fases_alta queda "listo con menos" y compara también la fase vieja',
    ev.estado === 'listo_con_menos' && sf.sinMirar?.length === 1 && sf.filas.filter(x => x.legajo === '5').length === 2 && !sf.conteos.detalle['fase de alta vieja'], { ev, sinMirar: sf.sinMirar });
  const { val_fase_alta: _v, ...sinTabla } = FORZ_TABLAS;
  {
    // Reingreso ya cargado cuando se bajó el paquete (PQA-11): la fase que vale en noviembre es la vieja.
    const reing = correr(runM4pForzados, { conceptos: CONCEPTOS, rl_columnas: RL,
      fases_alta: [{ ID_EMPLEADO: '1', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-11-30 00:00:00' }, { ID_EMPLEADO: '1', FEC_ALTA_EMPLEADO: '2026-12-15 00:00:00', FEC_BAJA: '' }],
      val_fase_alta: [{ ID_EMPLEADO: '1', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', ID_CONCEPTO: '1000', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', VALOR: '1200' }],
      acumulado_largo: [fila('1', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000)] });
    assert('11: una fase que empieza después del mes no tapa a la del mes: el valor distinto sale',
      reing.conteos.evaluados === 1 && reing.conteos.alertas === 1, reing.conteos);
  }
  {
    // El sueldo cargado que Meta4 rehace con otro concepto: no coincide en ningún legajo → un aviso, no una marca por legajo.
    const legs = ['1', '2', '3', '4'];
    const FORMULA = "' toma el valor\nsi ##74 <> 1 o #52 = 99 entonces acaba(0)\nsdo = @1800 / 1.10\nacaba(redoncent(sdo))";
    const armar = ({ formula = FORMULA, cuantos = 4, ini = '2025-03-01', pagado = () => 900, extra = [] } = {}) => correr(runM4pForzados, {
      conceptos: CONCEPTOS, rl_columnas: RL, fases_alta: legs.map(l => fase(l, '2020-01-01')),
      ...(formula === null ? {} : { formulas_vigentes: [{ ID_CONCEPTO: '1000', LONG_INFO: formula }] }),
      acumulado_largo: legs.map(l => fila(l, '2026-11-28', '2026-11-01', 'IMP_SUELDO', pagado(l))),
      val_fase_alta: [...legs.slice(0, cuantos).map(l => forz(l, '1000', '1000.0000', { ini })), ...extra] });
    const r = armar(), s = summarizeM4pForzados(r);
    assert('11: el valor que Meta4 calcula con otros conceptos y no coincide en ningún legajo es UN aviso por concepto',
      r.filas.filter(x => x.aviso).length === 1 && r.filas.every(x => !x.alerta) && r.filas.find(x => x.aviso).quien === 'Concepto 1000 SUELDO BASICO' && r.filas.find(x => x.aviso).obs.includes('4 legajos'), r.filas);
    assert('11: y cada legajo conserva su fila, con lo cargado, lo liquidado y por qué no se marca',
      legs.every(l => delLegajo(r, l).length === 1 && delLegajo(r, l)[0].cargado === 1000 && delLegajo(r, l)[0].liquidado.includes('900,00') && delLegajo(r, l)[0].obs.includes('ver el aviso')), r.filas);
    assert('11: ese aviso no suma legajos para revisar y deja el control en amarillo, nunca en verde',
      r.conteos.alertas === 0 && r.conteos.evaluados === 4 && r.conteos.distintos === 4 && s.unitsWithDiff === 0 && semaforoTierOf(s) === 'warn', { c: r.conteos, h: s.headline });
    assert('11: la nota dice cuántos distintos fueron a un aviso', r.notas.some(n => n.includes('4 distintos (4 en un aviso por concepto')), r.notas);
    const porLegajo = (x, n) => x.conteos.alertas === n && x.conteos.conceptosNuncaCoinciden === 0;
    assert('11: si en un legajo coincide, los demás se marcan uno por uno', porLegajo(armar({ pagado: l => (l === '4' ? 1000 : 900) }), 3));
    assert('11: con dos legajos no alcanza para decirlo: se marcan', porLegajo(armar({ cuantos: 2 }), 2));
    assert('11: valores cargados este mes: puede ser un aumento que no se pagó, se marcan', porLegajo(armar({ ini: '2026-11-01' }), 4));
    // Fórmulas que pagan el valor cargado aunque nombren otros conceptos: se marca por legajo.
    for (const [que, formula] of Object.entries({
      'otro concepto sólo decide si paga': 'si ##74 <> 1 o #52 = 99 entonces acaba(0)\nacaba(redoncent(#1000))',
      'la condición viene en dos renglones': 'si ##74 <> 1 o\r\n#52 = 99\r\nentonces acaba(0)\r\nacaba(#1000)',
      'el indicador se guarda antes en una variable': 'ind = #52\nsi ind = 99 entonces acaba(0)\nacaba(#1000)',
      'otro concepto sólo en un mientras': 'x = 0\nmientras #52 > x\nx = x + 1\nfin mientras\nacaba(#1000)',
      'proporcional a días del valor cargado': 'dias = 30 - #110\nacaba(#1000 / 30 * dias)',
      'el valor cargado pasa por una variable': 'sdo = #1000\ndias = #400\nacaba(sdo * dias / 30)',
      'el valor cargado se proporciona sobre la misma variable': 'valor = #1000\naus = #100 + #110\nsi #205 = "1" entonces valor = valor / 30 * (30 - aus)\nsi valor <> 0 entonces acaba(valor)\nacaba(0)',
      'lee el valor de la fase de alta': 'valor = VAL_FASE_ALTA.VALOR[1]\nacaba(valor * #400 / 30)',
      'sigue de lo que ya valía': 'acaba(RESULTADO * #675)',
      'sólo en un comentario': "' antes era @1800 / 1.10\nacaba(#1000)",
      'no hace ninguna cuenta': '',
    })) assert(`11: si ${que}, la fórmula paga lo cargado y se marca por legajo`, porLegajo(armar({ formula }), 4));
    for (const [que, formula] of Object.entries({
      'arranca con el valor cargado y lo pisa': "sdo = @1000\r\nsi #52 = 1 entonces\r\n  sdo = @1800 / 1.24\r\nsino\r\n  sdo = @1800 / 1.10\r\nfin si\r\nacaba(redoncent(sdo))",
      'multiplica precio por unidades': 'si ##74 <> 1 entonces acaba(0)\nprecio = #3018\nunid = #4460 - #3550\nacaba(precio * unid)acaba(RedonCent(RESULTADO))',
      'devuelve otro concepto': 'si @@74 <> 1 y @@74 <> 9 entonces acaba(0)\nacaba(#1516)\nacaba(RedonCent(RESULTADO))',
      'tiene otra condición después de un fin si': 'si #52 = 1 entonces\nx = 1\nfin si\nsdo = @1800 / 1.10\nsi x = 1 entonces\nx = 2\nfin si\nacaba(sdo)',
      'asigna el resultado': 'RESULTADO = #1516 * 2',
    })) assert(`11: si ${que}, es un aviso`, armar({ formula }).conteos.conceptosNuncaCoinciden === 1);
    const partida = correr(runM4pForzados, { conceptos: CONCEPTOS, rl_columnas: RL, fases_alta: legs.map(l => fase(l, '2020-01-01')),
      formulas_vigentes: [{ ID_CONCEPTO: '1000', LONG_INFO: 'acaba(#10' }, { ID_CONCEPTO: '1000', LONG_INFO: '00)' }],
      acumulado_largo: legs.map(l => fila(l, '2026-11-28', '2026-11-01', 'IMP_SUELDO', 900)), val_fase_alta: legs.map(l => forz(l, '1000', '1000', { ini: '2025-01-01' })) });
    assert('11: una fórmula partida en dos filas se lee pegada', porLegajo(partida, 4));
    const conNuevo = armar({ cuantos: 3, extra: [forz('4', '1000', '1000.0000', { ini: '2026-11-01' })] });
    assert('11: con el aviso, el valor cargado este mes se sigue marcando: puede ser un aumento que no se pagó',
      conNuevo.conteos.conceptosNuncaCoinciden === 1 && conNuevo.conteos.alertas === 1 && delLegajo(conNuevo, '4')[0].alerta, conNuevo.conteos);
    assert('11: sin las fórmulas en el paquete, se marcan', porLegajo(armar({ formula: null }), 4));
    const cero = armar({ cuantos: 3, pagado: l => (l === '4' ? 0 : 900), extra: [forz('4', '1000', '0.0000', { ini: '2025-03-01' })] });
    assert('11: un valor en cero que coincide con cero no cuenta como coincidencia', cero.conteos.conceptosNuncaCoinciden === 1 && cero.conteos.alertas === 0, cero.conteos);
    const mezcla = armar({ extra: [forz('1', '1900', '5.0000')] });
    assert('11: conviven el aviso de no coincide y el de valor sin uso', mezcla.filas.filter(x => x.aviso).length === 2 && mezcla.fueraDeLegajo.length === 2, mezcla.fueraDeLegajo);
  }
  assert('11: sin val_fase_alta no corre y dice qué falta', correr(runM4pForzados, sinTabla).error?.includes('val_fase_alta'));
}

// ── 22 Contabilidad desglosada ──────────────────────────────────────────────

const linea = (legajo, pago, concepto, debe, haber) => ({
  ID_SOCIEDAD: 'S1', ID_EMPLEADO: legajo, FEC_PAGO: `${pago} 00:00:00`, ID_CONCEPTO: concepto, DEBE: debe === '' ? '' : String(debe), HABER: haber === '' ? '' : String(haber),
});
/** Las líneas de una paga que balancea: sueldo al debe, neto y un descuento al haber. */
const asiento = (legajo, pago, bruto, neto, concNeto = '9000') => [
  linea(legajo, pago, '1000', bruto, '0.0000'), linea(legajo, pago, concNeto, '0.0000', neto), linea(legajo, pago, '6005', '', bruto - neto),
];
const liq = (legajo, pago, neto, col = 'IMP_NETO') => [fila(legajo, pago, `${pago.slice(0, 7)}-01`, 'IMP_SUELDO', 1000), fila(legajo, pago, `${pago.slice(0, 7)}-01`, col, neto)];
const DESG_TABLAS = {
  conceptos: CONCEPTOS, rl_columnas: RL,
  acumulado_largo: [
    ...liq('1', '2026-11-28', 800),
    // 2: el neto de la paga se arma con dos imputaciones (la del mes y un retroactivo): se suman.
    fila('2', '2026-11-28', '2026-11-01', 'IMP_NETO', 700), fila('2', '2026-11-28', '2026-10-01', 'IMP_NETO', 100),
    ...liq('3', '2026-11-28', 800),
    ...liq('4', '2026-11-28', 800),
    // 5: cobró además un anticipo el 10, que no está en la desglosada.
    ...liq('5', '2026-11-28', 800), ...liq('5', '2026-11-10', 300),
    // 6: neto en cero y sin línea de neto: no hay nada que cruzar.
    ...liq('6', '2026-11-28', 0),
    // Mes anterior: fuera del control.
    ...liq('1', '2026-10-28', 800),
  ],
  contab_desg: [
    ...asiento('1', '2026-11-28', 1000, 800),
    ...asiento('2', '2026-11-28', 1000, 800),
    ...asiento('3', '2026-11-28', 1000, 750),                                  // el neto de la desglosada no es el liquidado
    linea('4', '2026-11-28', '1000', 1000, 0), linea('4', '2026-11-28', '6005', 0, 1000),   // sin línea de neto
    ...asiento('5', '2026-11-28', 1000, 800),
    linea('6', '2026-11-28', '1000', 1000, 0), linea('6', '2026-11-28', '6005', 0, 1000),
    ...asiento('1', '2026-10-28', 1000, 800),
    linea('99', '2026-11-28', '1000', 5000, 0),                                // legajo que no está en el acumulado: otra empresa
  ],
};

{
  // El 99 es de la empresa B y la extracción se pidió para la A: es de otra empresa, comprobado.
  const r = correr(runM4pDesglosada, { ...DESG_TABLAS, hist_empresas_base: hist(['99'], 'B') }, { empresaExtraccion: 'A' });
  const de = (l) => r.filas.filter(x => x.legajo === l);
  assert('22: debe = haber por fecha de pago: la paga que balancea no se marca', r.conteos.pagos === 1 && r.conteos.sinBalancear === 0, r.conteos);
  assert('22: el neto de la desglosada (haber − debe) igual al liquidado no se marca', de('1').length === 1 && !de('1')[0].alerta && de('1')[0].netoDesglosada === 800 && de('1')[0].diferencia === 0, de('1'));
  assert('22: el neto liquidado de la paga suma todas sus imputaciones (consolidación por legajo y pago)', !de('2')[0].alerta && de('2')[0].netoLiquidado === 800, de('2'));
  assert('22: neto de la desglosada distinto del liquidado: para revisar, con la diferencia', de('3')[0].alerta && de('3')[0].diferencia === -50, de('3'));
  assert('22: neto liquidado sin línea de neto en la desglosada: para revisar; no se toma como cero',
    de('4')[0].alerta && de('4')[0].netoDesglosada === null && de('4')[0].diferencia === null && de('4')[0].obs.includes('sin línea de neto'), de('4'));
  const avisos = r.filas.filter(x => x.aviso);
  assert('22: una paga del mes que no está en la desglosada es un aviso por paga, no una alerta por legajo',
    avisos.length === 1 && avisos[0].legajo === '' && avisos[0].quien === 'Paga del 2026-11-10' && !avisos[0].alerta && avisos[0].netoLiquidado === 300
    && de('5').length === 1 && !de('5')[0].alerta, avisos);
  assert('22: un legajo con neto cero y sin línea de neto no entra', de('6').length === 0);
  assert('22: sólo las líneas con pago en el mes y de legajos del acumulado; las de otra empresa se cuentan y se dicen',
    r.conteos.lineas === 16 && r.notas.some(n => n.includes('1 línea de legajos de otra empresa')), { lineas: r.conteos.lineas, notas: r.notas });
  assert('22: unidades en legajos: 5 cruzados, 2 con diferencia', r.conteos.evaluados === 5 && r.conteos.alertas === 2 && r.conteos.pagasSinDesglosada === 1, r.conteos);
  assert('22: deja dicho que falta el lector del asiento', r.notas.some(n => n.startsWith('[FALTA: lector del asiento')), r.notas);
  const s = summarizeM4pDesglosada(r);
  assert('22: el resumen cuenta legajos y nombra la paga sin desglosada', s.unit === 'legajo' && s.unitsTotal === 5 && s.unitsWithDiff === 2 && s.headline.includes('1 paga del mes que no está en la desglosada'), s.headline);

  // Debe distinto de haber: 1 peso de tolerancia.
  const bal = (extra) => correr(runM4pDesglosada, {
    ...DESG_TABLAS, acumulado_largo: liq('1', '2026-11-28', 800),
    contab_desg: [...asiento('1', '2026-11-28', 1000, 800), linea('1', '2026-11-28', '1000', extra, 0)],
  });
  const b1 = bal(0.9), b2 = bal(1.5);
  assert('22: debe y haber con menos de 1 peso de diferencia balancean (redondeo de la base)', b1.conteos.sinBalancear === 0 && !b1.fueraDeLegajo.length && semaforoTierOf(summarizeM4pDesglosada(b1)) === 'ok');
  const fb = b2.filas.find(x => x.quien === 'Paga del 2026-11-28');
  assert('22: una paga que no balancea por más de 1 peso sale para revisar y pinta rojo aunque ningún legajo tenga diferencia (criterio de Guille del 05/12/2026)',
    b2.conteos.sinBalancear === 1 && fb?.alerta && fb.diferencia === 1.5 && b2.conteos.alertas === 0 && b2.pisoRojo === true
    && semaforoTierOf(summarizeM4pDesglosada(b2)) === 'error' && summarizeM4pDesglosada(b2).headline.includes('no balancea'), fb);
  assert('22: si todas las pagas balancean no hay piso rojo', b1.pisoRojo === false && !summarizeM4pDesglosada(b1).semaforoFloor);

  // Contabilizado y sin ninguna paga (PQA-4): antes salía verde, como si fuera "de otra empresa".
  {
    const conSinPaga = { ...DESG_TABLAS, hist_empresas: hist(['1', '2']), acumulado_largo: liq('1', '2026-11-28', 800),
      contab_desg: [...asiento('1', '2026-11-28', 1000, 800), ...asiento('2', '2026-11-28', 6000, 5000)] };
    const sp = correr(runM4pDesglosada, conSinPaga);
    const f2 = sp.filas.filter(x => x.legajo === '2');
    assert('22: contabilizado y sin ninguna paga en el paquete sale para revisar, con el neto que se contabilizó',
      f2.length === 1 && f2[0].alerta && f2[0].netoDesglosada === 5000 && f2[0].netoLiquidado === null && f2[0].obs.includes('sin ninguna paga'), f2);
    assert('22: ese legajo cuenta como evaluado y para revisar, y nada dice "otra empresa"',
      sp.conteos.evaluados === 2 && sp.conteos.alertas === 1 && sp.conteos.sinBalancear === 0 && !sp.notas.some(n => n.includes('otra empresa')), { c: sp.conteos, n: sp.notas });
    const sinHist = correr(runM4pDesglosada, { ...conSinPaga, hist_empresas: hist(['1']) });
    assert('22: si no figura en la historia de empresas tampoco se da por hecho que es de otra: sale para revisar', sinHist.conteos.alertas === 1, sinHist.conteos);
    const otra = correr(runM4pDesglosada, { ...conSinPaga, hist_empresas_base: [...hist(['1'], 'A'), ...hist(['2'], 'B')] }, { empresaExtraccion: 'A' });
    assert('22: comprobado que es de otra empresa (extracción pedida para A, el legajo está en B), queda afuera y se dice',
      otra.conteos.alertas === 0 && otra.notas.some(n => n.includes('3 líneas de legajos de otra empresa')), { c: otra.conteos, n: otra.notas });
    const sinNetoSp = correr(runM4pDesglosada, { ...conSinPaga, contab_desg: [...asiento('1', '2026-11-28', 1000, 800), linea('2', '2026-11-28', '1000', 50, 50)] });
    assert('22: contabilizado sin paga y sin línea de neto también sale', sinNetoSp.filas.some(x => x.legajo === '2' && x.alerta && x.netoDesglosada === null), sinNetoSp.filas);
  }

  // Las líneas sin legajo (un total, una provisión) no son un empleado sin paga.
  for (const [cual, l] of [['vacío', ''], ['cero', '0'], ['ceros', '000']]) {
    const una = correr(runM4pDesglosada, { ...DESG_TABLAS, hist_empresas: hist(['1']), acumulado_largo: liq('1', '2026-11-28', 800),
      contab_desg: [...asiento('1', '2026-11-28', 1000, 800), linea(l, '2026-11-28', '7000', 200, 0)] });
    assert(`22: una línea con el legajo ${cual} se cuenta aparte y se dice: no es un contabilizado sin paga ni cambia el color`,
      una.conteos.evaluados === 1 && una.conteos.alertas === 0 && una.conteos.sinLegajo === 1 && una.conteos.sinBalancear === 0 && !una.filas.some(x => x.alerta)
      && una.notas.some(n => n.startsWith('1 línea de la desglosada sin legajo') && n.includes('debe 200,00')) && !una.notas[0].includes('sin ninguna paga')
      && semaforoTierOf(summarizeM4pDesglosada(una)) === 'ok', { c: una.conteos, n: una.notas, f: una.filas });
  }
  const contrapartida = correr(runM4pDesglosada, { ...DESG_TABLAS, hist_empresas: hist(['1']), acumulado_largo: liq('1', '2026-11-28', 800),
    contab_desg: [...asiento('1', '2026-11-28', 1000, 800), linea('1', '2026-11-28', '7000', 200, 0), linea('', '2026-11-28', '7001', 0, 200)] });
  assert('22: si la paga no balancea pero sí con la línea sin legajo, lo dice', contrapartida.conteos.sinBalancear === 1
    && contrapartida.filas.find(x => x.quien === 'Paga del 2026-11-28')?.obs.endsWith('Con la línea sin legajo de esa paga sí balancea.'), contrapartida.filas);
  const soloSinLeg = correr(runM4pDesglosada, { ...DESG_TABLAS, contab_desg: [linea('', '2026-11-28', '7000', 200, 200)] });
  assert('22: si todas las líneas del mes vienen sin legajo, no hay nada que medir y se dice', !!soloSinLeg.sinDato && soloSinLeg.sinDato.includes('1 línea no tiene legajo'), soloSinLeg.sinDato);

  // Sin líneas en el mes: no hay nada que medir (el cliente no tiene contabilidad de nómina).
  const vacio = correr(runM4pDesglosada, { ...DESG_TABLAS, contab_desg: asiento('1', '2026-10-28', 1000, 800) });
  assert('22: sin líneas con pago en el mes dice que no hay nada que medir, y no sale verde',
    !!vacio.sinDato && vacio.sinDato.includes('no tiene líneas con pago en el mes') && semaforoTierOf(summarizeM4pDesglosada(vacio)) === 'warn', vacio.sinDato);

  // La desglosada no tiene la línea del neto: se controla sólo el balance y se dice.
  const sinNeto = correr(runM4pDesglosada, { ...DESG_TABLAS, acumulado_largo: liq('4', '2026-11-28', 800),
    contab_desg: [linea('4', '2026-11-28', '1000', 1000, 0), linea('4', '2026-11-28', '6005', 0, 1000)] });
  assert('22: sin ninguna línea del neto controla sólo debe = haber, lo dice con [FALTA] y no sale verde',
    sinNeto.conteos.evaluados === 0 && sinNeto.conteos.pagos === 1 && sinNeto.notas.some(n => n.includes('no tiene líneas del concepto 9000'))
    && sinNeto.fueraDeLegajo.some(t => t.includes('sólo se controló debe = haber')) && semaforoTierOf(summarizeM4pDesglosada(sinNeto)) === 'warn', sinNeto.notas);

  // Un importe ilegible no es cero.
  const ileg = correr(runM4pDesglosada, { ...DESG_TABLAS, acumulado_largo: liq('1', '2026-11-28', 800),
    contab_desg: [...asiento('1', '2026-11-28', 1000, 800), linea('1', '2026-11-28', '1000', '1.000,00', 0)] });
  assert('22: una línea con el importe ilegible queda afuera, se dice y el control no sale verde; el vacío sí es cero',
    ileg.conteos.lineas === 3 && ileg.conteos.sinBalancear === 0 && ileg.notas.some(n => n.includes('ilegible')) && semaforoTierOf(summarizeM4pDesglosada(ileg)) === 'warn', ileg.notas);

  // Parámetro neto_por_concepto: el neto del cliente es otro concepto.
  const otroNeto = {
    ...DESG_TABLAS,
    acumulado_largo: [...liq('1', '2026-11-28', 800, 'IMP_NETO2'), fila('1', '2026-11-28', '2026-11-01', 'IMP_NETO', 0)],
    contab_desg: asiento('1', '2026-11-28', 1000, 800, '8450'),
  };
  const conParam = correr(runM4pDesglosada, otroNeto, { parametros: { cliente: { neto_por_concepto: 8450 }, motivos: { neto_por_concepto: 'paga el neto por el 8450' } } });
  assert('22 parámetro neto_por_concepto: la línea del neto y el neto liquidado se leen del concepto del cliente, y sale como específico',
    conParam.conteos.evaluados === 1 && conParam.conteos.alertas === 0 && conParam.filas[0].netoDesglosada === 800 && conParam.filas[0].especifico === true
    && conParam.parametrosCliente.length === 1 && conParam.parametrosCliente[0].valor === 8450 && conParam.parametrosCliente[0].motivo === 'paga el neto por el 8450', conParam.parametrosCliente);
  const sinParam = correr(runM4pDesglosada, otroNeto);
  assert('22 sin el parámetro: busca el 9000, no lo encuentra en la desglosada y lo dice (no inventa el neto)',
    sinParam.conteos.evaluados === 0 && sinParam.notas.some(n => n.includes('no tiene líneas del concepto 9000')), sinParam.notas);
  const porEmpresa = correr(runM4pDesglosada, { ...otroNeto, hist_empresas: hist(['1'], 'B') },
    { parametros: { empresas: { B: { neto_por_concepto: 8450 } } } });
  assert('22 parámetro por empresa: vale para los legajos de esa empresa', porEmpresa.conteos.evaluados === 1 && porEmpresa.conteos.alertas === 0 && porEmpresa.parametrosCliente[0]?.origen === 'empresa B', porEmpresa.parametrosCliente);

  // Si el neto no tiene columna en el acumulado, la pantalla pide el concepto del neto.
  const sinCol = { ...DESG_TABLAS, conceptos: CONCEPTOS.filter(c => c.ID_CONCEPTO !== '9000') };
  const ev = evaluarNecesidades('m4p_desglosada', { tablas: sinCol }, armarPaquete(sinCol), '2026-11');
  assert('22: sin el concepto del neto queda en "necesita un dato" (el concepto del neto) y no corre', ev.estado === 'necesita_dato' && ev.pide.join() === 'neto' && !!correr(runM4pDesglosada, sinCol).error, ev);
  const { contab_desg: _c, ...sinTabla } = DESG_TABLAS;
  assert('22: sin contab_desg no corre y dice qué falta', correr(runM4pDesglosada, sinTabla).error?.includes('contab_desg'));

  // Base con varias empresas: con corte, sólo las líneas de los legajos de la empresa a la fecha del pago.
  const multi = {
    ...DESG_TABLAS, hist_empresas: [...hist(['1'], 'A'), ...hist(['2'], 'B')],
    acumulado_largo: [...liq('1', '2026-11-28', 800), ...liq('2', '2026-11-28', 800)],
    contab_desg: [...asiento('1', '2026-11-28', 1000, 800), ...asiento('2', '2026-11-28', 1000, 500), linea('2', '2026-11-28', '1000', 77, 0)],
  };
  const soloA = correr(runM4pDesglosada, multi, { empresas: ['A'] });
  assert('22 con corte por empresa: el balance y el neto se miran sólo sobre la empresa elegida',
    soloA.conteos.evaluados === 1 && soloA.conteos.alertas === 0 && soloA.conteos.sinBalancear === 0 && soloA.conteos.lineas === 3
    && soloA.notas.some(n => n.includes('4 líneas de legajos de otra empresa')), soloA.notas);
}

// ── Correcciones de la auditoría (05/12/2026) ────────────────────────────────

{
  // 1. Filas del acumulado por concepto (RC): el portero las escribe con la
  //    columna vacía y el número de concepto. El 2500 no tiene columna.
  const rc = (legajo, pago, imput, concepto, valor) => ({ ...fila(legajo, pago, imput, '', valor), tabla: 'M4T_ACUMULADO_RC', id_concepto: String(concepto) });
  const conc = [...CONCEPTOS, { ID_CONCEPTO: '2500', NOMBRE_LARGO: 'PREMIO POR CONCEPTO', N_ACUMULADO: '' }];
  const acumulado = [
    fila('1', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), rc('1', '2026-11-28', '2026-11-01', 2500, 90),
    fila('2', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), rc('2', '2026-11-28', '2026-11-01', 2500, 100),
    fila('3', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), rc('3', '2026-11-28', '2026-11-01', 1700, 1),
    fila('4', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000),
    rc('5', '2026-11-28', '2026-11-01', 2500, 100),               // legajo que sólo tiene filas por concepto
  ];
  const tablasRc = {
    conceptos: conc, rl_columnas: RL, acumulado_largo: acumulado,
    formulas_vigentes: [{ ID_CONCEPTO: '2500', LONG_INFO: 'valor = #1500' }],
    val_incidencia: [nov('1', '1500', '2026-11-01', '', '10.0000'), nov('3', '1700', '2026-11-01', '', '1.0000'), nov('4', '1500', '2026-11-01', '', '10.0000')],
    val_fase_alta: [forz('1', '2500', '100.0000'), forz('2', '2500', '100.0000'), forz('5', '2500', '100.0000'), forz('4', '1500', '5.0000')],
    fases_alta: ['1', '2', '3', '4', '5'].map(l => fase(l, '2020-01-01')),
  };
  const p = armarPaquete(tablasRc);
  assert('RC: las filas por concepto se guardan aparte y los controles por columna no las ven',
    p.entradasRc('1', '2026-11').length === 1 && p.entradasRc('1', '2026-11')[0].concs.get('2500') === 90 && p.conceptosRc.has('2500')
    && p.entradas('1', '2026-11').every(t => [...t.cols.keys()].join() === 'IMP_SUELDO') && !p.liquidados('2026-11').includes('5') && p.ilegibles === 0,
    { liquidados: p.liquidados('2026-11') });
  const r9 = correr(runM4pNovedades, tablasRc);
  assert('RC en el 09: la novedad liquidada en un concepto sin columna (guardado por número de concepto) sale liquidada',
    delLegajo(r9, '1')[0]?.alerta === false && delLegajo(r9, '1')[0].liquidado === '2500: 90,00', delLegajo(r9, '1'));
  assert('RC en el 09: una novedad que nadie usa pero se guarda por número de concepto es evaluable, y está liquidada',
    delLegajo(r9, '3')[0]?.alerta === false && r9.conteos.noEvaluables === 0, delLegajo(r9, '3'));
  assert('RC en el 09: sin fila por concepto sigue saliendo "cargada y no liquidada"', delLegajo(r9, '4')[0]?.alerta === true);
  const r11 = correr(runM4pForzados, tablasRc);
  const f = (l) => r11.filas.find(x => x.legajo === l && x.concepto.startsWith('2500 '));
  assert('RC en el 11: el valor cargado en un concepto sin columna se compara contra la fila por concepto: distinto',
    f('1')?.alerta === true && f('1').liquidado.includes('90,00'), f('1'));
  assert('RC en el 11: e igual cuando coincide', f('2')?.alerta === false);
  assert('RC en el 11: un legajo que sólo tiene filas por concepto tiene paga en el mes (como en el script)', f('5')?.alerta === false && !r11.conteos.detalle['legajo sin paga en el mes'], r11.conteos.detalle);
  assert('11: la nota de "concepto sin columna (no comparable)" nombra el concepto',
    r11.conteos.detalle['concepto sin columna en el acumulado (no comparable)'] === 1 && r11.notas.some(n => n.includes('no comparables: 1500 IMPORTE BONO (1)')), r11.notas);
  const csv = (name, text) => ({ name, text: async () => text });
  const carga = await leerCarga([csv('acumulado_largo.csv',
    'legajo;fec_pago;fec_imputacion;tp_pago;tabla;columna;id_concepto;valor\n1;2026-11-28;2026-11-01;1;RL;IMP_SUELDO;1000;1000.0000\n1;2026-11-28;2026-11-01;1;M4T_ACUMULADO_RC;;2500;90.0000\n')]);
  assert('RC: el lector del paquete guarda la fila sin columna por su número de concepto (antes la descartaba)',
    carga.tablas.acumulado_largo.porConcepto.size === 1 && [...carga.tablas.acumulado_largo.porConcepto.values()][0].concs.get('2500') === 90
    && carga.tablas.acumulado_largo.entradas.size === 1 && carga.tablas.acumulado_largo.length === 2);

  // 2. 11: un valor cargado vacío o ilegible sale con el legajo, para revisar.
  const vacio = correr(runM4pForzados, { ...FORZ_TABLAS, val_fase_alta: [forz('1', '1000', '1000.0000'), forz('4', '1000', ''), forz('6', '1000', '1.000,00')] });
  const fv = vacio.filas.filter(x => x.obs.includes('vacío o ilegible'));
  assert('11: el valor cargado vacío o ilegible es una fila con su legajo, cuenta como alerta y el control no queda verde',
    fv.length === 2 && fv.map(x => x.legajo).join() === '4,6' && fv.every(x => x.alerta && x.cargado === null) && fv[1].obs.includes('"1.000,00"')
    && vacio.conteos.alertas === 2 && vacio.conteos.evaluados === 3 && semaforoTierOf(summarizeM4pForzados(vacio)) !== 'ok', fv);

  // 3. 09: lo que no entra queda contado en una nota; la fecha de inicio vacía o ilegible, a la vista.
  const sinIni = correr(runM4pNovedades, { ...NOV_TABLAS, val_incidencia: [
    nov('1', '1500', '2026-11-01', '', '100.0000'), nov('2', '1500', '', '', '100.0000'),
    { ...nov('2', '1500', '', '', '100.0000'), FEC_INICIO: '01/11/2026' }, nov('5', '1500', '2026-09-01', '2026-10-31', '100.0000'), nov('5', '1500', '2026-11-01', '', '0.0000')] });
  assert('09: una novedad con la fecha de inicio vacía o ilegible no se descarta callada: se cuenta en una nota',
    sinIni.notas.some(n => n.startsWith('2 novedades de val_incidencia con la fecha de inicio vacía o ilegible'))
    && sinIni.notas.some(n => n.includes('1 con vigencia fuera del mes, 1 con valor cero o vacío, 2 sin fecha de inicio')) && delLegajo(sinIni, '2').length === 0, sinIni.notas);

  // 4. Tolerancias como el script: se compara la diferencia sin redondear cada lado.
  const borde11 = (liquidado) => correr(runM4pForzados, { ...FORZ_TABLAS,
    acumulado_largo: [fila('1', '2026-11-28', '2026-11-01', 'IMP_ADIC', liquidado)], val_fase_alta: [forz('1', '1800', '0.0700')] }).filas[0];
  assert('11 borde: 0,07 cargado contra 0,06 liquidado es un centavo justo: igual (el float crudo daba distinto)', borde11('0.0600')?.alerta === false, borde11('0.0600'));
  assert('11 borde: 0,07 contra 0,0599 pasa el centavo: distinto', borde11('0.0599')?.alerta === true);
  const sinUsoBorde = correr(runM4pForzados, { ...FORZ_TABLAS,
    acumulado_largo: [fila('1', '2026-11-28', '2026-11-01', 'IMP_SUELDO', 1000), fila('1', '2026-11-28', '2026-11-01', 'IMP_ADIC', '0.0040')], val_fase_alta: [forz('1', '1800', '50.0000')] });
  assert('11 borde: un importe liquidado de 0,004 no es cero: el valor es distinto, no "sin uso"', sinUsoBorde.conteos.distintos === 1 && sinUsoBorde.conteos.sinUso === 0, sinUsoBorde.conteos);
  const borde22 = (netoDesg, extraDebe = 0) => correr(runM4pDesglosada, { ...DESG_TABLAS, acumulado_largo: liq('1', '2026-11-28', 800),
    contab_desg: [linea('1', '2026-11-28', '1000', 1000 + extraDebe, 0), linea('1', '2026-11-28', '9000', 0, netoDesg), linea('1', '2026-11-28', '6005', 0, 1000 - netoDesg)] });
  assert('22 borde: neto con 0,01 de diferencia no se marca', borde22(800.01).conteos.alertas === 0);
  assert('22 borde: neto con 0,014 de diferencia se marca (no se redondea cada lado antes de comparar)', borde22(800.014).conteos.alertas === 1, borde22(800.014).filas);
  assert('22 borde: debe y haber con 1,00 de diferencia balancean', borde22(800, 1).conteos.sinBalancear === 0);
  assert('22 borde: con 1,004 no balancean (no se redondea la diferencia a centavos)', borde22(800, 1.004).conteos.sinBalancear === 1);
}

// ── Planilla: columnas y escape ─────────────────────────────────────────────

{
  const comunes = { legajo: { key: 'legajo' }, obs: { key: 'obs' }, sug: { key: 'sugerencia' } };
  for (const id of Object.keys(COLUMNAS_ENTREGABLES)) {
    const cols = COLUMNAS_ENTREGABLES[id](comunes);
    assert(`${id}: la planilla empieza por el legajo y termina con observación y sugerencia`,
      cols[0].key === 'legajo' && cols.at(-2).key === 'obs' && cols.at(-1).key === 'sugerencia' && cols.slice(1, -2).every(c => typeof c.cell === 'function' && typeof c.csv === 'function'));
  }
  const col = COLUMNAS_ENTREGABLES.m4p_novedades(comunes).find(c => c.key === 'novedad');
  assert('planilla: el nombre del concepto (viene de la base) entra escapado al HTML', col.cell({ novedad: '1500 <b>BONO</b>' }) === '1500 &lt;b&gt;BONO&lt;/b&gt;');
  const imp = COLUMNAS_ENTREGABLES.m4p_desglosada(comunes).find(c => c.key === 'netoDesglosada');
  assert('planilla: un importe que no existe sale como "—" y vacío en el CSV, no como cero', imp.cell({ netoDesglosada: null }) === '—' && imp.csv({ netoDesglosada: null }) === '' && imp.csv({ netoDesglosada: 0 }) === '0,00');
}

assert(`legajosAlerta: ${corridasRevisadas()} corridas revisadas, ninguna con conteo incoherente`, corridasRevisadas() > 0, corridasRevisadas());

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
