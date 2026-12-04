// meta4PaqueteControl.test.js — Lector del paquete de Meta4 y los controles 01,
// 02, 04, 05, 06, 07, 16, 17 y 18 que corren sobre él, con la lógica de la v3 del
// script y los parámetros por cliente (specs/importador-paquete-meta4.md §12).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteControl.test.js
//
// Datos inventados: legajos 1 a 5, empresas A y B, importes redondos. El CSV se
// escribe como lo escribe el portero (`csv.writer` de Python): `;`, BOM, punto
// decimal, fechas con hora.

globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const {
  parseCsvPaquete, crearLectorCsv, numPaquete, fechaPaquete, tablaDeArchivo, columnasFaltantes, leerResumen,
} = await import('./js/parsers/meta4PaqueteParser.js');
const {
  armarPaquete, evaluarNecesidades, mesMas, cbuValido,
  runM4pNetos, runM4pVacaciones, runM4pBancarios, runM4pDotacion, summarizeM4pNetos,
  runM4pSobregiros, runM4pVencimientos, runM4pNetosImposibles, runM4pNegativos, summarizeM4pVencimientos,
} = await import('./js/controls/meta4Paquete.js');
const { leerCarga, clienteCoincide } = await import('./js/parsers/meta4PaqueteParser.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const cerca = (a, b) => Math.abs(a - b) < 1e-9;

// ── Lector ───────────────────────────────────────────────────────────────────

{
  const { headers, rows } = parseCsvPaquete('﻿A;B;C\r\n1;"x;y";"di ""hola"""\r\n2;"dos\nlíneas";\r\n');
  assert('el BOM no queda pegado al primer encabezado', headers[0] === 'A');
  assert('un campo entre comillas puede traer ;', rows[0].B === 'x;y');
  assert('las comillas duplicadas se leen como una', rows[0].C === 'di "hola"');
  assert('un campo entre comillas puede traer un salto de línea', rows[1].B === 'dos\nlíneas');
  assert('el último campo vacío queda vacío', rows[1].C === '');
  assert('dos filas de datos', rows.length === 2);
}

{
  // El acumulado grande se lee por partes: un corte puede caer en cualquier
  // lado, incluso entre las dos comillas de una comilla escapada.
  const texto = '\uFEFFA;B\r\n1;"di ""hola"";x"\r\n2;"a\nb"\r\n\r\n3;fin';
  const enteros = [];
  const l1 = crearLectorCsv(r => enteros.push(r)); l1.push(texto); l1.end();
  let todosIguales = true;
  for (let corte = 1; corte < texto.length; corte++) {
    const partes = [];
    const l = crearLectorCsv(r => partes.push(r));
    l.push(texto.slice(0, corte)); l.push(texto.slice(corte)); l.end();
    if (JSON.stringify(partes) !== JSON.stringify(enteros)) { todosIguales = false; break; }
  }
  assert('lector por partes: da lo mismo cortando en cualquier posición', todosIguales);
  assert('lector por partes: comillas escapadas, ; y saltos adentro, línea vacía salteada',
    JSON.stringify(enteros) === JSON.stringify([['A', 'B'], ['1', 'di "hola";x'], ['2', 'a\nb'], ['3', 'fin']]), enteros);
}
assert('numPaquete: "150.000" es ciento cincuenta (punto decimal de Python), no ciento cincuenta mil', numPaquete('150.000') === 150);
assert('numPaquete: negativo con decimales', numPaquete('-1234.5600') === -1234.56);
assert('numPaquete: vacío es null, no 0', numPaquete('') === null);
assert('numPaquete: coma decimal es ilegible (null), no se adivina', numPaquete('1.234,56') === null);
assert('fechaPaquete: corta la hora', fechaPaquete('2026-11-25 00:00:00') === '2026-11-25');
assert('fechaPaquete: vacío es null', fechaPaquete('') === null);
assert('tablaDeArchivo: el nombre del CSV es la tabla', tablaDeArchivo('Piano/acumulado_largo.csv') === 'acumulado_largo');
assert('tablaDeArchivo: resumen.json', tablaDeArchivo('RESUMEN.JSON') === 'resumen');
assert('tablaDeArchivo: otro archivo no es tabla', tablaDeArchivo('notas.txt') === null);
assert('columnasFaltantes no distingue mayúsculas', columnasFaltantes('formas_pago', ['id_forma_pago', 'N_FORMA_PAGO']).length === 0);
assert('columnasFaltantes dice cuál falta', columnasFaltantes('formas_pago', ['ID_FORMA_PAGO']).join() === 'N_FORMA_PAGO');
{
  const r = leerResumen('﻿{"cliente":"BANFIELD","periodo":"202611","meses_acumulado":2,"errores":[]}');
  assert('resumen.json: AAAAMM pasa a AAAA-MM', r.period === '2026-11');
  assert('resumen.json: meses del acumulado', r.mesesAcumulado === 2);
}
assert('mesMas cruza el año', mesMas('2026-01', -1) === '2025-12' && mesMas('2026-12', 1) === '2027-01');

// ── El paquete de prueba ─────────────────────────────────────────────────────

const ENC_ACUM = 'legajo;fec_pago;fec_imputacion;tp_pago;tp_imput;tabla;columna;id_concepto;nombre;tipo_concepto;valor;sociedad';
const acum = (leg, pago, imput, col, valor) => `${leg};${pago} 00:00:00;${imput} 00:00:00;1;1;M4T_ACUMULADO_RL;${col};;;;${valor};S1`;
const csv = (lineas) => '﻿' + lineas.join('\r\n') + '\r\n';

const ARCHIVOS = {
  'acumulado_largo.csv': csv([
    ENC_ACUM,
    // 1: dos pagas en noviembre, que se SUMAN (600 + 500 = 1100 contra 1000: +10 %).
    // Historia de julio a septiembre: el 01 mira la habitualidad de 3 meses
    // antes del mes anterior, así que el paquete tiene que traer 5 meses.
    acum('1', '2026-07-28', '2026-07-01', 'IMP_NETO', '1000.0000'),
    acum('1', '2026-08-28', '2026-08-01', 'IMP_NETO', '1000.0000'),
    acum('1', '2026-09-28', '2026-09-01', 'IMP_NETO', '1000.0000'),
    acum('1', '2026-10-28', '2026-10-01', 'IMP_NETO', '1000.0000'),
    acum('1', '2026-11-15', '2026-11-01', 'IMP_NETO', '600.0000'),
    acum('1', '2026-11-28', '2026-11-01', 'IMP_NETO', '500.0000'),
    acum('1', '2026-11-28', '2026-11-01', 'CANT_VACP', '14.000'),
    acum('1', '2026-11-28', '2026-11-01', 'CANT_VACD', '-14.000'),
    // 2: 1000 del mes más 300 imputados a octubre (retroactivo): +30 %, sin el
    // retro queda en 0 %.
    acum('2', '2026-10-28', '2026-10-01', 'IMP_NETO', '1000.0000'),
    acum('2', '2026-11-28', '2026-11-01', 'IMP_NETO', '1000.0000'),
    acum('2', '2026-11-28', '2026-10-01', 'IMP_NETO', '300.0000'),
    acum('2', '2026-11-28', '2026-11-01', 'CANT_VACP', '10.000'),
    // 3: alta del mes.
    acum('3', '2026-11-28', '2026-11-01', 'IMP_NETO', '800.0000'),
    // 4: baja el 31/10, la final se paga el 05/11 con la fila de la empresa ya cerrada.
    acum('4', '2026-10-28', '2026-10-01', 'IMP_NETO', '1000.0000'),
    acum('4', '2026-11-05', '2026-10-01', 'IMP_NETO', '200.0000'),
    // 5: de la empresa B: con el corte por A no tiene que aparecer.
    acum('5', '2026-10-28', '2026-10-01', 'IMP_NETO', '5000.0000'),
    acum('5', '2026-11-28', '2026-11-01', 'IMP_NETO', '5000.0000'),
    // Fila del acumulado por concepto (sin columna): se ignora.
    '1;2026-11-28 00:00:00;2026-11-01 00:00:00;1;1;M4T_ACUMULADO_RC;;9000;LIQUIDO;;99999.0000;S1',
  ]),
  'rl_columnas.csv': csv(['tabla;columna', ...['IMP_NETO', 'CANT_VACP', 'CANT_VACD', 'IMP_SUELDO', 'IMP_PREMIO', 'IMP_ANTIC', 'IMP_DTOANT']
    .map(c => `M4T_ACUMULADO_RL;${c}`)]),
  'conceptos.csv': csv(['ID_CONCEPTO;NOMBRE_LARGO;N_ACUMULADO', '9000;LIQUIDO;IMP_NETO', '3550;DIAS VACACIONES;CANT_VACP',
    '450;DTO VACACIONES;CANT_VACD', '1000;SUELDO BASICO;IMP_SUELDO', '1500;PREMIO;IMP_PREMIO', '1900;ANTICIPO DE HABERES;IMP_ANTIC',
    '8900;DTO ANTICIPO HABERES;IMP_DTOANT']),
  // Total 1 = Haberes, 2 = Descuentos. El bitmap SALIDA_TOTAL dice a qué total suma cada concepto.
  'totales.csv': csv(['ID_TOTAL;N_TOTAL', '1;Haberes', '2;Descuentos']),
  'normas.csv': csv(['ID_CONCEPTO;FEC_INICIO_VALIDEZ;FEC_FIN_VALIDEZ;SALIDA_TOTAL;ID_TOTAL',
    '1000;2020-01-01 00:00:00;;10;', '1500;2020-01-01 00:00:00;;10;', '1900;2020-01-01 00:00:00;;10;', '8900;2020-01-01 00:00:00;;01;']),
  'hist_empresas.csv': csv([
    'ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_INICIO;FEC_FIN;ID_EMPRESA',
    '1;2020-01-01 00:00:00;2020-01-01 00:00:00;;A',
    '2;2020-01-01 00:00:00;2020-01-01 00:00:00;;A',
    '3;2026-11-03 00:00:00;2026-11-03 00:00:00;;A',
    '4;2020-01-01 00:00:00;2020-01-01 00:00:00;2026-10-31 00:00:00;A',
    '5;2020-01-01 00:00:00;2020-01-01 00:00:00;;B',
  ]),
  'fases_alta.csv': csv([
    'ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_BAJA',
    '1;2020-01-01 00:00:00;', '2;2020-01-01 00:00:00;', '3;2026-11-03 00:00:00;',
    '4;2020-01-01 00:00:00;2026-10-31 00:00:00', '5;2020-01-01 00:00:00;',
  ]),
  'formas_pago.csv': csv(['ID_FORMA_PAGO;N_FORMA_PAGO', '1;Transferencia bancaria', '2;Efectivo']),
  'resumen.json': '{"cliente":"BANFIELD","periodo":"202611","empresa":"A","meses_acumulado":2,"tablas":[],"errores":[]}',
  'notas.txt': 'no es del paquete',
};

// CBU armado con sus dígitos verificadores (no se escribe entero: el chequeo de
// datos sensibles frena 22 dígitos seguidos en cualquier archivo).
function armarCbu(bloque1, bloque2) {
  const d1 = bloque1.split('').map(Number), d2 = bloque2.split('').map(Number);
  const s1 = [7, 1, 3, 9, 7, 1, 3].reduce((a, w, i) => a + d1[i] * w, 0);
  const s2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3].reduce((a, w, i) => a + d2[i] * w, 0);
  return bloque1 + ((10 - (s1 % 10)) % 10) + bloque2 + ((10 - (s2 % 10)) % 10);
}
const CBU_OK = armarCbu('0000003', '0000000000001');
const CBU_MAL = CBU_OK.slice(0, 21) + String((Number(CBU_OK[21]) + 1) % 10);
ARCHIVOS['datos_pago.csv'] = csv([
  'ID_EMPLEADO;ID_DATO_PAGO;FEC_INICIO;FEC_FIN;ID_BANCO;ID_FORMA_PAGO;CBU',
  `1;1;2020-01-01 00:00:00;;7;1;${CBU_OK}`,
  `2;1;2020-01-01 00:00:00;;7;1;${CBU_MAL}`,
  // 3 no tiene dato de pago.
  `4;1;2020-01-01 00:00:00;;7;0;`,
]);

