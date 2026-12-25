// cambioEntreCorridas.test.js — Qué se corrigió, qué sigue y qué es nuevo entre dos corridas (D-136).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/cambioEntreCorridas.test.js

globalThis.document = { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { compararControl, compararCorridas, corridasAnteriores, corteDeCorrida } = await import('./js/controls/compararCorridas.js');
const { fraseDeCambio, renderDesdeLaAnterior } = await import('./js/ui/desdeLaAnterior.js');
const { runBrutos, summarizeBrutos } = await import('./js/controls/brutos.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const claves = (l) => l.map(x => x.key).join(',');
const UNIDAD = { one: 'legajo', many: 'legajos' };

/** Una corrida con la forma de Brutos: `todos` vinieron, `marcados` con diferencia, `sinDato` vinieron sin contraparte. */
const caso = (todos, marcados, { controlId = 'brutos', sinDato = [], results = {}, summary = {} } = {}) => ({
  controlId, label: `Control ${controlId}`,
  results: { rows: todos.map(legajo => ({ legajo, ctrlSalBase: sinDato.includes(legajo) ? null : marcados.includes(legajo) ? 50 : 0, ctrlACuFutAumen: null })), ...results },
  summary: { status: 'warning', unit: 'legajo', unitsTotal: todos.length, unitsWithDiff: marcados.length,
    resumen: { unitKeys: marcados.map(key => ({ key, label: `EMPLEADO ${key}` })) }, ...summary },
});
const de = (n) => Array.from({ length: n }, (_, i) => String(i + 1));

// ── Un control ───────────────────────────────────────────────────────────────
{
  const c = compararControl(caso(de(20), ['3', '9']), caso(de(20), ['1', '2', '3']));
  assert('corregidos, siguen y nuevos', claves(c.corregidos) === '1,2' && claves(c.siguen) === '3' && claves(c.nuevos) === '9', c);
  assert('sin avisos si nada cambió en cómo se mide', c.avisos.length === 0 && c.salieron.length === 0);
}
{
  const c = compararControl(caso(de(20).filter(x => x !== '2'), ['3']), caso(de(20), ['1', '2', '3']));
  assert('el que no vino en el archivo no es un corregido', claves(c.corregidos) === '1' && claves(c.salieron) === '2', c);
  const d = compararControl(caso(de(20), ['3'], { sinDato: ['2'] }), caso(de(20), ['1', '2', '3']));
  assert('el que vino sin el dato para comparar, tampoco', claves(d.corregidos) === '1' && claves(d.salieron) === '2', d);
}
{
  const antes = caso(de(9), ['1']); antes.results.rows[0].ctrlACuFutAumen = 80; antes.results.rows[0].ctrlSalBase = 0;
  const c = compararControl(caso(de(9), []), antes);
  assert('si la columna que daba diferencia hoy no se comparó, no es un corregido', claves(c.salieron) === '1' && !c.corregidos.length, c);
}
{
  const c = compararControl(caso(de(20), [], { controlId: 'agrupadores' }), caso(de(20), ['20'], { controlId: 'agrupadores' }));
  assert('un control que no guarda la cuenta de cada uno nunca dice corregido', claves(c.salieron) === '20' && !c.corregidos.length && c.nomina === null, c);
}
{
  const netos = (filas) => ({ controlId: 'm4p_netos', label: 'Variación de netos', results: { filas },
    summary: { status: 'warning', unit: 'legajo', unitsTotal: filas.length, unitsWithDiff: filas.filter(f => f.alerta).length,
      resumen: { unitKeys: filas.filter(f => f.alerta).map(f => ({ key: f.legajo })) } } });
  const c = compararControl(netos([{ legajo: '1', varPct: 3 }, { legajo: '2', baja: true, varPct: null }, { legajo: '3', varPct: 1 }]),
    netos([{ legajo: '1', varPct: 40, alerta: true }, { legajo: '2', varPct: 40, alerta: true }, { legajo: '3', varPct: 1 }]));
  assert('Variación de netos: el que pasó a egreso queda sin comprobar', claves(c.corregidos) === '1' && claves(c.salieron) === '2', c);
}
{
  const con = (a, b) => compararControl(caso(de(9), ['1'], { results: a }), caso(de(9), ['1', '2'], { results: b }));
  const pesos = con({ diffTolerance: 100 }, { diffTolerance: 0.01 });
  assert('otro monto mínimo: se avisa', pesos.avisos.length === 1 && /monto/.test(pesos.avisos[0]), pesos.avisos);
  const p = (valor, empresas) => ({ parametrosCliente: [{ nombre: 'umbral', origen: 'cliente', valor, empresas }] });
  assert('otro valor de un parámetro: se avisa', /configuración/.test(con(p(10, ['A']), p(20, ['A'])).avisos.join()));
  assert('el mismo parámetro usado en otra empresa no es un cambio', con(p(10, ['A', 'B']), p(10, ['A'])).avisos.length === 0);
  assert('uno que figura en una sola corrida se dice como duda', /una sola de las dos/.test(con(p(10, ['A']), { parametrosCliente: [] }).avisos.join()));
  assert('los umbrales usados del paquete son un texto y no un cambio', con({ umbralPct: '25 / 40' }, { umbralPct: '25' }).avisos.length === 0);
  assert('el que tiene margen propio no avisa por el monto del cliente', compararControl(
    caso(de(9), [], { controlId: 'm4p_dotacion', results: { diffTolerance: 100 } }), caso(de(9), ['1'], { controlId: 'm4p_dotacion', results: { diffTolerance: 0.01 } })).avisos.length === 0);
}
{
  const bien = caso(de(9), ['1']);
  const con = (extra) => compararControl(bien, caso(de(9), ['1', '2'], extra));
  assert('una corrida que falló no se compara', con({ results: { error: 'x' }, summary: { status: 'error' } }) === null);
  assert('sin controlar no es "sin diferencias"', con({ summary: { sinControlar: true } }) === null);
  assert('un control que no dice a quién marcó no se compara', con({ summary: { resumen: { unitKeys: null } } }) === null);
  assert('ni uno que dice menos de los que contó', con({ summary: { unitsWithDiff: 3 } }) === null);
  assert('otra forma de leer el legajo no se compara', con({ results: { legajoKeyMode: 'trim' } }) === null);
  assert('la segunda quincena no corrige a la primera, aunque sea la misma gente',
    con({ results: { quincena: 1 } }) === null && con({ results: { quincenaActual: 1 } }) === null && con({ results: { empresa: 'B' } }) === null);
  assert('dos nóminas con otra gente tampoco', compararControl(caso(de(9).map(x => `9${x}`), ['91']), bien) === null);
  const escrito = (ks) => caso(de(9), ks, { controlId: 'variaciones_sueldos' });
  assert('el mismo legajo escrito distinto no es uno corregido y uno nuevo',
    compararControl(escrito(['007']), escrito(['7'])) === null
    && compararControl(escrito(['Empresa 1|07']), escrito(['Empresa 1|7'])) === null);
  assert('el mismo número en otra empresa es otra persona', claves(compararControl(escrito(['B|7']), escrito(['A|7'])).nuevos) === 'B|7');
}

// ── Varios controles ─────────────────────────────────────────────────────────
{
  const conAcu = (c) => ({ ...c, controlId: 'gs_pers', results: { rows: c.results.rows.map(r => ({ legajo: r.legajo, ctrlGtos: r.ctrlSalBase, ctrlDto: null })) } });
  const r = compararCorridas(
    [caso(de(20), ['3']), conAcu(caso(de(20), ['1', '4'], { controlId: 'gs_pers' })), caso(de(20), ['8', '5'], { controlId: 'nr' })],
    [caso(de(20), ['1', '2', '3', '5']), conAcu(caso(de(20), ['4']))], 'legajo');
  assert('el corregido en un control y nuevo en otro es nuevo', claves(r.nuevos) === '1' && claves(r.corregidos) === '2', r);
  assert('el corregido en uno que hoy marca otro control sin comparar no está corregido', claves(r.siguen) === '3,4,5', r);
  assert('el control que no estaba antes queda afuera y se nombra', r.sinComparar.join() === 'Control nr' && r.controles.length === 2);
  assert('cada legajo una sola vez, y el mapa con la nómina entera', r.nomina.length === 20 && r.nomina[1] === '2');
  const cc = (n) => ({ ...caso(['A', 'B'], ['A', 'B'].slice(0, n), { controlId: 'rend_vs_tabu' }), label: 'Rendimiento' });
  cc.de = (n) => { const x = cc(n); x.summary.unit = 'cc'; return x; };
  const otra = compararCorridas([caso(de(20), []), cc.de(2)], [caso(de(20), ['4']), cc.de(0)], 'legajo');
  assert('uno de otra unidad con diferencias se nombra', otra.sinComparar.join() === 'Rendimiento', otra.sinComparar);
  assert('y si cerró no', !compararCorridas([caso(de(20), []), cc.de(0)], [caso(de(20), ['4'])], 'legajo').sinComparar.length);
  const fallo = { ...caso([], [], { controlId: 'm4p_netos_imposibles', results: { error: 'x' }, summary: { status: 'error', unit: null } }), label: 'Netos imposibles' };
  assert('el que hoy no pudo correr se nombra', compararCorridas([caso(de(20), []), fallo], [caso(de(20), ['4'])], 'legajo').sinComparar.join() === 'Netos imposibles');
  const sinCorrer = compararCorridas([caso(de(20), [])], [caso(de(20), ['3', '4']), conAcu(caso(de(20), ['4', '8']))], 'legajo');
  assert('corregido en uno, pero marcado antes en otro que hoy no se corrió: sin comprobar, y se nombra',
    claves(sinCorrer.corregidos) === '3' && claves(sinCorrer.salieron) === '4' && sinCorrer.sinComparar.length === 1, sinCorrer);
  assert('sin ningún control comparable no hay bloque', compararCorridas([caso(de(3), ['1'])], [], 'legajo') === null);
}

// ── Con controles de verdad ──────────────────────────────────────────────────
{
  const mapping = { brutos: { legajoColumn: 'L', salBaseColumn: 'S' }, tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabSalBaseColumn: 'S' } };
  const correr = (mal, { sin = [], sinTab = [] } = {}) => {
    const tab = [], rep = [];
    for (const l of de(30)) {
      if (sin.includes(l)) continue;
      if (!sinTab.includes(l)) tab.push({ L: `00${l}`, N: 'SANGUINETTI JAVIER', S: 1000 });
      rep.push({ L: l, S: 1000 + (mal.includes(l) ? 50 : 0) });
    }
    const results = runBrutos(rep, tab, mapping);
    return { controlId: 'brutos', label: 'Brutos', results, summary: summarizeBrutos(results) };
  };
  const r = compararCorridas([correr(['5', '7'], { sin: ['6'], sinTab: ['8'] })], [correr(['4', '5', '6', '8'])], 'legajo');
  // El 8 hoy está en un solo archivo: eso es una diferencia (D-140), así que sigue marcado.
  assert('Brutos: con la clave del cliente en los dos lados, y sin dar por corregido al que falta en un archivo',
    claves(r.corregidos) === '4' && claves(r.siguen) === '5,8' && claves(r.nuevos) === '7' && claves(r.salieron) === '6', r);
  const volvio = compararCorridas([correr([])], [correr([], { sinTab: ['8'] })], 'legajo');
  assert('Brutos: el que faltaba en un archivo y hoy está en los dos y cierra, se corrigió', claves(volvio.corregidos) === '8', volvio);
  const sinDato = correr([], { sinTab: ['8'] });
  const vacio = correr([]);
  vacio.results.rows.filter(f => f.legajo === '8').forEach(f => { f.ctrlSalBase = null; f.ctrlACuFutAumen = null; });
  assert('… pero si hoy su importe vino vacío, no se dice corregido', claves(compararCorridas([vacio], [sinDato], 'legajo').salieron) === '8');
}

// ── Con qué corrida se compara ───────────────────────────────────────────────
{
  const run = (id, hora, extra = {}) => ({ id, period: '2026-11', createdAt: `2026-12-01T${hora}`, notes: '', ...extra });
  const actual = run(5, '15:00', { notes: 'Paquete Meta4: ENVIO_01 · empresa 02' });
  const lista = corridasAnteriores(actual, [actual, run(1, '10:00', { notes: 'Paquete Meta4 · empresa 02' }), run(2, '11:00', { notes: 'Paquete Meta4: ENVIO_00 · empresa 02' }),
    run(3, '12:00', { notes: 'Paquete Meta4 · empresa 03' }), run(4, '13:00', { period: '2026-10', notes: 'Paquete Meta4 · empresa 02' }), run(6, '16:00', { notes: 'Paquete Meta4 · empresa 02' })]);
  assert('mismo mes y misma empresa, anteriores, primero la más nueva', lista.map(r => r.id).join() === '2,1', lista);
  assert('una nota escrita a mano no es un corte de empresa', corteDeCorrida(run(1, '10:00', { notes: 'revisar · empresa 02' })) === '');
}

// ── La frase ─────────────────────────────────────────────────────────────────
{
  const f = (corregidos, siguen, nuevos, salieron = 0, sinComparar = [], huboCambio = corregidos + nuevos + salieron > 0) => fraseDeCambio({ huboCambio,
    ...Object.fromEntries(Object.entries({ corregidos, siguen, nuevos, salieron }).map(([k, n]) => [k, de(n)])), sinComparar }, UNIDAD);
  assert('los tres números', f(9, 4, 1) === 'Se corrigieron 9, siguen 4 y apareció 1 con una diferencia nueva. Quedan 5 para mirar.', f(9, 4, 1));
  assert('todo corregido', f(1, 0, 0) === 'Se corrigió 1. No queda ninguno marcado.');
  assert('nada cambió', f(0, 5, 0) === 'No cambió nada: siguen los mismos 5 para mirar.');
  assert('nada cambió, con controles sin comparar', f(0, 1, 0, 0, ['Control NR']) === 'En los controles que se pudieron comparar no cambió nada: sigue el mismo legajo para mirar.');
  assert('se corrigió en uno y sigue en otro: algo cambió', f(0, 1, 0, 0, [], true) === 'Sigue 1. Queda 1 para mirar.', f(0, 1, 0, 0, [], true));
  assert('lo que no se comprobó no se llama corregido', f(0, 0, 0, 2) === '2 ya no se marcan. No queda ninguno marcado.', f(0, 0, 0, 2));
  assert('si quedaron controles sin comparar, no habla por ellos', f(1, 0, 0, 0, ['Control NR']) === 'Se corrigió 1. En los controles que se pudieron comparar, no queda ninguno marcado.');
}
{
  const host = {};
  const cambio = { corregidos: [], siguen: [], nuevos: [], salieron: [{ key: '1' }], controles: [], sinComparar: [], nomina: null, huboCambio: true };
  renderDesdeLaAnterior(host, cambio, { unidad: UNIDAD, previa: { titulo: 'Corrida del 1', previaId: 1 }, actual: 'Ésta', onCaso: () => {} });
  assert('el que ya no se marca pudo salir porque el analista aceptó el aviso', host.innerHTML.includes('que hayas aceptado el aviso'));
}

console.log(`\n${ok} ok, ${fail} fallas`);
if (fail) process.exit(1);
