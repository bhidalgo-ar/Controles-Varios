// gananciasRecalculo.test.js — Ganancias: el impuesto recalculado, contra los meses anteriores y el SIRADIG de Axton
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/gananciasRecalculo.test.js
//
// Contrato: specs/importador-paquete-axton.md, «Ganancias». Los datos son inventados; lo que se reproduce es la forma de los
// reportes. Las tablas de ARCA son las publicadas para 2026 y van escritas acá, no leídas del módulo.

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;
globalThis.document = { addEventListener: () => {} };

const { leerCarpetaAxton, leerArchivoAxton } = await import('./js/parsers/axtonPaqueteParser.js');
const { armarTablasAxton, evaluarAxton, resultadoEnAxton } = await import('./js/controls/axtonPaquete.js');
const { armarPaquete, columnasDe, summarizeM4pGananciasImpuesto, summarizeM4pGananciasVariaciones } = await import('./js/controls/meta4Paquete.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { columnasFiscal } = await import('./js/controls/meta4PaqueteFiscal.js');
const { impuestoDeEscala } = await import('./js/controls/gananciasTablas.js');
const { recalcular } = await import('./js/controls/gananciasImpuesto.js');
const { NOV, NOMBRES, r2, cuil, xlsx, formulario, control, xml, zip } = await import('./tests/helpers/ganancias.js');

let ok = 0, fail = 0;
function assert(desc, val, extra) {
  if (val) { console.log('✓', desc); ok++; }
  else     { console.error('✗', desc, extra === undefined ? '' : JSON.stringify(extra)); fail++; }
}
const cerca = (a, b) => Math.abs(a - b) < 0.015;

// ── Tablas de ARCA 2026, acumuladas a noviembre ─────────────────────────────
const DOCEAVA = 2457313.87;                       // (mínimo + especial) / 12
/** La escala de noviembre en el tramo del 19 %: 957.266,69 fijo sobre 8.881.855,86. */
const escalaNov = (sujeta) => r2(957266.69 + 0.19 * (sujeta - 8881855.86));

{
  const c = recalcular({ anio: 2026, mes: 11, bruto: 48945080.26, aportes: 7000000, generales: 0, cargas: 0 });
  assert('la cuenta de noviembre a mano: sujeta 10.000.000 e impuesto 1.169.714,08', cerca(c.sujeta, 10000000) && cerca(c.doceava, DOCEAVA) && cerca(c.determinado, 1169714.08) && cerca(escalaNov(10000000), 1169714.08), c);
  const chico = recalcular({ anio: 2026, mes: 11, bruto: 20000000, aportes: 3400000, generales: 0, cargas: 0 });
  assert('un sueldo que no llega al mínimo da cero, no negativo', chico.sujeta === 0 && chico.determinado === 0, chico);
  assert('un año sin tablas no se inventa', recalcular({ anio: 2031, mes: 3, bruto: 1, aportes: 0, generales: 0, cargas: 0 }) === null);
}

function correr(id, files, { zips = [], period = '2026-11' } = {}) {
  const carpeta = leerCarpetaAxton(files);
  const armado = armarTablasAxton(carpeta, { period });
  const carga = { sistema: 'axton', tablas: armado.tablas, faltantesPorTabla: {}, leidos: carpeta.leidos };
  const paquete = armarPaquete(armado.tablas, {});
  const archivos = { siradig: zips };
  const estado = evaluarAxton(id, { armado, carga, paquete, period, archivos });
  const ctrl = CONTROL_REGISTRY[id];
  const res = resultadoEnAxton(id, ctrl.run([], [], { paquete, period, carga, archivos }), armado, period);
  return { carpeta, armado, estado, res, s: ctrl.summarize(res), marcadas: (res.filas || []).filter(f => f.alerta), avisos: (res.filas || []).filter(f => f.aviso) };
}
const impuesto = (forms, zips) => correr('m4p_ganancias_impuesto', [control(forms)], { zips });

// ── El impuesto, sin el F.572 ───────────────────────────────────────────────
{
  const r = impuesto([formulario('1'), formulario('2', { prepaga: 500000, conyuge: NOV.conyuge })]);
  assert('sin nada mal no marca a nadie', !r.res.error && r.marcadas.length === 0 && r.res.conteos.evaluados === 2, r.res);
  assert('y sin el ZIP no sale en verde: dice que no comprobó las deducciones', semaforoTierOf(r.s) === 'warn' && r.res.fueraDeLegajo.some(t => /falta el ZIP del F\.572/.test(t)) && r.estado.estado === 'listo_con_menos', [r.estado, r.res.fueraDeLegajo]);
  const mal = (rompe, x) => impuesto([formulario('1', x, rompe), formulario('2'), formulario('3')]).marcadas;
  const [oct] = mal({}, { minimo: 4577124.79 });
  assert('una tabla de deducciones que no es la del mes: dice cuál tomó', oct?.caso === 'usó otra tabla de deducciones' && /5\.084\.097,65/.test(oct.obs), oct);
  const [esc] = mal({ det: 1200000, retener: 200000 });
  assert('la escala mal aplicada se separa en el impuesto determinado, con el efecto en la retención', esc?.paso === 'Impuesto determinado' && cerca(esc.dif, 30285.92) && cerca(esc.efecto, 30285.92), esc);
  const [ret] = mal({ retener: 100000 });
  assert('una retención que no sale de la cuenta', ret?.paso === 'Retención del mes' && cerca(ret.dif, 100000 - 169714.08), ret);
  const [tope] = mal({ retener: 169714.08 }, { tope: 100000, actual: 285714.29, anterior: 43000000 + 4445080.26 - 285714.29 });
  assert('retener más del 35 % de lo cobrado', tope?.caso === 'retuvo más del 35 %' && cerca(tope.corresponde, 100000), tope);
  assert('retener justo el tope está bien', mal({ retener: 100000 }, { tope: 100000, actual: 285714.29, anterior: 43000000 + 4445080.26 - 285714.29 }).length === 0);
  const [dev] = mal({ retener: 0 }, { retenido: 1500000 });
  assert('lo que había que devolver y no se devolvió', dev?.caso === 'no se devolvió lo retenido de más' && /330\.285,92/.test(dev.obs), dev);
}
{
  const forms = [formulario('1')]; forms[0] = forms[0].filter(f => !/^Total Rubro 1/.test(f[2] || ''));
  const r = impuesto(forms);
  assert('un renglón que falta en el formulario no vale cero: queda sin comparar y en amarillo', r.marcadas.length === 1 && r.marcadas[0].sinComparar && /el bruto acumulado/.test(r.marcadas[0].obs)
    && r.res.conteos.alertas === 0 && semaforoTierOf(r.s) !== 'ok', r.res);
}

// ── El impuesto, contra el F.572 ────────────────────────────────────────────
{
  // Octubre cierra en 1.000.000, que es lo que noviembre cuenta como ya retenido.
  const octubre = (retenido = 900000) => control(['1', '2'].map(l => formulario(l, { periodo: '10/2026', retenido }, { retener: 100000 })));
  const noviembre = [formulario('1', { prepaga: 550000, domestico: 1100000, conyuge: NOV.conyuge, hijos: NOV.hijo }), formulario('2')];
  const contra = (previos, f572) => correr('m4p_ganancias_impuesto', [control(noviembre), ...previos], { zips: f572 });
  const bien = contra([octubre()], zip([xml(1, { ded: [[1, 50000], [8, 100000]], cargas: [1, 3] }), xml(2)]));
  assert('si tomó lo declarado, coincide y sale en verde', bien.marcadas.length === 0 && bien.avisos.length === 0 && semaforoTierOf(bien.s) === 'ok' && bien.res.fichas[0].value === 2, [bien.res.filas, bien.res.fueraDeLegajo]);
  const zipBien = zip([xml(1, { ded: [[1, 50000], [8, 100000]], cargas: [1, 3] }), xml(2)]);
  const deMenos = contra([octubre(950000)], zipBien);
  assert('si cuenta como retenido menos de lo que dice el mes anterior, se marca y avisa del archivo viejo', deMenos.marcadas.length === 2 && deMenos.marcadas.every(f => f.caso === 'no contó todo lo retenido antes' && cerca(f.efecto, 50000) && /bajalo de nuevo/.test(f.obs)), deMenos.marcadas);
  assert('si cuenta más, es un aviso', contra([octubre(850000)], zipBien).avisos.length === 2 && contra([octubre(850000)], zipBien).res.conteos.alertas === 0);
  const solo = contra([], zipBien);
  assert('con un solo mes no cierra en verde: dice que no pudo mirar lo retenido antes', solo.marcadas.length === 0 && semaforoTierOf(solo.s) === 'warn' && solo.res.fueraDeLegajo.some(t => /2 legajos sin los pagos anteriores/.test(t)), solo.res.fueraDeLegajo);
  // El total del Rubro 9 trae las retenciones y los pagos a cuenta.
  const conCheque = correr('m4p_ganancias_impuesto', [control([formulario('1', { idb: 100000, retenido: 1100000 }), formulario('2')]), octubre()]);
  assert('lo tomado por impuesto al cheque no parece retenido de otro lado', !conCheque.res.filas.some(f => /retenido antes/.test(f.caso)), conCheque.res.filas);
  const setiembre = control(['1', '2'].map(l => formulario(l, { periodo: '09/2026', retenido: 100000 }, { retener: 100000 })));
  assert('si falta el mes del medio no se compara', contra([setiembre], zipBien).res.conteos.alertas === 0 && contra([setiembre], zipBien).res.fueraDeLegajo.some(t => /sin los pagos anteriores/.test(t)));

  const falta = impuesto([formulario('1'), formulario('2')], zip([xml(1, { cargas: [3] }), xml(2)]));
  const [f] = falta.marcadas;
  // Sin el hijo la sujeta fue 10.000.000; con él baja 2.414.706,87 y su doceava parte, y el impuesto, menos todavía.
  assert('un hijo declarado que no se tomó: el rubro, la sujeta que corresponde y cuánto se retuvo de más', falta.marcadas.length === 1 && f.caso === 'hijos: distinto del F.572' && f.paso === 'Ganancia sujeta a impuesto'
    && cerca(f.corresponde, r2(10000000 - NOV.hijo - r2((NOV.minimo + NOV.especial + NOV.hijo) / 12) + DOCEAVA)) && f.efecto > 0 && /corresponde 2\.414\.706,87 y se tomó 0,00/.test(f.obs), f);
  assert('las columnas de la planilla y del Excel lo muestran', columnasDe(falta.res).map(c => c.csv(f)).join('|').startsWith('1|Ganancia sujeta a impuesto|7.384.067,56|10.000.000,00|2.615.932,44|'), columnasDe(falta.res).map(c => c.csv(f)));

  const demas = impuesto([formulario('1', { prepaga: 550000 })], zip([xml(1)]));
  assert('una deducción que se tomó y no está declarada', demas.marcadas[0]?.caso === 'prepaga: distinto del F.572' && demas.marcadas[0].efecto < 0, demas.marcadas);
  const recibo = impuesto([formulario('1', { prepaga: 550000, prepagaRecibo: 550000 })], zip([xml(1)]));
  assert('la prepaga descontada en el recibo se deduce aunque no esté en el F.572', recibo.marcadas.length === 0, recibo.marcadas);
  const topeada = impuesto([formulario('1', { prepaga: 2097254.01 })], zip([xml(1, { ded: [[1, 900000]] })]));
  assert('la prepaga tiene el tope del 5 % de la ganancia neta', topeada.marcadas.length === 0, topeada.marcadas);

  const seguro = impuesto([formulario('1', { seguro: 110000 }), formulario('2')], zip([xml(1, { ded: [[2, 10000]] }), xml(2, { ded: [[2, 10000]] })]));
  assert('el seguro de vida tomado en el mes es un aviso (RG 4003); no tomarlo está bien', seguro.marcadas.length === 0 && seguro.avisos.length === 1 && seguro.avisos[0].legajo === '1' && /RG 4003/.test(seguro.avisos[0].obs), seguro.res.filas);

  const sin = impuesto([formulario('1', { conyuge: NOV.conyuge }), formulario('2')], zip([xml(3)]));
  assert('sin su F.572 en el ZIP no se da por bueno: aviso si le tomaron algo, y el control no queda verde', sin.avisos.length === 1 && sin.avisos[0].legajo === '1' && semaforoTierOf(sin.s) === 'warn'
    && sin.res.fueraDeLegajo.some(t => /2 legajos sin su F\.572/.test(t)), sin.res);
  const otroAgente = impuesto([formulario('1')], zip([xml(1, { b: true })]));
  assert('eligió otro agente de retención y se le retuvo', otroAgente.marcadas[0]?.caso === 'eligió otro agente de retención' && cerca(otroAgente.marcadas[0].efecto, 169714.08), otroAgente.marcadas);
}
{
  const otro = { bruto: 3000000, ret: 200000 };
  const bien = impuesto([formulario('1', { otroBruto: 3000000, otroRet: 200000 })], zip([xml(1, { otro })]));
  assert('otro empleo tomado entero: coincide', bien.marcadas.length === 0 && bien.res.fichas[0].value === 1, bien.marcadas);
  // El F.572 real trae la jubilación del otro empleo en dos campos: ANSES y otras cajas.
  const conAportes = zip([xml(1, { otro: { ...otro, jub: 400000, cajas: 20000, os: 90000 } })]);
  const aportes = impuesto([formulario('1', { otroBruto: 3000000, otroRet: 200000, otroJub: 420000, otroOs: 90000 })], conAportes);
  assert('los aportes del otro empleo tomados enteros: coincide y queda comparado', !aportes.res.filas.length && aportes.res.fichas[0].value === 1, aportes.res.filas);
  const sinAportes = impuesto([formulario('1', { otroBruto: 3000000, otroRet: 200000 })], conAportes);
  assert('los aportes del otro empleo que no se tomaron se marcan, sin quedar sin comparar', sinAportes.marcadas.length === 1 && !sinAportes.marcadas[0].sinComparar && /Aportes de otros empleos: corresponde 510\.000,00 y se tomó 0,00/.test(sinAportes.marcadas[0].obs) && sinAportes.marcadas[0].efecto > 0, sinAportes.res.filas);
  const noTomo = impuesto([formulario('1')], zip([xml(1, { otro })]));
  assert('otro empleo que no se tomó', /Otros empleos: corresponde 3\.000\.000,00 y se tomó 0,00/.test(noTomo.marcadas[0]?.obs) && /Retención del otro empleo/.test(noTomo.marcadas[0].obs), noTomo.marcadas);
  const sinRet = impuesto([formulario('1', { otroBruto: 3000000 })], zip([xml(1, { otro })]));
  assert('se tomó el bruto y no lo que le retuvieron: nunca sale como coincidencia', sinRet.marcadas.length === 1 && /declaró 200\.000,00 y se tomó 0,00/.test(sinRet.marcadas[0].obs), sinRet.marcadas);
  // La falla (a) del Control IG: sin el dato, no se da por bueno. Acá se saca de la fila lo que Axton siempre trae.
  const carpeta = leerCarpetaAxton([control([formulario('1', { otroBruto: 3000000 })])]);
  const { tablas } = armarTablasAxton(carpeta, { period: '2026-11' });
  tablas.ganancias_tig[0].RET_OTROS_EMP = null;
  const paquete = armarPaquete(tablas, {}), archivos = { siradig: zip([xml(1, { otro })]) };
  const res = CONTROL_REGISTRY.m4p_ganancias_impuesto.run([], [], { paquete, period: '2026-11', carga: { sistema: 'axton', tablas }, archivos });
  assert('sin saber cuánto se tomó de la retención del otro empleo queda sin comparar', res.filas.length === 1 && res.filas[0].sinComparar && semaforoTierOf(summarizeM4pGananciasImpuesto(res)) === 'warn', res.filas);
}

// ── Lo que no se puede dar por bueno (casos de la auditoría del 25/12/2026) ──
{
  /** Corre sobre las filas ya armadas, cambiadas por `tocar`: así se prueba lo que en Axton siempre viene y en Meta4 puede faltar. */
  const conFilas = (forms, zips, tocar) => {
    const { tablas } = armarTablasAxton(leerCarpetaAxton([control(forms)]), { period: '2026-11' });
    tablas.ganancias_tig.forEach(tocar);
    const res = CONTROL_REGISTRY.m4p_ganancias_impuesto.run([], [], { paquete: armarPaquete(tablas, {}), period: '2026-11', carga: { sistema: 'axton', tablas }, archivos: { siradig: zips } });
    return { res, tier: semaforoTierOf(summarizeM4pGananciasImpuesto(res)), sc: res.filas.filter(f => f.sinComparar), al: res.filas.filter(f => f.alerta && !f.sinComparar), av: res.filas.filter(f => f.aviso) };
  };
  const nada = zip([xml(1), xml(2)]);
  const doble = conFilas([formulario('1'), formulario('2')], nada, r => { r.BASE_IMPUESTO -= 700000; });
  assert('si a todos les descontaron dos veces los aportes del mes, se marca a todos', doble.al.length === 2, doble.res);
  const noDeclaro = conFilas([formulario('1', { otroRet: 100000 })], nada, () => {});
  assert('una retención de otro empleo que nadie declaró', noDeclaro.al.length === 1 && /no declaró ninguna y se tomó 100\.000,00/.test(noDeclaro.al[0].obs), noDeclaro.res.filas);
  const unCuil = conFilas([formulario('1'), formulario('2')], nada, r => { r.CUIL = cuil(1); });
  assert('dos legajos de una misma persona quedan sin comparar, los dos', unCuil.sc.map(f => f.legajo).join() === '1,2' && unCuil.tier === 'warn', unCuil.res.filas);
  assert('los pagos a cuenta no se dan por buenos, tomados o declarados', [conFilas([formulario('1', { idb: 100000 })], nada, () => {}), conFilas([formulario('1')], zip([xml(1, { aCuenta: 100000 })]), () => {})]
    .every(x => x.sc.length === 1 && /pagos a cuenta/.test(x.sc[0].obs) && x.tier === 'warn'));
  assert('el retiro de una SGR queda sin comparar', conFilas([formulario('1')], zip([xml(1, { ajuste: [2, 800000] })]), () => {}).sc.length === 1);
  for (const [que, col, x] of [['otros empleos', 'BASE_ANT_EMP', {}], ['cónyuge', 'IG_CONYUGE_REM', { cargas: [1] }]]) {
    const r = conFilas([formulario('1')], zip([xml(1, x)]), f => { f[col] = null; if (col === 'BASE_ANT_EMP') f.REM_ANT_EMP = null; });
    assert(`${que} sin dato no vale cero: sin comparar`, r.sc.length === 1 && r.al.length === 0 && r.tier === 'warn', r.res.filas);
  }
  const sinTope = conFilas([formulario('1')], nada, r => { r.BRUTO_TOPE = null; });
  assert('sin saber cuánto cobró no se puede mirar el tope: sin comparar', sinTope.sc.length === 1 && /tope del 35 %/.test(sinTope.sc[0].obs) && sinTope.al.length === 0, sinTope.res.filas);
  const sinCuenta = conFilas([formulario('1'), formulario('2')], nada, r => { if (r.legajo === '1') Object.assign(r, { IMPUESTO_TOTAL: 0, BASE_IMPUESTO: 0, IMPUESTO: 0, IG_G_NO_IMP: 0, IG_DED_ESP: 0, IG_DEDPER_12: 0 }); });
  assert('a quien no le hicieron la cuenta y podría corresponderle impuesto: sin comparar', sinCuenta.sc[0]?.legajo === '1' && sinCuenta.sc[0].caso === 'no se calculó Ganancias', sinCuenta.res.filas);
  const otroAgente = conFilas([formulario('1', {}, { retener: 0 })], zip([xml(1, { b: true })]), () => {});
  assert('quien eligió otro agente y no tuvo retención está bien', otroAgente.res.filas.length === 0, otroAgente.res.filas);
  const vieja = conFilas([formulario('1', { tope: 100000, actual: 285714.29, anterior: 47159365.97 })], nada, r => { r.FECHA_BAJA = '2026-08-15'; });
  assert('un pago posterior a la baja con las tablas y el tope del mes: aviso, no diferencia', vieja.al.length === 0 && vieja.av[0]?.paso === 'Pago posterior a la baja', vieja.res.filas);
  const sinTotal = conFilas([formulario('1', { otroBruto: 3000000 }).filter((f, i, xs) => !(f[2] === 'Total' && /^Liquidadas por CUIT/.test(xs[i - 1]?.[2] || '')))], nada, () => {});
  assert('un formulario sin el total de otros empleos no se da por bueno', sinTotal.sc.length === 1 && sinTotal.tier === 'warn', sinTotal.res.filas);
  const aparte = conFilas([formulario('1')], nada, r => { r.FEC_IMPUTACION = '2026-10-31'; });
  assert('una retención imputada a otro mes no desaparece', aparte.tier === 'warn' && aparte.res.fueraDeLegajo.some(t => /corrida de otro mes/.test(t)), aparte.res.fueraDeLegajo);

  const chico = { anterior: 20000000, actual: 2000000, sacT: 0, retenido: 0 };
  const cero = conFilas([formulario('1', chico)], zip([xml(1, { ded: [[8, 100000]] })]), () => {});
  assert('un rubro distinto que hoy no cambia el impuesto: aviso, y el control no queda verde', cero.av.length === 1 && cero.al.length === 0 && cero.tier === 'warn', cero.res);
  assert('lo mismo con la tabla de otro mes', conFilas([formulario('1', { ...chico, minimo: 4577124.79 })], nada, () => {}).av[0]?.caso === 'usó otra tabla, sin efecto en el impuesto del mes');
  const especial = conFilas([formulario('1', { especial: 22000000 })], nada, () => {});
  assert('si lo distinto es la deducción especial, lo dice', /una deducción especial de 22\.000\.000,00, que no corresponde a ningún mes/.test(especial.al[0]?.obs), especial.al);
  const efecto = conFilas([formulario('1')], zip([xml(1, { otro: { bruto: 3000000, ret: 900000 } })]), () => {});
  assert('otro empleo sin tomar: el efecto cuenta lo que ya le habían retenido ahí', cerca(efecto.al[0].efecto, 330000), efecto.al);
  const final = conFilas([formulario('1', { seguro: 110000, tope: 1e9, actual: 300000, anterior: 47145080.26 })], zip([xml(1, { ded: [[2, 10000]] })]), r => { r.FECHA_BAJA = '2026-11-20'; });
  assert('en una final con las tablas del mes no hay tope del 35 % y el seguro se admite', final.al.length === 0 && final.av.length === 1 && final.av[0].paso === 'Liquidación final', final.res.filas);
  const vencido = armarTablasAxton(leerCarpetaAxton([control([formulario('1', { periodo: '10/2026' }), formulario('2', { periodo: '10/2026' })])]), { period: '2026-10' });
  const uno = impuesto([formulario('1', { tabla: 'diciembre' }), formulario('2')], nada);
  assert('si es uno solo el que dice otra tabla, no se le cree: se controla con la del mes', uno.armado.tablas.ganancias_tig.every(r => r.FECHA_PAGO_IG_ST === '2026-11-30'), uno.armado.avisos);
  assert('si todos usan la tabla del mes siguiente se toma como pagado ahí, y se avisa', vencido.tablas.ganancias_tig[0].FECHA_PAGO_IG_ST === '2026-11-30' && vencido.avisos.some(a => /REVISAR.*tabla del mes siguiente/.test(a)), vencido.avisos);
}

// ── Dos liquidaciones del mismo mes ─────────────────────────────────────────
{
  const primera = formulario('1', { liq: '1ra quincena', actual: 2000000, jub: 200000, os: 50000 });
  // La segunda arranca de lo que retuvo la primera: son dos pagos.
  const enDos = correr('m4p_ganancias_impuesto', [control([primera], 'q1.xlsx'), control([formulario('2')], 'q2.xlsx')]);
  assert('dos Control de Ganancias del mismo mes con distintos legajos se juntan', enDos.carpeta.errores.length === 0 && enDos.res.conteos.evaluados === 2, enDos.carpeta.errores);
  const dosVeces = leerCarpetaAxton([control([formulario('1')], 'a.xlsx'), control([formulario('1')], 'b.xlsx')]);
  assert('el mismo Control de Ganancias dos veces no se suma ni se usa', dosVeces.errores.length === 1 && !dosVeces.ganancias.control['2026-11'], dosVeces.errores);
  const otroDia = leerCarpetaAxton([control([formulario('1')], 'a.xlsx'), control([formulario('1', { fecha: '03/12/2026' })], 'b.xlsx')]);
  assert('ni bajado de nuevo otro día', otroDia.errores.length === 1 && !otroDia.ganancias.control['2026-11'], otroDia.errores);
  // Uno retuvo y el otro no, y no se sabe cuál vale: nunca verde, ni en quien eligió otro agente ni en quien quedó en cero.
  const dudaB = correr('m4p_ganancias_impuesto', [control([formulario('1'), formulario('1', { retener: 0 })])], { zips: zip([xml(1, { b: true })]) });
  assert('dos formularios que no encadenan y otro agente de retención: sin comparar', dudaB.marcadas[0]?.sinComparar && dudaB.res.conteos.alertas === 0, dudaB.marcadas);
  const mayoria = correr('m4p_ganancias_impuesto', [control([formulario('1', { tabla: 'diciembre' }), formulario('2', { tabla: 'diciembre' }), formulario('3')])]);
  assert('a mes vencido, uno con la tabla del mes no hace marcar a los demás', mayoria.armado.tablas.ganancias_tig.map(r => r.FECHA_PAGO_IG_ST.slice(5, 7)).join() === '12,12,11' && mayoria.armado.avisos.some(a => /REVISAR, 2 de 3 .*mes siguiente/.test(a)), mayoria.armado.avisos);
  const enCero = correr('m4p_ganancias_impuesto', [control([formulario('1', { liq: 'Primera' }, { retener: 0 }), formulario('1', { liq: 'Rehecha', fecha: '03/12/2026' })])]);
  assert('el que se rehizo y antes había retenido cero no suma dos veces lo cobrado', enCero.armado.tablas.ganancias_tig.length === 1 && enCero.res.conteos.alertas === 0, enCero.marcadas);
  // Dos quincenas: la segunda arranca de donde terminó la primera. Van al revés en el archivo a propósito.
  const q = (r9, x) => correr('m4p_ganancias_impuesto', [control([formulario('1', { liq: '2da quincena', anterior: 45000000, actual: 2445080.26, retenido: r9, ...x }), formulario('1', { liq: '1ra quincena', actual: 2000000, sacT: 1500000, retenido: 500000 })])], { zips: zip([xml(1)]) });
  const primeraRetiene = r2(impuestoDeEscala(2026, 11, 10000000 - 2445080.26) - 500000);
  assert('dos quincenas bien encadenadas cierran, en cualquier orden', q(r2(500000 + primeraRetiene)).marcadas.length === 0 && q(r2(500000 + primeraRetiene)).armado.tablas.ganancias_tig.length === 2, q(r2(500000 + primeraRetiene)).marcadas);
  assert('si la segunda no cuenta lo que retuvo la primera, se marca', q(500000).marcadas[0]?.caso === 'no contó todo lo retenido antes' && cerca(q(500000).marcadas[0].efecto, primeraRetiene), q(500000).marcadas);
  const reemplaza = correr('m4p_ganancias_impuesto', [control([formulario('1', { fecha: '01/12/2026' }, { retener: 5 }), formulario('1', { liq: 'Mensual (ajuste)', fecha: '02/12/2026' })])]);
  assert('si dos formularios arrancan de la misma retención, queda sin comparar', reemplaza.res.conteos.alertas === 0 && reemplaza.marcadas[0]?.sinComparar && reemplaza.armado.avisos.some(a => /REVISAR.*ese mes queda sin comparar \(1\)/.test(a)), [reemplaza.marcadas, reemplaza.armado.avisos]);
  assert('y para «lo liquidado contra lo tomado» dice que hace falta el de acumuladores', /más de un formulario de un mismo legajo \(1\)/.test(reemplaza.armado.noCorren.m4p_ganancias));
}

// ── Ganancias forzada: el 609996 (D-227) ────────────────────────────────────
{
  const MESES = { '10': 'Octubre', '11': 'Noviembre' };
  /** Un Tabulado con la retención de cada legajo. recibos: [legajo, código, importe, liquidación] */
  const tabu = (n, recibos) => ({ name: `tab${n}.xlsx`, bytes: xlsx([
    ['Legajo', 'Apellido y Nombre', 'F.R.P.', 'Ingreso', 'Egreso', 'Bruto', null, 'Retenciones', null, 'Exento', null, 'Neto', null, '1000 - Sueldo Basico', null, '609995 - Impuesto a los Ingresos Personales', null, '609996 - IMPUESTO A LAS GANANCIAS', null, 'liquidacion'],
    [null, null, null, null, null, 'Cant', 'Imp', 'Cant', 'Imp', 'Cant', 'Imp', 'Cant', 'Imp', 'Cant', 'Imp', 'Cant', 'Imp', 'Cant', 'Imp', null],
    ...recibos.map(([l, cod, v, liq = 'Mensual', desc = 'Mensuales']) => [l, NOMBRES[l], `30/${n}/2026`, '01/03/2020', null, 1, 4445080.26, 1, v, 1, 0, 1, 4445080.26 - v, 30, 4445080.26,
      ...(cod === '609995' ? [1, v, null, null] : [null, null, 1, v]), `${liq} ${MESES[n]} 2026 (${desc} ${n}-2026) - (c)`])]) });
  const oct = (x = {}) => formulario('1', { periodo: '10/2026', liq: 'Mensual - Mensuales 10-2026', retenido: 900000, ...x }, { retener: 100000 });
  // Octubre calculó 100.000 y se liquidaron 150.000 a mano: noviembre cuenta 1.050.000 como ya retenido.
  const nov = formulario('1', { retenido: 1050000 });
  const calculado = r2(1169714.08 - 1050000);
  const con = (cod, v = 150000, resto = []) => correr('m4p_ganancias_impuesto', [control([oct()], 'o.xlsx'), control([nov], 'n.xlsx'), tabu('10', [[1, cod, v]]), ...resto]);
  const bien = con('609996');
  assert('lo forzado en el mes anterior cuenta como retenido: no se marca ni se avisa', !bien.res.error && bien.res.conteos.evaluados === 1 && bien.res.filas.every(f => !/retenido antes/.test(f.caso)) && bien.marcadas.length === 0, bien.res.filas);
  const falta = con('609996', 180000);
  assert('y si Axton no contó todo lo forzado, se marca por esa diferencia', falta.marcadas.length === 1 && falta.marcadas[0].caso === 'no contó todo lo retenido antes' && cerca(falta.marcadas[0].dif, -30000), falta.marcadas);
  const comun = con('609995');
  assert('sin el 609996 manda el formulario, como antes', comun.avisos.some(f => /retenido antes/.test(f.caso) && /50\.000,00/.test(f.obs)), comun.res.filas);
  const [forz] = con('609996', 150000, [tabu('11', [[1, '609996', 100000]])]).marcadas;
  assert('lo forzado en el mes se compara contra lo que calculó Axton', forz?.caso === 'Ganancias forzada' && cerca(forz.sistema, 100000) && cerca(forz.corresponde, calculado) && /609996/.test(forz.obs), forz);
  assert('forzar el mismo importe que calculó no marca nada', con('609996', 150000, [tabu('11', [[1, '609996', calculado]])]).marcadas.length === 0);
  // Un bono forzado que no tiene su formulario no toca el de la mensual: se avisa.
  const bono = correr('m4p_ganancias_impuesto', [control([oct()], 'o.xlsx'), control([formulario('1', { retenido: 1000000 }, { det: 1200000, retener: 200000 })], 'n.xlsx'), tabu('11', [[1, '609995', 200000], [1, '609996', 5000, 'Bonos', 'Bono']])]);
  assert('un forzado sin su formulario se avisa y no tapa lo que está mal en la mensual', bono.marcadas.length === 1 && bono.marcadas[0].paso === 'Impuesto determinado' && bono.armado.avisos.some(x => /11\/2026: REVISAR, un legajo tiene Ganancias forzada/.test(x)), [bono.marcadas, bono.armado.avisos]);
  const soloBono = correr('m4p_ganancias_impuesto', [control([formulario('1')], 'n.xlsx'), tabu('11', [[1, '609996', 5000, 'Bonos', 'Bono']])]);
  assert('ni aunque sea el único recibo del mes', soloBono.marcadas.length === 0 && soloBono.armado.tablas.ganancias_tig[0].IMPUESTO === r2(1169714.08 - 1000000), soloBono.marcadas);
  // Un número de legajo que es de dos personas, sin CUIL en el Tabulado: no se elige a cuál va.
  const otra = formulario('1').map(f => (/^C\.U\.I\.L/.test(f[0] || '') ? [`C.U.I.L:${cuil(9)}`] : f));
  const personas = correr('m4p_ganancias_impuesto', [control([formulario('1'), otra], 'n.xlsx'), tabu('11', [[1, '609996', 300000]])]);
  assert('con dos personas en un legajo no se le carga a las dos', personas.armado.tablas.ganancias_tig.length === 2 && personas.armado.tablas.ganancias_tig.every(f => f.IMPUESTO !== 300000) && personas.armado.avisos.some(x => /Ganancias forzada/.test(x)), personas.armado.tablas.ganancias_tig.map(f => f.IMPUESTO));
  // La primera liquidación del mes pasó el 35 % y la última está forzada: se nombran las dos cosas.
  const q1 = formulario('1', { liq: 'Primera - Mensuales 11-2026', actual: 285714.29, tope: 100000 }, { retener: 200000 });
  const q2 = formulario('1', { liq: 'Segunda - Mensuales 11-2026', anterior: 43285714.29, actual: 4445080.26 - 285714.29, retenido: 1200000 });
  const quincenas = correr('m4p_ganancias_impuesto', [control([q1, q2], 'n.xlsx'), tabu('11', [[1, '609995', 200000, 'Primera'], [1, '609996', 10000, 'Segunda']])]).marcadas.map(f => f.caso);
  assert('el tope que pasó una liquidación anterior no queda tapado por la forzada', quincenas.includes('retuvo más del 35 %'), quincenas);
  const netos = correr('m4p_ganancias_variaciones', [control([oct()], 'o.xlsx'), control([nov], 'n.xlsx'), tabu('10', [[1, '609996', 150000]]), tabu('11', [[1, '609996', 100000]])]);
  const columna = netos.armado.tablas.conceptos.find(c => c.ID_CONCEPTO === '5010');
  assert('el 609996 es la retención de Ganancias también para los controles del recibo', !!columna && netos.armado.tablas.acumulado_largo && netos.armado.tablas.ganancias_tig.find(f => f.FEC_PAGO.startsWith('2026-11')).IMPUESTO === 100000, columna);
}

// ── Contra los meses anteriores ─────────────────────────────────────────────
{
  const mes = (n, x = {}) => formulario('1', { periodo: `${n}/2026`, liq: `Mensual - ${n}`, anterior: 4000000 * (n - 1), actual: 4000000, ...x }, { sujeta: 900000 * n, det: 80000 * n, retener: x.retener ?? 80000 });
  const correrVar = (...ms) => correr('m4p_ganancias_variaciones', ms.map((f, i) => control([f].flat(1).length ? [f] : [], `m${i}.xlsx`)));
  const igual = correrVar(mes(9), mes(10), mes(11));
  assert('meses iguales no marcan nada', !igual.res.error && igual.marcadas.length === 0 && igual.res.conteos.evaluados === 1 && semaforoTierOf(igual.s) === 'ok', igual.res);
  const sube = correrVar(mes(9), mes(10), mes(11, { actual: 6000000 }));
  assert('el bruto que sube 50 % se marca, con el mes anterior y el promedio', sube.marcadas.some(f => f.renglon === 'Bruto gravado' && f.anterior === 4000000 && f.promedio === 4000000 && f.actual === 6000000 && /\+50 % contra 10\/2026/.test(f.obs)), sube.marcadas);
  const det = Object.values(sube.res.detalle)[0], suma = (m, k) => det.liquidaciones.filter(l => l.mes === m).reduce((t, l) => t + (l[k] || 0), 0), bruto = det.renglones.find(r => r.renglon === 'Bruto gravado');
  assert('el legajo marcado guarda todos sus renglones y las liquidaciones de los dos meses, que suman lo mismo que el renglón (D-244)', Object.keys(sube.res.detalle).length === 1 && det.renglones.length > sube.marcadas.length
    && bruto.actual === 6000000 && suma(sube.res.period, 'bruto') === bruto.actual && suma(det.mesRef, 'bruto') === bruto.anterior, det);
  assert('y el que no se marcó no guarda nada', Object.keys(igual.res.detalle).length === 0);
  const retiene = correrVar(mes(10), mes(11, { actual: 4800000, retener: 160000 }));
  assert('la retención que se duplica propone el bruto como causa, en condicional', retiene.marcadas.length === 1 && /Puede ser porque el bruto cambió \+20 %/.test(retiene.marcadas[0].obs), retiene.marcadas);
  assert('avisa sin frenar: con todos marcados queda en amarillo, nunca en rojo (D-209)', sube.s.unitsWithDiff === 1 && sube.s.unitsTotal === 1 && semaforoTierOf(sube.s) === 'warn', sube.s);
  const hueco = correrVar(mes(8), mes(9), mes(11));
  assert('un mes que falta en el medio no cuenta como cero: lo acumulado se reparte', hueco.marcadas.length === 0, hueco.marcadas);
  const solo = correrVar(mes(11));
  assert('con un solo mes no corre y dice qué falta', solo.estado.estado === 'no_puede' && /un mes anterior/.test(solo.estado.motivos[0]) && semaforoTierOf(solo.s) !== 'ok', solo.estado);
  const uno = correrVar(mes(10), mes(11));
  assert('con un solo mes anterior dice qué renglones no comparó, y no sale verde', semaforoTierOf(uno.s) === 'warn' && uno.res.fueraDeLegajo.some(t => /un solo mes anterior: no se compararon SAC presunto/.test(t)), uno.res.fueraDeLegajo);
  assert('y con un mes en el medio que falta, también', hueco.res.fueraDeLegajo.some(t => /falta 10\/2026/.test(t)), hueco.res.fueraDeLegajo);
  const nuevo = correr('m4p_ganancias_variaciones', [control([mes(9)], 'a.xlsx'), control([mes(10)], 'b.xlsx'), control([mes(11), formulario('2')], 'c.xlsx')]);
  assert('a quien no tiene mes anterior no lo cuenta como revisado', nuevo.res.conteos.evaluados === 1 && nuevo.res.fueraDeLegajo.some(t => /1 legajo sin ningún mes anterior.*\(2\)/.test(t)) && semaforoTierOf(nuevo.s) === 'warn', nuevo.res);
  const sac = correrVar(mes(8, { sacT: 400000 }), mes(9, { sacT: 450000 }), mes(10, { sacT: 500000 }), mes(11, { sacT: 30000 }));
  assert('el SAC presunto que baja sin haber cobrado aguinaldo se marca', sac.marcadas.some(f => f.renglon === 'SAC presunto'), sac.marcadas);
  const seFue = correr('m4p_ganancias_variaciones', [control([mes(10), formulario('2', { periodo: '10/2026' })], 'a.xlsx'), control([mes(11)], 'b.xlsx')]);
  assert('quien estaba y este mes no, sin baja, se nombra y no deja el control en verde', seFue.res.fueraDeLegajo.some(t => /1 legajo con Ganancias en un mes anterior y nada en éste.*\(2\)/.test(t)) && semaforoTierOf(summarizeM4pGananciasVariaciones(seFue.res)) !== 'ok', seFue.res.fueraDeLegajo);
  assert('las columnas salen en la planilla', columnasDe(sube.res).map(c => c.label).includes('Último mes con dato'));
  assert('la variación dice contra qué mes es, en la planilla y en la cuenta (D-226)', columnasDe(sube.res).some(c => c.label === 'Variación contra el último mes con dato')
    && sube.res.columnasMiradas.at(-1) === 'Variación contra el último mes con dato', sube.res.columnasMiradas);
}

// ── SIRADIG: la Consulta Formulario 572 ─────────────────────────────────────
const CODIGOS = ['2B2', '2C', '2D', '2F1', '2F2', '2F3', '2F5', '2F6', '2F7', '2F8', '2F9', '2F10', '2F11', '2F12', '2F13', '2F14', '2F15', '2F16', '2F17', '2F18', '2F19', '2F20', '2F21', '4', '1B1', '1B6', '1B7', '9A', '9C'];
const consulta = (filas) => ({ name: 'f572.xlsx', bytes: xlsx([
  ['Legajo', 'Registros', null, null, null, null, null, null, ...CODIGOS.map(c => `Descripción ${c}`)],
  [null, 'Apellido y Nombre', 'CUIL', 'Ingreso', 'Egreso', 'Año', 'Presentación', 'Número', ...CODIGOS],
  ...filas.map(([l, fecha, importes]) => [l, NOMBRES[l], cuil(l), '01/03/2020', null, 2026, fecha, fecha ? 1 : null, ...CODIGOS.map(c => importes[c] ?? 0)]),
]) });
{
  const leido = leerArchivoAxton(consulta([[1, '05/11/2026', { '2B2': 600000 }]]));
  assert('reconoce la Consulta Formulario 572 por los códigos', leido.reporte === 'formulario572' && !leido.error && leido.dato.deducciones[0].CUOTMED === '600000' && leido.dato.deducciones[0].FEC_ULT_PRES === '2026-11-05', leido);
  const filas = [[1, '05/11/2026', { '2B2': 600000, '1B1': 3000000, '9A': 200000 }], [2, '05/11/2026', { 4: 100000 }], [3, null, {}]];
  const zips = zip([xml(1, { ded: [[1, 50000]], otro: { bruto: 3000000, ret: 200000 } }), xml(2, { ded: [[3, 20000]] })]);
  const r = correr('m4p_siradig', [consulta(filas)], { zips });
  assert('corre con la consulta y el ZIP, sin el Tabulado', !r.res.error && r.estado.estado !== 'no_puede', [r.estado, r.res.error]);
  assert('lo que coincide no se marca, y la diferencia dice rubro e importes', r.marcadas.length === 1 && r.marcadas[0].legajo === '2' && r.marcadas[0].arca === 240000 && r.marcadas[0].meta4 === 100000, r.marcadas);
  assert('quien no presentó ni tiene nada cargado no cuenta', r.res.conteos.evaluados === 2, r.res.conteos);
  assert('los textos hablan de Axton', !JSON.stringify(r.res.filas.map(f => f.obs)).includes('Meta4'), r.res.filas);
  const caja = correr('m4p_siradig', [consulta([[1, '05/11/2026', { '2F5': 600000 }]])], { zips: zip([xml(1, { ded: [[99, 50000]] })]) });
  assert('la caja profesional (99) que Axton guarda en el 2F5 coincide', caja.marcadas.length === 0 && caja.res.conteos.evaluados === 1, caja.marcadas);
  const nueva = correr('m4p_siradig', [consulta([[1, '01/10/2026', {}]])], { zips: zip([xml(1, { nro: 2 })]) });
  assert('una presentación más nueva que la cargada: falta importarla, sin inventar una fecha de importación', nueva.marcadas.length === 1 && /Falta importar la última/.test(nueva.marcadas[0].obs) && !/FALTA:/.test(nueva.marcadas[0].obs), nueva.marcadas);
  // El impuesto se compara contra el F.572 que usó el sistema: si ya tenía importado uno más nuevo que el del ZIP, no se compara.
  const conImportada = (fecha) => correr('m4p_ganancias_impuesto', [control([formulario('1', { prepaga: 550000 })]), consulta([[1, fecha, { '2B2': 550000 }]])], { zips: zip([xml(1)]) });
  const otra = conImportada('20/11/2026').marcadas;
  assert('el sistema ya tenía un F.572 más nuevo que el del ZIP: sin comparar, y dice qué hacer', otra.length === 1 && otra[0].sinComparar && /es del 05\/11\/2026 y el sistema tiene importado uno del 20\/11\/2026\. Bajá de nuevo el ZIP/.test(otra[0].obs), otra);
  for (const [que, fecha] of [['el mismo', '05/11/2026'], ['uno posterior al pago', '03/12/2026']]) assert(`si tiene ${que}, se compara`, conImportada(fecha).marcadas[0]?.caso === 'prepaga: distinto del F.572', conImportada(fecha).marcadas);
  assert('y si se compara con lo importado después del pago, lo dice', /tiene importado uno más nuevo, del 03\/12\/2026/.test(conImportada('03/12/2026').marcadas[0]?.obs), conImportada('03/12/2026').marcadas);
  const despues = correr('m4p_ganancias_impuesto', [control([formulario('1', { prepaga: 550000, fecha: '26/11/2026' })])], { zips: zip([xml(1, { fecha: '2026-11-29' })]) }).marcadas[0];
  assert('un F.572 posterior al día en que se bajó el formulario se compara y se dice', despues?.caso === 'prepaga: distinto del F.572' && /El F\.572 es del 29\/11\/2026: fijate si ya estaba/.test(despues.obs), despues);
  const viejo = consulta([[1, '05/11/2026', {}]]);
  const deOtroAnio = correr('m4p_siradig', [viejo], { zips, period: '2027-01' });
  assert('una consulta de otro año no corre, y dice de cuál es', deOtroAnio.estado.estado === 'no_puede' && /es de 2026 y el mes controlado es de 2027/.test(deOtroAnio.estado.motivos[0]), deOtroAnio.estado);
  const conAparte = correr('m4p_siradig', [consulta([[1, '05/11/2026', { '9C': 90000 }]])], { zips: zip([xml(1)]) });
  assert('un importe que el control no compara no se saltea', conAparte.marcadas.length === 1 && conAparte.marcadas[0].sinComparar && /9C 90\.000,00/.test(conAparte.marcadas[0].obs) && semaforoTierOf(conAparte.s) === 'warn', conAparte.marcadas);
  assert('dos filas de un legajo y una sin fecha: no elige', /no se sabe cuál vale/.test(leerArchivoAxton(consulta([[1, '05/11/2026', { '2B2': 1 }], [1, null, { '2B2': 2 }]])).error));
  assert('los títulos de las columnas también hablan de Axton', !JSON.stringify(columnasFiscal(r.res).map(c => [c.label, c.sub])).includes('Meta4'), columnasFiscal(r.res).map(c => c.label));
  const sinZip = correr('m4p_siradig', [consulta(filas)]);
  assert('sin el ZIP lo pide', sinZip.estado.estado === 'necesita_dato' && sinZip.estado.faltanArchivos.join() === 'siradig', sinZip.estado);
}

console.log(`${ok} OK, ${fail} con error`);
if (fail) process.exit(1);
