// meta4PaqueteContribuciones.test.js — Control 08 del paquete Meta4:
// contribuciones (cambios de alícuotas y fijos, ART fija, ART variable y seguro
// de vida contra lo cargado en Meta4, y aportes sindicales contra el convenio y
// el sindicato del legajo). Un caso por regla del script
// (`correr_entregables_v3.py`, `c08_contribuciones`) y uno por parámetro.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteContribuciones.test.js
//
// Datos inventados: legajos 1 a 9, empresa A, sociedad S1, importes redondos.

globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { armarPaquete: _armarPaquete, evaluarNecesidades } = await import('./js/controls/meta4Paquete.js');
const {
  calcularContribuciones: _calcularContribuciones, NECESIDADES_CONTRIBUCIONES, TITULOS_CONTRIBUCIONES, PARAMETROS_CONTRIBUCIONES,
  COLUMNAS_CONTRIBUCIONES, MODA_MINIMA, aCentavosPar, ramasDeBase,
  faltaEnElReporte, tipoDePorcentaje,
} = await import('./js/controls/meta4PaqueteContribuciones.js');
const { PARAM_DEFS, parametroValido } = await import('./js/controls/meta4Parametros.js');
const { leerCarga, PAQUETE_TABLAS, columnasFaltantes } = await import('./js/parsers/meta4PaqueteParser.js');

// El parámetro del 08 lo suma el orquestador a PARAM_DEFS; hasta entonces el
// test lo registra acá, que es lo mismo que va a hacer esa integración.
for (const [k, def] of Object.entries(PARAMETROS_CONTRIBUCIONES)) if (!PARAM_DEFS[k]) PARAM_DEFS[k] = def;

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
const calcularContribuciones = (...a) => revisar(() => _calcularContribuciones(...a));

const ID = 'm4p_contribuciones';
const NOV = '2026-11-28', OCT = '2026-10-29';

const CONCEPTOS = [
  { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' },
  { ID_CONCEPTO: '5800', NOMBRE_LARGO: 'Total remunerativo', N_ACUMULADO: 'IMP_REMUN' },
  { ID_CONCEPTO: '5811', NOMBRE_LARGO: 'Remuneración imponible para contrib.', N_ACUMULADO: 'IMP_REM_CONTRIB' },
  { ID_CONCEPTO: '4414', NOMBRE_LARGO: 'Suma no remunerativa', N_ACUMULADO: 'IMP_NOREM' },
  { ID_CONCEPTO: '6101', NOMBRE_LARGO: '% Aporte patronal jubilacion', N_ACUMULADO: 'PCT_JUB' },
  { ID_CONCEPTO: '6050', NOMBRE_LARGO: 'Aporte A.R.T.', N_ACUMULADO: 'IMP_ART_FIJA' },
  { ID_CONCEPTO: '7015', NOMBRE_LARGO: 'Seguro de Vida Obligatorio', N_ACUMULADO: 'IMP_SCVO' },
  { ID_CONCEPTO: '6093', NOMBRE_LARGO: 'A.R.T.', N_ACUMULADO: 'IMP_ART_VAR' },
  // Valores de las tablas de Meta4 (no se liquidan).
  { ID_CONCEPTO: '6049', NOMBRE_LARGO: 'Valor ART fijo', N_ACUMULADO: '' },
  { ID_CONCEPTO: '729', NOMBRE_LARGO: 'Precio del seguro obligatorio', N_ACUMULADO: '' },
  { ID_CONCEPTO: '6090', NOMBRE_LARGO: 'Aporte patronal A.R.T.', N_ACUMULADO: '' },
  // Sindicales.
  { ID_CONCEPTO: '622', NOMBRE_LARGO: '% Cuota sindical', N_ACUMULADO: 'PCT_SIND' },
  { ID_CONCEPTO: '8520', NOMBRE_LARGO: 'Cuota sindical', N_ACUMULADO: 'IMP_SIND' },
  { ID_CONCEPTO: '8532', NOMBRE_LARGO: 'Indi excepcion cuota solidaria', N_ACUMULADO: '' },
  { ID_CONCEPTO: '8533', NOMBRE_LARGO: 'Cuota Solidaria APM', N_ACUMULADO: 'IMP_SOLID' },
  { ID_CONCEPTO: '8524', NOMBRE_LARGO: 'Mutual', N_ACUMULADO: 'IMP_MUTUAL' },
  { ID_CONCEPTO: '634', NOMBRE_LARGO: 'Contrib. Art. 44 AOMA', N_ACUMULADO: '' },
  { ID_CONCEPTO: '8526', NOMBRE_LARGO: 'ART. 44 AOMA', N_ACUMULADO: 'IMP_AOMA' },
  { ID_CONCEPTO: '629', NOMBRE_LARGO: '% Contr patronal AOMA', N_ACUMULADO: '' },
  { ID_CONCEPTO: '6150', NOMBRE_LARGO: 'Aporte Patronal Art 44 AOMA', N_ACUMULADO: 'IMP_AOMA_PAT' },
  { ID_CONCEPTO: '8522', NOMBRE_LARGO: 'Retencion Sindical', N_ACUMULADO: 'IMP_RET_SIND' },
];
const COLS = [...new Set(CONCEPTOS.map(c => c.N_ACUMULADO).filter(Boolean))];

const FORMULAS = {
  6093: 'base = #5811 + #4414\nvalor = base * #6090 / 10000\nACABA(valor)',
  8520: "' cuota del sindicato\nbase = #5800\nvalor = base * #622 / 100",
  8533: 'si #8532 = 1 entonces valor = 0 sino valor = #5800 * 0.01',
  8524: 'base = #5800\nvalor = 2 * base / 100',
  8526: 'porc = @634\nbase = #5800\nvalor = base * porc / 100',
  6150: 'ACABA(#5800 * #629/100)',
  8522: 'base = #5800\nvalor = base * #622 / 100',
};

const val = (col, id, concepto, nombre, ini, fin, valor) => ({ [col]: id, ID_CONCEPTO: concepto, NOMBRE_LARGO: nombre, FEC_INICIO: `${ini} 00:00:00`, FEC_FIN: fin ? `${fin} 00:00:00` : '', VALOR: String(valor) });
const soc = (...a) => val('ID_SOCIEDAD', 'S1', ...a);
const conv = (id, ...a) => val('ID_CONVENIO', id, ...a);
const sindi = (id, ...a) => val('ID_SINDICATO', id, ...a);
const historia = (col, legs, id, ini = '2020-01-01', fin = '') => legs.map(l => ({ ID_EMPLEADO: l, FEC_INICIO: `${ini} 00:00:00`, FEC_FIN: fin ? `${fin} 00:00:00` : '', [col]: id }));

/**
 * Un cliente de cinco legajos con dos meses iguales salvo la ART fija, que
 * sube de 1.971 a 2.010 en noviembre y está cargada así en Meta4. `acum` es
 * 'legajo|pago|columna' → importe: cada caso lo toca y después arma las tablas.
 */
function escenario({ legs = ['1', '2', '3', '4', '5'], formulas = FORMULAS } = {}) {
  const acum = new Map();
  // `imput` (opcional, 'AAAA-MM-DD'): la fecha de imputación de la paga, si no es la del mes de pago (un retroactivo).
  const poner = (leg, pago, cols, imput = '') => { for (const [c, v] of Object.entries(cols)) { const k = `${leg}|${pago}|${c}|${imput}`; if (v === null) acum.delete(k); else acum.set(k, v); } };
  for (const l of legs) {
    for (const [pago, fija] of [[OCT, 1971], [NOV, 2010]]) {
      poner(l, pago, { IMP_NETO: 80000, IMP_REMUN: 100000, IMP_REM_CONTRIB: 100000, IMP_NOREM: 10000, PCT_JUB: 16, IMP_ART_FIJA: fija, IMP_SCVO: 500, IMP_ART_VAR: 2189 });
    }
  }
  const t = {
    conceptos: CONCEPTOS.map(c => ({ ...c })),
    rl_columnas: COLS.map(columna => ({ tabla: 'RL', columna })),
    hist_empresas: legs.map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A', ID_SOCIEDAD: 'S1' })),
    val_sociedad: [
      soc('6049', 'Valor ART fijo', '2026-01-01', '2026-10-31', '1971.0000'),
      soc('6049', 'Valor ART fijo', '2026-11-01', '', '2010.0000'),
      soc('729', 'Precio del seguro obligatorio', '2026-01-01', '', '500.0000'),
      soc('6090', 'Aporte patronal A.R.T.', '2026-01-01', '', '199.0000'),
    ],
    formulas_vigentes: Object.entries(formulas).map(([ID_CONCEPTO, LONG_INFO]) => ({ ID_CONCEPTO, LONG_INFO })),
  };
  const tablas = () => ({
    ...t,
    acumulado_largo: [...acum].map(([k, v]) => {
      const [legajo, pago, columna, imput] = k.split('|');
      return { legajo, fec_pago: `${pago} 00:00:00`, fec_imputacion: `${imput || `${pago.slice(0, 7)}-01`} 00:00:00`, columna, valor: String(v) };
    }),
  });
  return { t, poner, tablas, legs };
}
/** Suma la parte sindical al escenario: convenio 0014 con cuota del 2 %, liquidada bien a todos. */
function conSindical(e, { sindicatos = false } = {}) {
  for (const l of e.legs) for (const pago of [OCT, NOV]) e.poner(l, pago, { IMP_SIND: 2000, PCT_SIND: 2 });
  e.t.val_convenio = [conv('0014', '622', '% Cuota sindical', '2026-01-01', '', '2.0000')];
  e.t.hist_convenios = historia('ID_CONVENIO', e.legs, '0014');
  if (sindicatos) {
    e.t.val_sindicato = [sindi('APER', '622', '% Cuota sindical', '2026-01-01', '', '2.5000')];
    e.t.hist_sindicato = historia('ID_SINDICATO', ['3'], 'APER');
  }
  return e;
}
const correr = (e, opts = {}) => calcularContribuciones(armarPaquete(e.tablas ? e.tablas() : e, opts), opts.period || '2026-11', []);
const delLegajo = (r, l) => r.filas.filter(x => x.legajo === l);
const parte = (r, id) => r.partes.find(x => x.parte === id);
const alertados = (r) => [...new Set(r.filas.filter(f => f.alerta && f.legajo !== '').map(f => f.legajo))].sort().join();

// ── Exports, parser y parámetros ────────────────────────────────────────────

{
  const nec = NECESIDADES_CONTRIBUCIONES[ID];
  assert('exporta lo que necesita el orquestador: necesidades, título, columnas y parámetros del control',
    nec && Array.isArray(nec.tablas) && nec.meses === 1 && Array.isArray(nec.opcionales) && Array.isArray(nec.pide) && Array.isArray(nec.archivos)
    && !!TITULOS_CONTRIBUCIONES[ID] && typeof COLUMNAS_CONTRIBUCIONES[ID] === 'function');
  assert('lo único obligatorio es el acumulado y el catálogo de conceptos: lo demás lo mejora sin frenarlo',
    nec.tablas.join() === 'acumulado_largo,conceptos' && nec.opcionales.every(o => typeof o.falta === 'function' && o.sinElla));
  const cols = COLUMNAS_CONTRIBUCIONES[ID]({ legajo: { key: 'legajo' }, obs: { key: 'obs' }, sug: { key: 'sugerencia' } });
  assert('columnas: legajo primero, observación y sugerencia al final', cols[0].key === 'legajo' && cols.at(-2).key === 'obs' && cols.at(-1).key === 'sugerencia');
  const def = PARAMETROS_CONTRIBUCIONES.sindical_convenio_antes_que_sindicato;
  assert('parámetro: la precedencia sindical tiene la forma de PARAM_DEFS, por defecto sindicato antes que convenio, y está marcada a revisar',
    def.default === false && def.tipo === 'bool' && def.controles.includes(ID) && def.label && def.ayuda.includes('A revisar') && def.aRevisar === true
    && parametroValido('sindical_convenio_antes_que_sindicato', true));
  assert('parser: las cuatro tablas sindicales están declaradas como extra (un paquete viejo no las trae)',
    ['val_convenio', 'hist_convenios', 'val_sindicato', 'hist_sindicato'].every(t => PAQUETE_TABLAS[t]?.extra === true && PAQUETE_TABLAS[t].columnas.length === 4 + (t.startsWith('val') ? 1 : 0)));
  assert('parser: una tabla de convenios sin VALOR se informa como columna que falta',
    columnasFaltantes('val_convenio', ['ID_CONVENIO', 'ID_CONCEPTO', 'FEC_INICIO', 'FEC_FIN']).join() === 'VALOR');
  const csv = (name, text) => ({ name, text: async () => text });
  const carga = await leerCarga([
    csv('val_convenio.csv', 'id_convenio;ID_CONCEPTO;NOMBRE_LARGO;FEC_INICIO;FEC_FIN;VALOR\n0014;622;% Cuota sindical;2026-01-01 00:00:00;;2.0000\n'),
    csv('hist_convenios.csv', 'ID_EMPLEADO;FEC_INICIO;FEC_FIN;ID_CONVENIO\n1;2020-01-01 00:00:00;;0014\n'),
    csv('val_sindicato.csv', 'ID_SINDICATO;ID_CONCEPTO;FEC_INICIO;FEC_FIN;VALOR\nAPER;622;2026-01-01 00:00:00;;2.5000\n'),
    csv('hist_sindicato.csv', 'ID_EMPLEADO;FEC_INICIO;FEC_FIN;ID_SINDICATO\n1;2020-01-01 00:00:00;;APER\n'),
  ]);
  assert('parser: lee las cuatro, ninguna queda como tabla sin usar, y la columna en minúscula queda con el nombre que lee el control',
    carga.tablas.val_convenio?.[0].ID_CONVENIO === '0014' && carga.tablas.hist_sindicato?.length === 1 && carga.noUsadas.length === 0 && Object.keys(carga.faltantesPorTabla).length === 0,
    { noUsadas: carga.noUsadas, faltan: carga.faltantesPorTabla });
  assert('el redondeo del importe esperado es el del script: el medio centavo justo va al centavo par',
    aCentavosPar(0.125) === 0.12 && aCentavosPar(0.135) === 0.14 && aCentavosPar(2189.004) === 2189 && aCentavosPar(-0.125) === -0.12);
  assert('la mayoría es el 80 %', MODA_MINIMA === 0.8);
}

// ── Cliente sin diferencias: cambio general explicado por la tabla ─────────

{
  const r = correr(escenario());
  assert('sin diferencias: cinco legajos evaluados, ninguno para revisar, nada fuera de la cuenta de legajos y no es "sin comparables"',
    r.controlId === ID && r.conteos.evaluados === 5 && r.conteos.alertas === 0 && r.fueraDeLegajo.length === 0 && !r.sinComparables, { c: r.conteos, f: r.fueraDeLegajo, filas: r.filas });
  const cambio = r.filas.find(f => f.legajo === '' && f.parte === 'Cambios');
  assert('cambio general: la ART fija pasó de 1.971 a 2.010 para todos y sale UNA vez, sin legajo, no una por legajo',
    r.conteos.cambiosGenerales === 1 && r.filas.length === 1 && /1\.971,00 a 2\.010,00/.test(cambio?.obs) && /5 legajos/.test(cambio.obs), r.filas);
  assert('diferencia explicada: como 2.010 es lo cargado en Meta4 para el mes, el cambio sale como aviso "probablemente explicado" y no cuenta',
    cambio.alerta === false && cambio.aviso === true && cambio.sugerencia === 'explicado' && /valor vigente cargado en Meta4/.test(cambio.obs));
  assert('partes: cambios, ART fija, seguro de vida y ART variable corrieron; sindical no aplica (no se liquida ningún concepto sindical)',
    parte(r, 'cambios').estado === 'corrio' && parte(r, 'art_fija').estado === 'corrio' && parte(r, 'seguro_vida').estado === 'corrio'
    && parte(r, 'art_variable').estado === 'corrio' && parte(r, 'sindical').estado === 'no_aplica', r.partes);
  assert('ART variable por fórmula: la nota dice la base y el divisor de la fórmula (1,99 % = 199 dividido 10000, sobre 5811+4414)',
    r.notas.some(n => /A\.R\.T\. \(6093\): 5 pagas contra su fórmula de Meta4 \(base 5811\+4414, por 1,99 %: el valor cargado en 6090 dividido 10000\); 5 iguales/.test(n)), r.notas);
  assert('siempre dice que no valida la alícuota del contrato de ART', r.notas.some(n => n.includes('[FALTA: alícuota del contrato de ART por cliente]')));
}

{
  // Dos porcentajes en la misma base (dos zonas), que cambian los dos: un aviso, y con legajo el que no siguió a su grupo.
  const zonas = (nov = {}, tabla = null, antes = 12.35, deC = 1, n = 20) => {
    const e = escenario({ legs: Array.from({ length: n }, (_, i) => String(i + 1)) });
    for (const l of e.legs) { const zona = Number(l) > 10; e.poner(l, OCT, { PCT_JUB: zona ? antes : 10.77 }); e.poner(l, NOV, { PCT_JUB: nov[l] ?? (zona ? 11.74 : 10.17) }); }
    if (tabla) {
      const empresa = (l) => (Number(l) <= deC ? 'C' : Number(l) > 10 ? 'B' : 'A'), id = CONCEPTOS.find(c => c.N_ACUMULADO === 'PCT_JUB').ID_CONCEPTO;
      e.t.hist_empresas = e.t.hist_empresas.map(h => ({ ...h, ID_EMPRESA: empresa(h.ID_EMPLEADO) }));
      e.t.val_empresa = Object.entries(tabla).map(([x, v]) => ({ ID_EMPRESA: x, ID_SOCIEDAD: 'S1', ID_CONCEPTO: id, NOMBRE_LARGO: 'Porc', FEC_INICIO: '2026-11-01 00:00:00', FEC_FIN: '', VALOR: String(v) }));
    }
    const r = correr(e); return { r, general: r.filas.find(f => f.legajo === '' && f.parte === 'Cambios' && / pasó de 1[02],/.test(f.obs)) };
  };
  const dos = zonas({ 20: 11.35 });
  assert('dos porcentajes que cambian cada uno para su grupo salen en un solo aviso, y con legajo sólo el que cambió a otro valor',
    alertados(dos.r) === '20' && dos.general?.alerta === true && /de 10,77 % a 10,17 % \(10 legajos\) y de 12,35 % a 11,74 % \(9 legajos\)/.test(dos.general.obs) && dos.r.fueraDeLegajo.some(x => /no hay valor cargado/.test(x)), [dos.r.filas, dos.r.fueraDeLegajo]);
  const quedo = zonas({ 20: 12.35 });
  assert('el que se quedó en el porcentaje viejo sale con su legajo', alertados(quedo.r) === '20' && /sigue en 12,35 % y los otros 9 legajos/.test(delLegajo(quedo.r, '20')[0].obs), quedo.r.filas);
  const cargado = zonas({}, { A: 10.17, B: 11.74, C: 9 });
  assert('si Meta4 tiene cargados los valores nuevos es una diferencia explicada, y el de otra empresa con otro valor sale con su legajo',
    alertados(cargado.r) === '1' && cargado.general?.sugerencia === 'explicado' && /\(9 legajos\)/.test(cargado.general.obs), [cargado.r.filas, cargado.r.notas]);
  const uno = zonas(Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(i + 1), 10.17])), { A: 10.17, B: 10.17, C: 9 }, 10.77);
  assert('con el mismo cambio para todos, el de otra empresa con otro valor cargado también sale con su legajo',
    alertados(uno.r) === '1' && /para su empresa Meta4 tiene cargado 9 %/.test(delLegajo(uno.r, '1')[0].obs), [uno.r.filas, uno.r.notas]);
  const varios = zonas(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [String(i + 1), 10.17])), { A: 10.17, B: 10.17, C: 9 }, 10.77, 5, 40);
  assert('…y si son 5 o más salen juntos en un aviso para revisar', alertados(varios.r) === '' && varios.r.filas.some(f => f.alerta && /tiene cargado 9 % \(5 legajos\)/.test(f.obs))
    && varios.r.fueraDeLegajo.some(x => /5 legajos con 10,17 %/.test(x)), [varios.r.filas, varios.r.fueraDeLegajo]);
  const e = escenario({ legs: Array.from({ length: 10 }, (_, i) => String(i + 1)) });
  for (const l of e.legs) for (const pago of [OCT, NOV]) e.poner(l, pago, { PCT_JUB: Number(l) > 8 ? (pago === OCT ? 12.35 : 1.35) : 10.77 });
  assert('un par de legajos que cambian juntos salen con su legajo: no son un grupo', alertados(correr(e)) === '10,9', correr(e).filas);
}

