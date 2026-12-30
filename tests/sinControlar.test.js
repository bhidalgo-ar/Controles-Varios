// sinControlar.test.js — «Sin controlar» es un estado propio del semáforo (D-118, paso 5 del plan de uso).
//
// Un control del paquete que no corrió, o que corrió sin poder comparar a nadie, no está en rojo (el rojo es
// «hay diferencias») ni cuenta como aprobado. Este test fija:
//   1. `semaforoTierOf` lo devuelve como 'unchecked', y un hallazgo real (diferencias, paga que no balancea)
//      sigue ganando.
//   2. Los summarize del paquete lo declaran en los dos casos: «Sin controlar» y «ningún legajo comparable».
//   3. El veredicto de resultados no dice «Listo para liberar» mientras quede alguno, y no lo cuenta entre los
//      rojos ni entre los verdes.
//
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/sinControlar.test.js
// Datos 100% inventados.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { veredictoDe } = await import('./js/ui/veredicto.js');
const { estadoDe, notaSuelta } = await import('./js/ui/controlsResults.js');
const { colaDeRevision } = await import('./js/controls/decisiones.js');

let ok = 0, fail = 0;
function assert(desc, val, extra) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, extra !== undefined ? JSON.stringify(extra) : ''); fail++; }
}

// ── 1. El semáforo ───────────────────────────────────────────────────────────
assert('sinControlar → unchecked', semaforoTierOf({ status: 'error', sinControlar: true, unitsTotal: null }) === 'unchecked');
assert('sinControlar gana sobre un status error', semaforoTierOf({ status: 'error', sinControlar: true }) === 'unchecked');
assert('un error sin la marca sigue rojo (los demás controles no cambian)', semaforoTierOf({ status: 'error' }) === 'error');
assert('sin la marca, el verde sigue verde', semaforoTierOf({ status: 'success', unitsTotal: 10, unitsWithDiff: 0 }) === 'ok');

// ── 2. Los summarize del paquete ─────────────────────────────────────────────
const ACRED = CONTROL_REGISTRY.m4p_acreditacion;
const noCorrio = ACRED.summarize({ controlId: 'm4p_acreditacion', error: 'Sin controlar: no se cargó ningún archivo de acreditación del banco para el mes.' });
assert('Acreditación sin el archivo del banco: sin controlar, no rojo', semaforoTierOf(noCorrio) === 'unchecked', noCorrio);

const sinComparar = ACRED.summarize({ controlId: 'm4p_acreditacion', filas: [], notas: [], conteos: { evaluados: 3, alertas: 0 }, sinComparables: true });
assert('corrió sin comparar a nadie: sin controlar', semaforoTierOf(sinComparar) === 'unchecked', sinComparar);
assert('y el titular lo dice (no «0 de 3 para revisar»)', /no se pudo comparar a ningún legajo/.test(sinComparar.headline) && !/para revisar/.test(sinComparar.headline), sinComparar.headline);

const conHallazgo = ACRED.summarize({
  controlId: 'm4p_acreditacion', notas: [], sinComparables: true,
  conteos: { evaluados: 2, alertas: 1 }, legajosAlerta: ['1'], filas: [{ legajo: '1', alerta: true }],
});
assert('sin comparar a nadie pero con un legajo marcado: sigue rojo', semaforoTierOf(conHallazgo) === 'error', conHallazgo);

const pagaDesbalanceada = ACRED.summarize({ controlId: 'm4p_acreditacion', filas: [], notas: [], conteos: { evaluados: 2, alertas: 0 }, sinComparables: true, pisoRojo: true });
assert('una paga que no balancea (pisoRojo) sigue rojo aunque no haya comparables', semaforoTierOf(pagaDesbalanceada) === 'error', pagaDesbalanceada);

const comparoYCierra = ACRED.summarize({ controlId: 'm4p_acreditacion', filas: [], notas: [], conteos: { evaluados: 2, alertas: 0 } });
assert('comparó y no hay diferencias: verde', semaforoTierOf(comparoYCierra) === 'ok', comparoYCierra);

