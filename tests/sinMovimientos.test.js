// Un control que no tuvo nada para comparar en el mes no es un caso para resolver (D-234). Sólo si lo pudo comprobar.
import assert from 'node:assert/strict';
globalThis.document = { addEventListener: () => {} };
const { semaforoTierOf, sinMovimientosDe } = await import('./js/controls/semaforo.js');
const { celda, deUnVistazo } = await import('./js/controls/estadoDelAnio.js');
const { colaDeRevision } = await import('./js/controls/decisiones.js');
const { textoParaPegar } = await import('./js/ui/resumenParaPegar.js');

const test = (nombre, fn) => { fn(); console.log(`✓ ${nombre}`); };
const summaryDe = (results) => ({ status: 'info', headline: 'SAC: nadie cobró.', unit: 'legajo', unitsTotal: 0, unitsWithDiff: 0, ...sinMovimientosDe(results) });
const NADIE = { sinMovimientos: true, sinDato: 'nadie cobró SAC en el mes (se buscó en 3613 S.A.C. (1er. semestre), 3623).' };

test('sin nada en el mes no lleva color ni deja un caso para responder', () => {
  const summary = summaryDe(NADIE);
  assert.equal(summary.sinMovimientos, 'Nadie cobró SAC en el mes.');
  assert.equal(semaforoTierOf(summary), 'info');
  assert.deepEqual(colaDeRevision([{ controlId: 'm4p_sac', label: 'SAC', tier: 'info', summary, motivos: null }]), []);
});

test('si corrió sin una tabla, o quedó algo sin leer, sigue siendo un aviso', () => {
  for (const falta of [{ sinMirar: ['fases_alta'] }, { fueraDeLegajo: ['un archivo que no se pudo leer'] }, { sinMovimientos: false }]) {
    const summary = summaryDe({ ...NADIE, ...falta });
    assert.equal(summary.sinMovimientos, undefined);
    assert.equal(semaforoTierOf(summary), 'warn');
  }
});

test('un control que falló no pasa por sin movimientos', () => {
  assert.equal(semaforoTierOf({ ...summaryDe(NADIE), status: 'error' }), 'error');
  assert.equal(semaforoTierOf({ ...summaryDe(NADIE), sinControlar: true }), 'unchecked');
});

test('el estado mensual y el resumen para pegar lo dicen, y no lo llaman reporte', () => {
  const e = { tier: 'info', borrador: false, summary: summaryDe(NADIE) };
  assert.equal(celda(e).dice, 'sin movimientos en el mes');
  assert.equal(deUnVistazo(['2026-11'], new Map([['2026-11', new Map([['a', { tier: 'ok', summary: {} }], ['b', e]])]])).ultimo.total, 1);
  const texto = textoParaPegar({ cliente: 'BANFIELD', periodo: 'Noviembre 2026', revisada: false, cambio: null,
    controles: [{ label: 'SAC', tier: 'info', unidad: { one: 'legajo', many: 'legajos' }, total: 0, conDif: 0, motivos: null, sinArchivo: false, sinMovimientos: true }] });
  assert.match(texto, /Sin movimientos en el mes: SAC\./);
  assert.doesNotMatch(texto, /Archivos generados/);
});