assert('cbuValido: el armado pasa', cbuValido(CBU_OK));
assert('cbuValido: con el verificador cambiado no pasa', !cbuValido(CBU_MAL));
assert('cbuValido: 21 dígitos no pasa', !cbuValido(CBU_OK.slice(1)));

const files = Object.entries(ARCHIVOS).map(([name, text]) => ({
  name, webkitRelativePath: `BANFIELD 2026-11 Mensual v1/${name}`, text: async () => text,
}));
const carga = await leerCarga(files);
// Las mismas filas como objetos, para los tests que arman su propio acumulado.
const ACUM_FILAS = parseCsvPaquete(ARCHIVOS['acumulado_largo.csv']).rows;

assert('leerCarga reconoce las 9 tablas', Object.keys(carga.tablas).length === 9, Object.keys(carga.tablas));
assert('el acumulado se guarda ya sumado, con la cuenta de filas leídas',
  carga.tablas.acumulado_largo.esAcumulado && carga.tablas.acumulado_largo.length === ACUM_FILAS.length);
assert('las tablas que esta versión no usa no se leen', carga.noUsadas.length === 0 && !carga.tablas.i_acumulado);
assert('leerCarga lee resumen.json', carga.resumen?.period === '2026-11' && carga.resumen?.cliente === 'BANFIELD');
assert('leerCarga deja afuera lo que no es del paquete', carga.ignorados.join() === 'notas.txt');
assert('leerCarga toma el nombre de la carpeta', carga.carpeta === 'BANFIELD 2026-11 Mensual v1');
assert('ninguna tabla con columnas faltantes', Object.keys(carga.faltantesPorTabla).length === 0, carga.faltantesPorTabla);
assert('clienteCoincide: mismo code', clienteCoincide('BANFIELD', { code: 'BANFIELD', name: 'Club Atlético Banfield' }) === true);
assert('clienteCoincide: otro cliente', clienteCoincide('LANUS', { code: 'BANFIELD', name: 'Club Atlético Banfield' }) === false);
assert('clienteCoincide: la clave del portero cargada en el cliente', clienteCoincide('TPA', { code: 'TOYA', name: 'Otra razón social', meta4Clave: 'TPA' }) === true);
assert('clienteCoincide: sin dato no se sabe', clienteCoincide('', { code: 'BANFIELD' }) === null);

