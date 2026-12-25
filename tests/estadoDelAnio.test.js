// estadoDelAnio.test.js — El año de un cliente, controles en renglones y meses en columnas (D-166)
import assert from 'node:assert/strict';
globalThis.document = { addEventListener: () => {} };
const { celda, deUnVistazo, mesesDelAnio, renglones, tuvoDiferencias } = await import('./js/controls/estadoDelAnio.js');

let ok = 0;
const test = (nombre, fn) => { fn(); ok++; console.log(`✓ ${nombre}`); };
const e = (tier, n = 0, extra = {}) => ({ run: { id: 1 }, tier, summary: { unitsWithDiff: n }, ...extra });
const anio = (o) => new Map(Object.entries(o).map(([m, c]) => [m, new Map(Object.entries(c))]));
const M = mesesDelAnio('2026');

test('doce meses, de enero a diciembre', () => assert.deepEqual([M.length, M[0], M[11]], [12, '2026-01', '2026-12']));
test('entran sólo los controles que se corrieron alguna vez; los demás se dicen aparte', () => {
  const r = renglones([{ id: 'brutos' }, { id: 'nr' }, { id: 'm4p_netos', paquete: true }], new Set(['nr', 'm4p_netos']));
  assert.deepEqual(r.grupos.map(([g, l]) => [g, l.map(c => c.id)]), [['Sueldos y conceptos', ['nr']], ['Controles del paquete', ['m4p_netos']]]);
  assert.deepEqual(r.sinCorrer.map(c => c.id), ['brutos']);
});
test('la celda dice lo que pasó, con el número de los que no cerraron', () => {
  assert.equal(celda(undefined).dice, 'sin correr');
  assert.deepEqual(celda(e('ok')), { clase: 'ok', texto: '', dice: 'sin diferencias' });
  assert.deepEqual(celda(e('error', 23)), { clase: 'error', texto: '23', dice: '23 con diferencia' });
  assert.deepEqual(celda(e('warn', 1)), { clase: 'warn', texto: '1', dice: '1 con diferencia, dentro del umbral' });
  assert.deepEqual(celda({ ...e('warn'), summary: { unitsWithDiff: 5, semaforoCeiling: 'warn' } }), { clase: 'warn', texto: '5', dice: '5 con avisos' });
  assert.equal(celda(e('warn', 0)).dice, 'no se pudo comparar todo');
  assert.equal(celda(e('error', 0)).dice, 'no pasó el control');
  assert.equal(celda(e('unchecked')).clase, 'unchecked');
  assert.equal(celda(e('info')).clase, 'neutral');
});
test('un borrador no muestra color ni número: todavía no cerró nadie ese mes', () => {
  assert.deepEqual([celda(e('error', 5, { borrador: true })).clase, celda(e('error', 5, { borrador: true })).texto], ['borrador', '']);
  assert.equal(tuvoDiferencias('nr', M, anio({ '2026-03': { nr: e('error', 5, { borrador: true }) } })), false);
});
test('«tuvo diferencias» no cuenta al que sólo no pudo comparar todo', () => {
  const a = anio({ '2026-03': { nr: e('warn', 0), brutos: e('warn', 2) }, '2025-12': { nr: e('error', 4) } });
  assert.equal(tuvoDiferencias('nr', M, a), false);
  assert.equal(tuvoDiferencias('brutos', M, a), true);
});
test('de un vistazo: el último mes con corridas y el peor del año', () => {
  const a = anio({ '2026-07': { a: e('error', 8), b: e('error', 2) }, '2026-11': { a: e('ok'), b: e('error', 1), c: e('unchecked') }, '2026-12': { a: e('ok', 0, { borrador: true }) } });
  assert.deepEqual(deUnVistazo(M, a), { ultimo: { mes: '2026-11', con: 1, sin: 1, total: 3 }, peor: { mes: '2026-07', con: 2, sin: 0, total: 2 } });
  assert.equal(deUnVistazo(M, anio({})), null);
  assert.deepEqual(deUnVistazo(M, anio({ '2026-11': { r: e('info') } })), { soloReportes: true }, 'un reporte revisado no es «ninguna corrida revisada»');
  assert.equal(deUnVistazo(M, anio({ '2026-11': { r: e('info', 0, { borrador: true }) } })), null);
  assert.equal(deUnVistazo(M, anio({ '2026-07': { a: e('error', 1) }, '2026-08': { a: e('error', 9) } })).peor, null, 'empatados en cantidad de controles: no hay un peor');
});
console.log(`${ok} ok`);
