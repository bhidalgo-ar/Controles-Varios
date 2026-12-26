// meta4Ganancias.test.js — Ganancias: lo liquidado contra lo tomado, con el paquete de Meta4
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4Ganancias.test.js
//
// Contrato: specs/importador-paquete-meta4.md §16. Los datos son inventados; lo que se reproduce es
// la forma de las tablas (el bitmap de las normas, los totales por nombre, los pagos que se borran).

globalThis.document = { addEventListener: () => {} };

const { armarPaquete: _armarPaquete, evaluarNecesidades, necesidadesDe, runM4pGanancias, summarizeM4pGanancias, columnasDe } = await import('./js/controls/meta4Paquete.js');
const { leerCarga } = await import('./js/parsers/meta4PaqueteParser.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { legajosAlertaIncoherente } = await import('./tests/helpers/legajosAlerta.js');
const { vigilar, sinDeclarar } = await import('./tests/helpers/tablasLeidas.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else     { console.error('✗', desc, detalle === undefined ? '' : JSON.stringify(detalle)); fail++; }
}

// ── Fixtures ────────────────────────────────────────────────────────────────

const TOTALES = { 1: 'Haberes', 3: 'Conceptos Tributables (Impuesto)', 5: 'Conceptos Exentos  (Impuesto)', 29: 'Total Mensual Otras Deducciones', 40: 'Haberes Imp. Prorr. sin Aporte', 50: 'Haberes Imp. Prorr. con  Aporte', 55: 'S.A.C. Pagados' };
/** código → [nombre, columna, totales a los que suma, el total que es] */
const CONCEPTOS = {
  1003: ['Sueldo Base', 'SUELDO', [1, 3]], 1083: ['Premio', 'PREMIO', [1, 3]], 1141: ['Bono', 'BONO', [1, 50]], 1483: ['Acuerdo', 'ACUERDO', [1]],
  3613: ['S.A.C. 1er. Semestre', 'SAC1', [1, 55]], 3913: ['Indemnizacion  Antiguedad por despido', 'INDEM', [1]], 4210: ['Anticipo de Haberes', 'ANTICIPO', [1]],
  3620: ['Viaticos exentos', 'VIATICOS', [1, 5]], 3514: ['Antiguedad (otro convenio)', 'ANTIGUEDAD', [1, 3]], 1050: ['Años de Antiguedad', 'ANTIGUEDAD', []],
  5030: ['Cuota Prorrateada del Impuesto', 'IG_CUOT_PRORRA', [3]], 8526: ['Cuota Sindical', 'C_SINDICAL', [29]],
  5010: ['Impuesto a las Ganancias', 'IMPUESTO', []], 4999: ['Total conceptos gravados', 'TOT_CON_IMP', []],
  6000: ['Jubilacion', 'JUBILACION', []], 6002: ['Jubilacion S/SAC', 'JUBILACION_SAC', []], 6005: ['Jubilacion', 'TOT_JUB', []], 6015: ['Total jubilacion IG', 'TOT_JUBILACION', []],
  6010: ['Ley 19032', 'LEY_19032', []], 6012: ['Ley 19032 S/SAC', 'LEY_19032_SAC', []], 6018: ['Ley 19032', 'TOT_LEY', []], 6017: ['Total Ley 19032', 'TOT_LEY_19032', []],
  6030: ['Obra Social', 'OBRA_SOCIAL', []], 6034: ['Obra Social S/SAC', 'OBRA_SOCIAL_SAC', []], 6043: ['Anssal S/SAC', 'AP_ANSSAL_SAC', []], 6041: ['Obra Social', 'TOT_OS', []], 6040: ['Total Obra Social', 'TOT_OBRA_SOC', []],
  6070: ['Total Otras Deducciones', 'TOT_OTRAS_DED', []], 4991: ['Total sindicato sobre SAC', 'TOT_SIND_SAC', []], 4992: ['Total jub s/sac', 'TOT_JUB_SAC', []], 4993: ['Total ley s/sac', 'TOT_LEY_SAC', []], 4994: ['Total OS s/sac', 'TOT_OS_SAC', []],
  4989: ['IG Sac presunto', 'IG_RET_PRES', []], 4996: ['SAC presunto', 'IG_SAC_PRES', []], 610: ['Porcentaje Jubilacion', 'PORC_JUB', []], 612: ['Porcentaje Ley 19032', 'PORC_LEY', []], 616: ['Porcentaje Obra Social', 'PORC_OS', []],
  5003: ['Total Prorrateado', 'TOT_PRORR', [3], '40'],
};
const bitmap = (ids) => Array.from({ length: 60 }, (_, i) => (ids.includes(i + 1) ? '1' : '0')).join('');
const BASE = {
  conceptos: Object.entries(CONCEPTOS).map(([ID_CONCEPTO, [NOMBRE_LARGO, N_ACUMULADO]]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO })),
  rl_columnas: [...new Set(Object.values(CONCEPTOS).map(c => c[1]))].map(columna => ({ tabla: 'RL', columna })),
  totales: Object.entries(TOTALES).map(([id, N_TOTAL]) => ({ ID_TOTAL: id.padStart(2, '0'), N_TOTAL })),
  normas: Object.entries(CONCEPTOS).map(([ID_CONCEPTO, [,, suma, es]]) => ({ ID_CONCEPTO, SALIDA_TOTAL: bitmap(suma), ID_TOTAL: es || '' })),
};
/** Un pago: `recibo` son los conceptos que deja en i_acumulado (null = ninguna fila) y `acum` las columnas del acumulado largo. */
const pago = (legajo, dia, recibo, acum) => ({ legajo, dia, recibo, acum });
const TIPO = (cod) => (Number(cod) >= 5000 ? 'D' : 'H');
function tablasDe(pagos, base = BASE) {
  return { fases_alta: [{ ID_EMPLEADO: '2', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '', FEC_ANTIGUEDAD: '' }], ...base,
    acumulado_largo: pagos.filter(p => p.acum).flatMap(p => Object.entries(p.acum).map(([columna, v]) => ({ legajo: p.legajo, fec_pago: `${p.dia} 00:00:00`, fec_imputacion: `${p.dia} 00:00:00`, columna, valor: String(v) }))),
    i_acumulado: pagos.flatMap(p => [...Object.entries(p.recibo || {}).map(([ID_CONCEPTO, v]) => ({ ID_CONCEPTO, IMPORTE: String(v), TIPO: TIPO(ID_CONCEPTO) })), ...(p.recibo ? [{ ID_CONCEPTO: '1003', IMPORTE: '30.00', TIPO: 'U' }] : [])]
      .map(f => ({ ID_EMPLEADO: p.legajo, FEC_PAGO: `${p.dia} 00:00:00`, FEC_IMPUTACION: `${p.dia} 00:00:00`, ...f }))) };
}
function correr(pagos, { base, period = '2026-11', opts = {}, cambio = (t) => t } = {}) {
  const tablas = cambio(tablasDe(pagos, base));
  const { res, tablas: sin } = sinDeclarar(() => runM4pGanancias([], [], { paquete: vigilar(_armarPaquete(tablas, opts)), period, carga: { tablas } }));
  if (sin.length) assert('no lee tablas que no declara', false, sin);
  const mal = res.error ? null : legajosAlertaIncoherente(res);
  if (mal) assert('legajosAlerta coincide con las alertas', false, mal);
  return { res, marcadas: (res.filas || []).filter(f => f.alerta), avisos: (res.filas || []).filter(f => f.aviso), notas: (res.notas || []).join('\n') };
}

