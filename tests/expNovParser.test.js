// expNovParser.test.js — El lector de la familia ExpNov (N0a, D-070)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/expNovParser.test.js
//
// Cada caso de acá salió del relevamiento de los 7 clientes Axton
// (specs/familia-novedades-axton.md): el bloque de identificación que mide 3, 6,
// 8, 9 o 31 columnas, el bloque corrido una fila, la fila de criollo que puede no
// existir, el `cantidad$importe` con 4 decimales, las columnas sin código CON
// datos cargados, los códigos repetidos en dos columnas y los no numéricos.
// Los datos son inventados —un export de cliente no entra al repo ni como
// fixture—; lo que se reproduce es la FORMA del archivo, no su contenido.

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;

const { parseExpNov, parseValorCelda, detectHeaders } = await import('./js/parsers/expNovParser.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}
function assertThrows(desc, fn, contiene) {
  try { fn(); console.error('✗', desc, '(no cortó)'); fail++; }
  catch (e) {
    if (!contiene || String(e.message).includes(contiene)) { console.log('✓', desc); ok++; }
    else { console.error('✗', desc, `(el error no menciona "${contiene}": ${e.message})`); fail++; }
  }
}

/** Arma un .xlsx en memoria a partir de filas crudas y el nombre de la hoja. */
function xlsxDe(sheetName, aoa, extra = []) {
  const wb = XLSXmod.utils.book_new();
  XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(aoa), sheetName);
  for (const [nombre, filas] of extra) {
    XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(filas), nombre);
  }
  return XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' });
}

/** Relleno de columnas de identificación, para correr el primer concepto. */
const relleno = (n) => Array.from({ length: n }, () => null);

// ── Caso base: criollo arriba, códigos en la fila de encabezados, primer concepto en G ──

const base = xlsxDe('d  axFiles HidalgoExpNov_1132_2', [
  ['Unidad Organizativa', '1132', 'PLANTA NORTE', '09/08/2024'],
  [null, null, null, null, null, null, 'Sueldo Basico', 'Horas Extras 50%', 'Premio'],
  ['Legajo', 'Apellido y Nombres', 'CUIL', 'Sector', 'Categoria', 'Ingreso', '1000', '1100', '2500'],
  ['1', 'Sanguinetti', '(cuil inventado)', 'A', 'B', '2020-01-01', '1$159811,7958', 8, null],
  ['2', 'Falcioni', '(cuil inventado)', 'A', 'B', '2021-01-01', null, null, 0],
]);

{
  const { parsedRows, parseMetadata: m } = parseExpNov(base);

  assert('el primer concepto cae en G sin que nadie se lo diga',
    m.columnas[0].letra === 'G' && m.columnas[0].codigo === '1000');
  assert('lee las tres columnas de concepto', m.columnas.length === 3);
  assert('el rótulo en criollo viaja al costado del código',
    m.columnas[1].rotulo === 'Horas Extras 50%' && m.columnas[1].codigo === '1100');
  assert('reconoce la fila de encabezados, la de códigos y la de criollo',
    m.filaEncabezado === 3 && m.filaCodigos === 3 && m.filaCriollo === 2);
  assert('los datos arrancan en la fila 4', m.primeraFilaDatos === 4);

  // cantidad$importe con muchos decimales: se separa, y el importe conserva los decimales.
  const c = parsedRows.find(r => r.legajo === '1' && r.codigo === '1000');
  assert('separa cantidad$importe', c.cantidad === 1 && Math.abs(c.importe - 159811.7958) < 1e-9);
  assert('la celda cantidad$importe declara las dos unidades', c.unidadDeclarada === 'cantidad_e_importe');

  // Valor suelto: es una cantidad, y el importe queda en null (null no es 0).
  const hs = parsedRows.find(r => r.legajo === '1' && r.codigo === '1100');
  assert('el valor suelto se lee como cantidad', hs.cantidad === 8 && hs.importe === null);
  assert('el valor suelto declara cantidad', hs.unidadDeclarada === 'cantidad');

  // Celda vacía ≠ 0: la vacía no emite nada, el cero sí.
  assert('la celda vacía no emite novedad',
    !parsedRows.some(r => r.legajo === '2' && r.codigo === '1000'));
  assert('el cero explícito SÍ emite novedad',
    parsedRows.find(r => r.legajo === '2' && r.codigo === '2500')?.cantidad === 0);
  assert('el legajo sin ninguna novedad igual aparece como empleado',
    m.empleados.some(e => e.legajo === '2'));

  // El período no sale del archivo, aunque la fila 1 traiga una fecha.
  assert('el período queda en null: lo declara el analista', m.periodo === null);
  assert('la fecha de la fila 1 se guarda como dato del archivo', m.fechaArchivo === '09/08/2024');
  assert('avisa que esa fecha no es el período',
    m.avisos.some(a => a.includes('no el período')));
  assert('lee la unidad organizativa',
    m.unidadOrganizativa?.numero === '1132' && m.unidadOrganizativa?.nombre === 'PLANTA NORTE');
  assert('el legajo viaja crudo, sin normalizar', parsedRows.every(r => typeof r.legajo === 'string'));
}

