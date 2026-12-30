// reciboNetos.test.js — La liquidación de los dos meses en la Variación de netos (D-220, D-230): cada parte tiene que
// sumar lo que el control ya informó, y el resumen tiene que explicar toda la diferencia del neto.
globalThis.document ??= { addEventListener: () => {} };
globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
const { armarPaquete, runM4pNetos } = await import('./js/controls/meta4Paquete.js');
const { leerRecibo, resumenDeRecibo, tituloConMes, fraseDeRecibo, familiaDeDescuento, armarRecibo } = await import('./js/controls/reciboNetos.js');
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
assert('en todos, la cuenta junta los aportes de cada parte en un renglón', res.filas.every(f => leerRecibo(f, res).partes.every(p => lineasDe(p).filter(l => /^aportes|jubil|ley 19032|obra social/i.test(l.nombre)).length <= 1)));
assert('el neto redondeado deja un renglón de redondeo y no uno sin explicar', !res.filas.some(f => leerRecibo(f, res).partes.some(p => lineasDe(p).some(l => l.nombre === 'Sin identificar'))));

// ── El resumen ───────────────────────────────────────────────────────────────
/** «Variables: Bono +780.000,00 | Ganancias: -130.000,00» */
const enUnaLinea = (r) => r.causas.map(c => `${c.nombre}: ${c.conceptos.map(x => `${x.nombre} ${x.dif}`.trim()).join(', ')}`).join(' | ');
{
  const r = resumen('1007');
  assert('dice cuánto más cobró; el mes va aparte, para donde no hay una columna que lo diga', r.titulo === 'Cobró 1.104.210,00 más' && tituloConMes(r) === 'Cobró 1.104.210,00 más que en noviembre (+29,47 %)', r);
  assert('sólo los conceptos que cambiaron, con su más o su menos, de lo que más pesa a lo que menos y sin los aportes',
    enUnaLinea(r) === 'Variables: Bono por objetivos 780000, Bono transporte -110000 | Fijos o habituales: Sueldo básico 450000, Presentismo 37000 | Retroactivos: Sueldo básico 330000 | Ganancias: -130000', enUnaLinea(r));
  assert('por qué aparece, y que no hace falta decirlo junto al resumen', r.motivo === 'Los Fijos o habituales superan el corte de 10 %.' && !r.aparte, r);
}
{
  assert('las horas extras que bajaron van en menos, y las Ganancias que bajaron con ellas, en más', /Fijos o habituales: Horas extras al 100 % -1060000 \| Ganancias: \d/.test(enUnaLinea(resumen('1000'))), enUnaLinea(resumen('1000')));
  const sac = lineasDe(parte('1000', 'variables'));
  assert('el SAC está en los Variables, con lo que le descontaron', sac[0].codigo === '1300' && sac[0].act === 2600000 && sac.some(l => l.nombre === 'Aportes' && l.act < 0), sac);
  assert('el anticipo pagado un mes y descontado al otro también', lineasDe(parte('1000', 'anticipos')).map(l => [l.ant, l.act]).join('|') === '1200000,0|0,-1200000', parte('1000', 'anticipos'));
  assert('se marca el renglón del concepto que movió a los Fijos', lineasDe(parte('1000', 'fijos')).filter(l => l.movio).map(l => l.codigo).join() === '1110');
}
assert('un descuento nuevo va en menos', enUnaLinea(resumen('1001')) === 'Fijos o habituales: Embargo judicial -260000', enUnaLinea(resumen('1001')));
assert('un anticipo sin uno pagado se nombra, y no se repite en el motivo', enUnaLinea(resumen('1002')) === 'Fijos o habituales: Anticipo sin pago previo -180000' && !/180/.test(resumen('1002').motivo), resumen('1002'));
assert('…y entra a los Fijos', lineasDe(parte('1002', 'fijos')).some(l => l.act === -180000));
assert('un alta dice que el mes anterior no tuvo neto', resumen('1003').titulo === 'Sin neto en noviembre' && tituloConMes(resumen('1003')) === 'Sin neto en noviembre' && resumen('1003').pct === null, resumen('1003'));
assert('un aumento tapado por un préstamo: el motivo no es el de siempre y va junto al resumen', de['1004'].marcaPorHaberes && resumen('1004').aparte
  && resumen('1004').motivo === 'Haberes habituales +15,00 %: superan el corte de 10 %.' && enUnaLinea(resumen('1004')) === 'Fijos o habituales: Sueldo básico 300000, Descuento préstamo -200000', resumen('1004'));
assert('el retroactivo va aparte', parte('1005', 'retro').act === 74700, parte('1005', 'retro'));
assert('en una frase, lo mismo', fraseDeRecibo(de['1001'], recibo('1001')) === 'Cobró 260.000,00 menos que en noviembre (-19,28 %). Fijos o habituales: Embargo judicial -260.000,00. Los Fijos o habituales superan el corte de 10 %.', fraseDeRecibo(de['1001'], recibo('1001')));

