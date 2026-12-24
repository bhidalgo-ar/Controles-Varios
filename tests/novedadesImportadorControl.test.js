// novedadesImportadorControl.test.js — El generador de importador de novedades (N1, D-070)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/novedadesImportadorControl.test.js
//
// Lo que este test fija, en orden de qué cuesta más caro si se rompe:
//   1. **Consolidación por legajo**: la planilla puede traer el mismo empleado
//      en dos filas y el importador tiene que SUMAR, no pisar. Es el bug más
//      caro del repo (D-042), y acá además el archivo generado se sube a Axton.
//   2. **Celda vacía ≠ 0**: lo que no está cargado no viaja al importador.
//   3. **El criollo no decide solo** (D-039): una columna sin código no entra
//      con un código adivinado — queda afuera con su motivo hasta que el
//      analista lo confirma en el Paso 2.
//   4. **Ida y vuelta**: el F2 que genera la app lo tiene que poder volver a
//      leer el propio lector ExpNov, con los mismos valores. Es el chequeo que
//      reemplaza, mientras no haya un F2 real en la máquina, a comparar contra
//      el archivo del cliente.
//
// Los datos son inventados —un export de cliente no entra al repo ni como
// fixture—; lo que se reproduce es la FORMA del archivo.

globalThis.document = { addEventListener: () => {} };

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;

const { parseExpNov, mergeExpNov } = await import('./js/parsers/expNovParser.js');
const {
  runNovedadesImportador, summarizeNovedadesImportador,
  buildF2Aoa, celdaF2, normalizarRotulo, DEFAULT_NOVEDADES_CONFIG,
  chequeosDelArmado, f2FileName,
} = await import('./js/controls/novedadesImportador.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { sugerirCodigo } = await import('./js/ui/novedadesImportadorConfigEditor.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

/** Arma un .xlsx en memoria a partir de filas crudas. */
function xlsxDe(aoa, sheetName = 'd  axFiles HidalgoExpNov_1132_2') {
  const wb = XLSXmod.utils.book_new();
  XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(aoa), sheetName);
  return XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' });
}

/** Corre el control sobre una planilla, como lo hace el wizard. */
function correr(aoa, { config = {}, legajoKeyMode, period = '2026-07' } = {}) {
  const { parsedRows, parseMetadata } = parseExpNov(xlsxDe(aoa));
  return runNovedadesImportador(parsedRows, [], {
    period,
    legajoKeyMode,
    novedadesMeta: parseMetadata,
    novedadesConfig: { ...DEFAULT_NOVEDADES_CONFIG(), ...config },
  });
}

// ── 1. La entrada del registry ────────────────────────────────────────────────

{
  const ctrl = CONTROL_REGISTRY.novedades_importador;
  assert('el control está en el registry', !!ctrl);
  assert('no pide el Tabulado: arma un archivo, no cruza dos', ctrl.tabRequired === false);
  assert('pide la planilla de novedades como archivo primario',
    ctrl.additionalFiles[0].key === 'novedades'
    && ctrl.additionalFiles[0].fileType === 'novedades_axton_file');
  assert('es una variante "Generar Reporte" de su grupo',
    ctrl.group.id === 'novedades_importador' && ctrl.group.mode === 'Generar Reporte' && ctrl.group.primary === true);
  assert('ofrece el importador ya armado como archivo opcional para controlar lo generado',
    ctrl.additionalFiles[1].key === 'f2Armado'
    && ctrl.additionalFiles[1].fileType === 'f2_armado_file'
    && ctrl.additionalFiles[1].optional === true);
  assert('declara que no mide con el monto de diferencia del cliente: cierra al centavo (D-069)',
    typeof ctrl.ownTolerance?.note === 'string');
  assert('su config viaja al run() como novedadesConfig',
    ctrl.config[0].mappingKey === 'novedadesConfig');
}

// ── 2. Caso base: la planilla entra al importador ─────────────────────────────

const base = [
  ['Unidad Organizativa', '1132', 'PLANTA NORTE', '09/08/2024'],
  [null, null, null, 'Sueldo Basico', 'Horas Extras 50%', 'Premio'],
  ['Legajo', 'Apellido y Nombres', 'CUIL', '1000', '1100', '2500'],
  ['1', 'Sanguinetti', '(inventado)', '1$159811,7958', 8, null],
  ['2', 'Falcioni', '(inventado)', '1$400', null, 0],
];