const PERIODO = '2026-11';
const paqueteA = armarPaquete(carga.tablas, { empresas: ['A'] });
const mapping = { paquete: paqueteA, period: PERIODO, carga };

assert('la base tiene dos empresas', paqueteA.empresasDeLaBase.join() === 'A,B');
assert('el corte por A deja afuera las 2 filas de la empresa B', paqueteA.fueraDeEmpresa === 2);
{
  // El corte por empresa cuenta filas, y la sociedad y las columnas encontradas
  // salen sólo de lo que pasó el corte.
  const f = (leg, pago, col, v, soc) => ({ legajo: leg, fec_pago: pago, fec_imputacion: pago, columna: col, valor: v, sociedad: soc });
  const tablas = { ...carga.tablas, rl_columnas: undefined, acumulado_largo: [
    f('5', '2026-11-28', 'IMP_NETO', '1', 'S9'), f('5', '2026-11-28', 'CANT_VACD', '-1', 'S9'), f('5', '2026-11-28', 'IMP_SUELDO', '1', 'S9'),
    f('1', '2026-11-28', 'IMP_NETO', '1', 'S2'),
  ] };
  const p = armarPaquete(tablas, { empresas: ['A'] });
  assert('corte por empresa: cuenta las 3 filas del legajo de B, no el pago', p.fueraDeEmpresa === 3);
  assert('corte por empresa: la sociedad sale sólo de lo que pasó el corte', p.sociedad.get('1') === 'S2' && !p.sociedad.has('5'));
  assert('corte por empresa: sin rl_columnas, una columna que sólo tiene valores en B no existe para A', p.col('vac_desc') === null);
}
assert('la columna del neto sale del catálogo de conceptos', paqueteA.col('neto') === 'IMP_NETO');
assert('liquidados de noviembre con el corte por A: 1, 2, 3 y 4 (la final del 4 entra)',
  paqueteA.liquidados(PERIODO).join() === '1,2,3,4', paqueteA.liquidados(PERIODO));
assert('la paga doble del legajo 1 se suma', cerca(paqueteA.suma('1', PERIODO, ['IMP_NETO']), 1100));
assert('el retroactivo del legajo 2 entra en el neto del mes', cerca(paqueteA.suma('2', PERIODO, ['IMP_NETO']), 1300));
assert('...y se puede pedir solo', cerca(paqueteA.suma('2', PERIODO, ['IMP_NETO'], true), 300));
assert('la fila RC (sin columna) no suma', cerca(paqueteA.suma('1', PERIODO, ['IMP_NETO']), 1100));

// ── Qué necesita cada control ────────────────────────────────────────────────

assert('netos: listo con este paquete', evaluarNecesidades('m4p_netos', carga, paqueteA, PERIODO).length === 0);
assert('bancarios: listo con este paquete', evaluarNecesidades('m4p_bancarios', carga, paqueteA, PERIODO).length === 0);
{
  const m = evaluarNecesidades('m4p_netos', carga, paqueteA, '2026-12');
  assert('netos para diciembre: falta el mes en el acumulado', m.length === 1 && m[0].includes('2026-12'), m);
}
{
  const sinConceptos = { ...carga, tablas: { ...carga.tablas } };
  delete sinConceptos.tablas.conceptos;
  const m = evaluarNecesidades('m4p_netos', sinConceptos, paqueteA, PERIODO);
  assert('netos sin catálogo de conceptos: dice qué tabla falta', m.join().includes('falta la tabla conceptos'), m);
  const r = runM4pNetos([], [], { ...mapping, carga: sinConceptos });
  assert('...y el control no corre (no completa con cero)', typeof r.error === 'string' && r.error.startsWith('No corrió'));
}
{
  const conceptosSin9000 = { ...carga, tablas: { ...carga.tablas, conceptos: carga.tablas.conceptos.filter(r => r.ID_CONCEPTO !== '9000') } };
  const p = armarPaquete(conceptosSin9000.tablas, { empresas: ['A'] });
  const m = evaluarNecesidades('m4p_netos', conceptosSin9000, p, PERIODO);
  assert('netos sin el concepto 9000: lo dice', m.length === 1 && m[0].includes('9000'), m);
}

