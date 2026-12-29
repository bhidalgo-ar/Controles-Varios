// reciboNetos.test.js — La liquidación de los dos meses en la Variación de netos (D-220, D-230): cada parte tiene que
// sumar lo que el control ya informó, y el resumen tiene que explicar toda la diferencia del neto.
globalThis.document ??= { addEventListener: () => {} };
globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
const { armarPaquete, runM4pNetos } = await import('./js/controls/meta4Paquete.js');
const { leerRecibo, resumenDeRecibo, fraseDeRecibo, familiaDeDescuento, armarRecibo } = await import('./js/controls/reciboNetos.js');
const { conDatosDelLegajo } = await import('./js/controls/datosDelLegajo.js');
const { casosConReciboHtml, resumenHtml } = await import('./js/ui/reciboNetos.js');
const { motivosDe } = await import('./js/controls/motivos.js');
const { topeDeFranja } = await import('./js/ui/vistasPropias.js');
const { summarizeM4pNetos } = await import('./js/controls/meta4Paquete.js');
const { paqueteNetos } = await import('./tests/helpers/paqueteNetos.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const cerca = (a, b) => Math.abs(a - b) < 0.011;
const lineasDe = (p) => p.bloques.flatMap(b => b.lineas);
const suma = (xs, k) => xs.reduce((s, x) => s + x[k], 0);

const tablas = paqueteNetos(), paquete = armarPaquete(tablas);
const res = conDatosDelLegajo(runM4pNetos([], [], { paquete, period: '2026-12', carga: { tablas } }), paquete, '2026-12');
const de = Object.fromEntries(res.filas.map(f => [f.legajo, f]));
const casosDe = (r) => { const g = motivosDe('m4p_netos', r, summarizeM4pNetos(r)); return [...g.motivos.flatMap(m => m.casos), ...g.sueltos]; };
const recibo = (l) => leerRecibo(de[l], res), resumen = (l) => resumenDeRecibo(de[l], recibo(l));
const parte = (l, id) => recibo(l).partes.find(p => p.id === id), causa = (l, id) => resumen(l).causas.find(c => c.id === id);

// ── Cierra ───────────────────────────────────────────────────────────────────
assert('todos traen su liquidación, también los que dieron bien', res.filas.every(f => f.recibo) && !de['1100'].alerta);
const mal = res.filas.filter(f => {
  const { partes } = leerRecibo(f, res), fijos = partes.find(p => p.id === 'fijos');
  return !['ant', 'act'].every(k => cerca(suma(partes, k), k === 'ant' ? f.netoAnt : f.netoAct) && cerca(fijos[k], k === 'ant' ? f.habAnt : f.habAct)
    && partes.every(p => cerca(suma(p.bloques, k), p[k]) && p.bloques.every(b => cerca(suma(b.lineas, k), b[k]))));
});
assert('en todos, los renglones suman cada parte, las partes suman el neto y los Fijos son lo que compara el control', res.filas.length >= 48 && mal.length === 0, mal.map(f => f.legajo));
assert('las causas del resumen explican la diferencia entera del neto, salvo el redondeo', res.filas.every(f => {
  const r = leerRecibo(f, res);
  return Math.abs(suma(resumenDeRecibo(f, r).causas, 'dif') - r.neto.dif) <= 5 * r.partes.length;
}));
assert('el neto redondeado deja un renglón de redondeo y no uno sin explicar', !res.filas.some(f => leerRecibo(f, res).partes.some(p => lineasDe(p).some(l => l.nombre === 'Sin identificar'))));

// ── El resumen ───────────────────────────────────────────────────────────────
{
  const r = resumen('1007');
  assert('dice cuánto más cobró y contra qué mes', r.titulo === 'Cobró 1.104.210,00 más que en noviembre' && r.pct === 29.47, r);
  assert('las causas van de la que más pesa a la que menos', r.causas.map(c => c.nombre).join() === 'Variables,Fijos o habituales,Retroactivos', r.causas);
  assert('el bono nuevo y el que no cobró', causa('1007', 'variables').texto === 'Cobró Bono por objetivos, 780.000,00; no cobró Bono transporte, que en noviembre fue 110.000,00; más aportes y Ganancias, 243.900,00', causa('1007', 'variables').texto);
  assert('el aumento, con su porcentaje', causa('1007', 'fijos').texto === 'Sueldo básico subió 450.000,00 (+9,78 %); Presentismo subió 37.000,00 (+9,66 %); más aportes, 82.790,00', causa('1007', 'fijos').texto);
  assert('el retroactivo, con lo que le descontaron', causa('1007', 'retro').texto === 'Sueldo básico +330.000,00; aportes -56.100,00', causa('1007', 'retro').texto);
  assert('por qué aparece, y que no hace falta decirlo junto al resumen', r.motivo === 'Aparece porque los Fijos o habituales subieron 11,11 %, más que el corte de 10 %.' && !r.aparte, r);
}
{
  assert('las horas extras que bajaron, y los descuentos que bajaron con ellas', causa('1000', 'fijos').texto === 'Horas extras al 100 % bajó 1.060.000,00 (-92,17 %); menos aportes y Ganancias, 270.200,00', causa('1000', 'fijos').texto);
  const sac = lineasDe(parte('1000', 'variables'));
  assert('el SAC está en los Variables, con lo que le descontaron', sac[0].codigo === '1300' && sac[0].act === 2600000 && sac.some(l => l.nombre === 'Aportes de estos conceptos' && l.act < 0), sac);
  assert('el anticipo pagado un mes y descontado al otro también', lineasDe(parte('1000', 'anticipos')).map(l => [l.ant, l.act]).join('|') === '1200000,0|0,-1200000', parte('1000', 'anticipos'));
  assert('se marca el renglón del concepto que movió a los Fijos', lineasDe(parte('1000', 'fijos')).filter(l => l.movio).map(l => l.codigo).join() === '1110');
}
assert('un descuento nuevo se dice como descuento', causa('1001', 'fijos').texto === 'Más Embargo judicial, 260.000,00', causa('1001', 'fijos').texto);
assert('un anticipo sin uno pagado es una causa, y no se repite en el motivo', causa('1002', 'fijos').texto === 'Se le descontó un anticipo sin uno pagado, 180.000,00' && !/anticipo/.test(resumen('1002').motivo), resumen('1002'));
assert('…y entra a los Fijos', lineasDe(parte('1002', 'fijos')).some(l => l.act === -180000));
assert('un alta dice que el mes anterior no tuvo neto', resumen('1003').titulo === 'Cobró 1.483.625,00 y en noviembre no tuvo neto' && resumen('1003').pct === null, resumen('1003'));
assert('un aumento tapado por un préstamo: el motivo no es el de siempre y va junto al resumen', de['1004'].marcaPorHaberes && resumen('1004').aparte
  && /haberes habituales subieron 15,00 %, más que el corte de 10 %, y el neto lo tapa/.test(resumen('1004').motivo) && /Sueldo básico subió 300\.000,00 \(\+15,00 %\); más Descuento préstamo, 200\.000,00/.test(causa('1004', 'fijos').texto), resumen('1004'));
assert('el retroactivo va aparte', parte('1005', 'retro').act === 74700, parte('1005', 'retro'));
assert('en una frase, lo mismo', fraseDeRecibo(de['1001'], recibo('1001')) === 'Cobró 260.000,00 menos que en noviembre (-19,28 %). Fijos o habituales -260.000,00: Más Embargo judicial, 260.000,00. Aparece porque los Fijos o habituales bajaron 19,28 %, más que el corte de 10 %.', fraseDeRecibo(de['1001'], recibo('1001')));

// ── No dice de más ni al revés ───────────────────────────────────────────────
{
  // Un recibo armado a mano: columna → [mes anterior, este mes], con el signo que tiene en el neto.
  const cat = { S: ['1000', 'Sueldo', '', 1, 1], H: ['1110', 'Horas extras', '', 1, 0], G: ['5010', 'Ganancias', 'ig', 0, 0], J: ['6000', 'Jubilación', 'ap', 0, 0], P: ['1300', 'SAC', '', 1, 1],
    V: ['2256', 'Vacaciones', '', 1, 1], D: ['2251', 'Desc Dias Vacaciones', '', 1, 1] };
  const leer = (xs, f) => { const fila = { alerta: true, recibo: xs, varPct: 1, ...f }; return resumenDeRecibo(fila, leerRecibo(fila, { conceptosRecibo: cat, mesAnterior: '2026-11', period: '2026-12', umbralPct: '10' })); };
  const texto = (xs, f = {}) => leer(xs, { netoAnt: suma(xs.map(x => ({ v: x[2] })), 'v'), netoAct: suma(xs.map(x => ({ v: x[3] })), 'v'), varHabPct: 20, ...f }).causas.map(c => `${c.nombre}: ${c.texto}`).join(' | ');
  const devolucion = texto([['c', 'S', 1000, 1000], ['c', 'G', -200, 300]]);
  assert('una devolución de Ganancias se dice como devolución, con lo del mes anterior', devolucion === 'Fijos o habituales: Le devolvieron Ganancias, 300,00, y en noviembre le habían descontado 200,00', devolucion);
  const alReves = texto([['c', 'S', 1000, 1000], ['c', 'G', 300, -200]]);
  assert('…y al revés', alReves === 'Fijos o habituales: Le descontaron Ganancias, 200,00, y en noviembre le habían devuelto 300,00', alReves);
  const conAportes = texto([['c', 'S', 1000, 1000], ['c', 'G', -200, 300], ['c', 'J', -400, -110]]);
  assert('una devolución no se junta con los aportes', /Le devolvieron Ganancias, 300,00, .*; menos aportes, 290,00$/.test(conAportes), conAportes);
  const pasada = texto([['c', 'S', 1000, 1100], ['c', 'G', -100, -400], ['c', 'devIg', 0, 350], ['n', 'P', 0, 900], ['n', 'devIg', 0, -350]]);
  assert('lo que se pasa de una parte a la otra no se lee como una devolución', !/devolv/.test(pasada) && /más descuento de Ganancias, 350,00/.test(pasada), pasada);
  const vacaciones = texto([['c', 'S', 1000, 1000], ['n', 'V', 0, 900], ['n', 'D', 0, -900], ['n', 'P', 0, 500]]);
  assert('dos conceptos que se anulan al centavo no se nombran', vacaciones === 'Variables: Cobró SAC, 500,00', vacaciones);
  const resta = texto([['c', 'S', 1000, 1000], ['n', 'D', 0, -900]]);
  assert('un haber que resta se lee como un descuento, no como algo que cobró', resta === 'Variables: Más Desc Dias Vacaciones, 900,00', resta);
  const sinBase = leer([['n', 'P', 5000, 0], ['c', 'S', 0, 1000]], { netoAnt: 5000, netoAct: 1000, varPct: -80, varHabPct: null });
  assert('sin Fijos el mes anterior, el motivo lo dice junto al resumen', sinBase.aparte && /en noviembre no cobró Fijos o habituales con qué comparar/.test(sinBase.motivo) && sinBase.causas.length === 2, sinBase);
  const noPasa = leer([['c', 'S', 1000, 1050], ['r', 'S', 0, 100]], { alerta: false, netoAnt: 1000, netoAct: 1150, varPct: 15, varHabPct: 5 });
  assert('el que dio bien también explica todo, y dice por qué no se marcó', noPasa.causas.length === 2 && noPasa.motivo === 'Los Fijos o habituales subieron 5,00 %: no pasan el corte de 10 %.', noPasa);
  const antes = texto([['c', 'S', 1000, 1000], ['c', 'ant', -400, 0]]);
  assert('un anticipo sin cubrir del mes anterior no parece de éste', antes === 'Fijos o habituales: En noviembre se le había descontado un anticipo sin uno pagado, 400,00', antes);
}

// ── Los nombres ──────────────────────────────────────────────────────────────
assert('aportes, Ganancias y otros descuentos', ['jubilacion', 'ley 19032', 'inssj y p', 'obra social ley 23660', 'cuota sindical', 'faecys'].every(n => familiaDeDescuento([n]) === 'ap')
  && ['impuesto a las ganancias', 'impuesto a los ingresos personales'].every(n => familiaDeDescuento([n]) === 'ig')
  && ['embargo judicial 1', 'mutual', 'obra social adherentes', 'prestamo sindical', 'orden de compra sindicato', 'embargo s/ganancias', 'obra social plan superador'].every(n => familiaDeDescuento([n]) === ''));
{
  const nada = { nor: new Map(), retro: new Map(), neto: 0, hab: 0, retroNeto: 0, neutraliza: 0, dev: { aportes: 0, ganancias: 0 } };
  const x = armarRecibo({ haberes: new Set(['A']), descuentos: new Set(), noHabituales: new Set(), anticipos: new Set(),
    meses: { ant: nada, act: { ...nada, nor: new Map([['A', 100]]), hab: 150 } } });
  assert('lo que ningún concepto explica sale como renglón, no se esconde', x.some(l => l[1] === 'resto' && l[3] === 50), x);
}

// ── En pantalla ──────────────────────────────────────────────────────────────
{
  const casos = casosDe(res);
  const uno = casosConReciboHtml(casos.filter(c => c.id === '1000'), { visibles: 8 });
  assert('con un solo legajo la liquidación viene abierta', /<details class="liq-caso" open>/.test(uno) && uno.includes('Neto a cobrar') && uno.includes('Cómo lo calculó el control'));
  assert('con varios, cada uno se abre', !/ open>/.test(casosConReciboHtml(casos, { visibles: 99 })));
  assert('un legajo con dos motivos sale una vez', casosConReciboHtml(casos.filter(c => c.id === '1002'), { visibles: 8 }).split('class="liq-caso"').length === 2, casos.filter(c => c.id === '1002').length);
  const vieja = structuredClone(res); delete vieja.conceptosRecibo; vieja.filas.forEach(f => delete f.recibo);
  const casosV = casosDe(vieja);
  assert('una corrida guardada antes sigue igual, sin liquidación', casosV.length === casos.length && casosV.every(c => !c.recibo && c.detalle) && leerRecibo(vieja.filas[0], vieja) === null);
  const sinR = (xs) => JSON.stringify(xs.map(({ recibo, ...c }) => c));
  assert('…y lo que se respondió en la revisión no se pierde: el caso es el mismo', sinR(casos) === sinR(casosV));
}
assert('el gráfico llega hasta donde está casi toda la nómina', topeDeFranja([...Array(99).fill({ v: 8 }), { v: -100 }], 10) === 20
  && topeDeFranja(Array(10).fill({ v: 44 }), 10) === 50 && topeDeFranja([{ v: 900 }], 10) === 100 && topeDeFranja([{ v: 1 }], 30) === 75);

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
