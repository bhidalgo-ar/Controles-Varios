// decisiones.test.js — La cola del modo revisión y lo que se guarda de cada respuesta.
import assert from 'node:assert/strict';
globalThis.document = { addEventListener: () => {} };
const { colaDeRevision, decidido, avance, conDecision, conDecisiones, tituloCorto, filasDeDecisiones, claveDeCaso, respondidoAntes, decisionesPrevias } = await import('./js/controls/decisiones.js');

const caso = (key, a, b, extra = {}) => ({ key, id: key, nombre: 'ERVITI WALTER', concepto: 'Sueldo básico', a, b, ...extra });
const aumento = { titulo: 'El Reporte trae 12,00 % más', pista: 'Un aumento.', conceptos: ['Sueldo básico'], casos: [caso('1', 100, 112), caso('2', 200, 224), caso('3', 300, 336)] };
const brutos = {
  controlId: 'brutos', label: 'Brutos', tier: 'error', summary: { unit: 'legajo', unitsWithDiff: 5 },
  // El legajo 3 está en el motivo y además tiene otra diferencia suelta.
  motivos: { lados: { a: 'el Tabulado', b: 'el Reporte' }, motivos: [aumento],
    sueltos: [caso('4', 10, 15), caso('5', 10, 900), caso('3', 1, 2, { concepto: 'A cuenta' }), caso('5', 7, 9, { concepto: 'A cuenta' })] },
};

let n = 0;
const test = (nombre, f) => { f(); n++; console.log(`ok — ${nombre}`); };

test('un motivo es una decisión, cada legajo suelto otra, y los sueltos van de mayor a menor', () => {
  const cola = colaDeRevision([brutos]);
  assert.deepEqual(cola.map(i => [i.tipo, i.unidades]), [
    ['motivo', ['1', '2', '3']], ['suelto', ['5']], ['suelto', ['4']], ['suelto', ['3']]]);
  assert.equal(cola[1].casos.length, 2, 'las dos diferencias del mismo legajo se deciden juntas');
  assert.equal(new Set(cola.map(i => i.id)).size, cola.length);
});

test('un legajo con un motivo y una diferencia suelta no está resuelto hasta que se deciden las dos', () => {
  const cola = colaDeRevision([brutos]);
  let d = conDecision([], cola[0], 'corregir', ' cargar el aumento ');
  assert.deepEqual(avance(cola, d), { items: 4, decididos: 1, pendientes: 3, unidades: 5, resueltas: 2 });
  assert.equal(decidido(cola, d).get(cola[0].id).nota, 'cargar el aumento');
  d = conDecision(d, cola[3], 'bien');
  assert.equal(avance(cola, d).resueltas, 3);
});

test('dejar para después cuenta como vista y no como resuelta', () => {
  const cola = colaDeRevision([brutos]);
  const a = avance(cola, conDecision([], cola[0], 'despues'));
  assert.deepEqual([a.decididos, a.pendientes, a.resueltas], [1, 4, 0]);
});

test('responder de nuevo reemplaza, y sacar la respuesta la deja pendiente', () => {
  const cola = colaDeRevision([brutos]);
  const una = conDecision([], cola[0], 'corregir'), otra = conDecision(una, cola[0], 'bien');
  assert.equal(otra.length, 1);
  assert.equal(una[0].opcion, 'corregir', 'no toca la lista que recibe');
  assert.deepEqual(conDecision(otra, cola[0], null), []);
});

test('la misma diferencia en otro control es otra decisión', () => {
  const nr = { ...brutos, controlId: 'nr', label: 'NR' };
  const cola = colaDeRevision([brutos, nr]);
  const d = conDecision([], cola[0], 'bien');
  assert.equal(decidido(cola, d).get(cola[4].id), null);
  assert.equal(avance(cola, d).unidades, 10);
});