{
  const r = correr(base);
  assert('arma una fila por legajo', r.filas.length === 2);
  assert('la unidad organizativa sale del archivo cuando el archivo la trae',
    r.uo.nro === '1132' && r.uo.nombre === 'PLANTA NORTE' && r.uo.origen === 'archivo');
  assert('el nombre del empleado viaja al importador (lo recibe el analista, no Finanzas)',
    r.filas[0].nombre === 'Sanguinetti');
  assert('separa cantidad e importe de la celda cantidad$importe',
    r.filas[0].valores.get('1000').cantidad === 1
    && Math.abs(r.filas[0].valores.get('1000').importe - 159811.7958) < 0.00001);
  assert('una cantidad suelta viaja sin importe (no se le inventa uno)',
    r.filas[0].valores.get('1100').cantidad === 8 && r.filas[0].valores.get('1100').importe === null);
  assert('la celda vacía NO viaja al importador (no es cero)',
    r.filas[0].valores.has('2500') === false);
  assert('un cero escrito SÍ viaja: hay dato y vale cero',
    r.filas[1].valores.get('2500').cantidad === 0);
  assert('los totales por concepto salen por código',
    r.conceptos.find(c => c.codigo === '1000').legajos === 2
    && Math.abs(r.conceptos.find(c => c.codigo === '1000').importeTotal - 160211.7958) < 0.00001);
  assert('el importador cuadra contra la planilla leída',
    r.summary.cuadraImporte === true && r.summary.cuadraCantidad === true);
  assert('nada quedó afuera', r.afuera.length === 0);

  const s = summarizeNovedadesImportador(r);
  assert('el semáforo cuenta legajos, no filas de cálculo',
    s.unit === 'legajo' && s.unitsTotal === 2 && s.unitsWithDiff === 0);
  assert('sin nada afuera, la tarjeta sale en verde', s.status === 'success');
}

// ── 3. Un legajo con dos filas: se SUMA, no se pisa ──────────────────────────

{
  const r = correr([
    ['Unidad Organizativa', '1132', 'PLANTA NORTE'],
    ['Legajo', 'Apellido y Nombres', '1000', '1100'],
    ['1', 'Sanguinetti', '1$500', 4],
    ['1', 'Sanguinetti', '2$300,50', 3],
    ['2', 'Falcioni', '1$100', null],
  ]);
  assert('el legajo repetido queda como un solo empleado', r.filas.length === 2);
  assert('las cantidades del legajo repetido se suman',
    r.filas[0].valores.get('1000').cantidad === 3 && r.filas[0].valores.get('1100').cantidad === 7);
  assert('los importes del legajo repetido se suman, no se pisan',
    Math.abs(r.filas[0].valores.get('1000').importe - 800.50) < 0.001);
  assert('avisa cuántos legajos venían repetidos', r.summary.legajosConsolidados === 1);
  assert('el importe total no se duplica ni se pierde',
    Math.abs(r.summary.importeTotal - 900.50) < 0.001);
}

// ── 4. `'007'` y `'7'` son el mismo empleado según el cliente (D-038) ─────────