// ── Bloque de identificación de 9 columnas: el primer concepto cae en J ───────

{
  const enJ = xlsxDe('Hidalgo ExpNov_1251_', [
    ['Empresa', 'MERZ SA', '31/07/2026'],
    [...relleno(9), 'Spot Bonus'],
    ['Legajo', 'Apellido y Nombres', 'CUIL', 'Sector', 'Cargo', 'Convenio', 'Categoria', 'Ingreso', 'CBU', '2500'],
    ['7', 'Sanguinetti', null, null, null, null, null, null, null, '1$50000'],
  ]);
  const { parsedRows, parseMetadata: m } = parseExpNov(enJ);
  assert('bloque de 9 columnas → primer concepto en J', m.columnas[0].letra === 'J');
  assert('bloque de 9 columnas → el bloque de identificación llega hasta I',
    m.bloqueIdentificacion.letraHasta === 'I');
  assert('bloque de 9 columnas → lee la novedad', parsedRows[0].importe === 50000);
  assert('lee la empresa cuando la fila 1 no trae unidad organizativa', m.empresa === 'MERZ SA');
}

// ── Bloque de 31 columnas: el primer concepto cae en AF ───────────────────────

{
  const idFila = ['Legajo', 'Apellido y Nombres', ...relleno(29)];
  const enAF = xlsxDe('HidalgoExpNov_1', [
    [...idFila.map(() => null)],
    [...relleno(31), 'Presentismo'],
    [...idFila, '605705'],
    ['10', 'Sanguinetti', ...relleno(29), 3],
  ]);
  const { parsedRows, parseMetadata: m } = parseExpNov(enAF);
  assert('bloque de 31 columnas → primer concepto en AF', m.columnas[0].letra === 'AF');
  assert('bloque de 31 columnas → lee la novedad', parsedRows[0].cantidad === 3);
}

// ── Bloque corrido una fila, con totales por concepto en la fila 1 ───────────
// (F2 de Coelsa y de SIASA: criollo en 2, códigos en 3, datos desde la 4, y la
// fila 1 son totales — no metadata.)

{
  const corrido = xlsxDe('d  axFiles Hidalgo ExpNov_1', [
    [null, null, null, null, 900, 12],
    [null, null, null, null, 'Sueldo Basico', 'Dias Trabajados'],
    ['Legajo', 'Apellido y Nombres', 'CUIL', 'Sector', '1000', '401'],
    ['1', 'Sanguinetti', null, null, '1$500', 12],
    ['2', 'Falcioni', null, null, '1$400', null],
  ]);
  const { parsedRows, parseMetadata: m } = parseExpNov(corrido);
  assert('bloque corrido → encabezados en la fila 3, datos desde la 4',
    m.filaEncabezado === 3 && m.primeraFilaDatos === 4);
  assert('bloque corrido → la fila 1 de totales no se confunde con la de códigos',
    m.filaCodigos === 3 && m.filaCriollo === 2);
  assert('bloque corrido → primer concepto en E', m.columnas[0].letra === 'E');
  assert('bloque corrido → lee las dos novedades del primer legajo',
    parsedRows.filter(r => r.legajo === '1').length === 2);
}

// ── Sin fila de criollo (F2 de SIASA y de Merz, "FUERA DE CONVENIO" de Red Bull) ──