test('si se agrupan distinto, lo decidido sigue valiendo; con respuestas distintas adentro hay que mirarlo', () => {
  const partido = { ...brutos, motivos: { ...brutos.motivos, motivos: [{ ...aumento, casos: aumento.casos.slice(0, 2) }], sueltos: [aumento.casos[2]] } };
  const d = conDecision([], colaDeRevision([brutos])[0], 'corregir');
  assert.equal(avance(colaDeRevision([partido]), d).decididos, 2);
  const mezclado = conDecision(d, colaDeRevision([partido])[1], 'bien');
  assert.equal(decidido(colaDeRevision([brutos]), mezclado).get(colaDeRevision([brutos])[0].id), null);
});

test('otro importe es otra diferencia', () => {
  assert.notEqual(claveDeCaso(caso('1', 100, 112)), claveDeCaso(caso('1', 100, 113)));
  assert.equal(claveDeCaso(caso('1', 100, 112)), claveDeCaso({ ...caso('1', 100.0000001, 112), nombre: 'otro' }));
  assert.notEqual(claveDeCaso(caso('1', null, null, { caso: 'cargado y no liquidado', detalle: 'Cargó 1' })),
    claveDeCaso(caso('1', null, null, { caso: 'cargado y no liquidado', detalle: 'Cargó 25' })));
});

test('dos pagas del mismo legajo con la misma diferencia se responden por separado', () => {
  const dos = { ...brutos, motivos: { ...brutos.motivos, motivos: [{ ...aumento, casos: [caso('1', 990, 1000), ...aumento.casos.slice(1)] }],
    sueltos: [caso('1', 4990, 5000)] } };
  const cola = colaDeRevision([dos]);
  assert.equal(decidido(cola, conDecision([], cola[0], 'bien')).get(cola[1].id), null);
});

test('lo que el control marcó y no es de un legajo también espera respuesta', () => {
  const m4p = (summary, aparte) => ({ controlId: 'm4p_desglosada', label: 'Contabilidad desglosada', motivos: null, tier: 'error', summary: { unit: 'legajo', ...summary }, aparte });
  assert.deepEqual(colaDeRevision([m4p({ unitsWithDiff: 0, headline: 'La paga no balancea' })]).map(i => [i.tipo, i.titulo]), [['aparte', 'La paga no balancea']]);
  const cola = colaDeRevision([{ ...brutos, aparte: ['2 archivos sin leer', '1 paga sin archivo'] }]);
  assert.deepEqual(cola.slice(-2).map(i => i.titulo), ['2 archivos sin leer', '1 paga sin archivo']);
  assert.equal(avance(cola, []).unidades, 7);
});

test('con varias empresas, el legajo dice de cuál es', () => {
  const de = (emp) => ({ ...caso('7', 1, 2), key: `${emp}|7`, id: '7' });
  const cola = colaDeRevision([{ ...brutos, summary: { unit: 'legajo', unitsWithDiff: 2 }, motivos: { ...brutos.motivos, motivos: [], sueltos: [de('Norte'), de('Sur')] } }]);
  assert.deepEqual(cola.map(i => i.quien), ['7 · Norte', '7 · Sur']);
  const d = conDecision(conDecision([], cola[0], 'bien'), cola[1], 'corregir');
  assert.deepEqual(filasDeDecisiones(cola, d).map(f => [f.que, f.decision]), [['7 · Norte', 'Está bien, explicado'], ['7 · Sur', 'Corregir en el sistema']]);
});

test('lo respondido antes sólo se recuerda si hay con qué comparar la diferencia', () => {
  const cola = colaDeRevision([brutos]);
  assert.equal(respondidoAntes(cola, conDecision([], cola[0], 'bien')).get(cola[0].id).opcion, 'bien');
  const entero = colaDeRevision([{ controlId: 'x', label: 'X', tier: 'error', motivos: null, summary: { unit: 'legajo', unitsWithDiff: 2 } }]);
  assert.equal(respondidoAntes(entero, conDecision([], entero[0], 'bien')).get(entero[0].id), undefined);
});