{
  const e = escenario();
  e.t.val_sociedad = e.t.val_sociedad.filter(x => !(x.ID_CONCEPTO === '6049' && x.VALOR === '2010.0000')).map(x => (x.ID_CONCEPTO === '6049' ? { ...x, FEC_FIN: '' } : x));
  const r = correr(e);
  const cambio = r.filas.find(f => f.legajo === '' && f.parte === 'Cambios');
  assert('cambio general que lo cargado en Meta4 NO confirma (la tabla sigue en 1.971): para revisar, fuera de la cuenta de legajos, y el control no queda verde',
    cambio?.alerta === true && !cambio.aviso && /lo cargado en Meta4 dice 1\.971,00/.test(cambio.obs) && r.fueraDeLegajo.some(x => /cambió para todos/.test(x)), { cambio, f: r.fueraDeLegajo });
  assert('…y además cada paga de ART fija sale distinta de la tabla, por legajo (5 de 5)', r.conteos.alertas === 5 && delLegajo(r, '1').some(f => f.diferencia === 39 && f.pago === NOV));
}

// ── La alícuota baja para todos y además hay ajustes del mes anterior pagados con la nueva ──

{
  // El porcentaje pasa de 16 a 15 en noviembre. A dos legajos se les pagó en noviembre un ajuste de octubre, que sale con 15.
  const baja = (e) => { for (const l of ['1', '2', '3', '4', '5']) e.poner(l, NOV, { PCT_JUB: 15 }); return e; };
  const ajuste = (e, l, pago, imput) => e.poner(l, pago, { IMP_REMUN: 1000, PCT_JUB: 15 }, imput);
  const e = baja(escenario()); ajuste(e, '1', '2026-11-02', OCT); ajuste(e, '2', '2026-11-02', OCT);
  const r = correr(e), jub = r.filas.filter(f => /jubilacion/i.test(f.obs));
  assert('el cambio del porcentaje sale una sola vez para los cinco, aunque a dos se les haya pagado un ajuste de octubre con el nuevo',
    jub.length === 1 && jub[0].legajo === '' && /5 legajos/.test(jub[0].obs) && r.conteos.cambiosGenerales === 2, r.filas);
  const soloAjuste = baja(escenario()); soloAjuste.poner('1', OCT, { PCT_JUB: null });
  soloAjuste.poner('1', '2026-11-02', { PCT_JUB: 16 }, OCT); soloAjuste.poner('1', '2026-11-05', { PCT_JUB: 14 }, OCT);
  assert('el que del mes anterior sólo tiene ajustes se compara con el último', delLegajo(correr(soloAjuste), '1').some(f => /14 % el mes anterior y 15 % este mes/.test(f.obs)), delLegajo(correr(soloAjuste), '1'));

  // Octubre controlado con un paquete que ya trae los pagos de noviembre.
  const f = escenario(); ajuste(f, '1', '2026-11-02', OCT);
  for (const l of ['1', '2', '3', '4', '5']) f.poner(l, '2026-09-28', { IMP_NETO: 80000, IMP_REMUN: 100000, PCT_JUB: 16 });
  const oct = correr(f, { period: '2026-10' });
  assert('el mes controlado no mira los ajustes que se pagaron después de cerrarlo', !delLegajo(oct, '1').some(x => /jubilacion/i.test(x.obs)), delLegajo(oct, '1'));
  for (const l of ['1', '2', '3', '4', '5']) f.poner(l, '2026-09-28', { PCT_JUB: null });
  f.poner('2', '2026-11-02', { PCT_JUB: 15 }, '2026-09-28');
  const sinAnterior = correr(f, { period: '2026-10' });
  assert('…ni los del mes anterior', !delLegajo(sinAnterior, '2').some(x => /jubilacion/i.test(x.obs)), delLegajo(sinAnterior, '2'));
}

// ── Cambio por legajo, alta distinta del resto, persistentes ───────────────

{
  const e = escenario();
  e.poner('3', NOV, { PCT_JUB: 18 });                    // cambia el suyo
  e.poner('4', OCT, { PCT_JUB: 18 });                    // venía distinto y ahora es como el resto
  const r = correr(e);
  assert('cambio por legajo: el que pasa de 16 % a 18 % sale con su legajo', delLegajo(r, '3').some(f => f.alerta && /16 % el mes anterior y 18 % este mes\.$/.test(f.obs)), r.filas);
  assert('cambio por legajo: el que venía con 18 % y pasa al valor de todos también sale, aclarando que ahora es igual que el resto',
    delLegajo(r, '4').some(f => f.alerta && /18 % el mes anterior y 16 % este mes \(ahora igual que el resto\)/.test(f.obs)));
  assert('…y sólo esos dos legajos quedan para revisar', alertados(r) === '3,4' && r.conteos.alertas === 2 && r.conteos.evaluados === 5, r.conteos);
}

{
  const e = escenario({ legs: ['1', '2', '3', '4'] });
  e.poner('6', NOV, { IMP_NETO: 80000, IMP_REMUN: 100000, IMP_REM_CONTRIB: 100000, IMP_NOREM: 10000, PCT_JUB: 12, IMP_ART_FIJA: 2010, IMP_SCVO: 500, IMP_ART_VAR: 2189 });
  e.t.hist_empresas.push({ ID_EMPLEADO: '6', FEC_INICIO: '2026-11-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A', ID_SOCIEDAD: 'S1' });
  const r = correr(e);
  assert('alta distinta del 80 %: el legajo nuevo entra con 12 % y cuatro de cinco (justo el 80 %) tienen 16 %',
    alertados(r) === '6' && delLegajo(r, '6').some(f => /entra este mes con 12 % y el resto tiene 16 %/.test(f.obs)), r.filas);

  // Con tres de cuatro (75 %) no hay "resto": el alta no se marca.
  const e2 = escenario({ legs: ['1', '2', '3'] });
  e2.poner('6', NOV, { IMP_NETO: 80000, IMP_REMUN: 100000, IMP_REM_CONTRIB: 100000, IMP_NOREM: 10000, PCT_JUB: 12, IMP_ART_FIJA: 2010, IMP_SCVO: 500, IMP_ART_VAR: 2189 });
  const r2 = correr(e2);
  assert('alta distinta: si el valor más común lo tiene menos del 80 % (tres de cuatro), el legajo nuevo no se marca', !delLegajo(r2, '6').some(f => /entra este mes/.test(f.obs)), r2.filas);

  // El que ya venía distinto y sigue igual no se marca: va a la nota.
  const e3 = escenario();
  e3.poner('5', OCT, { PCT_JUB: 12 }); e3.poner('5', NOV, { PCT_JUB: 12 });
  const r3 = correr(e3);
  assert('el legajo que ya tenía un valor distinto el mes anterior y lo mantiene no se marca: queda nombrado en una nota',
    delLegajo(r3, '5').length === 0 && r3.notas.some(n => /ya tenían un valor distinto del resto el mes anterior y lo mantienen \(no se marcan\): 5 % Aporte patronal jubilacion: 12 %/.test(n)), r3.notas);
}

// ── ART fija: por paga, y el legajo con la ART fija dos veces ──────────────

{
  const e = escenario();
  // El legajo 2 cobra en dos quincenas; en la segunda la ART fija viene dos veces.
  const mitad = { IMP_NETO: 40000, IMP_REMUN: 50000, IMP_REM_CONTRIB: 50000, IMP_NOREM: 5000, PCT_JUB: 16, IMP_SCVO: 250 };
  e.poner('2', '2026-11-14', { ...mitad, IMP_ART_FIJA: 2010, IMP_ART_VAR: 1094.5 });
  e.poner('2', NOV, { ...mitad, IMP_ART_FIJA: 4020, IMP_ART_VAR: 1094.5 });
  e.t.val_sociedad = e.t.val_sociedad.map(x => (x.ID_CONCEPTO === '729' ? { ...x, VALOR: '250.0000', ID_SOCIEDAD: 'S2' } : x));   // seguro: fuera de este caso
  const r = correr(e);
  const fila = delLegajo(r, '2').find(f => f.parte === 'Contra lo cargado' && /ART fija/.test(f.concepto));
  assert('ART fija doble: la segunda quincena trae 4.020 contra 2.010 cargado, y sale esa paga (no la primera, que está bien)',
    fila?.pago === NOV && fila.liquidado === 4020 && fila.esperado === 2010 && fila.diferencia === 2010 && /2 veces el valor/.test(fila.obs)
    && delLegajo(r, '2').filter(f => f.parte === 'Contra lo cargado' && /ART fija/.test(f.concepto)).length === 1, delLegajo(r, '2'));
  assert('ART fija: se compara POR PAGA y no contra la suma del mes (sumando daría 6.030 y marcaría también la quincena buena)',
    !r.filas.some(f => f.liquidado === 6030) && r.notas.some(n => /ART fija: 5 pagas iguales a lo cargado en Meta4/.test(n)), r.notas);
  assert('ART variable por fórmula: cada quincena del legajo cierra con su propia base (55.000 por 1,99 % = 1.094,50)',
    !delLegajo(r, '2').some(f => /A\.R\.T\. \(6093\)/.test(f.concepto)) && r.notas.some(n => /A\.R\.T\. \(6093\): 6 pagas/.test(n)), r.notas);
  assert('sólo el legajo 2 queda para revisar', alertados(r) === '2', r.filas);
}

