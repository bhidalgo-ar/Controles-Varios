// efectoDelMonto.test.js — Qué habría marcado la última corrida con otro monto (D-162)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/efectoDelMonto.test.js
// Datos 100% inventados.

import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {} };

const { efectoDelMonto, usaElMontoDelCliente, CUENTAN_AL_CORRER } = await import('./js/controls/efectoDelMonto.js');
const { efectoHtml } = await import('./js/ui/efectoDelMonto.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { runBrutos } = await import('./js/controls/brutos.js');
const { stampTolerance, withTolerance } = await import('./js/controls/tolerance.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

const mapping = {
  brutos: { legajoColumn: 'L', salBaseColumn: 'S', aCuFutAumenColumn: 'A' },
  tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabSalBaseColumn: 'S', tabACuFutAumenColumn: 'A' },
};
const difs = { 1: 0, 2: 0.5, 3: 45000, 4: 45000, 5: 45000, 6: -200000 };
const tab = Object.keys(difs).map(L => ({ L, N: 'ALBELLA GUSTAVO', S: 1000000, A: 0 }));
const rep = Object.entries(difs).map(([L, d]) => ({ L, S: 1000000 + d, A: 0 }));
const correr = (tol) => stampTolerance(withTolerance(tol, () => runBrutos(rep, tab, mapping)), tol);
const filas = (tol) => [{ controlId: 'brutos', results: correr(tol) }];

{
  const r = filas(0.01), copia = JSON.stringify(r);
  const e = efectoDelMonto(r, 50000);
  assert('cuenta lo que marcó y lo que habría marcado', e.controles[0].antes === 5 && e.controles[0].despues === 1, e);
  assert('dice cuáles dejaría de marcar', e.callados.map(c => c.key).sort().join() === '2,3,4,5', e.callados);
  assert('tres con la misma diferencia no son redondeo', e.repetida?.n === 3 && Math.abs(e.repetida.dif) === 45000, e.repetida);
  assert('no toca los resultados guardados', JSON.stringify(r) === copia);
  assert('lo mismo que si se hubiera corrido con ese monto', efectoDelMonto(filas(50000), 50000).controles[0].antes === e.controles[0].despues);
  const baja = efectoDelMonto(filas(50000), 0.01);
  assert('bajar el monto muestra los que aparecerían', baja.controles[0].antes === 1 && baja.controles[0].despues === 5 && !baja.callados.length, baja);
  assert('los centavos que se repiten no se avisan', efectoDelMonto(r, 1).repetida === null);
}
{
  const aviso = efectoHtml({ run: { period: '2026-11' }, filas: filas(0.01) }, '50.000');
  assert('el texto avisa la diferencia repetida y que no se modifica nada', /Noviembre 2026/.test(aviso) && /<b>1 legajo<\/b>, y marcó 5/.test(aviso) && /Ojo: 3 de los que dejarías de ver/.test(aviso) && /no se modifica/.test(aviso), aviso);
  const igual = efectoHtml({ run: { period: '2026-11' }, filas: filas(0.01) }, '0,20');
  assert('si no cambia nada, lo dice', /habría marcado lo mismo/.test(igual) && /no ahorra trabajo/.test(igual), igual);
  assert('con el mismo monto no dice que subirlo no ahorra', !/no ahorra trabajo/.test(efectoHtml({ run: { period: '2026-11' }, filas: filas(0.01) }, '0,01')));
  const mitad = efectoHtml({ run: { period: '2026-11' }, filas: filas(100) }, '50');
  assert('al bajarlo sin que aparezca nada, no habla de subirlo', /marcado lo mismo/.test(mitad) && /no aparece ninguna diferencia más/.test(mitad) && !/subir el monto/.test(mitad), mitad);
  assert('sin corrida, lo dice', /Todavía no hay una corrida guardada/.test(efectoHtml(null, 1)));
  const solo = efectoHtml({ run: { period: '2026-11' }, filas: [{ controlId: 'novedades_liquidacion', results: { filas: [] } }] }, 100);
  assert('un resultado viejo que no se puede leer se nombra y no rompe', efectoDelMonto([{ controlId: 'brutos', results: {} }], 5).sinContar.length === 1);
  assert('el que decide al correr se nombra y no se cuenta', /Novedades vs Liquidación: para verlo con otro monto hay que volver a ejecutarlo/.test(solo) && !/habría marcado/.test(solo), solo);
}
{
  // Si un control decide «es diferencia» adentro de su run() y su conteo sale de ahí, volver a medir lo guardado da mal y sin
  // avisar. Estos se leyeron: lo que guardan al correr va sólo a los textos, y `unitsWithDiff` se cuenta de nuevo sobre las filas.
  const LEIDOS = ['brutos', 'gs_pers', 'nr', 'rend_vs_tabu', 'rend_vs_asiento', 'rend_x_ee'];
  const alCorrer = Object.values(CONTROL_REGISTRY).filter(usaElMontoDelCliente)
    .filter(c => /\b(isDiff|isDif|hasDiff|currentTolerance|diffStats)\(/.test(c.run.toString())).map(c => c.id);
  assert('un control nuevo que decide al correr hay que leerlo y anotarlo', alCorrer.every(id => CUENTAN_AL_CORRER.has(id) || LEIDOS.includes(id)), alCorrer);
  const { runRendVsTabu } = await import('./js/controls/rendVsTabu.js');
  const m = { rend: { ccCodeColumn: 'CC', ccNameColumn: 'N', precioColumn: 'P' }, tab: { idCCColumn: 'CC', ccColumn: 'N' }, conceptGrouping: { precio: [{ code: '1003', sign: 1 }], estimulo: [], cargas: [], provMes: [], provCcss: [] } };
  const rend = (tol) => stampTolerance(withTolerance(tol, () => runRendVsTabu([{ CC: '1', N: 'Prensa', P: 1500 }, { CC: '2', N: 'Socios', P: 1005 }], [{ CC: '1', N: 'Prensa', '1003-SUELDO': 1000 }, { CC: '2', N: 'Socios', '1003-SUELDO': 1000 }], m)), tol);
  const r = efectoDelMonto([{ controlId: 'rend_vs_tabu', results: rend(0.01) }], 100).controles[0];
  assert('Rendimiento vs Tabulado: medir lo guardado da lo mismo que volver a correr', r.antes === 2 && r.despues === 1 && r.unit === 'cc'
    && efectoDelMonto([{ controlId: 'rend_vs_tabu', results: rend(100) }], 0.01).controles[0].despues === 2, r);
  assert('un reporte o uno con margen propio no se mide con este monto',
    ['brutos_reporte', 'control_netos', 'm4p_netos', 'conta_desglosada'].every(id => !usaElMontoDelCliente(CONTROL_REGISTRY[id])) && usaElMontoDelCliente(CONTROL_REGISTRY.brutos));
}

console.log(`\n${ok} ✓ · ${fail} ✗`);
if (fail) process.exit(1);
