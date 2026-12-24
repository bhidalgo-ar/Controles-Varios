// repartirArchivos.test.js — Qué archivo va a qué casillero, y qué columnas se preguntan (D-165)
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.document = { addEventListener: () => {} };
globalThis.Dexie = Dexie;
const { repartir, trasResponder } = await import('./js/ui/repartirArchivos.js');
const { columnasPorResolver, candidatas } = await import('./js/ui/columnasPorResolver.js');
const { fieldsFor, autoDetectFor, dudosasFor } = await import('./js/ui/fileTypes.js');
const { autoDetectTabExtraConfig, dudosasDelTabulado } = await import('./js/ui/controlsWizard.js');
const { OMITIDO } = await import('./js/exports/contracts.js');
const { CATALOGO_SEED } = await import('./js/data/catalogoSeed.js');

let ok = 0;
const test = (nombre, fn) => { fn(); ok++; console.log(`✓ ${nombre}`); };
const f = (name) => ({ name });
const TAB = { id: 'tab', fileType: 'tab_control' }, BRU = { id: 'brutos:brutos', fileType: 'brutos_file' };
const GSP = { id: 'gs_pers:gs_pers', fileType: 'gs_pers_file' }, PREV = { id: 'var:tab_prev', fileType: 'tab_prev_file' };
const REND = { id: 'rend_vs_tabu:rend', fileType: 'rend_file' }, RENDS = { id: 'rend_vs_asiento:rend', fileType: 'rend_file', varios: true };
const CAT = { id: 'cat:cat', fileType: 'cat_empleados' }, OXB = { id: 'oxbow:csv', fileType: 'reporte_oxbow_file' };
const va = (r) => r.entregas.map(e => [e.file.name, ...e.huecos]);
const pide = (r) => r.preguntas.map(p => [p.file.name, p.motivo, ...p.candidatos]);

test('cada archivo va al casillero que dice su nombre, en cualquier orden', () => {
  const r = repartir([f('GS_PERS dic.xlsx'), f('TAB dic.xlsx'), f('BRUTOS_dic.xls')], [TAB, BRU, GSP]);
  assert.deepEqual(va(r), [['GS_PERS dic.xlsx', GSP.id], ['TAB dic.xlsx', TAB.id], ['BRUTOS_dic.xls', BRU.id]]);
  assert.equal(r.preguntas.length, 0);
});
test('un nombre que no dice nada se pregunta, no se adivina por descarte', () => {
  const r = repartir([f('TAB dic.xlsx'), f('diciembre.xlsx')], [TAB, BRU]);
  assert.deepEqual(va(r), [['TAB dic.xlsx', TAB.id]]);
  assert.deepEqual(pide(r), [['diciembre.xlsx', 'nombre', TAB.id, BRU.id]]);
});
test('un nombre que dice dos reportes a la vez se pregunta', () => {
  assert.deepEqual(pide(repartir([f('TAB BRUTOS.xlsx')], [TAB, BRU])), [['TAB BRUTOS.xlsx', 'varios', TAB.id, BRU.id]]);
});
test('con dos Tabulados en pantalla un Tabulado solo se pregunta, aunque uno de los lugares ya esté cargado', () => {
  assert.deepEqual(pide(repartir([f('TAB nov.xlsx')], [TAB, PREV])), [['TAB nov.xlsx', 'varios', TAB.id, PREV.id]]);
  assert.deepEqual(pide(repartir([f('TAB nov.xlsx')], [{ ...TAB, ocupado: true }, PREV])), [['TAB nov.xlsx', 'varios', TAB.id, PREV.id]]);
});
test('contestar un Tabulado contesta el otro', () => {
  const huecos = [TAB, PREV];
  const { preguntas } = repartir([f('TAB nov.xlsx'), f('TAB dic.xlsx')], huecos);
  const r = trasResponder(preguntas, preguntas[0], PREV.id, huecos);
  assert.deepEqual(va(r), [['TAB dic.xlsx', TAB.id]]);
  assert.equal(r.preguntas.length, 0);
  const lleno = trasResponder(preguntas, preguntas[0], PREV.id, [{ ...TAB, ocupado: true }, PREV]);
  assert.deepEqual(va(lleno), []);
  assert.deepEqual(pide(lleno), [['TAB dic.xlsx', 'reemplaza', TAB.id]]);
});
test('lo que no decía el nombre se sigue preguntando aunque quede un solo lugar', () => {
  const huecos = [TAB, BRU];
  const { preguntas } = repartir([f('a.xlsx'), f('b.xlsx')], huecos);
  const r = trasResponder(preguntas, preguntas[0], TAB.id, huecos);
  assert.deepEqual(va(r), []);
  assert.deepEqual(pide(r), [['b.xlsx', 'nombre', BRU.id]]);
});
test('un casillero con archivo no se pisa: se pregunta', () => {
  assert.deepEqual(pide(repartir([f('BRUTOS.xlsx')], [TAB, { ...BRU, ocupado: true }])), [['BRUTOS.xlsx', 'reemplaza', BRU.id]]);
});
test('dos archivos para el mismo lugar: se elige uno y el otro no se usa', () => {
  const r = repartir([f('BRUTOS 1.xlsx'), f('BRUTOS 2.xlsx')], [TAB, BRU]);
  assert.deepEqual(va(r), []);
  assert.deepEqual(pide(r).map(p => p[1]), ['repetido', 'repetido']);
  const tras = trasResponder(r.preguntas, r.preguntas[0], BRU.id, [TAB, BRU]);
  assert.deepEqual(tras.sobrantes.map(x => x.name), ['BRUTOS 2.xlsx']);
});
test('el mismo reporte para dos controles va a los dos, y el que junta varios los recibe todos', () => {
  assert.deepEqual(va(repartir([f('REND.xlsx')], [REND, RENDS])), [['REND.xlsx', REND.id, RENDS.id]]);
  const r = repartir([f('REND 1.xlsx'), f('REND 2.xlsx')], [REND, RENDS]);
  assert.deepEqual(va(r), [['REND 1.xlsx', RENDS.id], ['REND 2.xlsx', RENDS.id]]);
  assert.deepEqual(pide(r).map(p => p.slice(1)), [['repetido', REND.id], ['repetido', REND.id]]);
});
test('un reporte que no se reconoce por el nombre nunca recibe un archivo solo', () => {
  assert.deepEqual(pide(repartir([f('CATEGORIAS.xlsx')], [TAB, CAT])), [['CATEGORIAS.xlsx', 'nombre', TAB.id, CAT.id]]);
});
test('el formato también decide, y lo que no sirve para nada se devuelve', () => {
  const r = repartir([f('salida.csv'), f('nota.pdf')], [TAB, OXB]);
  assert.deepEqual(va(r), [['salida.csv', OXB.id]], 'es el único lugar que acepta un .csv: el aviso de la sigla lo da el casillero');
  assert.deepEqual(r.rechazados.map(x => x.name), ['nota.pdf']);
});