// ── 01 Variación de netos ────────────────────────────────────────────────────

{
  const r = runM4pNetos([], [], mapping);
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert('netos: 4 legajos evaluados (el 5 es de otra empresa)', r.conteos.evaluados === 4, r.filas.map(x => x.legajo));
  assert('netos: el legajo 1 (+10 %) no se marca', f['1'] && !f['1'].alerta && cerca(f['1'].varPct, 10));
  assert('netos: el legajo 2 se marca (+30 %) con el retro aparte', f['2']?.alerta && cerca(f['2'].retro, 300) && cerca(f['2'].netoAct, 1300));
  assert('netos: ...y sin el retro queda dentro: sugerencia "explicado"', f['2']?.sugerencia === 'explicado');
  assert('netos: el alta del mes sale marcada y explicada', f['3']?.alerta && f['3'].sugerencia === 'explicado' && f['3'].varPct === null);
  assert('netos: la final del 4 cuenta aunque se pagó con la empresa cerrada', f['4'] && cerca(f['4'].netoAct, 200) && cerca(f['4'].varPct, -80));
  assert('netos: 3 para revisar', r.conteos.alertas === 3);
  const s = summarizeM4pNetos(r);
  assert('summarize: cuenta en legajos', s.unit === 'legajo' && s.unitsTotal === 4 && s.unitsWithDiff === 3);
  assert('summarize: publica el resumen', !!s.resumen);
}
{
  const sinCorte = armarPaquete(carga.tablas, {});
  const r = runM4pNetos([], [], { paquete: sinCorte, period: PERIODO, carga });
  assert('netos sin corte de empresa: entra el legajo 5', r.filas.some(f => f.legajo === '5'));
}

// ── 05 Vacaciones ────────────────────────────────────────────────────────────

{
  const r = runM4pVacaciones([], [], mapping);
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert('vacaciones: evalúa a los 2 con días pagos', r.conteos.evaluados === 2);
  assert('vacaciones: 14 pagos y 14 descontados no se marcan', f['1'] && !f['1'].alerta && cerca(f['1'].saldo, 0));
  assert('vacaciones: 10 pagos ("10.000") sin descuento se marcan', f['2']?.alerta && cerca(f['2'].saldo, 10));
}

// ── 06 Datos bancarios ───────────────────────────────────────────────────────

{
  const r = runM4pBancarios([], [], mapping);
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert('bancarios: evalúa a los 4 liquidados', r.conteos.evaluados === 4);
  assert('bancarios: CBU bien armado no se marca', f['1'] && !f['1'].alerta);
  assert('bancarios: verificador mal se marca', f['2']?.alerta && f['2'].obs.includes('verificador'));
  assert('bancarios: sin dato de pago se marca', f['3']?.alerta && f['3'].obs.includes('Sin dato'));
  assert('bancarios: forma de pago 0 se marca', f['4']?.alerta && f['4'].obs.includes('Forma de pago'));
  assert('bancarios: sin fecha de modificación lo avisa en una nota', r.notas.some(n => n.includes('última modificación')));
}

// ── 07 Dotación ──────────────────────────────────────────────────────────────

{
  const r = runM4pDotacion([], [], mapping);
  const c = r.cuenta;
  assert('dotación: octubre 1, 2 y 4; noviembre 1, 2, 3 y 4', c.anterior === 3 && c.actual === 4);
  assert('dotación: una baja en octubre y un alta en noviembre', c.bajasAnt === 1 && c.altas === 1);
  assert('dotación: con la final pagada en noviembre no cuadra (igual que el script)', c.cuadra === false && c.esperado === 3);
  const f4 = r.filas.find(x => x.legajo === '4');
  assert('dotación: la final tardía sale explicada, no como reingreso', f4?.sugerencia === 'explicado' && f4.caso.includes('baja el mes anterior'), f4);
  assert('dotación: el alta del mes sale como movimiento sin alerta', r.filas.some(x => x.legajo === '3' && !x.alerta && x.caso === 'Alta del mes'));
  assert('dotación: la final tardía cuenta como para revisar aunque traiga sugerencia (D3)', r.conteos.alertas === 1);
}

// ── Casos del auditor (port contra el script) ────────────────────────────────

