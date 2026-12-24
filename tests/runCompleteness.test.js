// runCompleteness.test.js — Ningún resultado viejo, parcial o ilegible se lee como el actual.
//
//   1. `safeSummarize`: un control que se cortó, o un resultado que ya no se puede leer, queda «Sin controlar».
//   2. `missingControls`: qué controles elegidos no tienen resultado guardado.
//   3. `latestResultByControl`: el resultado que vale de cada control entre varias corridas.
//   4. El inicio, con la base real (en memoria): el color del mes y qué corrida abre «Resultados».
//   5. Las columnas del checklist.
//   6. El veredicto de una corrida a la que le faltan controles, y el estado que sale en el export.
//
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/runCompleteness.test.js
// Datos 100% inventados.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { safeSummarize, safeRenderResults } = await import('./js/controls/safeSummarize.js');
const { missingControls, withMissingControls, latestResultByControl } = await import('./js/controls/runCompleteness.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { runBrutos } = await import('./js/controls/brutos.js');
const db = await import('./js/db.js');
const { buildClientRowData } = await import('./js/ui/clientsList.js');
const { checklistControls } = await import('./js/ui/checklistView.js');
const { buildHeroHtml } = await import('./js/ui/controlsResults.js');
const { buildRunExportItems } = await import('./js/ui/runExport.js');

let ok = 0, fail = 0;
function assert(desc, val, extra) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, extra !== undefined ? JSON.stringify(extra) : ''); fail++; }
}

// ── 1. Resumir y dibujar a prueba de roturas ─────────────────────────────────
const BRUTOS = CONTROL_REGISTRY.brutos;
const nuncaLlamar = { label: 'Control X', summarize: () => { throw new Error('no se llama'); }, renderResults: () => { throw new Error('no se llama'); } };
{
  const s = safeSummarize(nuncaLlamar, { error: 'Se cortó leyendo el reporte', roto: true });
  assert('un control que se cortó queda sin controlar, sin llamar a su summarize', semaforoTierOf(s) === 'unchecked' && s.broken === true, s);
  assert('dice qué control es, qué pasó y que hay que volver a correrlo',
    s.headline === 'Control X: Se cortó leyendo el reporte. Volvé a correr este control.', s.headline);
  assert('si el mensaje ya pide volver a correrlo, no lo repite',
    safeSummarize(nuncaLlamar, { error: 'Se cortó. Volvé a correrlo.', roto: true }).headline === 'Control X: Se cortó. Volvé a correrlo.');

  let noTira = true;
  const mal = [];
  for (const ctrl of Object.values(CONTROL_REGISTRY)) {
    for (const viejo of [{}, null, { rows: null }]) {
      try { if (semaforoTierOf(safeSummarize(ctrl, viejo)) === 'ok') mal.push(ctrl.id); }
      catch { noTira = false; mal.push(ctrl.id); }
    }
  }
  assert('ningún control del registry tira la pantalla ni sale en verde con un resultado ilegible', noTira && mal.length === 0, mal);

  const cont = { innerHTML: '' };
  assert('el detalle que no se puede dibujar deja el aviso con el nombre',
    safeRenderResults(BRUTOS, {}, cont) === false && cont.innerHTML.includes(BRUTOS.label) && /Volvé a correr/.test(cont.innerHTML), cont.innerHTML);
  safeRenderResults(nuncaLlamar, { error: '<img src=x>', roto: true }, cont);
  assert('y escapa el texto del error', !cont.innerHTML.includes('<img'), cont.innerHTML);
}

// ── 2. Qué falta en una corrida ──────────────────────────────────────────────
assert('faltan los elegidos sin resultado', missingControls({ selectedControls: ['brutos', 'nr', 'gs_pers'] }, [{ controlId: 'nr' }]).join() === 'brutos,gs_pers');
assert('una corrida vieja que no dice qué se eligió no inventa faltantes', missingControls({}, [{ controlId: 'nr' }]).length === 0);

// ── 3. El resultado que vale de cada control ─────────────────────────────────
const TIERS = {
  rojo:     { status: 'warning', unit: 'legajo', unitsTotal: 10, unitsWithDiff: 5 },
  verde:    { status: 'success', unit: 'legajo', unitsTotal: 10, unitsWithDiff: 0 },
  amarillo: { status: 'warning', unit: 'legajo', unitsTotal: 100, unitsWithDiff: 1 },
};
const registry = {
  a: { id: 'a', label: 'A', summarize: r => TIERS[r.t] },
  b: { id: 'b', label: 'B', summarize: r => TIERS[r.t] },
};
const corrida = (id, resultados, extra = {}) => ({
  run: { id, createdAt: `2026-12-${String(id).padStart(2, '0')}T10:00:00Z`, selectedControls: Object.keys(resultados), ...extra },
  rows: Object.entries(resultados).filter(([, t]) => t).map(([controlId, t]) => ({ controlId, results: t === 'roto' ? { roto: true, error: 'x' } : { t } })),
});
const vale = (runs, opts) => Object.fromEntries([...latestResultByControl(runs, { registry, thresholdPct: 2, ...opts })].map(([k, v]) => [k, `${v.tier}@${v.run.id}`]));