{
  const sinCriollo = xlsxDe('HidalgoExpNov_2', [
    ['Legajo', 'Apellido y Nombres', '1000', '1100'],
    ['1', 'Sanguinetti', '1$500', 4],
  ]);
  const { parsedRows, parseMetadata: m } = parseExpNov(sinCriollo);
  assert('sin fila de criollo → no inventa una', m.filaCriollo === null);
  assert('sin fila de criollo → el rótulo queda vacío, no se completa con nada',
    m.columnas.every(c => c.rotulo === ''));
  assert('sin fila de criollo → lee igual las novedades', parsedRows.length === 2);
}

// ── Rótulos de identificación en la fila de criollo, códigos en la de abajo ──

{
  const codigosAbajo = xlsxDe('HidalgoExpNov_3', [
    ['Legajo', 'Apellido y Nombres', 'Sueldo Basico', 'Premio'],
    [null, null, '1000', '2500'],
    ['1', 'Sanguinetti', '1$500', null],
  ]);
  const { parsedRows, parseMetadata: m } = parseExpNov(codigosAbajo);
  assert('códigos en la fila de abajo → los encuentra igual',
    m.filaCodigos === 2 && m.columnas[0].codigo === '1000');
  assert('códigos en la fila de abajo → el criollo sale de la fila del ancla',
    m.columnas[0].rotulo === 'Sueldo Basico');
  assert('códigos en la fila de abajo → los datos arrancan en la 3',
    m.primeraFilaDatos === 3 && parsedRows.length === 1);
}

// ── Columna sin código, con datos cargados (Coelsa, SIASA, Merz) ─────────────

{
  const sinCodigo = xlsxDe('HidalgoExpNov_4', [
    [null, null, 'Sueldo Basico', 'Lic. Paternidad', 'Observaciones'],
    ['Legajo', 'Apellido y Nombres', '1000', null, null],
    ['1', 'Sanguinetti', '1$500', 2, 'revisar'],
    ['2', 'Falcioni', '1$400', null, null],
  ]);
  const { parseMetadata: m } = parseExpNov(sinCodigo);
  assert('la columna sin código se lista aparte', m.columnasSinCodigo.length === 2);
  assert('la columna sin código viaja con su rótulo',
    m.columnasSinCodigo[0].rotulo === 'Lic. Paternidad' && m.columnasSinCodigo[0].letra === 'D');
  assert('cuenta cuántas celdas cargadas tiene la columna sin código',
    m.columnasSinCodigo[0].celdasCargadas === 1 && m.columnasSinCodigo[1].celdasCargadas === 1);
  assert('avisa que hay columnas sin código con datos',
    m.avisos.some(a => a.includes('columnas sin código') && a.includes('Lic. Paternidad')));
  assert('la columna sin código no se cuela como concepto',
    m.columnas.length === 1 && m.columnas[0].codigo === '1000');

  // El contenido de esas columnas también viaja (lo consume el generador de
  // importador: es lo que le permite ofrecer resolver el código contra el
  // catálogo del cliente y decir QUIÉN quedó afuera).
  assert('las celdas de las columnas sin código viajan con legajo y rótulo',
    m.celdasSinCodigo.length === 2
    && m.celdasSinCodigo[0].legajo === '1' && m.celdasSinCodigo[0].rotulo === 'Lic. Paternidad'
    && m.celdasSinCodigo[0].cantidad === 2 && m.celdasSinCodigo[0].letraCol === 'D');
  assert('una celda sin código que no es número viaja con su motivo, no como cero',
    m.celdasSinCodigo[1].rotulo === 'Observaciones'
    && m.celdasSinCodigo[1].cantidad === null
    && m.celdasSinCodigo[1].noParseable !== null);
  assert('las celdas de las columnas sin código NO se cuelan en parsedRows',
    parseExpNov(sinCodigo).parsedRows.every(r => r.codigo === '1000'));

  // Vista previa de la carga: la hoja y la fila correctas, no la fila 1 de la
  // primera hoja del libro.
  const { headers, preview } = detectHeaders(sinCodigo);
  assert('la vista previa nombra las columnas con el código y el rótulo del concepto',
    headers[0] === 'Legajo' && headers[2] === '1000 — Sueldo Basico'
    && headers[3] === 'Lic. Paternidad (sin código)');
  assert('la vista previa arranca en la primera fila de datos',
    preview.length === 2 && preview[0][0] === '1');
}

// ── Columna sin código a la IZQUIERDA del primer concepto con código ─────────
// ("Licencia por ART" en SIASA: si el bloque de identificación se cortara en el
// primer código numérico, esta columna se leería como parte de la ficha y sus
// datos desaparecerían.)

