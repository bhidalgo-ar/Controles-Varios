// reciboNetos.test.js — La liquidación de los dos meses en la Variación de netos (D-220): cada parte tiene que sumar lo
// que el control ya informó, y la frase tiene que nombrar al concepto que movió el neto.
globalThis.document ??= { addEventListener: () => {} };
globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
const { armarPaquete, runM4pNetos } = await import('./js/controls/meta4Paquete.js');
const { leerRecibo, fraseDeRecibo, familiaDeDescuento, armarRecibo } = await import('./js/controls/reciboNetos.js');
const { casosConReciboHtml } = await import('./js/ui/reciboNetos.js');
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
const suma = (r, ids, k) => r.bloques.filter(b => !ids || ids.includes(b.id)).reduce((s, b) => s + b[k], 0);

const tablas = paqueteNetos();
const res = runM4pNetos([], [], { paquete: armarPaquete(tablas), period: '2026-12', carga: { tablas } });
const de = Object.fromEntries(res.filas.map(f => [f.legajo, f]));
const casosDe = (r) => { const g = motivosDe('m4p_netos', r, summarizeM4pNetos(r)); return [...g.motivos.flatMap(m => m.casos), ...g.sueltos]; };
const frase = (l) => fraseDeRecibo(de[l], leerRecibo(de[l], res));

// ── Cierra ───────────────────────────────────────────────────────────────────
const conRecibo = res.filas.filter(f => f.recibo);
assert('los legajos con algo para explicar traen su liquidación', ['1000', '1001', '1002', '1003', '1004', '1005', '1006'].every(l => de[l].alerta && de[l].recibo), res.filas.filter(f => f.alerta).map(f => f.legajo));
assert('el que no varía no la guarda: no hace falta y ocupa lugar', !de['1100'].recibo && !de['1100'].alerta);
const mal = conRecibo.filter(f => {
  const r = leerRecibo(f, res), comparan = ['haberes', 'descuentos', 'ajustes'];
  return !(cerca(suma(r, null, 'ant'), f.netoAnt) && cerca(suma(r, null, 'act'), f.netoAct)
    && cerca(suma(r, comparan, 'ant'), f.habAnt) && cerca(suma(r, comparan, 'act'), f.habAct)
    && cerca(r.compara.ant, f.habAnt) && cerca(r.compara.act, f.habAct));
});
assert('en todos, los renglones suman el neto y el neto que se compara, los dos meses', conRecibo.length >= 7 && mal.length === 0, mal.map(f => f.legajo));
assert('el neto redondeado deja un renglón de redondeo y no uno sin explicar',
  !conRecibo.some(f => leerRecibo(f, res).bloques.some(b => b.lineas.some(l => l.nombre === 'Sin identificar'))));

// ── Dice qué pasó ────────────────────────────────────────────────────────────
{
  const r = leerRecibo(de['1000'], res);
  assert('nombra las horas extras que bajaron', r.movio.map(x => x.nombre).join() === 'Horas extras al 100 %' && r.movio[0].dif === -1060000, r.movio);
  assert('…y del otro lado, los aportes y Ganancias que bajaron con ellas', r.compensa.map(x => x.nombre).sort().join() === 'Ganancias,aportes y cuota sindical', r.compensa);
  assert('la frase lo dice entero', /^Lo que se compara bajó [\d.,]+ \(-[\d,]+ %\): Horas extras al 100 % \(-1\.060\.000,00\)\. Del otro lado, /.test(frase('1000')) && /menos descuento de Ganancias/.test(frase('1000')), frase('1000'));
  const nohab = r.bloques.find(b => b.id === 'nohab');
  assert('el SAC queda en lo que no se compara, con lo que le descontaron', nohab.lineas[0].codigo === '1300' && nohab.lineas[0].act === 2600000 && nohab.lineas.some(l => /^Aportes de lo que no se compara/.test(l.nombre) && l.act < 0), nohab);
  assert('el anticipo pagado un mes y descontado al otro también', r.bloques.find(b => b.id === 'anticipos').lineas.map(l => [l.ant, l.act]).join('|') === '1200000,0|0,-1200000', r.bloques.find(b => b.id === 'anticipos'));
  assert('se marca el renglón del concepto que lo movió', r.bloques.flatMap(b => b.lineas).filter(l => l.movio && l.codigo === '1110').length === 1);
}
assert('un descuento nuevo se dice como descuento', /más Embargo judicial \(-260\.000,00\)/.test(frase('1001')), frase('1001'));
assert('anticipo sin uno pagado: lo dice primero y con el importe', /^Se le descontó un anticipo y 180\.000,00 no tienen uno pagado/.test(frase('1002')), frase('1002'));
assert('…y entra a lo que se compara', leerRecibo(de['1002'], res).bloques.find(b => b.id === 'ajustes').lineas.some(l => l.act === -180000));
assert('un alta dice que el mes anterior no cobró', /^El mes anterior no tuvo neto y este mes tiene/.test(frase('1003')), frase('1003'));
assert('un aumento tapado por un préstamo', de['1004'].marcaPorHaberes && /haberes habituales variaron \+15,00 %: Sueldo básico \(\+300\.000,00\)\. El neto subió 49\.000,00 \(\+2,95 %\), dentro del corte\. Del otro lado, más Descuento préstamo/.test(frase('1004')), frase('1004'));
assert('el retroactivo va aparte, por concepto', leerRecibo(de['1005'], res).bloques.find(b => b.id === 'retro').act === 74700, leerRecibo(de['1005'], res).bloques);

