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
  armarPaquete: _armarPaquete, evaluarNecesidades, mesMas, cbuValido, diagnosticoNeto, validarNetoParaGuardar,
  runM4pNetos, runM4pVacaciones, runM4pBancarios, runM4pDotacion, summarizeM4pNetos,
  runM4pSobregiros, runM4pVencimientos, runM4pNetosImposibles, runM4pNegativos, summarizeM4pVencimientos,
} = await import('./js/controls/meta4Paquete.js');
const { leerCarga, clienteCoincide, leerNombreCarpeta, motivoFrenoCliente, tablasRotas, avisoOtroMes } = await import('./js/parsers/meta4PaqueteParser.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { resolverParametros } = await import('./js/controls/meta4Parametros.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

// Cada corrida que arma este test pasa por la regla de `legajosAlerta` (tests/helpers/legajosAlerta.js).
const { legajosAlertaIncoherente, corridasRevisadas } = await import('./tests/helpers/legajosAlerta.js');
const { vigilar, sinDeclarar } = await import('./tests/helpers/tablasLeidas.js');
const armarPaquete = (...a) => vigilar(_armarPaquete(...a));
const revisar = (corrida) => {
  const { res: r, tablas } = sinDeclarar(corrida);
  if (tablas.length) assert(`${r.controlId} declara todas las tablas que lee`, false, tablas);
  const problema = legajosAlertaIncoherente(r);
  if (problema) assert(`legajosAlerta de ${r?.controlId || 'un control'} coincide con sus alertas`, false, problema);
  return r;
};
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
  // Total 1 = Haberes, 2 = Descuentos. El bitmap SALIDA_TOTAL dice a qué total suma cada concepto, y
  // ID_TOTAL cuál es el concepto que ES el total (acá el 1000 hace de «Haberes»: sin él, 17 no puede correr).
  'totales.csv': csv(['ID_TOTAL;N_TOTAL', '1;Haberes', '2;Descuentos']),
  'normas.csv': csv(['ID_CONCEPTO;FEC_INICIO_VALIDEZ;FEC_FIN_VALIDEZ;SALIDA_TOTAL;ID_TOTAL',
    '1000;2020-01-01 00:00:00;;10;1', '1500;2020-01-01 00:00:00;;10;', '1900;2020-01-01 00:00:00;;10;', '8900;2020-01-01 00:00:00;;01;']),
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

// El corte del portero se toma del paquete (`empresaExtraccion`, como lo arma la
// pantalla con resumen.json): paqueteA se armó sin él, así que es base entera
// con la empresa A elegida en la pantalla.
{
  const e = evaluarNecesidades('m4p_netos', carga, paqueteA, PERIODO);
  assert('netos: listo con este paquete (base entera: netos_base no hace falta)', e.estado === 'listo' && e.motivos.length === 0 && e.sinMirar.length === 0, e);
  const conCorte = armarPaquete(carga.tablas, { empresas: ['A'], empresaExtraccion: 'A' });
  const eC = evaluarNecesidades('m4p_netos', carga, conCorte, PERIODO);
  const rC = runM4pNetos([], [], { paquete: conCorte, period: PERIODO, carga });
  assert('netos: con corte del portero y sin netos_base, listo con menos y dice lo mismo que la nota del control',
    eC.estado === 'listo_con_menos' && eC.sinMirar.length === 1 && eC.sinMirar[0].includes('sólo en la empresa del corte')
      && rC.notas.some(n => n.includes('el mes anterior se busca sólo en esa empresa')), { e: eC, n: rC.notas });
  assert('netos: sin netos_base no se avisa lo de "sin empresa" (eso es sólo si vino netos_base)', !eC.sinMirar.some(t => t.includes('sin empresa')), eC);
  const netos_base = [{ legajo: '5', fec_pago: '2026-10-28', fec_imputacion: '2026-10-01', id_concepto: '9000', importe: '5000' }];
  const conNB = armarPaquete({ ...carga.tablas, netos_base }, { empresas: ['A'], empresaExtraccion: 'A' });
  const cargaNB = { ...carga, tablas: { ...carga.tablas, netos_base } };
  const eNB = evaluarNecesidades('m4p_netos', cargaNB, conNB, PERIODO);
  const rNB = runM4pNetos([], [], { paquete: conNB, period: PERIODO, carga: cargaNB });
  assert('netos: con netos_base y sin hist_empresas_base, avisa "sin empresa" igual que la nota',
    eNB.sinMirar.length === 1 && eNB.sinMirar[0].includes('sin empresa') && rNB.notas.some(n => n.includes('sin empresa')), { e: eNB, n: rNB.notas });
}
{
  const e = evaluarNecesidades('m4p_bancarios', carga, paqueteA, PERIODO);
  assert('bancarios: puede correr con este paquete', e.motivos.length === 0, e);
  assert('bancarios: sin la tabla bancos ni NUM_CUENTA ni FEC_ULT_ACTUALIZAC, listo con menos',
    e.estado === 'listo_con_menos' && e.sinMirar.some(t => t.includes('sin nombre')) && e.sinMirar.some(t => t.includes('número de cuenta'))
      && e.sinMirar.some(t => t.includes('cambios de CBU')) && !e.sinMirar.some(t => t.includes('entidad del CBU')), e.sinMirar);
}
{
  const e = evaluarNecesidades('m4p_netos', carga, paqueteA, '2026-12');
  assert('netos para diciembre: falta el mes en el acumulado', e.motivos.length === 1 && e.motivos[0].includes('2026-12'), e.motivos);
  assert('...no puede, y hay que pedir el paquete de nuevo', e.estado === 'no_puede' && e.pedirDeNuevo === true, e);
}
{
  const sinConceptos = { ...carga, tablas: { ...carga.tablas } };
  delete sinConceptos.tablas.conceptos;
  const e = evaluarNecesidades('m4p_netos', sinConceptos, paqueteA, PERIODO);
  assert('netos sin catálogo de conceptos: dice qué tabla falta', e.motivos.join().includes('falta la tabla conceptos'), e.motivos);
  assert('tabla obligatoria ausente: no puede (no pide un dato), y hay que pedir el paquete de nuevo',
    e.estado === 'no_puede' && e.pide.length === 0 && e.pedirDeNuevo, e);
  const r = runM4pNetos([], [], { ...mapping, carga: sinConceptos });
  assert('...y el control no corre (no completa con cero)', typeof r.error === 'string' && r.error.startsWith('Sin controlar'));
}
{
  const conceptosSin9000 = { ...carga, tablas: { ...carga.tablas, conceptos: carga.tablas.conceptos.filter(r => r.ID_CONCEPTO !== '9000') } };
  const p = armarPaquete(conceptosSin9000.tablas, { empresas: ['A'] });
  const e = evaluarNecesidades('m4p_netos', conceptosSin9000, p, PERIODO);
  assert('netos sin el concepto 9000: lo dice', e.motivos.length === 1 && e.motivos[0].includes('9000'), e.motivos);
  assert('netos sin el concepto 9000: necesita un dato (el concepto del neto)', e.estado === 'necesita_dato' && e.pide.join() === 'neto' && !e.pedirDeNuevo, e);
  const eOtro = evaluarNecesidades('m4p_netos', conceptosSin9000, p, '2026-12');
  assert('netos sin el 9000 y además sin el mes: no puede (el neto solo no alcanza)',
    eOtro.motivos.length === 2 && eOtro.estado === 'no_puede' && eOtro.pide.length === 0, eOtro);
  const e17 = evaluarNecesidades('m4p_netos_imposibles', conceptosSin9000, p, PERIODO);
  assert('netos imposibles sin el 9000: necesita el mismo dato', e17.estado === 'necesita_dato' && e17.pide.join() === 'neto', e17);
  const e06 = evaluarNecesidades('m4p_bancarios', conceptosSin9000, p, PERIODO);
  assert('bancarios sin el 9000: no puede (no pide el neto en pantalla)', e06.estado === 'no_puede' && e06.pide.length === 0, e06);
  const r = runM4pNetos([], [], { paquete: p, period: PERIODO, carga: conceptosSin9000 });
  assert('...y si se lo corre igual, no corre y dice por qué', typeof r.error === 'string' && r.error.startsWith('Sin controlar') && r.error.includes('9000'), r.error);
  // Con el neto por otro concepto (parámetro neto_por_concepto) resuelto, deja de pedirlo.
  const param = { cliente: { neto_por_concepto: 1000 }, motivos: { neto_por_concepto: 'prueba' } };
  const conParam = armarPaquete(conceptosSin9000.tablas, { empresas: ['A'], parametros: param });
  const eP = evaluarNecesidades('m4p_netos_imposibles', conceptosSin9000, conParam, PERIODO);
  assert('con neto_por_concepto resuelto: listo', eP.estado === 'listo' && eP.motivos.length === 0 && eP.sinMirar.length === 0, eP);
  // El 06 toma el neto igual que el 01 y el 17: con el parámetro, el neto de cada legajo sale de ese concepto.
  const r06 = runM4pBancarios([], [], { paquete: conParam, period: PERIODO, carga: conceptosSin9000 });
  const sinNeto = r06.filas.find(f => f.legajo === '3');
  assert('bancarios con neto_por_concepto: corre y el neto sale del concepto del parámetro (no null)',
    !r06.error && sinNeto && sinNeto.neto !== null && r06.parametrosCliente.some(x => x.nombre === 'neto_por_concepto'), { error: r06.error, f: sinNeto, pc: r06.parametrosCliente });
  const conMal = armarPaquete(conceptosSin9000.tablas, { empresas: ['A'], parametros: { cliente: { neto_por_concepto: 4242 } } });
  const eM = evaluarNecesidades('m4p_netos_imposibles', conceptosSin9000, conMal, PERIODO);
  assert('con neto_por_concepto en un concepto que no está: sigue necesitando el dato', eM.estado === 'necesita_dato' && eM.motivos[0].includes('4242'), eM);
  // Una empresa con su propio concepto inválido: guardar el del cliente no lo arregla, y el diagnóstico lo dice.
  const conEmpresaMal = armarPaquete(carga.tablas, { empresas: ['A'], parametros: { empresas: { A: { neto_por_concepto: 4242 } } } });
  assert('diagnosticoNeto: el concepto inválido es de la empresa A, no del cliente',
    JSON.stringify(diagnosticoNeto(conEmpresaMal, PERIODO)) === JSON.stringify({ cliente: false, empresas: [{ empresa: 'A', concepto: 4242 }] }), diagnosticoNeto(conEmpresaMal, PERIODO));
  assert('diagnosticoNeto: sin el 9000 y sin parámetro, lo arregla el cliente', JSON.stringify(diagnosticoNeto(p, PERIODO)) === JSON.stringify({ cliente: true, empresas: [] }));
  // Lo que se escribe en el campo antes de guardarlo.
  assert('validarNetoParaGuardar: no entero', validarNetoParaGuardar('12.5', 'x', p).error?.includes('entero'));
  assert('validarNetoParaGuardar: cero', validarNetoParaGuardar('0', 'x', p).error?.includes('mayor que cero'));
  assert('validarNetoParaGuardar: sin motivo', validarNetoParaGuardar('1000', '  ', p).error?.includes('motivo'));
  assert('validarNetoParaGuardar: concepto que no está en el paquete', validarNetoParaGuardar('4242', 'x', p).error?.includes('4242'));
  assert('validarNetoParaGuardar: bien', JSON.stringify(validarNetoParaGuardar(' 1000 ', ' graba en otro ', p)) === JSON.stringify({ valor: 1000, motivo: 'graba en otro' }));
}
{
  // El freno de un paquete de otro cliente (P1, D-111).
  const cli = { code: 'BANFIELD', name: 'Club Atlético Banfield' };
  assert('freno: paquete de otro cliente frena y dice qué hacer', /otro cliente/.test(motivoFrenoCliente({ cliente: 'LANUS' }, cli) || '') && motivoFrenoCliente({ cliente: 'LANUS' }, cli).includes('admin'));
  assert('freno: mismo cliente no frena', motivoFrenoCliente({ cliente: 'BANFIELD' }, cli) === null);
  assert('freno: sin resumen.json no frena (se avisa aparte)', motivoFrenoCliente(null, cli) === null);
  assert('freno: resumen sin cliente no frena', motivoFrenoCliente({ cliente: '' }, cli) === null);
}
{
  // Los cuatro estados con una carga mínima armada a mano.
  const base = { ...carga.tablas };
  const pBase = armarPaquete(base, {});
  const e17 = evaluarNecesidades('m4p_netos_imposibles', carga, pBase, PERIODO);
  assert('17 con todo lo que necesita: listo', e17.estado === 'listo' && e17.sinMirar.length === 0, e17);
  // Paso 2 del plan de uso: el chequeo previo mira lo mismo que el control. Antes 17 y 18 figuraban
  // «listos» y recién al correr salía «Sin controlar» porque faltaba el total de haberes o las columnas de totales.
  const ex = (ctrlId, tablas, extra = {}) => {
    const c = { ...carga, tablas };
    const p = armarPaquete(tablas, { empresas: ['A'] });
    return { c, p, e: evaluarNecesidades(ctrlId, c, p, PERIODO), r: (ctrlId === 'm4p_netos_imposibles' ? runM4pNetosImposibles : runM4pNegativos)([], [], { paquete: p, period: PERIODO, carga: c }) };
  };
  {
    const sinHaberes = ex('m4p_netos_imposibles', { ...base, totales: [{ ID_TOTAL: '2', N_TOTAL: 'Descuentos' }] });
    assert('17 sin el total «Haberes» en los totales: no puede, lo dice y hay que pedir el paquete de nuevo',
      sinHaberes.e.estado === 'no_puede' && sinHaberes.e.motivos.length === 1 && sinHaberes.e.motivos[0].includes('haberes') && sinHaberes.e.pedirDeNuevo, sinHaberes.e);
    assert('17 sin haberes: el control dice lo mismo que dijo la pantalla antes de correr',
      sinHaberes.r.error === `Sin controlar: ${sinHaberes.e.motivos[0]}.`, { r: sinHaberes.r.error, m: sinHaberes.e.motivos });
    const sinNorma = ex('m4p_netos_imposibles', { ...base, normas: base.normas.map(n => ({ ...n, ID_TOTAL: '' })) });
    assert('17 con el total pero sin el concepto que lo graba (normas sin ID_TOTAL): también no puede, igual que al correr',
      sinNorma.e.estado === 'no_puede' && sinNorma.r.error === `Sin controlar: ${sinNorma.e.motivos[0]}.`, { e: sinNorma.e, r: sinNorma.r.error });
    const sinNetoNiHaberes = ex('m4p_netos_imposibles', { ...base, totales: [{ ID_TOTAL: '2', N_TOTAL: 'Descuentos' }], conceptos: base.conceptos.filter(r => r.ID_CONCEPTO !== '9000') });
    assert('17 sin el neto y sin haberes: no puede (el neto solo se completaría en pantalla, pero con lo otro no alcanza)',
      sinNetoNiHaberes.e.estado === 'no_puede' && sinNetoNiHaberes.e.pide.length === 0 && sinNetoNiHaberes.e.motivos.length === 2, sinNetoNiHaberes.e);
    const ok17 = ex('m4p_netos_imposibles', base);
    assert('17 con haberes: sigue listo y corre (no se endurece de más)', ok17.e.estado === 'listo' && !ok17.r.error && ok17.r.conteos.evaluados > 0, { e: ok17.e, r: ok17.r.error });
  }
  {
    const sinTotales = ex('m4p_negativos', { ...base, normas: base.normas.map(n => ({ ...n, ID_TOTAL: '' })) });
    assert('18 sin columnas de totales ni de acumulados: no puede y hay que pedir el paquete de nuevo',
      sinTotales.e.estado === 'no_puede' && sinTotales.e.motivos.length === 1 && sinTotales.e.pedirDeNuevo, sinTotales.e);
    assert('18 sin totales: el control dice lo mismo que dijo la pantalla antes de correr',
      sinTotales.r.error === `Sin controlar: ${sinTotales.e.motivos[0]}.`, { r: sinTotales.r.error, m: sinTotales.e.motivos });
    const ok18 = ex('m4p_negativos', base);
    assert('18 con totales: corre y el chequeo previo no lo frena', ok18.e.estado !== 'no_puede' && !ok18.r.error, { e: ok18.e, r: ok18.r.error });
  }
  const sinFases = { ...carga, tablas: { ...base } };
  delete sinFases.tablas.fases_alta;
  const eF = evaluarNecesidades('m4p_netos', sinFases, armarPaquete(sinFases.tablas, {}), PERIODO);
  assert('01 sin fases_alta (opcional): listo con menos, con su texto', eF.estado === 'listo_con_menos' && eF.sinMirar.length === 1 && eF.sinMirar[0].includes('egresos'), eF);
  const eV = evaluarNecesidades('m4p_vencimientos', carga, pBase, PERIODO);
  assert('16 sin hist_contratos (obligatoria): no puede', eV.estado === 'no_puede' && eV.motivos.join().includes('hist_contratos') && eV.pedirDeNuevo, eV);
  assert('16 sin hist_tp_empl ni mod_contrat: el texto de lo que no mira sale una sola vez',
    eV.sinMirar.filter(t => t.includes('modalidad')).length === 1, eV.sinMirar);
  const conCols = { ...carga, tablas: { ...base, empleados: [{ ID_EMPLEADO: '1', CUIL: '' }], bancos: [{ ID_BANCO: '7', N_BANCO: 'BANCO DE PRUEBA' }],
    datos_pago: base.datos_pago.map(r => ({ ...r, NUM_CUENTA: '', FEC_ULT_ACTUALIZAC: '' })) } };
  const eB = evaluarNecesidades('m4p_bancarios', conCols, armarPaquete(conCols.tablas, {}), PERIODO);
  assert('06 con bancos y las columnas opcionales: listo', eB.estado === 'listo', eB);
  const vac = evaluarNecesidades('m4p_vacaciones', carga, pBase, PERIODO);
  assert('05 con tipo de pago en el acumulado: no se queja del tipo de pago', !vac.sinMirar.some(t => t.includes('tipo de pago')), vac);
  // La columna vino pero vacía: el control compara todo junto, y la pantalla lo avisa igual.
  const tpVacio = { ...base, acumulado_largo: ACUM_FILAS.map(r => ({ ...r, tp_pago: '' })) };
  const pTp = armarPaquete(tpVacio, {});
  const vac2 = evaluarNecesidades('m4p_vacaciones', { ...carga, tablas: tpVacio }, pTp, PERIODO);
  const rVac2 = runM4pVacaciones([], [], { paquete: pTp, period: PERIODO, carga: { ...carga, tablas: tpVacio } });
  assert('05 con tp_pago vacío: la pantalla avisa lo mismo que la nota del control',
    vac2.sinMirar.some(t => t.includes('tipo de pago')) && rVac2.notas.some(n => n.includes('tp_pago')), { e: vac2, n: rVac2.notas });
  // 07: la sociedad de la historia importa sólo si la empresa sale de la historia (empresa elegida en base entera).
  const e07 = evaluarNecesidades('m4p_dotacion', carga, paqueteA, PERIODO);
  const r07 = runM4pDotacion([], [], mapping);
  assert('07 con empresa elegida y la historia sin ID_SOCIEDAD: avisa lo mismo que la nota',
    e07.sinMirar.some(t => t.includes('dos sociedades')) && r07.notas.some(n => n.includes('ID_SOCIEDAD')), { e: e07, n: r07.notas });
  const e07b = evaluarNecesidades('m4p_dotacion', carga, pBase, PERIODO);
  const r07b = runM4pDotacion([], [], { paquete: pBase, period: PERIODO, carga });
  assert('07 con todas las empresas juntas: la sociedad no importa (ni la pantalla ni la nota lo avisan)',
    e07b.estado === 'listo' && !r07b.notas.some(n => n.includes('ID_SOCIEDAD')), { e: e07b, n: r07b.notas });
  const desconocido = evaluarNecesidades('m4p_no_existe', carga, pBase, PERIODO);
  assert('un control sin definición: no puede, con el motivo', desconocido.estado === 'no_puede' && desconocido.motivos.length === 1, desconocido);
}
{
  // El resultado de un control que corrió "con menos" repite lo que no miró.
  const r = runM4pBancarios([], [], mapping);
  assert('bancarios con menos: el resultado lleva lo que no miró', Array.isArray(r.sinMirar) && r.sinMirar.some(t => t.includes('sin nombre')), r.sinMirar);
  const s = summarizeM4pNetos(r);
  assert('...y la tarjeta lo dice como "Corrió con menos"', s.insights.some(i => i.type === 'warning' && i.label.startsWith('Corrió con menos')), s.insights);
}

// ── Tipo y versión del nombre de la carpeta ─────────────────────────────────

assert('nombre de carpeta: mensual', JSON.stringify(leerNombreCarpeta('2026-11 Mensual v2')) === JSON.stringify({ period: '2026-11', tipo: 'Mensual', version: 2 }));
assert('nombre de carpeta: jornal 1Q', JSON.stringify(leerNombreCarpeta('2026-11 1Q v1')) === JSON.stringify({ period: '2026-11', tipo: '1Q', version: 1 }));
assert('nombre de carpeta: con el cliente adelante', leerNombreCarpeta('BANFIELD 2026-11 Mensual v1')?.tipo === 'Mensual');
assert('nombre de carpeta: sin la versión no se adivina', leerNombreCarpeta('2026-11 Mensual') === null);
assert('nombre de carpeta: otro formato no se adivina', leerNombreCarpeta('paquete noviembre') === null && leerNombreCarpeta(null) === null);
assert('nombre de carpeta: mes imposible no matchea', leerNombreCarpeta('2026-13 Mensual v1') === null);
{
  // Al arrastrar la carpeta, los archivos llegan sin ruta: el nombre viene aparte.
  const sueltos = Object.entries(ARCHIVOS).map(([name, text]) => ({ name, webkitRelativePath: '', text: async () => text }));
  assert('leerCarga: sin ruta en los archivos, no inventa la carpeta', (await leerCarga(sueltos)).carpeta === null);
  assert('leerCarga: el nombre de la carpeta que se arrastró', (await leerCarga(sueltos, { carpeta: '2026-11 1Q v1' })).carpeta === '2026-11 1Q v1');
}

// ── 01 Variación de netos ────────────────────────────────────────────────────

{
  const r = runM4pNetos([], [], mapping);
  const f = Object.fromEntries(r.filas.map(x => [x.legajo, x]));
  assert('netos: 4 legajos evaluados (el 5 es de otra empresa)', r.conteos.evaluados === 4, r.filas.map(x => x.legajo));
  assert('netos: el legajo 1 (+10 %) no se marca', f['1'] && !f['1'].alerta && cerca(f['1'].varPct, 10));
  assert('netos: el legajo 2 sube +30 % con el retro aparte y no se marca (Guille 09/12: manda el neto sin retro ni no habituales)', f['2'] && !f['2'].alerta && cerca(f['2'].retro, 300) && cerca(f['2'].netoAct, 1300));
  assert('netos: ...sale informado como "explicado"', f['2']?.sugerencia === 'explicado' && /Informativo: el neto varía/.test(f['2'].obs), f['2']?.obs);
  assert('netos: el alta del mes sale marcada y explicada', f['3']?.alerta && f['3'].sugerencia === 'explicado' && f['3'].varPct === null);
  assert('netos: la final del 4 cuenta aunque se pagó con la empresa cerrada', f['4'] && cerca(f['4'].netoAct, 200) && cerca(f['4'].varPct, -80));
  assert('netos: 2 para revisar', r.conteos.alertas === 2);
  const s = summarizeM4pNetos(r);
  assert('summarize: cuenta en legajos', s.unit === 'legajo' && s.unitsTotal === 4 && s.unitsWithDiff === 2);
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
  // 01: una suba de 10 % justo, con centavos, no supera el umbral de 10 (D-131).
  const filas = [...HISTORIA,
    { legajo: '1', fec_pago: '2026-10-28', fec_imputacion: '2026-10-01', columna: 'IMP_NETO', valor: '1000.10' },
    { legajo: '1', fec_pago: '2026-11-28', fec_imputacion: '2026-11-01', columna: 'IMP_NETO', valor: '1100.11' },
    { legajo: '2', fec_pago: '2026-10-28', fec_imputacion: '2026-10-01', columna: 'IMP_NETO', valor: '1000' },
    { legajo: '2', fec_pago: '2026-11-28', fec_imputacion: '2026-11-01', columna: 'IMP_NETO', valor: '1125' },
  ];
  const tablas = { ...carga.tablas, acumulado_largo: filas };
  const r = runM4pNetos([], [], { paquete: armarPaquete(tablas, {}), period: PERIODO, carga: { ...carga, tablas } });
  const f1 = r.filas.find(f => f.legajo === '1');
  assert('netos: 10 % justo no se marca (sin ruido del float)', f1 && !f1.alerta && f1.varPct === 10, f1);
  assert('netos: 12,5 % se marca con el umbral de siempre', r.filas.find(f => f.legajo === '2')?.alerta === true && r.umbralPct === '10' && !r.parametrosCliente.length, r);
  // El porcentaje lo puede cargar el analista para el cliente: 12,5 % justo deja de marcarse y queda declarado.
  const pc = armarPaquete(tablas, { parametros: { cliente: { umbral_neto_pct: 12.5 } } });
  const rc = runM4pNetos([], [], { paquete: pc, period: PERIODO, carga: { ...carga, tablas } });
  assert('netos: con el umbral del cliente en 12,5 el legajo no se marca', rc.filas.find(f => f.legajo === '2')?.alerta === false && rc.umbralPct === '12,5', rc);
  assert('netos: el umbral del cliente se declara en el resultado', rc.parametrosCliente.some(x => x.nombre === 'umbral_neto_pct' && x.valor === 12.5), rc.parametrosCliente);
  // Sin nadie para comparar (nadie cobró el mes anterior), el resultado igual dice el umbral del cliente.
  const altas = { ...tablas, acumulado_largo: [...filas.filter(f => f.fec_pago !== '2026-10-28'),
    { legajo: '9', fec_pago: '2026-10-28', fec_imputacion: '2026-10-01', columna: 'IMP_SUELDO', valor: '0' }] };
  const ra = runM4pNetos([], [], { paquete: armarPaquete(altas, { parametros: { cliente: { umbral_neto_pct: 12.5 } } }), period: PERIODO, carga: { ...carga, tablas: altas } });
  assert('netos: sin nadie para comparar, se informa el umbral del cliente', ra.umbralPct === '12,5' && ra.parametrosCliente.some(x => x.nombre === 'umbral_neto_pct'), ra);
  assert('netos: un umbral de cero o de texto no vale y se avisa', [0, -5, 101, '15'].every(v => resolverParametros({ cliente: { umbral_neto_pct: v } }).valores.umbral_neto_pct === 10 && resolverParametros({ cliente: { umbral_neto_pct: v } }).avisos.length === 1));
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
  assert('netos: ...el neto varía 60 % pero el habitual 0 %: no se marca, se informa como explicado', f['7'] && !f['7'].alerta && cerca(f['7'].varPct, 60) && f['7'].varHabPct === 0 && f['7'].sugerencia === 'explicado');
  assert('netos: el anticipo pagado se saca de los dos lados', f['8'] && cerca(f['8'].habAct, 1000) && !f['8'].alerta && f['8'].sugerencia === 'explicado', f['8']);
  assert('netos v3: el descuento de un anticipo que no se pagó no se neutraliza (el habitual de octubre queda en el neto)',
    f['10'] && f['10'].varPct === 0 && cerca(f['10'].habAnt, 1000) && !f['10'].alerta, f['10']);
  assert('netos v3: anticipo descontado sin pagar en el mes: se marca siempre, como probablemente real, aunque el neto no varíe',
    f['11']?.alerta && f['11'].varPct === 0 && f['11'].sugerencia === 'real' && cerca(f['11'].anticipoSinPagar, 300) && f['11'].obs.includes('sin anticipo pagado'), f['11']);
  assert('netos v3: el anticipo pagado en un mes anterior y no descontado cubre el descuento del mes: el neto baja 30 %, el habitual no',
    f['12'] && !f['12'].alerta && f['12'].anticipoSinPagar === null && cerca(f['12'].habAct, 1000) && f['12'].varHabPct === 0 && f['12'].sugerencia === 'explicado', f['12']);
  const sinTotal = { ...tablas, totales: [{ ID_TOTAL: '2', N_TOTAL: 'Descuentos' }] };
  const r2 = runM4pNetos([], [], { paquete: armarPaquete(sinTotal, {}), period: PERIODO, carga: { ...carga, tablas: sinTotal } });
  assert('netos: sin un total "Haberes" no corre y lo dice', /haberes/i.test(r2.error || ''));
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
// La franja, la cuenta de la dotación y el calendario (js/controls/vistasPropias.js) leen estos mismos resultados.
{
  const { franjaDeVariacion, marcadosConCorte, rielDeDotacion } = await import('./js/controls/vistasPropias.js');
  const casos = [mapping, { paquete: armarPaquete(carga.tablas, {}), period: PERIODO, carga }].map(m => runM4pNetos([], [], m));
  assert('franja: con el corte de la corrida marca a los mismos que el control', casos.every(r => {
    const f = franjaDeVariacion(r);
    return f.corte === 10 && !f.cortePorEmpresa && marcadosConCorte(f, f.corte).length + f.sinAnteriorMarcados === r.conteos.alertas && f.puntos.length + f.sinAnterior === r.filas.length;
  }), casos.map(r => [r.conteos, franjaDeVariacion(r)]));
  const d = runM4pDotacion([], [], mapping), riel = rielDeDotacion(d);
  const [sale, llega] = [riel.pasos.filter(x => !x.tipo).reduce((t, x) => t + x.n, riel.pasos[0].n), riel.pasos.at(-2).n];
  assert('dotación: los pasos suman lo que tendría que dar', sale === llega && llega === d.cuenta.esperado, riel);
}

const correr = (fn, tablas, period = '2026-11', opts = {}) => revisar(() => fn([], [], { paquete: armarPaquete(tablas, opts), period, carga: { tablas } }));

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
  const { calendarioDe } = await import('./js/controls/vistasPropias.js');
  const cal = calendarioDe('m4p_vencimientos', r), enCal = cal.meses.flatMap(m => m.dias).flatMap(d => d.eventos), n = (es) => es.reduce((t, e) => t + e.n, 0);
  assert('calendario: cada fila cae en un día o queda nombrada aparte, y la prueba de más de 6 meses no usa la fecha de alta',
    n(enCal) + n(cal.sinFecha) === r.filas.length && cal.meses.every(m => ['2026-11', '2026-12'].includes(m.mes)) && cal.sinFecha.some(e => e.que === 'Prueba de más de 6 meses'), cal.sinFecha);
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
  assert('netos imposibles: sin total "Haberes" no corre y lo dice', /haberes/i.test(r2.error || ''), r2.error);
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

// ── Paquete cortado (PQA-5) y dos paquetes juntos (PQA-6) ────────────────────

{
  const P = '2026-11';
  const archivo = (name, text, carpeta) => ({ name, text: async () => text, ...(carpeta ? { webkitRelativePath: `${carpeta}/${name}` } : {}) });
  const cab = 'legajo;fec_pago;fec_imputacion;tp_pago;tp_imput;tabla;columna;id_concepto;nombre;tipo_concepto;valor;sociedad\r\n';
  const filaCsv = (l, col, v) => `${l};2026-11-28;2026-11-01;1;1;RL;${col};1;X;1;${v};S1\r\n`;
  const legs = Array.from({ length: 10 }, (_, i) => i + 1);
  const entero = cab + legs.map(l => filaCsv(l, 'IMP_NETO', l === 9 ? '-500.00' : '900.00') + filaCsv(l, 'TOT_HAB', '1000.00')).join('');
  const resto = [
    archivo('conceptos.csv', 'ID_CONCEPTO;NOMBRE_LARGO;N_ACUMULADO\r\n9000;LIQUIDO;IMP_NETO\r\n8900;TOTAL HABERES;TOT_HAB\r\n'),
    archivo('totales.csv', 'ID_TOTAL;N_TOTAL\r\n1;Haberes\r\n'),
    archivo('normas.csv', 'ID_CONCEPTO;SALIDA_TOTAL;ID_TOTAL\r\n8900;;1\r\n'),
    archivo('fases_alta.csv', `ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_BAJA\r\n${legs.map(l => `${l};2020-01-01;\r\n`).join('')}`),
  ];
  const resumen = (tablas) => archivo('resumen.json', JSON.stringify({ cliente: 'X', periodo: '202611', meses_acumulado: 1, tablas }));
  const correr17 = async (archivos) => {
    const c = await leerCarga(archivos);
    const p = armarPaquete(c.tablas);
    return { c, e: evaluarNecesidades('m4p_netos_imposibles', c, p, P), r: runM4pNetosImposibles([], [], { paquete: p, period: P, carga: c }) };
  };

  const bien = await correr17([archivo('acumulado_largo.csv', entero), ...resto, resumen([{ tabla: 'acumulado_largo', filas: 20 }, { tabla: 'fases_alta', filas: 10 }])]);
  assert('PQA-5: un paquete entero no se da por cortado y encuentra el neto negativo', Object.keys(bien.c.cortadas).length === 0 && bien.c.avisos.length === 0 && bien.e.estado === 'listo' && bien.r.conteos.alertas === 1, { c: bien.c.cortadas, e: bien.e });

  const aMitad = await correr17([archivo('acumulado_largo.csv', entero.slice(0, entero.indexOf('9;2026-11-28') - 14)), ...resto]);
  assert('PQA-5: la última fila incompleta delata el corte, aunque no haya resumen.json', aMitad.c.cortadas.acumulado_largo === 'la última fila está incompleta', aMitad.c.cortadas);
  assert('PQA-5: con el acumulado cortado el control no corre: «Sin controlar», y pide el paquete de nuevo',
    aMitad.e.estado === 'no_puede' && aMitad.e.pedirDeNuevo && aMitad.r.error?.startsWith('Sin controlar') && aMitad.r.error.includes('llegó cortada'), { e: aMitad.e, r: aMitad.r.error });

  const enElBorde = await correr17([archivo('acumulado_largo.csv', entero.slice(0, entero.indexOf('9;2026-11-28'))), ...resto, resumen([{ tabla: 'acumulado_largo', filas: 20 }])]);
  assert('PQA-5: cortado justo al final de una fila, lo delatan las filas que anotó la extracción',
    enElBorde.c.cortadas.acumulado_largo === 'trae 16 filas de las 20 que bajó la extracción' && enElBorde.e.estado === 'no_puede', enElBorde.c.cortadas);
  const sinCantidad = await correr17([archivo('acumulado_largo.csv', entero), ...resto, resumen([{ tabla: 'acumulado_largo' }, { tabla: 'fases_alta', filas: null }])]);
  assert('PQA-5: si el resumen no trae la cantidad no se compara nada', Object.keys(sinCantidad.c.cortadas).length === 0 && sinCantidad.e.estado === 'listo', sinCantidad.c.cortadas);
  const deMas = await correr17([archivo('acumulado_largo.csv', entero), ...resto, resumen([{ tabla: 'acumulado_largo', filas: 18 }])]);
  assert('PQA-5: más filas que las anotadas no es un corte: avisa y corre', Object.keys(deMas.c.cortadas).length === 0 && deMas.c.avisos.length === 1 && deMas.e.estado === 'listo', deMas.c);

  const otraTabla = await correr17([archivo('acumulado_largo.csv', entero), ...resto, archivo('hist_contratos.csv', 'ID_EMPLEADO;FEC_INI_CONTRATO;FEC_FIN_CONTRATO;FEC_FIN_PER_PRUEBA\r\n1;2020-01-01;;\r\n2;2020-0')]);
  assert('PQA-5: una tabla cortada que el control no usa no lo frena, y frena al que sí',
    otraTabla.e.estado === 'listo' && evaluarNecesidades('m4p_vencimientos', otraTabla.c, armarPaquete(otraTabla.c.tablas), P).estado === 'no_puede', otraTabla.c.cortadas);
  const opcional = await correr17([archivo('acumulado_largo.csv', entero), ...resto.slice(0, 3), archivo('fases_alta.csv', 'ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_BAJA\r\n1;2020-01-01;\r\n2;2020')]);
  const pOp = armarPaquete(opcional.c.tablas);
  assert('PQA-5: cortada una tabla opcional del control, tampoco corre', evaluarNecesidades('m4p_vencimientos', { ...opcional.c, tablas: { ...opcional.c.tablas, hist_contratos: [{ ID_EMPLEADO: '1' }] } }, pOp, P).motivos.some(m => m.includes('fases_alta llegó cortada')), opcional.c.cortadas);
  // La extracción la bajó y en la carpeta no está: se perdió al copiarla (D-184).
  const perdida = await correr17([archivo('acumulado_largo.csv', entero), ...resto, resumen([{ tabla: 'fases_alta', filas: 10 }, { tabla: 'bancos', filas: 15 },
    { tabla: 'netos_base', filas: 0 }, { tabla: 'val_contrato', filas: 8 }])]);
  assert('una tabla que la extracción bajó y no llegó se avisa; una sin filas o que la app no usa, no',
    tablasRotas(perdida.c).join() === 'La tabla bancos no llegó: la extracción bajó 15 filas. Los controles que la usan no corren.', tablasRotas(perdida.c));
  assert('…el control que no la usa corre igual', perdida.e.estado === 'listo', perdida.e);
  const pPer = armarPaquete(perdida.c.tablas);
  const motivosBanco = evaluarNecesidades('m4p_bancarios', perdida.c, pPer, P).motivos;
  assert('…y el que la usa no corre y dice cuál', motivosBanco.includes('la tabla bancos no llegó: la extracción bajó 15 filas'), motivosBanco);
  const sinTotales = await correr17([archivo('acumulado_largo.csv', entero), resto[0], ...resto.slice(2), resumen([{ tabla: 'totales', filas: 1 }])]);
  const enBlanco = await correr17([archivo('acumulado_largo.csv', entero), ...resto.slice(0, 3), archivo('fases_alta.csv', ''), resumen([{ tabla: 'fases_alta', filas: 20 }])]);
  assert('…un archivo de 0 bytes llegó vacío: no se dice además que no llegó', enBlanco.c.errores.join() === 'fases_alta.csv está vacío.'
    && tablasRotas(enBlanco.c).join() === 'La tabla fases_alta llegó vacía: la extracción bajó 20 filas. Los controles que la usan no corren.', [enBlanco.c.errores, tablasRotas(enBlanco.c)]);
  const ilegible = await correr17([archivo('acumulado_largo.csv', entero), ...resto.slice(0, 3), { name: 'fases_alta.csv', text: async () => { throw new Error('sin permiso'); } }, resumen([{ tabla: 'fases_alta', filas: 20 }])]);
  assert('…ni de uno que no se pudo leer, y el control que la usa sigue sin correr', /No se pudo leer fases_alta\.csv/.test(ilegible.c.errores.join())
    && tablasRotas(ilegible.c).join() === 'La tabla fases_alta no se pudo leer: la extracción bajó 20 filas. Los controles que la usan no corren.'
    && evaluarNecesidades('m4p_vencimientos', ilegible.c, armarPaquete(ilegible.c.tablas), P).motivos.some(m => m === 'la tabla fases_alta no se pudo leer: la extracción bajó 20 filas'), tablasRotas(ilegible.c));
  assert('…una obligatoria perdida se dice una sola vez', sinTotales.e.motivos.join() === 'la tabla totales no llegó: la extracción bajó 1 fila', sinTotales.e.motivos);

  // Un legajo que ingresó y egresó en el mes, y su fila de altas y bajas es la que falta: los dos la leen y no lo decían (D-184).
  const deAltas = {
    acumulado_largo: [fila('1', '2026-11-28', '2026-11-01', 'IMP_NETO', 800), fila('2', '2026-11-28', '2026-11-01', 'IMP_NETO', 800),
      fila('1', '2026-11-28', '2026-11-01', 'ACU_PRES', 50), fila('2', '2026-11-28', '2026-11-01', 'ACU_PRES', -50)],
    conceptos: [{ ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' }, { ID_CONCEPTO: '1011', NOMBRE_LARGO: 'ACUMULADO PRESENTISMO', N_ACUMULADO: 'ACU_PRES' }],
    normas: [{ ID_CONCEPTO: '9000', SALIDA_TOTAL: '', ID_TOTAL: '4' }], totales: [{ ID_TOTAL: '4', N_TOTAL: 'Neto' }],
    formas_pago: [{ ID_FORMA_PAGO: '2', N_FORMA_PAGO: 'Efectivo' }], bancos: [{ ID_BANCO: '7', N_BANCO: 'X' }], ausentismos: [],
    datos_pago: ['1', '2'].map(l => ({ ID_EMPLEADO: l, ID_DATO_PAGO: '1', FEC_INICIO: '2026-11-03 00:00:00', FEC_FIN: '', ID_BANCO: '7', ID_FORMA_PAGO: '2', CBU: '', NUM_CUENTA: '',
      FEC_ULT_ACTUALIZAC: l === '2' ? '2026-11-05 00:00:00' : '2020-01-01 00:00:00', ID_USUARIO: 'u' })),
    fases_alta: [{ ID_EMPLEADO: '1', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '' },
      { ID_EMPLEADO: '2', FEC_ALTA_EMPLEADO: '2026-11-03 00:00:00', FEC_BAJA: '2026-11-20 00:00:00' }],
  };
  for (const [id, run, texto] of [['m4p_bancarios', runM4pBancarios, 'no identifica los ingresos del mes'], ['m4p_negativos', runM4pNegativos, 'no reconoce los egresos del mes']]) {
    const con = (tablas, cortadas = {}) => ({ paquete: armarPaquete(tablas), period: P, carga: { tablas, cortadas } });
    const { fases_alta: _fa, ...sinFases } = deAltas;
    assert(`${id}: con las altas y bajas enteras no marca al que ingresó y egresó en el mes`, run([], [], con(deAltas)).conteos?.alertas === 0);
    assert(`${id}: con fases_alta cortada no corre`, /la tabla fases_alta llegó cortada/.test(run([], [], con({ ...deAltas, fases_alta: deAltas.fases_alta.slice(0, 1) }, { fases_alta: 'la última fila está incompleta' })).error || ''));
    const sin = run([], [], con(sinFases));
    assert(`${id}: si fases_alta no vino, corre y dice qué no mira`, sin.conteos?.alertas === 1 && sin.sinMirar?.some(t => t.startsWith(texto)), sin.sinMirar);
  }
  // El chequeo de tablas sin declarar mira de verdad.
  const espia = armarPaquete(deAltas);
  assert('un control que lee una tabla sin declararla queda a la vista',
    sinDeclarar(() => { espia.fases.get('1'); espia.tablas.bancos.length; return { controlId: 'm4p_vacaciones' }; }).tablas.join() === 'bancos,fases_alta');

  assert('la carpeta dice un mes y el paquete es de otro: se avisa', avisoOtroMes('2026-10 Mensual v1', P) === 'La carpeta se llama "2026-10 Mensual v1" y el paquete de adentro es de Noviembre 2026. Fijate si es la carpeta correcta.', avisoOtroMes('2026-10 Mensual v1', P));
  assert('…si coinciden, o el nombre no dice el mes, no', [['BANFIELD 2026-11 Mensual v1', P], ['Descargas', P], [null, P], ['2026-10 Mensual v1', null]].every(a => avisoOtroMes(...a) === null));

  const comillas = await leerCarga([archivo('totales.csv', 'ID_TOTAL;N_TOTAL\r\n1;Haberes\r\n2;"Descuen')]);
  assert('PQA-5: un texto entre comillas que no cierra también es un corte', !!comillas.cortadas.totales, comillas.cortadas);

  // Dos versiones soltadas juntas.
  const falla = async (archivos) => { try { await leerCarga(archivos); return null; } catch (err) { return err.message; } };
  const dos = await falla([archivo('conceptos.csv', 'A', '2026-11 Mensual v1'), archivo('totales.csv', 'A', '2026-11 Mensual v1'),
    archivo('conceptos.csv', 'A', '2026-11 Mensual v2'), archivo('totales.csv', 'A', '2026-11 Mensual v2')]);
  assert('PQA-6: dos carpetas juntas no se cargan, y el mensaje nombra las dos', dos?.includes('"2026-11 Mensual v1" y "2026-11 Mensual v2"') && dos.includes('No se cargó nada'), dos);
  assert('PQA-6: dos resumen.json también', !!(await falla([archivo('resumen.json', '{}'), archivo('resumen.json', '{}')])));
  assert('PQA-6: un archivo repetido que la app no usa no frena', (await falla([archivo('otra_cosa.csv', 'A'), archivo('otra_cosa.csv', 'A'), archivo('totales.csv', 'ID_TOTAL;N_TOTAL\n1;Haberes\n')])) === null);
}

assert(`legajosAlerta: ${corridasRevisadas()} corridas revisadas, ninguna con conteo incoherente`, corridasRevisadas() > 0, corridasRevisadas());

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