test('lo respondido vale mientras la diferencia sea la misma, venga de la corrida que venga', () => {
  const cola = colaDeRevision([brutos]);
  const [a, b] = cola;
  const primera = conDecision(conDecision([], a, 'bien', '', '2026-11-01T10:00'), b, 'corregir', '', '2026-11-01T10:01');
  const segunda = conDecision([], a, 'preguntar', '', '2026-11-02T10:00');
  // Llegan de la más nueva a la más vieja, y una corrida puede no tener ninguna.
  const m = respondidoAntes(cola, decisionesPrevias([{ decisiones: segunda }, {}, { decisiones: primera }]));
  assert.deepEqual([m.get(a.id).opcion, m.get(b.id).opcion], ['preguntar', 'corregir']);
});

test('un control que no se agrupa entra de a un legajo, o entero si no dice a quiénes marcó', () => {
  const de = (resumen) => colaDeRevision([{ controlId: 'x', label: 'X', tier: 'error', motivos: null, summary: { unit: 'legajo', unitsWithDiff: 2, resumen } }]);
  assert.deepEqual(de({ unitKeys: [{ key: 'Norte|7', label: '<b>' }, { key: '8' }] }).map(i => [i.tipo, i.titulo]), [['legajo', '7 · Norte'], ['legajo', '8']]);
  for (const sinLista of [{}, undefined, { unitKeys: [{ key: '1' }] }]) {
    const cola = de(sinLista);
    assert.deepEqual([cola.length, cola[0].tipo, cola[0].unidades.length], [1, 'control', 2]);
  }
});

test('sin diferencias o sin controlar no hay nada que decidir', () => {
  assert.deepEqual(colaDeRevision([
    { controlId: 'a', label: 'A', tier: 'ok', motivos: null, summary: { unit: 'legajo', unitsWithDiff: 0 } },
    { controlId: 'b', label: 'B', tier: 'unchecked', motivos: null, summary: { unit: 'legajo', unitsWithDiff: 3 } },
  ]), []);
});

test('lo que se exporta no lleva el nombre del empleado', () => {
  const cola = colaDeRevision([brutos]);
  const filas = filasDeDecisiones(cola, conDecision(conDecision([], cola[0], 'corregir'), cola[1], 'preguntar', 'avisado'));
  assert.deepEqual(filas.map(f => [f.que, f.unidades, f.decision, f.nota]), [
    ['El Reporte trae 12,00 % más', 3, 'Corregir en el sistema', ''], ['5', 1, 'Preguntar al cliente', 'avisado']]);
  assert.ok(!JSON.stringify(filas).includes('ERVITI'));
});

test('una respuesta para el control entero es una decisión por ítem, y no toca otro control', () => {
  const nr = { ...brutos, controlId: 'nr', label: 'NR' };
  const cola = colaDeRevision([brutos, nr]);
  const antes = conDecision([], cola[0], 'corregir', 'cargar');
  const resto = cola.filter(i => i.controlId === 'brutos').slice(1);
  const d = conDecisiones(antes, resto, 'bien', i => (i === resto[0] ? 'propia' : 'paritaria'), '2026-12-01T10:00');
  const estado = decidido(cola, d);
  assert.deepEqual(cola.map(i => estado.get(i.id)?.opcion ?? null), ['corregir', 'bien', 'bien', 'bien', null, null, null, null]);
  assert.deepEqual(resto.map(i => estado.get(i.id).nota), ['propia', 'paritaria', 'paritaria']);
  assert.equal(filasDeDecisiones(cola, d).length, 4);
  assert.equal(antes.length, 1, 'no toca la lista que recibe');
});

test('el aviso largo se titula corto, y el corto queda como está', () => {
  assert.equal(tituloCorto('SAC liquidado contra recalculado: nadie cobró SAC en el mes, ni un retroactivo de un semestre ya cerrado (se buscó en 3613 S.A.C. 1er. Semestre).', 'SAC liquidado contra recalculado'), 'Nadie cobró SAC en el mes…');
  assert.equal(tituloCorto('2 archivos sin leer'), '2 archivos sin leer');
  assert.equal(tituloCorto('Vales: 3 legajos con 1.234,56, y para su empresa Meta4 tiene cargado 1.300,00 desde octubre'), 'Vales: 3 legajos con 1.234,56…');
});

console.log(`\n${n} tests OK`);