{
  const aLaIzquierda = xlsxDe('HidalgoExpNov_4b', [
    [null, null, 'Licencia por ART', 'Sueldo Basico'],
    ['Legajo', 'Apellido y Nombres', null, '1000'],
    ['1', 'Sanguinetti', 5, '1$500'],
  ]);
  const { parseMetadata: m } = parseExpNov(aLaIzquierda);
  assert('la columna sin código a la izquierda del primer código no se pierde en la ficha',
    m.columnasSinCodigo.length === 1 && m.columnasSinCodigo[0].rotulo === 'Licencia por ART');
  assert('sus celdas cargadas se cuentan', m.columnasSinCodigo[0].celdasCargadas === 1);
  assert('el bloque de identificación llega hasta B', m.bloqueIdentificacion.letraHasta === 'B');
}

// ── Etiqueta en el lugar del código, sin criollo arriba (SIASA) ───────────────

{
  const etiquetas = xlsxDe('HidalgoExpNov_5', [
    ['Legajo', 'Apellido y Nombres', '1000', 'Informar Cantidad', 'Suma total'],
    ['1', 'Sanguinetti', '1$500', 3, 500],
  ]);
  const { parseMetadata: m } = parseExpNov(etiquetas);
  assert('"Informar Cantidad" y "Suma total" no se leen como códigos',
    m.columnas.length === 1 && m.columnasSinCodigo.length === 2);
  assert('la etiqueta queda como rótulo de la columna sin código',
    m.columnasSinCodigo.map(c => c.rotulo).join('|') === 'Informar Cantidad|Suma total');
}

// ── Código no numérico con rótulo en criollo: SAL BAS (Geopagos) ──────────────

{
  const salBas = xlsxDe('HidalgoExpNov_6', [
    [null, null, 'Sueldo Basico', 'Horas Extras'],
    ['Legajo', 'Apellido y Nombres', 'SAL BAS', '1100'],
    ['1', 'Sanguinetti', '1$500', 4],
  ]);
  const { parsedRows, parseMetadata: m } = parseExpNov(salBas);
  assert('SAL BAS se lee como código, tal cual viene',
    m.columnas.some(c => c.codigo === 'SAL BAS' && c.codigoNoNumerico === true));
  assert('SAL BAS emite su novedad',
    parsedRows.find(r => r.codigo === 'SAL BAS')?.importe === 500);
  assert('avisa que el código no es numérico',
    m.avisos.some(a => a.includes('no es numérico') && a.includes('SAL BAS')));
}

// ── Código duplicado en dos columnas (605705 en POP, 1530 en Epiroc, 1600 en Merz) ──

{
  const duplicado = xlsxDe('HidalgoExpNov_7', [
    [null, null, 'Premio', 'Premio (SOLO PLASTIC)'],
    ['Legajo', 'Apellido y Nombres', '605705', '605705'],
    ['1', 'Sanguinetti', '1$500', '1$300'],
  ]);
  const { parsedRows, parseMetadata: m } = parseExpNov(duplicado);
  assert('el código duplicado sale como aviso con las dos columnas',
    m.avisos.some(a => a.includes('605705') && a.includes('C') && a.includes('D')));
  assert('las dos columnas duplicadas se leen, no se pisa una con la otra',
    parsedRows.filter(r => r.codigo === '605705').length === 2);
  assert('la segunda columna queda marcada como duplicada',
    m.columnas[1].duplicado === true && m.columnas[0].duplicado === false);
  assert('cada celda dice de qué columna salió',
    parsedRows.map(r => r.letraCol).join('|') === 'C|D');
}

// ── Filas sin legajo (totales al pie) y valores que no se pueden leer ─────────

