// motivos.test.js — Juntar las diferencias que se repiten (D-134).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/motivos.test.js
//
// Cubre las reglas de agrupado, cómo se dice cada motivo, y que el módulo se calle cuando su cuenta no es la del
// control. Que cuente lo mismo que cada control real lo comprueban los tests de esos controles, a través de
// tests/helpers/motivosCoinciden.js. Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };

const { agruparMotivos, textoDeMotivo, describirPorcentaje, casoDeTexto, motivosDe, CONTROLES_CON_MOTIVOS } = await import('./js/controls/motivos.js');
const { resumenDeMotivos } = await import('./js/ui/motivosPanel.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { runBrutos, summarizeBrutos } = await import('./js/controls/brutos.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

const caso = (id, a, b, concepto = 'Básico') => ({ key: String(id), id: String(id), concepto, a, b });
const ids = (m) => m.casos.map(c => c.id).join(',');

// ── Mismo porcentaje ─────────────────────────────────────────────────────────
{
  // Los tres primeros tienen el mismo sueldo: también coinciden en el importe. El grupo grande gana.
  const r = agruparMotivos([caso(1, 112, 100), caso(2, 112, 100), caso(3, 112, 100), caso(4, 224, 200), caso(5, 336, 300)]);
  assert('un mismo aumento es un solo motivo aunque tres legajos compartan el importe',
    r.motivos.length === 1 && r.motivos[0].tipo === 'porcentaje' && r.motivos[0].unidades === 5 && r.sueltos.length === 0, r);
  assert('la suma del motivo es la de sus diferencias', r.motivos[0].suma === 12 * 3 + 24 + 36);
}
{
  // 12,004 % y 12,006 % redondean distinto y son el mismo aumento con centavos.
  const r = agruparMotivos([caso(1, 112004, 100000), caso(2, 112006, 100000), caso(3, 224010, 200000)]);
  assert('el porcentaje no se parte por el redondeo', r.motivos.length === 1 && r.motivos[0].unidades === 3, r);
}
{
  const r = agruparMotivos([caso(1, 112, 100), caso(2, 224, 200)]);
  assert('dos casos iguales pueden ser casualidad: quedan sueltos', r.motivos.length === 0 && r.unidadesSueltas === 2);
}

// ── Mismo importe, y un lado en cero ─────────────────────────────────────────
{
  const r = agruparMotivos([caso(1, 1450, 1000), caso(2, 2450, 2000), caso(3, 3450, 3000), caso(4, 10, 700)]);
  assert('mismo importe: un motivo de 3 y un suelto', r.motivos.length === 1 && r.motivos[0].tipo === 'importe'
    && r.motivos[0].importe === 450 && ids(r.motivos[0]) === '1,2,3' && r.sueltos[0].id === '4', r);
}
{
  const r = agruparMotivos([caso(1, 0, 100), caso(2, 0, 250), caso(3, 0, 480), caso(4, 90, 0)]);
  assert('un lado en cero se informa como falta, no como −100 %', r.motivos.length === 1 && r.motivos[0].tipo === 'falta'
    && r.motivos[0].lado === 'a' && r.motivos[0].unidades === 3, r);
  assert('…y dice de qué lado falta', textoDeMotivo(r.motivos[0], { a: 'el Tabulado', b: 'el Reporte' }).titulo
    === 'Básico: el Tabulado está en cero y el Reporte no');
}

// ── Negativos, signos opuestos y lados sin dato ──────────────────────────────
{
  const L = { a: 'el Tabulado', b: 'el Reporte', sujeto: 'b' };
  const neg = agruparMotivos([caso(1, -1000, -1120), caso(2, -2000, -2240), caso(3, -500, -560)]).motivos[0];
  assert('dos descuentos con el mismo porcentaje no se dicen con "más"', textoDeMotivo(neg, L).titulo
    === 'Básico: en negativo, el importe del Reporte es 12,00 % más grande que el del Tabulado', textoDeMotivo(neg, L).titulo);
  const imp = agruparMotivos([caso(1, -1000, -1100), caso(2, -2000, -2100), caso(3, -500, -600)]).motivos[0];
  assert('…ni un importe fijo', textoDeMotivo(imp, L).titulo === 'Básico: la misma diferencia de 100,00 entre el Tabulado y el Reporte');
  assert('con signos opuestos no hay porcentaje', agruparMotivos([caso(1, 1000, -1000), caso(2, 2000, -2000), caso(3, 50, -50)]).motivos.length === 0);
  const alta = (id, b) => ({ ...caso(id, b, null), dif: b });
  const altas = agruparMotivos([alta(1, 100), alta(2, 250), alta(3, 480)]).motivos[0];
  assert('un lado sin dato se dice sin dato, no en cero', textoDeMotivo(altas, { a: 'este período', b: 'el anterior' }).titulo
    === 'Básico: el anterior no lo trae y este período sí', altas);
  assert('…y suma la diferencia que calculó el control', altas.suma === 830 && altas.casos[0].b === null);
}

// ── Con muchos casos, coincidir no alcanza ───────────────────────────────────
{
  // Generador fijo: variaciones de ±15 % sin ningún patrón.
  let x = 7; const azar = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  const disperso = (n) => Array.from({ length: n }, (_, i) => { const b = 500000 + Math.round(azar() * 1e8) / 100; return caso(i + 1, Math.round(b * (0.85 + azar() * 0.3) * 100) / 100, b); });
  for (const n of [100, 500, 1000, 5000]) {
    const t = Date.now(), r = agruparMotivos(disperso(n));
    assert(`${n} variaciones al azar no arman motivos`, r.motivos.length === 0, r.motivos.map(m => [m.tipo, m.unidades]));
    assert(`…y ${n} se resuelven en el momento`, Date.now() - t < 400, Date.now() - t);
  }
  const redondo = (n, e) => Array.from({ length: n }, (_, i) => { const b = 500000 + Math.round(azar() * 1000) * 1000; return caso(i + 1, b + Math.round((azar() - 0.5) * 150000 / e) * e, b); });
  for (const [n, e] of [[300, 1000], [1000, 1000], [5000, 1000], [300, 100], [5000, 100]]) {
    const t = Date.now(), m = agruparMotivos(redondo(n, e).filter(c => c.a !== c.b)).motivos;
    assert(`${n} importes al azar redondeados a ${e}: a lo sumo una coincidencia`, m.length <= 1, m.map(x => [x.tipo, x.unidades, x.importe ?? x.razon]));
    assert(`…resueltos en ${Date.now() - t < 600 ? 'el momento' : 'demasiado'}`, Date.now() - t < 600, Date.now() - t);
  }
  const centavitos = (n) => Array.from({ length: n }, (_, i) => { const b = 500000 + i * 1000; return caso(i + 1, Math.round(b * 100 + 2 + Math.floor(azar() * 40)) / 100, b); });
  for (const n of [5, 50, 300]) assert(`${n} diferencias de centavos no son "el mismo porcentaje"`, agruparMotivos(centavitos(n)).motivos.length === 0, agruparMotivos(centavitos(n)).motivos.map(x => [x.tipo, x.unidades]));
  const fijo = agruparMotivos([...disperso(400), ...Array.from({ length: 10 }, (_, i) => caso(`f${i}`, 920000 + i * 7000, 900000 + i * 7000))]).motivos;
  assert('una suma fija a 10 entre 400 se sigue viendo', fijo.length === 1 && fijo[0].importe === 20000 && fijo[0].unidades === 10, fijo.map(x => [x.tipo, x.unidades]));
  const conAumento = [...disperso(1000), ...Array.from({ length: 25 }, (_, i) => caso(`z${i}`, (900000 + i * 13000) * 1.12, 900000 + i * 13000))];
  const r = agruparMotivos(conAumento);
  assert('un aumento de verdad se sigue viendo entre 1.000 que varían', r.motivos.length === 1 && r.motivos[0].unidades >= 25 && r.motivos[0].unidades <= 28, r.motivos.map(m => m.unidades));
}

// ── Entre conceptos ──────────────────────────────────────────────────────────
{
  const de = (concepto, xs) => xs.map(i => caso(i, 110 * i, 100 * i, concepto));
  const juntos = agruparMotivos([...de('Jubilación', [1, 2, 3]), ...de('Obra social', [1, 2, 3])]);
  assert('los mismos legajos con el mismo porcentaje en dos conceptos son un motivo',
    juntos.motivos.length === 1 && juntos.motivos[0].unidades === 3 && juntos.motivos[0].casos.length === 6, juntos);
  assert('…que nombra a los dos', textoDeMotivo(juntos.motivos[0]).titulo.startsWith('Jubilación y Obra social: '));
  assert('…y no suma pesos de un concepto con días del otro', juntos.motivos[0].suma === null);
  const separados = agruparMotivos([...de('Jubilación', [1, 2, 3]), ...de('Obra social', [1, 2, 4])]);
  assert('si los legajos no son exactamente los mismos, quedan separados', separados.motivos.length === 2);
  assert('un legajo en dos motivos se cuenta una vez en el total', separados.unidades === 4);
}

// ── Casos que el control ya nombra ───────────────────────────────────────────
{
  const c = (id, texto) => ({ key: String(id), id: String(id), concepto: '', caso: texto });
  const r = agruparMotivos([c(1, 'Transferencia sin CBU'), c(2, 'Transferencia sin CBU'), c(3, 'Banco sin código')]);
  assert('un caso con nombre se junta desde 2', r.motivos.length === 1 && r.motivos[0].unidades === 2 && r.sueltos.length === 1);
  assert('sin importes la suma es null, no cero', r.motivos[0].suma === null);
}
assert('sin importe de un lado el caso queda suelto y no como diferencia de cero',
  agruparMotivos([caso(1, null, 10), caso(2, null, 10), caso(3, null, 10)]).unidadesSueltas === 3);

// ── Cómo se dice ─────────────────────────────────────────────────────────────
{
  const d = describirPorcentaje(100 / 112);
  assert('se elige el lado que da el número redondo: el otro trae 12 % más, no éste 10,71 % menos', d.lado === 'b' && Math.abs(d.pct - 12) < 1e-9, d);
}
{
  const m = (razon) => textoDeMotivo({ tipo: 'porcentaje', razon, conceptos: ['Neto'], casos: [] }, { a: 'Tab', b: 'Rep' });
  assert('sin pista declarada por el control no se sugiere ninguna causa', m(1.1).pista === null && m(11 / 12).pista === null);
  const p = (razon) => textoDeMotivo({ tipo: 'porcentaje', razon, conceptos: [], casos: [] }, { pistas: { sube: 'S', doceavo: 'D' } }).pista;
  assert('la pista depende del sentido: la de un aumento no sale cuando baja', p(1.08) === 'S' && p(0.9) === null && p(11 / 12) === 'D');
}
{
  const imp = (sujeto) => textoDeMotivo({ tipo: 'importe', importe: -450, conceptos: ['Básico'], casos: [] }, { a: 'el Tabulado', b: 'el Reporte', sujeto }).titulo;
  assert('un importe fijo se dice desde el lado del que habla el control', imp('b') === 'Básico: el Reporte trae 450,00 más que el Tabulado', imp('b'));
  assert('…y desde el otro si no lo declara', imp() === 'Básico: el Tabulado trae 450,00 menos que el Reporte', imp());
}
assert('el texto de una fila queda sin importes ni aclaraciones',
  casoDeTexto('Se liquidó 1.500,00 de más (cargado 300). Revisar.') === 'Se liquidó … de más', casoDeTexto('Se liquidó 1.500,00 de más (cargado 300). Revisar.'));
assert('una abreviatura con puntos no corta la frase', casoDeTexto('Aportes A.R.T. sin base') === 'Aportes A.R.T. sin base', casoDeTexto('Aportes A.R.T. sin base'));
assert('la frase del veredicto en singular', resumenDeMotivos({ motivos: [1], unidadesSueltas: 1 }) === '1 motivo y 1 caso suelto', resumenDeMotivos({ motivos: [1], unidadesSueltas: 1 }));

// ── De punta a punta, y cuándo se calla ──────────────────────────────────────
{
  const rep = [], tab = [];
  for (let i = 1; i <= 6; i++) { tab.push({ L: `00${i}`, S: 1000 * i }); rep.push({ L: String(i), S: i <= 4 ? 1120 * i : 1000 * i }); }
  const res = runBrutos(rep, tab, { brutos: { legajoColumn: 'L', salBaseColumn: 'S' }, tab: { empleadoColumn: 'L', tabSalBaseColumn: 'S' } });
  const sum = summarizeBrutos(res);
  const m = motivosDe('brutos', res, sum);
  assert('Brutos con cuatro legajos al +12 %: un motivo', m?.motivos.length === 1 && m.motivos[0].titulo === 'Sueldo básico (SAL_BASE): el Reporte trae 12,00 % más que el Tabulado', m?.motivos[0]);
  assert('si la cuenta no es la del control, no se muestra nada', motivosDe('brutos', res, { ...sum, unitsWithDiff: 5 }) === null);
  assert('sin diferencias no hay motivos', motivosDe('brutos', res, { ...sum, unitsWithDiff: 0 }) === null);
  assert('un control sin adaptador no ofrece el bloque', motivosDe('acreditaciones', res, sum) === null);
}

// ── Lo que marcó al legajo no se tapa ────────────────────────────────────────
{
  const de = (id, filas) => motivosDe(id, { filas: filas.map(f => ({ alerta: true, ...f })) }, { unit: 'legajo', unitsWithDiff: new Set(filas.map(f => f.legajo)).size });
  const titulos = (m) => m.motivos.map(x => `${x.unidades} ${x.titulo}`);
  const anticipo = (l, neto) => ({ legajo: l, netoAnt: neto, netoAct: neto * 1.01, habAnt: neto, habAct: neto * 1.01, varHabPct: 1, anticipoSinPagar: 500,
    obs: 'La variación queda dentro del umbral, pero hay un anticipo descontado sin pagar.' });
  assert('Variación de netos: si lo marcó el anticipo, el motivo es el anticipo y no la variación chica',
    titulos(de('m4p_netos', [anticipo('1', 1000), anticipo('2', 2000), anticipo('3', 3000)])).join() === '3 Anticipo descontado sin un anticipo pagado que lo cubra');
  const cbu = (l) => ({ legajo: l, neto: 1000, acreditado: 990, diferencia: -10, obs: 'El CBU del archivo b.txt (renglón 2) no es ninguno de los 1 vigentes en Meta4 para el legajo; difiere. Acreditado 990 contra neto 1000: diferencia -10.' });
  const centavo = (l) => ({ legajo: l, neto: 1000, acreditado: 999.7, diferencia: -0.3, obs: 'El CBU del archivo b.txt (renglón 2) no es ninguno de los 1 vigentes en Meta4 para el legajo; difiere.' });
  assert('…y una diferencia de centavos que el control no marcó no aparece', titulos(de('m4p_acreditacion', [centavo('1'), centavo('2'), centavo('3')])).length === 1);
  const m = titulos(de('m4p_acreditacion', [cbu('1'), cbu('2'), cbu('3')]));
  assert('Acreditación: el CBU equivocado y el importe distinto son dos motivos del mismo legajo', m.length === 2 && m.some(t => /CBU/.test(t)) && m.some(t => /10,00 menos/.test(t)), m);
  const fam = (l, dif) => ({ legajo: l, espC: 1000 * l, difC: dif * l, espH: 0, difH: 0, obs: `Deducción por cónyuge: corresponde ${1000 * l} por lo declarado en ARCA y Meta4 computó otra cosa.` });
  const f = titulos(de('m4p_cargas_familia', [fam('1', 100), fam('2', 100), fam('3', 100), fam('4', -500), fam('5', -500), fam('6', -500)]));
  assert('Cargas de familia: los que computaron de más y los de menos quedan separados', f.length === 2 && f.every(t => t.startsWith('3 Deducción por cónyuge')), f);
  const dos = (l) => ({ legajo: l, espC: null, difC: null, obs: 'Quedó el número de ARCA, no la letra: hijo. Meta4 no la va a computar: hay que reimportar. Carga distinta: en ARCA hijo; en Meta4 otro. Sin comparar. Presentaciones distintas: no se compara.' });
  const g = titulos(de('m4p_cargas_familia', [dos('1'), dos('2')]));
  assert('…y un legajo con dos hallazgos sale en los dos, sin contar lo que no se comparó', g.sort().join('|') === '2 Carga distinta|2 Quedó el número de ARCA, no la letra', g);
  const pasante = (l) => ({ legajo: l, real: { jub: 110, ley: 30, os: 30 }, esp: { jub: 0, ley: 0, os: 0 }, obs: 'Pasantía: no lleva aportes.' });
  const a = de('m4p_aportes', [pasante('1'), pasante('2'), pasante('3')]).motivos[0];
  assert('Aportes: el que no lleva aportes no sugiere un concepto sin cargar', a.pista === null && /lo esperado está en cero y lo liquidado no/.test(a.titulo), a);
}

// ── El catálogo ──────────────────────────────────────────────────────────────
{
  const fantasmas = CONTROLES_CON_MOTIVOS.filter(id => !CONTROL_REGISTRY[id]);
  assert('todos los controles con motivos existen en el registry', fantasmas.length === 0, fantasmas);
}

console.log(`\n${ok} ok, ${fail} fallas`);
if (fail) process.exit(1);