{
  // Una paga partida en dos tipos de pago es UNA paga: se suma (consolidar por legajo, D-038).
  const e = escenario();
  const t = e.tablas();
  const partida = t.acumulado_largo.filter(x => x.legajo === '1' && x.fec_pago.startsWith(NOV) && x.columna === 'IMP_ART_FIJA');
  partida[0].valor = '1005'; partida[0].tp_pago = '1';
  t.acumulado_largo.push({ ...partida[0], tp_pago: '2' });
  const r = correr(t);
  assert('una paga que vino en dos tipos de pago se suma antes de comparar (1.005 + 1.005 = 2.010: sin diferencia)', r.conteos.alertas === 0, r.filas);
  // El mismo legajo escrito '007' y '7' es el mismo empleado.
  const e2 = conSindical(escenario({ legs: ['7', '2', '3', '4', '5'] }));
  e2.t.hist_convenios = [...historia('ID_CONVENIO', ['2', '3', '4', '5'], '0014'), ...historia('ID_CONVENIO', ['007'], '0014')];
  const r2 = correr(e2);
  assert('el legajo de la historia de convenios se empareja con la clave del cliente ("007" y "7" son el mismo): los cinco se comparan',
    r2.notas.some(n => /Cuota sindical \(8520\): 5 pagas contra su fórmula/.test(n)) && r2.conteos.alertas === 0, r2.notas);
}

{
  // AYSA: el seguro de vida se liquida como "Seguro Obligatorio", y el valor cargado tiene el mismo nombre.
  const e = escenario();
  e.t.conceptos.find(c => c.ID_CONCEPTO === '7015').NOMBRE_LARGO = 'Seguro Obligatorio';
  e.t.conceptos.push({ ID_CONCEPTO: '7000', NOMBRE_LARGO: 'Seguro Colectivo', N_ACUMULADO: 'IMP_SEG_COL' }, { ID_CONCEPTO: '7012', NOMBRE_LARGO: 'Seguro Optativo', N_ACUMULADO: 'IMP_SEG_OPT' });
  e.t.rl_columnas.push({ tabla: 'RL', columna: 'IMP_SEG_COL' }, { tabla: 'RL', columna: 'IMP_SEG_OPT' });
  e.t.conceptos.find(c => c.ID_CONCEPTO === '729').N_ACUMULADO = 'PRECIO_SEG';       // hay bases que guardan el precio
  e.t.rl_columnas.push({ tabla: 'RL', columna: 'PRECIO_SEG' });
  e.t.val_sociedad = e.t.val_sociedad.map(x => (x.ID_CONCEPTO === '729' ? { ...x, ID_CONCEPTO: '7015', NOMBRE_LARGO: 'Seguro Obligatorio' } : x));
  for (const l of e.legs) for (const pago of [OCT, NOV]) e.poner(l, pago, { IMP_SEG_COL: 900, IMP_SEG_OPT: 70, PRECIO_SEG: 500 });
  e.poner('4', NOV, { IMP_SCVO: 480 });
  e.poner('5', NOV, { IMP_SCVO: null });
  const r = correr(e);
  assert('seguro de vida liquidado como "Seguro Obligatorio": se compara contra lo cargado y se avisa a quien no lo tiene',
    parte(r, 'seguro_vida').estado === 'corrio' && parte(r, 'seguro_vida_falta').estado === 'corrio' && delLegajo(r, '4').some(f => f.liquidado === 480 && f.esperado === 500)
    && delLegajo(r, '5').some(f => /Sin seguro de vida obligatorio \(7015\)/.test(f.obs)), [r.partes, r.filas]);
  assert('…y no toma el colectivo, el optativo ni el precio del seguro', alertados(r) === '4,5' && r.notas.some(n => /Seguro de vida obligatorio: 3 pagas iguales/.test(n)), r.filas);
}

{
  // Legajos sin ninguna ART con valores cargados para su sociedad: una nota que los cuenta, sin cambiar el color.
  const e = escenario();
  for (const pago of [OCT, NOV]) e.poner('5', pago, { IMP_ART_FIJA: null, IMP_ART_VAR: null });
  const nota = (r) => r.notas.find(n => /sin ninguna ART/.test(n));
  const r = correr(e);
  assert('sin ninguna ART en una sociedad con valores cargados: lo dice una nota, no marca al legajo ni cambia el color',
    /1 legajo liquidado en el mes sin ninguna ART.*: 5\./.test(nota(r) || '') && r.conteos.alertas === 0 && r.fueraDeLegajo.length === 0, [nota(r), r.filas]);
  e.t.val_sociedad = e.t.val_sociedad.filter(x => x.ID_CONCEPTO === '729');
  assert('…sin valores de ART cargados no hay nota', !nota(correr(e)));
}

// ── ART variable ────────────────────────────────────────────────────────────

{
  const e = escenario();
  e.poner('1', NOV, { IMP_ART_VAR: 2300 });
  const r = correr(e);
  const fila = delLegajo(r, '1').find(f => /6093/.test(f.concepto));
  assert('ART variable por fórmula: liquidado 2.300 contra 110.000 por 199 dividido 10.000 = 2.189, diferencia 111',
    fila?.liquidado === 2300 && fila.esperado === 2189 && fila.diferencia === 111 && /base 5811\+4414 = 110\.000,00, por el 1,99 % cargado, sociedad S1/.test(fila.obs) && alertados(r) === '1', fila);
  e.poner('1', NOV, { IMP_ART_VAR: 2189.01 });
  assert('ART variable por fórmula: un centavo de diferencia es igual', correr(e).conteos.alertas === 0);
  e.poner('1', NOV, { IMP_ART_VAR: 2189.02 });
  assert('ART variable por fórmula: dos centavos ya es diferencia', alertados(correr(e)) === '1');
}

{
  // Sin la fórmula del concepto: base supuesta (remuneración imponible) y escala deducida de las pagas.
  const e = escenario({ formulas: {} });
  delete e.t.formulas_vigentes;
  e.t.conceptos.find(c => c.ID_CONCEPTO === '6093').NOMBRE_LARGO = 'ART variable';
  for (const l of ['1', '2', '3', '4']) for (const pago of [OCT, NOV]) e.poner(l, pago, { IMP_ART_VAR: 1990 });
  const r = correr(e);
  const fila = delLegajo(r, '5').find(f => f.concepto === 'ART variable');
  assert('ART variable sin fórmula: la escala sale de la mayoría de las pagas (lo cargado guarda el porcentaje por 100) y se dice que la base es supuesta',
    parte(r, 'art_variable').estado === 'con_menos' && r.notas.some(n => /la base es SUPUESTA .* multiplicado por 100\); 5 pagas, 4 iguales/.test(n)), r.notas);
  assert('diferencia explicada: el legajo liquidado con 2.189 sale para revisar, con la pista de que cierra si a la base se le suma la suma no remunerativa',
    fila?.alerta === true && fila.sugerencia === 'explicado' && fila.diferencia === 199 && /se cierra si a la base se le suma Suma no remunerativa \(4414\)/.test(fila.obs) && alertados(r) === '5', fila);
  {
    // PGI: el retroactivo de octubre se paga el mismo día que noviembre, con otra imputación y sin ART propia; Meta4
    // calcula la ART de noviembre sobre las dos bases. 1,99 % de (100.000 + 20.000) = 2.388.
    const e2 = escenario({ formulas: {} });
    delete e2.t.formulas_vigentes;
    e2.t.conceptos.find(c => c.ID_CONCEPTO === '6093').NOMBRE_LARGO = 'ART variable';
    for (const l of e2.legs) for (const pago of [OCT, NOV]) e2.poner(l, pago, { IMP_ART_VAR: 1990 });
    e2.poner('2', NOV, { IMP_ART_VAR: 2388 });
    e2.poner('2', NOV, { IMP_REM_CONTRIB: 20000, IMP_REMUN: 20000 }, '2026-10-01');
    const r2 = correr(e2);
    assert('ART variable con base supuesta: el retroactivo pagado el mismo día con otra imputación suma a la base y no se marca',
      !delLegajo(r2, '2').some(f => f.alerta && f.concepto === 'ART variable') && r2.notas.some(n => /1 paga cierra sumando a la base la de otra imputación pagada el mismo día/.test(n)),
      [delLegajo(r2, '2'), r2.notas.filter(n => /ART variable/.test(n))]);
    e2.poner('3', NOV, { IMP_ART_VAR: 2500 });
    e2.poner('3', NOV, { IMP_REM_CONTRIB: 20000 }, '2026-10-01');
    assert('…y si tampoco cierra con el retroactivo, sale', delLegajo(correr(e2), '3').some(f => f.alerta && f.concepto === 'ART variable'));
  }
  {
    // PGI, julio: un pago del 18 sin ART y el del 25 con la ART de los dos. La fórmula vino, con condiciones que la app
    // no lee. 1,99 % de (100.000 + 50.000) = 2.985.
    const e3 = escenario({ formulas: { ...FORMULAS, 6093: 'si #202 = 0 entonces\nbase = 0\nsino\nbase = #5811 + HAB.NOREM\nfin si\nvalor = base * #6090 / 10000 * #203' } });
    for (const l of e3.legs) for (const pago of [OCT, NOV]) e3.poner(l, pago, { IMP_ART_VAR: 1990 });
    e3.t.conceptos.find(c => c.ID_CONCEPTO === '6093').NOMBRE_LARGO = 'ART variable';
    e3.poner('2', '2026-11-18', { IMP_NETO: 40000, IMP_REM_CONTRIB: 50000 });
    e3.poner('2', NOV, { IMP_ART_VAR: 2985 });
    const deArt = (r, l) => delLegajo(r, l).filter(f => f.alerta && f.concepto === 'ART variable');
    const r3 = correr(e3);
    assert('ART variable: la paga que cierra sumando otra anterior del mes que no llevó ART no se marca, y la nota dice cuáles son',
      deArt(r3, '2').length === 0 && r3.notas.some(n => /1 paga cierra sumando a la base la de otra paga del mes que no llevó ART propia \(legajo 2: la del 2026-11-28 con la del 2026-11-18\)/.test(n)),
      [deArt(r3, '2'), r3.notas.filter(n => /ART variable/.test(n))]);
    assert('…y con la fórmula en el paquete no dice que falta: dice que tiene condiciones que la app no lee',
      !r3.notas.some(n => /FALTA: formulas_vigentes|no está la fórmula/.test(n)) && r3.notas.some(n => /ART variable \(6093\): la fórmula del concepto está en el paquete, pero tiene condiciones/.test(n)),
      r3.notas.filter(n => /ART variable/.test(n)));
    e3.poner('2', NOV, { IMP_ART_VAR: 2987 });
    const r4 = correr(e3);
    assert('…si no cierra al peso sigue marcada, contra la base de su propia paga', deArt(r4, '2').length === 1 && deArt(r4, '2')[0].esperado === 1990 && /está en el paquete, pero tiene condiciones/.test(deArt(r4, '2')[0].obs), deArt(r4, '2'));
    // La paga del 18 ya entró en la ART del 25: no vuelve a explicar la del 28.
    e3.poner('2', '2026-11-25', { IMP_NETO: 80000, IMP_REM_CONTRIB: 100000, IMP_ART_VAR: 2985 });
    e3.poner('2', NOV, { IMP_ART_VAR: 2985 });
    assert('…y una paga sin ART explica a una sola: la segunda que la suma sale', deArt(correr(e3), '2').map(f => f.pago).join() === NOV, deArt(correr(e3), '2'));
    // Dos pagas del mismo día con la misma ART no se explican las dos con el mismo retroactivo.
    const e4 = escenario({ formulas: { ...FORMULAS, 6093: 'si #202 = 0 entonces\nbase = 0\nsino\nbase = #5811 + HAB.NOREM\nfin si\nvalor = base * #6090 / 10000 * #203' } });
    for (const l of e4.legs) for (const pago of [OCT, NOV]) e4.poner(l, pago, { IMP_ART_VAR: 1990 });
    e4.t.conceptos.find(c => c.ID_CONCEPTO === '6093').NOMBRE_LARGO = 'ART variable';
    e4.poner('3', NOV, { IMP_ART_VAR: 2388 });                                                       // 1,99 % de (100.000 + 20.000)
    e4.poner('3', NOV, { IMP_REM_CONTRIB: 20000 }, '2026-10-01');
    const r6 = correr(e4);
    assert('ART variable: el retroactivo explica a una paga', deArt(r6, '3').length === 0 && r6.notas.some(n => /1 paga cierra sumando a la base la de otra imputación/.test(n)), r6.notas);
    e4.poner('3', NOV, { IMP_NETO: 80000, IMP_REM_CONTRIB: 100000, IMP_ART_VAR: 2388 }, '2026-09-01');
    assert('…y no a la segunda del mismo día', deArt(correr(e4), '3').length === 1, deArt(correr(e4), '3'));
    // Lo mismo con la fórmula que sí se lee.
    const e5 = escenario();
    e5.poner('2', '2026-11-18', { IMP_NETO: 40000, IMP_REM_CONTRIB: 50000 });
    e5.poner('2', NOV, { IMP_ART_VAR: 3184 });           // 1,99 % de (110.000 + 50.000)
    const r5 = correr(e5);
    assert('ART variable por fórmula: también suma la paga anterior del mes sin ART propia, sólo si cierra', alertados(r5) === ''
      && r5.notas.some(n => /6093.*1 paga cierra sumando a la base la de otra paga del mes/.test(n)), [r5.filas, r5.notas.filter(n => /6093/.test(n))]);
    // Si la paga anterior ya llevó su ART variable por otro concepto, no explica nada.
    e5.t.conceptos.push({ ID_CONCEPTO: '6094', NOMBRE_LARGO: 'Contrib. ART variable complemento', N_ACUMULADO: 'IMP_ART_VAR2' });
    e5.t.rl_columnas.push({ tabla: 'RL', columna: 'IMP_ART_VAR2' });
    e5.poner('2', '2026-11-18', { IMP_ART_VAR2: 995 });
    const r7 = correr(e5);
    assert('…y no la que ya llevó ART variable por otro concepto', delLegajo(r7, '2').some(f => f.alerta && f.pago === NOV && f.liquidado === 3184), r7.filas);
  }
  e.poner('5', NOV, { IMP_ART_VAR: 2500 });
  const r2 = correr(e);
  assert('…y si ningún concepto de la paga la cierra, sale sin sugerencia', delLegajo(r2, '5').find(f => f.concepto === 'ART variable')?.sugerencia === null);
  // Ninguna escala explica nada: no se inventa una.
  for (const l of e.legs) e.poner(l, NOV, { IMP_ART_VAR: 7777 });
  const r3 = correr(e);
  assert('ART variable sin fórmula y sin ninguna escala que cierre: no se compara, se dice y el control no queda verde',
    r3.fueraDeLegajo.some(x => /ART variable: ninguna paga se explica/.test(x)) && !r3.filas.some(f => f.legajo !== '' && f.concepto === 'ART variable'), r3.fueraDeLegajo);
}