{
  const basura = xlsxDe('HidalgoExpNov_8', [
    [null, null, 'Sueldo Basico'],
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['1', 'Sanguinetti', '1$500'],
    ['2', 'Falcioni', 'revisar con RRHH'],
    [null, 'TOTAL', 500],
  ]);
  const { parsedRows, parseMetadata: m } = parseExpNov(basura);
  assert('la fila de totales al pie no se lee como empleado', m.uniqueLegajos === 2);
  assert('el total al pie no es una fila perdida: va aparte y se informa',
    m.filasSinLegajo.length === 0 && m.filasDeTotal.join() === '5' && m.avisos.some(a => /La fila 5 es un total al pie/.test(a)));
  {
    const leer = (...filas) => parseExpNov(xlsxDe('HidalgoExpNov_8', [
      ['Legajo', 'Apellido y Nombres', '1000', '1100'], ['1', 'Sanguinetti', '1$500', 'x'], ...filas])).parseMetadata;
    const totales = leer([null, 'Totales', 1, 2], ['TOTAL GENERAL', null, 1, 2], [null, null, 'Subtotal', 2], [null, 'Total:', 1, 2]);
    assert('Totales, TOTAL GENERAL, Subtotal y "Total:" son totales, en la celda que sea',
      totales.filasDeTotal.join() === '3,4,5,6' && totales.filasSinLegajo.length === 0 && totales.uniqueLegajos === 1);
    const perdidas = leer([null, 'Silva', 8, '1$9000'], [null, 'Falcioni', 8, 'Total'], [null, null, 8, 2]);
    assert('la fila sin legajo que no es un total sigue avisada, aunque una celda diga "Total" al lado de un nombre',
      perdidas.filasSinLegajo.join() === '3,4,5' && perdidas.filasDeTotal.length === 0
      && perdidas.avisos.some(a => a.includes('no tienen legajo')));
  }
  {
    const leer = (...pie) => parseExpNov(xlsxDe('HidalgoExpNov_8', [
      ['Legajo', 'Apellido y Nombres', '1000', '1100', '1200'],
      ['1', 'SANGUINETTI JAVIER', 8, 2.5, '1$500'], ['2', 'ALBELLA GUSTAVO', 6, 1.25, null], [], ...pie])).parseMetadata;
    const suma = leer([null, null, 14, 3.75, 0]);
    assert('la fila al pie sin rótulo que suma todas sus columnas es un total, no una fila perdida',
      suma.filasDeTotal.join() === '5' && suma.filasSinLegajo.length === 0);
    assert('…y con el empleado sin legajo arriba, se avisa sólo ese',
      leer([null, 'SILVA SANTIAGO', 4, 1], [null, null, 18, 4.75]).filasSinLegajo.join() === '5');
    assert('si una sola columna no da la suma, o hay un nombre, o suma una sola columna, se sigue avisando',
      [[null, null, 14, 3.75, 9], [null, null, 14, 3], [null, 'SILVA SANTIAGO', 14, 3.75], [null, null, 14]]
        .every(pie => leer(pie).filasSinLegajo.join() === '5'));
    assert('una fila igual a la de la única persona que tiene novedad no es una suma', parseExpNov(xlsxDe('HidalgoExpNov_8', [['Legajo', 'Apellido y Nombres', '1000', '1100'],
      ['1', 'SANGUINETTI JAVIER', 1, 500], [null, null, 1, 500]])).parseMetadata.filasSinLegajo.join() === '3');
    assert('un cero no cuenta como columna que suma', leer([null, null, 14, null, 0]).filasSinLegajo.join() === '5');
    assert('…y arriba del último empleado no es un total al pie',
      leer([null, null, 14, 3.75], ['3', 'ERVITI WALTER', 1, 1]).filasSinLegajo.join() === '5');
  }
  assert('el valor que no es número no se emite como novedad', parsedRows.length === 1);
  assert('el valor no parseable sale listado con su fila y su columna',
    m.noParseables.length === 1 && m.noParseables[0].fila === 4 && m.noParseables[0].letraCol === 'C');
  assert('el valor no parseable sale como aviso',
    m.avisos.some(a => a.includes('no se pudo leer') || a.includes('no se pudieron leer')));
}

// ── Hojas que no se leyeron (workbooks de hasta 10 hojas, algunas ocultas) ────

{
  const varias = xlsxDe('d  axFiles HidalgoExpNov_1132_2', [
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['1', 'Sanguinetti', '1$500'],
  ], [['OS', [['nada']]], ['Tcs', [[null]]]]);
  const { parseMetadata: m } = parseExpNov(varias);
  assert('avisa qué hojas no se leyeron',
    m.avisos.some(a => a.includes('se leyeron') && a.includes('OS') && a.includes('Tcs')));
  assert('lee la hoja que matchea la firma ExpNov', m.sheetName.includes('ExpNov'));
}

