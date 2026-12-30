// heroUnitNaming.test.js — Arriba de los resultados se nombra la unidad que realmente midió la corrida, y nunca se suman dos.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/heroUnitNaming.test.js
//
// Datos 100% inventados.
//
// Lo que fija, en orden de qué cuesta más caro si se rompe:
//   1. Con diferencias, el veredicto nunca es «Listo para liberar».
//   2. Un control por centro de costo no habla de legajos.
//   3. Legajos y centros de costo no se suman: manda legajo y los demás se leen en su línea.
//   4. Dos controles sobre los mismos empleados no los cuentan dos veces.
//   5. Una unidad nueva sin etiqueta sale con su nombre, no como «legajos».

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { veredictoDe } = await import('./js/ui/veredicto.js');
const { UNIT_NAMES, fmtUnitCount } = await import('./js/ui/unidades.js');
const { RUN_UNITS }  = await import('./js/ui/controlsWizard.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

/** Un item de controlSummaries como lo arma la pantalla de resultados. */
function mkCtrl(controlId, label, unit, unitsTotal, unitsWithDiff, tier, extra = {}) {
  return {
    row:  { controlId },
    ctrl: { label },
    tier,
    summary: {
      unit, unitsTotal, unitsWithDiff,
      status: tier === 'ok' ? 'ok' : tier,
      diffTotalAmount: 0,
      worstCase: null,
      contextNote: null,
      headline: null,
      ...extra,
    },
  };
}

const v = (...controles) => veredictoDe(controles, []);
const cc = (n, dif, tier) => mkCtrl('rendVsTabu', 'Rendimiento vs Tabulado', 'cc', n, dif, tier);
const brutos = (n, dif, tier) => mkCtrl('brutos', 'Brutos', 'legajo', n, dif, tier);

// ── 1. La palabra ────────────────────────────────────────────────────────────
assert('en rojo no se libera', v(brutos(100, 9, 'error'), cc(24, 0, 'ok')).palabra === 'No liberar');
assert('en amarillo, con reparos', v(brutos(100, 1, 'warn')).palabra === 'Liberar con reparos');
assert('una corrida por centro de costo con diferencias no dice que está lista', v(cc(24, 3, 'warn')).palabra === 'Liberar con reparos');
assert('todo en verde, lista', v(brutos(100, 0, 'ok'), cc(24, 0, 'ok')).palabra === 'Listo para liberar');
{
  const reportes = v(mkCtrl('brutosReporte', 'Brutos — Generar Reporte', null, null, null, 'info'));
  assert('sólo reportes: lo dice, sin inventar a quién se controló', reportes.palabra === 'Sin controles de verificación' && reportes.gente === '');
}

// ── 2. La unidad ─────────────────────────────────────────────────────────────
assert('sin diferencias: centros de costo, no legajos', v(cc(24, 0, 'ok')).gente === '24 centros de costo sin diferencias');
assert('con diferencias: cuántos de cuántos', v(cc(24, 3, 'warn')).gente === '3 de 24 centros de costo con diferencia');
assert('uno solo, en singular', v(cc(1, 0, 'ok')).gente === '1 centro de costo sin diferencias' && v(brutos(1, 0, 'ok')).gente === '1 legajo sin diferencias');
assert('nadie para controlar: no hay a quién contar', v(brutos(0, 0, 'warn')).gente === '');
assert('amarillo sin nadie marcado (algo quedó sin comparar): no afirma que dio bien', v(brutos(12, 0, 'warn')).gente === '12 legajos');

// ── 3. Dos unidades no se suman ──────────────────────────────────────────────
assert('legajos y centros de costo: mide legajos', v(brutos(100, 1, 'warn'), cc(24, 3, 'warn')).gente === '1 de 100 legajos con diferencia');
assert('sin diferencias tampoco se suman', v(brutos(100, 0, 'ok'), cc(24, 0, 'ok')).gente === '100 legajos sin diferencias');

// ── 4. Los mismos empleados en varios controles ──────────────────────────────
assert('dos controles sobre 4 empleados son 4, no 8', v(brutos(4, 0, 'ok'), brutos(4, 0, 'ok')).gente === '4 legajos sin diferencias');
assert('tres controles, uno con menos: el mayor, no la suma', v(brutos(100, 0, 'ok'), brutos(40, 0, 'ok'), brutos(100, 0, 'ok')).gente === '100 legajos sin diferencias');

// ── 5. Los nombres ───────────────────────────────────────────────────────────
assert('una unidad sin etiqueta usa su propio nombre', fmtUnitCount(7, 'sucursal') === '7 sucursals');
assert('y entra escapada al HTML', fmtUnitCount(3, '<img src=x>') === '3 &lt;img src=x&gt;s');

// ── Las dos tablas de nombres de unidad cubren lo mismo ─────────────────────
// `UNIT_NAMES` (pantalla de resultados) y `RUN_UNITS` (tarjeta del Paso 3, la
// última pantalla antes de ver los resultados) nombran la MISMA cosa en dos
// lugares. Cuando una se queda atrás, esa pantalla llama "unidades" a la unidad
// del control: le pasó a `cuenta` —el asiento de FINADIET y la Contabilidad
// Desglosada— que mostraba "273 unidades cruzados".
{
  const enResultados = Object.keys(UNIT_NAMES).sort();
  const enLaCorrida  = Object.keys(RUN_UNITS).sort();
  assert(`las dos tablas de unidades declaran las mismas (${enResultados.join(', ')})`,
    enResultados.join(',') === enLaCorrida.join(','));
  for (const unit of enResultados) {
    assert(`${unit}: las dos tablas concuerdan en género`,
      UNIT_NAMES[unit].fem === RUN_UNITS[unit].fem);
    assert(`${unit}: las dos tablas usan el mismo plural`,
      UNIT_NAMES[unit].many === RUN_UNITS[unit].many);
  }
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