// ── No dice de más ────────────────────────────────────────────────────────────
{
  // Un recibo armado a mano: columna → [mes anterior, este mes], con el signo que tiene en el neto.
  const cat = { S: ['1000', 'Sueldo', '', 1, 1], H: ['1110', 'Horas extras', '', 1, 0], G: ['5010', 'Ganancias', 'ig', 0, 0], P: ['1300', 'SAC', '', 1, 1] };
  const decir = (recibo, f) => { const fila = { alerta: true, recibo, varPct: 1, ...f }; return fraseDeRecibo(fila, leerRecibo(fila, { conceptosRecibo: cat, mesAnterior: '2026-11', period: '2026-12' })); };
  const dev = decir([['c', 'S', 1000, 1000], ['c', 'G', 0, 300]], { netoAnt: 1000, netoAct: 1300, varHabPct: 30 });
  assert('una devolución no se dice «menos descuento»', dev === 'El neto subió 300,00 (+30,00 %): Ganancias (+300,00).', dev);
  const haberes = decir([['c', 'S', 1000, 700], ['c', 'H', 500, 100], ['c', 'G', -500, 200]], { netoAnt: 1000, netoAct: 1000, varHabPct: 0, varHhPct: -30, hhAnt: 1000, hhAct: 700, marcaPorHaberes: true });
  assert('marcado por sus haberes habituales: la causa es uno de ellos y no una hora extra', /variaron -30,00 %: Sueldo \(-300,00\)\. El neto no cambió/.test(haberes), haberes);
  const entero = decir([['n', 'P', 5000, 0], ['c', 'S', 0, 1000]], { netoAnt: 5000, netoAct: 1000, varPct: -80, varHabPct: null });
  assert('sin neto que comparar el mes anterior, explica el neto entero, que es lo que lo marcó', /^El neto bajó 4\.000,00 \(-80,00 %\): SAC \(-5\.000,00\)\. Del otro lado, Sueldo \(\+1\.000,00\)/.test(entero), entero);
  const informado = decir([['c', 'S', 1000, 1050], ['r', 'S', 0, 100]], { alerta: false, netoAnt: 1000, netoAct: 1150, varPct: 15, varHabPct: 5 });
  assert('el que no se marca dice cuánto es de cada cosa', informado === 'El neto subió 150,00 (+15,00 %). No se compara: retroactivos (+100,00). Lo que se compara subió 50,00 (+5,00 %): no pasa el corte.', informado);
  const antes = decir([['c', 'S', 1000, 1000], ['c', 'ant', -400, 0]], { netoAnt: 600, netoAct: 1000, varHabPct: 66.67 });
  assert('un anticipo sin cubrir del mes anterior no parece de éste', /: el mes anterior se le había descontado un anticipo sin uno pagado \(\+400,00\)/.test(antes), antes);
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