// ── Planilla con nombres y sin códigos ───────────────────────────────────────
// El primer empleado, todo números, quedaba como fila de códigos: se perdía él y aparecían conceptos con su CUIL adentro.
{
  const nombresArriba = parseExpNov(xlsxDe('HidalgoExpNov_12', [
    ['Empresa', 'CLUB BANFIELD', 'Fecha', null, 'Horas extras al 50', 'Enfermedad'],
    ['Legajo', 'Apellido y Nombres', 'Sector', 'Fecha Ingreso', null, null],
    ['1', 'Sanguinetti', 40, 45000, 8, null],
    ['2', 'Falcioni', 41, 45100, null, 3],
  ]));
  const m = nombresArriba.parseMetadata;
  assert('sin códigos: el primer empleado sigue siendo un empleado', m.empleados.map(e => e.legajo).join() === '1,2');
  assert('…los conceptos quedan por nombre, sin los datos del empleado y sin inventarles código',
    m.columnas.length === 0 && nombresArriba.parsedRows.length === 0
    && m.columnasSinCodigo.map(c => c.rotulo).join() === 'Horas extras al 50,Enfermedad');
  assert('…con sus celdas, para que el Paso 2 les ponga código', m.celdasSinCodigo.map(c => `${c.legajo}:${c.cantidad}`).join() === '1:8,2:3');
  assert('…y lo avisa', m.avisos.some(a => a.includes('no trae ningún código de concepto')));

  const enLaMismaFila = parseExpNov(xlsxDe('Novedades', [
    ['Legajo', 'Apellido', 'Convenio', 'Plus Feriado'],
    [10, 'Sanguinetti', 130, 2],
    [11, 'Falcioni', 130, 1],
  ])).parseMetadata;
  assert('con los nombres en la fila de Legajo tampoco pierde al primero', enLaMismaFila.empleados.length === 2
    && enLaMismaFila.columnasSinCodigo.map(c => c.rotulo).join() === 'Convenio,Plus Feriado');

  // `#1061` es el número del concepto en otro sistema: en Axton puede ser otra cosa. No entra como código.
  const conNumeral = parseExpNov(xlsxDe('NOVEDADES', [
    [null, 'NO TOCAR', null, '#1061', '#4430'],
    ['Legajo', 'Apellido y Nombre', 'Puesto', 'Horas normales', 'Hs 50%'],
    ['1', 'Sanguinetti', 7, 80, 4],
    ['2', 'Falcioni', 7, 88, null],
  ])).parseMetadata;
  assert('los números con # no son códigos de Axton', conNumeral.columnas.length === 0 && conNumeral.empleados.length === 2
    && conNumeral.columnasSinCodigo.map(c => c.rotulo).join() === 'Horas normales,Hs 50%');
  assert('…y el aviso lo dice', conNumeral.avisos.some(a => a.includes('números con #')));
}

// ── La fila de códigos abajo de los nombres, con su rótulo ────────────────────
{
  const conRotulo = (legajo, apellido) => parseExpNov(xlsxDe('HidalgoExpNov_12', [
    ['Legajo', 'Apellido y Nombres', 'Sueldo', 'Horas extras'],
    [legajo, apellido, '1000', '1050'],
    ['1', 'Sanguinetti', 30, 8],
    ['2', 'Falcioni', 30, null],
  ])).parseMetadata;
  for (const [legajo, apellido] of [[null, 'Código'], [null, 'Concepto'], ['Cod. 1', null], ['Código', null], [null, 'CÓD. CONCEPTO']]) {
    const m = conRotulo(legajo, apellido);
    assert(`«${legajo || apellido}» en la fila de códigos no es un empleado`, m.conceptos.join() === '1000,1050' && m.empleados.length === 2);
  }
  assert('…y un empleado con números sigue siendo un empleado', conRotulo('10', 'Cvitanich').empleados.length === 3);
}

