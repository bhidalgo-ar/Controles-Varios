// historiaNeto.test.js — El neto de los últimos seis meses al lado del importe (D-216)
// Corre con: node --input-type=module < tests/historiaNeto.test.js

import assert from 'node:assert/strict';

const { ultimosMeses, lectorDeNetos, historiaNetoHtml } = await import('./js/ui/historiaNeto.js');

let ok = 0;
const caso = (nombre, fn) => { fn(); ok++; console.log(`✓ ${nombre}`); };
const corrida = (period, neto, empresa = '01') => ({ period, results: { rows: [{ empresa, legajo: '1', netoLiquidado: neto }] } });
const fila = { empresa: '01', legajo: '1', netoLiquidado: 900 };

caso('son seis meses seguidos, también cuando cruzan de año', () => {
  assert.deepEqual(ultimosMeses('2026-02'), ['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02']);
  assert.deepEqual(ultimosMeses(null), []);
});

caso('un mes sin corrida deja su lugar vacío, no un cero', () => {
  const netos = lectorDeNetos([corrida('2026-10', 700), corrida('2026-11', 800)], '2026-12')(fila);
  assert.deepEqual(netos, [null, null, null, 700, 800, 900]);
  const html = historiaNetoHtml(netos, '2026-12');
  assert.equal(html.match(/<rect/g).length, 3);
  assert.ok(html.includes('julio sin dato'));
  assert.ok(html.includes('Neto, julio a diciembre'));
});

caso('el mismo número de legajo en otra empresa es otra persona', () => {
  assert.deepEqual(lectorDeNetos([corrida('2026-11', 800, '03')], '2026-12')(fila), [null, null, null, null, null, 900]);
});

caso('sin ningún mes anterior no se muestra nada', () => {
  assert.equal(historiaNetoHtml(lectorDeNetos([], '2026-12')(fila), '2026-12'), '');
  assert.equal(historiaNetoHtml(lectorDeNetos(undefined, null)(fila), null), '');
});

caso('una corrida vieja o rota no rompe la ficha', () => {
  assert.equal(lectorDeNetos([{ period: '2026-11', results: { error: 'x' } }, { period: '2026-10' }], '2026-12')(fila)[4], null);
});

caso('la barra del mes va en rojo sólo si hay diferencia', () => {
  const netos = [null, null, null, 700, 800, 900];
  assert.ok(historiaNetoHtml(netos, '2026-12', { conDiferencia: true }).includes('con-dif'));
  assert.ok(!historiaNetoHtml(netos, '2026-12').includes('con-dif'));
});

console.log(`${ok} ok, 0 falla(s)`);
