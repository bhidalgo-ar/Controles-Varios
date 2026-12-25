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
  chequeosDelArmado, f2FileName, sugerirSegunArmado, columnasConDatos,
} = await import('./js/controls/novedadesImportador.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { sugerirCodigo } = await import('./js/ui/novedadesImportadorConfigEditor.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');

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
    ['1', 'Sanguinetti', '2$500', 3],
    ['2', 'Falcioni', '1$100', null],
  ]);
  assert('el legajo repetido queda como un solo empleado', r.filas.length === 2);
  assert('las cantidades del legajo repetido se suman',
    r.filas[0].valores.get('1000').cantidad === 3 && r.filas[0].valores.get('1100').cantidad === 7);
  assert('…y el importe por unidad queda igual: 1$500 y 2$500 son 3$500, no 3$1000',
    celdaF2(r.filas[0].valores.get('1000')) === '3$500' && r.summary.cuadraImporte && r.summary.cuadraCantidad);
  assert('avisa cuántos legajos venían repetidos', r.summary.legajosConsolidados === 1);
  assert('el importe total es la plata: cantidad por importe', r.summary.importeTotal === 1600);
}

// ── 3b. Dos celdas del mismo concepto que no entran en una ───────────────────
{
  const H = ['Legajo', 'Apellido y Nombres', '1000', '1100'];
  const r = correr([['Unidad Organizativa', '1132', 'PLANTA NORTE'], H,
    ['1', 'Sanguinetti', '1$500', 4], ['1', 'Sanguinetti', '1$300', null], ['2', 'Falcioni', '1$100', null], ['3', 'Silva', '1$700', null], ['3', 'Silva', 8, null]]);
  const s = summarizeNovedadesImportador(r);
  const [caso, horas] = r.afuera;
  assert('1$500 y 1$300 no salen 2$800, que Axton pagaría 1.600: no viajan', !r.filas[0].valores.has('1000') && r.filas[0].valores.get('1100').cantidad === 4);
  assert('…y se dice qué cargar a mano, con la celda de cada una', caso.motivo === 'en_dos_renglones' && caso.legajo === '1' && caso.codigo === '1000'
    && caso.texto === '1$500 (celda C3) y 1$300 (celda C4)' && caso.detalle.includes('dos renglones'));
  assert('horas y plata del mismo concepto tampoco entran en una celda', horas.legajo === '3' && horas.texto === '1$700 (celda C6) y 8 (celda C7)');
  assert('…los dos legajos cuentan para revisar, también el que no tiene otra cosa', r.summary.enDosRenglones === 2 && s.unitsWithDiff === 2 && s.unitsTotal === 3
    && s.headline.includes('2 novedades para cargar en dos renglones') && semaforoTierOf(s) === 'error');
  assert('…el resto cuadra', r.summary.cuadraImporte && r.summary.cuadraCantidad && !r.conceptosSinCarga.length);

  const conImporte = correr([H, ['1', 'Sanguinetti', '2$500', null], ['1', 'Sanguinetti', 300, null]], { config: { tratamiento: { 1000: 'importe' } } });
  assert('2$500 más 300 pesos sueltos tampoco', conImporte.afuera[0]?.texto === '2$500 (celda C2) y 300 (celda C3)' && conImporte.filas.length === 0);

  const armado = parseExpNov(xlsxDe([H, ['1', 'Sanguinetti', '1$500', 4], ['1', 'Sanguinetti', '1$300', null]]));
  const planilla = parseExpNov(xlsxDe([H, ['1', 'Sanguinetti', '1$500', 4], ['1', 'Sanguinetti', '1$300', null]]));
  const contra = runNovedadesImportador(planilla.parsedRows, [], { novedadesMeta: planilla.parseMetadata, f2ArmadoRows: armado.parsedRows, f2ArmadoMeta: armado.parseMetadata }).contra;
  assert('…y si el armado las trae en dos renglones, no dice que faltan en la planilla', contra.soloArmado.length === 0 && contra.coincide.length === 1);
}

