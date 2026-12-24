// compararCorridas.test.js — Qué cambió entre dos versiones de la app (D-151)
//   node --input-type=module < tests/compararCorridas.test.js
//
// El error caro es decir "sin cambios" cuando algo cambió o no se probó: cada
// caso de acá abajo es una forma de caer en eso.

const { compararCorridas, compararLectura, problemasDelPaquete, SE_MARCA, YA_NO, DETALLE, SIN_MARCAR } = await import('./scripts/compararCorridas.mjs');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

const f = (legajo, datos = {}) => ({ legajo, alerta: true, ...datos });
const control = (filas, resto = {}, resumen = {}) => ({
  nombre: 'X', res: { filas, ...resto },
  resumen: { estado: 'warning', color: 'warn', total: 10, conAlerta: filas.filter(x => x.alerta).length, ...resumen },
});
const corrida = (controles, extra = {}) => ({ cliente: 'BANFIELD', period: '2026-11', lectura: {}, tablas: {}, cortes: [{ empresa: 'todas', controles }], ...extra });
const comparar = (a, d) => compararCorridas(corrida({ x: a }), corrida({ x: d }))[0].controles[0];

// 1) Otro orden, ruido decimal o un campo nuevo vacío no son un cambio.
{
  const c = comparar(control([f('1', { neto: 100 }), f('2', { neto: 50 }), f('2', { neto: 70 })]),
    control([f('2', { neto: 70.0000000001 }), f('1', { neto: 100, nuevo: null, lista: [] }), f('2', { neto: 50 })], { sinMirar: [] }));
  assert('mismo contenido → no cambia', c.cambia === false);
}

// 2) Quién se marca, quién deja de marcarse y a quién le cambió un número.
{
  const c = comparar(control([f('1', { neto: 100 }), f('2'), f('4', { alerta: false })]), control([f('1', { neto: 120 }), f('3'), f('4')]));
  const de = (l) => c.legajos.find(x => x.legajo === l);
  assert('el que aparece marcado', de('3').cambio === SE_MARCA);
  assert('el que ya estaba y ahora se marca', de('4').cambio === SE_MARCA);
  assert('el que se va', de('2').cambio === YA_NO);
  assert('el que sigue marcado con otro importe, y se ve cuál', de('1').cambio === DETALLE && de('1').antes === 'neto: 100' && de('1').despues === 'neto: 120');
}

// 3) Cualquier dato cuenta, no sólo el importe principal ni sólo los marcados.
{
  assert('otro porcentaje en un legajo marcado', comparar(control([f('1', { neto: 1, varHabPct: -100 })]), control([f('1', { neto: 1, varHabPct: -50 })])).legajos.length === 1);
  const c = comparar(control([f('1', { alerta: false, neto: 1 })]), control([f('1', { alerta: false, neto: 2 })]));
  assert('otro número en un legajo sin marcar', c.legajos[0].cambio === SIN_MARCAR);
  assert('null no es 0', comparar(control([f('1', { neto: null })]), control([f('1', { neto: 0 })])).cambia);
}

// 4) Un legajo con dos filas que pierde una sigue marcado, con otro detalle.
{
  const c = comparar(control([f('1', { p: 1 }), f('1', { p: 2 })]), control([f('1', { p: 1 })]));
  assert('perder una fila de dos', c.legajos.length === 1 && c.legajos[0].cambio === DETALLE && c.legajos[0].despues === '');
}

// 5) Lo que no es de un legajo: color, cuántos miró, y cualquier otra cosa que devuelva el control.
{
  const c = comparar(control([], { fueraDeLegajo: ['a', 'b'] }), control([], { fueraDeLegajo: ['b', 'c'] }, { color: 'ok', total: 4 }));
  const de = (q) => c.otros.find(o => o.que === q);
  assert('color y cuántos miró', de('color').despues === 'ok' && de('cuántos miró').despues === '4');
  assert('de una lista, sólo lo que entró y lo que salió', de('fueraDeLegajo').antes === 'a' && de('fueraDeLegajo').despues === 'c');
}

// 6) "No se probó" no es "igual".
{
  assert('no corrió en ninguna', comparar({ ...control([]), res: { error: 'falta la tabla' } }, { ...control([]), res: { error: 'falta la tabla' } }).noProbado === 'falta la tabla');
  assert('corrió sin nadie para mirar', !!comparar(control([], {}, { total: 0 }), control([], {}, { total: 0 })).noProbado);
  assert('le falta un dato', !!comparar(control([], { sinDato: true }), control([], { sinDato: true })).noProbado);
  assert('si corrió en una de las dos, hay algo para decir', comparar({ ...control([]), res: { error: 'x' } }, control([f('1')])).noProbado === null);
}

// 7) Un control que está en una sola versión no se pierde de vista.
{
  const [{ controles }] = compararCorridas(corrida({ x: control([]) }), corrida({ y: control([]) }));
  assert('salen los dos, como cambio', controles.length === 2 && controles.every(c => c.cambia));
}

// 8) El corte por empresa: lo que sólo cambia ahí se ve, lo que ya salió no se repite.
{
  const con = (todas, a) => corrida({}, { cortes: [{ empresa: 'todas', controles: { x: control(todas) } }, { empresa: 'A', controles: { x: control(a) } }] });
  const r1 = compararCorridas(con([f('1')], [f('1')]), con([f('1')], [f('2')]));
  assert('un cambio sólo en la empresa', r1[0].controles[0].cambia === false && r1[1].controles[0].legajos.length === 2);
  const r2 = compararCorridas(con([f('1', { n: 1 })], [f('1', { n: 1 })]), con([f('1', { n: 2 })], [f('1', { n: 2 })]));
  assert('el mismo cambio no se cuenta dos veces', r2[0].controles[0].legajos.length === 1 && !r2[1].controles[0].legajos.length);
  assert('pero en la empresa tampoco dice "igual"', r2[1].controles[0].cambia && r2[1].controles[0].yaContado);
}

// 9) La lectura del paquete también es resultado.
{
  const c = (avisos, n, modo) => corrida({}, { lectura: { 'avisos de parámetros': avisos, 'modo de legajo': modo }, tablas: { normas: n } });
  const r = compararLectura(c([], 5, 'normalizado'), c(['umbral inválido'], 4, 'trim')).map(x => x.que);
  assert('parámetro descartado, tabla con otras filas y otro modo de legajo', r.length === 3);
  assert('un problema igual en las dos versiones también se dice', problemasDelPaquete(c(['umbral inválido'], 5)).length === 1);
}

// 10) El control de parámetros mira conceptos de una sociedad, no legajos.
{
  const p = (concepto) => ({ sociedad: '01', concepto, alerta: true });
  const c = comparar(control([p('1'), p('2')]), control([p('1')]));
  assert('se identifica por sociedad y concepto', c.legajos.length === 1 && c.legajos[0].legajo === '01 · 2');
}

// 11) El titular y los avisos son lo que lee el analista.
{
  const c = comparar(control([], {}, { titular: '1 para revisar', avisos: ['a'] }), control([], {}, { titular: '1 marcado', avisos: ['a', 'b'] }));
  assert('cambió el titular y entró un aviso', c.otros.length === 2 && c.otros[1].despues === 'b');
}

// 12) Un detalle larguísimo se corta donde se ve la diferencia.
{
  const largo = 'x'.repeat(5000);
  const { antes, despues } = comparar(control([f('1', { d: `${largo}A` })]), control([f('1', { d: `${largo}B` })])).legajos[0];
  assert('se ve lo distinto', antes.endsWith('A') && despues.endsWith('B') && antes.length < 2100);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