{
  // 01: el que cobró en octubre y no en noviembre no es de este control.
  const tablas = { ...carga.tablas, acumulado_largo: [...ACUM_FILAS,
    { legajo: '6', fec_pago: '2026-10-28 00:00:00', fec_imputacion: '2026-10-01 00:00:00', columna: 'IMP_NETO', valor: '1000.0000' }] };
  const p = armarPaquete(tablas, {});
  const r = runM4pNetos([], [], { paquete: p, period: PERIODO, carga: { ...carga, tablas } });
  assert('netos: el liquidado sólo el mes anterior no se evalúa (lo ve Dotación)', !r.filas.some(f => f.legajo === '6'));
}
// Tres meses de historia de un legajo cualquiera, para que el paquete traiga los
// 5 meses que pide el 01 (los tests de abajo arman su propio acumulado).
const HISTORIA = ['2026-07', '2026-08', '2026-09'].map(m => ({ legajo: '9', fec_pago: `${m}-28`, fec_imputacion: `${m}-01`, columna: 'IMP_SUELDO', valor: '0' }));
{
  // 01: una suba de 20 % justo, con centavos, no supera el umbral de 20.
  const filas = [...HISTORIA,
    { legajo: '1', fec_pago: '2026-10-28', fec_imputacion: '2026-10-01', columna: 'IMP_NETO', valor: '1000.15' },
    { legajo: '1', fec_pago: '2026-11-28', fec_imputacion: '2026-11-01', columna: 'IMP_NETO', valor: '1200.18' },
  ];
  const tablas = { ...carga.tablas, acumulado_largo: filas };
  const r = runM4pNetos([], [], { paquete: armarPaquete(tablas, {}), period: PERIODO, carga: { ...carga, tablas } });
  const f1 = r.filas.find(f => f.legajo === '1');
  assert('netos: 20 % justo no se marca (sin ruido del float)', f1 && !f1.alerta && f1.varPct === 20, f1);
}
{
  // 01 de los scripts: un premio que no se cobró en los meses anteriores es no
  // habitual; un anticipo pagado se saca del neto y el descontado se devuelve.
  const a = (leg, mes, col, v, imput = mes) => ({ legajo: leg, fec_pago: `${mes}-28`, fec_imputacion: `${imput}-01`, columna: col, valor: v });
  const filas = [];
  for (const mes of ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11']) {
    filas.push(a('7', mes, 'IMP_SUELDO', '1000'), a('8', mes, 'IMP_SUELDO', '1000'));
    if (mes !== '2026-11') filas.push(a('7', mes, 'IMP_NETO', '1000'), a('8', mes, 'IMP_NETO', '1000'));
  }
  filas.push(a('7', '2026-11', 'IMP_PREMIO', '600'), a('7', '2026-11', 'IMP_NETO', '1600'));       // +60 % por un premio nuevo
  filas.push(a('8', '2026-11', 'IMP_ANTIC', '400'), a('8', '2026-11', 'IMP_NETO', '1400'));        // +40 % por un anticipo
  filas.push(a('10', '2026-10', 'IMP_NETO', '1000'), a('10', '2026-11', 'IMP_NETO', '1000'),       // neto igual...
    a('10', '2026-10', 'IMP_DTOANT', '-300'));                                                     // ...y en octubre se le descontó un anticipo que no cobró
  filas.push(a('11', '2026-10', 'IMP_NETO', '1000'), a('11', '2026-11', 'IMP_NETO', '1000'),       // neto igual...
    a('11', '2026-11', 'IMP_DTOANT', '-300'));                                                     // ...y en noviembre se le descuenta un anticipo sin pagar
  filas.push(a('12', '2026-09', 'IMP_ANTIC', '300'), a('12', '2026-10', 'IMP_NETO', '1000'),       // cobró el anticipo en septiembre
    a('12', '2026-11', 'IMP_NETO', '700'), a('12', '2026-11', 'IMP_DTOANT', '-300'));              // y se le descuenta en noviembre
  const tablas = { ...carga.tablas, acumulado_largo: filas };
  const r = runM4pNetos([], [], { paquete: armarPaquete(tablas, {}), period: PERIODO, carga: { ...carga, tablas } });
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert('netos: el premio nuevo se saca como no habitual', f['7'] && cerca(f['7'].habAct, 1000) && f['7'].cualesAct.includes('IMP_PREMIO'), f['7']);
  assert('netos: ...el neto varía 60 % pero el habitual 0 %: marcado y explicado', f['7']?.alerta && cerca(f['7'].varPct, 60) && f['7'].varHabPct === 0 && f['7'].sugerencia === 'explicado');
  assert('netos: el anticipo pagado se saca de los dos lados', f['8'] && cerca(f['8'].habAct, 1000) && f['8'].sugerencia === 'explicado', f['8']);
  assert('netos v3: el descuento de un anticipo que no se pagó no se neutraliza (el habitual de octubre queda en el neto)',
    f['10'] && f['10'].varPct === 0 && cerca(f['10'].habAnt, 1000) && !f['10'].alerta, f['10']);
  assert('netos v3: anticipo descontado sin pagar en el mes: se marca siempre, como probablemente real, aunque el neto no varíe',
    f['11']?.alerta && f['11'].varPct === 0 && f['11'].sugerencia === 'real' && cerca(f['11'].anticipoSinPagar, 300) && f['11'].obs.includes('sin anticipo pagado'), f['11']);
  assert('netos v3: el anticipo pagado en un mes anterior y no descontado cubre el descuento del mes: el neto baja 30 %, el habitual no',
    f['12']?.alerta && f['12'].anticipoSinPagar === null && cerca(f['12'].habAct, 1000) && f['12'].varHabPct === 0 && f['12'].sugerencia === 'explicado', f['12']);
  const sinTotal = { ...tablas, totales: [{ ID_TOTAL: '2', N_TOTAL: 'Descuentos' }] };
  const r2 = runM4pNetos([], [], { paquete: armarPaquete(sinTotal, {}), period: PERIODO, carga: { ...carga, tablas: sinTotal } });
  assert('netos: sin un total "Haberes" no corre y lo dice', r2.error?.includes('Haberes'));
}
{
  // 01: neto en cero para todos → se informa, no es un error.
  const filas = [...HISTORIA, { legajo: '1', fec_pago: '2026-11-28', fec_imputacion: '2026-11-01', columna: 'CANT_VACP', valor: '1' },
    { legajo: '1', fec_pago: '2026-10-28', fec_imputacion: '2026-10-01', columna: 'CANT_VACP', valor: '1' }];
  const tablas = { ...carga.tablas, acumulado_largo: filas };
  const r = runM4pNetos([], [], { paquete: armarPaquete(tablas, {}), period: PERIODO, carga: { ...carga, tablas } });
  const s = summarizeM4pNetos(r);
  assert('netos sin neto en el 9000: sale informado, no en error', !r.error && r.sinDato && s.status === 'info' && s.semaforoFloor === 'warn');
}
{
  // 06: un CBU inválido que además se cambió en el mes son dos avisos.
  const datos = carga.tablas.datos_pago.map(r => ({ ...r, FEC_ULT_ACTUALIZAC: r.ID_EMPLEADO === '2' ? '2026-11-10 09:00:00' : '2020-01-01 00:00:00' }));
  const tablas = { ...carga.tablas, datos_pago: datos };
  const r = runM4pBancarios([], [], { paquete: armarPaquete(tablas, { empresas: ['A'] }), period: PERIODO, carga: { ...carga, tablas } });
  const del2 = r.filas.filter(f => f.legajo === '2');
  assert('bancarios: CBU inválido y cambiado en el mes salen las dos cosas', del2.length === 2 && del2.some(f => f.cambio), del2.map(f => f.obs));
  assert('bancarios: el conteo sigue siendo por legajo', r.conteos.alertas === 3);
}
{
  // 07: con corte por A, una fila cerrada en B no es un pase que sale de A.
  const hist = [...carga.tablas.hist_empresas.filter(r => r.ID_EMPLEADO !== '1'),
    { ID_EMPLEADO: '1', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '2026-10-05 00:00:00', ID_EMPRESA: 'B' },
    { ID_EMPLEADO: '1', FEC_INICIO: '2026-10-06 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A' }];
  const acumSin1Nov = ACUM_FILAS.filter(r => !(r.legajo === '1' && r.fec_pago.startsWith('2026-11')));
  const tablas = { ...carga.tablas, hist_empresas: hist, acumulado_largo: acumSin1Nov };
  const r = runM4pDotacion([], [], { paquete: armarPaquete(tablas, { empresas: ['A'] }), period: PERIODO, carga: { ...carga, tablas } });
  const f1 = r.filas.find(f => f.legajo === '1');
  assert('dotación: el que desapareció de A sin baja queda a revisar, no como pase', f1 && f1.sugerencia === null && r.cuenta.pasesOut === 0, f1);
}
{
  // Lector: un encabezado en minúscula pasa la validación Y se lee.
  const files2 = [{ name: 'fases_alta.csv', text: async () => csv(['id_empleado;fec_alta_empleado;fec_baja', '4;2020-01-01 00:00:00;2026-10-31 00:00:00']) }];
  const c2 = await leerCarga(files2);
  assert('lector: columnas en minúscula quedan con el nombre que leen los controles', c2.tablas.fases_alta[0].FEC_BAJA === '2026-10-31 00:00:00');
}