const campos = fieldsFor('brutos_file'), H = ['LEGAJO', 'SAL_BASE', 'A_CTA_FUT_AUMEN'];
const bien = { legajoColumn: 'LEGAJO', salBaseColumn: 'SAL_BASE', aCuFutAumenColumn: 'A_CTA_FUT_AUMEN' };
const filas = [['1', 1000, 0], ['2', 2000, 0], ['3', 3000, 10]];
const resolver = (o) => [...columnasPorResolver({ fileType: 'brutos_file', fields: campos, headers: H, preview: filas, mapping: bien, autoDetected: false, ...o })];
test('todo resuelto no pregunta nada', () => assert.deepEqual(resolver({}), []));
test('una obligatoria sin columna se pregunta siempre', () => {
  const { aCuFutAumenColumn, ...sin } = bien;
  assert.deepEqual(resolver({ mapping: sin }), [['aCuFutAumenColumn', 'falta']]);
  assert.deepEqual(resolver({ mapping: null }).length, 3);
});
test('una columna confirmada otro mes que este archivo no trae se pregunta', () => {
  assert.deepEqual(resolver({ mapping: { ...bien, salBaseColumn: 'SUELDO' } }), [['salBaseColumn', 'no-esta']]);
});
test('una optativa sin columna se pregunta la primera vez y no todos los meses; si desapareció, sí', () => {
  const tab = { fileType: 'tab_control', fields: fieldsFor('tab_control'), headers: ['EMPLEADO', 'CUIL'], preview: [] };
  assert.ok(columnasPorResolver({ ...tab, mapping: { empleadoColumn: 'EMPLEADO' }, autoDetected: true }).has('cuilColumn'));
  assert.equal(columnasPorResolver({ ...tab, mapping: { empleadoColumn: 'EMPLEADO' }, autoDetected: false }).size, 0);
  assert.equal(columnasPorResolver({ ...tab, mapping: { empleadoColumn: 'EMPLEADO', ccColumn: 'CENTRO' }, autoDetected: false }).get('ccColumn'), 'no-esta');
});
test('declarada ausente no se vuelve a preguntar, salvo que el archivo traiga una que podría ser', () => {
  const mapping = { ...bien, aCuFutAumenColumn: OMITIDO };
  assert.deepEqual(resolver({ mapping }), []);
  assert.deepEqual(resolver({ mapping, omitCandidates: { aCuFutAumenColumn: 'A_CTA_FUT_AUMEN' } }), [['aCuFutAumenColumn', 'volvio']]);
});
test('una columna que trae otra cosa se pregunta aunque el título coincida', () => {
  assert.deepEqual(resolver({ preview: [['1', 'texto', 0], ['2', 'otro', 0], ['3', 'más', 0]] }), [['salBaseColumn', 'contenido']]);
});
test('las parecidas son una ayuda: salen por palabra y no repiten las ya usadas', () => {
  assert.deepEqual(candidatas(['A cuenta de futuros aumentos'], ['LEGAJO', 'A_CTA_FUT_AUMEN', 'AUMENTO_ST'], ['AUMENTO_ST']), ['A_CTA_FUT_AUMEN']);
  assert.deepEqual(candidatas(['Sueldo'], ['LEGAJO', 'CUIL']), []);
});