// ── No dice de más ni al revés ───────────────────────────────────────────────
{
  // Un recibo armado a mano: columna → [mes anterior, este mes], con el signo que tiene en el neto.
  const cat = { S: ['1000', 'Sueldo', '', 1, 1], H: ['1110', 'Horas extras', '', 1, 0], G: ['5010', 'Ganancias', 'ig', 0, 0], J: ['6000', 'Jubilación', 'ap', 0, 0], O: ['6030', 'Obra Social', 'ap', 0, 0], P: ['1300', 'SAC', '', 1, 1],
    V: ['2256', 'Vacaciones', '', 1, 1], D: ['2251', 'Desc Dias Vacaciones', '', 1, 1] };
  const armar = (xs, f) => { const fila = { alerta: true, recibo: xs, varPct: 1, varHabPct: 20, netoAnt: suma(xs.map(x => ({ v: x[2] })), 'v'), netoAct: suma(xs.map(x => ({ v: x[3] })), 'v'), ...f }; return [fila, leerRecibo(fila, { conceptosRecibo: cat, mesAnterior: '2026-11', period: '2026-12', umbralPct: '10' })]; };
  const leer = (xs, f = {}) => resumenDeRecibo(...armar(xs, f)), linea = (xs, f) => enUnaLinea(leer(xs, f));
  assert('una devolución de Ganancias suma, y lo que le vuelven a descontar resta', linea([['c', 'S', 1000, 1000], ['c', 'G', -200, 300]]) === 'Ganancias: 500' && linea([['c', 'S', 1000, 1000], ['c', 'G', 300, -200]]) === 'Ganancias: -500');
  const pasada = linea([['c', 'S', 1000, 1100], ['c', 'G', -100, -400], ['c', 'devIg', 0, 350], ['n', 'P', 0, 900], ['n', 'devIg', 0, -350]]);
  assert('Ganancias es la del recibo entero, no la que se reparte entre las partes', pasada === 'Variables: SAC 900 | Ganancias: -300 | Fijos o habituales: Sueldo 100', pasada);
  assert('los aportes que siguen al sueldo no se nombran', linea([['c', 'S', 1000, 2000], ['c', 'J', -110, -220], ['c', 'O', -60, -120]]) === 'Fijos o habituales: Sueldo 1000');
  const solos = linea([['c', 'S', 1000, 1010], ['c', 'J', -110, -400], ['c', 'O', -60, -120]]);
  assert('…pero los que cambiaron por su cuenta sí: el resumen no puede decir que cobró menos sin decir por qué', solos === 'Aportes: -350 | Fijos o habituales: Sueldo 10', solos);
  const vacaciones = linea([['c', 'S', 1000, 1000], ['n', 'V', 0, 900], ['n', 'D', 0, -900], ['n', 'P', 0, 500]]);
  assert('dos conceptos que se anulan al centavo no se nombran', vacaciones === 'Variables: SAC 500', vacaciones);
  const poco = linea([['c', 'S', 100000, 200000], ['n', 'P', 100, 200]]);
  assert('lo que casi no pesa no se nombra, y sigue en la cuenta', poco === 'Fijos o habituales: Sueldo 100000' && armar([['c', 'S', 100000, 200000], ['n', 'P', 100, 200]])[1].partes.length === 2, poco);
  const sinBase = leer([['n', 'P', 5000, 0], ['c', 'S', 0, 1000]], { varPct: -80, varHabPct: null });
  assert('sin Fijos el mes anterior, el motivo lo dice junto al resumen', sinBase.aparte && sinBase.motivo === 'Sin Fijos o habituales en noviembre: se compara el neto total.' && sinBase.causas.length === 2, sinBase);
  const noPasa = leer([['c', 'S', 1000, 1050], ['r', 'S', 0, 100]], { alerta: false, varPct: 15, varHabPct: 5 });
  assert('el que dio bien también lo explica, y dice por qué no se marcó', noPasa.causas.length === 2 && noPasa.motivo === 'Los Fijos o habituales no superan el corte de 10 %.', noPasa);
  assert('un anticipo sin cubrir del mes anterior va en más: este mes no se lo descontaron', linea([['c', 'S', 1000, 1000], ['c', 'ant', -400, 0]]) === 'Fijos o habituales: Anticipo sin pago previo 400');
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

{
  const html = resumenHtml(resumen('1007'));
  assert('en el resumen cada concepto va con su signo y su color, y lo que no tiene concepto entra en un renglón', html.includes('<span>Bono transporte</span> <span class="num baja">-110.000,00</span>') && html.includes('class="porque__solo"><b>Ganancias</b>'), html);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
