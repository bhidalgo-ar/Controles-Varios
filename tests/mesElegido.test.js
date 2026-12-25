// tests/mesElegido.test.js — El mes elegido en el inicio es el mes en que arranca el asistente
// Se corre con: node --input-type=module < tests/mesElegido.test.js

const { mesElegido, elegirMes, mesDeLaCorrida } = await import('./js/utils/mesElegido.js');
const { currentPeriod, previousPeriod, nextPeriod } = await import('./js/utils/dates.js');

let ok = 0, fail = 0;
function assert(desc, cond) {
  if (cond) { ok++; console.log(`✓ ${desc}`); }
  else      { fail++; console.error(`✗ ${desc}`); }
}

const hoy = currentPeriod();
assert('sin elegir nada, el asistente arranca en el mes actual', mesElegido() === null && mesDeLaCorrida() === hoy);

elegirMes(previousPeriod(hoy));
assert('con un mes elegido, arranca en ese', mesDeLaCorrida() === previousPeriod(hoy));
assert('…y el inicio vuelve a mostrarlo', mesElegido() === previousPeriod(hoy));

// El inicio deja ir a cualquier mes, y el selector del Paso 3 tiene trece: uno que no está dejaría la pantalla
// mostrando un mes y la corrida guardada en otro.
elegirMes(nextPeriod(hoy));
assert('un mes que todavía no empezó no se ofrece en el Paso 3: arranca en el actual', mesDeLaCorrida() === hoy);
elegirMes('2019-01');
assert('…ni uno de hace años', mesDeLaCorrida() === hoy);

console.log(`\n${ok} OK, ${fail} FAIL`);
if (fail > 0) process.exit(1);