{
  // TIM: la ART variable se reparte en 6093 (mes) + 6094 (SAC), el 8852 es su total ("valor = @6093 + @6094") y la
  // fórmula del 6093 tiene la base en un "si … entonces base = … si no base = …". Antes la app tomaba la primera base
  // (5500, que trae el SAC) para el 6093 y comparaba el total 8852 contra la base del mes: dos filas espejo por legajo.
  const e = escenario({ formulas: { ...FORMULAS,
    6093: 'si #920 <> 0 entonces\nBASE = #5500-#1042\nsi no\nbase = #5811 + HAB_C_AP.TOT_NOREM\nfin si\nvalor = base * #6090 / 10000\nACABA(valor)',
    8852: 'valor=@6093+@6094\nACABA(valor)' } });
  e.t.conceptos.find(c => c.ID_CONCEPTO === '6093').NOMBRE_LARGO = 'Aporte Patronal A.R.T.';
  e.t.conceptos.push(
    { ID_CONCEPTO: '6094', NOMBRE_LARGO: 'Aporte Patronal A.R.T. SAC', N_ACUMULADO: 'IMP_ART_SAC' },
    { ID_CONCEPTO: '8852', NOMBRE_LARGO: 'Total ART Variable', N_ACUMULADO: 'IMP_ART_TOT' },
    { ID_CONCEPTO: '5500', NOMBRE_LARGO: 'Total devengos', N_ACUMULADO: 'IMP_DEV' },
    { ID_CONCEPTO: '1042', NOMBRE_LARGO: 'Descuento de devengos', N_ACUMULADO: 'IMP_DESC' });
  e.t.rl_columnas.push(...['IMP_ART_SAC', 'IMP_ART_TOT', 'IMP_DEV', 'IMP_DESC'].map(columna => ({ tabla: 'RL', columna })));
  for (const l of e.legs) for (const pago of [OCT, NOV]) e.poner(l, pago, { IMP_ART_VAR: 1990, IMP_ART_SAC: 995, IMP_ART_TOT: 2985, IMP_DEV: 150000 });
  const r = correr(e);
  const artLeg = r.filas.filter(f => f.legajo !== '' && f.alerta && /A\.R\.T|ART variable|8852/.test(f.concepto));
  assert('ART variable repartida en mes + SAC con total: ningún legajo marcado (el 6093 con base condicional no se lee como "base = 5500"; el total 8852 no se compara)',
    artLeg.length === 0, artLeg.map(f => [f.legajo, f.concepto, f.liquidado, f.esperado]));
  assert('…las pagas que no cierran con la rama que se puede calcular (5500-1042) no se recalculan, no van a la base supuesta y se dice',
    r.notas.some(n => /A\.R\.T\. \(6093\): 0 pagas contra su fórmula de Meta4 \(base 5500-1042 o otra con términos que no son conceptos.*; 5 pagas no se recalcularon/.test(n))
    && !r.notas.some(n => /ART variable \(6093\) sin fórmula de Meta4/.test(n)) && parte(r, 'art_variable').estado === 'con_menos', r.notas.filter(n => /A\.R\.T|ART variable/.test(n)));
  e.poner('5', NOV, { IMP_ART_TOT: 3000 });
  assert('…y el total que no es la suma de los dos se marca en su legajo', alertados(correr(e)) === '5' && delLegajo(correr(e), '5').some(f => /8852/.test(f.concepto) && f.esperado === 2985 && f.diferencia === 15), correr(e).filas);
  e.poner('5', NOV, { IMP_ART_TOT: 2985 });
  e.poner('2', NOV, { IMP_DEV: 100000 });
  e.poner('1', NOV, { IMP_DEV: 100000, IMP_ART_VAR: 2300 });
  const r2 = correr(e);
  assert('…una paga que cierra con la rama que se puede calcular cuenta como igual',
    r2.notas.some(n => /A\.R\.T\. \(6093\): 1 paga contra su fórmula.*; 1 igual; 4 pagas no se recalcularon/.test(n)), r2.notas.filter(n => /6093/.test(n)));
  assert('…y la que no cierra con ninguna sigue sin marcarse: la otra rama no se puede calcular',
    !delLegajo(r2, '1').some(f => f.alerta && /A\.R\.T|ART variable/.test(f.concepto)), delLegajo(r2, '1'));
}

{
  // Bonafide: el 8850 se llama "Total ART Fijo" y su fórmula copia la ART VARIABLE. Se sumaba a la fija y marcaba a toda la nómina.
  const con8850 = (formula) => {
    const e = escenario({ formulas: { ...FORMULAS, ...(formula ? { 8850: formula } : {}) } });
    e.t.conceptos.push({ ID_CONCEPTO: '8850', NOMBRE_LARGO: 'Total ART Fijo', N_ACUMULADO: 'IMP_ART_TF' });
    e.t.rl_columnas.push({ tabla: 'RL', columna: 'IMP_ART_TF' });
    for (const l of e.legs) { e.poner(l, OCT, { IMP_ART_TF: 2100 }); e.poner(l, NOV, { IMP_ART_TF: 2100 + Number(l) }); }
    return e;
  };
  const deLaFija = (r) => r.filas.filter(f => f.alerta && f.legajo !== '' && (f.concepto === 'ART fija' || /8850/.test(f.concepto)));
  for (const f of ['\r\nACABA(#6093)\r\nacaba(RedonCent(RESULTADO))', 'valor=#6093\nacaba(valor)', "acaba(@6093 + @6050) ' total"]) {
    const r = correr(con8850(f));
    assert(`un "Total ART Fijo" que sólo repite o suma otros conceptos no se compara, y se dice (${JSON.stringify(f)})`,
      deLaFija(r).length === 0 && r.notas.some(n => /^No se compara porque la fórmula de Meta4 sólo repite o suma.*8850.*6093/.test(n)), [deLaFija(r), r.notas]);
  }
  const mal = con8850('ACABA(#6093)');
  mal.poner('2', NOV, { IMP_ART_FIJA: 1971 });
  assert('…y una ART fija mal liquidada se sigue marcando', correr(mal).filas.some(f => f.legajo === '2' && f.alerta && f.concepto === 'ART fija' && f.liquidado === 1971));
  // En la fija el que no da lo que repite se avisa sin marcar: acá el 8850 trae 2.101 a 2.105 y el 6093, 2.189.
  const noDa = correr(con8850('ACABA(#6093)'));
  assert('…y si no da lo que repite, una nota lo dice sin cambiar el color', noDa.conteos.alertas === 0
    && noDa.notas.some(n => /8850\) no siempre da lo que repite.*0 pagas iguales y 5 distintas \(1, 2, 3, 4, 5\)\. Este aviso no cambia el color/.test(n)), noDa.notas);
  const siDa = con8850('ACABA(#6093)');
  for (const l of siDa.legs) siDa.poner(l, NOV, { IMP_ART_TF: 2189 });
  assert('…y si da, no se dice nada', !correr(siDa).notas.some(n => /no siempre da/.test(n)));
  assert('sin fórmula, o con una que hace otra cuenta, se sigue comparando: no se adivina',
    [null, 'base=#5811\nvalor=base*#6090/10000\nacaba(valor)', 'acaba(#6093*2)'].every(f => deLaFija(correr(con8850(f))).length > 0));
  assert('una fórmula que no se puede leer entera (el "si" en la misma línea, paréntesis anidados) tampoco se toma como copia',
    ['valor = #6093\nsi ##74 = 1 entonces valor = @6049\nacaba(valor)', 'valor = #6093\nacaba(RedonCent((valor * 2) / 3))', 'valor = #6093\nresultado = 5000\nacaba(RedonCent(RESULTADO))'].every(f => deLaFija(correr(con8850(f))).length > 0));
  const sinMirar = con8850('acaba(@6051)');
  sinMirar.t.conceptos.push({ ID_CONCEPTO: '6051', NOMBRE_LARGO: 'Contribucion A.R.T. fija', N_ACUMULADO: 'IMP_ART_51' });
  sinMirar.t.rl_columnas.push({ tabla: 'RL', columna: 'IMP_ART_51' });
  for (const l of sinMirar.legs) sinMirar.poner(l, NOV, { IMP_ART_51: 2100 });
  assert('si el concepto que copia no lo mira ninguna parte del control, se sigue comparando', deLaFija(correr(sinMirar)).length > 0);
  const delSac = con8850('acaba(#6094)');
  delSac.t.conceptos.push({ ID_CONCEPTO: '6094', NOMBRE_LARGO: 'Aporte Patronal A.R.T. SAC', N_ACUMULADO: 'IMP_ART_SAC' });
  delSac.t.rl_columnas.push({ tabla: 'RL', columna: 'IMP_ART_SAC' });
  for (const l of delSac.legs) delSac.poner(l, NOV, { IMP_ART_SAC: 2100 });
  assert('…como la ART del SAC sin su fórmula, que tampoco se recalcula', deLaFija(correr(delSac)).length > 0);
  const sinLiquidar = con8850('ACABA(#6093)');
  for (const l of sinLiquidar.legs) sinLiquidar.poner(l, NOV, { IMP_ART_VAR: null });
  assert('…y si el que copia no se liquidó en el mes, también', deLaFija(correr(sinLiquidar)).length > 0);
  const copiaTabla = escenario({ formulas: { ...FORMULAS, 6050: 'si @@74 <> 1 entonces acaba(0)\nacaba(@6049)' } });
  copiaTabla.poner('3', NOV, { IMP_ART_FIJA: 1971 });
  // Lo mismo con la ART variable: el "Total ART Variable" que copia el 6093 anulaba el control y escondía al mal liquidado (D-184).
  const escTotal = (f6093, formula, { bien = 1990, mal = 2500, total = mal } = {}) => {
    const e = escenario({ formulas: { ...FORMULAS, 6093: f6093, ...(formula ? { 8852: formula } : {}) } });
    e.t.conceptos.find(c => c.ID_CONCEPTO === '6093').NOMBRE_LARGO = 'ART variable';
    e.t.conceptos.push({ ID_CONCEPTO: '8852', NOMBRE_LARGO: 'Total ART Variable', N_ACUMULADO: 'IMP_TV' });
    e.t.rl_columnas.push({ tabla: 'RL', columna: 'IMP_TV' });
    for (const l of e.legs) for (const pago of [OCT, NOV]) e.poner(l, pago, { IMP_ART_VAR: l === '3' && pago === NOV ? mal : bien, IMP_TV: l === '3' && pago === NOV ? total : bien });
    return e;
  };
  const conTotal = (...a) => correr(escTotal(...a));
  const deLaVariable = (r) => r.filas.filter(f => f.alerta && /ART variable/i.test(f.concepto)).map(f => f.legajo).join();
  const noSeLee = 'si #202 = 0 entonces\nbase = 0\nsino\nbase = #5811 + HAB.NOREM\nfin si\nvalor = base * #6090 / 10000 * #203';
  for (const f of ['ACABA(#6093)', 'valor = @6093\nacaba(valor)']) {
    const r = conTotal(noSeLee, f);
    assert(`un "Total ART Variable" que copia otro concepto no se suma: el legajo mal liquidado se marca (${JSON.stringify(f)})`,
      deLaVariable(r) === '3' && !r.fueraDeLegajo.length && r.notas.some(n => /^No se compara porque la fórmula de Meta4 sólo repite o suma.*8852.*6093/.test(n)), [deLaVariable(r), r.fueraDeLegajo]);
    const bien = conTotal(FORMULAS[6093], f, { bien: 2189, mal: 2189 });
    assert('…y si el 6093 se calcula con su fórmula y está bien, no sale ningún aviso', deLaVariable(bien) === '' && !bien.fueraDeLegajo.length, [deLaVariable(bien), bien.fueraDeLegajo]);
    assert('…y si está mal, se marca por su fórmula', deLaVariable(conTotal(FORMULAS[6093], f, { bien: 2189 })) === '3');
  }
  assert('…si el total hace otra cuenta, o copia uno que el control no mira, sigue entrando como antes',
    ['ACABA(#6093*2)', 'ACABA(#5811)', null].every(f => conTotal(noSeLee, f).fueraDeLegajo.some(t => /ART variable/.test(t))));

  // El total no se compara contra el porcentaje, pero tiene que dar lo que repite su fórmula, paga por paga (D-184).
  const delTotal = (r) => r.filas.filter(f => f.alerta && /8852/.test(f.concepto)).map(f => [f.legajo, f.liquidado, f.esperado, f.diferencia].join('|')).join();
  for (const [que, f6093, bien] of [['con la fórmula del 6093', FORMULAS[6093], 2189], ['sin poder leerla', noSeLee, 1990]]) {
    const r = conTotal(f6093, 'ACABA(#6093)', { bien, mal: bien, total: 2500 });
    assert(`el total mal liquidado en un legajo se marca, y sólo en ése (${que})`, alertados(r) === '3' && delTotal(r) === `3|2500|${bien}|${2500 - bien}`
      && !r.fueraDeLegajo.length && !r.notas.some(n => /^No se compara/.test(n)) && r.notas.some(n => /Total ART Variable \(8852\).*4 pagas iguales y 1 distinta/.test(n)), [r.filas.filter(f => f.alerta), r.fueraDeLegajo, r.notas]);
    // El 6093 sólo al legajo 1; los demás cobraron la ART nada más que en el total: ahí el total es lo que se compara.
    const e = escTotal(f6093, 'ACABA(#6093)', { bien, mal: bien, total: 2500 });
    for (const l of ['2', '3', '4', '5']) e.poner(l, NOV, { IMP_ART_VAR: null });
    const b = correr(e);
    assert(`…si el concepto que repite no está en la paga, el total se compara contra el porcentaje: se marca al mal liquidado y no a los demás (${que})`,
      alertados(b) === '3' && !b.fueraDeLegajo.length && b.filas.some(f => f.legajo === '3' && f.alerta && f.liquidado === 2500 && f.esperado === bien)
        && b.notas.some(n => /8852\): en 4 pagas no está .*6093\).*Ahí se toma el total en su lugar/.test(n)), [b.filas.filter(f => f.alerta), b.fueraDeLegajo]);
    for (const l of e.legs) e.poner(l, NOV, { IMP_TV: null, IMP_ART_VAR: l === '3' ? 2500 : bien });
    assert(`…y sin el total liquidado, no hay nada distinto que decir del total (${que})`, delTotal(correr(e)) === '' && alertados(correr(e)) === '3');
  }
  const ninguno = escTotal(FORMULAS[6093], 'ACABA(#6093)', { bien: 2189, mal: 2189 });
  for (const l of ninguno.legs) ninguno.poner(l, NOV, { IMP_TV: 3000 });
  const rNinguno = correr(ninguno);
  assert('…si el total no da en ninguna paga no se sabe quién está mal: un solo aviso, y no queda verde', alertados(rNinguno) === '' && rNinguno.fueraDeLegajo.length === 1
    && rNinguno.filas.filter(f => f.alerta).length === 1 && /en ninguna de las 5 pagas/.test(rNinguno.filas.find(f => f.alerta).obs), rNinguno.filas);
  // La fórmula que elige entre dos conceptos vale con cualquiera de los dos.
  const elige = escTotal(FORMULAS[6093], 'si #74 = 1 entonces\nvalor = @6093\nsino\nvalor = @6050\nfin si\nacaba(valor)', { bien: 2189, mal: 2189 });
  elige.poner('4', NOV, { IMP_TV: 2010 });
  assert('un total que según el caso repite uno u otro concepto: vale el importe de cualquiera', alertados(correr(elige)) === '');
  elige.poner('4', NOV, { IMP_TV: 2011 });
  assert('…y el que no es ninguno se marca', alertados(correr(elige)) === '4');

  assert('el 6050 que copia el valor cargado (6049) es el que se controla: no se saca', correr(copiaTabla).filas.some(f => f.legajo === '3' && f.alerta && f.concepto === 'ART fija'));
}