// ── Lo que encontró la auditoría: números coherentes con el archivo o la columna equivocada ──
test('tres Tabulados y dos lugares: contestar uno no manda los otros dos al mismo casillero', () => {
  const huecos = [TAB, PREV];
  const { preguntas } = repartir([f('TAB oct.xlsx'), f('TAB nov.xlsx'), f('TAB dic.xlsx')], huecos);
  const r = trasResponder(preguntas, preguntas[1], PREV.id, huecos);
  assert.deepEqual(va(r), []);
  assert.deepEqual(pide(r), [['TAB oct.xlsx', 'repetido', TAB.id], ['TAB dic.xlsx', 'repetido', TAB.id]]);
});
test('una palabra común no alcanza para mandar un archivo solo', () => {
  const COSTO = { id: 'rend_x_ee:costo', fileType: 'costo_total_file' }, ESC = { id: 'netos:escala', fileType: 'escala_comercio_file' };
  assert.deepEqual(pide(repartir([f('Centro de Costo x Empleado dic.xlsx')], [TAB, COSTO])), [['Centro de Costo x Empleado dic.xlsx', 'nombre', TAB.id, COSTO.id]]);
  assert.deepEqual(pide(repartir([f('Sueldos diciembre.xlsx')], [TAB, ESC])), [['Sueldos diciembre.xlsx', 'nombre', TAB.id, ESC.id]]);
  assert.deepEqual(va(repartir([f('Costo Total dic.xlsx'), f('Escala dic.xlsx')], [TAB, COSTO, ESC])), [['Costo Total dic.xlsx', COSTO.id], ['Escala dic.xlsx', ESC.id]]);
});
test('los dos Rendimientos de Meta4 van solos, cada uno a su casillero', () => {
  const COSTO = { id: 'rend_x_ee:costo', fileType: 'costo_total_file' };
  assert.deepEqual(va(repartir([f('rendimiento_x_emple 12-2026.xls'), f('rendimiento_ccosto 12-2026.xls')], [TAB, REND, COSTO])),
    [['rendimiento_x_emple 12-2026.xls', COSTO.id], ['rendimiento_ccosto 12-2026.xls', REND.id]]);
  assert.deepEqual(pide(repartir([f('rendimiento_x_emple 12-2026.xls')], [TAB, REND])), [['rendimiento_x_emple 12-2026.xls', 'nombre', TAB.id, REND.id]]);
});
const detectar = (fileType, headers, preview = []) => {
  const mapping = autoDetectFor(fileType)(headers);
  return { mapping, pide: [...columnasPorResolver({ fileType, fields: fieldsFor(fileType), headers, preview, mapping, autoDetected: !!mapping, dudosas: dudosasFor(fileType, headers, mapping) })] };
};
test('el descuento de cochera no se confunde con la cochera de Ganancias', () => {
  const r = detectar('gs_pers_file', ['LEGAJO', '4830-GTOS_PERSONALES', '4899-COCHERA_IG', '8805-DTO_COCHERA']);
  assert.equal(r.mapping.dtoCocheraColumn, '8805-DTO_COCHERA');
  assert.deepEqual(r.pide, []);
  assert.deepEqual(detectar('gs_pers_file', ['LEGAJO', 'GTOS_PERSONALES', '4899-COCHERA_IG']).pide, [['dtoCocheraColumn', 'falta']], 'el código dice que es otro concepto: ni se propone');
});
test('una columna elegida por parecido se muestra; una por su nombre, no', () => {
  assert.deepEqual(detectar('brutos_file', ['LEGAJO', 'SUELDO ANTERIOR', 'A_CTA_FUT_AUMEN']).pide, [['salBaseColumn', 'parecida']]);
  assert.deepEqual(detectar('brutos_file', ['LEGAJO', '1003-SUELDO', '1503-SUELDO', 'A_CTA_FUT_AUMEN']).pide, [], 'el código del catálogo desempata');
  assert.deepEqual(detectar('brutos_file', ['LEGAJO', '1993-SUELDO', '1503-SUELDO', 'A_CTA_FUT_AUMEN']).pide, [['salBaseColumn', 'falta']], 'dos con código ajeno: ninguno se propone');
  assert.deepEqual(detectar('costo_total_file', ['EMPLEADO', 'APELLIDO Y NOMBRE', 'CENTRO_COSTO', 'COSTO MENSUAL']).pide, [['costoTotalColumn', 'parecida']]);
  assert.ok(detectar('costo_total_file', ['EMPLEADO', 'ID_CENTRO_COSTO', 'CENTRO_COSTO']).pide.some(([k, m]) => k === 'costoTotalColumn' && m === 'falta'), 'el centro de costo no es el costo');
  assert.deepEqual(detectar('costo_total_file', ['__EMPTY', 'NOMBRE', 'COSTO TOTAL']).pide, []);
  assert.deepEqual(detectar('brutos_file', ['LEGAJO', 'ID_EMPLEADO', 'SAL_BASE', 'A_CTA_FUT_AUMEN']).pide, [['legajoColumn', 'parecida']]);
});
test('una palabra que dice que es otro reporte pesa más que la sigla', () => {
  assert.deepEqual(va(repartir([f('Rendimiento dic.xlsx')], [TAB, REND])), [['Rendimiento dic.xlsx', REND.id]]);
  for (const n of ['Rendimiento por Empleado dic.xlsx', 'REND x EE.xlsx', 'Tabulado Categorias.xlsx']) {
    assert.deepEqual(pide(repartir([f(n)], [TAB, REND])), [[n, 'nombre', TAB.id, REND.id]]);
  }
});
test('una columna que se había dejado vacía y ahora viene se pregunta', () => {
  const { aCuFutAumenColumn, ...sin } = bien;
  assert.deepEqual(resolver({ mapping: sin, aparecidas: { aCuFutAumenColumn: 'A_CTA_FUT_AUMEN' } }), [['aCuFutAumenColumn', 'aparecio']]);
});
test('en el Rendimiento, la primera columna sólo es el código de centro si no dice otra cosa', () => {
  const resto = ['CENTRO DE COSTO', 'PRECIO', 'RETIROS'];
  for (const primera of ['', '__EMPTY', 'CC', 'ID_CENTRO_COSTO', 'Código CC', 'COD_CENTRO_DE_COSTO', 'CECO', 'C.C.', 'N° CC', 'Código']) assert.deepEqual(dudosasFor('rend_file', [primera, ...resto], autoDetectFor('rend_file')([primera, ...resto])), [], primera);
  for (const primera of ['EMPRESA', 'CONVENIO', 'CENTRO DE TRABAJO']) assert.deepEqual(dudosasFor('rend_file', [primera, ...resto], autoDetectFor('rend_file')([primera, ...resto])), ['ccCodeColumn'], primera);
  assert.deepEqual(dudosasFor('rend_file', resto, autoDetectFor('rend_file')(resto)), ['ccCodeColumn'], 'el nombre del centro no es el código');
});
test('del Tabulado, lo que sólo contiene la palabra se ofrece y no se usa solo', () => {
  const dudosas = (h) => [...dudosasDelTabulado(h, CATALOGO_SEED, autoDetectTabExtraConfig(h))].filter(k => /Nombre|Apellido|Fec|Id/.test(k)).sort();
  assert.deepEqual(dudosas(['EMPLEADO', 'APELLIDO Y NOMBRE', 'FECHA_ALTA', 'Fecha de Baja', 'FEC_PAGO', 'ID_CENTRO_TRAB', 'ID_CATEGORIA']), []);
  assert.deepEqual(dudosas(['EMPLEADO', 'NOMBRE', 'APELLIDO_1', 'NOMBRE_CATEGORIA', 'DESC_CENTRO_TRAB', 'MOTIVO_BAJA']), ['tabFecBajaColumn', 'tabIdCategoriaColumn', 'tabIdCentroTrabColumn']);
  assert.equal(autoDetectTabExtraConfig(['EMPLEADO', 'NOMBRE_EMPRESA', 'NOMBRE', 'APELLIDO']).tabNombreColumn, 'NOMBRE');
  assert.deepEqual(dudosas(['EMPLEADO', 'NOMBRE_EMPRESA', 'APELLIDO']), ['tabNombreColumn']);
});
test('lo que alguien confirmó no se vuelve a mostrar por parecido', () => {
  assert.deepEqual([...columnasPorResolver({ fileType: 'brutos_file', fields: campos, headers: ['LEGAJO', 'BASICO', 'A_CTA_FUT_AUMEN'], preview: [], mapping: { ...bien, salBaseColumn: 'BASICO' }, autoDetected: false, dudosas: ['salBaseColumn'] })], []);
});
test('un «no viene» guardado en una columna que no lo admite se pregunta en vez de romper la lectura', () => {
  assert.deepEqual(resolver({ mapping: { ...bien, legajoColumn: OMITIDO } }), [['legajoColumn', 'falta']]);
});
console.log(`${ok} ok`);
