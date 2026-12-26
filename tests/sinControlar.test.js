// sinControlar.test.js — «Sin controlar» es un estado propio del semáforo (D-118, paso 5 del plan de uso).
//
// Un control del paquete que no corrió, o que corrió sin poder comparar a nadie, no está en rojo (el rojo es
// «hay diferencias») ni cuenta como aprobado. Este test fija:
//   1. `semaforoTierOf` lo devuelve como 'unchecked', y un hallazgo real (diferencias, paga que no balancea)
//      sigue ganando.
//   2. Los summarize del paquete lo declaran en los dos casos: «Sin controlar» y «ningún legajo comparable».
//   3. El veredicto de resultados no dice «Listo para liberar» mientras quede alguno, no lo cuenta entre los
//      rojos ni entre los verdes, y la tira lo dibuja con su propio bloque.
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
const { buildHeroHtml } = await import('./js/ui/controlsResults.js');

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

{
  const hero = buildHeroHtml([verde('a', 'Netos'), verde('b', 'Aportes'), mk('c', 'Acreditación bancaria', noCorrio)], [], 2);
  assert('verdes + uno sin controlar: no dice «Listo para liberar»', !hero.html.includes('Listo para liberar'));
  assert('el titular dice que falta controlar', hero.html.includes('Falta controlar'));
  assert('la franja no es verde', hero.overallTier === 'warn', hero.overallTier);
  assert('lo nombra aparte, sin repetirlo en la leyenda', hero.html.includes('1 sin controlar'));
  assert('no lo cuenta entre los rojos', !hero.html.includes('en rojo'));
  assert('no lo cuenta como verde: son 2 bloques verdes, no 3', (hero.html.match(/rsm-strip__block--ok/g) ?? []).length === 2 && !hero.html.includes('3 en verde'));
  assert('la tira lo dibuja con su propio bloque', hero.html.includes('rsm-strip__block--unchecked'));
  assert('la tarjeta dice que no cuenta como aprobado', hero.html.includes('No cuenta como aprobado'));
  assert('el subtítulo no lo vende como aprobado', hero.html.includes('no cuenta como aprobado'));
}
{
  const hero = buildHeroHtml([rojo('a', 'Netos'), mk('c', 'Acreditación bancaria', noCorrio)], [], 2);
  assert('un rojo y un sin controlar: manda el rojo', hero.overallTier === 'error' && hero.html.includes('No liberar'));
  assert('el titular cuenta 1 rojo y 1 sin controlar por separado', hero.html.includes('1 control en rojo') && hero.html.includes('1 sin controlar'));
}
{
  const hero = buildHeroHtml([mk('c', 'Acreditación bancaria', noCorrio)], [], 2);
  assert('un solo control, sin controlar: el veredicto lo dice y no habla de verde', hero.html.includes('Falta controlar') && !hero.html.includes('Listo para liberar'));
  assert('muestra el motivo', hero.html.includes('Sin controlar: no se cargó ningún archivo'));
}
{
  // El no controlado no entra en los números de legajos con diferencia ni en el universo: con 500
  // «evaluados» en el que no comparó a nadie, ese 500 no puede aparecer en el tablero.
  const grande = ACRED.summarize({ controlId: 'm4p_acreditacion', filas: [], notas: [], conteos: { evaluados: 500, alertas: 0 }, sinComparables: true });
  const hero = buildHeroHtml([rojo('a', 'Netos'), mk('c', 'Contribuciones', grande)], [], 2);
  assert('el sin controlar no suma «evaluados» al universo', !hero.html.includes('500') && hero.html.includes('>40<') && hero.overallTier === 'error');
  const solo = buildHeroHtml([verde('a', 'Netos'), mk('c', 'Contribuciones', grande)], [], 2);
  assert('ni aparece en los legajos cruzados cuando es el universo mayor', !solo.html.includes('500'));
}
{
  // Rojo sin nadie marcado: corrió y encontró algo que no es de un legajo. El veredicto dice qué, y no lo manda con los que no corrieron.
  const pisoRojo = (extra) => ({ status: 'warning', unit: 'legajo', unitsTotal: 40, unitsWithDiff: 0, semaforoFloor: 'error', resumen: {}, ...extra });
  const uno = buildHeroHtml([mk('a', 'Desglosada', pisoRojo({ headline: '1 paga que no balancea' }))], [], 2);
  assert('un rojo sin nadie marcado: el veredicto dice el motivo', uno.html.includes('1 paga que no balancea.') && !uno.html.includes('<strong>0</strong> de'));
  const nota = buildHeroHtml([mk('a', 'Oxbow', pisoRojo({ headline: 'Los cuatro netos cierran', contextNote: '2 errores de formato' }))], [], 2);
  assert('… también si el control lo deja en la nota', nota.html.includes('Los cuatro netos cierran. 2 errores de formato.'));
  const dos = buildHeroHtml([rojo('a', 'Netos'), mk('b', 'Desglosada', pisoRojo({ headline: '1 paga que no balancea' }))], [], 2);
  assert('con otros controles, va con los que tienen algo para corregir', !dos.html.includes('No corrieron o no pudieron comparar'));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