{
  const planilla = [
    ['Unidad Organizativa', '1132', 'PLANTA NORTE'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['007', 'Sanguinetti', '1$500'],
    ['7', 'Sanguinetti', '1$300'],
  ];
  const conDefault = correr(planilla);
  assert('con la clave por default son el mismo empleado y se suman',
    conDefault.filas.length === 1 && Math.abs(conDefault.summary.importeTotal - 800) < 0.001);
  assert('avisa que el mismo legajo viene escrito de dos formas',
    conDefault.avisos.some(a => a.includes('formas distintas')));

  const literal = correr(planilla, { legajoKeyMode: 'trim' });
  assert('con la clave literal del cliente son dos empleados distintos',
    literal.filas.length === 2);
}

// ── 5. Columna sin código: no entra con un código adivinado (D-039) ──────────

const conSinCodigo = [
  ['Unidad Organizativa', '1132', 'PLANTA NORTE'],
  [null, null, 'Sueldo Basico', 'Horas Extras 50%', 'Observaciones'],
  ['Legajo', 'Apellido y Nombres', '1000', null, null],
  ['1', 'Sanguinetti', '1$500', 6, 'revisar con la analista'],
  ['2', 'Falcioni', '1$300', 2, null],
];

{
  const r = correr(conSinCodigo);
  assert('la columna sin código no entra al importador',
    r.conceptos.length === 1 && r.conceptos[0].codigo === '1000');
  assert('sale listada como "quedó afuera", con el motivo y cuántas celdas',
    r.afuera.filter(a => a.motivo === 'columna_sin_codigo').length === 2
    && r.afuera.some(a => a.rotulo === 'Horas Extras 50%' && a.celdas === 2));
  assert('los legajos afectados por una columna sin código se cuentan',
    r.summary.legajosConAfuera === 2);
  assert('la tarjeta no sale en verde con algo afuera',
    summarizeNovedadesImportador(r).status === 'warning');

  // El analista confirma el código en el Paso 2 → recién ahí entra.
  const conMapeo = correr(conSinCodigo, {
    config: { codigoPorRotulo: { 'HORAS EXTRAS 50%': '1100' } },
  });
  assert('con el código confirmado en el Paso 2, la columna entra al importador',
    conMapeo.conceptos.some(c => c.codigo === '1100' && c.origen === 'catalogo')
    && conMapeo.filas[0].valores.get('1100').cantidad === 6);
  assert('el mapeo se resuelve por rótulo, no por letra de columna',
    normalizarRotulo(' horas   extras 50% ') === 'HORAS EXTRAS 50%');
  assert('con una columna resuelta, la otra sigue siendo la única que quedó afuera',
    conMapeo.afuera.length === 1 && conMapeo.afuera[0].rotulo === 'Observaciones');

  // Si el analista le asigna código a la columna de notas, el texto que tiene
  // adentro pasa a ser un valor de un concepto que no se pudo leer: sale con su
  // motivo, no como 0,00.
  const notasConCodigo = correr(conSinCodigo, {
    config: { codigoPorRotulo: { 'HORAS EXTRAS 50%': '1100', OBSERVACIONES: '9999' } },
  });
  assert('un valor que no es número en una columna ya resuelta queda afuera con su motivo',
    notasConCodigo.afuera.length === 1
    && notasConCodigo.afuera[0].motivo === 'valor_no_parseable'
    && notasConCodigo.afuera[0].codigo === '9999'
    && notasConCodigo.afuera[0].legajo === '1');
  assert('ese valor no entra al importador como cero',
    !notasConCodigo.filas.find(f => f.legajo === '1').valores.has('9999'));

  // La columna de notas se deja afuera a propósito.
  const conExcluida = correr(conSinCodigo, {
    config: { codigoPorRotulo: { 'HORAS EXTRAS 50%': '1100' }, rotulosExcluidos: ['Observaciones'] },
  });
  assert('la columna excluida a propósito no sale como problema',
    conExcluida.afuera.length === 0
    && conExcluida.columnasExcluidas.length === 1
    && conExcluida.columnasExcluidas[0].rotulo === 'Observaciones');
  assert('sin nada afuera y con la UO del archivo, la tarjeta sale en verde',
    summarizeNovedadesImportador(conExcluida).status === 'success');
}

// ── 6. Fila con datos y sin legajo, y el total al pie del analista ─────────────

{
  const r = correr([
    ['Unidad Organizativa', '1132', 'PLANTA NORTE'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['1', 'Sanguinetti', '1$500'],
    [null, 'Silva', '1$500'],
    [null, 'TOTAL', '1$1000'],
  ]);
  assert('la fila sin legajo no entra al importador', r.filas.length === 1);
  assert('la fila sin legajo sale listada, no descartada en silencio',
    r.afuera.length === 1 && r.afuera[0].motivo === 'fila_sin_legajo' && r.afuera[0].fila === 4);
  assert('el total al pie se informa como nota', r.avisos.some(a => /La fila 5 es un total al pie/.test(a)));
}

// ── 7. La unidad organizativa: del archivo, del analista, o de nadie ─────────

{
  const sinUo = [
    ['Empresa', 'MERZ ARGENTINA', '01/07/2026'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['1', 'Sanguinetti', '1$500'],
  ];
  const r = correr(sinUo);
  assert('cuando el archivo declara Empresa y no UO, se informa como tal',
    r.uo.etiqueta === 'Empresa' && r.uo.nombre === 'MERZ ARGENTINA');

  const soloLegajo = correr([
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['1', 'Sanguinetti', '1$500'],
  ]);
  assert('sin unidad organizativa en ningún lado, el importador se arma pero lo avisa',
    soloLegajo.uo.origen === 'sin_declarar'
    && summarizeNovedadesImportador(soloLegajo).status === 'warning'
    && summarizeNovedadesImportador(soloLegajo).insights.some(i => i.label.includes('unidad organizativa')));

  const declarada = correr(soloLegajo === null ? [] : [
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['1', 'Sanguinetti', '1$500'],
  ], { config: { uoNro: '4', uoNombre: 'AGUAS Y GASEOSAS' } });
  assert('la UO que carga el analista en el Paso 2 gana',
    declarada.uo.origen === 'analista' && declarada.uo.nombre === 'AGUAS Y GASEOSAS');
}

// ── 8. El formato de celda del importador ────────────────────────────────────

{
  assert('cantidad e importe salen pegados con $, con coma decimal',
    celdaF2({ cantidad: 1, importe: 159811.7958 }) === '1$159811,7958');
  assert('una cantidad sola sale como número, no como texto',
    celdaF2({ cantidad: 8, importe: null }) === 8);
  assert('sin cantidad ni importe no hay celda: no viaja un cero',
    celdaF2({ cantidad: null, importe: null }) === null);
  assert('un cero escrito sale como cero',
    celdaF2({ cantidad: 0, importe: null }) === 0);
  assert('un importe sin cantidad conserva la forma que trajo el archivo',
    celdaF2({ cantidad: null, importe: 500 }) === '$500');
}

// ── 9. Ida y vuelta: el F2 generado lo vuelve a leer el lector ExpNov ────────

{
  const r = correr(base);
  const aoa = buildF2Aoa(r, { fecha: '20/08/2026' });

  assert('el F2 lleva la metadata de la UO en la fila 1',
    aoa[0][0] === 'Unidad Organizativa' && aoa[0][1] === '1132' && aoa[0][2] === 'PLANTA NORTE');
  assert('el encabezado del F2 son Legajo, Apellido y Nombres y un código por concepto',
    aoa[1][0] === 'Legajo' && aoa[1][1] === 'Apellido y Nombres'
    && aoa[1].slice(2).join(',') === '1000,1100,2500');
  assert('el F2 NO lleva fila de nombres en criollo: los de SIASA y Merz traen sólo códigos',
    aoa[2][0] === '1');
  assert('la celda que no tenía novedad sale vacía en el F2, no en cero',
    aoa[2][4] === null && aoa[3][4] === 0);
  assert('el F2 tiene una fila por legajo', aoa.length === 4);
  assert('el legajo sale al F2 tal como lo escribió el cliente, sin normalizar',
    aoa[2][0] === '1');

  // Y ahora la vuelta: el lector tiene que sacar los mismos valores.
  const { parsedRows: leidas } = parseExpNov(xlsxDe(aoa, 'HidalgoExpNov_1132_2'));
  const deUno = leidas.filter(x => x.legajo === '1');
  assert('el lector vuelve a leer el importador generado',
    leidas.length === r.summary.celdasEnF2);
  assert('el importe sobrevive el ida y vuelta con todos sus decimales',
    Math.abs(deUno.find(x => x.codigo === '1000').importe - 159811.7958) < 0.00001);
  assert('la cantidad suelta sobrevive como cantidad, sin importe inventado',
    deUno.find(x => x.codigo === '1100').cantidad === 8
    && deUno.find(x => x.codigo === '1100').importe === null);
  assert('la celda vacía sigue vacía después del ida y vuelta',
    deUno.some(x => x.codigo === '2500') === false);
}

// ── 10. Contra el importador ya armado (el caso de Aguas y Gaseosas) ─────────

{
  const planilla = [
    ['Unidad Organizativa', '4', 'AGUAS Y GASEOSAS'],
    ['Legajo', 'Apellido y Nombres', '1000', '1100'],
    ['1', 'Sanguinetti', '1$500', 4],
    ['2', 'Falcioni', '1$300', null],
    ['3', 'Lucchetti', '1$200', null],
  ];
  // El importador que se subió a mano: al legajo 3 no llegó (el caso real de
  // SIASA 07/2026), el 1 tiene otro importe, y al 2 alguien le agregó un
  // concepto que la planilla del cliente no traía.
  const armado = [
    ['Unidad Organizativa', '4', 'AGUAS Y GASEOSAS'],
    ['Legajo', 'Apellido y Nombres', '1000', '1100', '2500'],
    ['1', 'Sanguinetti', '1$450', 4, null],
    ['2', 'Falcioni', '1$300', null, '1$100'],
  ];

  const { parsedRows, parseMetadata } = parseExpNov(xlsxDe(planilla));
  const { parsedRows: filasArmado }   = parseExpNov(xlsxDe(armado));
  const r = runNovedadesImportador(parsedRows, [], {
    period: '2026-07',
    novedadesMeta: parseMetadata,
    novedadesConfig: DEFAULT_NOVEDADES_CONFIG(),
    f2ArmadoRows: filasArmado,
  });

  assert('el legajo que está en la planilla y NO llegó al importador sale marcado, no escondido',
    r.contra.soloGenerado.some(x => x.legajo === '3' && x.codigo === '1000'));
  assert('lo que está en el importador armado y no en la planilla también sale',
    r.contra.soloArmado.some(x => x.legajo === '2' && x.codigo === '2500'));
  assert('el importe que difiere sale con los dos números',
    r.contra.difiere.some(x => x.legajo === '1' && x.codigo === '1000'
      && x.importeGenerado === 500 && x.importeArmado === 450));
  assert('lo que coincide no se cuenta como diferencia',
    r.contra.coincide.some(x => x.legajo === '1' && x.codigo === '1100'));
  assert('los legajos a revisar son una unión, no una suma',
    r.summary.legajosParaRevisar === 3);
  assert('el semáforo cuenta esos legajos',
    summarizeNovedadesImportador(r).unitsWithDiff === 3
    && summarizeNovedadesImportador(r).unitsTotal === 3);

  // Sin el archivo opcional no hay comparación — y eso no es "todo coincide".
  const sinArmado = correr(planilla);
  assert('sin el importador armado, el control genera y no compara nada',
    sinArmado.contra === null && sinArmado.summary.contraDifiere === null);
}

// ── 11. La consolidación también del lado del importador ya armado ───────────

{
  const planilla = [
    ['Unidad Organizativa', '4', 'AGUAS Y GASEOSAS'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['2', 'Sanguinetti', '2$800'],
  ];
  // El mismo legajo en dos filas del lado del archivo armado: se SUMA, no se
  // pisa. Con la última pisando a la anterior, este caso daría una diferencia
  // de $ 500 que no existe.
  const armado = [
    ['Unidad Organizativa', '4', 'AGUAS Y GASEOSAS'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['2', 'Sanguinetti', '1$500'],
    ['2', 'Sanguinetti', '1$300'],
  ];
  const { parsedRows, parseMetadata } = parseExpNov(xlsxDe(planilla));
  const { parsedRows: filasArmado }   = parseExpNov(xlsxDe(armado));
  const r = runNovedadesImportador(parsedRows, [], {
    novedadesMeta: parseMetadata, novedadesConfig: DEFAULT_NOVEDADES_CONFIG(),
    f2ArmadoRows: filasArmado,
  });
  assert('el legajo repetido del importador armado se suma antes de comparar',
    r.contra.difiere.length === 0 && r.contra.coincide.length === 1);

  // Una diferencia de centavos entre dos importadores del mismo mes es un error
  // de armado: no la tapa ningún umbral.
  const porCentavos = [
    ['Unidad Organizativa', '4', 'AGUAS Y GASEOSAS'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['2', 'Sanguinetti', '2$799,50'],
  ];
  const c = parseExpNov(xlsxDe(porCentavos));
  const r2 = runNovedadesImportador(parsedRows, [], {
    novedadesMeta: parseMetadata, novedadesConfig: DEFAULT_NOVEDADES_CONFIG(),
    f2ArmadoRows: c.parsedRows,
  });
  assert('una diferencia de centavos contra el importador armado no se tapa',
    r2.contra.difiere.length === 1);
}

// ── 12. Las ramas de error y la sugerencia del catálogo ──────────────────────

{
  const vacia = runNovedadesImportador([], [], { novedadesMeta: {}, novedadesConfig: {} });
  assert('sin ninguna novedad cargada, el control lo dice en español y no arma nada',
    typeof vacia.error === 'string' && vacia.error.includes('novedad'));
  assert('el error sale como aviso en la tarjeta, no como excepción',
    summarizeNovedadesImportador(vacia).status === 'warning'
    && summarizeNovedadesImportador(vacia).unit === null);

  const catalogo = [
    { codigo: '1100', descripcion: 'Horas Extras 50%', alias: ['HS EXTRAS 50'] },
    { codigo: '4899', descripcion: 'Cochera imponible', alias: [] },
  ];
  assert('el catálogo del cliente sugiere el código por rótulo exacto',
    sugerirCodigo('horas extras 50%', catalogo)?.codigo === '1100');
  assert('la sugerencia también mira los alias del catálogo',
    sugerirCodigo('Hs Extras 50', catalogo)?.codigo === '1100');
  assert('un match parcial NO sugiere nada: "COCHERA" agarra el concepto equivocado',
    sugerirCodigo('Cochera', catalogo) === null);
}

// ── Lo que no se pudo leer saca el verde (AXT-5) ─────────────────────────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const enc = [['Unidad Organizativa', '1132', 'PLANTA NORTE'], ['Legajo', 'Apellido y Nombres', '1100', '2500']];
  const ilegible = correr([...enc, ['1', 'Sanguinetti', 8, 'pendiente'], ['2', 'Falcioni', 4, 2]]);
  const s = summarizeNovedadesImportador(ilegible);
  assert('el valor ilegible sale con el legajo de su fila', ilegible.afuera[0].legajo === '1');
  assert('…ese legajo cuenta como el que tiene algo afuera', s.unitsWithDiff === 1 && s.unitsTotal === 2);
  assert('…y no sale verde: el titular dice qué quedó afuera',
    semaforoTierOf(s, 2) !== 'ok' && s.status === 'warning' && s.headline.includes('1 valor ilegible'));

  const sinLegajo = summarizeNovedadesImportador(correr([...enc, ['1', 'Sanguinetti', 8, 1], [null, 'Silva', 8, '1$9000']]));
  assert('una fila con novedades y sin legajo: amarillo, aunque no haya a quién cargársela',
    semaforoTierOf(sinLegajo, 2) === 'warn' && sinLegajo.unitsWithDiff === 0 && sinLegajo.headline.includes('1 fila sin legajo'));

  const conTotal = summarizeNovedadesImportador(correr([...enc, ['1', 'Sanguinetti', 8, 1], [null, 'TOTAL GENERAL', 8, 1]]));
  assert('un total al pie no es una fila perdida: verde y sin mención de algo afuera',
    semaforoTierOf(conTotal, 2) === 'ok' && conTotal.status === 'success' && !/afuera/.test(conTotal.headline + conTotal.contextNote));

  // El legajo cuya única novedad no se pudo leer no llega al F2, pero es un empleado de la cuenta.
  const unico = summarizeNovedadesImportador(correr([...enc, ['1', 'Sanguinetti', 8, 1], ['2', 'Falcioni', 'pendiente', null]]));
  assert('el que quedó entero afuera también está en el total', unico.unitsWithDiff === 1 && unico.unitsTotal === 2);

  const nada = correr([...enc, ['1', 'Sanguinetti', 'pendiente', null]]);
  assert('si no entró ninguna novedad: sin controlar, y no dice que la planilla está vacía',
    !nada.error && semaforoTierOf(summarizeNovedadesImportador(nada), 2) === 'unchecked'
    && summarizeNovedadesImportador(nada).headline.includes('1 valor ilegible'));
  assert('…ni dice que el concepto "no tiene ninguna celda cargada": la tenía y no se leyó',
    !nada.conceptosSinCarga.some(c => c.codigo === '1100') && nada.conceptosSinCarga.some(c => c.codigo === '2500'));
}

// ── El importador nunca lleva un valor adivinado, y lo sumado se dice ─────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const enc = [['Unidad Organizativa', '1132', 'PLANTA NORTE'], ['Legajo', 'Apellido y Nombres', '1100', '2500']];
  const enElF2 = (r) => JSON.stringify(buildF2Aoa(r).slice(2));

  const media = correr([...enc, ['1', 'Sanguinetti', 8, 1], ['2', 'Falcioni', '2$pendiente', 1]]);
  const sm = summarizeNovedadesImportador(media);
  assert('una celda leída a medias queda entera afuera del importador',
    media.filas.find(f => f.legajo === '2').valores.size === 1 && !enElF2(media).includes('2$'));
  assert('…con su motivo, y sin verde',
    media.afuera.some(a => a.legajo === '2' && a.motivo === 'valor_no_parseable' && /mitad/.test(a.detalle)) && semaforoTierOf(sm, 2) !== 'ok');

  const horas = correr([...enc, ['1', 'Sanguinetti', 8, 1], ['2', 'Falcioni', '8hs', 1]]);
  assert('"8hs" no viaja como 8', horas.filas.find(f => f.legajo === '2').valores.size === 1
    && semaforoTierOf(summarizeNovedadesImportador(horas), 2) !== 'ok');

  const encDup = [['Unidad Organizativa', '1132', null, null], ['Legajo', 'Apellido y Nombres', '2500', '2500']];
  const dup = correr([...encDup, ['1', 'Sanguinetti', '1$100', '1$250'], ['2', 'Falcioni', '1$100', null]]);
  const sd = summarizeNovedadesImportador(dup);
  assert('dos columnas con el mismo código se suman en una novedad',
    dup.summary.novedadesSumadas === 1 && celdaF2(dup.filas.find(f => f.legajo === '1').valores.get('2500')) === '2$350');
  assert('…se dice, y el control no sale verde',
    semaforoTierOf(sd, 2) === 'warn' && sd.status === 'warning'
    && sd.insights.some(i => /mismo código/.test(i.label) && i.value === 1));
  assert('…y no se cuenta como un empleado con varias filas', dup.summary.legajosConsolidados === 0);
  const sinCruce = correr([...encDup, ['1', 'Sanguinetti', '1$100', null], ['2', 'Falcioni', null, '1$250']]);
  assert('si nadie tiene las dos cargadas no se sumó nada: verde',
    sinCruce.summary.novedadesSumadas === 0 && semaforoTierOf(summarizeNovedadesImportador(sinCruce), 2) === 'ok');

  const vieja = { ...dup, columnasSumadas: undefined, summary: { ...dup.summary, novedadesSumadas: undefined } };
  const sv = summarizeNovedadesImportador(vieja);
  assert('una corrida guardada antes de este aviso no inventa ninguno',
    semaforoTierOf(sv, 2) === 'ok' && !/undefined|NaN/.test(JSON.stringify(sv)));
  const sumaDos = res => chequeosDelArmado(res).find(c => /suma dos columnas/.test(c.label));
  assert('…ni muestra con tilde un chequeo que en ese momento no se hacía', sumaDos(vieja) === undefined
    && sumaDos({ ...vieja, summary: { ...vieja.summary, novedadesSumadas: 0 } }).ok === true
    && sumaDos({ ...vieja, summary: { ...vieja.summary, novedadesSumadas: 2 } }).ok === false);

  const deci = correr([...enc, ['1', 'Sanguinetti', 0.1, '1$1236,3'], ['1', 'Sanguinetti', 0.2, '1$0,1']]);
  const v = deci.filas[0].valores;
  assert('la suma de dos filas no arrastra decimales de más',
    celdaF2(v.get('1100')) === 0.3 && celdaF2(v.get('2500')) === '2$1236,4');
}

// ── Varias planillas juntas: una por unidad organizativa (D-175) ──────────────

{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const RAIZ = 'EMPRESA INVENTADA SA » Unidad Principal » ';
  const planilla = (nro, uo, ...filas) => [
    ['Unidad Organizativa', nro, uo && RAIZ + uo], ['Legajo', 'Apellido y Nombres', '1100', '2500', null], ...filas,
  ];
  const leer = (fileName, aoa) => ({ fileName, ...parseExpNov(xlsxDe(aoa)) });
  const juntas = (entries, { armados = [], config = {} } = {}) => {
    const { parsedRows, parseMetadata } = mergeExpNov(entries);
    const f2 = armados.length ? mergeExpNov(armados) : null;
    return runNovedadesImportador(parsedRows, [], {
      period: '2026-07', novedadesMeta: parseMetadata,
      novedadesConfig: { ...DEFAULT_NOVEDADES_CONFIG(), ...config },
      f2ArmadoRows: f2?.parsedRows, f2ArmadoMeta: f2?.parseMetadata,
    });
  };

  const convenio = leer('convenio.xlsx', planilla(null, 'CONVENIO', ['1', 'Sanguinetti', 8, '1$100'], ['2', 'Falcioni', 4, null]));
  const fuera    = leer('fuera.xlsx', planilla('77', 'FUERA DE CONVENIO', ['3', 'Erviti', 5, '1$250,5']));
  const f2Conv   = leer('F2 convenio.xlsx', planilla('55', 'Convenio', ['1', 'Sanguinetti', 8, '1$100'], ['2', 'Falcioni', 4, null]));
  const f2Fuera  = leer('F2 fuera.xlsx', planilla('77', 'FUERA DE CONVENIO', ['3', 'Erviti', 6, '1$250,5']));

  const uno = mergeExpNov([convenio]);
  assert('una sola planilla se lee igual que siempre', uno.parsedRows === convenio.parsedRows
    && uno.parseMetadata.unidadOrganizativa.nombre === RAIZ + 'CONVENIO' && uno.parseMetadata.planillas === undefined
    && juntas([convenio]).porUo === undefined);

  const r = juntas([convenio, fuera], { armados: [f2Fuera, f2Conv] });
  assert('entran los legajos de las dos planillas', r.filas.length === 3 && r.summary.celdasEnF2 === 5);
  assert('sale un importador por planilla, cada uno con su gente', r.porUo.length === 2
    && r.porUo.map(p => p.filas.map(f => f.legajo).join()).join('|') === '1,2|3');
  assert('…y su unidad: el número que la planilla no trae sale del importador ya armado',
    r.porUo.map(p => p.uo.nro).join() === '55,77');
  assert('…y su nombre de archivo, con lo que distingue a la unidad',
    r.porUo.map(p => f2FileName(p)).join() === 'F2_Consolidada_CONVENIO_072026.xlsx,F2_Consolidada_FUERA_DE_CONVENIO_072026.xlsx');
  const vuelta = parseExpNov(xlsxDe(buildF2Aoa(r.porUo[1])));
  assert('ida y vuelta: el importador de la segunda planilla lleva sólo lo suyo',
    vuelta.parsedRows.length === 2 && vuelta.parsedRows.every(x => x.legajo === '3')
    && vuelta.parseMetadata.unidadOrganizativa.numero === '77');
  assert('los totales suman las dos y cuadran', r.summary.cuadraImporte && r.summary.cuadraCantidad
    && Math.abs(r.summary.importeTotal - 350.5) < 0.001);
  assert('contra los importadores ya armados, sin importar el orden en que se cargaron',
    r.contra.coincide.length === 4 && r.contra.difiere.length === 1 && r.contra.difiere[0].legajo === '3'
    && r.contra.soloArmado.length === 0 && r.contra.soloGenerado.length === 0);
  const sr = summarizeNovedadesImportador(r);
  assert('el corte por unidad organizativa dice en cuál está la diferencia',
    sr.resumen.byGroup.empresa.map(g => g.key).join() === 'FUERA DE CONVENIO');

  // El mismo número de fila de otra planilla es otra persona, y la misma letra, otra columna.
  const suelta = leer('a.xlsx', planilla('1', 'A', ['1', 'Sanguinetti', 'pendiente', null], [null, null, 9, null]));
  const otra   = leer('b.xlsx', planilla('2', 'B', ['2', 'Falcioni', 3, 1]));
  const f = juntas([otra, suelta]);
  assert('lo que quedó afuera dice de qué archivo es, y es del legajo que corresponde',
    f.afuera.some(a => a.motivo === 'valor_no_parseable' && a.legajo === '1' && a.archivo === 'a.xlsx')
    && f.afuera.some(a => a.motivo === 'fila_sin_legajo' && a.fila === 4 && a.archivo === 'a.xlsx'));

  const cruzadas = juntas([
    leer('a.xlsx', [['Unidad Organizativa', '1', 'A'], ['Legajo', 'Apellido y Nombres', '1100'], ['1', 'Sanguinetti', 8]]),
    leer('b.xlsx', [['Unidad Organizativa', '2', 'B'], ['Legajo', 'Apellido y Nombres', '2500', '1100'], ['1', 'Sanguinetti', 1, 2]]),
  ]);
  assert('un legajo en dos planillas se avisa y no sale en verde',
    cruzadas.legajosEnVarias.length === 1 && cruzadas.legajosEnVarias[0].archivos.join() === 'a.xlsx,b.xlsx'
    && semaforoTierOf(summarizeNovedadesImportador(cruzadas), 2) === 'warn');
  assert('…y no se confunde con dos columnas del mismo código ni con una fila repetida',
    cruzadas.summary.novedadesSumadas === 0 && cruzadas.summary.legajosConsolidados === 0);
  assert('…pero cada importador lleva lo suyo',
    cruzadas.porUo.map(p => p.filas[0].valores.get('1100').cantidad).join() === '8,2');

  const dosVeces = mergeExpNov([fuera, fuera]);
  assert('la misma planilla subida dos veces se avisa al cargarla', dosVeces.parseMetadata.duplicates.length === 1);
  const mismaUo = juntas([fuera, { ...convenio, parseMetadata: { ...convenio.parseMetadata, unidadOrganizativa: fuera.parseMetadata.unidadOrganizativa } }]);
  assert('dos planillas de la misma unidad no pisan el archivo',
    new Set(mismaUo.porUo.map(p => f2FileName(p))).size === 2);

  // El código que se confirma en el Paso 2 vale en cualquier planilla, no sólo en la primera.
  const conRotulo = leer('rot.xlsx', [['Unidad Organizativa', '9', 'Z'], [null, null, null, 'Licencia por ART'],
    ['Legajo', 'Apellido y Nombres', '1100', null], ['8', 'Datolo', 2, 5]]);
  const rot = juntas([convenio, conRotulo], { config: { codigoPorRotulo: { [normalizarRotulo('Licencia por ART')]: '3000' } } });
  assert('una columna resuelta por rótulo en la segunda planilla entra a su importador',
    !rot.error && rot.porUo[1].filas[0].valores.get('3000').cantidad === 5 && !rot.porUo[0].conceptos.some(c => c.codigo === '3000')
    && rot.legajosEnVarias.length === 0 && rot.afuera.length === 0);

  // Mismas novedades, pero en el importador de la otra unidad: coincide todo y está mal igual.
  const f2Mal  = leer('F2 mal.xlsx', planilla('55', 'CONVENIO', ['1', 'Sanguinetti', 8, '1$100']));
  const f2Mal2 = leer('F2 mal 2.xlsx', planilla('77', 'FUERA DE CONVENIO', ['3', 'Erviti', 5, '1$250,5'], ['2', 'Falcioni', 4, null]));
  const corrido = juntas([convenio, fuera], { armados: [f2Mal, f2Mal2] });
  assert('un legajo armado en la unidad equivocada se marca y no sale en verde',
    corrido.contra.otraUnidad.map(l => l.legajo).join() === '2' && corrido.contra.difiere.length === 0
    && semaforoTierOf(summarizeNovedadesImportador(corrido), 2) !== 'ok'
    && chequeosDelArmado(corrido).some(c => /Coincide con el importador/.test(c.label) && !c.ok));
  assert('…y el que está bien, no', r.contra.otraUnidad.length === 0);

  const dosNros = juntas([convenio, fuera], { armados: [f2Conv, leer('otro.xlsx', planilla('56', 'CONVENIO', ['2', 'Falcioni', 4, null])), f2Fuera] });
  assert('con dos números para la misma unidad no se elige uno', dosNros.porUo[0].uo.nro === '');

  const vacia = juntas([convenio, leer('vacia.xlsx', planilla('5', 'VACIA', ['9', 'Silva', null, null]))]);
  assert('la planilla sin ninguna novedad se nombra', vacia.avisos.some(a => /vacia\.xlsx.*no trae ninguna novedad/.test(a)));

  const limpia = juntas([convenio, fuera]);
  assert('sin nada afuera, varias planillas salen en verde',
    semaforoTierOf(summarizeNovedadesImportador(limpia), 2) === 'ok');
  assert('la unidad escrita en el Paso 2 no pisa la de cada planilla',
    juntas([convenio, fuera], { config: { uoNro: '99', uoNombre: 'OTRA' } }).porUo[1].uo.nro === '77');
  const sinUo = juntas([convenio, leer('sinuo.xlsx', [['Legajo', 'Apellido y Nombres', '1100'], ['5', 'Urzi', 1]])]);
  assert('la planilla sin unidad se nombra en los chequeos',
    chequeosDelArmado(sinUo).some(c => !c.ok && /sinuo\.xlsx/.test(c.detail || '')));
}

console.log(`\n${ok} OK, ${fail} FAIL`);
if (fail > 0) process.exit(1);
