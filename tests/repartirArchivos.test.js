// repartirArchivos.test.js — Qué archivo va a qué casillero, y qué columnas se preguntan (D-165)
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.document = { addEventListener: () => {} };
globalThis.Dexie = Dexie;
const { losQueCambia, lugaresDe, nombreSinFecha, repartir, respuestasDe, sePuedeRecordar, trasResponder } = await import('./js/ui/repartirArchivos.js');
const { columnasPorResolver, candidatas } = await import('./js/ui/columnasPorResolver.js');
const { fieldsFor, autoDetectFor, dudosasFor, mismoReporteQue, tabuladosDelMes } = await import('./js/ui/fileTypes.js');
const { autoDetectTabExtraConfig, dudosasDelTabulado } = await import('./js/ui/controlsWizard.js');
const { periodoDelNombre } = await import('./js/utils/dates.js');
const { periodoDeLasLiquidaciones } = await import('./js/parsers/tabuladoHtml.js');
const { correccionPara } = await import('./js/ui/fileUpload.js');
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
  assert.deepEqual(tras.sobrantes.map(x => [x.file.name, ...x.candidatos]), [['BRUTOS 2.xlsx', BRU.id]]);
});
test('el mismo reporte para dos controles va a los dos, y el que junta varios los recibe todos', () => {
  assert.deepEqual(va(repartir([f('REND.xlsx')], [REND, RENDS])), [['REND.xlsx', REND.id, RENDS.id]]);
  const r = repartir([f('REND 1.xlsx'), f('REND 2.xlsx')], [REND, RENDS]);
  assert.deepEqual(va(r), [['REND 1.xlsx', RENDS.id], ['REND 2.xlsx', RENDS.id]]);
  assert.deepEqual(pide(r).map(p => p.slice(1)), [['repetido', REND.id], ['repetido', REND.id]]);
});
test('un reporte que no se reconoce por el nombre nunca recibe un archivo solo', () => {
  const NOM = { id: 'agrupadores:nomina', fileType: 'nomina_maestra' };
  assert.deepEqual(pide(repartir([f('NOMINA.xlsx')], [TAB, NOM])), [['NOMINA.xlsx', 'nombre', TAB.id, NOM.id]]);
});
test('los nombres con los que el equipo guarda los reportes van solos a su lugar', () => {
  const casos = {
    brutos_file: ['01- Reporte bruto 05-2026.xlsx'], gs_pers_file: ['01- Gastos personales y dto cochera 05-2026.xlsx'],
    nr_file: ['01- Reporte NR 05-2026 NUEVO.xlsx'], cat_empleados: ['report_categoria_x_ccosto 05-2026.xls'],
    acumuladores_file: ['repacumuladores.20261126.042853.539.xlsx'], tab_control: ['TABU 04.xlsx', '01- Tabulado completo 05-2026.xlsx'],
    totales_concepto_file: ['totalesconcepto.20261130.024958.817.xls', 'POP Totales Conceptos 2da Quinc. 11-2026.xlsx', 'SIASA - Totales por conceptos 11-2026.xlsx'],
    novedades_axton_file: ['Novedades FC.xlsx'], f2_armado_file: ['F2_EMPRESA SA _ FUERA DE CONVENIO.xlsx'],
  };
  const lugares = Object.keys(casos).map(t => ({ id: t, fileType: t }));
  for (const [tipo, nombres] of Object.entries(casos)) for (const n of nombres) assert.deepEqual(va(repartir([f(n)], lugares)), [[n, tipo]]);
});
test('una planilla de novedades que ya es el importador se pregunta', () => {
  const NOV = { id: 'n:novedades', fileType: 'novedades_axton_file' }, F2 = { id: 'n:f2Armado', fileType: 'f2_armado_file' };
  for (const n of ['novedades jornales p import.xlsx', 'Importar novedades.xlsx']) assert.deepEqual(pide(repartir([f(n)], [NOV, F2])).map(p => p[1]), ['nombre'], n);
  assert.deepEqual(va(repartir([f('Importador de novedades 11-2026.xlsx')], [NOV, F2])), [['Importador de novedades 11-2026.xlsx', F2.id]]);
});
test('dos controles que leen el mismo archivo con otro lector lo reciben los dos, también al contestar', () => {
  const GTN = { id: 'gtn:tab', fileType: 'tab_axton_gtn_file' }, CRU = { id: 'nov:tab', fileType: 'tab_axton_cruce_file' };
  const PRE = { id: 'pop:prev', fileType: 'tab_axton_prev_file' };
  assert.deepEqual(va(repartir([f('Tabulado.xlsx')], [GTN, CRU])), [['Tabulado.xlsx', GTN.id, CRU.id]]);
  const { preguntas } = repartir([f('Tabulado 1q.xlsx'), f('Tabulado 2q.xlsx')], [PRE, GTN, CRU]);
  assert.deepEqual(lugaresDe(preguntas[1], CRU.id, [PRE, GTN, CRU]), [CRU.id, GTN.id]);
  assert.deepEqual(va(trasResponder(preguntas, preguntas[0], PRE.id, [PRE, GTN, CRU])), [['Tabulado 2q.xlsx', GTN.id, CRU.id]]);
  assert.deepEqual(va(trasResponder(preguntas, preguntas[1], CRU.id, [PRE, GTN, CRU])), [['Tabulado 1q.xlsx', PRE.id]]);
});
test('un reporte conocido que ningún control pide queda afuera sin preguntar; uno desconocido se pregunta', () => {
  const r = repartir([f('BRUTOS.xlsx'), f('contacred.20261201.xlsx'), f('datos.xlsx')], [TAB, BRU]);
  assert.deepEqual(r.afuera.map(x => x.name), ['contacred.20261201.xlsx']);
  assert.deepEqual(pide(r).map(p => p[0]), ['datos.xlsx']);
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
  // Dos títulos para el mismo dato: se pregunta, y la que se propone es la de siempre (A-6).
  const dos = (...otras) => { const h = ['', 'CENTRO COSTO', 'PRECIO', 'PROVISION MES', 'CARGAS SOCIALES', ...otras]; return dudosasFor('rend_file', h, autoDetectFor('rend_file')(h)); };
  assert.deepEqual(dos(), [], 'uno de cada uno no se pregunta');
  assert.deepEqual(dos('PROVISION SAC MES'), ['provMesColumn']);
  assert.deepEqual(dos('Cargas Sociales (sin SAC)', 'CENTRO DE COSTO'), ['ccNameColumn', 'cargasColumn']);
  assert.equal(autoDetectFor('rend_file')(['', 'CENTRO COSTO', 'PRECIO', 'PROVISION MES', 'PROVISION SAC MES']).provMesColumn, 'PROVISION MES');
  // El Tabulado con el número y el nombre en dos columnas que se llaman casi igual (A-12).
  for (const tipo of ['tab_control', 'tab_prev_file']) {
    const pide = (h) => dudosasFor(tipo, h, autoDetectFor(tipo)(h));
    assert.deepEqual(pide(['ID_EMPLEADO', 'EMPLEADO', '1003-SUELDO']), ['empleadoColumn']);
    for (const una of ['EMPLEADO', 'Legajo', 'ID_EMPLEADO']) assert.deepEqual(pide([una, 'APELLIDO Y NOMBRE', '1003-SUELDO']), [], una);
  }
  assert.equal(autoDetectFor('tab_control')(['ID_EMPLEADO', 'EMPLEADO']).empleadoColumn, 'EMPLEADO', 'el orden no cambia');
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
test('el Tabulado de ahora y el anterior van solos si los nombres dicen la fecha', () => {
  const VA = [PREV, TAB];
  assert.deepEqual(va(repartir([f('Tabulado 11-2026.xlsx'), f('Tabulado 10-2026 v3.xlsx')], VA)), [['Tabulado 10-2026 v3.xlsx', PREV.id], ['Tabulado 11-2026.xlsx', TAB.id]]);
  assert.deepEqual(va(repartir([f('Tabulado enero 2027.xlsx'), f('Tabulado diciembre 2026.xlsx')], VA)), [['Tabulado diciembre 2026.xlsx', PREV.id], ['Tabulado enero 2027.xlsx', TAB.id]]);
  assert.deepEqual(va(repartir([f('Tabulado 2da Quinc. 11-2026.xlsx'), f('Tabulado 1era Quinc. 11-2026.xlsx')], VA)).map(x => x[1]), [PREV.id, TAB.id]);
  for (const nombres of [['Tabulado 11-2026.xlsx', 'Tabulado.xlsx'], ['Tabulado 11-2026.xlsx', 'Tabulado 11-2026 v2.xlsx'], ['Tabulado 11-2026.xlsx'], ['Tabulado 09-2026.xlsx', 'Tabulado 10-2026.xlsx', 'Tabulado 11-2026.xlsx']]) {
    assert.equal(repartir(nombres.map(f), VA).preguntas.length, nombres.length, nombres.join());
  }
  assert.equal(repartir([f('Tabulado 11-2026.xlsx'), f('Tabulado 10-2026.xlsx')], [PREV, { ...TAB, ocupado: true }]).preguntas.length, 2, 'uno de los dos lugares ya tiene archivo');
  const OTRA = { id: 'rend_vs_tabu:otra', fileType: 'tab_otra_empresa_file' };
  assert.equal(repartir([f('Tabulado 11-2026.xlsx'), f('Tabulado 10-2026.xlsx')], [TAB, OTRA]).preguntas.length, 2, 'otra empresa no es el mes anterior');
});
test('el mes que dice un nombre', () => {
  for (const [n, p, q = null] of [['REND 11-2026 v3.xls', '2026-11'], ['x 2026_11.xlsx', '2026-11'], ['liq 5.2026', '2026-05'], ['Noviembre 2026', '2026-11'], ['Setiembre de 2026', '2026-09'], ['templates 2q 11-2026', '2026-11', 2]]) {
    assert.deepEqual(periodoDelNombre(n), { period: p, quincena: q }, n);
  }
  for (const n of ['Liquidaciones.20261126.115151', '5_2026_11_GTN', 'mes 04-06 v3', 'REND 04', '', null]) assert.equal(periodoDelNombre(n), null, n);
});
test('lo que se contestó otro mes no se vuelve a preguntar, salvo que haya dos con ese nombre', () => {
  const sabe = (file) => (nombreSinFecha(file.name) === '01 EMPRESA MES' ? 'tab_control' : null);
  assert.deepEqual(va(repartir([f('01 empresa mes 05-06 v2.xlsx')], [TAB, BRU], sabe)), [['01 empresa mes 05-06 v2.xlsx', TAB.id]]);
  assert.equal(repartir([f('01 empresa mes 05-06.xlsx'), f('01 empresa mes 04-06.xlsx')], [TAB, BRU], sabe).preguntas.length, 2);
  assert.deepEqual(pide(repartir([f('01 empresa mes 05-06.xlsx')], [GSP, BRU], sabe)), [['01 empresa mes 05-06.xlsx', 'nombre', GSP.id, BRU.id]], 'ese reporte no se pide hoy');
  assert.deepEqual(va(repartir([f('BRUTOS dic.xlsx')], [TAB, BRU], () => 'tab_control')), [['BRUTOS dic.xlsx', BRU.id]], 'el nombre que ya dice qué es manda');
  assert.equal(nombreSinFecha('02 empresa mes 05-06.xlsx'), '02 EMPRESA MES', 'el número suelto distingue empresas');
  assert.equal(nombreSinFecha('repacumuladores.20261026.100522.744.xlsx'), 'REPACUMULADORES');
  assert.equal(nombreSinFecha('diciembre 2026.xlsx'), '');
});
test('no se recuerda lo que cambia de un mes a otro', () => {
  const p = (name, motivo, ...h) => ({ file: f(name), motivo, candidatos: h.map(x => x.id) });
  assert.equal(sePuedeRecordar(p('empresa uno.xlsx', 'nombre', TAB, BRU), TAB.id, [TAB, BRU]), true);
  assert.equal(sePuedeRecordar(p('empresa uno.xlsx', 'nombre', TAB, PREV), PREV.id, [TAB, PREV]), false);
  assert.equal(sePuedeRecordar(p('TAB uno.xlsx', 'varios', TAB, PREV), TAB.id, [TAB, PREV]), false);
  assert.equal(sePuedeRecordar(p('BRUTOS.xlsx', 'repetido', BRU), BRU.id, [BRU]), false);
  assert.equal(sePuedeRecordar(p('12-2026.xlsx', 'nombre', TAB, BRU), TAB.id, [TAB, BRU]), false);
});
test('los Tabulados del mes son uno por empresa, sin el del mes anterior', () => {
  assert.ok(mismoReporteQue('tab_prev_file').includes('tab_control'));
  assert.deepEqual(tabuladosDelMes(['tab_control', 'tab_otra_empresa_file', 'tab_empresa2_file', 'tab_prev_file', 'tab_netos_prev_file', 'brutos_file'].map(fileType => ({ fileType }))).map(x => x.fileType),
    ['tab_control', 'tab_otra_empresa_file', 'tab_empresa2_file']);
});

// ── Lo que encontró la auditoría de esos cambios ──
test('el anterior se reconoce solo si es el mismo archivo del mes de antes', () => {
  const VA = [PREV, TAB];
  for (const nombres of [
    ['Tabulado 11-2026.xlsx', 'Tabulado ajuste 10-2026.xlsx'], ['Tabulado Banfield 11-2026.xlsx', 'Tabulado Taladro 10-2026.xlsx'],
    ['Tabulado 11-2026.xlsx', 'Tabulado 11-2025.xlsx'], ['Tabulado 11-2026.xlsx', 'Tabulado 09-2026.xlsx'],
    ['Tabulado 1q 11-2026.xlsx', 'Tabulado 11-2026.xlsx'], ['Tabulado 1q 10-2026.xlsx', 'Tabulado 1q 11-2026.xlsx'],
    ...['2ª quincena', '2da quinc', 'segunda quincena', '02 quincena', 'Q2', 'quincena 2', '2nda quincena', '2-quincena', '2da quincena'].map(q => [`Tabulado ${q} 10-2026.xlsx`, `Tabulado ${q} 11-2026.xlsx`]),
    ['Tabulado octubre 02-12-2026.xlsx', 'Tabulado noviembre 30-11-2026.xlsx'], ['Tabulado Oct 2026-12-01.xlsx', 'Tabulado Nov 2026-11-30.xlsx'],
  ]) assert.equal(repartir(nombres.map(f), VA).preguntas.length, 2, nombres.join());
  assert.deepEqual(va(repartir([f('Tabulado 1q 12-2026.xlsx'), f('Tabulado 2q 11-2026.xlsx')], VA)).map(x => x[1]), [PREV.id, TAB.id]);
});
test('una fecha con día es de cuándo se bajó, y un mes escrito que no coincide anula al del número', () => {
  for (const n of ['Tabulado 02-12-2026', 'Tabulado 2026-12-01', 'Empresa_01_11_2026', 'Tabulado octubre 12-2026', 'Tabulado Oct 12-2026',
    'Tabulado 02 12 2026', 'Tabulado 2 de diciembre 2026', 'Tabulado 2-diciembre-2026', 'Tabulado 02-12.2026', 'Tabulado 02_12-2026', 'Tabulado 2026 12 02']) assert.equal(periodoDelNombre(n), null, n);
  assert.equal(periodoDelNombre('Tabulado octubre 10-2026').period, '2026-10');
  assert.equal(periodoDelNombre('Marval marzo-2026').period, '2026-03');
});
test('el número de la empresa no es parte de la fecha', () => {
  for (const [a, b] of [['Empresa_01_11_2026', 'Empresa_02_11_2026'], ['1001 liquidacion 11-2026', '1002 liquidacion 11-2026'], ['Sucursal 01-02', 'Sucursal 01-03'], ['Sucursal 01-25', 'Sucursal 01-26'],
    ['Banfield 11-2026_01', 'Banfield 11-2026_02'], ['Empresa 11-2026-01', 'Empresa 11-2026-02'], ['Empresa 1 2026', 'Empresa 2 2026'], ['Empresa_2026_01_01', 'Empresa_2026_01_02'], ['Empresa V1', 'Empresa V2'], ['Empresa 2001', 'Empresa 2002']]) {
    assert.notEqual(nombreSinFecha(`${a}.xlsx`), nombreSinFecha(`${b}.xlsx`));
  }
  for (const [a, b] of [['01 empresa mes 04-06 v3', '01 empresa mes 05-06'], ['datos 11-2026', 'datos_12-2026'], ['datos noviembre 2026', 'datos 2026_12'], ['datos setiembre', 'datos nov 2026 v2']]) {
    assert.equal(nombreSinFecha(`${a}.xlsx`), nombreSinFecha(`${b}.xlsx`));
  }
});
test('lo recordado no decide solo entre el mes actual y el anterior', () => {
  assert.deepEqual(pide(repartir([f('empresa uno 10-2026.xlsx')], [TAB, PREV, BRU], () => 'tab_control')), [['empresa uno 10-2026.xlsx', 'nombre', TAB.id, PREV.id, BRU.id]]);
  assert.deepEqual(pide(repartir([f('empresa uno.xlsx')], [{ ...TAB, ocupado: true }, BRU], () => 'tab_control')), [['empresa uno.xlsx', 'nombre', TAB.id, BRU.id]], 'con el lugar ocupado se ofrecen todos: lo recordado puede estar mal');
  assert.deepEqual(pide(repartir([f('uno.xlsx'), f('dos.xlsx')], [TAB, BRU], () => 'tab_control')).map(p => p.slice(1)), [['nombre', TAB.id, BRU.id], ['nombre', TAB.id, BRU.id]]);
});
test('contestar por un lugar libre no cambia el archivo que ya tiene otro control', () => {
  const huecos = [{ ...REND, ocupado: true }, { ...RENDS, ocupado: true }, { id: 'otro:rend', fileType: 'rend_file' }, BRU];
  const p = { file: f('datos.xlsx'), motivo: 'nombre', candidatos: huecos.map(h => h.id) };
  assert.deepEqual(respuestasDe(p, huecos), [{ ids: [REND.id], accion: 'cambia' }, { ids: [RENDS.id], accion: 'suma' }, { ids: ['otro:rend'], accion: '' }, { ids: [BRU.id], accion: '' }]);
  assert.deepEqual(lugaresDe(p, 'otro:rend', huecos), ['otro:rend']);
  const cambio = { file: f('REND.xlsx'), motivo: 'reemplaza', candidatos: [REND.id, 'otro:rend'] };
  assert.deepEqual(lugaresDe(cambio, REND.id, huecos.map(h => ({ ...h, ocupado: true }))), [REND.id, 'otro:rend'], 'si la pregunta es si se cambia, se cambian los dos');
});
test('un nombre que puede ser uno de los que se piden se pregunta en vez de quedar afuera', () => {
  const CRU = { id: 'nov:tab', fileType: 'tab_axton_cruce_file' }, IMP = { id: 'nov:f2', fileType: 'f2_cruce_file' }, LIQ = { id: 'vac:liq', fileType: 'liquidaciones_vac_file' };
  for (const n of ['Liquidaciones.20261126.115151.539.xls', 'Novedades 11-2026.xlsx']) {
    const r = repartir([f(n)], [CRU, IMP]);
    assert.deepEqual([r.afuera.length, ...pide(r)], [0, [n, 'nombre', CRU.id, IMP.id]]);
  }
  assert.deepEqual(va(repartir([f('Liquidaciones.20261126.115151.539.xlsx')], [LIQ, TAB])), [['Liquidaciones.20261126.115151.539.xlsx', LIQ.id]]);
  for (const n of ['Neto a bruto 11-2026.xlsx', 'Escala categorias.xlsx', 'Tabulado por categoria 11-2026.xlsx', 'Costo bruto.xlsx', 'Novedades cambio de categoria.xlsx']) assert.deepEqual(va(repartir([f(n)], [TAB, BRU, CAT])), [], n);
});
test('el mes de las liquidaciones: todas tienen que decir el mismo, salvo el ajuste', () => {
  for (const [l, p] of [
    [['Mensual Noviembre 2026 (Mensuales 11-2026)', 'Liq. Ajuste Noviembre 2026 (Ajustes Mens. 10-2026)', 'Ajuste sueldo Octubre - (c)'], '2026-11'],
    [['Mensual - (c)', 'Liq. Final Octubre 2026 (Finales 10-2026)'], null],
    [['Mensual (Mensuales 11-2026)', 'Anticipo Diciembre 2026 (Anticipos 12-2026)'], null],
    [['Mensual (Mensuales 11-2026)'], '2026-11'], [['Mensual Noviembre 2026 (Mensuales 10-2026)'], null], [[''], null], [['Liq. Ajuste (Ajustes Mens. 10-2026)'], null],
  ]) assert.equal(periodoDeLasLiquidaciones(l), p, l.join());
});
test('corregir una columna corrige también al archivo que usaba la misma, y sólo a ése', () => {
  const cambio = { antes: { ccColumn: 'DEPTO', cuilColumn: 'CUIL' }, ahora: { ccColumn: 'CENTRO', cuilColumn: 'CUIL' } };
  assert.deepEqual(correccionPara(cambio, { ccColumn: 'DEPTO', puestoColumn: 'P' }, ['DEPTO', 'CENTRO', 'P']), { mapping: { ccColumn: 'CENTRO', puestoColumn: 'P' }, noTrae: [] });
  assert.equal(correccionPara(cambio, { ccColumn: 'SECTOR' }, ['SECTOR', 'CENTRO']).mapping, null, 'eligió otra: no se toca');
  assert.deepEqual(correccionPara(cambio, { ccColumn: 'DEPTO' }, ['DEPTO']), { mapping: null, noTrae: ['CENTRO'] });
  assert.equal(correccionPara(cambio, null, []).mapping, null);
});
test('con el reporte ya cargado, el que llega puede ser el corregido: cambiarlo vale para todos los controles que lo piden', () => {
  const huecos = [{ ...REND, ocupado: true, cargado: true, archivos: ['REND.xlsx'] }, { ...RENDS, ocupado: true, cargado: true, archivos: ['REND.xlsx'] }];
  const r = repartir([f('REND nuevo.xlsx')], huecos);
  assert.deepEqual([va(r), pide(r)], [[], [['REND nuevo.xlsx', 'reemplaza', REND.id, RENDS.id]]]);
  const [p] = r.preguntas;
  assert.deepEqual(respuestasDe(p, huecos), [{ ids: [REND.id, RENDS.id], accion: 'cambia' }, { ids: [RENDS.id], accion: 'suma' }]);
  assert.deepEqual(lugaresDe(p, REND.id, huecos, 'cambia'), [REND.id, RENDS.id]);
  assert.deepEqual(lugaresDe(p, RENDS.id, huecos, 'suma'), [RENDS.id]);
});
test('un casillero que junta varios suma las partes, y pregunta si vuelve uno que se llama igual', () => {
  const cargado = { ...RENDS, ocupado: true, cargado: true, archivos: ['REND 1.xlsx'] };
  assert.deepEqual(va(repartir([f('REND 2.xlsx')], [cargado])), [['REND 2.xlsx', RENDS.id]]);
  for (const n of ['REND 1.xlsx', 'rend 1 (2).xlsx']) assert.deepEqual(pide(repartir([f(n)], [cargado])), [[n, 'reemplaza', RENDS.id]]);
  assert.deepEqual(va(repartir([f('REND 1.xlsx')], [{ ...cargado, cargado: false }])), [['REND 1.xlsx', RENDS.id]], 'mientras se lee no se pregunta');
  const dos = repartir([f('REND 3.xlsx'), f('REND 4.xlsx')], [REND, cargado]);
  assert.deepEqual(pide(dos).map(p => p.slice(1)), [['repetido', REND.id], ['reemplaza', RENDS.id], ['repetido', REND.id], ['reemplaza', RENDS.id]]);
});
test('«cambia» en un casillero de varios saca el que se llama igual, y nunca uno que entró mientras se preguntaba', () => {
  const con = (...archivos) => ({ ...RENDS, ocupado: true, cargado: true, archivos });
  const p = { file: f('REND dic (1).xlsx'), motivo: 'reemplaza', candidatos: [RENDS.id] };
  assert.deepEqual(losQueCambia(p, con('REND oct.xlsx', 'REND nov.xlsx', 'REND dic.xlsx')), ['REND dic.xlsx']);
  assert.deepEqual(losQueCambia(p, con('REND 1.xlsx', 'REND 2.xlsx')), ['REND 1.xlsx', 'REND 2.xlsx'], 'sin uno que se llame igual, todos: el botón dice cuántos');
  const esperando = { ...p, entraron: new Map([[RENDS.id, ['REND nuevo.xlsx', 'REND dic (2).xlsx']]]) };
  assert.deepEqual(losQueCambia(esperando, con('REND 1.xlsx', 'REND nuevo.xlsx')), ['REND 1.xlsx']);
  assert.deepEqual(losQueCambia(esperando, con('REND oct.xlsx', 'REND dic (2).xlsx')), [], 'otra versión del mismo que llegó junta: no saca octubre');
  assert.deepEqual(losQueCambia({ ...p, entraron: new Map([[REND.id, ['REND nuevo.xlsx']]]) }, { ...REND, ocupado: true, archivos: ['REND nuevo.xlsx'] }), ['REND nuevo.xlsx'], 'donde va uno solo, siempre se cambia');
  assert.deepEqual(respuestasDe(esperando, [con('REND nuevo.xlsx')]), [{ ids: [RENDS.id], accion: 'suma' }], 'sin nada para cambiar, sólo se suma');
});
test('el que se queda sin lugar dice en cuál, aunque el mismo archivo se siga preguntando para otro control', () => {
  const huecos = [REND, { ...RENDS, ocupado: true, cargado: true, archivos: ['REND 01.xlsx'] }];
  const { preguntas } = repartir([f('REND 01.xlsx'), f('REND 03.xlsx')], huecos);
  const r = trasResponder(preguntas, preguntas[0], REND.id, huecos, '');
  assert.deepEqual(r.sobrantes.map(x => [x.file.name, ...x.candidatos]), [['REND 03.xlsx', REND.id]]);
  assert.deepEqual(pide(r), [['REND 01.xlsx', 'reemplaza', RENDS.id], ['REND 03.xlsx', 'reemplaza', RENDS.id]]);
});
test('«Catalogo de Empleados» es el Reporte de Categorías: no va solo al Catálogo de conceptos', () => {
  const CATA = { id: 'catalogo', fileType: 'concept_catalog' };
  assert.deepEqual(pide(repartir([f('Catalogo de Empleados 12-2026.xlsx')], [CAT, CATA])), [['Catalogo de Empleados 12-2026.xlsx', 'nombre', CAT.id, CATA.id]]);
  assert.deepEqual(va(repartir([f('Catalogo de conceptos.xlsx')], [CAT, CATA])), [['Catalogo de conceptos.xlsx', CATA.id]]);
});
console.log(`${ok} ok`);