const eq = (desc, got, want) => assert(desc, JSON.stringify(got) === JSON.stringify(want), got);
eq('otra corrida de otro control no tapa el rojo', vale([corrida(1, { a: 'rojo' }), corrida(2, { b: 'verde' })]), { b: 'ok@2', a: 'error@1' });
eq('del mismo control vale la última', vale([corrida(1, { a: 'rojo' }), corrida(2, { a: 'verde' })]), { a: 'ok@2' });
eq('una corrida cancelada no cuenta', vale([corrida(1, { a: 'rojo' }), corrida(2, { a: null, b: null })]), { a: 'error@1' });
eq('un rojo nuevo en borrador no queda tapado por el verde definitivo', vale([corrida(1, { a: 'verde' }, { isDefinitive: true }), corrida(2, { a: 'rojo' })]), { a: 'error@2' });
eq('un borrador verde no tapa el rojo definitivo', vale([corrida(1, { a: 'rojo' }, { isDefinitive: true }), corrida(2, { a: 'verde' })]), { a: 'error@1' });
eq('marcado el nuevo, el rojo anterior ya no cuenta', vale([corrida(1, { a: 'rojo' }, { isDefinitive: true }), corrida(2, { a: 'verde' }, { isDefinitive: true }), corrida(3, { a: 'verde' })]), { a: 'ok@3' });
eq('un rojo que quedó en borrador sí se reemplaza', vale([corrida(1, { a: 'rojo' }), corrida(2, { a: 'verde' })]), { a: 'ok@2' });
eq('para la evolución gana el definitivo', vale([corrida(1, { a: 'verde' }, { isDefinitive: true }), corrida(2, { a: 'rojo' })], { preferDefinitive: true }), { a: 'ok@1' });
eq('uno que se cortó no tapa el rojo anterior', vale([corrida(1, { a: 'rojo' }), corrida(2, { a: 'roto' })]), { a: 'error@1' });
eq('pero sí reemplaza un verde anterior', vale([corrida(1, { a: 'verde' }), corrida(2, { a: 'roto' })]), { a: 'unchecked@2' });
eq('y no revive un rojo que un verde ya había superado', vale([corrida(1, { a: 'rojo' }), corrida(2, { a: 'verde' }), corrida(3, { a: 'roto' })]), { a: 'unchecked@3' });
eq('un elegido sin resultado sale sin controlar', vale([corrida(1, { a: 'verde', b: null })]), { a: 'ok@1', b: 'unchecked@1' });

// ── 4. El inicio ─────────────────────────────────────────────────────────────
const rep = (dif) => [{ L: '1', S: 1000 + dif, A: 0 }, { L: '2', S: 2000, A: 0 }];
const tab = [{ L: '1', N: 'SANGUINETTI JAVIER', S: 1000, A: 0 }, { L: '2', N: 'ALBELLA GUSTAVO', S: 2000, A: 0 }];
const mapping = {
  brutos: { legajoColumn: 'L', salBaseColumn: 'S', aCuFutAumenColumn: 'A' },
  tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabSalBaseColumn: 'S', tabACuFutAumenColumn: 'A' },
};
const brutosRes = (dif) => runBrutos(rep(dif), tab, mapping);
assert('[ancla] el Brutos de prueba da rojo con diferencia y verde sin ella',
  semaforoTierOf(safeSummarize(BRUTOS, brutosRes(500)), 2) === 'error' && semaforoTierOf(safeSummarize(BRUTOS, brutosRes(0)), 2) === 'ok',
  [safeSummarize(BRUTOS, brutosRes(500)), safeSummarize(BRUTOS, brutosRes(0))]);

// Un segundo control que cierra: Vacaciones del paquete, con la forma mínima que guarda.
const vacVerde = { controlId: 'm4p_vacaciones', filas: [], notas: [], conteos: { evaluados: 2, alertas: 0 } };
assert('[ancla] y el segundo control da verde', semaforoTierOf(safeSummarize(CONTROL_REGISTRY.m4p_vacaciones, vacVerde), 2) === 'ok');

await db.createClient('Banfield', '', { code: 'BANFIELD', sourceSystem: 'meta4' });
const cliente = await db.getClientByCode('BANFIELD');
let reloj = 0;
async function guardar(period, resultados, elegidos = Object.keys(resultados)) {
  const id = await db.createControlRun('BANFIELD', period, elegidos);
  await db.updateControlRun(id, { createdAt: `2026-12-01T10:${String(reloj++).padStart(2, '0')}:00.000Z` });
  for (const [controlId, r] of Object.entries(resultados)) await db.saveControlRunResults(id, controlId, r);
  return id;
}
const fila = (period) => buildClientRowData(cliente, period, 2);

