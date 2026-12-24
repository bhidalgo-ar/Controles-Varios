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
    === 'Básico: el Tabulado viene en cero y el Reporte trae importe');
}

// ── Entre conceptos ──────────────────────────────────────────────────────────
{
  const de = (concepto, xs) => xs.map(i => caso(i, 110 * i, 100 * i, concepto));
  const juntos = agruparMotivos([...de('Jubilación', [1, 2, 3]), ...de('Obra social', [1, 2, 3])]);
  assert('los mismos legajos con el mismo porcentaje en dos conceptos son un motivo',
    juntos.motivos.length === 1 && juntos.motivos[0].unidades === 3 && juntos.motivos[0].casos.length === 6, juntos);
  assert('…que nombra a los dos', textoDeMotivo(juntos.motivos[0]).titulo.startsWith('Jubilación y Obra social: '));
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
  assert('un doceavo se reconoce y se dice', /doceavo/.test(m(11 / 12).pista), m(11 / 12));
  assert('entre períodos la pista habla de un aumento general',
    /aumento general/.test(textoDeMotivo({ tipo: 'porcentaje', razon: 1.08, conceptos: [], casos: [] }, { entrePeriodos: true }).pista));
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

// ── El catálogo ──────────────────────────────────────────────────────────────
{
  const fantasmas = CONTROLES_CON_MOTIVOS.filter(id => !CONTROL_REGISTRY[id]);
  assert('todos los controles con motivos existen en el registry', fantasmas.length === 0, fantasmas);
}

console.log(`\n${ok} ok, ${fail} fallas`);
if (fail) process.exit(1);
