// legajosPorControl.test.js — Los grupos por estado y el cruce de legajos entre controles (D-135).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/legajosPorControl.test.js

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { matrizDeLegajos, motivoDe, renderLegajosPorControl } = await import('./js/ui/legajosPorControl.js');
const { estadoDe, loQueSeBusca, quedoSinArchivo } = await import('./js/ui/controlsResults.js');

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
  assert('rojo sin nadie marcado: corrió y encontró algo que no es de un legajo, no es "sin controlar"',
    e('error', 0) === 'diferencias' && e('error', null) === 'diferencias');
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

// ── Un centro de costo con tilde, y un legajo con su empresa ─────────────────
{
  const motivos = { motivos: [{ titulo: 'El mismo porcentaje', unidades: 2, casos: [
    { key: '1|Administración', id: '1', nombre: 'Administración' }, { key: '0012|', id: '0012', nombre: '' }] }] };
  const c = { summary: { unit: 'cc' }, motivos };
  assert('el motivo de un centro se encuentra aunque la matriz lo tenga sin tilde', motivoDe(c, 'administracion')?.titulo === 'El mismo porcentaje');
  assert('… o por su código, si no tiene nombre', motivoDe(c, '12')?.otros === 1);
  assert('un legajo no se empareja por el nombre', motivoDe({ ...c, summary: { unit: 'legajo' } }, 'administracion') === null);

  const host = { querySelector: () => null };
  renderLegajosPorControl(host, matrizDeLegajos([ctrl('a', [['Banfield SA|7', 1]]), ctrl('b', [['Banfield SA|7', 1]])], 'legajo'),
    { unidad: { one: 'legajo', many: 'legajos' }, periodo: '', onDetalle: () => {} });
  assert('la clave con empresa se lee «7 · Banfield SA»', host.innerHTML.includes('>7 · Banfield SA<') && !host.innerHTML.includes('>Banfield SA|7<'));

  const mixta = matrizDeLegajos([ctrl('a', [['Banfield SA|7', 1]]), ctrl('b', [['7', 1]])], 'legajo');
  renderLegajosPorControl(host, mixta, { unidad: { one: 'legajo', many: 'legajos' }, periodo: '', onDetalle: () => {} });
  assert('si un control dice la empresa y otro no, no se juntan y se avisa', mixta.repetidos === 0 && host.innerHTML.includes('puede estar en dos renglones'));
  renderLegajosPorControl(host, matrizDeLegajos([ctrl('a', [['7', 1]]), ctrl('b', [['7', 1]])], 'legajo'),
    { unidad: { one: 'legajo', many: 'legajos' }, periodo: '', onDetalle: () => {} });
  assert('… y si ninguno la dice, no hay aviso', !host.innerHTML.includes('dos renglones'));
}
{
  const i = (extra) => loQueSeBusca({ tipo: 'suelto', unit: 'legajo', quien: null, casos: [], unidades: ['7'], ...extra });
  assert('del modo revisión se busca lo que se lee, con su empresa',
    i({ quien: '7 · Banfield SA' }) === '7 · Banfield SA' && i({ tipo: 'motivo', unidades: ['Banfield SA|7'], casos: [{ id: '7' }] }) === '7 · Banfield SA');
  assert('un centro se busca por su código o su nombre', i({ tipo: 'motivo', unit: 'cc', unidades: ['1|Ventas'], casos: [{ id: '1' }] }) === '1');
  assert('lo que no es de un caso en particular no se busca',
    i({ tipo: 'aparte', unidades: ['aparte|x1'] }) === null && i({ tipo: 'control' }) === null && i({ unidades: ['1', '2'] }) === null);
}
assert('un reporte sin columnas no cuenta como archivo generado',
  quedoSinArchivo({ headline: 'No hay columnas configuradas en el Tabulado para el Reporte de Brutos — no se puede descargar.' })
  && !quedoSinArchivo({ headline: 'Reporte de Brutos generado — 3 registros, listo para descargar.' }) && !quedoSinArchivo({}));

console.log(`\n${ok} ok, ${fail} fallas`);
if (fail) process.exit(1);