const idRojo = await guardar('2026-12', { brutos: brutosRes(500) });
await guardar('2026-12', { m4p_vacaciones: vacVerde });
let f = await fila('2026-12');
assert('Brutos en rojo y después otro control en verde: el mes sigue en rojo', f.status.tier === 'error' && f.status.label === '1 control con diferencias', f);
assert('y «Resultados» abre la corrida que explica ese rojo', f.resultsRun.id === idRojo, f.resultsRun);

await guardar('2026-12', {}, ['brutos']);
f = await fila('2026-12');
assert('una corrida cancelada después no lo pasa a gris', f.status.tier === 'error' && f.resultsRun.id === idRojo, f.status);

f = await fila('2026-11');
assert('un mes sin corridas no abre la de otro mes', f.resultsRun === null && f.status.label === 'Sin correr este mes', f);

await guardar('2026-10', { m4p_vacaciones: vacVerde }, ['m4p_vacaciones', 'brutos']);
f = await fila('2026-10');
assert('con un elegido sin resultado el mes no dice «Sin diferencias»', f.status.tier === 'unchecked' && f.status.label === '1 control sin controlar', f.status);

const idVacia = await guardar('2026-09', {}, ['brutos']);
f = await fila('2026-09');
assert('si lo único que hay es una corrida cancelada, lo dice y la deja abrir', f.status.label === 'Corrida sin resultados' && f.resultsRun.id === idVacia, f);

await guardar('2026-08', { m4p_vacaciones: vacVerde, brutos: {} });
f = await fila('2026-08');
assert('un resultado ilegible no rompe el inicio ni deja el mes en verde', f.status.tier === 'unchecked', f.status);

// ── 5. Las columnas del checklist ────────────────────────────────────────────
const cols = (client, ran) => checklistControls(client, new Map(), ran).map(c => c.id);
const todos = Object.values(CONTROL_REGISTRY);
const sinColumna = todos.filter(c => c.group?.primary && !c.hidden).filter(c => {
  const m = c.scopeMeta || {};
  const cli = { code: m.clients?.[0], sourceSystem: m.sourceSystems?.[0], ccts: m.ccts };
  return !cols(cli).includes(c.id) && (!c.appliesWhen || c.appliesWhen(cli));
}).map(c => c.id);
assert('todo control principal tiene columna para un cliente de su alcance, sea o no del modo «Controlar»', sinColumna.length === 0, sinColumna);
assert('la variante secundaria sólo tiene columna si se corrió',
  !cols({ code: 'MARVAL', sourceSystem: 'meta4' }).includes('brutos_reporte')
  && cols({ code: 'MARVAL', sourceSystem: 'meta4' }, new Set(['brutos_reporte'])).includes('brutos_reporte'));

// ── 6. El veredicto y el export ──────────────────────────────────────────────
{
  const run = { selectedControls: ['m4p_vacaciones', 'brutos', 'gs_pers'] };
  const summaries = withMissingControls(run, [{ controlId: 'm4p_vacaciones', results: vacVerde }]).map(row => {
    const ctrl = CONTROL_REGISTRY[row.controlId];
    const summary = safeSummarize(ctrl, row.results);
    return { row, ctrl, summary, tier: semaforoTierOf(summary, 2) };
  });
  const hero = buildHeroHtml(summaries, [], 2);
  assert('con controles sin resultado el veredicto no es «Listo para liberar»', !hero.html.includes('Listo para liberar') && hero.html.includes('Falta controlar') && hero.overallTier === 'warn');
  assert('ni los cuenta como ejecutados', hero.html.includes('1 de 3 controles ejecutados'));
  assert('y nombra a los que faltan', hero.html.includes(CONTROL_REGISTRY.brutos.label) && hero.html.includes(CONTROL_REGISTRY.gs_pers.label));
}
{
  // El JSON baja como archivo: se intercepta el Blob para leer lo que dice.
  let escrito = null;
  globalThis.Blob = class { constructor(parts) { escrito = parts.join(''); } };
  globalThis.URL.createObjectURL = () => 'blob:x';
  globalThis.URL.revokeObjectURL = () => {};
  globalThis.document.createElement = () => ({ click() {}, remove() {}, style: {} });
  globalThis.document.body = { appendChild() {}, removeChild() {} };
  let definitiva = false;
  const items = buildRunExportItems({ clienteCode: 'X', period: '2026-12', controles: [], get estadoLabel() { return definitiva ? 'Definitivo' : 'Borrador'; } });
  definitiva = true;
  await items.find(i => i.key === 'json').action();
  assert('el export dice el estado del momento en que se exporta, no el de cuando se abrió la pantalla', JSON.parse(escrito).corrida.estado === 'Definitivo', escrito);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
