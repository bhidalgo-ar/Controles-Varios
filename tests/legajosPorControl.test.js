// legajosPorControl.test.js — Los grupos por estado y el cruce de legajos entre controles (D-135).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/legajosPorControl.test.js

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { matrizDeLegajos } = await import('./js/ui/legajosPorControl.js');
const { estadoDe } = await import('./js/ui/controlsResults.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

const ctrl = (id, claves, extra = {}) => ({
  row: { controlId: id }, ctrl: { label: `Control ${id}` }, tier: claves?.length ? 'error' : 'ok',
  summary: { unit: 'legajo', unitsTotal: 50, unitsWithDiff: claves?.length ?? 0,
    resumen: claves ? { unitKeys: claves.map(([key, amount, label]) => ({ key, amount, label })) } : null },
  ...extra,
});

// ── Los grupos ───────────────────────────────────────────────────────────────
{
  const e = (tier, unitsWithDiff) => estadoDe({ tier, summary: { unitsWithDiff } });
  assert('rojo o amarillo con alguien marcado: con diferencias', e('error', 3) === 'diferencias' && e('warn', 1) === 'diferencias');
  assert('rojo sin nadie marcado: no pudo correr, va con los sin controlar', e('error', 0) === 'sincontrolar' && e('error', null) === 'sincontrolar');
  assert('amarillo sin diferencias: a la vista, no se pliega con lo que cerró', e('warn', 0) === 'diferencias');
  assert('sin controlar, verde y sin cruce, cada uno en el suyo', e('unchecked', 0) === 'sincontrolar' && e('ok', 0) === 'cerro' && e('info', null) === 'nocompara');
}

// ── El cruce ─────────────────────────────────────────────────────────────────
{
  const m = matrizDeLegajos([
    ctrl('a', [['7', 100, 'SILVA'], ['9', -50]]), ctrl('b', [['7', null], ['10', 900]]), ctrl('c', []),
  ], 'legajo');
  assert('cada legajo una sola vez, primero el que sale en más controles', m.filas.map(f => f.key).join() === '7,10,9', m.filas.map(f => f.key));
  assert('cuántos se repiten', m.repetidos === 1);
  assert('un control que no marcó a nadie no tiene columna y se cuenta aparte', m.controles.length === 2 && m.otros === 1);
  assert('sin importe es null, no cero', m.filas[0].marcas.get('b') === null && m.filas[0].marcas.get('a') === 100);
  assert('el nombre sale del control que lo trae', m.filas[0].label === 'SILVA');
}
assert('con un solo control que marca no hay cruce', matrizDeLegajos([ctrl('a', [['7', 1]]), ctrl('b', [])], 'legajo') === null);
{
  const sin = ctrl('b', [['8', 1]]); sin.summary.resumen = null;
  const m = matrizDeLegajos([ctrl('a', [['7', 1]]), sin, ctrl('c', [['7', 1]])], 'legajo');
  assert('un control que no dice a quién marcó se nombra, no desaparece', m.sinClaves.join() === 'Control b' && m.controles.length === 2);
}
{
  const cc = ctrl('b', [['7', 1]]); cc.summary.unit = 'cc';
  assert('no se mezcla un legajo con un centro de costo', matrizDeLegajos([ctrl('a', [['7', 1]]), cc], 'legajo') === null);
  const nc = ctrl('b', [['7', 1]], { tier: 'unchecked' });
  assert('un control sin controlar no entra al cruce', matrizDeLegajos([ctrl('a', [['7', 1]]), nc], 'legajo') === null);
}

console.log(`\n${ok} ok, ${fail} fallas`);
if (fail) process.exit(1);