const DIA = '2026-11-25';
/** El recibo de un sueldo y lo que Ganancias toma cuando está todo bien. */
const recibo = (s, x = {}) => ({ 1003: s, 5010: s * 0.1, 6005: s * 0.11, 6018: s * 0.03, 6041: s * 0.03, ...x });
const tomado = (s, x = {}) => ({ TOT_CON_IMP: s, IMPUESTO: s * 0.1, TOT_JUBILACION: s * 0.11, TOT_LEY_19032: s * 0.03, TOT_OBRA_SOC: s * 0.03, ...x });
const EN_REGLA = [pago('1', DIA, recibo(1000000), tomado(1000000)), pago('2', DIA, recibo(2000000), tomado(2000000)), pago('3', DIA, recibo(1500000), tomado(1500000))];
const con = (...otros) => [...EN_REGLA.filter(p => !otros.some(o => o.legajo === p.legajo)), ...otros];

// ── Lo que está bien no se marca ────────────────────────────────────────────
{
  const r = correr(EN_REGLA);
  assert('todo en regla: sin diferencias, en verde', !r.res.error && !r.res.filas.length && r.res.conteos.evaluados === 3 && semaforoTierOf(summarizeM4pGanancias(r.res)) === 'ok', r.res);
  assert('compara los cinco renglones y dice los totales de los dos lados', r.res.fichas[0].sub === '5 renglones comparados' && /Bruto, 4\.500\.000,00 y 4\.500\.000,00/.test(r.notas), r.notas);
  assert('las unidades (días) no se suman como plata', !r.marcadas.length);
  const cent = correr(con(pago('1', DIA, recibo(1000000), tomado(1000000, { TOT_OBRA_SOC: 30000.99 }))));
  assert('un peso de redondeo no se marca; más de un peso sí', !cent.marcadas.length
    && correr(con(pago('1', DIA, recibo(1000000), tomado(1000000, { TOT_OBRA_SOC: 30001.5 })))).marcadas.length === 1, cent.marcadas);
}
// ── Un ajuste de aportes que la base manda al total del aporte ──────────────
{
  // En estas bases el recibo trae los componentes (6000, 6010, 6030), y el ajuste va con número propio.
  const AJUSTES = { 9075: ['Ajuste Jubilación', 'AJ_JUB', '24'], 9076: ['Ajuste Ley 19032', 'AJ_LEY', '26'], 9077: ['Ajuste Obra Social', 'AJ_OS', '23'], 9080: ['Ajuste de otra cosa', 'AJ_X', '07'] };
  const base = (con = true) => ({ ...BASE,
    conceptos: [...BASE.conceptos, ...Object.entries(AJUSTES).map(([ID_CONCEPTO, [NOMBRE_LARGO, N_ACUMULADO]]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO }))],
    totales: [...BASE.totales, { ID_TOTAL: '07', N_TOTAL: 'Total de descuentos' }, { ID_TOTAL: '23', N_TOTAL: 'Total mensual obra social' }, { ID_TOTAL: '24', N_TOTAL: 'Total mensual jubilacion' }, { ID_TOTAL: '26', N_TOTAL: 'Total mensual ley 19032' }],
    normas: [...BASE.normas, ...Object.entries(AJUSTES).map(([ID_CONCEPTO, [,, t]]) => ({ ID_CONCEPTO, SALIDA_TOTAL: bitmap(con ? [Number(t)] : [7]), ID_TOTAL: '' }))] });
  const partido = (s, x = {}) => ({ 1003: s, 5010: s * 0.1, 6000: s * 0.11, 6010: s * 0.03, 6030: s * 0.03, ...x });
  const suyo = { 9075: 15000, 9076: 4000, 9077: 4000 }, queTomo = { TOT_JUBILACION: 235000, TOT_LEY_19032: 64000, TOT_OBRA_SOC: 64000 };
  const pagos = (x, t) => con(pago('2', DIA, partido(2000000, x), tomado(2000000, t)));
  assert('el ajuste es parte del aporte: si Ganancias lo tomó, coincide', !correr(pagos(suyo, queTomo), { base: base() }).marcadas.length);
  const no = correr(pagos(suyo, {}), { base: base() }).marcadas;
  assert('y si no lo tomó, se marca en los dos renglones', no.map(f => [f.renglon, f.dif]).join('|') === 'Jubilación y ley 19.032,-19000|Obra social,-4000' && no[1].caso === '9077 Ajuste Obra Social: no se tomó en Obra social', no);
  assert('uno que no suma al total del aporte no se cuenta', correr(pagos(suyo, queTomo), { base: base(false) }).marcadas.length === 2);
  const aparte = correr(con(pago('2', DIA, recibo(2000000, suyo), tomado(2000000, queTomo))), { base: base() });
  assert('con el total del aporte en el recibo, el ajuste va aparte si así da justo lo que se tomó, y se dice', !aparte.marcadas.length && /A 1 legajo Ganancias le tomó un ajuste de aportes además del total del recibo: 2\./.test(JSON.stringify(aparte)), aparte);
  const otra = correr(con(pago('2', DIA, recibo(2000000, suyo), tomado(2000000, { TOT_OBRA_SOC: 70000 }))), { base: base() }).marcadas;
  assert('si no da justo, no dice que el ajuste iba en ese renglón', otra.length === 1 && /van: 6041 [^,]*\. Ninguno/.test(otra[0].obs.replace(/,\d\d/g, '')), otra);
  assert('con el total del aporte en el recibo no se suma de nuevo', !correr(con(pago('2', DIA, recibo(2000000, suyo), tomado(2000000))), { base: base() }).marcadas.length);
}
// ── Las diferencias y qué concepto las explica ──────────────────────────────
{
  const r = correr(con(pago('2', DIA, recibo(2000000, { 1083: 200000 }), tomado(2000000))));
  const f = r.marcadas[0];
  assert('un concepto que Ganancias no tomó: lo nombra', r.marcadas.length === 1 && f.legajo === '2' && f.renglon === 'Bruto' && f.liquidado === 2200000 && f.tomado === 2000000 && f.dif === -200000
    && f.caso === '1083 Premio: no se tomó en Bruto', r.marcadas);
  assert('y el legajo cuenta una vez', r.res.conteos.alertas === 1 && r.res.legajosAlerta.join() === '2');
  const x = correr(con(pago('2', DIA, recibo(2000000, { 1483: 300000 }), tomado(2300000))));
  assert('un concepto que no entra y Ganancias tomó igual', x.marcadas[0]?.caso === '1483 Acuerdo: se tomó en Bruto' && /no entra a Ganancias, y Ganancias lo tomó/.test(x.marcadas[0].obs), x.marcadas);
  const y = correr(con(pago('2', DIA, recibo(2000000), tomado(2012345))));
  assert('sin un concepto que la explique, lista los que van al renglón', y.marcadas[0]?.caso === 'Bruto: no coincide' && /1003 Sueldo Base 2\.000\.000,00\. Ninguno explica/.test(y.marcadas[0].obs), y.marcadas);
  const z = correr(con(pago('2', DIA, recibo(2000000), tomado(2000000, { TOT_JUBILACION: 220100, TOT_LEY_19032: 59900 }))));
  assert('jubilación y ley 19.032 van juntas, y si se compensan entre sí igual se marca', z.marcadas.length === 1 && z.marcadas[0].renglon === 'Jubilación y ley 19.032' && z.marcadas[0].dif === 0, z.marcadas);
  const ret = correr(con(pago('2', DIA, recibo(2000000, { 5010: 150000 }), tomado(2000000))));
  assert('la retención', ret.marcadas[0]?.renglon === 'Retención de Ganancias' && ret.marcadas[0].dif === 50000, ret.marcadas);
  const s = correr(con(pago('2', DIA, recibo(2000000, { 8526: 40000 }), tomado(2000000, { TOT_OTRAS_DED: 40000 })), pago('3', DIA, recibo(1500000, { 8526: 30000 }), tomado(1500000))));
  assert('la cuota sindical', s.marcadas.length === 1 && s.marcadas[0].legajo === '3' && /8526 Cuota Sindical: no se tomó en Cuota sindical/.test(s.marcadas[0].caso), s.marcadas);
}
// ── Legajos con un solo lado ────────────────────────────────────────────────
{
  const r = correr(con(pago('2', DIA, recibo(2000000), { SUELDO: 2000000 })));
  assert('cobró y Ganancias no tomó nada: una sola fila', r.marcadas.length === 1 && r.marcadas[0].renglon === 'Todos' && r.marcadas[0].caso === 'cobró y Ganancias no tomó nada', r.marcadas);
  const s = correr(con(pago('2', DIA, null, tomado(2000000))));
  assert('Ganancias tomó y ese pago no trae sus conceptos, cuando los demás sí: se marca el legajo', s.marcadas.length === 1 && s.marcadas[0].legajo === '2' && /25\/11\/2026/.test(s.marcadas[0].obs), s.marcadas);
}
// ── Los aportes, según cómo los graba cada base ─────────────────────────────
{
  const partes = { 1003: 1000000, 5010: 100000, 6000: 110000, 6010: 30000, 6030: 30000 };
  assert('una base que graba sólo los componentes', !correr(con(pago('1', DIA, partes, tomado(1000000)))).marcadas.length);
  assert('una que graba el total y los componentes no los suma dos veces', !correr(con(pago('1', DIA, { ...recibo(1000000), ...partes }, tomado(1000000)))).marcadas.length);
}
const conSac = (x = {}) => recibo(1000000, { 3613: 500000, 6005: 165000, 6018: 45000, 6041: 45000, ...x });
const SAC_COLS = { JUBILACION_SAC: 55000, LEY_19032_SAC: 15000, OBRA_SOCIAL_SAC: 12750, AP_ANSSAL_SAC: 2250 };
// ── El Anssal en un renglón propio del recibo ───────────────────────────────
{
  const base = (nombres) => ({ ...BASE, conceptos: [...BASE.conceptos.filter(c => !(c.ID_CONCEPTO in nombres)), ...Object.entries(nombres).map(([ID_CONCEPTO, [NOMBRE_LARGO, N_ACUMULADO]]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO }))],
    rl_columnas: [...BASE.rl_columnas, ...Object.values(nombres).map(([, columna]) => ({ tabla: 'RL', columna }))] });
  const conTotal = base({ 6039: ['Anssal', 'AP_ANSSAL'] }), partido = (l, s, x = {}) => pago(l, DIA, recibo(s, { 6041: s * 0.0255, 6039: s * 0.0045 }), tomado(s, x));
  const todos = (x) => [partido('1', 1000000), partido('2', 2000000, x), partido('3', 1500000)];
  assert('la obra social es el total del recibo más el Anssal', !correr(todos(), { base: conTotal }).marcadas.length, correr(todos(), { base: conTotal }).marcadas);
  const sinTomar = correr(todos({ TOT_OBRA_SOC: 51000 }), { base: conTotal }).marcadas;
  assert('si Ganancias no tomó el Anssal, lo nombra', sinTomar.length === 1 && sinTomar[0].legajo === '2' && sinTomar[0].caso === '6039 Anssal: no se tomó en Obra social', sinTomar);
  // La base que no tiene el total: 6030 + 6039 en el mes, y 6034 + 6044 sobre el SAC. El 6043 es otra cosa.
  const sinTotal = base({ 6039: ['Anssal', 'AP_ANSSAL'], 6044: ['Anssal s/SAC', 'AP_ANSSAL_SAC'], 6043: ['Vales Comedor', 'DESC_COMEDOR'] });
  const suelto = (l) => pago(l, DIA, { 1003: 1000000, 3613: 500000, 5010: 100000, 6000: 110000, 6002: 55000, 6010: 30000, 6012: 15000, 6030: 25500, 6039: 4500, 6034: 12750, 6044: 2250, 6043: 800 }, tomado(1000000, { ...SAC_COLS, DESC_COMEDOR: 800 }));
  const r = correr(['1', '2', '3'].map(suelto), { base: sinTotal });
  assert('sin el total, los componentes y el Anssal del mes y del SAC; los vales de comedor no', !r.marcadas.length && /3 legajos tienen una diferencia en los aportes que es, justa, la del SAC/.test(r.notas), [r.marcadas, r.notas]);
}
// ── El SAC ──────────────────────────────────────────────────────────────────
{
  const r = correr(con(pago('1', DIA, conSac(), tomado(1000000, SAC_COLS))));
  assert('el aporte sobre el SAC que Meta4 no toma con el recibo no se marca (con el Anssal aparte), y se dice', !r.marcadas.length && /1 legajo tiene una diferencia en los aportes que es, justa, la del SAC/.test(r.notas), [r.marcadas, r.notas]);
  const uno = correr(con(pago('1', DIA, conSac(), tomado(1000000, SAC_COLS))), { base: { ...BASE, totales: BASE.totales.map(t => (t.N_TOTAL === 'S.A.C. Pagados' ? { ...t, N_TOTAL: 'S.A.C. Pagado' } : t)) } });
  assert('D-194: el total del SAC en singular es el mismo', /El SAC pagado \(3613/.test(uno.notas) && !uno.res.filas.length, [uno.res.filas, uno.notas]);
  assert('el SAC pagado no se compara, y se dice cuál es', /El SAC pagado \(3613 S\.A\.C\. 1er\. Semestre\) no se compara/.test(r.notas));
  const otra = correr(con(pago('1', DIA, conSac(), tomado(1000000, { ...SAC_COLS, TOT_JUBILACION: 109000 }))));
  assert('si la diferencia no es justa la del SAC, se marca', otra.marcadas.length === 1 && otra.marcadas[0].renglon === 'Jubilación y ley 19.032' && /De la diferencia, -15\.000,00 es el aporte sobre el SAC/.test(otra.marcadas[0].obs), otra.marcadas);
  const final = correr(con(pago('1', DIA, conSac(), tomado(1000000, { ...SAC_COLS, TOT_JUBILACION: 210000, TOT_JUB_SAC: 100000, TOT_LEY_19032: 57000, TOT_LEY_SAC: 27000, TOT_OBRA_SOC: 57000, TOT_OS_SAC: 27000 }))));
  assert('en una liquidación final toma los del SAC de todo el año: tampoco se marca', !final.marcadas.length, final.marcadas);
  // Una base que toma el aporte del SAC con el recibo: al que no se lo tomó le falta.
  const enRecibo = (l, x = {}) => pago(l, DIA, conSac(), tomado(1000000, { ...SAC_COLS, TOT_JUBILACION: 165000, TOT_LEY_19032: 45000, TOT_OBRA_SOC: 45000, ...x }));
  const falta = correr([enRecibo('1'), enRecibo('2'), enRecibo('3', { TOT_OBRA_SOC: 30000 })]);
  assert('si a los demás se lo tomó con el recibo, al que le falta se lo marca', falta.marcadas.length === 1 && falta.marcadas[0].legajo === '3' && falta.marcadas[0].renglon === 'Obra social' && falta.marcadas[0].dif === -15000, falta.marcadas);
  const doble = correr(['1', '2', '3'].map(l => enRecibo(l, { TOT_JUB_SAC: 55000, TOT_LEY_SAC: 15000, TOT_OS_SAC: 15000, ...(l === '3' ? { TOT_JUBILACION: 220000 } : {}) })));
  assert('un aporte del SAC tomado dos veces se marca', doble.marcadas.length === 1 && doble.marcadas[0].legajo === '3' && doble.marcadas[0].dif === 55000, doble.marcadas);
  // Un pago que también liquida algo de otro año deja ahí parte del aporte: se guarda y Ganancias de este año no lo toma.
  const enDos = tablasDe(['1', '2', '3'].map(l => enRecibo(l, l === '3' ? { TOT_JUBILACION: 130000, TOT_JUB_SAC: 20000, TOT_LEY_19032: 45000, TOT_LEY_SAC: 15000, TOT_OS_SAC: 15000 } : {})));
  const deOtro = correr([], { cambio: () => ({ ...enDos, acumulado_largo: [...enDos.acumulado_largo, { legajo: '3', fec_pago: `${DIA} 00:00:00`, fec_imputacion: '2025-06-25 00:00:00', columna: 'TOT_JUB_SAC', valor: '35000' }] }) }).marcadas;
  assert('el aporte del SAC que quedó imputado a otro año se marca y se dice', deOtro.length === 1 && deOtro[0].legajo === '3' && deOtro[0].dif === -35000 && /imputado a 06\/2025/.test(deOtro[0].caso) && /35\.000,00/.test(deOtro[0].obs), deOtro);
  const aMedias = correr([], { cambio: () => ({ ...enDos, acumulado_largo: [...enDos.acumulado_largo.filter(f => !(f.legajo === '3' && f.columna === 'TOT_JUBILACION')),
    ...[['2026-11-25', 'TOT_JUBILACION', 110000 + 20000], ['2025-06-25', 'TOT_JUB_SAC', 35000], ['2025-06-25', 'TOT_JUBILACION', 5000]].map(([imput, columna, v]) => ({ legajo: '3', fec_pago: `${DIA} 00:00:00`, fec_imputacion: `${imput} 00:00:00`, columna, valor: String(v) }))] }) }).marcadas;
  assert('si esa fila tomó una parte, lo que falta es el resto', aMedias.length === 1 && aMedias[0].dif === -30000 && /imputado a 06\/2025/.test(aMedias[0].caso) && /30\.000,00/.test(aMedias[0].obs), aMedias);
  const porLaOtra = correr([], { cambio: () => ({ ...enDos, acumulado_largo: [...enDos.acumulado_largo.filter(f => !(f.legajo === '3' && f.columna === 'TOT_JUBILACION')),
    ...[['2026-11-25', 'TOT_JUBILACION', 165000], ['2025-06-25', 'TOT_JUB_SAC', 35000]].map(([imput, columna, v]) => ({ legajo: '3', fec_pago: `${DIA} 00:00:00`, fec_imputacion: `${imput} 00:00:00`, columna, valor: String(v) }))] }) }).marcadas;
  assert('D-194: si lo de esa fila lo tomó la de este año del mismo pago, no falta nada', !porLaOtra.length, porLaOtra);
  const nada = correr([enRecibo('1'), enRecibo('2'), enRecibo('3', { TOT_JUBILACION: 110000, TOT_LEY_19032: 30000 })]).marcadas;
  assert('D-194: si a la mayoría se lo tomó en el mes y a uno nada, se dice que es el aporte sobre el SAC', nada.length === 1 && nada[0].dif === -70000 && nada[0].caso === 'aporte sobre el SAC: Ganancias no lo tomó' && /Son los 70\.000,00/.test(nada[0].obs), nada);
  const enParte = correr([enRecibo('1'), enRecibo('2'), enRecibo('3', { TOT_JUBILACION: 121000, TOT_JUB_SAC: 11000 })]).marcadas;
  assert('si tomó menos que lo descontado en el mes no es el de todo el año: se marca que lo tomó en parte', enParte.length === 1 && enParte[0].dif === -44000 && enParte[0].caso === 'aporte sobre el SAC: Ganancias lo tomó en parte' && /De los 55\.000,00 .*tomó 11\.000,00/.test(enParte[0].obs), enParte);
  const DIC = '2026-11-30';
  const cierre = correr([...EN_REGLA, ...['1', '2', '3'].map(l => pago(l, DIC, null, { TOT_JUBILACION: 100000, TOT_JUB_SAC: 100000, TOT_OTRAS_DED: 5000, TOT_SIND_SAC: 5000 }))]);
  assert('el pago sin recibo que sólo toma los aportes del SAC del año va a una nota, en verde', !cierre.res.filas.length && !cierre.res.fueraDeLegajo.length && /El pago del 30\/11\/2026 no tiene recibo y sólo toma los aportes sobre el SAC de todo el año \(3 legajos\)/.test(cierre.notas), cierre.res);
}
// ── El aporte sobre el SAC, en el último pago del año o de la baja ──────────
{
  const JUN = '2026-06-25', ANUAL = { TOT_JUBILACION: 165000, TOT_JUB_SAC: 55000, TOT_LEY_19032: 45000, TOT_LEY_SAC: 15000, TOT_OBRA_SOC: 45000, TOT_OS_SAC: 15000 };
  const ENERO = EN_REGLA.map(q => ({ ...q, dia: '2026-01-25' })), JUNIO = pago('1', JUN, conSac(), tomado(1000000, SAC_COLS));
  const ANUALES = pago('3', '2026-02-25', recibo(1500000), tomado(1500000, { TOT_JUB_SAC: 1 }));   // que en el paquete alguno lo tenga
  const fases = { ...BASE, fases_alta: [{ ID_EMPLEADO: '1', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-11-20 00:00:00', FEC_ANTIGUEDAD: '' }] };
  const final = (x, base = fases) => correr([...ENERO, JUNIO, ANUALES, ...con(pago('1', DIA, recibo(1000000), tomado(1000000, x)))], { base });
  const bien = final(ANUAL);
  assert('la final que toma el aporte del SAC de junio está bien, y se dice que se controló', !bien.marcadas.length && /A 1 legajo que tiene en este mes el último pago .*de 2026\./.test(bien.notas), [bien.marcadas, bien.notas]);
  // D-208: un pago de julio imputado a junio guarda el aporte sobre el SAC de junio más lo suyo. Lo que Ganancias tomó es TOT_JUBILACION.
  const retro = (suyo, guarda, tomo) => correr([], { base: fases, cambio: () => {
    const t = tablasDe([...ENERO, pago('1', JUN, conSac(), tomado(1000000, { ...SAC_COLS, ...ANUAL })), ANUALES, ...EN_REGLA], fases);
    const fila = (dia, imput, columna, v) => ({ legajo: '1', fec_pago: `${dia} 00:00:00`, fec_imputacion: `${imput} 00:00:00`, columna, valor: String(v) });
    return { ...t, acumulado_largo: [...t.acumulado_largo, ...['2026-01-25', JUN, DIA].map(d => fila(d, d, 'JUBILACION', 110000)),
      ...Object.entries({ JUBILACION_SAC: suyo, TOT_JUB_SAC: guarda, TOT_JUBILACION: tomo }).map(([c, v]) => fila('2026-07-25', JUN, c, v))] };
  } }).marcadas.map(f => `${f.caso} ${f.dif}`).join();
  assert('un pago posterior imputado al mismo día que guarda lo ya tomado, o lo ya tomado más lo suyo, no se cuenta dos veces', retro(0, 55000, 0) === '' && retro(500, 55500, 500) === '', [retro(0, 55000, 0), retro(500, 55500, 500)]);
  assert('y si Ganancias lo tomó dos veces de verdad, se marca', retro(500, 55500, 55500) === 'aporte sobre el SAC del año: no coincide 55000', retro(500, 55500, 55500));
  const mal = final({});
  assert('la final que no lo toma se marca, en los dos renglones', mal.marcadas.length === 2 && mal.marcadas.every(f => f.legajo === '1' && f.caso === 'aporte sobre el SAC: Ganancias no lo tomó')
    && mal.marcadas[0].liquidado === 70000 && mal.marcadas[0].tomado === 0 && /6002 Jubilacion S\/SAC, 6012 Ley 19032 S\/SAC/.test(mal.marcadas[0].obs) && /baja del 20\/11\/2026/.test(mal.marcadas[0].obs), mal.marcadas);
  const sinAnssal = final({ ...ANUAL, TOT_OBRA_SOC: 42750, TOT_OS_SAC: 12750 }).marcadas;
  assert('la final que toma la obra social del SAC sin el Anssal se marca, con los dos conceptos', sinAnssal.length === 1 && sinAnssal[0].liquidado === 15000 && sinAnssal[0].tomado === 12750 && /6034 .*6043 Anssal/.test(sinAnssal[0].obs), sinAnssal);
  const parcial = final({ ...ANUAL, TOT_JUBILACION: 160000, TOT_JUB_SAC: 50000 });
  assert('si tomó otro importe, también', parcial.marcadas.length === 1 && parcial.marcadas[0].caso === 'aporte sobre el SAC del año: no coincide' && parcial.marcadas[0].dif === -5000, parcial.marcadas);
  assert('al que sigue activo no se le reclama antes de fin de año', !final({}, BASE).marcadas.length);
  // Parte del aporte de junio quedó imputada a 2025. Si la fila de 2026 de ese pago lo tomó igual, a la baja no le falta nada.
  const deJunio = (tomoDeMas) => correr([], { base: fases, cambio: () => {
    const t = tablasDe([...ENERO, pago('1', JUN, conSac({ 6000: 110000 }), tomado(1000000, { ...SAC_COLS, JUBILACION: 110000, TOT_JUBILACION: 130000 + tomoDeMas, TOT_JUB_SAC: 20000, TOT_LEY_19032: 45000, TOT_LEY_SAC: 15000, TOT_OBRA_SOC: 45000, TOT_OS_SAC: 15000 })), ANUALES, ...EN_REGLA], fases);
    return { ...t, acumulado_largo: [...t.acumulado_largo, { legajo: '1', fec_pago: `${JUN} 00:00:00`, fec_imputacion: '2025-06-25 00:00:00', columna: 'TOT_JUB_SAC', valor: '35000' }] };
  } }).marcadas;
  assert('D-194: en el cierre, lo imputado a otro año que tomó la fila de este no falta', !deJunio(35000).length, deJunio(35000));
  assert('D-194: si no lo tomó, o tomó otro importe, se marca', [0, 34000].every(x => deJunio(x).length === 1 && deJunio(x)[0].legajo === '1' && deJunio(x)[0].dif === -35000), [deJunio(0), deJunio(34000)]);
  // Diciembre bajado antes del pago que cierra el año: la final de uno no quiere decir que el año esté cerrado.
  const D12 = '2026-12-18', todos = (d, x, a) => ['1', '2', '3'].map(l => pago(l, d, x, a));
  const antes = correr([...ENERO, ...todos(JUN, conSac(), tomado(1000000, SAC_COLS)), pago('1', D12, recibo(1000000), tomado(1000000, ANUAL)), ...['2', '3'].map(l => pago(l, D12, conSac(), tomado(1000000, SAC_COLS)))], { base: fases, period: '2026-12' });
  assert('un diciembre sin el pago de cierre no marca a los que siguen, y no queda en verde', !antes.marcadas.length && /todavía no está el pago en el que Ganancias toma/.test(antes.res.fueraDeLegajo.join()), [antes.marcadas, antes.res.fueraDeLegajo]);
  const sinAnual = correr([...ENERO, ...todos(JUN, conSac(), tomado(1000000, { ...SAC_COLS, TOT_JUBILACION: 165000, TOT_LEY_19032: 45000, TOT_OBRA_SOC: 45000 })), ...EN_REGLA], { base: fases });
  assert('una base que lo toma con el recibo y no lo guarda aparte: la baja no se marca', !sinAnual.marcadas.length, sinAnual.marcadas);
  const pase = correr([...ENERO, JUNIO, ANUALES, ...EN_REGLA], { base: { ...fases, hist_empresas: [['1', '2020-01-01', '2026-08-31', 'B'], ['1', '2026-09-01', '', 'A'], ['2', '2020-01-01', '', 'A'], ['3', '2020-01-01', '', 'A']]
    .map(([ID_EMPLEADO, i, f, ID_EMPRESA]) => ({ ID_EMPLEADO, FEC_INICIO: `${i} 00:00:00`, FEC_FIN: f && `${f} 00:00:00`, ID_EMPRESA })) }, opts: { empresas: ['A'] } });
  assert('al que pasó de empresa en el año no se le controla el del año, y se dice', !pase.marcadas.length && /A 1 legajo con pagos del año en otra empresa no se le controló el aporte sobre el SAC: 1\./.test(pase.notas), [pase.marcadas, pase.notas]);
  const cierre = correr([...ENERO, JUNIO, ANUALES, ...EN_REGLA, pago('2', '2027-01-25', recibo(2000000), tomado(2000000))], {});
  assert('con el año cerrado, sí', cierre.marcadas.length === 2 && /Este es su último pago del año\./.test(cierre.marcadas[0].obs), cierre.marcadas);
}
// ── El aporte sobre el SAC que Meta4 deduce estimado (los fuera de convenio de algunas bases) ──
{
  const enRecibo = (l, dia = DIA) => pago(l, dia, conSac(), tomado(1000000, { ...SAC_COLS, TOT_JUBILACION: 165000, TOT_LEY_19032: 45000, TOT_OBRA_SOC: 45000 }));
  const conRecibo = ['1', '2', '3'].map(l => enRecibo(l));
  // El 17 % de un SAC estimado de 900.000. Lo descontado en el mes son 85.000 de medio año.
  const est = (v, x = {}) => ({ IG_RET_PRES: v, IG_SAC_PRES: 900000, PORC_JUB: 11, PORC_LEY: 3, PORC_OS: 2.55, ...x });
  const sinRecibo = (l, v, dia = DIA) => pago(l, dia, conSac(), tomado(1000000, { ...SAC_COLS, ...est(v) }));
  const bien = correr([...conRecibo, sinRecibo('4', 153000)]);
  assert('al que Meta4 le deduce el aporte del SAC estimado no le falta el real del mes, y se dice', !bien.marcadas.length && /A 1 legajo Ganancias no le tomó con el recibo .*estimado, un poco cada mes \(4989 IG Sac presunto\).*lo dice «Ganancias: el impuesto recalculado».*Son 4\./.test(bien.notas), [bien.marcadas, bien.notas]);
  const cuantas = (...pagos) => correr([...conRecibo, ...pagos]).marcadas.map(f => `${f.legajo} ${f.caso}`).join();
  const FALTA = '4 aporte sobre el SAC: Ganancias no lo tomó,4 aporte sobre el SAC: Ganancias no lo tomó';
  assert('sin el estimado se marca', cuantas(sinRecibo('4', 0)) === FALTA, cuantas(sinRecibo('4', 0)));
  assert('un estimado que no llega a lo que dan sus porcentajes no alcanza', cuantas(sinRecibo('4', 100000)) === FALTA, cuantas(sinRecibo('4', 100000)));
  const sinPct = (v) => pago('4', DIA, conSac(), tomado(1000000, { ...SAC_COLS, IG_RET_PRES: v }));
  assert('sin los porcentajes se mira contra lo descontado, repartido por mes', cuantas(sinPct(156000)) === '' && cuantas(sinPct(150000)) === FALTA, [cuantas(sinPct(156000)), cuantas(sinPct(150000))]);
  const infimo = pago('4', DIA, conSac(), tomado(1000000, { ...SAC_COLS, ...est(15300, { IG_SAC_PRES: 90000 }) }));
  assert('un SAC estimado diez veces menor da un estimado que cierra con sus porcentajes, pero no alcanza', cuantas(infimo) === FALTA, cuantas(infimo));
  const dosVeces = pago('4', DIA, conSac(), tomado(1000000, { ...SAC_COLS, ...est(153000), TOT_JUBILACION: 165000 }));
  assert('si ya tomó la jubilación real con el recibo, el estimado la deduce dos veces: se marca lo que falta', /^4 /.test(cuantas(dosVeces)), cuantas(dosVeces));
  const antes = pago('4', '2026-10-25', recibo(1000000), tomado(1000000, est(200000)));
  assert('un estimado que bajó de un mes a otro arrancó de nuevo: lo de antes se perdió y se marca', cuantas(antes, sinRecibo('4', 153000)) === FALTA, cuantas(antes, sinRecibo('4', 153000)));
  const pocos = correr([enRecibo('1'), pago('2', DIA, conSac(), tomado(1000000, SAC_COLS)), ...['4', '5', '6'].map(l => sinRecibo(l, 153000))]);
  assert('los que lo tienen estimado no cuentan para saber qué le pasó a la mayoría', !pocos.marcadas.length && /1 legajo tiene una diferencia en los aportes que es, justa, la del SAC/.test(pocos.notas), [pocos.marcadas, pocos.notas]);
  const muchos = correr([...conRecibo, pago('7', DIA, conSac(), tomado(1000000, SAC_COLS)), ...['4', '5', '6', '8', '9'].map(l => sinRecibo(l, 153000))]);
  assert('aunque sean más: al que no lo tomó de ninguna manera se lo marca', muchos.marcadas.length === 2 && muchos.marcadas.every(f => f.legajo === '7'), muchos.marcadas);

  // El último pago del año. A los de convenio el real de junio se les tomó en junio.
  const JUN = '2026-06-25', DIC = '2026-12-25', ENERO = '2026-01-25';
  const JUNTO = { ...SAC_COLS, TOT_JUBILACION: 165000, TOT_JUB_SAC: 55000, TOT_LEY_19032: 45000, TOT_LEY_SAC: 15000, TOT_OBRA_SOC: 45000, TOT_OS_SAC: 15000 };
  const anual = (delJefe, { baja, extra = [] } = {}) => correr([], { period: '2026-12', cambio: () => {
    const t = tablasDe([...['1', '2', '3', '4'].map(l => pago(l, ENERO, recibo(1000000), tomado(1000000))), ...['1', '2', '3'].map(l => pago(l, JUN, conSac(), tomado(1000000, JUNTO))), sinRecibo('4', 85000, JUN),
      ...['1', '2', '3'].map(l => pago(l, DIC, recibo(1000000), tomado(1000000))), pago('4', DIC, recibo(1000000), tomado(1000000, delJefe))]);
    return { ...t, fases_alta: baja ? [{ ID_EMPLEADO: '4', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-12-20 00:00:00', FEC_ANTIGUEDAD: '' }] : t.fases_alta,
      acumulado_largo: [...t.acumulado_largo, ...extra.map(([columna, v]) => ({ legajo: '4', fec_pago: `${DIC} 00:00:00`, fec_imputacion: '2026-11-25 00:00:00', columna, valor: String(v) }))] };
  } });
  const cerro = anual(est(153000));
  assert('en el último pago del año, el estimado que cubre lo descontado no se marca, y se dice que falta el real', !cerro.marcadas.length && /A 1 legajo todavía no se le tomó el aporte real sobre el SAC del año.*volvé a mirarlo/.test(cerro.notas), [cerro.marcadas, cerro.notas]);
  const abierto = correr([...['1', '2', '3'].map(l => pago(l, DIC, recibo(1000000), tomado(1000000))), sinRecibo('4', 153000, DIC)], { period: '2026-12' });
  assert('un diciembre sin el pago que cierra el año no queda en verde aunque todos lo tengan estimado', !abierto.marcadas.length && /todavía no está el pago en el que Ganancias toma/.test(abierto.res.fueraDeLegajo.join()) && semaforoTierOf(summarizeM4pGanancias(abierto.res)) !== 'ok', [abierto.marcadas, abierto.res.fueraDeLegajo]);
  const DEL_ANIO = (x) => x.marcadas.length === 2 && x.marcadas.every(f => f.legajo === '4' && f.caso === 'aporte sobre el SAC: Ganancias no lo tomó');
  assert('si en ese pago no hay estimado, se marca', DEL_ANIO(anual({})), anual({}).marcadas);
  assert('si el estimado es menor que lo que falta tomar, también', DEL_ANIO(anual(est(80000))), anual(est(80000)).marcadas);
  assert('un estimado que quedó en la parte de otro mes del mismo pago no vale', DEL_ANIO(anual({}, { extra: [['IG_RET_PRES', 153000], ['IG_SAC_PRES', 900000]] })), anual({}, { extra: [['IG_RET_PRES', 153000]] }).marcadas);
  assert('en una final tiene que estar el real: el estimado no alcanza', DEL_ANIO(anual(est(153000), { baja: true })), anual(est(153000), { baja: true }).marcadas);
}
// ── Pagos sin conceptos ─────────────────────────────────────────────────────
{
  const r = correr([...EN_REGLA, ...['1', '2'].map(l => pago(l, '2026-11-10', null, tomado(50000)))]);
  assert('un pago del que nadie tiene conceptos no da diferencias por legajo: un solo aviso y no queda en verde', !r.marcadas.length && r.avisos.length === 1 && r.avisos[0].quien === 'Pago del 10/11/2026'
    && /Bruto 100\.000,00/.test(r.avisos[0].obs) && /2 legajos: 1, 2/.test(r.avisos[0].obs) && semaforoTierOf(summarizeM4pGanancias(r.res)) !== 'ok', r.res);
  const sin = correr(EN_REGLA.map((p, i) => (i ? { ...p, recibo: null } : p)));
  assert('sin los conceptos de la mitad o más, no corre y dice qué falta', /^Sin controlar: de 2 de los 3 legajos .*i_acumulado/.test(sin.res.error), sin.res);
  const borrado = correr([...EN_REGLA, ...['1', '2'].map(l => pago(l, '2026-11-12', recibo(700000), null))]);
  assert('un pago que se borró (nadie lo tiene en el acumulado) no suma, y se dice', !borrado.res.filas.length && /2 legajos tienen conceptos de un pago que no está en el acumulado de casi nadie/.test(borrado.notas), borrado.res);
  const suelto = correr(con(pago('2', DIA, recibo(2000000), null)));
  assert('si le falta sólo a un legajo, se lo nombra y no queda en verde', !suelto.marcadas.length && suelto.avisos.length === 1 && /1 legajo tiene conceptos liquidados .*: 2\./.test(suelto.avisos[0].obs)
    && semaforoTierOf(summarizeM4pGanancias(suelto.res)) !== 'ok', suelto.res);
  assert('lo de otro mes no entra', !correr([...EN_REGLA, pago('2', '2026-10-25', recibo(1), tomado(900000))]).marcadas.length);
}
// ── Lo que entra a Ganancias sin estar en el recibo ─────────────────────────
{
  const bono = (x) => pago('1', DIA, recibo(1000000, { 1141: 1200000 }), tomado(1000000, { TOT_CON_IMP: 1100000, IG_CUOT_PRORRA: 100000, ANTIGUEDAD: 12, ...x }));
  const ANTES = pago('1', '2026-10-25', recibo(1000000), tomado(1000000, { TOT_CON_IMP: 1100000, IG_CUOT_PRORRA: 100000 }));
  const r = correr([...con(bono()), ANTES]);
  assert('el bono que se prorratea: en el Bruto cuenta la cuota del mes', !r.marcadas.length && /en cuotas: 1141 Bono 1\.200\.000,00/.test(r.notas) && /5030 Cuota Prorrateada/.test(r.notas), [r.marcadas, r.notas]);
  assert('una columna que comparten dos conceptos no se lee: pueden ser años y no pesos', !/3514/.test(r.notas) && !r.marcadas.length);
}
{
  const bono = pago('1', DIA, recibo(1000000, { 1141: 1200000 }), tomado(1000000));
  const r = correr(con(bono));
  assert('un bono que se prorratea sin ninguna cuota tomada en el mes se marca', r.marcadas.length === 1 && r.marcadas[0].legajo === '1' && /Ganancias no tomó la cuota/.test(r.marcadas[0].caso) && /1141 Bono 1\.200\.000,00/.test(r.marcadas[0].obs), r.marcadas);
  // La cuota no va al Bruto en todas las bases: la nota no puede decir que está ahí.
  const fuera = { ...BASE, normas: BASE.normas.map(n => (n.ID_CONCEPTO === '5030' ? { ...n, SALIDA_TOTAL: bitmap([]) } : n)) };
  const f = correr(con(pago('1', DIA, recibo(1000000, { 1141: 1200000 }), tomado(1000000, { IG_CUOT_PRORRA: 100000 }))), { base: fuera });
  assert('si la cuota no va al Bruto, la nota lo dice', !f.marcadas.length && /1141 Bono 1\.200\.000,00\. No están en el Bruto\. Se controla que Ganancias haya tomado una cuota/.test(f.notas), [f.marcadas, f.notas]);
  const unaVez = correr(con(pago('2', DIA, recibo(2000000), tomado(2000000, { TOT_CON_IMP: 2300000, PREMIO: 300000 }))));
  assert('un concepto que falta en el recibo y aparece un solo mes no se da por bueno', unaVez.marcadas.length === 1 && unaVez.marcadas[0].caso === '1083 Premio: se tomó en Bruto y no está en el recibo', unaVez.res);
  // El sindicato marcado para el renglón no sale en el recibo: se compara el acumulado consigo mismo, y se dice.
  const sind = { ...BASE, conceptos: [...BASE.conceptos, { ID_CONCEPTO: '8522', NOMBRE_LARGO: 'Cuota sindical (total)', N_ACUMULADO: 'C_VOL' }], rl_columnas: [...BASE.rl_columnas, { tabla: 'RL', columna: 'C_VOL' }],
    normas: [...BASE.normas, { ID_CONCEPTO: '8522', SALIDA_TOTAL: bitmap([29]), ID_TOTAL: '' }] };
  const s = correr(EN_REGLA.map(x => ({ ...x, acum: { ...x.acum, C_VOL: 20000, TOT_OTRAS_DED: 20000 } })), { base: sind });
  assert('un renglón que sale entero del acumulado no se da por controlado', !s.marcadas.length && /8522 Cuota sindical \(total\)\. .*Por eso Cuota sindical no queda controlada/.test(s.notas), [s.marcadas, s.notas]);
}
// ── Las normas del mes ──────────────────────────────────────────────────────
{
  const base = { ...BASE, normas: [...BASE.normas.filter(n => n.ID_CONCEPTO !== '1083'), { ID_CONCEPTO: '1083', SALIDA_TOTAL: bitmap([1]), ID_TOTAL: '', FEC_INICIO_VALIDEZ: '2020-01-01', FEC_FIN_VALIDEZ: '2026-10-31' },
    { ID_CONCEPTO: '1083', SALIDA_TOTAL: bitmap([1, 3]), ID_TOTAL: '', FEC_INICIO_VALIDEZ: '2026-11-01', FEC_FIN_VALIDEZ: '' }] };
  const p = (d, x) => EN_REGLA.map(q => (q.legajo === '1' ? pago('1', d, recibo(1000000, { 1083: 50000 }), tomado(1000000, x)) : { ...q, dia: d }));
  assert('vale la configuración del concepto vigente en el mes', !correr(p(DIA, { TOT_CON_IMP: 1050000 }), { base }).marcadas.length && !correr(p('2026-10-25', {}), { base, period: '2026-10' }).marcadas.length);
}
// ── Haberes que no entran ───────────────────────────────────────────────────
{
  const r = correr(con(pago('1', DIA, recibo(1000000, { 1483: 50000, 3913: 900000, 4210: 300000, 3620: 70000 }), tomado(1000000))));
  assert('un haber que no entra ni está exento se lista para confirmar, sin contarle una diferencia al legajo', r.avisos.length === 1 && r.avisos[0].quien === 'Concepto 1483 Acuerdo' && r.avisos[0].liquidado === 50000 && !r.res.conteos.alertas, r.res);
  assert('el anticipo y la indemnización por antigüedad no se avisan: van a las notas', /Haberes que no entran a Ganancias por lo que son: 3913 .*, 4210 Anticipo de Haberes/.test(r.notas) && /Haberes exentos, que no van al Bruto: 3620 Viaticos exentos/.test(r.notas), r.notas);
  assert('con algo para revisar no queda en verde', semaforoTierOf(summarizeM4pGanancias(r.res)) !== 'ok' && /1 concepto para revisar si entra a Ganancias \(1483\)/.test(r.res.fueraDeLegajo.join()), r.res.fueraDeLegajo);
}
// ── Lo que la base no tiene ─────────────────────────────────────────────────
{
  const sinCol = { ...BASE, rl_columnas: BASE.rl_columnas.filter(c => c.columna !== 'TOT_OTRAS_DED') };
  const r = correr(con(pago('1', DIA, recibo(1000000, { 8526: 20000 }), tomado(1000000))), { base: sinCol });
  assert('una base que no guarda la cuota sindical tomada: no se compara, y se dice', !r.marcadas.length && /No se compara Cuota sindical/.test(r.notas) && /Cuota sindical no se pudo comparar/.test(r.res.fueraDeLegajo.join()), [r.marcadas, r.res]);
  const sinTotal = correr(EN_REGLA, { base: { ...BASE, totales: BASE.totales.filter(t => t.ID_TOTAL !== '03') } });
  assert('sin el total de los tributables no corre', /Conceptos Tributables/.test(sinTotal.res.error), sinTotal.res);
  const sinTabla = correr(EN_REGLA, { cambio: ({ i_acumulado, ...t }) => t });
  assert('sin i_acumulado no corre y dice qué tabla falta', /falta la tabla i_acumulado/.test(sinTabla.res.error), sinTabla.res);
}
// ── Legajo, empresa y sistema ───────────────────────────────────────────────
{
  const cero = correr(EN_REGLA, { cambio: (t) => ({ ...t, i_acumulado: t.i_acumulado.map(f => ({ ...f, ID_EMPLEADO: `000${f.ID_EMPLEADO}` })) }) });
  assert('el legajo matchea con ceros adelante', !cero.marcadas.length && cero.res.conteos.evaluados === 3, cero.res);
  const hist_empresas = ['1', '2', '3'].map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: l === '3' ? 'B' : 'A' }));
  const corte = correr(EN_REGLA, { cambio: (t) => ({ ...t, hist_empresas }), opts: { empresas: ['A'] } });
  assert('con el corte por empresa, lo de la otra no entra ni figura como borrado', corte.res.conteos.evaluados === 2 && !/ya no está/.test(corte.notas), corte.res);
  assert('cada sistema pide lo suyo', necesidadesDe('m4p_ganancias').tablas.includes('i_acumulado') && necesidadesDe('m4p_ganancias', 'axton').tablas.includes('ganancias_tomado')
    && necesidadesDe('m4p_netos', 'axton') === necesidadesDe('m4p_netos'));
  const ctrl = CONTROL_REGISTRY.m4p_ganancias;
  assert('se ofrece a los clientes de Meta4, con las mismas columnas que en Axton', ctrl.scopeMeta.sourceSystems.join() === 'meta4' && ctrl.run === runM4pGanancias
    && columnasDe(correr(EN_REGLA).res).map(c => c.key).join() === 'legajo,renglon,liquidado,tomado,dif,obs', columnasDe(correr(EN_REGLA).res).map(c => c.key));
}
// ── El lector ───────────────────────────────────────────────────────────────
{
  const csv = '﻿ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_PAGO;FEC_IMPUTACION;ID_CONCEPTO;IMPORTE;TIPO\n1;2020-01-01 00:00:00;2026-11-25 00:00:00;2026-11-25 00:00:00;1003;1000000.00;H\n';
  const carga = await leerCarga([{ name: 'i_acumulado.csv', text: async () => csv }]);
  assert('lee i_acumulado.csv del paquete', carga.tablas.i_acumulado?.length === 1 && carga.tablas.i_acumulado[0].IMPORTE === '1000000.00' && !carga.noUsadas.length, carga);
  const tablas = { ...tablasDe(EN_REGLA), rl_fechas: [{ legajo: '1', fec_pago: DIA, fec_imputacion: DIA, columna: 'FECHA_PAGO_IG_ST', valor: '2026-12-01' }] };
  const e = evaluarNecesidades('m4p_ganancias', { tablas }, _armarPaquete(tablas), '2026-11');
  assert('con el paquete completo la pantalla lo da por listo', e.estado === 'listo', e);
}

// ── A mes vencido, el pago de diciembre es del año siguiente para Ganancias ──
{
  // La baja de abril: se le descontó aporte sobre el SAC en diciembre y en la final, y Ganancias toma los dos en la final.
  const s = { 1003: 1000000, 6000: 110000, 6010: 30000, 6030: 30000 }, conSac = { ...s, 6002: 55000, 6012: 15000, 6034: 15000 };
  const col = (r, x = {}) => ({ SUELDO: 1000000, TOT_CON_IMP: 1000000, JUBILACION: 110000, LEY_19032: 30000, OBRA_SOCIAL: 30000, TOT_JUBILACION: 110000, TOT_LEY_19032: 30000, TOT_OBRA_SOC: 30000,
    ...(r[6002] ? { JUBILACION_SAC: r[6002], LEY_19032_SAC: r[6012], OBRA_SOCIAL_SAC: r[6034] } : {}), ...x });
  const final = { ...s, 6002: 20000, 6012: 5000, 6034: 5000 };
  const PAGOS = ['1', '2', '3'].flatMap(l => [pago(l, '2025-11-25', s, col(s)), pago(l, '2025-12-25', conSac, col(conSac)), pago(l, '2026-03-25', s, col(s))]);
  const enLaFinal = (jub, ley, os) => pago('2', '2026-04-20', final, col(final, { TOT_JUBILACION: 110000 + jub, TOT_JUB_SAC: jub, TOT_LEY_19032: 30000 + ley, TOT_LEY_SAC: ley, TOT_OBRA_SOC: 30000 + os, TOT_OS_SAC: os }));
  const FECHAS = { '2025-11-25': '2025-12-01', '2025-12-25': '2026-01-02', '2026-03-25': '2026-04-01', '2026-04-20': '2026-12-25' };
  const correrFinal = (final, conFechas = true, otros = []) => correr([...PAGOS, final, ...otros, pago('1', '2026-04-25', s, col(s)), pago('3', '2026-04-25', s, col(s))], { period: '2026-04', cambio: t => ({ ...t,
    fases_alta: [{ ID_EMPLEADO: '2', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-04-20 00:00:00', FEC_ANTIGUEDAD: '' }],
    ...(conFechas ? { rl_fechas: [...PAGOS, final].map(p => ({ legajo: p.legajo, fec_pago: p.dia, fec_imputacion: p.dia, columna: 'FECHA_PAGO_IG_ST', valor: FECHAS[p.dia] })) } : {}) }) });
  const bien = correrFinal(enLaFinal(75000, 20000, 20000));
  assert('la final toma también el aporte sobre el SAC de diciembre: no se marca', !bien.marcadas.length && /A 1 legajo que tiene.*de 2026\./.test(bien.notas), [bien.marcadas, bien.notas]);
  const mal = correrFinal(enLaFinal(20000, 5000, 5000));
  assert('si la final toma sólo el suyo, falta el de diciembre: se marca y dice qué pago cuenta', mal.marcadas.length === 2 && mal.marcadas[0].dif === -70000 && /contando el pago del 25\/12\/2025, que para Ganancias es de 2026/.test(mal.marcadas[0].obs), mal.marcadas);
  // La final de abril con la fecha de pago de Ganancias en el año siguiente: sigue siendo el último pago de ese año, y el aporte que no tomó se ve.
  FECHAS['2026-04-20'] = '2027-01-05';
  const conAporte = { ...enLaFinal(20000, 5000, 5000), legajo: '9', dia: '2026-02-25' };   // la base guarda aparte lo del SAC
  const otroAnio = correrFinal(enLaFinal(0, 0, 0), true, [conAporte]);
  assert('la final con fecha de pago de Ganancias del año siguiente también se controla', otroAnio.marcadas.length === 2 && otroAnio.marcadas[0].tomado === 0, otroAnio.marcadas);
  FECHAS['2026-04-20'] = '2026-12-25';
  assert('sin la fecha de pago de Ganancias vale la del pago', correrFinal(enLaFinal(20000, 5000, 5000), false).marcadas.length === 0);
}

// ── El centro de trabajo al que Meta4 no le calcula Ganancias ────────────────
{
  const FORMULA = "' corta por centro\n si @223 = \"TF\" entonces acaba(0)\n acaba(@5001)";
  const conCentro = { ...BASE, conceptos: [...BASE.conceptos, { ID_CONCEPTO: '223', NOMBRE_LARGO: 'Centro de trabajo del empleado', N_ACUMULADO: '' }] };
  const correrCentro = (pagos, { formula = FORMULA, empresas = {} } = {}) => correr(pagos, { base: conCentro, cambio: t => ({ ...t,
    formulas_vigentes: [{ ID_CONCEPTO: '4999', LONG_INFO: formula }],
    hist_empresas: [...new Set(pagos.map(p => p.legajo))].map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: empresas[l] || 'BA' })) }) });
  const sin = (l, dia = DIA) => pago(l, dia, { 1003: 900000, 6005: 99000 }, { SUELDO: 900000, TOT_JUB: 99000 });
  const SUR = { 4: 'TF', 5: 'TF', 6: 'TF' };
  const r = correrCentro([...EN_REGLA, sin('4'), sin('5'), pago('6', DIA, recibo(800000), tomado(800000))], { empresas: SUR });
  assert('el centro sin cálculo de Ganancias: no se marca, y la nota dice cuál es y quiénes son', !r.marcadas.length && /A 2 legajos Ganancias no le tomó nada.*«TF».*confirmá que sean de ése\. Son 4, 5\./.test(r.notas), [r.marcadas, r.notas]);
  assert('los totales de control son de los comparados', /Totales de los 4 legajos comparados, liquidado y tomado: Bruto, 5\.300\.000,00 y 5\.300\.000,00/.test(r.notas), r.notas);
  assert('no cuentan como controlados: el porcentaje del semáforo es sobre los comparados', r.res.conteos.evaluados === 4, r.res.conteos);
  const muchos = correrCentro([...EN_REGLA, ...Array.from({ length: 12 }, (_, i) => sin(String(20 + i)))], { empresas: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [20 + i, 'TF'])) });
  assert('la nota los lista a todos, aunque sean muchos', /Son 20, 21, .*, 31\./.test(muchos.notas) && !/ más\./.test(muchos.notas.split('Son 20')[1].split('\n')[0]), muchos.notas);
  const otra = correrCentro([...EN_REGLA, sin('4'), sin('5'), sin('7')], { empresas: SUR });
  assert('el que no tiene Ganancias en una empresa donde a los demás sí les tomó, se marca', otra.marcadas.length === 1 && otra.marcadas[0].legajo === '7', otra.marcadas);
  const antes = correrCentro([...EN_REGLA, sin('4'), sin('5'), sin('6'), pago('6', '2026-10-25', recibo(800000), tomado(800000))], { empresas: SUR });
  assert('al que Ganancias le tomó algo en otro mes se lo marca', antes.marcadas.length === 1 && antes.marcadas[0].legajo === '6', antes.marcadas);
  for (const [que, formula] of [['la fórmula no corta por centro', 'acaba(@5001)'], ['el corte está en un comentario', "' si @223 = \"TF\" entonces acaba(0)\n acaba(@5001)"]]) {
    const x = correrCentro([...EN_REGLA, sin('4'), sin('5')], { empresas: SUR, formula });
    assert(`si ${que}, se marcan los dos`, x.marcadas.length === 2, x.marcadas);
  }
}

{
  // Una base llama «Total Mensual Ded Sindicales» al total de la cuota sindical.
  const base = { ...BASE, totales: BASE.totales.map(t => (t.ID_TOTAL === '29' ? { ...t, N_TOTAL: 'Total Mensual Ded Sindicales' } : t)) };
  const r = correr(con(pago('2', DIA, recibo(2000000, { 8526: 40000 }), tomado(2000000, { TOT_OTRAS_DED: 40000 }))), { base });
  assert('la cuota sindical se compara también con ese nombre del total', !r.marcadas.length && /Cuota sindical, 40\.000,00 y 40\.000,00/.test(r.notas), [r.marcadas, r.notas]);
}

console.log(`\n${ok} OK, ${fail} con error`);
if (fail) process.exit(1);