{
  // Sportline: la base general y otra para un convenio ("si #221 = "0045" entonces base = …"). Antes de la rama
  // por convenio se tomaba sólo la primera; descartar la fórmula entera marcaba a casi todos contra la base supuesta.
  const e = escenario({ formulas: { ...FORMULAS,
    6093: 'base = #5811 + #4414\nsi #221 = "0045" entonces base = #5811\nvalor = base * #6090 / 10000\nACABA(valor)' } });
  e.poner('3', NOV, { IMP_ART_VAR: 1990 });              // la del convenio 0045: 1,99 % de 100.000
  e.poner('4', NOV, { IMP_ART_VAR: 2500 });              // ninguna rama
  const r = correr(e);
  const marcados = [...new Set(r.filas.filter(f => f.legajo !== '' && f.alerta && /A\.R\.T/.test(f.concepto)).map(f => f.legajo))];
  assert('ART variable con base general y otra por convenio: la paga que cierra con cualquiera de las dos es igual; sólo sale la que no cierra con ninguna',
    marcados.join() === '4' && r.notas.some(n => /A\.R\.T\. \(6093\): 5 pagas contra su fórmula de Meta4 \(base 5811\+4414 o 5811,.*4 iguales\.$/.test(n)), [marcados, r.notas.filter(n => /6093/.test(n))]);
  const f4 = delLegajo(r, '4').find(f => /6093/.test(f.concepto));
  assert('…y se informa contra la rama más cercana', f4 && /base 5811\+4414 = .*la más cercana de 2 ramas/.test(f4.detalle || f4.texto || JSON.stringify(f4)), f4);
}

{
  // En noviembre el porcentaje está cargado como 19,9 y desde diciembre como 199; la fórmula de hoy (que divide por 10.000) espera 199.
  const ART = 'Aporte patronal A.R.T.', conPct = (...filas) => { const x = escenario(); x.t.val_sociedad = [...x.t.val_sociedad.filter(v => v.ID_CONCEPTO !== '6090'), ...filas]; return x; };
  const NOV_19 = soc('6090', ART, '2026-01-01', '2026-11-30', '19.9000'), DIC_199 = soc('6090', ART, '2026-12-01', '', '199.0000');
  const marcados = (r) => [...new Set(r.filas.filter(f => f.alerta && /6093/.test(f.concepto) && f.legajo).map(f => f.legajo))].join();
  const e = conPct(NOV_19, DIC_199);
  e.poner('4', NOV, { IMP_ART_VAR: 2500 });
  const r = correr(e);
  assert('ART variable: si después del mes la tabla cambió de escala, el porcentaje se lleva a la de hoy y se dice', marcados(r) === '4' && r.notas.some(n => /6093\).*otra escala.*se tomó 199,00 donde dice 19,90/.test(n)), [marcados(r), r.notas]);
  assert('…si la tabla no cambió de escala, no se busca una que explique lo pagado', marcados(correr(conPct(soc('6090', ART, '2026-01-01', '', '19.9000')))) === '1,2,3,4,5');
  assert('…ni se toma por escala un porcentaje que de verdad subió seis veces', marcados(correr(conPct(soc('6090', ART, '2026-01-01', '2026-11-30', '199.0000'), soc('6090', ART, '2026-12-01', '', '1200.0000')))) === '');
  assert('…y un aumento posterior no tapa el cambio de escala', marcados(correr(conPct(NOV_19, soc('6090', ART, '2026-12-01', '2026-12-31', '199.0000'), soc('6090', ART, '2027-01-01', '', '398.0000')))) === '');
  const pordiez = escenario();
  for (const l of pordiez.legs) pordiez.poner(l, NOV, { IMP_ART_VAR: 21890 });
  assert('…y una ART diez veces mayor a toda la nómina se marca', marcados(correr(pordiez)) === '1,2,3,4,5');
  // La escala cambia entre el mes imputado y el de pago: el retroactivo de octubre va a la escala de hoy.
  const cruza = (importe) => { const x = conPct(soc('6090', ART, '2026-01-01', '2026-10-31', '19.9000'), soc('6090', ART, '2026-11-01', '', '199.0000')); x.poner('2', NOV, { IMP_REM_CONTRIB: 10000, IMP_ART_VAR: importe }, '2026-10-01'); return marcados(correr(x)); };
  assert('…y un retroactivo que cruza el cambio de escala no vale diez veces menos', cruza(199) === '' && cruza(19.9) === '2', [cruza(199), cruza(19.9)]);
}

{
  // El porcentaje de la ART cambia en noviembre (1,99 a 3,98 %) y la mensual salió con el viejo: la diferencia va en otra paga del mes.
  const e = escenario();
  e.t.val_sociedad = [...e.t.val_sociedad.filter(v => v.ID_CONCEPTO !== '6090'),
    soc('6090', 'Aporte patronal A.R.T.', '2026-01-01', '2026-10-31', '199.0000'), soc('6090', 'Aporte patronal A.R.T.', '2026-11-01', '', '398.0000')];
  const FIN = '2026-11-30';
  e.poner('1', FIN, { IMP_ART_VAR: 2189 });                                                       // 2.189 + 2.189 = 3,98 % de 110.000
  for (const l of ['2', '3']) e.poner(l, NOV, { IMP_ART_VAR: 4378 });
  e.poner('2', NOV, { IMP_REM_CONTRIB: 10000, IMP_ART_VAR: 199 }, '2026-10-01');                   // retroactivo de octubre, con el de octubre
  e.poner('3', NOV, { IMP_REM_CONTRIB: 10000, IMP_ART_VAR: 250 }, '2026-10-01');                   // con ninguno de los dos
  e.poner('5', FIN, { IMP_ART_VAR: 1000 });                                                       // la diferencia quedó corta; el 4 no la tiene
  const r = correr(e), art = r.filas.filter(f => f.alerta && /6093/.test(f.concepto));
  assert('ART variable pagada en partes: si lo imputado al mes da con el porcentaje cargado, no se marca; sin la diferencia, o corta, sí',
    !art.some(f => f.legajo === '1') && ['4', '5'].every(l => art.some(f => f.legajo === l)) && r.notas.some(n => /6093\).*2 pagadas en partes/.test(n)), art);
  assert('…y un retroactivo vale con el porcentaje del mes al que se imputó, no con cualquiera',
    !art.some(f => f.legajo === '2') && art.some(f => f.legajo === '3') && r.notas.some(n => /6093\).*1 retroactivo con el porcentaje del mes al que se imputó/.test(n)), [art, r.notas]);
  e.poner('2', NOV, { IMP_ART_VAR: 0 });
  assert('…y no tapa que a la paga del mes le falte la ART', correr(e).filas.some(f => f.alerta && /6093/.test(f.concepto) && f.legajo === '2'));
}

{
  // Las ramas de la base, leídas de la fórmula tal como la trae Meta4.
  const txt = (rs) => rs.map(x => (x ? x.map(([sg, c]) => `${sg < 0 ? '-' : '+'}${c}`).join('') : 'null')).join(' | ');
  assert('ramas: TIM 6093 (si / si no, una rama con términos que no son conceptos)',
    txt(ramasDeBase('si #920 <> 0 entonces\nBASE = #5500-#1042\nsi no\nbase = #5811 + HAB_C_AP.TOT_NOREM\nfin si\nvalor = base * #6090 / 10000')) === '+5500-1042 | null');
  assert('ramas: Sportline 6093 (base general y otra por convenio en un si de una línea)',
    txt(ramasDeBase('base = #5811+#4500\nsi #221 = "0045" entonces base = #5811+#4503\nvalor = base * #6090 / 10000')) === '+5811+4500 | +5811+4503');
  assert('ramas: TIM 8527 (la base se completa con "base = base + …")',
    txt(ramasDeBase('base = #5800+#4125+#3857\nbase = base + #3500+#3501\nvalor = base * #625 / 100')) === '+5800+4125+3857+3500+3501');
  assert('ramas: "base = base + …" dentro de un si suma una rama y deja la otra',
    txt(ramasDeBase('base = #5800\nsi #10 = 1 entonces\nbase = base + #3500\nfin si\nvalor = base * #625 / 100')) === '+5800 | +5800+3500');
  assert('ramas: una asignación fuera de un si reemplaza a la anterior',
    txt(ramasDeBase('base = #5800\nbase = #5811\nvalor = base * #625 / 100')) === '+5811');
  assert('ramas: "#4500 - leeacumnum(4500)" es lo de cada paga, en la misma línea o en "base = base - …"',
    txt(ramasDeBase('base=#5811+#4500 - leeacumnum(4500)\nvalor=base*#6090/100')) === '+5811+4500'
    && txt(ramasDeBase('base = #5811+ #4500 + #4503\nbase = base - leeacumnum(4500) - LEEACUMNUM( 4503 )\nsi #221 = "0045" entonces base = #5811+ #4503 - leeacumnum(4503)\nvalor=base*#6090/100')) === '+5811+4500+4503 | +5811+4503');
  assert('ramas: si lo acumulado que se resta es de otro concepto, o se suma, la base no se sabe',
    ['base=#5811+#4500 - leeacumnum(4503)', 'base=#5811 + leeacumnum(5811)', 'base=#4500 - leeacumnum(4500) - leeacumnum(4500)'].every(t => txt(ramasDeBase(t)) === 'null'));
  assert('ramas: "sindicato = …" no es un si', txt(ramasDeBase('sindicato = 1\nbase = #5800\nvalor = base * #625 / 100')) === '+5800');
}

// ── Sindical por convenio ──────────────────────────────────────────────────

{
  // TIM, INACAP: la fórmula liquida "valor menos lo ya pagado" (acaba(valor - acum)). El precio de octubre se cargó en
  // noviembre: la paga del 20/11 con imputación octubre liquida sólo la diferencia (6.043,37 - 5.919,51 = 123,86).
  // Antes se comparaba cada paga contra el precio a la fecha de pago y salía una diferencia falsa.
  const e = escenario({ formulas: { ...FORMULAS, 6155: 'acum = HAB_C_AP_MES_AJUSTE.CONT_CTO6155\nvalor = #6154\nacaba(valor - acum)' } });
  e.t.conceptos.push({ ID_CONCEPTO: '6154', NOMBRE_LARGO: 'Precio base INACAP', N_ACUMULADO: '' },
    { ID_CONCEPTO: '6155', NOMBRE_LARGO: 'Contribución INACAP', N_ACUMULADO: 'IMP_INACAP' });
  e.t.rl_columnas.push({ tabla: 'RL', columna: 'IMP_INACAP' });
  e.t.val_convenio = [
    conv('0005', '6154', 'Precio base INACAP', '2026-09-01', '2026-09-30', '5919.51'),
    conv('0005', '6154', 'Precio base INACAP', '2026-10-01', '2026-10-31', '6043.37'),
    conv('0005', '6154', 'Precio base INACAP', '2026-11-01', '', '6167.24'),
  ];
  e.t.hist_convenios = historia('ID_CONVENIO', e.legs, '0005');
  e.poner('1', OCT, { IMP_INACAP: 5919.51 });                       // octubre se pagó con el precio de septiembre
  e.poner('1', '2026-11-20', { IMP_INACAP: 123.86 }, '2026-10-01');   // ajuste de octubre
  e.poner('1', NOV, { IMP_INACAP: 6167.24 });
  const r = correr(e);
  const fil = delLegajo(r, '1').filter(f => /INACAP/.test(f.concepto) && f.alerta);
  assert('fijo "valor menos lo ya pagado": el ajuste retroactivo se compara sumado con lo pagado de su mes contra el precio de ese mes; nada para revisar',
    fil.length === 0 && r.notas.some(n => /Contribución INACAP \(6155\): 2 pagas .*2 iguales.*valor menos lo ya pagado.*1 paga de un mes anterior/.test(n)),
    [fil, r.notas.filter(n => /INACAP/.test(n))]);
  e.poner('1', '2026-11-20', { IMP_INACAP: 500 }, '2026-10-01');
  const f2 = delLegajo(correr(e), '1').find(f => /INACAP/.test(f.concepto) && f.alerta);
  assert('…y si lo pagado del mes no llega al precio de ese mes, sale con la cuenta', f2 && /con lo ya pagado imputado a 2026-10 suma 6\.419,51/.test(f2.obs), f2);
}