// ── Fase 6A y 04: controles de una sola tabla ────────────────────────────────

const fila = (legajo, pago, imput, columna, valor) => ({ legajo, fec_pago: `${pago} 00:00:00`, fec_imputacion: `${imput} 00:00:00`, columna, valor: String(valor) });
const correr = (fn, tablas, period = '2026-11', opts = {}) => fn([], [], { paquete: armarPaquete(tablas, opts), period, carga: { tablas } });

{
  // 04 Sobregiros (v3): 12 meses contando el controlado, de 2025-12 a 2026-11.
  const conceptos = [
    { ID_CONCEPTO: '8508', NOMBRE_LARGO: 'AJUSTE NEGATIVO', N_ACUMULADO: 'SOBREG' },
    { ID_CONCEPTO: '8505', NOMBRE_LARGO: 'RECUPERO AJUSTE NEGATIVO', N_ACUMULADO: 'RECUP' },
    { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'NETO', N_ACUMULADO: 'IMP_NETO' },
  ];
  const meses = Array.from({ length: 13 }, (_, k) => mesMas('2026-11', -k));
  const acum = meses.map(m => fila('9', `${m}-28`, `${m}-01`, 'IMP_NETO', 1000));  // todos los meses tienen pagos
  acum.push(fila('1', '2026-03-28', '2026-03-01', 'SOBREG', 100), fila('1', '2026-05-28', '2026-05-01', 'RECUP', -100));
  acum.push(fila('2', '2026-10-28', '2026-10-01', 'SOBREG', 50));
  acum.push(fila('2', '2025-10-28', '2025-10-01', 'RECUP', -50));                    // fuera de la ventana
  acum.push(fila('3', '2026-11-28', '2026-11-01', 'RECUP', -30));
  const tablas = { acumulado_largo: acum, conceptos };
  const r = correr(runM4pSobregiros, tablas);
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert('sobregiros: recuperado entero no se marca', !f['1'], r.filas);
  assert('sobregiros: el recupero de antes de los 12 meses no cuenta', f['2']?.saldo === 50, f['2']);
  assert('sobregiros: recuperado de más sale a favor del empleado', f['3']?.saldo === -30 && f['3'].obs.includes('empleado'), f['3']);
  assert('sobregiros: cuenta los legajos con movimiento', r.conteos.evaluados === 3 && r.conteos.alertas === 2, r.conteos);

  const otroNombre = conceptos.map(c => (c.ID_CONCEPTO === '8508' ? { ...c, NOMBRE_LARGO: 'DESCUENTO EMBARGO ERRONEO' } : c)).filter(c => c.ID_CONCEPTO !== '8505');
  const r2 = correr(runM4pSobregiros, { acumulado_largo: acum, conceptos: otroNombre });
  assert('sobregiros: si el 8508 es otra cosa y no hay 8505, no aplica (no es error)', !r2.error && r2.sinDato?.includes('no un sobregiro'), r2);
  const sinRecupero = conceptos.map(c => (c.ID_CONCEPTO === '8505' ? { ...c, NOMBRE_LARGO: 'DESC SALARIO COMPLEMENTARIO' } : c));
  const r3 = correr(runM4pSobregiros, { acumulado_largo: acum, conceptos: sinRecupero });
  assert('sobregiros: con movimiento y uno solo de los dos conceptos, no corre y lo dice', r3.error?.includes('8505'), r3);
  const r4 = correr(runM4pSobregiros, { acumulado_largo: acum.filter(x => !x.fec_pago.startsWith('2025-1')), conceptos });
  assert('sobregiros: sin los 12 meses en el paquete, no corre', r4.error?.includes('necesita 12 meses'), r4.error);
}
{
  // 16 Vencimientos (v3), noviembre 2026: sólo lo que vence este mes o el próximo.
  const legs = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14'];
  const acum = legs.map(l => fila(l, '2026-11-28', '2026-11-01', 'IMP_NETO', 1000));
  const contrato = (id, ini, finC, finP) => ({ ID_EMPLEADO: id, FEC_INI_CONTRATO: ini, FEC_FIN_CONTRATO: finC, FEC_FIN_PER_PRUEBA: finP });
  const hist_contratos = [
    contrato('1', '2026-05-01 00:00:00', '2026-11-15 00:00:00', '2026-08-01 00:00:00'),
    contrato('2', '2026-04-10 00:00:00', '', '2026-07-10 00:00:00'),
    contrato('3', '2026-05-20 00:00:00', '', '2026-11-20 00:00:00'),
    contrato('5', '2026-05-05 00:00:00', '', '2026-11-05 00:00:00'),
    contrato('7', '2024-01-01 00:00:00', '2026-11-10 00:00:00', ''),
    contrato('7', '2025-02-01 00:00:00', '', '2025-05-01 00:00:00'),
    contrato('8', '2026-06-01 00:00:00', '2026-12-10 00:00:00', ''),
    contrato('9', '2026-01-01 00:00:00', '2026-12-31 00:00:00', ''),
    contrato('12', '2026-01-01 00:00:00', '2026-11-20 00:00:00', ''),
    contrato('14', '2026-05-31 00:00:00', '2027-05-31 00:00:00', ''),
  ];
  const fase = (id, alta, baja = '') => ({ ID_EMPLEADO: id, FEC_ALTA_EMPLEADO: alta, FEC_BAJA: baja });
  const fases_alta = [
    fase('4', '2026-05-31 00:00:00'), fase('6', '2026-01-10 00:00:00'),
    fase('9', '2026-01-01 00:00:00', '2026-12-31 00:00:00'),          // baja ya cargada, el mismo día que el fin de contrato
    fase('10', '2026-02-01 00:00:00'), fase('11', '2026-03-01 00:00:00'),
    fase('12', '2026-01-01 00:00:00', '2026-11-20 00:00:00'),         // egreso del mes
    fase('13', '2026-09-01 00:00:00'), fase('14', '2026-05-31 00:00:00'),
  ];
  const tp = (id, ini, mod) => ({ ID_EMPLEADO: id, FEC_INICIO: ini, FEC_FIN: '', ID_MOD_CONTRAT: mod });
  const hist_tp_empl = [
    tp('5', '2026-05-05 00:00:00', '27'), tp('3', '2026-05-20 00:00:00', '8'),
    tp('10', '2026-02-01 00:00:00', '14'), tp('11', '2026-03-01 00:00:00', '30'),
    tp('13', '2026-09-01 00:00:00', '30'), tp('14', '2026-05-31 00:00:00', '14'),
  ];
  const mod_contrat = [{ ID_MOD_CONTRAT: '27', N_MOD_CONTRAT: 'Pasantías Ley 26427' }, { ID_MOD_CONTRAT: '8', N_MOD_CONTRAT: 'Tiempo indeterminado' },
    { ID_MOD_CONTRAT: '14', N_MOD_CONTRAT: 'A plazo fijo' }, { ID_MOD_CONTRAT: '30', N_MOD_CONTRAT: 'Período de prueba' }];
  const tablas = { acumulado_largo: acum, hist_contratos, fases_alta, hist_tp_empl, mod_contrat };
  const r = correr(runM4pVencimientos, tablas);
  const de = (l) => r.filas.filter(x => x.legajo === l);
  assert('vencimientos: fin de contrato dentro del mes se avisa', de('1').some(x => x.caso === 'Fin de contrato'), de('1'));
  assert('vencimientos v3: fin de contrato del mes próximo también se avisa', de('8').length === 1 && de('8')[0].fecha === '2026-12-10', de('8'));
  assert('vencimientos: la prueba vencida antes del mes y todavía cargada sale como aviso, no como alerta (Guille, anexo §5.3)',
    de('2').length === 1 && de('2')[0].caso === 'Período de prueba vencido y todavía cargado' && de('2')[0].aviso === true && de('2')[0].alerta === false, de('2'));
  assert('vencimientos: el aviso de prueba vencida convive con el fin de contrato del mes', de('1').some(x => x.aviso) && de('1').some(x => x.alerta && x.caso === 'Fin de contrato'), de('1'));
  assert('vencimientos: en modalidad de prueba no se duplica el aviso de vencida (ya lo marca "más de 6 meses")', !de('11').some(x => x.aviso), de('11'));
  assert('vencimientos: la prueba que termina en el mes se avisa', de('3').length === 1, de('3'));
  assert('vencimientos: sin fecha cargada, alta + 6 meses (con el día recortado al 30) cae en el mes', de('4')[0]?.fecha === '2026-11-30', de('4'));
  assert('vencimientos: al pasante no se lo mira', de('5').length === 0, de('5'));
  assert('vencimientos: alta + 6 meses fuera de este mes y el próximo no se marca', de('6').length === 0, de('6'));
  assert('vencimientos: sólo cuenta el último contrato (el fin de contrato del anterior no se avisa; la prueba vencida del último, sí, como aviso)',
    !de('7').some(x => x.alerta) && de('7').every(x => x.aviso), de('7'));
  assert('vencimientos v3: el fin de contrato que coincide con la baja no se avisa', de('9').length === 0, de('9'));
  assert('vencimientos v3: plazo fijo sin fecha de fin se avisa', de('10').some(x => x.caso === 'Plazo fijo sin fecha de fin'), de('10'));
  assert('vencimientos v3: sigue en modalidad de prueba con más de 6 meses desde el alta', de('11').some(x => x.caso === 'Prueba de más de 6 meses'), de('11'));
  assert('vencimientos v3: el egreso del mes queda fuera', de('12').length === 0, de('12'));
  assert('vencimientos v3: modalidad de prueba sin ninguna fecha de fin se avisa', de('13').some(x => x.caso === 'Prueba sin fecha de fin'), de('13'));
  assert('vencimientos v3: la prueba calculada es sólo para indeterminados (al plazo fijo no se le calcula)', de('14').length === 0, de('14'));
  assert('vencimientos: cuenta por legajo, sin egresos ni pasantes; los avisos no cuentan como alerta', r.conteos.evaluados === 12 && r.conteos.alertas === 7 && r.conteos.avisos === 3, r.conteos);
  const s = summarizeM4pVencimientos(r);
  assert('vencimientos v3: avisa sin frenar: con 7 de 12 el semáforo queda en amarillo, no en rojo',
    s.semaforoCeiling === 'warn' && semaforoTierOf(s) === 'warn' && s.status !== 'error', s);
  const sinModalidad = correr(runM4pVencimientos, { acumulado_largo: acum, hist_contratos, fases_alta });
  const sinFases = correr(runM4pVencimientos, { acumulado_largo: acum, hist_contratos });
  assert('vencimientos: sin fases_alta corre con las fechas cargadas y lo avisa', !sinFases.error && sinFases.filas.some(x => x.legajo === '1')
    && !sinFases.filas.some(x => x.legajo === '4') && sinFases.notas.some(n => n.includes('fases_alta')), sinFases);
  const malas = correr(runM4pVencimientos, { ...tablas, hist_contratos: [contrato('6', '2026-01-10 00:00:00', '', '10/11/2026')] });
  assert('vencimientos: una fecha que no se puede leer se marca y no se calcula encima', malas.filas.filter(x => x.legajo === '6').map(x => x.caso).join() === 'Fecha ilegible', malas.filas);
  const soloContratoMalo = correr(runM4pVencimientos, { acumulado_largo: acum, hist_contratos: [contrato('1', '2026-05-01 00:00:00', '15/11/2026', '')] });
  assert('vencimientos: un fin de contrato ilegible como único dato no se pierde', !soloContratoMalo.sinDato && soloContratoMalo.filas.some(x => x.caso === 'Fecha ilegible'), soloContratoMalo);
  const fasesSinColumna = runM4pVencimientos([], [], { paquete: armarPaquete({ acumulado_largo: acum, hist_contratos, fases_alta }, {}), period: '2026-11',
    carga: { tablas: { acumulado_largo: acum, hist_contratos, fases_alta }, faltantesPorTabla: { fases_alta: ['FEC_ALTA_EMPLEADO'] } } });
  assert('vencimientos: si a fases_alta le falta una columna, lo avisa y no calcula', fasesSinColumna.notas.some(n => n.includes('FEC_ALTA_EMPLEADO')) && !fasesSinColumna.filas.some(x => x.legajo === '4'), fasesSinColumna.notas);
  const sinNombres = correr(runM4pVencimientos, { ...tablas, mod_contrat: mod_contrat.map(m => ({ ID_MOD_CONTRAT: m.ID_MOD_CONTRAT })) });
  assert('vencimientos: si mod_contrat no trae nombres, lo dice', sinNombres.notas.some(n => n.includes('no trae el nombre')), sinNombres.notas);
  assert('vencimientos: sin la modalidad no se reconoce al pasante y se avisa en las notas',
    sinModalidad.filas.some(x => x.legajo === '5') && sinModalidad.notas.some(n => n.includes('pasantías')), sinModalidad.notas);
}
{
  // 17 Netos imposibles.
  const conceptos = [
    { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'NETO', N_ACUMULADO: 'IMP_NETO' },
    { ID_CONCEPTO: '8900', NOMBRE_LARGO: 'TOTAL HABERES', N_ACUMULADO: 'TOT_HAB' },
  ];
  const totales = [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }, { ID_TOTAL: '2', N_TOTAL: 'Haberes Netos' }];
  const normas = [{ ID_CONCEPTO: '8900', SALIDA_TOTAL: '', ID_TOTAL: '1' }];
  const par = (l, neto, hab) => [fila(l, '2026-11-28', '2026-11-01', 'IMP_NETO', neto), fila(l, '2026-11-28', '2026-11-01', 'TOT_HAB', hab)];
  const acum = [...par('1', -10, 100), ...par('2', 0, 100), ...par('3', 150, 100), ...par('4', 100.004, 100), ...par('5', 80, 100)];
  const r = correr(runM4pNetosImposibles, { acumulado_largo: acum, conceptos, totales, normas });
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert('netos imposibles: negativo, probablemente real', f['1']?.sugerencia === 'real', f['1']);
  assert('netos imposibles: cero con haberes', f['2']?.obs.includes('cero'), f['2']);
  assert('netos imposibles: mayor que los haberes', f['3']?.obs.includes('mayor'), f['3']);
  assert('netos imposibles: medio centavo de más no se marca, y el normal tampoco', !f['4'] && !f['5'], r.filas);
  const unCentavo = correr(runM4pNetosImposibles, { acumulado_largo: [...par('6', 2.02, 2.01), ...par('7', 100.11, 100.10), ...par('8', 1500000.02, 1500000.01)], conceptos, totales, normas });
  assert('netos imposibles: un centavo exacto de más no se marca (igual que el script, en Decimal)', unCentavo.filas.length === 0, unCentavo.filas);
  assert('netos imposibles: haberes es sólo el total que se llama exactamente "Haberes"', r.columnasHaberes.join() === 'TOT_HAB', r.columnasHaberes);
  const r2 = correr(runM4pNetosImposibles, { acumulado_largo: acum, conceptos, totales: [{ ID_TOTAL: '2', N_TOTAL: 'Haberes Netos' }], normas });
  assert('netos imposibles: sin total "Haberes" no corre y lo dice', r2.error?.includes('Haberes'), r2.error);
}
{
  // 18 Acumuladores negativos.
  const conceptos = [
    { ID_CONCEPTO: '8900', NOMBRE_LARGO: 'TOTAL HABERES', N_ACUMULADO: 'TOT_HAB' },
    { ID_CONCEPTO: '7777', NOMBRE_LARGO: 'Acumulado Ganancias', N_ACUMULADO: 'ACU_G' },
    { ID_CONCEPTO: '1200', NOMBRE_LARGO: 'PLAN DE SALUD', N_ACUMULADO: 'OTRO' },
  ];
  const normas = [{ ID_CONCEPTO: '8900', SALIDA_TOTAL: '', ID_TOTAL: '1' }, { ID_CONCEPTO: '1200', SALIDA_TOTAL: '1', ID_TOTAL: '' }];
  const acum = [
    fila('1', '2026-11-28', '2026-10-01', 'TOT_HAB', -5),
    fila('2', '2026-11-28', '2026-10-01', 'TOT_HAB', -50), fila('2', '2026-11-28', '2026-11-01', 'TOT_HAB', 100),
    fila('3', '2026-11-28', '2026-11-01', 'ACU_G', -0.005),
    fila('4', '2026-11-28', '2026-11-01', 'OTRO', -100),
    fila('5', '2026-11-28', '2026-11-01', 'ACU_G', -20), fila('5', '2026-11-28', '2026-11-01', 'TOT_HAB', -1),
  ];
  const r = correr(runM4pNegativos, { acumulado_largo: acum, conceptos, normas });
  const legs = [...new Set(r.filas.map(x => x.legajo))].sort().join();
  assert('negativos: total negativo en el mes sale', r.filas.some(x => x.legajo === '1' && x.columna === 'TOT_HAB'), r.filas);
  assert('negativos: un retroactivo negativo compensado en el mes no sale', !r.filas.some(x => x.legajo === '2'));
  assert('negativos: medio centavo negativo no sale; una columna que no es total ni acumulado tampoco', legs === '1,5', legs);
  assert('negativos: un legajo con dos columnas negativas cuenta una vez', r.filas.filter(x => x.legajo === '5').length === 2 && r.conteos.alertas === 2, r.conteos);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