// ── 4. `'007'` y `'7'` son el mismo empleado según el cliente (D-038) ─────────

{
  const planilla = [
    ['Unidad Organizativa', '1132', 'PLANTA NORTE'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['007', 'Sanguinetti', '1$500'],
    ['7', 'Sanguinetti', '1$500'],
  ];
  const conDefault = correr(planilla);
  assert('con la clave por default son el mismo empleado y se suman',
    conDefault.filas.length === 1 && conDefault.summary.importeTotal === 1000);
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
  assert('un comentario en Observaciones no marca al legajo: sigue listado y la tarjeta no sale en verde',
    conMapeo.summary.legajosConAfuera === 0 && conMapeo.afuera[0].detalle.includes('Son comentarios')
    && semaforoTierOf(summarizeNovedadesImportador(conMapeo)) === 'warn');
  const conOtraNota = (rotulo, valor) => correr(conSinCodigo.map((f, i) => (i === 1 ? [...f.slice(0, 4), rotulo] : i === 3 ? [...f.slice(0, 4), valor] : f)),
    { config: { codigoPorRotulo: { 'HORAS EXTRAS 50%': '1100' } } }).summary.legajosConAfuera;
  assert('…un número en Observaciones sí lo marca: puede ser una novedad', conOtraNota('Observaciones', 5) === 1);
  assert('…y un texto en otra columna sin código también', conOtraNota('Licencia por ART', 'desde el lunes') === 1);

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

// ── 5b. Una planilla con nombres y sin ningún código ─────────────────────────
{
  const planilla = [
    [null, null, null, 'Horas Extras 50%', 'Enfermedad'],
    ['Legajo', 'Apellido y Nombres', 'Sector', null, null],
    ['1', 'Sanguinetti', 40, 8, null],
    ['2', 'Falcioni', 41, null, 3],
  ];
  const r = correr(planilla);
  assert('sin códigos, nada entra solo y no sale en verde', r.filas.length === 0
    && semaforoTierOf(summarizeNovedadesImportador(r)) === 'unchecked');
  const resuelta = correr(planilla, { config: { codigoPorRotulo: { 'HORAS EXTRAS 50%': '1050', ENFERMEDAD: '1530' } } });
  assert('con los códigos del Paso 2 entra entera', resuelta.filas.length === 2 && resuelta.afuera.length === 0
    && resuelta.filas[0].valores.get('1050').cantidad === 8 && resuelta.filas[1].valores.get('1530').cantidad === 3);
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
  assert('la fecha va después de su etiqueta, como en el que baja Axton', aoa[0][3] === 'Fecha' && aoa[0][4] === '20/08/2026');
  assert('el encabezado del F2 son las nueve columnas fijas de Axton y un código por concepto, como número',
    aoa[1].slice(0, 9).join() === 'Legajo,LNodNro,Apellido y Nombres,Cliente,U.O. Cliente,Sueldo,Fecha Ingreso,Fecha Egreso,Fecha Ultimo Pago'
    && JSON.stringify(aoa[1].slice(9)) === '[1000,1100,2500]');
  assert('el F2 NO lleva fila de nombres en criollo: los de SIASA y Merz traen sólo códigos',
    aoa[2][0] === 1 && aoa[2][2] === 'Sanguinetti');
  assert('la celda que no tenía novedad sale vacía en el F2, no en cero',
    aoa[2][11] === null && aoa[3][11] === 0);
  assert('el F2 tiene una fila por legajo', aoa.length === 4);
  const conCeros = buildF2Aoa(correr([['Legajo', 'Apellido y Nombres', '1000'], ['007', 'Urzi', 1], ['12-B', 'Datolo', 1]]));
  assert('el legajo sale al F2 tal como lo escribió el cliente: el que perdería un cero o una letra va como texto',
    conCeros[2][0] === '007' && conCeros[3][0] === '12-B');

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
    ['2', 'Sanguinetti', '2$500'],
  ];
  // El mismo legajo en dos filas del lado del archivo armado: se SUMA, no se
  // pisa. Con la última pisando a la anterior, este caso daría una diferencia
  // que no existe.
  const armado = [
    ['Unidad Organizativa', '4', 'AGUAS Y GASEOSAS'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['2', 'Sanguinetti', '1$500'],
    ['2', 'Sanguinetti', '1$500'],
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
    ['2', 'Sanguinetti', '2$499,50'],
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
  const dup = correr([...encDup, ['1', 'Sanguinetti', '1$100', '1$100'], ['2', 'Falcioni', '1$100', null]]);
  const sd = summarizeNovedadesImportador(dup);
  assert('dos columnas con el mismo código se suman en una novedad',
    dup.summary.novedadesSumadas === 1 && celdaF2(dup.filas.find(f => f.legajo === '1').valores.get('2500')) === '2$100');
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

  const deci = correr([...enc, ['1', 'Sanguinetti', 0.1, '1$1236,3'], ['1', 'Sanguinetti', 0.2, 0.1]], { config: { tratamiento: { 2500: 'importe' } } });
  const v = deci.filas[0].valores;
  assert('la suma de dos filas no arrastra decimales de más',
    celdaF2(v.get('1100')) === 0.3 && celdaF2(v.get('2500')) === '1$1236,4');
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

// ── Qué hacer con cada concepto: plata sin signo pesos, ceros y lo que no va (D-176) ──

{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  // Como la planilla de SIASA: un cero en cada celda sin novedad, la plata como número suelto y conceptos que no van.
  const aoa = [
    ['Unidad Organizativa', '1', 'A'], [null, null, 'Básico', 'Horas', 'Adicional', 'Horas nocturnas', 'Licencia por ART', 'DESDE'],
    ['Legajo', 'Apellido y Nombres', '1000', '1100', '520400', null, null, 'Inicio'],
    ['1', 'Sanguinetti', 900000, 4, 50000, 3, 0, 0], ['2', 'Falcioni', 800000, 0, 0, 5, 0, new Date(2026, 6, 1)], ['3', 'Erviti', 700000, 2.5, 70000, 7, 0, 0],
  ];
  const { parsedRows, parseMetadata } = parseExpNov(xlsxDe(aoa));
  const f2 = parseExpNov(xlsxDe([['Unidad Organizativa', '1', 'A'], ['Legajo', 'Apellido y Nombres', '1100', '520400', '1210'],
    ['1', 'Sanguinetti', 4, '1$50000', 3], ['2', 'Falcioni', null, null, 5], ['3', 'Erviti', 2.5, '1$70000', 7]]));
  const con = (config, armado = true) => runNovedadesImportador(parsedRows, [], {
    period: '2026-07', novedadesMeta: parseMetadata, novedadesConfig: { ...DEFAULT_NOVEDADES_CONFIG(), ...config },
    ...(armado ? { f2ArmadoRows: f2.parsedRows, f2ArmadoMeta: f2.parseMetadata } : {}),
  });

  const sin = con({}, false);
  assert('un número grande sin signo pesos y sin declarar se avisa: viajaría como miles de horas',
    sin.parecenPlata.map(c => c.codigo).join() === '1000,520400' && semaforoTierOf(summarizeNovedadesImportador(sin), 2) !== 'ok');
  assert('…y si el analista dice que es una cantidad, no se avisa más',
    con({ tratamiento: { 1000: 'cantidad', 520400: 'cantidad' } }).parecenPlata.length === 0);
  assert('sin declarar nada, un cero viaja como siempre', celdaF2(sin.filas[1].valores.get('1100')) === 0);

  const s = sugerirSegunArmado(parsedRows, parseMetadata, f2.parsedRows, String);
  assert('el importador ya armado dice qué es plata', s.importe.join() === '520400');
  assert('…qué no va, aunque sea una columna de fechas', s.noVa.slice().sort().join() === '1000,Inicio');
  assert('…qué concepto es la columna sin código', s.codigos.length === 1 && s.codigos[0].rotulo === 'Horas nocturnas' && s.codigos[0].codigo === '1210');
  assert('…y que los ceros no son novedades', s.cerosNoVan === true);
  const f2ConCero = parseExpNov(xlsxDe([['Unidad Organizativa', '1', 'A'], ['Legajo', 'Apellido y Nombres', '1100'], ['1', 'Sanguinetti', 0]]));
  assert('si el armado lleva ceros, no lo propone', !sugerirSegunArmado(parsedRows, parseMetadata, f2ConCero.parsedRows, String)?.cerosNoVan);
  assert('sin importador armado no propone nada', sugerirSegunArmado(parsedRows, parseMetadata, [], String) === null);

  const cfg = {
    tratamiento: { ...Object.fromEntries(s.importe.map(c => [c, 'importe'])), ...Object.fromEntries(s.noVa.map(c => [c, 'no_va'])) },
    codigoPorRotulo: { [normalizarRotulo('Horas nocturnas')]: '1210' }, cerosNoVan: true,
  };
  const r = con(cfg);
  assert('con lo propuesto, el importador sale igual al que se armó a mano',
    r.contra.coincide.length === 7 && r.contra.difiere.length + r.contra.soloGenerado.length + r.contra.soloArmado.length === 0);
  assert('la plata sale como 1$importe', celdaF2(r.filas[0].valores.get('520400')) === '1$50000');
  assert('lo que no va y los ceros se informan, y no son un problema',
    r.conceptosQueNoVan.map(c => `${c.codigo}:${c.celdas}`).join() === '1000:3,Inicio:0' && r.conceptosQueNoVan[1].ilegibles === 1 && r.summary.cerosQueNoVan > 0
    && r.afuera.length === 0 && semaforoTierOf(summarizeNovedadesImportador(r), 2) === 'ok');
  assert('una columna sin código con puros ceros está vacía', columnasConDatos(parseMetadata, cfg).every(c => c.rotulo !== 'Licencia por ART')
    && columnasConDatos(parseMetadata, {}).some(c => c.rotulo === 'Licencia por ART'));
  assert('una novedad ya escrita como cantidad$importe no se toca',
    celdaF2(correr([['Legajo', 'Apellido y Nombres', '1000'], ['1', 'Urzi', '2$500']], { config: { tratamiento: { 1000: 'importe' } } }).filas[0].valores.get('1000')) === '2$500');

  assert('lo leído es lo que entra más lo que no va a propósito',
    r.summary.celdasLeidas === r.summary.celdasEnF2 + r.summary.celdasQueNoVan + r.summary.cerosQueNoVan);

  const vieja = { ...r, conceptosQueNoVan: undefined, parecenPlata: undefined, summary: { ...r.summary, parecenPlata: undefined, cerosQueNoVan: undefined } };
  assert('una corrida guardada antes de esto se resume igual', semaforoTierOf(summarizeNovedadesImportador(vieja), 2) === 'ok'
    && !/undefined|NaN/.test(JSON.stringify(summarizeNovedadesImportador(vieja))));
}

// ── Lo que encontró la auditoría de D-176 ─────────────────────────────────────

{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const H = ['Legajo', 'Apellido y Nombres'];
  const leer = (filas) => parseExpNov(xlsxDe(filas));
  const correrCon = (nov, config, f2 = null) => runNovedadesImportador(nov.parsedRows, [], {
    period: '2026-07', novedadesMeta: nov.parseMetadata, novedadesConfig: { ...DEFAULT_NOVEDADES_CONFIG(), uoNro: '1', ...config },
    ...(f2 ? { f2ArmadoRows: f2.parsedRows, f2ArmadoMeta: f2.parseMetadata } : {}),
  });
  const sugerir = (nov, f2, config = {}) => sugerirSegunArmado(nov.parsedRows, nov.parseMetadata, f2.parsedRows, String, { f2Meta: f2.parseMetadata, config });

  // Una columna sin código, resuelta por nombre a un concepto que no va: antes desaparecía sin aviso.
  const porNombre = leer([[null, null, 'Horas', 'Bono extra'], [...H, '1100', null], ['1', 'Silva', 4, 50000], ['2', 'Urzi', 2, 70000]]);
  const bono = correrCon(porNombre, { codigoPorRotulo: { 'BONO EXTRA': '1000' }, tratamiento: { 1000: 'no_va' } });
  assert('la columna resuelta por nombre a un concepto que no va se cuenta como dejada afuera',
    bono.conceptosQueNoVan.map(c => `${c.codigo}:${c.celdas}`).join() === '1000:2' && bono.summary.celdasLeidas === 4 && bono.summary.celdasEnF2 === 2);
  assert('…y si parece plata, también se avisa', correrCon(porNombre, { codigoPorRotulo: { 'BONO EXTRA': '1000' } }).parecenPlata[0]?.codigo === '1000');

  // Plata en dos filas del mismo empleado: es un solo importe, no dos.
  const dosFilas = leer([[...H, '520400'], ['1', 'Silva', 50000], ['1', 'Silva', 20000]]);
  const sumada = correrCon(dosFilas, { tratamiento: { 520400: 'importe' } });
  assert('dos celdas de plata del mismo legajo salen como 1$ la suma', celdaF2(sumada.filas[0].valores.get('520400')) === '1$70000');
  assert('…y el importador cuadra', sumada.summary.cuadraImporte && sumada.summary.cuadraCantidad);
  const mezcla = correrCon(leer([[...H, '520400'], ['1', 'Silva', '1$900'], ['1', 'Silva', 800]]), { tratamiento: { 520400: 'importe' } });
  assert('con una celda ya escrita como cantidad$importe, la cantidad es la que trae esa',
    celdaF2(mezcla.filas[0].valores.get('520400')) === '1$1700' && mezcla.summary.cuadraCantidad);
  const f2Sumado = leer([[...H, '520400'], ['1', 'Silva', '1$70000']]);
  assert('…y lo sugiere aunque la planilla lo traiga en dos filas', sugerir(dosFilas, f2Sumado)?.importe.join() === '520400');

  // Lo ilegible: una fecha no es una novedad; un importe mal escrito, sí.
  const malEscrito = leer([[...H, '1100', '1200'], ['1', 'Silva', 4, 'S/D'], ['2', 'Urzi', 2, '2$pend']]);
  const f2Horas = leer([[...H, '1100'], ['1', 'Silva', 4], ['2', 'Urzi', 2]]);
  assert('un concepto que sólo trae valores mal escritos no se propone como «no va»', sugerir(malEscrito, f2Horas) === null);
  assert('…y si se marca igual, se dice cuántos no se pudieron leer',
    correrCon(malEscrito, { tratamiento: { 1200: 'no_va' } }).conceptosQueNoVan[0].ilegibles === 2);

  // Un importador armado que no cubre a esa gente no enseña nada.
  const tres = leer([[...H, '1100', '1000'], ['1', 'Silva', 4, 0], ['2', 'Urzi', 2, 0], ['3', 'Datolo', 0, 900]]);
  assert('el de otra unidad no dice que un concepto no va', sugerir(tres, leer([[...H, '2500'], ['8', 'Erviti', 5], ['9', 'Palacio', 6]])) === null);
  assert('…ni uno al que le falta el empleado de ese concepto', !sugerir(tres, f2Horas)?.noVa.length);
  assert('…pero sí uno que lo lista sin esa novedad', sugerir(tres, leer([[...H, '1100'], ['1', 'Silva', 4], ['2', 'Urzi', 2], ['3', 'Datolo', null]]))?.noVa.join() === '1000');

  // Una sola contradicción alcanza para no proponer.
  const suelta = leer([[...H, '1100'], ['1', 'Silva', 5], ['2', 'Urzi', 10]]);
  assert('un importe distinto en el armado: no se propone como plata', !sugerir(suelta, leer([[...H, '1100'], ['1', 'Silva', '1$5'], ['2', 'Urzi', '10$4000']]))?.importe.length);
  assert('…ni si el armado lleva otra cantidad', !sugerir(suelta, leer([[...H, '1100'], ['1', 'Silva', '3$5'], ['2', 'Urzi', '1$10']]))?.importe.length);
  const conCeros = leer([[...H, '1100', '1200'], ['1', 'Silva', 5, 0], ['2', 'Urzi', 0, 0], ['3', 'Datolo', 4, 0]]);
  assert('los ceros que el armado lleva como 1$0 son novedades', !sugerir(conCeros, leer([[...H, '1100', '1200'], ['1', 'Silva', 5, '1$0'], ['2', 'Urzi', null, null], ['3', 'Datolo', 4, null]]))?.cerosNoVan);
  assert('…y un cero suelto no alcanza', !sugerir(leer([[...H, '1100'], ['1', 'Silva', 5], ['2', 'Urzi', 0]]), leer([[...H, '1100'], ['1', 'Silva', 5], ['2', 'Urzi', null]]))?.cerosNoVan);

  // Qué código es una columna que no lo dice.
  const conTotal = leer([[null, null, 'Horas', 'Suma total'], [...H, '1100', null], ['1', 'Silva', 4, 4], ['2', 'Urzi', 3, 3], ['3', 'Datolo', 2, 2]]);
  const f2Tres = leer([[...H, '1100'], ['1', 'Silva', 4], ['2', 'Urzi', 3], ['3', 'Datolo', 2]]);
  assert('una «Suma total» no es el concepto que la planilla ya trae', !sugerir(conTotal, f2Tres)?.codigos.length);
  const turno = leer([[null, null, 'Turno'], [...H, null], ['1', 'Silva', 1], ['2', 'Urzi', 1], ['3', 'Datolo', 1]]);
  assert('…ni tres valores iguales alcanzan', sugerirSegunArmado([{ legajo: '1', codigo: '9', cantidad: 1, importe: null }], turno.parseMetadata,
    leer([[...H, '1210'], ['1', 'Silva', 1], ['2', 'Urzi', 1], ['3', 'Datolo', 1]]).parsedRows, String)?.codigos.length !== 1);
  const plataSinCodigo = leer([[null, null, 'Horas', 'Premio'], [...H, '1100', null], ['1', 'Silva', 4, 500], ['2', 'Urzi', 3, 700], ['3', 'Datolo', 2, 900]]);
  const s = sugerir(plataSinCodigo, leer([[...H, '1100', '1210'], ['1', 'Silva', 4, '1$500'], ['2', 'Urzi', 3, '1$700'], ['3', 'Datolo', 2, '1$900']]));
  assert('si la columna sin código es plata, propone las dos cosas', s.codigos[0].codigo === '1210' && s.codigos[0].importe && !s.importe.length);

  // Segunda vuelta de la auditoría: la propuesta mira todo lo que quedaría en cada concepto.
  const copia = leer([[null, null, 'Horas', 'Nocturnas', 'Nocturnas control'], [...H, '1100', null, null], ['1', 'Silva', 4, 3, 3], ['2', 'Urzi', 1, 5, 5], ['3', 'Datolo', 2, 7, 7]]);
  assert('dos columnas iguales no se proponen al mismo concepto: saldría el doble',
    !sugerir(copia, leer([[...H, '1100', '1210'], ['1', 'Silva', 4, 3], ['2', 'Urzi', 1, 5], ['3', 'Datolo', 2, 7]]))?.codigos.length);
  const mixto = leer([[null, null, 'Nocturnidad', 'Premio'], [...H, '1210', null], ['1', 'Silva', null, 500], ['2', 'Urzi', null, 700], ['3', 'Datolo', null, 900], ['4', 'Erviti', 4, null]]);
  assert('una columna de plata en un concepto que para otros es cantidad no se propone',
    sugerir(mixto, leer([[...H, '1210'], ['1', 'Silva', '1$500'], ['2', 'Urzi', '1$700'], ['3', 'Datolo', '1$900'], ['4', 'Erviti', 4]])) === null);
  assert('una columna que el analista ya contestó no se vuelve a proponer', ['5555', ''].every(cod =>
    sugerir(plataSinCodigo, leer([[...H, '1100', '1210'], ['1', 'Silva', 4, '1$500'], ['2', 'Urzi', 3, '1$700'], ['3', 'Datolo', 2, '1$900']]),
      cod ? { codigoPorRotulo: { PREMIO: cod } } : { rotulosExcluidos: ['PREMIO'] }) === null));
  assert('la columna vacía en el armado puede ser un olvido: no se propone «no va»',
    !sugerir(tres, leer([[...H, '1100', '1000'], ['1', 'Silva', 4, null], ['2', 'Urzi', 2, null], ['3', 'Datolo', null, null]]))?.noVa.length);

  const conCero = correrCon(leer([[...H, '520400'], ['1', 'Silva', 0], ['2', 'Urzi', 0], ['2', 'Urzi', 800]]), { tratamiento: { 520400: 'importe' } });
  assert('un cero de un concepto de plata sigue siendo un cero, y no cambia la cantidad del que sí tiene importe',
    celdaF2(conCero.filas[0].valores.get('520400')) === 0 && celdaF2(conCero.filas[1].valores.get('520400')) === '1$800');

  // La plata de un legajo en dos planillas, una sin signo pesos y la otra con el signo y sin cantidad.
  const planillaDe = (uo, celda) => ({ fileName: `${uo}.xlsx`, ...leer([['Unidad Organizativa', '1', uo], [...H, '520400'], ['1', 'Silva', celda]]) });
  const juntas = mergeExpNov([planillaDe('A', 500), planillaDe('B', '$200')]);
  const enDos = correrCon(juntas, { uoNro: '', tratamiento: { 520400: 'importe' } });
  assert('en dos planillas, la cantidad que pone la app es sólo la de la celda sin signo pesos',
    enDos.filas[0].valores.get('520400').cantidad === 1 && enDos.summary.cuadraCantidad
    && enDos.porUo.map(p => celdaF2(p.filas[0].valores.get('520400'))).join() === '1$500,$200');
  const distintas = correrCon(mergeExpNov([planillaDe('A', '1$500'), planillaDe('B', '2$200')]), { uoNro: '' });
  assert('dos importes distintos en dos planillas no son un problema: cada uno va en su importador',
    !distintas.afuera.length && distintas.porUo.map(p => celdaF2(p.filas[0].valores.get('520400'))).join() === '1$500,2$200'
    && distintas.summary.importeTotal === 900 && distintas.summary.cuadraImporte && distintas.filas[0].valores.get('520400').partes.length === 2);

  assert('«Unidad Organizativa» sin nada al lado no declara ninguna unidad',
    correrCon(leer([['Unidad Organizativa', null, null, 'Fecha', '26/11/2026 11:17:48'], [...H, '1100'], ['1', 'Silva', 4]]), { uoNro: '' }).uo.origen === 'sin_declarar');

  // Un armado con puros ceros está cargado: no es «no cargaste ninguno».
  assert('un importador armado con puros ceros se compara igual',
    correrCon(f2Horas, { cerosNoVan: true }, leer([[...H, '1100'], ['1', 'Silva', 0]])).contra.soloGenerado.length === 2);

  // El armado sin códigos se carga y no se puede comparar: no es verde ni es «no cargaste ninguno».
  const armadoSinCodigos = parseExpNov(xlsxDe([['Legajo', 'Apellido y Nombres', 'Horas'], ['1', 'Silva', 80], ['2', 'Urzi', 50]]));
  const sinComparar = correrCon(f2Horas, {}, armadoSinCodigos);
  const sc = summarizeNovedadesImportador(sinComparar);
  assert('un importador armado sin códigos no deja salir en verde, y dice por qué', sinComparar.contra === null && semaforoTierOf(sc) === 'warn'
    && sc.status === 'warning' && sc.headline.includes('no se comparó contra el importador ya armado') && sc.unitsWithDiff === 0);
  assert('…y el chequeo dice qué hacer', chequeosDelArmado(sinComparar).some(c => !c.ok && c.detail?.includes('Ponele los códigos en el Excel')));
  // Dos archivos armados, uno con códigos y otro sin: lo del segundo no se comparó, y tampoco una columna sin código con datos.
  const dosArmados = mergeExpNov([{ fileName: 'a.xlsx', ...f2Horas }, { fileName: 'b.xlsx', ...armadoSinCodigos }]);
  const enParte = correrCon(f2Horas, {}, dosArmados), ep = summarizeNovedadesImportador(enParte);
  assert('con dos armados, el que no trae códigos se nombra y no deja salir en verde', enParte.contra.coincide.length === 2 && semaforoTierOf(ep) === 'warn'
    && ep.headline.includes('b.xlsx') && chequeosDelArmado(enParte).some(c => !c.ok), ep);
  const conSuelta = correrCon(f2Horas, {}, leer([[...H, '1100', null], ['1', 'Silva', 4, 999], ['2', 'Urzi', 2, null]]));
  assert('…y una columna del armado con datos y sin código, tampoco', semaforoTierOf(summarizeNovedadesImportador(conSuelta)) === 'warn' && conSuelta.armadoSinMirar.length === 1, conSuelta.armadoSinMirar);
  assert('…si todo tiene código, sigue en verde', semaforoTierOf(summarizeNovedadesImportador(correrCon(f2Horas, {}, f2Horas))) === 'ok');

  // «8» y «$0» del mismo concepto: el cero con signo pesos no le pone precio a las 8 horas.
  const horasYCero = correrCon(leer([[...H, '1100', '1100'], ['1', 'Silva', 8, '0$0']]), {});
  assert('un cero con signo pesos no convierte 8 horas en 8$0', celdaF2(horasYCero.filas[0].valores.get('1100')) === '8', horasYCero.filas[0]);
  assert('…sin cargar ninguno, sigue en verde', semaforoTierOf(summarizeNovedadesImportador(correrCon(f2Horas, {}))) === 'ok');

  // El importador lleva la fecha con hora: al volver a leerlo no puede pasar por el nombre de la unidad.
  const vuelta = parseExpNov(xlsxDe(buildF2Aoa(correrCon(f2Horas, {}), { fecha: '26/11/2026 11:17:48' }))).parseMetadata;
  assert('la fecha con hora se lee como fecha', vuelta.avisos.some(a => a.includes('11:17:48')));
  assert('…y no como el nombre de la unidad', vuelta.unidadOrganizativa.numero === '1' && vuelta.unidadOrganizativa.nombre === null);

  // Lo que se guarda no puede quedar verde si hay plata sin declarar, y el resultado abre donde se ve.
  assert('con plata sin declarar no hay verde', semaforoTierOf(summarizeNovedadesImportador(correrCon(leer([[...H, '1000'], ['1', 'Silva', 900000]]), {})), 2) !== 'ok');
}

console.log(`\n${ok} OK, ${fail} FAIL`);
if (fail > 0) process.exit(1);
