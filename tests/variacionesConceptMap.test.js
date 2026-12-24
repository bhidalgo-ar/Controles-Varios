// variacionesConceptMap.test.js — Panel "Conceptos a comparar" del control de Variaciones
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/variacionesConceptMap.test.js
//
// Cubre el gating del wizard (`sinResolverEnNinguno`) y el mapeo guardado por
// lado (`estadoInicial` + `precargar`) — ver el fix de code-review que angostó
// el gate de `js/ui/controlsWizard.js:canGoNext` para que sólo bloquee cuando
// un concepto no se resolvió en NINGUNO de los dos archivos, sin volver a abrir
// el bug original (Plastic Florida: Jornales/Mensuales mutuamente excluyentes).

globalThis.document = { addEventListener: () => {} };

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;

const { saveControlConfig, getControlConfig } = await import('./js/db.js');

const {
  conceptosDeControles,
  estadoInicial,
  sinResolverEnNinguno,
  precargar,
  columnaQueReaparecio,
  renderConceptMap,
  NO_LIQUIDADO,
} = await import('./js/ui/variacionesConceptMap.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

const grupos = conceptosDeControles(['variaciones_sueldos'], null);
assert('conceptosDeControles arma el grupo de Sueldos con la semilla (899999 + 1000)',
  grupos.length === 1 && grupos[0].entradas.map(e => e.codigo).sort().join(',') === '1000,899999');

// ── sinResolverEnNinguno: sólo bloquea cuando faltan los DOS lados ───────────

const HEADERS_MENSUALIZADOS = ['Legajo', '1000 - Sueldo mensual'];
const HEADERS_JORNALIZADOS  = ['Legajo', '899999 - BASE de Escala'];
const HEADERS_SIN_NINGUNO   = ['Legajo', 'Otra columna cualquiera'];

// Caso real del fix: anterior jornalizado, actual mensualizado — cada concepto
// resuelve de un solo lado. No tiene que bloquear.
const estadoDiseno = estadoInicial({
  grupos,
  headersAnterior: HEADERS_JORNALIZADOS,
  headersActual: HEADERS_MENSUALIZADOS,
  guardado: null,
});
assert('Jornales resuelve sólo en el archivo anterior (por diseño)',
  estadoDiseno.anterior['899999'] !== null && estadoDiseno.actual['899999'] === null);
assert('Mensuales resuelve sólo en el archivo actual (por diseño)',
  estadoDiseno.actual['1000'] !== null && estadoDiseno.anterior['1000'] === null);
assert('el caso de diseño (Jornales/Mensuales mutuamente excluyentes) NO bloquea',
  sinResolverEnNinguno(grupos, estadoDiseno).length === 0);

// Mapeo roto: ningún archivo trae ninguna de las dos columnas esperadas.
const estadoRoto = estadoInicial({
  grupos,
  headersAnterior: HEADERS_SIN_NINGUNO,
  headersActual: HEADERS_SIN_NINGUNO,
  guardado: null,
});
assert('un concepto sin resolver en los dos archivos SÍ bloquea',
  sinResolverEnNinguno(grupos, estadoRoto).length === 2);

// Confirmar "no se liquidó" en los dos lados cuenta como decisión — no bloquea,
// es la opción explícita para ese caso (ver docblock del módulo).
const estadoNoLiquidado = {
  anterior: { '899999': NO_LIQUIDADO, '1000': NO_LIQUIDADO },
  actual:   { '899999': NO_LIQUIDADO, '1000': NO_LIQUIDADO },
};
assert('"no se liquidó" confirmado en los dos lados no bloquea (es una decisión, no un default)',
  sinResolverEnNinguno(grupos, estadoNoLiquidado).length === 0);

// ── estadoInicial + precargar: el guardado es por lado, no aplanado ──────────

// El código de concepto '1000' está mapeado a columnas DISTINTAS entre el
// archivo anterior y el actual (caso de cliente que renumera/renombra) — si el
// guardado se aplanara, uno de los dos lados pisaría al otro.
const guardadoPorLado = {
  anterior: { '1000': 'Sueldo Básico Viejo' },
  actual:   { '1000': 'Sueldo Básico Nuevo' },
};
const estadoConGuardado = estadoInicial({
  grupos: conceptosDeControles(['variaciones_conceptos'], { conceptos: [{ codigo: '1000', label: 'Test' }] }),
  headersAnterior: ['Legajo', 'Sueldo Básico Viejo'],
  headersActual:   ['Legajo', 'Sueldo Básico Nuevo'],
  guardado: guardadoPorLado,
});
assert('el guardado de "anterior" no se pierde ni lo pisa "actual"',
  estadoConGuardado.anterior['1000'] === 'Sueldo Básico Viejo');
assert('el guardado de "actual" no se pierde ni lo pisa "anterior"',
  estadoConGuardado.actual['1000'] === 'Sueldo Básico Nuevo');

// precargar() por sí solo: guardado inválido para este archivo cae al fallback
// por código, no se cuelga con la columna vieja.
assert('precargar cae al fallback por código si el guardado ya no está en los headers',
  precargar(['Legajo', '1000 - Sueldo mensual'], { codigo: '1000', label: 'x' }, { '1000': 'Columna Que Ya No Existe' })
    === '1000 - Sueldo mensual');

// ── El mapeo confirmado sobrevive a salir y volver a entrar al wizard ────────
// El `state` del wizard se arma de cero en cada entrada, así que guardarlo sólo
// ahí no lo recordaba: el analista reconfirmaba concepto por concepto, en los
// dos Tabulados, todos los meses. Ahora va a `controlConfigs` bajo el controlId
// 'variaciones_concept_map' — la misma tabla que viaja en el seed (D-035).
{
  const CODE = 'TESTPOF';
  const gruposPersist = conceptosDeControles(['variaciones_conceptos'],
    { conceptos: [{ codigo: '1000', label: 'Test' }] });

  const confirmado = {
    anterior: { '1000': 'Sueldo Básico Viejo' },
    actual:   { '1000': 'Sueldo Básico Nuevo' },
  };
  await saveControlConfig(CODE, 'variaciones_concept_map', { params: confirmado });

  // Segunda entrada al wizard: `state` nuevo, precargado desde controlConfigs.
  const recuperado = await getControlConfig(CODE, 'variaciones_concept_map');
  assert('el mapeo de conceptos se persiste en controlConfigs',
    recuperado?.params != null);

  const estadoTrasVolver = estadoInicial({
    grupos: gruposPersist,
    headersAnterior: ['Legajo', 'Sueldo Básico Viejo'],
    headersActual:   ['Legajo', 'Sueldo Básico Nuevo'],
    guardado: recuperado?.params || null,
  });
  assert('al volver a entrar al wizard, "anterior" sigue precargado',
    estadoTrasVolver.anterior['1000'] === 'Sueldo Básico Viejo');
  assert('al volver a entrar al wizard, "actual" sigue precargado',
    estadoTrasVolver.actual['1000'] === 'Sueldo Básico Nuevo');

  // El guard de D-035 vale igual después del round-trip por IndexedDB: los dos
  // lados van separados y ninguno pisa al otro.
  assert('el round-trip por IndexedDB no aplana los dos lados en un solo dict',
    recuperado.params.anterior['1000'] !== recuperado.params.actual['1000']);

  // La config es por cliente: otro cliente no hereda el mapeo.
  const deOtroCliente = await getControlConfig('OTROPOF', 'variaciones_concept_map');
  assert('el mapeo no se filtra a otro cliente', !deOtroCliente);
}

// ── El concepto marcado "no se liquidó" que volvió a aparecer ────────────────

{
  const [mensuales] = grupos[0].entradas.filter(e => e.codigo === '1000');
  assert('marcado "no se liquidó" y el archivo trae la columna: se detecta',
    columnaQueReaparecio(HEADERS_MENSUALIZADOS, mensuales, NO_LIQUIDADO) === '1000 - Sueldo mensual');
  assert('si el archivo no la trae, no', columnaQueReaparecio(HEADERS_JORNALIZADOS, mensuales, NO_LIQUIDADO) === null);
  assert('si no está marcado, tampoco', columnaQueReaparecio(HEADERS_MENSUALIZADOS, mensuales, '1000 - Sueldo mensual') === null);

  const lado = headers => ({ headers, label: 'un período' });
  const dibujar = (headers) => {
    const host = { innerHTML: '', addEventListener() {} };
    const estado = estadoInicial({ grupos, headersAnterior: headers, headersActual: headers,
      guardado: { anterior: { 1000: NO_LIQUIDADO, 899999: NO_LIQUIDADO }, actual: { 1000: NO_LIQUIDADO, 899999: NO_LIQUIDADO } } });
    renderConceptMap(host, { grupos, anterior: lado(headers), actual: lado(headers), estado });
    return { html: host.innerHTML, estado };
  };
  const volvio = dibujar(HEADERS_MENSUALIZADOS);
  assert('la fila queda abierta y avisa qué columna trae el archivo',
    volvio.html.includes('Marcado «no se liquidó», pero la columna está en el archivo') && volvio.html.includes('Este archivo trae la columna "1000 - Sueldo mensual"'));
  assert('no se cambia sola la marca del analista', volvio.estado.actual['1000'] === NO_LIQUIDADO);
  const vacio = (anterior, actual) => {
    const host = { innerHTML: '', addEventListener() {} };
    renderConceptMap(host, { grupos, anterior: lado(anterior), actual: lado(actual), estado: estadoInicial({ grupos, headersAnterior: anterior, headersActual: actual }) });
    return host.innerHTML;
  };
  assert('el que frena no dice que no frena', vacio(HEADERS_SIN_NINGUNO, HEADERS_SIN_NINGUNO).includes('No está en ninguno de los dos archivos')
    && !vacio(HEADERS_SIN_NINGUNO, HEADERS_SIN_NINGUNO).includes('no bloquea'));
  assert('el que falta de un solo lado dice de cuál', vacio(HEADERS_MENSUALIZADOS, HEADERS_JORNALIZADOS).includes('No está en el archivo del período actual — se va a computar en 0,00 (no bloquea)'));
  assert('sin la columna, sigue plegada y sin aviso', !dibujar(HEADERS_SIN_NINGUNO).html.includes('Este archivo trae la columna'));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
