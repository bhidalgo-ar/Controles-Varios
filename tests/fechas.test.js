// fechas.test.js — Las fechas se escriben de una sola forma en toda la app (D-216)
// Corre con: node --input-type=module < tests/fechas.test.js
process.env.TZ = 'America/Argentina/Buenos_Aires';

import assert from 'node:assert/strict';

const { fechaCorta, fechaYHora } = await import('./js/utils/dates.js');

assert.equal(fechaCorta('2026-12-27T11:46:00Z'), '27/12/2026');
assert.equal(fechaCorta('2026-12-01'), '01/12/2026', 'un día sin hora no se corre al anterior');
assert.equal(fechaYHora('2026-12-27T11:46:00Z'), '27/12/2026, 08:46');
for (const f of [fechaCorta, fechaYHora]) {
  assert.equal(f(null), '', 'sin fecha no es 1970');
  assert.equal(f('S/D'), 'S/D');
}
console.log('fechas: ok');