{
  const e = conSindical(escenario());
  const r0 = correr(e);
  assert('sindical por convenio: cuota del 2 % del convenio 0014 sobre 100.000 = 2.000, las cinco pagas iguales',
    r0.conteos.alertas === 0 && r0.conteos.pagasSindical === 5 && parte(r0, 'sindical').estado === 'con_menos'
    && r0.notas.some(n => /Cuota sindical \(8520\): 5 pagas contra su fórmula de Meta4 \(base 5800, dividido 100\) y el valor de % Cuota sindical \(622\) del convenio del legajo \(0014: 2\); 5 iguales/.test(n)), r0.notas);
  assert('sindical: sin los valores por sindicato corre igual y lo dice', r0.notas.some(n => /no trae los valores por sindicato/.test(n)));

  e.poner('4', NOV, { IMP_SIND: 2300 });                 // mal liquidado
  e.poner('3', NOV, { IMP_SIND: 2500, PCT_SIND: 2.5 });  // liquidado con otro porcentaje, guardado en la paga
  const r = correr(e);
  const f4 = delLegajo(r, '4').find(f => f.parte === 'Sindical');
  const f3 = delLegajo(r, '3').find(f => f.parte === 'Sindical');
  assert('sindical por convenio: liquidado 2.300 y por la fórmula con el 2 % del convenio daría 2.000',
    f4?.liquidado === 2300 && f4.esperado === 2000 && f4.diferencia === 300 && /por 2 de la tabla del convenio 0014/.test(f4.obs), f4);
  assert('sindical: si la paga guardó otro porcentaje y con ése cierra exacto, no se afirma que "daría" otra cosa: se pide confirmar cuál corresponde',
    f3?.alerta === true && /= 2,5 guardado en la paga .*cierra exacto.*la tabla del convenio 0014 dice 2 .*pueden? venir de los valores por sindicato, que el paquete no trae/.test(f3.obs), f3);
  assert('…y los dos legajos cuentan en la parte sindical', alertados(r) === '3,4' && r.conteos.alertasSindical === 2 && r.filas.filter(f => f.sindical).length >= 2);

  // Legajo sin convenio vigente: no se compara y no pasa callado.
  const e2 = conSindical(escenario());
  e2.t.hist_convenios = e2.t.hist_convenios.filter(x => x.ID_EMPLEADO !== '5');
  const r2 = correr(e2);
  assert('sindical: la paga de un legajo sin convenio no se compara, sale fuera de la cuenta de legajos y el control no queda verde',
    r2.fueraDeLegajo.some(x => /1 paga con conceptos sindicales de 1 legajo sin convenio vigente/.test(x)) && r2.conteos.pagasSindical === 4, r2.fueraDeLegajo);

  // Convenio con valores sindicales pero sin ese valor a la fecha: alerta del legajo.
  const e3 = conSindical(escenario());
  e3.t.val_convenio.push(conv('0015', '634', 'Contrib. Art. 44 AOMA', '2026-01-01', '', '3.0000'));
  e3.t.hist_convenios = [...historia('ID_CONVENIO', ['1', '2', '3', '4'], '0014'), ...historia('ID_CONVENIO', ['5'], '0015')];
  const r3 = correr(e3);
  assert('sindical: concepto liquidado a un legajo cuyo convenio no tiene ese valor en la tabla → para revisar',
    alertados(r3) === '5' && /el convenio 0015 del legajo no tiene valor de % Cuota sindical \(622\)/.test(delLegajo(r3, '5')[0].obs), r3.filas);

  // Cambio del valor del convenio de un mes al otro, visto en lo liquidado.
  const e4 = conSindical(escenario());
  for (const l of e4.legs) e4.poner(l, NOV, { IMP_SIND: 3000, PCT_SIND: 3 });
  e4.t.val_convenio = [conv('0014', '622', '% Cuota sindical', '2026-01-01', '2026-10-31', '2.0000'), conv('0014', '622', '% Cuota sindical', '2026-11-01', '', '3.0000')];
  const r4 = correr(e4);
  const cambio = r4.filas.find(f => f.legajo === '' && f.parte === 'Sindical');
  assert('sindical: el porcentaje del convenio pasó de 2 a 3 y la tabla lo confirma → un aviso explicado, sin legajos para revisar',
    cambio?.aviso === true && cambio.sugerencia === 'explicado' && /del convenio 0014 pasó de 2 a 3 este mes \(5 legajos/.test(cambio.obs) && r4.conteos.alertas === 0
    && r4.filas.filter(f => f.legajo === '' && f.parte === 'Sindical').length === 1, r4.filas);
}

// ── Precedencia sindicato > convenio (parámetro del cliente) ───────────────

{
  const e = conSindical(escenario(), { sindicatos: true });
  for (const pago of [OCT, NOV]) e.poner('3', pago, { IMP_SIND: 2500, PCT_SIND: 2.5 });
  const r = correr(e);
  assert('precedencia: el legajo del sindicato APER liquida con el 2,5 % de su sindicato y no con el 2 % de su convenio → sin diferencia',
    r.conteos.alertas === 0 && r.conteos.pagasSindical === 5 && parte(r, 'sindical').estado === 'corrio'
    && r.notas.some(n => /del sindicato o del convenio del legajo \(0014: 2; sindicato APER: 2,5\); 5 iguales/.test(n)), r.notas);
  assert('precedencia: el criterio se dice en los resultados, marcado a revisar, y sin parámetro no sale como específico del cliente',
    r.parametrosCliente.length === 0 && r.notas.some(n => /primero del sindicato del legajo .* a revisar/.test(n) && /1 con sindicato vigente a la fecha de pago, o el último que tuvo si es una baja \(APER: 1\) y 4 sin sindicato vigente/.test(n)), r.notas);

  const r2 = correr(e, { parametros: { cliente: { sindical_convenio_antes_que_sindicato: true }, motivos: { sindical_convenio_antes_que_sindicato: 'el convenio manda' } } });
  assert('parámetro del cliente: con el convenio primero, el mismo legajo sale con diferencia (2.500 contra el 2 % del convenio)',
    alertados(r2) === '3' && delLegajo(r2, '3').length === 1 && /la tabla del convenio 0014 dice 2 .*Por el parámetro del cliente se tomó el valor del convenio y no el del sindicato APER del legajo, que dice 2,5/.test(delLegajo(r2, '3')[0].obs), r2.filas);
  assert('…el legajo que ya venía con 2,5 % no se repite en la nota de "no se marcan": va en la de los que SÍ tienen alerta sindical',
    r2.notas.some(n => /SÍ tienen alerta en la parte sindical .*: 3 % Cuota sindical: 2,5 %/.test(n)) && r.notas.some(n => /\(no se marcan\): 3 % Cuota sindical: 2,5 %/.test(n)), r2.notas);
  assert('…y el resultado lo marca como específico del cliente, con su motivo',
    r2.parametrosCliente.length === 1 && r2.parametrosCliente[0].nombre === 'sindical_convenio_antes_que_sindicato' && r2.parametrosCliente[0].motivo === 'el convenio manda'
    && r2.notas.some(n => /primero del convenio del legajo .*específico del cliente/.test(n)), r2.parametrosCliente);

  // Un sindicato ya cerrado no vale: se toma el convenio.
  const e3 = conSindical(escenario(), { sindicatos: true });
  e3.t.hist_sindicato = historia('ID_SINDICATO', ['3'], 'APER', '2020-01-01', '2026-10-31');
  e3.poner('3', NOV, { IMP_SIND: 2500, PCT_SIND: 2.5 });
  assert('precedencia: el sindicato tiene que estar vigente a la fecha de pago; uno cerrado no se usa y vale el convenio', alertados(correr(e3)) === '3');

  // En una baja que se paga después del egreso se cierran los dos: vale el último sindicato, igual que el último convenio.
  const baja = conSindical(escenario(), { sindicatos: true });
  baja.t.hist_sindicato = historia('ID_SINDICATO', ['3'], 'APER', '2020-01-01', '2026-11-05');
  baja.t.hist_convenios = [...historia('ID_CONVENIO', ['1', '2', '4', '5'], '0014'), ...historia('ID_CONVENIO', ['3'], '0014', '2020-01-01', '2026-11-05')];
  baja.poner('3', NOV, { IMP_SIND: 2500, PCT_SIND: 2.5 }); baja.poner('3', OCT, { IMP_SIND: 2500, PCT_SIND: 2.5 });
  assert('en una baja pagada después del egreso vale el último sindicato que tuvo', alertados(correr(baja)) === '', correr(baja).filas);

  baja.t.hist_sindicato = historia('ID_SINDICATO', ['3'], 'APER', '2020-01-01', '2021-03-31');
  assert('…y no uno que se cerró antes que el convenio', alertados(correr(baja)) === '3', correr(baja).filas);

  // Valor que está sólo en la tabla por sindicato (el convenio no lo tiene).
  const e4 = conSindical(escenario(), { sindicatos: true });
  e4.t.val_convenio = [conv('0014', '634', 'Contrib. Art. 44 AOMA', '2026-01-01', '', '3.0000')];
  for (const l of e4.legs) for (const pago of [OCT, NOV]) e4.poner(l, pago, { IMP_SIND: null, PCT_SIND: null, IMP_RET_SIND: 2500 });
  e4.t.hist_sindicato = [...historia('ID_SINDICATO', ['1', '2', '3'], 'APER'), ...historia('ID_SINDICATO', ['4'], 'OTRO')];
  e4.poner('2', NOV, { IMP_RET_SIND: 2600 });
  const r4 = correr(e4);
  assert('valor sólo por sindicato: se recalcula con el del sindicato de cada legajo; el que no tiene sindicato o está en uno sin ese valor no se compara y se cuenta',
    alertados(r4) === '2' && r4.notas.some(n => /Retencion Sindical \(8522\): 3 pagas contra su fórmula .* sindicato del legajo \(APER: 2,5\); 2 iguales; 1 paga de 1 legajo sin sindicato vigente .*; 1 paga de 1 legajo en un sindicato que no tiene ese valor en la tabla \(OTRO: 1\)/.test(n)), r4.notas);
}

// ── Cuota solidaria: liquidada con la excepción vigente ────────────────────

{
  const e = conSindical(escenario());
  e.t.val_convenio.push(conv('0014', '8532', 'Indi excepcion cuota solidaria', '2026-01-01', '', '1.0000'));
  e.poner('5', NOV, { IMP_SOLID: 1000 });
  const r = correr(e);
  const fila = delLegajo(r, '5').find(f => /8533/.test(f.concepto));
  assert('solidaria: liquidada con la excepción vigente en el convenio del legajo → para revisar, y el importe no se recalcula',
    fila?.alerta === true && fila.sugerencia === null && fila.liquidado === 1000 && /con la excepción Indi excepcion cuota solidaria \(8532\) vigente en el convenio 0014 del legajo .*no correspondía/.test(fila.obs)
    && alertados(r) === '5' && r.notas.some(n => /Cuota Solidaria APM \(8533\): con la excepción .* 1 paga del mes liquidada con la excepción vigente \(el importe no se recalcula\)/.test(n)), r.filas);

  e.t.val_convenio = e.t.val_convenio.map(x => (x.ID_CONCEPTO === '8532' ? { ...x, FEC_FIN: '2026-05-31 00:00:00' } : x));
  const r2 = correr(e);
  assert('solidaria: con la excepción vencida antes del pago no hay hallazgo', r2.conteos.alertas === 0 && r2.notas.some(n => /0 pagas del mes liquidadas con la excepción vigente/.test(n)), r2.filas);

  e.t.val_convenio = e.t.val_convenio.map(x => (x.ID_CONCEPTO === '8532' ? { ...x, FEC_FIN: '', VALOR: '0.0000' } : x));
  assert('solidaria: con el indicador en cero (sin excepción) tampoco', correr(e).conteos.alertas === 0);
}

// ── Mutual (porcentaje escrito en la fórmula) y art. 44 AOMA ───────────────

{
  const e = conSindical(escenario());
  e.t.val_convenio.push(conv('0014', '634', 'Contrib. Art. 44 AOMA', '2026-01-01', '', '3.0000'), conv('0014', '629', '% Contr patronal AOMA', '2026-01-01', '', '5.0000'));
  for (const l of e.legs) e.poner(l, NOV, { IMP_MUTUAL: 2000, IMP_AOMA: 3000, IMP_AOMA_PAT: 5000 });
  const r0 = correr(e);
  assert('mutual: el porcentaje está escrito en la fórmula (2 por base dividido 100) y se recalcula sin tabla',
    r0.conteos.alertas === 0 && r0.notas.some(n => /Mutual \(8524\): 5 pagas contra su fórmula de Meta4, que tiene el % escrito \(base 5800, por 2, dividido 100/.test(n)), r0.notas);
  assert('art. 44 AOMA: el porcentaje pasado por una variable (porc = @634) y la cuenta escrita directo en el acaba se recalculan contra el convenio',
    r0.notas.some(n => /ART\. 44 AOMA \(8526\): 5 pagas .*\(0014: 3\); 5 iguales/.test(n)) && r0.notas.some(n => /Aporte Patronal Art 44 AOMA \(6150\): 5 pagas .*\(0014: 5\); 5 iguales/.test(n))
    && r0.conteos.pagasSindical === 20, r0.notas);
  e.poner('1', NOV, { IMP_MUTUAL: 2100 }); e.poner('2', NOV, { IMP_AOMA: 3300 }); e.poner('4', NOV, { IMP_AOMA_PAT: 4000 });
  const r = correr(e);
  assert('mutual y art. 44: cada uno mal liquidado sale con su legajo y su diferencia',
    alertados(r) === '1,2,4' && delLegajo(r, '1')[0].diferencia === 100 && delLegajo(r, '2')[0].diferencia === 300 && delLegajo(r, '4')[0].diferencia === -1000, r.filas);

  // Fórmula con condiciones: no se recalcula y queda en la nota, no como alerta.
  const e2 = conSindical(escenario({ formulas: { ...FORMULAS, 8522: 'si #100 > 0 entonces\nvalor = base * #622 / 100\nsino\nvalor = 0\nfin' } }));
  for (const l of e2.legs) e2.poner(l, NOV, { IMP_RET_SIND: 123 });
  const r2 = correr(e2);
  assert('una fórmula con condiciones no se recalcula: se nombra en la nota y no genera alertas',
    r2.conteos.alertas === 0 && r2.notas.some(n => /lo usan en su fórmula Retencion Sindical \(8522\), pero la fórmula tiene condiciones/.test(n)), r2.notas);
}

// ── Seguro de vida obligatorio ─────────────────────────────────────────────

{
  const e = escenario();
  e.poner('4', NOV, { IMP_SCVO: null });
  const r = correr(e);
  const fila = delLegajo(r, '4').find(f => f.parte === 'Seguro de vida');
  assert('seguro de vida: el legajo liquidado sin el concepto en el mes sale "probablemente real", una sola vez',
    fila?.sugerencia === 'real' && fila.alerta === true && delLegajo(r, '4').length === 1 && r.conteos.sinSeguroDeVida === 1 && alertados(r) === '4', delLegajo(r, '4'));

  const e2 = escenario();
  e2.poner('4', NOV, { IMP_ART_FIJA: null });
  const r2 = correr(e2);
  assert('fijo que el legajo tenía el mes anterior y este mes no tiene (ART fija): para revisar',
    alertados(r2) === '4' && /lo tenía el mes anterior \(1\.971,00\) y este mes tiene pagas imputadas al mes sin el concepto/.test(delLegajo(r2, '4')[0].obs), r2.filas);

  // Axton: si le falta a casi toda la nómina, puede ser que el reporte no traiga las contribuciones (D-201).
  const e4 = escenario();
  for (const l of e4.legs.slice(1)) e4.poner(l, NOV, { IMP_SCVO: null });
  const enAxton = (esc) => calcularContribuciones(armarPaquete(esc.tablas()), '2026-11', [], { axton: true });
  const sinSeguro = (res) => res.filas.filter(f => f.parte === 'Seguro de vida');
  const r4 = enAxton(e4);
  assert('en Axton, sin seguro de vida en casi toda la nómina: un aviso solo, y el control no sale en verde',
    sinSeguro(r4).length === 1 && sinSeguro(r4)[0].legajo === '' && /^4 de 5 legajos sin seguro/.test(sinSeguro(r4)[0].obs)
    && r4.fueraDeLegajo.some(t => /4 de 5 legajos sin seguro/.test(t)) && r4.conteos.alertas === 0, [sinSeguro(r4), r4.fueraDeLegajo]);
  assert('…en Axton, si le falta a uno, se marca ese legajo', sinSeguro(enAxton(e)).map(f => f.legajo).join() === '4');
  assert('…y en Meta4 se sigue marcando legajo por legajo', sinSeguro(correr(e4)).length === 4);
  const e5 = escenario();
  for (const l of e5.legs) e5.poner(l, NOV, { IMP_SCVO: null, ...(l === e5.legs[0] ? {} : { IMP_ART_FIJA: null }) });
  const r5 = enAxton(e5), fijo = r5.filas.filter(f => /lo tenían el mes anterior y este mes no/.test(f.obs));
  assert('…y si a casi todos les falta la ART fija que tenían el mes anterior, también es un aviso solo', fijo.length >= 1 && fijo.every(f => f.legajo === '') && !r5.filas.some(f => f.legajo && /sin el concepto/.test(f.obs)), r5.filas);
  assert('…el corte es el 80 %, y un legajo solo no es «casi todos»', faltaEnElReporte(4, 5) && !faltaEnElReporte(3, 4) && !faltaEnElReporte(1, 1));

  e.poner('3', NOV, { IMP_SCVO: 650 });
  const r3 = correr(e);
  assert('seguro de vida contra lo cargado: liquidado 650 y el precio cargado es 500',
    delLegajo(r3, '3').some(f => f.parte === 'Contra lo cargado' && f.liquidado === 650 && f.esperado === 500 && f.diferencia === 150), delLegajo(r3, '3'));
}

// ── No aplica / no corre / corre con menos ─────────────────────────────────

{
  // El cliente no liquida seguro de vida ni ART fija: no aplica (no es "no corrió").
  const e = escenario();
  for (const l of e.legs) for (const pago of [OCT, NOV]) e.poner(l, pago, { IMP_SCVO: null, IMP_ART_FIJA: null });
  const r = correr(e);
  assert('no aplica: el cliente que no liquida seguro de vida ni ART fija no tiene alertas ni queda fuera del verde por eso',
    parte(r, 'art_fija').estado === 'no_aplica' && parte(r, 'seguro_vida').estado === 'no_aplica' && parte(r, 'seguro_vida_falta').estado === 'no_aplica'
    && r.conteos.alertas === 0 && r.fueraDeLegajo.length === 0 && !r.sinComparables && r.conteos.evaluados === 5, { p: r.partes, f: r.fueraDeLegajo });
  assert('…y las notas lo dicen con esas palabras', r.notas.some(n => /ART fija: no se liquida en el mes \(no aplica\)/.test(n)) && r.notas.some(n => /no tiene el concepto de seguro de vida obligatorio: no aplica/.test(n)));
}

{
  // Sin los valores cargados en Meta4: esa parte no corre, se dice y el resto corre.
  const e = escenario();
  delete e.t.val_sociedad;
  const p = armarPaquete(e.tablas());
  const r = calcularContribuciones(p, '2026-11', ['nota de contexto']);
  assert('no corre: sin val_sociedad ni val_empresa no se recalcula la ART fija ni el seguro de vida, y se dice',
    parte(r, 'art_fija').estado === 'no_corrio' && parte(r, 'seguro_vida').estado === 'no_corrio' && r.notas.some(n => n.includes('[FALTA: val_sociedad / val_empresa'))
    && r.fueraDeLegajo.some(x => /ART fija: se liquidó y no se pudo recalcular/.test(x)), { p: r.partes, f: r.fueraDeLegajo });
  assert('…los cambios de un mes al otro corren igual: el cambio general de la ART fija sale para confirmar, porque no hay contra qué mirarlo',
    parte(r, 'cambios').estado === 'corrio' && r.filas.some(f => f.legajo === '' && f.alerta && /no hay valor cargado en Meta4 para comparar/.test(f.obs)) && r.conteos.evaluados === 5);
  assert('las notas de contexto que recibe van primero entre las propias', r.notas.includes('nota de contexto'));
  const falta = (tabla) => NECESIDADES_CONTRIBUCIONES[ID].opcionales.find(o => o.tabla === tabla).falta(p, {});
  assert('corre con menos: lo que la pantalla avisa antes de correr es la misma condición (faltan los valores de Meta4, los convenios y los sindicatos; las fórmulas y la historia de empresas están)',
    falta('val_sociedad') && falta('val_convenio') && falta('val_sindicato') && !falta('formulas_vigentes') && !falta('hist_empresas') && !falta('acumulado_largo'));
}

{
  // Paquete viejo: sin las tablas de convenio, con conceptos sindicales liquidados.
  const e = conSindical(escenario());
  delete e.t.val_convenio; delete e.t.hist_convenios;
  for (const l of e.legs) e.poner(l, NOV, { IMP_MUTUAL: 2000 });
  const r = correr(e);
  assert('corre con menos: sin las tablas de convenio la cuota sindical no se recalcula y se dice; la ART y el seguro corren igual',
    parte(r, 'sindical').estado === 'con_menos' && parte(r, 'art_fija').estado === 'corrio' && parte(r, 'art_variable').estado === 'corrio'
    && r.fueraDeLegajo.some(x => /no se recalcularon contra el convenio/.test(x)) && r.notas.some(n => /no trae los valores por convenio/.test(n)), { p: r.partes, f: r.fueraDeLegajo });
  assert('…lo que tiene el porcentaje escrito en su fórmula (mutual) se recalcula igual, y lo demás se nombra como no comparado',
    r.conteos.pagasSindical === 5 && r.notas.some(n => /Cuota sindical \(8520\): 5 pagas de 5 legajos, 10\.000,00 en el mes; no se comparó: .*el paquete no trae la tabla de convenios/.test(n)), r.notas);
  for (const l of e.legs) e.poner(l, NOV, { IMP_MUTUAL: null });
  assert('…y si no se pudo recalcular ninguna paga sindical, la parte "no corrió"', parte(correr(e), 'sindical').estado === 'no_corrio');
}

{
  // Fuera de convenio: no se liquidó ningún aporte sindical en todo el paquete, así que la falta de las tablas no es un faltante.
  const estado = (e) => evaluarNecesidades(ID, { tablas: e.tablas(), cortadas: {}, faltantesPorTabla: {} }, armarPaquete(e.tablas()), '2026-11', {});
  const e = escenario();
  delete e.t.val_convenio; delete e.t.hist_convenios; delete e.t.val_sindicato; delete e.t.hist_sindicato;
  const no = estado(e), r = correr(e);
  assert('fuera de convenio: sin aportes sindicales en ningún mes, la pantalla dice que no aplica y no lo cuenta como algo que deja de mirar',
    no.noAplica.length === 1 && /no aplica.*fuera de convenio/.test(no.noAplica[0]) && !no.sinMirar.some(x => /convenio|sindic/i.test(x)), no);
  assert('…y el resultado lo dice igual, sin mandar a pedir otro paquete', r.notas.some(n => /parte sindical no aplica/.test(n)) && !r.notas.some(n => /valores por convenio|valores por sindicato/.test(n)), r.notas);
  const conUno = conSindical(escenario());
  for (const t of ['val_convenio', 'hist_convenios', 'val_sindicato', 'hist_sindicato']) delete conUno.t[t];
  assert('con aportes sindicales liquidados, la falta de esas tablas se sigue diciendo como faltante',
    estado(conUno).noAplica.length === 0 && estado(conUno).sinMirar.some(x => /convenio/.test(x)), estado(conUno));
}

{
  // La base no guarda nada reconocible: ningún legajo comparable → el orquestador lo pinta rojo.
  const e = escenario();
  for (const c of e.t.conceptos) if (['6101', '6050', '7015'].includes(c.ID_CONCEPTO)) c.NOMBRE_LARGO = 'CONCEPTO SIN NOMBRE CONOCIDO';
  const r = correr(e);
  assert('sin comparables: si no se reconoce ningún porcentaje ni fijo de contribuciones, nadie se evalúa, lo dice y devuelve sinComparables',
    r.sinComparables === true && r.conteos.evaluados === 0 && r.conteos.alertas === 0 && r.filas.length === 0 && r.fueraDeLegajo.length === 1
    && r.notas.some(n => /no guarda porcentajes ni fijos de contribuciones reconocibles/.test(n)), r);
}

{
  // Paquete con un solo mes: los cambios no se pueden ver y se dice.
  const e = escenario();
  const t = e.tablas();
  t.acumulado_largo = t.acumulado_largo.filter(x => x.fec_pago.startsWith('2026-11'));
  const p = armarPaquete(t);
  const r = calcularContribuciones(p, '2026-11', []);
  assert('sin pagas del mes anterior: los cambios no corren (se dice) y la comparación contra lo cargado sí',
    parte(r, 'cambios').estado === 'no_corrio' && r.notas.some(n => /no trae pagas imputadas a 2026-10/.test(n)) && parte(r, 'art_fija').estado === 'corrio' && r.conteos.cambiosGenerales === 0
    && NECESIDADES_CONTRIBUCIONES[ID].opcionales.find(o => o.tabla === 'acumulado_largo').falta(p, {}), r.partes);
}

// ── null no es 0 ────────────────────────────────────────────────────────────

{
  const e = escenario();
  e.t.val_sociedad = e.t.val_sociedad.map(x => (x.ID_CONCEPTO === '729' ? { ...x, VALOR: '' } : x));
  const r = correr(e);
  assert('un valor vacío en la tabla no es un precio de cero: la fila no se usa, se cuenta en una nota y el seguro queda sin recalcular (no con 5 diferencias de 500)',
    !r.filas.some(f => f.legajo !== '' && /Seguro/.test(f.concepto)) && parte(r, 'seguro_vida').estado === 'no_corrio'
    && r.notas.some(n => /1 fila de los valores cargados en Meta4 .* vacío o ilegible no se usa \(no se toman como cero\): concepto 729, sociedad S1/.test(n))
    && r.fueraDeLegajo.some(x => /Seguro de vida obligatorio: se liquidó y no se pudo recalcular/.test(x)), { f: r.fueraDeLegajo, n: r.notas });

  const e2 = escenario();
  e2.t.val_sociedad = e2.t.val_sociedad.map(x => (x.ID_CONCEPTO === '729' ? { ...x, FEC_INICIO: '2027-01-01 00:00:00' } : x));
  const r2 = correr(e2);
  assert('un valor que todavía no está vigente a la fecha de pago no se usa: las pagas quedan sin comparar, fuera de la cuenta de legajos',
    r2.conteos.alertas === 0 && r2.fueraDeLegajo.some(x => /5 pagas de Seguro de vida obligatorio \(729\) sin valor vigente/.test(x)) && r2.filas.some(f => f.legajo === '' && f.alerta && /sin valor vigente cargado en Meta4/.test(f.obs)), r2.fueraDeLegajo);

  const e3 = conSindical(escenario());
  e3.t.val_convenio.push(conv('0014', '634', 'Contrib. Art. 44 AOMA', '2026-01-01', '', 'N/D'));
  const r3 = correr(e3);
  assert('un valor ilegible en la tabla de convenios no se usa y se nombra', r3.notas.some(n => /1 fila de los valores por convenio .*concepto 634, convenio 0014 \(dice "N\/D"\)/.test(n)), r3.notas);
}

// ── Un fijo pagado en partes y el valor nuevo que no cambian todos juntos (D-182) ──

{
  // En octubre se pagó 1.950 y lo cargado era 1.971: los 21 que faltaban van en noviembre, imputados a octubre.
  const conAjuste = (falta) => {
    const e = escenario();
    for (const l of ['1', '2', '3']) { e.poner(l, OCT, { IMP_ART_FIJA: 1950 }); e.poner(l, '2026-11-14', { IMP_ART_FIJA: falta }, '2026-10-01'); }
    return correr(e);
  };
  const r = conAjuste(21);
  assert('un ajuste que completa el valor cargado para el mes imputado está bien (1.950 + 21 = 1.971), y la nota lo dice',
    r.conteos.alertas === 0 && r.notas.some(n => /ART fija: 8 pagas iguales a lo cargado en Meta4 \(3 pagadas en partes/.test(n)), { f: r.filas, n: r.notas });
  assert('…y el mes anterior vale la suma: el cambio de 1.971 a 2.010 sale una sola vez, no "21 el mes anterior" por legajo',
    r.conteos.cambiosGenerales === 1 && r.filas.length === 1 && /1\.971,00 a 2\.010,00/.test(r.filas[0].obs), r.filas);
  const mal = conAjuste(30);
  assert('un ajuste que no llega al valor cargado para ese mes se sigue marcando, uno por legajo',
    ['1', '2', '3'].every(l => delLegajo(mal, l).some(f => f.alerta && f.parte === 'Contra lo cargado' && f.liquidado === 30)), mal.filas);
}

{
  // El valor de noviembre, en dos quincenas: cada una sola no da lo cargado, juntas sí.
  const e = escenario();
  e.poner('2', '2026-11-14', { IMP_ART_FIJA: 1010 });
  e.poner('2', NOV, { IMP_ART_FIJA: 1000 });
  const r = correr(e);
  assert('un fijo repartido entre dos pagas del mes que suma lo cargado está bien', !delLegajo(r, '2').some(f => /ART fija/.test(f.concepto)), delLegajo(r, '2'));
}

{
  // Ningún valor llega al 80 % en octubre (dos con 1.900 y tres con 1.971) y todos pasan al cargado.
  const viejo = soc('6049', 'Valor ART fijo', '2025-12-01', '2025-12-31', '1900.0000');
  const e = escenario();
  e.t.val_sociedad.push(viejo);
  for (const l of ['1', '2']) e.poner(l, OCT, { IMP_ART_FIJA: 1900 });
  const r = correr(e);
  const aviso = r.filas.find(f => f.legajo === '' && /es el valor vigente cargado en Meta4\. Venían de/.test(f.obs));
  assert('los que pasan al valor cargado en Meta4 salen en un aviso con los grupos, no uno por legajo',
    r.conteos.alertas === 0 && aviso?.aviso === true && !aviso.alerta && /Venían de 1\.971,00 \(3 legajos\) y 1\.900,00 \(2 legajos\)/.test(aviso.obs), r.filas);
  const e2 = escenario({ legs: ['1', '2', '3', '4', '5', '6'] });
  e2.t.val_sociedad.push(viejo);
  for (const l of ['1', '2']) e2.poner(l, OCT, { IMP_ART_FIJA: 1900 });
  e2.poner('5', NOV, { IMP_ART_FIJA: 1999 });
  e2.poner('4', OCT, { IMP_ART_FIJA: 30 });
  const r2 = correr(e2);
  assert('…y el que pasa a un valor que no es el cargado, o venía él solo de otro valor, sigue saliendo con su legajo', alertados(r2) === '4,5' && delLegajo(r2, '5').some(f => /1\.999,00 este mes/.test(f.obs))
    && delLegajo(r2, '4').some(f => /30,00 el mes anterior/.test(f.obs)), r2.filas);
  const e3 = escenario();
  for (const l of ['1', '2']) e3.poner(l, OCT, { IMP_ART_FIJA: 19710 });
  const r3 = correr(e3);
  assert('…y los que venían de un valor que nunca estuvo cargado (19.710) también, aunque sean varios', alertados(r3) === '1,2', r3.filas);
}

{
  // Dos de seis legajos están en otra empresa con el valor mal cargado (20.100 por 2.010): lo cargado los confirma, pero no son "todos".
  const e = escenario({ legs: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] });
  for (const l of ['1', '2']) { e.poner(l, NOV, { IMP_ART_FIJA: 20100 }); e.t.hist_empresas.find(x => x.ID_EMPLEADO === l).ID_EMPRESA = 'B'; }
  e.t.val_empresa = [val('ID_EMPRESA', 'B', '6049', 'Valor ART fijo', '2026-11-01', '', '20100.0000')];
  const r = correr(e);
  assert('un valor cargado que se aparta del resto sale con cada legajo aunque la tabla lo confirme', alertados(r) === '1,2' && delLegajo(r, '1').some(f => /20\.100,00 este mes/.test(f.obs)), r.filas);
}

{
  // El seguro de vida de octubre completado en noviembre no es el seguro de noviembre.
  const e = escenario();
  e.poner('2', OCT, { IMP_SCVO: 480 });
  e.poner('2', NOV, { IMP_SCVO: null });
  e.poner('2', '2026-11-14', { IMP_SCVO: 20 }, '2026-10-01');
  const r = correr(e);
  assert('si en el mes sólo se pagó el ajuste del seguro de vida del mes anterior, sale "sin seguro de vida"', delLegajo(r, '2').some(f => f.alerta && /Sin seguro de vida obligatorio/.test(f.obs)), delLegajo(r, '2'));
  // Lo mismo con la ART: septiembre se completa en noviembre, y ni octubre ni noviembre la tienen.
  const e3 = escenario();
  for (const pago of [OCT, NOV]) e3.poner('2', pago, { IMP_ART_FIJA: null });
  e3.poner('2', '2026-09-30', { IMP_NETO: 80000, IMP_ART_FIJA: 1950 });
  e3.poner('2', '2026-11-14', { IMP_ART_FIJA: 21 }, '2026-09-01');
  const r3 = correr(e3);
  assert('un ajuste de ART de otro mes no tapa que la del mes no se liquidó', delLegajo(r3, '2').some(f => f.alerta && f.liquidado === 21), delLegajo(r3, '2'));
  // La ART de agosto: el paquete no trae agosto y no se puede saber qué se había pagado.
  const e2 = escenario();
  e2.poner('2', '2026-11-14', { IMP_ART_FIJA: 1971 }, '2026-08-01');
  const r2 = correr(e2);
  assert('un pago imputado a un mes que el paquete no trae se sigue marcando', delLegajo(r2, '2').some(f => f.alerta && f.parte === 'Contra lo cargado' && f.liquidado === 1971), delLegajo(r2, '2'));
}

// ── Empresa antes que sociedad ─────────────────────────────────────────────

{
  const e = escenario();
  e.t.val_empresa = [val('ID_EMPRESA', 'A', '729', 'Precio del seguro obligatorio', '2026-01-01', '', '650.0000')];
  for (const l of e.legs) for (const pago of [OCT, NOV]) e.poner(l, pago, { IMP_SCVO: 650 });
  const r = correr(e);
  assert('lo cargado para la empresa del legajo gana sobre lo cargado para la sociedad (650 de la empresa A, no 500 de la sociedad)',
    r.conteos.alertas === 0 && r.notas.some(n => /Seguro de vida obligatorio: 5 pagas iguales/.test(n)), r.filas);
}

// ── «Art» y un número es un artículo del convenio, no la ART ────────────────

{
  const tipos = (nombres) => nombres.map(n => tipoDePorcentaje(n));
  assert('el porcentaje de un artículo del convenio no es una alícuota de la ART',
    tipos(['Porc remunerac variable Art 35', '% GENERICO ART 35', '% Incentivo variable Art 34', '%Adicional por especialidad art 31', '% Suspension Art.223 bis']).every(t => t === 'articulo'));
  assert('la ART, la ley de ART, lo sindical por artículo y las contribuciones de un artículo siguen siendo alícuotas',
    tipos(['Porc. Aporte Patronal A.R.T.', '% ART', '% ART variable', '% ART 1,5 %', '% ART 27348', '% Cuota sindical art 44', '% Art 44 Contr. Patronal', 'Porc. Cont. ART 3 cct vidrio', '% Contrib. ART.41', '% Art 35 y ART']).every(t => t === 'alicuota'),
    tipos(['Porc. Aporte Patronal A.R.T.', '% ART', '% ART variable', '% ART 1,5 %', '% ART 27348', '% Cuota sindical art 44', '% Art 44 Contr. Patronal', 'Porc. Cont. ART 3 cct vidrio', '% Contrib. ART.41', '% Art 35 y ART']));

  const conArticulo = (formulas, otro = 'Otro concepto') => {
    const e = escenario({ formulas: { ...FORMULAS, ...formulas } });
    e.t.conceptos.push({ ID_CONCEPTO: '689', NOMBRE_LARGO: 'Porc variable Art 35', N_ACUMULADO: 'PCT_689' }, { ID_CONCEPTO: '1094', NOMBRE_LARGO: 'Remuneracion variable Art.35 CCT', N_ACUMULADO: 'IMP_1094' },
      { ID_CONCEPTO: '6155', NOMBRE_LARGO: 'Contribucion Art.35 CCT', N_ACUMULADO: 'IMP_6155' }, { ID_CONCEPTO: '6156', NOMBRE_LARGO: otro, N_ACUMULADO: 'IMP_6156' });
    e.t.rl_columnas.push(...['PCT_689', 'IMP_1094', 'IMP_6155'].map(columna => ({ tabla: 'RL', columna })));
    for (const l of e.legs) for (const pago of [OCT, NOV]) e.poner(l, pago, { PCT_689: l === '3' && pago === NOV ? 8 : 16 });
    return correr(e);
  };
  const haber = conArticulo({ 1094: 'base = #5800\nvalor = base * #689 / 100' });
  assert('el porcentaje de una remuneración variable que cambia en un legajo no se marca, y se cuenta en una nota',
    haber.conteos.alertas === 0 && haber.notas.some(n => /«Art» y un número.*689\), que cambió en 1 legajo\./.test(n)), [haber.filas, haber.notas]);
  const contrib = conArticulo({ 6155: 'base = #5800\nvalor = base * #689 / 100' });
  assert('el mismo porcentaje, si lo usa la fórmula de una contribución, se sigue marcando', delLegajo(contrib, '3').some(f => f.alerta && /689.*16 % el mes anterior y 8 %/.test(f.obs)), contrib.filas);
  const art = conArticulo({ 6156: 'base = #5800\nvalor = base * #689 / 100' }, 'Total ART Variable');
  assert('también si la usa la fórmula de la ART, aunque su nombre no diga contribución', delLegajo(art, '3').some(f => f.alerta && /689.*16 % el mes anterior y 8 %/.test(f.obs)), art.filas);
  const jub = escenario();
  jub.poner('3', NOV, { PCT_JUB: 12 });
  assert('la alícuota de una contribución que cambia en un legajo se marca igual que antes', delLegajo(correr(jub), '3').some(f => f.alerta && /16 % el mes anterior y 12 %/.test(f.obs)));
}

// ── La ART fija cargada con el número del concepto que se liquida, y el ajuste del mes anterior ──

{
  // Toyota: 6050 está en la tabla con su propio número. Octubre se liquidó con 1.935 y se ajustó con 36 (cargado: 1.971); en noviembre pasa a 2.010.
  const LEGS = Array.from({ length: 20 }, (_, i) => String(i + 1));
  const armar = (tocar = () => {}) => {
    const e = escenario({ legs: LEGS, formulas: { ...FORMULAS, 8850: 'si ##75 <> 0 entonces acaba(0)\nACABA(@6050)' } });
    e.t.conceptos.push({ ID_CONCEPTO: '8850', NOMBRE_LARGO: 'Total ART Fijo', N_ACUMULADO: 'IMP_ART_TF' });
    e.t.rl_columnas.push({ tabla: 'RL', columna: 'IMP_ART_TF' });
    e.t.val_sociedad = e.t.val_sociedad.map(f => (f.ID_CONCEPTO === '6049' ? { ...f, ID_CONCEPTO: '6050', NOMBRE_LARGO: 'Aporte A.R.T.' } : f));
    for (const l of LEGS) { e.poner(l, OCT, { IMP_ART_FIJA: 1935, IMP_ART_TF: 1935 }); e.poner(l, NOV, { IMP_ART_TF: 2010 }); }
    tocar(e);
    return correr(e);
  };
  const ajuste = (e, l, pago = NOV, v = 36) => e.poner(l, pago, { IMP_ART_FIJA: v }, '2026-10-01');
  const r = armar(e => {
    ajuste(e, '1');                                                        // en la misma paga de noviembre
    ajuste(e, '2', '2026-11-10');                                          // en otra anterior del mes
    e.poner('3', '2026-10-10', { IMP_ART_FIJA: 1935 }, '2026-10-10'); ajuste(e, '3');   // en octubre hubo otra paga con su propia ART
  });
  assert('el fijo del mes anterior es la suma de lo pagado y su ajuste, aunque el valor esté cargado con el número del mismo concepto', r.conteos.alertas === 0
    && r.notas.some(n => /6050\): 3 legajos tenían el mes anterior, con los ajustes/.test(n)), [r.filas, r.notas]);
  assert('el cambio general se confirma con ese valor cargado, y el total que lo repite no lo dice dos veces',
    r.filas.filter(f => /6050/.test(f.concepto)).every(f => !f.alerta && /es el valor vigente cargado en Meta4/.test(f.obs)) && !r.filas.some(f => /8850/.test(f.concepto)), r.filas);

  const mal = armar(e => {
    ajuste(e, '1', NOV, 21);                                               // las partes no suman lo cargado
    e.poner('2', NOV, { IMP_ART_FIJA: 1971, IMP_ART_TF: 1971 });           // noviembre salió con el valor de octubre
    ajuste(e, '3'); e.poner('3', NOV, { IMP_ART_FIJA: 1971, IMP_ART_TF: 1971 });   // lo mismo, y octubre ajustado: tiene igual que el mes anterior
    ajuste(e, '4'); e.poner('4', NOV, { IMP_ART_FIJA: null, IMP_ART_TF: null });   // en noviembre no se liquidó
  });
  assert('la ART fija que está mal se sigue marcando: un ajuste que no llega a lo cargado', delLegajo(mal, '1').some(f => f.alerta && /21,00 el mes anterior/.test(f.obs)), delLegajo(mal, '1'));
  assert('...el que quedó en el valor del mes anterior, y dice cuánto hay cargado', delLegajo(mal, '2').some(f => f.alerta && /1\.971,00 este mes; lo cargado en Meta4 para el mes es 2\.010,00/.test(f.obs)), delLegajo(mal, '2'));
  assert('...también si el mes anterior, con el ajuste, ya tenía ese valor', delLegajo(mal, '3').some(f => f.alerta && /sigue en 1\.971,00 y el resto pasó a 2\.010,00/.test(f.obs)), delLegajo(mal, '3'));
  assert('...y el que este mes no la tiene', delLegajo(mal, '4').some(f => f.alerta && /este mes tiene pagas imputadas al mes sin el concepto/.test(f.obs)), delLegajo(mal, '4'));

  // Octubre: Meta4 tiene cargado 1.971 y a todos se les liquidó el valor de septiembre. Antes no salía, porque nadie cambió.
  const todos = (v, dejar = () => true) => armar(e => { for (const l of LEGS) if (dejar(l)) e.poner(l, NOV, { IMP_ART_FIJA: v, IMP_ART_TF: v }); for (const l of LEGS) e.poner(l, OCT, { IMP_ART_FIJA: v, IMP_ART_TF: v }); });
  const avisoViejo = (x) => x.filas.filter(f => /sigue en .* y lo cargado en Meta4 para este mes es/.test(f.obs));
  const viejo = avisoViejo(todos(1971));
  assert('si toda la nómina sigue en el fijo del mes anterior y hay otro cargado para éste, sale un solo aviso con los dos valores', viejo.length === 1
    && viejo[0].alerta && /sigue en 1\.971,00 y lo cargado en Meta4 para este mes es 2\.010,00 \(20 legajos\)\./.test(viejo[0].obs), viejo);
  assert('...y si lo que se liquida nunca estuvo cargado, no: la tabla no es de donde sale', avisoViejo(todos(1500)).length === 0);
  assert('...ni cuando se liquida el valor del mes', avisoViejo(r).length === 0);
  // El 1.500 está cargado, pero para otra sociedad.
  const ajeno = armar(e => { for (const m of [OCT, NOV]) for (const l of LEGS) e.poner(l, m, { IMP_ART_FIJA: 1500, IMP_ART_TF: 1500 });
    e.t.val_sociedad.push({ ...e.t.val_sociedad.find(f => f.ID_CONCEPTO === '6050'), ID_SOCIEDAD: '99', VALOR: '1500.0000' }); });
  assert('...ni cuando ese valor está cargado para otra sociedad', avisoViejo(ajeno).length === 0, avisoViejo(ajeno));
}

assert(`legajosAlerta: ${corridasRevisadas()} corridas revisadas, ninguna con conteo incoherente`, corridasRevisadas() > 0, corridasRevisadas());

console.log(`\n${ok} ok, ${fail} con error`);
if (fail) process.exit(1);