// El fiscal (03, 13, 14, 19) comparte la misma regla para «Sin controlar».
const FISCAL = CONTROL_REGISTRY.m4p_siradig;
const fiscalNoCorrio = FISCAL.summarize({ controlId: 'm4p_siradig', error: 'Sin controlar: falta el ZIP del F.572.' });
assert('13 sin el ZIP: sin controlar', semaforoTierOf(fiscalNoCorrio) === 'unchecked', fiscalNoCorrio);

// ── 3. El veredicto ──────────────────────────────────────────────────────────
function mk(controlId, label, summary) {
  return { row: { controlId }, ctrl: { label }, summary, tier: semaforoTierOf(summary, 2) };
}
const verde = (id, label) => mk(id, label, { status: 'success', unit: 'legajo', unitsTotal: 40, unitsWithDiff: 0, headline: 'ok', resumen: {} });
const rojo = (id, label) => mk(id, label, { status: 'warning', unit: 'legajo', unitsTotal: 40, unitsWithDiff: 10, headline: 'hay', resumen: {} });

const v = (...controles) => veredictoDe(controles, []);
{
  const r = v(verde('a', 'Netos'), verde('b', 'Aportes'), mk('c', 'Acreditación bancaria', noCorrio));
  assert('verdes + uno sin controlar: falta controlar, no «Listo para liberar»', r.palabra === 'Falta controlar' && r.tier === 'warn' && r.sinControlar === 1, r);
  const conRojo = v(rojo('a', 'Netos'), mk('c', 'Acreditación bancaria', noCorrio));
  assert('un rojo y un sin controlar: manda el rojo, y el otro se cuenta aparte', conRojo.palabra === 'No liberar' && conRojo.tier === 'error' && conRojo.sinControlar === 1, conRojo);
  assert('un solo control, sin controlar: lo dice', v(mk('c', 'Acreditación bancaria', noCorrio)).palabra === 'Falta controlar');
  assert('en la lista va en su grupo', estadoDe(mk('c', 'Acreditación bancaria', noCorrio)) === 'sincontrolar');
}
{
  // Con 500 «evaluados» en el que no comparó a nadie, ese 500 no puede aparecer arriba.
  const grande = ACRED.summarize({ controlId: 'm4p_acreditacion', filas: [], notas: [], conteos: { evaluados: 500, alertas: 0 }, sinComparables: true });
  assert('el sin controlar no suma «evaluados» al universo', v(rojo('a', 'Netos'), mk('c', 'Contribuciones', grande)).gente === '10 de 40 legajos con diferencia');
  assert('ni cuando es el universo mayor', v(verde('a', 'Netos'), mk('c', 'Contribuciones', grande)).gente === '40 legajos sin diferencias');
}
{
  // Rojo sin nadie marcado: corrió y encontró algo que no es de un legajo. Es un caso para resolver, con el motivo a la vista.
  const pisoRojo = (extra) => ({ status: 'warning', unit: 'legajo', unitsTotal: 40, unitsWithDiff: 0, semaforoFloor: 'error', resumen: {}, ...extra });
  const c = mk('a', 'Desglosada', pisoRojo({ headline: '1 paga que no balancea' }));
  assert('un rojo sin nadie marcado va con los que tienen algo para resolver', estadoDe(c) === 'diferencias' && v(c).palabra === 'No liberar');
  const cola = colaDeRevision([{ controlId: 'a', label: 'Desglosada', tier: c.tier, summary: c.summary, motivos: null }]);
  assert('… y el caso dice el motivo', cola.length === 1 && cola[0].titulo === '1 paga que no balancea', cola);
  const oxbow = pisoRojo({ headline: 'Los cuatro netos cierran', contextNote: '2 errores de formato' });
  assert('si el control lo deja en la nota, la nota se muestra', notaSuelta(oxbow, []) === '2 errores de formato');
  assert('… una sola vez', notaSuelta(oxbow, ['Hay 2 errores de formato.']) === '' && notaSuelta({ headline: 'x' }, []) === '');
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