// ── El total que lleva cuántos empleados hay en la columna del legajo ─────────
{
  const conTotal = (total, extra = []) => parseExpNov(xlsxDe('HidalgoExpNov_13', [
    ['Legajo', 'Apellido y Nombres', '1050', '2520'],
    ['101', 'Sanguinetti', 8, 5000], ['102', 'Falcioni', 4, null], ['103', 'Silva', null, 7000],
    [], total, ...extra,
  ])).parseMetadata;
  const m = conTotal([3, null, 12, 12000]);
  assert('la fila de total con el conteo en Legajo no es un empleado',
    m.empleados.length === 3 && m.filasDeTotal.join() === '6' && m.avisos.some(a => /La fila 6 es un total al pie/.test(a)));
  assert('…si un número no es la suma, es un empleado sin nombre y se lee', conTotal([3, null, 12, 9000]).empleados.length === 4);
  assert('…si el legajo no es el conteo, también', conTotal([4, null, 12, 12000]).empleados.length === 4);
  assert('…y si tiene nombre, también', conTotal([3, 'Erviti', 12, 12000]).empleados.length === 4);
  assert('…y si algún número es cantidad$importe, también', conTotal([3, null, 12, '1$12000']).empleados.length === 4);
  assert('…la fila que trae sólo el conteo es un total', conTotal([3, null, null, null]).empleados.length === 3);
  const filas = (enc, ...resto) => parseExpNov(xlsxDe('HidalgoExpNov_13', [enc, ...resto])).parseMetadata.empleados.length;
  const H = ['Legajo', 'Apellido y Nombres', '1050', '2520'];
  assert('con un solo sumando en cada columna puede ser casualidad: es un empleado',
    filas(H, ['101', 'Sanguinetti', 8, null], ['102', 'Falcioni', null, null], ['103', 'Silva', null, null], [3, null, 8, null]) === 4
    && filas(H, ['101', 'Sanguinetti', 8, null], ['102', 'Falcioni', null, 5000], [2, null, 8, 5000]) === 3);
  assert('si arriba hay alguien sin nombre, el que no lo tiene es un empleado más',
    filas(H, ['101', 'Sanguinetti', 8, 5000], ['102', null, 4, 7000], [2, null, 12, 12000]) === 3);
  assert('la columna sin código también tiene que sumar',
    filas([...H, 'Licencia'], ['101', 'Sanguinetti', 8, 5000, 1], ['102', 'Falcioni', 4, 7000, 1], [2, null, 12, 12000, 9]) === 3
    && filas([...H, 'Licencia'], ['101', 'Sanguinetti', 8, 5000, 1], ['102', 'Falcioni', 4, 7000, 1], [2, null, 12, 12000, 2]) === 2);
  assert('…y si abajo sigue habiendo empleados, también', conTotal([3, null, 12, 12000], [['104', 'Albella', 1, null]]).empleados.length === 5);
}

// ── Errores: qué se esperaba y qué se encontró ───────────────────────────────

{
  const sinAncla = xlsxDe('Hoja1', [['Nombre', 'Importe'], ['Sanguinetti', 100]]);
  assertThrows('sin fila de Legajo/Apellido corta', () => parseExpNov(sinAncla), 'Apellido y Nombres');

  const sinCodigos = xlsxDe('HidalgoExpNov_9', [
    ['Legajo', 'Apellido y Nombres', null],
    ['1', 'Sanguinetti', 8],
  ]);
  assertThrows('sin fila de códigos corta y dice qué encontró',
    () => parseExpNov(sinCodigos), 'fila de códigos');

  const sinDatos = xlsxDe('HidalgoExpNov_10', [
    [null, null, 'Sueldo Basico'],
    ['Legajo', 'Apellido y Nombres', '1000'],
  ]);
  assertThrows('sin filas de empleado corta', () => parseExpNov(sinDatos), 'filas de empleado');
}

// ── parseValorCelda, el separador de cantidad$importe ────────────────────────

{
  assert('vacío no es cero', parseValorCelda(null).vacia === true && parseValorCelda('  ').vacia === true);
  assert('cero es dato', parseValorCelda(0).cantidad === 0);
  assert('12 decimales sobreviven',
    Math.abs(parseValorCelda('1$159811,795812345').importe - 159811.795812345) < 1e-9);
  assert('el importe en formato es-AR se lee bien',
    parseValorCelda('2$1.234,56').cantidad === 2 && parseValorCelda('2$1.234,56').importe === 1234.56);
  assert('cantidad vacía en la forma cantidad$importe queda en null, no en 0',
    parseValorCelda('$500').cantidad === null && parseValorCelda('$500').importe === 500);
  assert('la mitad ilegible se marca como parcial',
    parseValorCelda('ab$500').parcial === true);
  assert('texto suelto no es número', !!parseValorCelda('revisar').error);
  assert('una fecha en una columna de concepto no se lee como cantidad',
    !!parseValorCelda(new Date('2026-07-31')).error);
}

// ── Lo que no se lee entero no se adivina ────────────────────────────────────

{
  for (const v of ['8hs', '1/2', '10%', '#N/A']) {
    assert(`"${v}" no se lee como un número`, !!parseValorCelda(v).error);
  }
  for (const v of ['1$9000abc', '1$10%', 'pend$500', '2$pendiente']) {
    assert(`"${v}": la mitad que no es un número no se adivina`, parseValorCelda(v).parcial === true
      && [parseValorCelda(v).cantidad, parseValorCelda(v).importe].includes(null));
  }
  for (const [v, importe] of [['-$500', -500], ['- $ 1.500,50', -1500.5], ['($500)', -500], ['$-500', -500], ['$500-', -500], ['$500.-', 500]]) {
    const r = parseValorCelda(v);
    assert(`"${v}": el signo es del importe y no se pierde`, r.importe === importe && r.cantidad === null && !r.parcial);
  }
  assert('"500.-" son 500, sin centavos', parseValorCelda('500.-').cantidad === 500 && parseValorCelda('500-').cantidad === -500);
  const menos = parseValorCelda('1$1.500,00-');
  assert('el menos al final es un negativo', !menos.error && menos.importe === -1500);
  assert('un guion solo es una celda sin cargar', parseValorCelda('-').vacia === true && !parseValorCelda('-').error);
}

{
  // La planilla de siempre, con una celda de fórmula rota puesta a mano.
  const conError = (aoa, celdas) => {
    const ws = XLSXmod.utils.aoa_to_sheet(aoa);
    for (const [ref, w] of celdas) ws[ref] = { t: 'e', v: w === '#N/A' ? 42 : 23, w };
    const wb = XLSXmod.utils.book_new();
    XLSXmod.utils.book_append_sheet(wb, ws, 'd  axFiles HidalgoExpNov_1132_2');
    return parseExpNov(XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' }));
  };
  const planilla = [
    ['Unidad Organizativa', '1132'],
    ['Legajo', 'Apellido y Nombres', '1100', '2500'],
    ['1', 'Sanguinetti', 8, 100],
    ['2', 'Falcioni', 8, 100],
  ];
  const r = conError(planilla, [['C3', '#N/A']]);
  assert('una celda con #N/A sale como valor ilegible, con su fila y su columna',
    r.parseMetadata.noParseables.length === 1
    && r.parseMetadata.noParseables[0].texto === '#N/A' && r.parseMetadata.noParseables[0].fila === 3 && r.parseMetadata.noParseables[0].letraCol === 'C');
  assert('…y no entra como el número interno del error',
    !r.parsedRows.some(x => x.cantidad === 42 || x.importe === 42) && r.parsedRows.length === 3);

  const sinLeg = conError(planilla, [['A4', '#REF!']]);
  assert('un legajo con error de fórmula no es un legajo: la fila queda afuera y se avisa',
    !sinLeg.parsedRows.some(x => x.legajo !== '1') && sinLeg.parseMetadata.filasSinLegajo.length === 1);
}

{
  const dup = parseExpNov(xlsxDe('d  axFiles HidalgoExpNov_1132_2', [
    ['Unidad Organizativa', '1132', null, null],
    ['Legajo', 'Apellido y Nombres', '2500', '2500'],
    ['1', 'Sanguinetti', 1, 2],
  ]));
  const aviso = dup.parseMetadata.avisos.join(' ');
  assert('el código en dos columnas avisa que se suman, no que viajan por separado',
    /se suman en una sola novedad/.test(aviso) && !/por separado/.test(aviso));
}

{
  // Los códigos van ABAJO de los nombres: la columna con el código que no es un número no se pierde.
  const abajo = parseExpNov(xlsxDe('d  axFiles HidalgoExpNov_1132_2', [
    ['Unidad Organizativa', '1132', null, null, null],
    ['Legajo', 'Apellido y Nombres', 'Sueldo', 'Horas Extras', 'Premio'],
    [null, null, 'SAL BAS', '1100', '2500'],
    ['1', 'Sanguinetti', '1$900000', 8, 1],
  ]));
  assert('la columna de la izquierda entra aunque su código no sea un número ("SAL BAS")',
    abajo.parseMetadata.columnas.map(c => c.codigo).join() === 'SAL BAS,1100,2500'
    && abajo.parsedRows.some(x => x.codigo === 'SAL BAS' && x.importe === 900000));
}

console.log(`\n${ok} OK, ${fail} FAIL`);
if (fail > 0) process.exit(1);
