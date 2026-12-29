// variacionesControl.test.js — Test de los controles "Variación Sueldos" y "Variación Conceptos"
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/variacionesControl.test.js
//
// Cubre las reglas de specs/reporte-variaciones-opmobility.md: el parseo del
// Tabulado que llega como HTML disfrazado de .xls, la comparación entre dos
// períodos, la consolidación por legajo y las ramas de error.
//
// Datos 100% inventados (legajos '1'/'2'/'3', apellidos Sanguinetti/Falcioni/Lucchetti).

globalThis.document = { addEventListener: () => {} };

import * as XLSX from './node_modules/xlsx/xlsx.mjs';
globalThis.XLSX = XLSX;   // los parsers usan el global XLSX (como en browser)

const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const {
  runVariacionesSueldos,
  runVariacionesConceptos,
  summarizeVariacionesSueldos,
  summarizeVariacionesConceptos,
  gruposParaImprimir,
  escalaDeLosDosPeriodos,
  buildFichasConceptos,
  filasCsvVariaciones,
  htmlParaImprimir,
  exportVariacionesXlsx,
  renderVariacionesConceptosResults,
} = await import('./js/controls/variaciones.js');
const {
  isHtmlTabulado,
  parseHtmlTabulado,
  htmlTabuladoToObjects,
  extraerMetadata,
} = await import('./js/parsers/tabuladoHtml.js');
const {
  autoDetectTabMapping,
  detectHeaders: detectHeadersTabulado,
  parseTabuladoControl,
} = await import('./js/parsers/tabuladoControl.js');
const { nombreCoincideConMetadata } = await import('./js/parsers/tabuladoHtml.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// ── Registry ─────────────────────────────────────────────────────────────────

const sueldos   = CONTROL_REGISTRY.variaciones_sueldos;
const conceptos = CONTROL_REGISTRY.variaciones_conceptos;

assert('el registry tiene la entrada "variaciones_sueldos"', sueldos !== undefined);
assert('el registry tiene la entrada "variaciones_conceptos"', conceptos !== undefined);
assert('los dos usan el Tabulado como pivote (tabRequired)',
  sueldos.tabRequired === true && conceptos.tabRequired === true);
assert('additionalFiles[0] es el Tabulado del período anterior',
  sueldos.additionalFiles[0].key === 'tab_prev' && sueldos.additionalFiles[0].fileType === 'tab_prev_file');
assert('el Tabulado anterior es obligatorio (se suben siempre los dos)',
  sueldos.additionalFiles[0].optional === false && conceptos.additionalFiles[0].optional === false);
assert('el Tabulado anterior se comparte entre los dos controles (shared)',
  sueldos.additionalFiles[0].shared === true && conceptos.additionalFiles[0].shared === true);
assert('el label del archivo ya no dice "opcional"',
  !/opcional/i.test(sueldos.additionalFiles[0].label));
assert('el scope es de cliente, solo POF',
  sueldos.scope === 'cliente' && sueldos.scopeMeta.clients.length === 1 && sueldos.scopeMeta.clients[0] === 'POF');
assert('los dos comparten el mismo group.id', sueldos.group.id === conceptos.group.id);
assert('los dos tienen help con what y how',
  typeof sueldos.help?.what === 'string' && Array.isArray(conceptos.help?.how));

// ── Parser del Tabulado HTML ─────────────────────────────────────────────────

// Reproduce la forma real del export: <span> de encabezado con EA/Periodo/Tipo,
// fila TOTAL GENERAL con colspan=3 (2 celdas menos que las de empleado), fila de
// <th> con "CÓDIGO - Nombre" y una segunda fila de <th> con "Imp" repetido.
function tabuladoHtmlDemo({ periodo = '03/2025', conceptos: cols = ['899999 - BASE de Escala', '2517 - Premio de progreso'], filas = [] } = {}) {
  const th1 = `<tr class='rowConcepto'><th rowspan='2'>Legajo</th><th rowspan='2'>Apellido y Nombre</th>`
    + `<th rowspan='2'>CUIL</th><th colspan='1'>Bruto</th>`
    + cols.map(c => `<th colspan='1'>${c}</th>`).join('')
    + `</tr>`;
  const th2 = `<tr class='rowConcepto'>` + cols.map(() => '<th>Imp</th>').join('') + `</tr>`;
  // TOTAL GENERAL: colspan=3 fusiona Legajo+Nombre+CUIL → 2 celdas menos.
  const total = `<tr><td colspan='3'>TOTAL GENERAL</td><td>&nbsp;</td>`
    + cols.map((_, i) => `<td>${filas.reduce((s, f) => s + (f.valores[i] || 0), 0).toFixed(2).replace('.', ',')}</td>`).join('')
    + `</tr>`;
  const cuerpo = filas.map(f =>
    `<tr><td>${f.legajo}</td><td>${f.nombre}</td><td>20-1234-5</td><td>1.000,00</td>`
    + f.valores.map(v => `<td>${v === null ? '&nbsp;' : v.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</td>`).join('')
    + `</tr>`
  ).join('');

  return `<span style='font-family:Arial,color:#333'>EA: Empresa Demo S.A. | Usuario: test | `
    + `Periodo: ${periodo} - ${periodo} | Tipo: 2da Quincena c/ sobregiro | LSD: Todos | </span>\n`
    + `<table border='1'>${total}${th1}${th2}${cuerpo}</table>`;
}

function aBuffer(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  return bytes.buffer;
}

const htmlDemo = tabuladoHtmlDemo({
  filas: [
    { legajo: '1', nombre: 'SANGUINETTI JAVIER',  valores: [1000, 5000] },
    { legajo: '2', nombre: 'FALCIONI JULIO',   valores: [2000, 7000] },
  ],
});
const bufDemo = aBuffer(htmlDemo);

assert('isHtmlTabulado reconoce el .xls que es HTML', isHtmlTabulado(bufDemo) === true);
assert('isHtmlTabulado NO marca un archivo binario cualquiera',
  isHtmlTabulado(aBuffer('PKbinario')) === false);

const parsed = parseHtmlTabulado(bufDemo);
assert('los headers se cortan en el ancho real de los datos (sin la fila de "Imp")',
  parsed.headers.length === 6 && !parsed.headers.includes('Imp'));
assert('el primer header es Legajo', parsed.headers[0] === 'Legajo');
assert('el header de concepto conserva "CÓDIGO - Nombre"',
  parsed.headers[4] === '899999 - BASE de Escala');
assert('se leen las 2 filas de empleado y no la de TOTAL GENERAL', parsed.rows.length === 2);
assert('la fila TOTAL GENERAL se devuelve aparte', parsed.totalRow !== null);
assert('TOTAL GENERAL no se usa como fila de datos',
  parsed.rows.every(r => !/TOTAL/i.test(r[0])));

const meta = extraerMetadata(htmlDemo);
assert('la metadata saca la razón social del encabezado', meta.empresa === 'Empresa Demo S.A.');
assert('la metadata saca el período en formato AAAA-MM', meta.period === '2025-03');
assert('la metadata saca la quincena', meta.quincena === 2);
assert('la metadata conserva el tipo de liquidación completo, con el sufijo',
  meta.tipoLiquidacion === '2da Quincena c/ sobregiro');

// Un tipo que la app no sabe clasificar igual se muestra tal cual: quincena null
// pero tipoLiquidacion con el texto del archivo.
const metaMensual = extraerMetadata(
  `<span>EA: Empresa Demo S.A. | Periodo: 03/2025 - 03/2025 | Tipo: Mensual | </span>`
);
assert('un tipo sin quincena no rompe y conserva el texto',
  metaMensual.quincena === null && metaMensual.tipoLiquidacion === 'Mensual');

assert('la fila de encabezados desalineada corta con un error explicativo',
  (() => {
    // 4 columnas de datos pero la fila de <th> trae 3 → antes salía sin avisar.
    const roto = `<span>EA: X | Periodo: 03/2025 - 03/2025 | </span>`
      + `<table><tr><th>Legajo</th><th>Apellido y Nombre</th><th>Bruto</th></tr>`
      + `<tr><td>1</td><td>SANGUINETTI JAVIER</td><td>1.000,00</td><td>2.000,00</td></tr>`
      + `<tr><td>2</td><td>FALCIONI JULIO</td><td>1.000,00</td><td>2.000,00</td></tr></table>`;
    try { parseHtmlTabulado(aBuffer(roto)); return false; }
    catch (e) { return /4 columnas de datos pero la fila de encabezados trae 3/.test(e.message); }
  })());

assert('el "cascarón" de un Excel guardado como página web se explica',
  (() => {
    const cascaron = `<html><head><x:WorksheetSource HRef="Tab.files/sheet001.htm"/></head>`
      + `<frameset rows="*,39"><frame src="Tab.files/sheet001.htm"></frameset></html>`;
    try { parseHtmlTabulado(aBuffer(cascaron)); return false; }
    catch (e) { return /guardado como página web/.test(e.message) && /\.files/.test(e.message); }
  })());

assert('parseHtmlTabulado informa el desfasaje de la fila TOTAL GENERAL',
  parsed.totalRowOffset === 2);

// Un código repetido en los encabezados: las DOS columnas tienen que sobrevivir
// para poder elegir cualquiera de las dos en el mapeo de conceptos.
// Dos filas de empleado a propósito: el ancho de la tabla se deduce de la
// cantidad de celdas más frecuente, y con una sola fila empata con la de
// TOTAL GENERAL (que tiene 2 celdas menos por el colspan).
const htmlDup = tabuladoHtmlDemo({
  conceptos: ['2517 - Premio de progreso', '2517 - Premio de progreso'],
  filas: [
    { legajo: '1', nombre: 'SANGUINETTI JAVIER', valores: [100, 200] },
    { legajo: '2', nombre: 'FALCIONI JULIO',  valores: [300, 400] },
  ],
});
const objsDup = htmlTabuladoToObjects(parseHtmlTabulado(aBuffer(htmlDup)));
assert('un código repetido deja las dos columnas (la 2ª con sufijo __2)',
  objsDup[0]['2517 - Premio de progreso'] === '100,00'
  && objsDup[0]['2517 - Premio de progreso__2'] === '200,00');

const objs = htmlTabuladoToObjects(parsed);
assert('las filas se convierten a objetos con clave = nombre de columna',
  objs[0]['Legajo'] === '1' && objs[0]['Apellido y Nombre'] === 'SANGUINETTI JAVIER');
assert('los importes quedan como texto es-AR para que los parsee el control',
  objs[0]['899999 - BASE de Escala'] === '1.000,00');

assert('autoDetectTabMapping reconoce "Legajo" además de "EMPLEADO"',
  autoDetectTabMapping(parsed.headers)?.empleadoColumn === 'Legajo');
assert('autoDetectTabMapping sigue reconociendo el Tabulado de Meta4',
  autoDetectTabMapping(['EMPLEADO', 'APELLIDO Y NOMBRE', 'PUESTO'])?.empleadoColumn === 'EMPLEADO');
assert('autoDetectTabMapping devuelve null si no hay columna de empleado',
  autoDetectTabMapping(['FOO', 'BAR']) === null);

// ── El mismo Tabulado exportado como Excel real (con preámbulo) ──────────────
//
// Si alguien abre el .xls y lo guarda desde Excel, el preámbulo deja de estar en
// un <span> y pasa a estar en celdas: los encabezados quedan en la fila 3, no en
// la 1. Sin detectarlo, `sheet_to_json` toma el texto del preámbulo como
// encabezados y el archivo entra mapeando cualquier cosa, sin ningún error.

const C2517_NOMBRE = '2517 - Premio de progreso';

function xlsxTabuladoConPreambulo() {
  const preambulo = 'EA: Empresa Demo S.A. | Usuario: test | Periodo: 03/2025 - 03/2025 | '
    + 'Tipo: 2da Quincena c/ sobregiro | LSD: Todos |';
  const aoa = [
    [preambulo],
    ['TOTAL GENERAL', null, null, 2000, 6000],       // ya sin colspan: Excel lo expandió
    ['Legajo', 'Apellido y Nombre', 'CUIL', 'Bruto', C2517_NOMBRE],
    [null, null, null, 'Imp', 'Imp'],
    ['1', 'SANGUINETTI JAVIER', '20-1234-5', 1000, 2000],
    ['2', 'FALCIONI JULIO',  '20-6789-0', 1000, 4000],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Tabulado');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return buf;
}
const bufXlsx = xlsxTabuladoConPreambulo();

const detXlsx = detectHeadersTabulado(bufXlsx);
assert('el .xlsx con preámbulo detecta la fila de encabezados real',
  detXlsx.headers[0] === 'Legajo' && detXlsx.headers[4] === C2517_NOMBRE);
assert('el preámbulo NO se toma como encabezados',
  !detXlsx.headers.some(h => /^EA:/.test(h)));

const parsedXlsx = parseTabuladoControl(bufXlsx, autoDetectTabMapping(detXlsx.headers));
assert('el .xlsx con preámbulo lee sólo las filas de empleado (sin "Imp" ni TOTAL)',
  parsedXlsx.parsedRows.length === 2);
assert('el .xlsx con preámbulo saca el período y la quincena del propio archivo',
  parsedXlsx.parseMetadata.period === '2025-03' && parsedXlsx.parseMetadata.quincena === 2);
assert('el .xlsx con preámbulo saca la empresa y el tipo de liquidación',
  parsedXlsx.parseMetadata.empresa === 'Empresa Demo S.A.'
  && parsedXlsx.parseMetadata.tipoLiquidacion === '2da Quincena c/ sobregiro');
assert('en el .xlsx la fila TOTAL GENERAL NO está corrida (offset 0)',
  parsedXlsx.parseMetadata.totalRowOffset === 0);
assert('el total del concepto se lee bien con offset 0',
  parsedXlsx.parseMetadata.totalRow[4] === 6000);
assert('los importes del .xlsx quedan como número (los parsea igual el control)',
  parsedXlsx.parsedRows[0][C2517_NOMBRE] === 2000);

// Un Excel normal (encabezados en la fila 1) sigue por la rama de siempre.
const wbNormal = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wbNormal, XLSX.utils.aoa_to_sheet([
  ['EMPLEADO', 'APELLIDO Y NOMBRE', 'PUESTO'],
  ['0870', 'SANGUINETTI JAVIER', 'OPERARIO'],
]), 'Hoja1');
const detNormal = detectHeadersTabulado(XLSX.write(wbNormal, { type: 'array', bookType: 'xlsx' }));
assert('un Tabulado de Excel normal no cambia de comportamiento',
  detNormal.headers[0] === 'EMPLEADO' && detNormal.headers.length === 3);

// ── Nombre del archivo vs. lo que declara adentro ────────────────────────────

assert('si el nombre del archivo coincide con el contenido, no hay aviso',
  nombreCoincideConMetadata('Tabulado 2da Q Marzo 2025.xls', { period: '2025-03', quincena: 2 }) === null);
assert('un mes distinto en el nombre sale como aviso',
  /marzo/.test(nombreCoincideConMetadata('Tabulado 2da Q Marzo 2025.xls', { period: '2025-04', quincena: 2 }) || ''));
assert('una quincena distinta en el nombre sale como aviso',
  /quincena/.test(nombreCoincideConMetadata('Tabulado 1ra Q Abril 2025.xls', { period: '2025-04', quincena: 2 }) || ''));
assert('un nombre sin mes ni quincena no inventa un aviso',
  nombreCoincideConMetadata('tabulado.xls', { period: '2025-04', quincena: 2 }) === null);

// ── Helpers para armar filas ya parseadas ────────────────────────────────────

const C899 = '899999 - BASE de Escala para Reporte Variaciones';
const C1000 = '1000 - Sueldo mensual';
const C2517 = '2517 - Premio de progreso';
const C2519 = '2519 - Premio productividad';

const fila = (legajo, nombre, valores) => ({
  'Legajo': legajo,
  'Apellido y Nombre': nombre,
  ...valores,
});

/**
 * Mapping del control. El período y la quincena de cada lado salen de la
 * metadata que declara cada archivo, no del selector de período de la app.
 * `columnas` es opcional: sin él, cada concepto se precarga por código.
 */
const metaDe = (period, quincena = 2, extra = {}) => ({
  period, quincena, tipoLiquidacion: `${quincena}da Quincena`, ...extra,
});
const mapa = ({ prev = '2025-03', act = '2025-04', qPrev = 2, qAct = 2, columnas = {}, config = null, metaExtra = {} } = {}) => ({
  tab: { empleadoColumn: 'Legajo', apellidoNombreColumn: 'Apellido y Nombre' },
  variaciones: {
    config,
    anterior: { meta: metaDe(prev, qPrev, metaExtra.anterior || {}), columnas: columnas.anterior || null },
    actual:   { meta: metaDe(act, qAct, metaExtra.actual || {}),     columnas: columnas.actual   || null },
  },
});

// Envoltorios: el control recibe (filasAnterior, filasActual, mapping) — acá se
// escriben en el orden "actual, anterior" que es como se leen los casos.
const runSueldos   = (act, prev, opts) => runVariacionesSueldos(prev, act, mapa(opts));
const runConceptos = (act, prev, opts) => runVariacionesConceptos(prev, act, mapa(opts));

// ── run(): sin diferencias ───────────────────────────────────────────────────

const iguales = [
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '5.000,00' }),
  fila('2', 'FALCIONI JULIO',  { [C899]: '6.000,00' }),
];
const rSinDif = runVariacionesSueldos(iguales, iguales, mapa());
assert('run() sin diferencias no devuelve error', !rSinDif.error);
assert('run() sin diferencias: status success', summarizeVariacionesSueldos(rSinDif).status === 'success');
assert('run() sin diferencias: unitsWithDiff en 0', summarizeVariacionesSueldos(rSinDif).unitsWithDiff === 0);
assert('guarda los dos períodos comparados',
  rSinDif.periodAnterior === '2025-03' && rSinDif.period === '2025-04');
assert('guarda la quincena de cada período',
  rSinDif.quincenaAnterior === 2 && rSinDif.quincena === 2);
assert('la etiqueta del headline lleva la quincena, no sólo el mes',
  summarizeVariacionesSueldos(rSinDif).headline.includes('2ª quincena de marzo 2025')
  && summarizeVariacionesSueldos(rSinDif).headline.includes('2ª quincena de abril 2025'));

// ── run(): una diferencia conocida ───────────────────────────────────────────

const actual = [
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '5.500,00' }),   // +500
  fila('2', 'FALCIONI JULIO',  { [C899]: '6.000,00' }),   // igual
];
const rDif = runVariacionesSueldos(iguales, actual, mapa());
const sDif = summarizeVariacionesSueldos(rDif);
assert('detecta la diferencia de un empleado', sDif.status === 'warning' && sDif.unitsWithDiff === 1);
const f1 = rDif.rows.find(r => r.legajo === '1');
assert('la variación $ es actual − anterior', Math.abs(f1.valores.total.diff - 500) < 0.01);
assert('la variación % se calcula sobre el período anterior',
  Math.abs(f1.valores.total.pct - 10) < 0.01);
assert('el empleado sin cambios queda en 0,00',
  Math.abs(rDif.rows.find(r => r.legajo === '2').valores.total.diff) < 0.01);

// ── Sueldos: 899999 + 1000 se suman en una sola columna ──────────────────────

const prevMixto = [
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '5.000,00' }),                    // jornalizado
  fila('2', 'FALCIONI JULIO',  { [C1000]: '8.000,00' }),                   // mensualizado
];
const actMixto = [
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '5.000,00' }),
  fila('2', 'FALCIONI JULIO',  { [C1000]: '9.000,00' }),
];
const rMixto = runSueldos(actMixto, prevMixto);
assert('Sueldos suma 899999 y 1000 en la misma columna',
  Math.abs(rMixto.rows.find(r => r.legajo === '2').valores.total.diff - 1000) < 0.01);
assert('el empleado que liquida por el otro concepto no se ve afectado',
  Math.abs(rMixto.rows.find(r => r.legajo === '1').valores.total.diff) < 0.01);

// ── Consolidación por legajo (regression test) ────────────────────────────────

// El legajo '1' tiene DOS liquidaciones en el período actual: 3.000 + 2.500 = 5.500.
// Si no se consolidara, se compararía solo una de las dos y daría una diferencia falsa.
const actualDosLiq = [
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '3.000,00' }),
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '2.500,00' }),
  fila('2', 'FALCIONI JULIO',  { [C899]: '6.000,00' }),
];
const rConsol = runSueldos(actualDosLiq, [
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '5.500,00' }),
  fila('2', 'FALCIONI JULIO',  { [C899]: '6.000,00' }),
]);
assert('un legajo con dos liquidaciones se SUMA, no se duplica ni se pisa',
  rConsol.rows.length === 2);
assert('el legajo con dos liquidaciones no genera diferencia falsa',
  Math.abs(rConsol.rows.find(r => r.legajo === '1').valores.total.diff) < 0.01);
assert('sin diferencias tras consolidar: status success',
  summarizeVariacionesSueldos(rConsol).status === 'success');

// ── Legajo presente en un solo período ───────────────────────────────────────

const rAltaBaja = runSueldos([
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '5.000,00' }),
  fila('3', 'LUCCHETTI CRISTIAN', { [C899]: '4.000,00' }),   // alta del mes
], [
  fila('1', 'SANGUINETTI JAVIER', { [C899]: '5.000,00' }),
  fila('2', 'FALCIONI JULIO',  { [C899]: '6.000,00' }),   // baja del mes
]);
assert('los legajos de los dos períodos entran en el reporte', rAltaBaja.rows.length === 3);
const alta = rAltaBaja.rows.find(r => r.legajo === '3');
assert('el alta del mes: anterior en 0 y presenteAnterior false',
  alta.presenteAnterior === false && alta.valores.total.anterior === null);
assert('el alta del mes no tiene variación % (sin base) → null', alta.valores.total.pct === null);
const baja = rAltaBaja.rows.find(r => r.legajo === '2');
assert('la baja del mes queda con actual en 0 y variación negativa',
  baja.presenteActual === false && Math.abs(baja.valores.total.diff + 6000) < 0.01);
assert('la baja del mes da -100%', Math.abs(baja.valores.total.pct + 100) < 0.01);

// ── Conceptos: una sección por concepto ──────────────────────────────────────

const rConceptos = runConceptos([
  fila('1', 'SANGUINETTI JAVIER', { [C2517]: '5.000,00', [C2519]: '1.000,00' }),
], [
  fila('1', 'SANGUINETTI JAVIER', { [C2517]: '4.000,00', [C2519]: '1.000,00' }),
]);
assert('Variación Conceptos arma un grupo por concepto', rConceptos.grupos.length === 2);
assert('los grupos son 2517 y 2519',
  rConceptos.grupos.map(g => g.key).join(',') === '2517,2519');
assert('usa el nombre del concepto tal como figura en el Tabulado',
  rConceptos.grupos[0].nombreReal === C2517);
assert('2517 varió +1.000', Math.abs(rConceptos.rows[0].valores['2517'].diff - 1000) < 0.01);
assert('2519 no varió', Math.abs(rConceptos.rows[0].valores['2519'].diff) < 0.01);

// ── Concepto que no se liquidó en un período ──────────────────────────────────

const rFaltante = runConceptos([
  fila('1', 'SANGUINETTI JAVIER', { [C2517]: '5.000,00' }),        // sin 2519 este mes
], [
  fila('1', 'SANGUINETTI JAVIER', { [C2517]: '5.000,00', [C2519]: '2.000,00' }),
]);
assert('un concepto no liquidado no es error', !rFaltante.error);
assert('el concepto ausente se reporta como faltante',
  rFaltante.faltantes.some(f => f.codigo === '2519' && f.enAct === false));
assert('el concepto ausente se computa en 0 y da variación negativa',
  Math.abs(rFaltante.rows[0].valores['2519'].diff + 2000) < 0.01);

// ── Detección de escalón, causas de ausencia y variación de Bruto ────────────
// Reproduce el hallazgo real de OPmobility: el premio de progreso no es un
// importe libre, es uno de un puñado de valores fijos (acá 0/5.000/7.000/10.000
// en vez de los 0/50%/70%/100% reales) — y una baja de escalón se puede
// explicar si el legajo tiene una licencia cargada ese mismo período.

const C1530 = '1530 - Lic. Enfermedad';

const prevEscala = [
  fila('1', 'SANGUINETTI JAVIER',   { [C2517]: '10.000,00', Bruto: '50.000,00' }),
  fila('2', 'FALCIONI JULIO',    { [C2517]: '10.000,00', Bruto: '50.000,00' }),
  fila('3', 'LUCCHETTI CRISTIAN',   { [C2517]: '10.000,00', Bruto: '50.000,00' }),
  fila('4', 'DATOLO JESUS',   { [C2517]: '5.000,00',  Bruto: '30.000,00' }),
  fila('5', 'SILVA SANTIAGO',   { [C2517]: '0,00',      Bruto: '20.000,00' }),
  fila('6', 'URZI AGUSTIN',  { [C2517]: '7.000,00',  Bruto: '40.000,00' }),
];
const actEscala = [
  fila('1', 'SANGUINETTI JAVIER',   { [C2517]: '10.000,00', Bruto: '50.000,00' }),                      // sin cambio (100%)
  fila('2', 'FALCIONI JULIO',    { [C2517]: '7.000,00',  Bruto: '45.000,00' }),                       // bajó 100→70, sin causa
  fila('3', 'LUCCHETTI CRISTIAN',   { [C2517]: '0,00', [C1530]: '5.000,00', Bruto: '35.000,00' }),       // bajó 100→0, con licencia
  fila('4', 'DATOLO JESUS',   { [C2517]: '5.000,00',  Bruto: '30.000,00' }),                       // sin cambio (50%)
  fila('5', 'SILVA SANTIAGO',   { [C2517]: '0,00',      Bruto: '20.000,00' }),                       // sin cambio (0%)
  fila('6', 'URZI AGUSTIN',  { [C2517]: '10.000,00', Bruto: '43.000,00' }),                       // subió 70→100
];
const rEscala = runConceptos(actEscala, prevEscala);
const g2517 = rEscala.grupos.find(g => g.key === '2517');
assert('detecta la escala 0/5.000/7.000/10.000 en el concepto 2517',
  JSON.stringify(g2517.escala) === JSON.stringify([0, 5000, 7000, 10000]));

const leg2 = rEscala.rows.find(r => r.legajo === '2').valores['2517'];
assert('leg. 2: escalón 100% → 70%', leg2.escalonAnterior === 100 && leg2.escalonActual === 70);
assert('leg. 2 no tiene licencia cargada en el período actual',
  rEscala.rows.find(r => r.legajo === '2').ausenciaActual === 0);

const leg3 = rEscala.rows.find(r => r.legajo === '3').valores['2517'];
assert('leg. 3: escalón 100% → 0%', leg3.escalonAnterior === 100 && leg3.escalonActual === 0);
assert('leg. 3 tiene licencia cargada en el período actual: la baja se explica sola',
  rEscala.rows.find(r => r.legajo === '3').ausenciaActual === 5000);

const leg6 = rEscala.rows.find(r => r.legajo === '6').valores['2517'];
assert('leg. 6: escalón 70% → 100% (subió)', leg6.escalonAnterior === 70 && leg6.escalonActual === 100);

const g2519sinescala = rEscala.grupos.find(g => g.key === '2519');
assert('2519 no tiene suficientes datos para escala: queda en null', g2519sinescala.escala === null);

assert('la columna de Sueldos (suma de dos conceptos) nunca detecta escala',
  runSueldos(actEscala, prevEscala).grupos[0].escala === undefined
  || runSueldos(actEscala, prevEscala).grupos[0].escala === null);

// El Tabulado real no trae "0,00" explícito para un concepto no liquidado: la
// celda viene vacía y el parser la deja en null. Un legajo presente ese período
// sin ese concepto liquidó 0 del escalón — pero un alta/baja (no presente) no.
const prevNull = [
  ...prevEscala,
  fila('7', 'ALBELLA GUSTAVO', {}),   // sin 2517 en ninguno de los dos: escalón 0 → 0, no es caso
];
const actNull = [
  ...actEscala,
  fila('7', 'ALBELLA GUSTAVO', {}),
  fila('8', 'PALACIO RODRIGO', { [C2517]: '10.000,00', Bruto: '50.000,00' }),   // alta del mes
];
const rNull = runConceptos(actNull, prevNull);
const leg7 = rNull.rows.find(r => r.legajo === '7').valores['2517'];
assert('un legajo presente sin el concepto liquidado es escalón 0% en los dos períodos',
  leg7.escalonAnterior === 0 && leg7.escalonActual === 0);
const leg8 = rNull.rows.find(r => r.legajo === '8').valores['2517'];
assert('el alta del mes no tiene escalón anterior (no estaba en el Tabulado, no es "0%") — '
  + 'así "casosDeEscalon" nunca lo toma como una baja de escalón',
  leg8.escalonAnterior === null && leg8.escalonActual === 100);

assert('el Bruto total se suma de la columna "Bruto" del Tabulado',
  Math.abs(rEscala.bruto.anterior - 240000) < 0.01 && Math.abs(rEscala.bruto.actual - 223000) < 0.01);
assert('la variación de Bruto es negativa (cayó)', rEscala.bruto.diff < 0);

// ── Ramas de error ───────────────────────────────────────────────────────────

assert('run() sin Tabulado actual devuelve error',
  typeof runSueldos([], iguales).error === 'string');
assert('run() sin el Tabulado del período anterior devuelve error',
  typeof runSueldos(iguales, []).error === 'string');
assert('el error de archivo faltante dice cuál falta',
  /período anterior/i.test(runSueldos(iguales, []).error));
assert('run() con el mismo período Y la misma quincena devuelve error',
  typeof runSueldos(iguales, iguales, { prev: '2025-04' }).error === 'string');
assert('summarize() de un error no rompe y da status error',
  summarizeVariacionesSueldos(runSueldos(iguales, [])).status === 'error');

const rSinLegajo = runSueldos([{ Foo: 'x' }], iguales);
assert('run() sin columna de legajo identificable devuelve error',
  typeof rSinLegajo.error === 'string');

// Mismo período pero distinta quincena: es una comparación válida (1ª vs 2ª del
// mismo mes) y las etiquetas tienen que distinguirlas.
const rMismaMes = runSueldos(actual, iguales, { prev: '2025-04', act: '2025-04', qPrev: 1, qAct: 2 });
assert('mismo período con distinta quincena SÍ se ejecuta', !rMismaMes.error);
assert('las etiquetas distinguen 1ª de 2ª quincena del mismo mes',
  summarizeVariacionesSueldos(rMismaMes).headline.includes('1ª quincena de abril 2025')
  && summarizeVariacionesSueldos(rMismaMes).headline.includes('2ª quincena de abril 2025'));

// ── Orden de los archivos: el más viejo siempre queda a la izquierda ──────────

// Se suben al revés (el de abril en el slot "anterior"). El control ordena por
// fecha, así que el reporte igual compara marzo → abril.
const rInvertido = runVariacionesSueldos(actual, iguales, {
  tab: { empleadoColumn: 'Legajo', apellidoNombreColumn: 'Apellido y Nombre' },
  variaciones: {
    anterior: { meta: metaDe('2025-04') },   // slot "anterior" con el archivo NUEVO
    actual:   { meta: metaDe('2025-03') },   // slot "actual" con el archivo VIEJO
  },
});
assert('subidos al revés, el más viejo queda igual a la izquierda',
  rInvertido.periodAnterior === '2025-03' && rInvertido.period === '2025-04');
assert('subidos al revés, la variación mantiene el signo correcto',
  Math.abs(rInvertido.rows.find(r => r.legajo === '1').valores.total.diff - 500) < 0.01);
assert('subidos al revés, sale el aviso de orden invertido',
  rInvertido.avisos.some(a => /inverso/i.test(a)));

// ── Tipo de liquidación ──────────────────────────────────────────────────────

assert('el tipo de liquidación de cada archivo llega al resultado',
  rSinDif.tipoLiquidacion === '2da Quincena' && rSinDif.tipoLiquidacionAnterior === '2da Quincena');
const rTipos = runSueldos(actual, iguales, {
  metaExtra: { anterior: { tipoLiquidacion: 'Mensual' }, actual: { tipoLiquidacion: '2da Quincena' } },
});
assert('comparar tipos de liquidación distintos sale como aviso',
  rTipos.avisos.some(a => /tipos de liquidación distintos/i.test(a)));

// ── Mapeo de conceptos confirmado por el analista ─────────────────────────────

// El código sugiere una columna, pero el analista apunta el concepto a OTRA:
// manda lo mapeado, no el código.
const prevMapeo = [fila('1', 'SANGUINETTI JAVIER', { [C2517]: '1.000,00', 'Otra columna': '7.000,00' })];
const actMapeo  = [fila('1', 'SANGUINETTI JAVIER', { [C2517]: '1.000,00', 'Otra columna': '9.000,00' })];
const rMapeado = runConceptos(actMapeo, prevMapeo, {
  columnas: { anterior: { '2517': 'Otra columna' }, actual: { '2517': 'Otra columna' } },
});
assert('el concepto usa la columna mapeada a mano, no la del código',
  Math.abs(rMapeado.rows[0].valores['2517'].diff - 2000) < 0.01);

// "No se liquidó en este período" = null explícito → 0,00 y aviso, sin romper.
const rNoLiq = runConceptos(actMapeo, prevMapeo, {
  columnas: { anterior: { '2517': null }, actual: { '2517': C2517 } },
});
assert('"no se liquidó" computa 0,00 y no rompe',
  !rNoLiq.error && rNoLiq.rows[0].valores['2517'].anterior === null);
assert('"no se liquidó" sale como concepto faltante',
  rNoLiq.faltantes.some(f => f.codigo === '2517' && f.enPrev === false));

// ── Validación contra la fila TOTAL GENERAL del archivo ──────────────────────

const filasTot = [
  fila('1', 'SANGUINETTI JAVIER', { [C2517]: '1.000,00' }),
  fila('2', 'FALCIONI JULIO',  { [C2517]: '2.000,00' }),
];
const metaConTotal = (totalDeclarado) => ({
  // headers/totalRow como los devuelve el parser HTML: la fila TOTAL GENERAL
  // arranca 2 columnas corrida (colspan=3 en su primera celda).
  // La celda "TOTAL GENERAL" fusiona Legajo+Nombre+CUIL, así que el concepto
  // que en headers está en el índice 3 acá cae en el 1 (3 − offset).
  headers: ['Legajo', 'Apellido y Nombre', 'CUIL', C2517],
  totalRow: ['TOTAL GENERAL', totalDeclarado],
  totalRowOffset: 2,
});
const rTotalOk = runVariacionesConceptos(filasTot, filasTot, {
  tab: { empleadoColumn: 'Legajo' },
  variaciones: {
    anterior: { meta: { ...metaDe('2025-03'), ...metaConTotal('3.000,00') } },
    actual:   { meta: { ...metaDe('2025-04'), ...metaConTotal('3.000,00') } },
  },
});
assert('si el total calculado cierra contra TOTAL GENERAL no hay aviso',
  rTotalOk.totalesQueNoCierran.length === 0);

const rTotalMal = runVariacionesConceptos(filasTot, filasTot, {
  tab: { empleadoColumn: 'Legajo' },
  variaciones: {
    anterior: { meta: { ...metaDe('2025-03'), ...metaConTotal('9.999,00') } },
    actual:   { meta: { ...metaDe('2025-04'), ...metaConTotal('3.000,00') } },
  },
});
assert('un total que no cierra sale como aviso y la corrida termina igual',
  !rTotalMal.error && rTotalMal.totalesQueNoCierran.length === 1);
assert('el aviso de total trae el valor del archivo y el calculado',
  Math.abs(rTotalMal.totalesQueNoCierran[0].archivo - 9999) < 0.01
  && Math.abs(rTotalMal.totalesQueNoCierran[0].calculado - 3000) < 0.01);

// ── Conceptos configurables por cliente ──────────────────────────────────────

// Sin config, el control usa la semilla del módulo y da el mismo resultado de siempre.
assert('sin config, los conceptos son los de la semilla',
  runConceptos(actMapeo, prevMapeo).grupos.map(g => g.key).join(',') === '2517,2519');

// Con config, se compara lo que diga el cliente — incluida una columna SIN código.
const rConfig = runConceptos(actMapeo, prevMapeo, {
  config: { conceptos: [{ nombre: 'Otra columna', label: 'Una columna sin código' }] },
});
assert('la config del cliente manda sobre la semilla',
  rConfig.grupos.length === 1 && rConfig.grupos[0].label === 'Una columna sin código');
assert('se puede comparar una columna que no tiene código de concepto',
  Math.abs(rConfig.rows[0].valores['Otra columna'].diff - 2000) < 0.01);

// ── Columna confirmada que ya no está en el archivo (headers renombrados) ────
//
// El fast path de "lo confirmado por el analista" no puede confiar en el
// nombre de columna sin chequearlo contra el archivo actual: si dejó de
// existir (renombre, o el Tabulado se re-exportó distinto), usarla igual
// sería un 0,00 silencioso indistinguible de "no se liquidó" (CLAUDE.md §11.5).

const prevHuerfana = [fila('1', 'SANGUINETTI JAVIER', { [C2517]: '1.000,00' })];
const actHuerfana  = [fila('1', 'SANGUINETTI JAVIER', { [C2517]: '3.000,00' })];
const rHuerfana = runConceptos(actHuerfana, prevHuerfana, {
  columnas: { anterior: { '2517': 'Columna Vieja Que Ya No Existe' } },
});
assert('una columna confirmada que no está en el archivo no se usa como si existiera',
  !rHuerfana.error && rHuerfana.rows[0].valores['2517'].anterior === null);
assert('se informa aparte como huérfana (no como "no se liquidó" sin explicación)',
  rHuerfana.huerfanas.some(h => h.id === '2517' && h.lado === 'anterior' && h.col === 'Columna Vieja Que Ya No Existe'));
assert('la huérfana también cuenta como faltante (se computa 0,00 y sale aviso)',
  rHuerfana.faltantes.some(f => f.codigo === '2517' && f.enPrev === false));
assert('una columna confirmada que SÍ existe en el archivo no genera huérfanas',
  runConceptos(actMapeo, prevMapeo, {
    columnas: { anterior: { '2517': 'Otra columna' }, actual: { '2517': 'Otra columna' } },
  }).huerfanas.length === 0);

{
  const vieja = { '2517': 'Columna Vieja Que Ya No Existe' };
  const s = summarizeVariacionesSueldos(runConceptos(actHuerfana, prevHuerfana, { columnas: { anterior: vieja, actual: vieja } }));
  assert('la columna confirmada que no está en NINGUNO de los dos archivos no deja el control en verde',
    s.status === 'warning' && s.semaforoFloor === 'warn' && s.headline.includes('1 concepto sin comparar'));
}

// ── Filtro de secciones fantasma en el PDF (gruposParaImprimir) ──────────────

const rConceptoAusenteEnLosDos = runConceptos([
  fila('1', 'SANGUINETTI JAVIER', { [C2517]: '5.000,00' }),   // 2519 no existe en ningún archivo
], [
  fila('1', 'SANGUINETTI JAVIER', { [C2517]: '4.000,00' }),
]);
assert('un concepto ausente en los dos archivos se marca faltante en los dos lados',
  rConceptoAusenteEnLosDos.faltantes.some(f => f.codigo === '2519' && f.enPrev === false && f.enAct === false));
const impresos = gruposParaImprimir(rConceptoAusenteEnLosDos.grupos, rConceptoAusenteEnLosDos.faltantes);
assert('el grupo sin ningún dato real no entra al PDF (saldría todo en 0,00)',
  !impresos.some(g => g.key === '2519'));
assert('el grupo con dato real sí entra al PDF', impresos.some(g => g.key === '2517'));

// Sueldos combina 2 entradas en 1 solo grupo: si SÓLO una de las dos no existe
// en ningún archivo (el caso de diseño real: "899999 - Jornales" nunca aparece
// en un Tabulado de mensualizados), el grupo sigue teniendo dato real por la
// otra entrada y no se omite del PDF.
const rSueldosParcial = runSueldos([
  fila('1', 'SANGUINETTI JAVIER', { [C1000]: '8.000,00' }),   // sólo mensualizados
], [
  fila('1', 'SANGUINETTI JAVIER', { [C1000]: '7.500,00' }),
]);
assert('899999 queda faltante en los dos lados (no existe en ningún Tabulado)',
  rSueldosParcial.faltantes.some(f => f.codigo === '899999' && !f.enPrev && !f.enAct));
assert('el grupo combinado de Sueldos SÍ entra al PDF porque 1000 tiene dato real',
  gruposParaImprimir(rSueldosParcial.grupos, rSueldosParcial.faltantes).length === 1);

// ── La base del premio cambió entre los dos períodos (OTR-3) ─────────────────

const { htmlDelResumen } = await import('./tests/helpers/solapaResumen.js');
const { withTolerance, keepTolerance, stampTolerance } = await import('./js/controls/tolerance.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const NOMBRES = ['SANGUINETTI JAVIER', 'FALCIONI JULIO CESAR', 'LUCCHETTI CRISTIAN', 'DATOLO JESUS', 'SILVA SANTIAGO', 'URZI AGUSTIN',
  'ALBELLA GUSTAVO', 'PALACIO RODRIGO', 'ERVITI WALTER', 'CARRANZA JULIAN', 'RODRIGUEZ JAMES', 'CVITANICH DARIO'];
/** Corre Conceptos con un importe de 2517 por legajo en cada período (null: presente, sin el concepto). */
const conPremio = (anteriores, actuales) => {
  const filas = lista => lista.map((v, i) => fila(String(i + 1), NOMBRES[i], v === null ? {} : { [C2517]: v }));
  return runConceptos(filas(actuales), filas(anteriores));
};
const escalones = (r, legajo) => {
  const v = r.rows.find(x => x.legajo === String(legajo)).valores['2517'];
  return `${v.escalonAnterior}→${v.escalonActual}`;
};
const grupo2517 = r => r.grupos.find(g => g.key === '2517');

{
  // La base subió 10 %: 100/70/50 % de 10.000 y después de 11.000. El 4 baja de 100 a 70 de verdad.
  const r = conPremio([10000, 10000, 7000, 10000, 5000, 5000], [11000, 11000, 7700, 7700, 5500, 5500]);
  assert('el que siempre estuvo en el 100 % sigue en el 100 %, aunque la base haya subido', escalones(r, 1) === '100→100');
  assert('los demás escalones tampoco se mueven por el aumento', escalones(r, 3) === '70→70' && escalones(r, 5) === '50→50');
  assert('el que bajó de verdad, baja', escalones(r, 4) === '100→70');
  assert('queda dicho de cuánto a cuánto pasó el 100 %',
    grupo2517(r).cambioDeBase.anterior === 10000 && grupo2517(r).cambioDeBase.actual === 11000);
  const html = htmlDelResumen(renderVariacionesConceptosResults, r);
  assert('la pantalla avisa que cambió la base, con los dos importes',
    /La base de .*2517.* cambió entre los dos períodos/.test(html) && html.includes('10.000,00') && html.includes('11.000,00'));
}
{
  // Con la base redondeada al centavo y un escalón que aparece en un solo período.
  const r = conPremio([8333.33, 8333.33, 5833.33, 4166.67, 4166.67], [9166.66, 9166.66, 9166.66, 4583.34, 0]);
  assert('con importes redondeados y un escalón que ya no usa nadie, se reconoce igual',
    escalones(r, 1) === '100→100' && escalones(r, 3) === '70→100' && escalones(r, 4) === '50→50' && escalones(r, 5) === '50→0');
}
{
  // La base bajó, y en el actual hay más escalones que en el anterior.
  const r = conPremio([10000, 10000, 5000, 5000], [8000, 5600, 4000, 4000]);
  assert('sirve también si la base bajó', escalones(r, 1) === '100→100' && escalones(r, 2) === '100→70' && escalones(r, 3) === '50→50');
}
{
  const igual = conPremio([10000, 10000, 5000, 5000], [10000, 7000, 7000, 5000]);
  assert('sin cambio de base, un escalón que aparece en un solo período no confunde',
    escalones(igual, 2) === '100→70' && !grupo2517(igual).cambioDeBase && !grupo2517(igual).escalaDudosa);
  const distintos = conPremio([10000, 10000, 5000, 5000], [10000, 10000, 7000, 7000]);
  assert('importes en común y ninguna proporción: es la misma escala', escalones(distintos, 3) === '50→70');
}
for (const [caso, ant, act] of [
  ['un solo importe en cada período', [10000, 10000, 10000], [11000, 11000, 11000]],
  ['importes sin ninguna relación', [10000, 10000, 5000, 5000], [11000, 11000, 7700, 7700]],
  ['¿se duplicó la base o apareció un escalón?', [10000, 10000, 5000, 5000], [20000, 20000, 10000, 10000]],
]) {
  const r = conPremio(ant, act);
  const html = htmlDelResumen(renderVariacionesConceptosResults, r);
  assert(`no se puede saber (${caso}): no se muestra porcentaje de escalón`,
    grupo2517(r).escala === null && r.rows.every(x => x.valores['2517'].escalonAnterior === undefined)
    && !html.includes('Cómo se movieron los escalones') && !html.includes('Bajaron de escalón'));
  assert(`no se puede saber (${caso}): y se dice`, html.includes('no se puede saber si cambió la base'));
}
assert('un importe libre (uno por empleado) no es una escala ni una duda',
  (e => e.escala === null && !e.dudosa)(escalaDeLosDosPeriodos([100, 230, 370, 410], [120, 260, 390, 450])));
{
  // Una corrida guardada antes de esto no trae los campos nuevos: se dibuja sin avisos inventados.
  const vieja = structuredClone(rEscala);
  delete vieja.reaparecidos;
  const html = htmlDelResumen(renderVariacionesConceptosResults, vieja);
  assert('una corrida vieja se dibuja igual', html.includes('bajaron de escalón') && !html.includes('cambió la base') && !html.includes('undefined'));
}
{
  // Más de 10 casos: el texto manda a una solapa que existe.
  const r = conPremio(Array(12).fill(10000), [...Array(11).fill(7000), 10000]);
  const html = htmlDelResumen(renderVariacionesConceptosResults, r);
  assert('"+1 más" manda a la solapa Planilla (no hay ninguna que se llame Detalle)',
    html.includes('+1 más — en la solapa «Planilla»') && !html.includes('«Detalle»'));
}

// ── Un concepto marcado "no se liquidó" que vuelve a traer importe ───────────

{
  const igual = [fila('1', 'SANGUINETTI JAVIER', { [C2517]: '1.000,00', [C2519]: '300,00' }),
                 fila('2', 'FALCIONI JULIO CESAR', { [C2517]: '1.000,00', [C2519]: '200,00' })];
  const marcado = { '2517': C2517, '2519': null };
  const r = runConceptos(igual, igual, { columnas: { anterior: marcado, actual: marcado } });
  assert('se informa de qué lado, qué columna, cuánto y en cuántos legajos',
    r.reaparecidos.length === 2 && r.reaparecidos.every(c => c.id === '2519' && c.col === C2519 && c.total === 500 && c.legajos === 2));
  assert('se respeta lo que marcó el analista: queda sin computar', r.rows.every(x => x.valores['2519'].actual === null));
  const s = summarizeVariacionesSueldos(r);
  assert('sin ninguna variación, igual no sale en verde', s.unitsWithDiff === 0 && semaforoTierOf(s) === 'warn');
  assert('y la tarjeta lo dice', s.headline.includes('1 concepto sin comparar'));
  assert('la pantalla dice qué hacer',
    /2519.*está marcado como «no se liquidó».*"Conceptos a comparar"/.test(htmlDelResumen(renderVariacionesConceptosResults, r)));

  const enCero = igual.map(f => ({ ...f, [C2519]: '0,00' }));
  assert('si la columna viene en cero no se avisa nada',
    runConceptos(enCero, enCero, { columnas: { anterior: marcado, actual: marcado } }).reaparecidos.length === 0);
  assert('sin nada marcado tampoco', runConceptos(igual, igual).reaparecidos.length === 0);
  const vieja = structuredClone(r); delete vieja.reaparecidos;
  assert('una corrida vieja sin el dato conserva su color', semaforoTierOf(summarizeVariacionesSueldos(vieja)) === 'ok');
}
assert('si falta un archivo sale "Sin controlar", no en rojo',
  semaforoTierOf(summarizeVariacionesSueldos(runSueldos(iguales, []))) === 'unchecked');

// ── Lo que se exporta (PAN-4, CRU-11c y CRU-11d) ─────────────────────────────

{
  const r = stampTolerance(runConceptos([
    fila('1', 'SANGUINETTI JAVIER', { [C2517]: 1050.1 }), fila('2', 'FALCIONI JULIO CESAR', { [C2517]: 1500.3 }), fila('3', 'LUCCHETTI CRISTIAN', { [C2517]: 700 }),
  ], [
    fila('1', 'SANGUINETTI JAVIER', { [C2517]: 1000 }), fila('2', 'FALCIONI JULIO CESAR', { [C2517]: 1000.1 }),
  ]), 100);
  const g = r.grupos.filter(x => x.key === '2517');
  // Como el botón: se arma al dibujar y se aprieta después.
  const csv = withTolerance(100, () => keepTolerance(() => filasCsvVariaciones(r.rows, g)))();
  assert('CSV: van todos, como en la pantalla y en el Excel (C-6)', csv.map(f => f[1]).join() === '1,2,3');
  assert('CSV: «Modificación» sale con el monto de la corrida ($ 50 es N con el monto en $ 100)', csv.map(f => f[5]).join() === 'N,S,S');
  assert('CSV: la suma de la variación da la de la pantalla',
    Math.abs(csv.reduce((t, f) => t + Number(f[6].replace(/\./g, '').replace(',', '.')), 0) - r.rows.reduce((t, x) => t + (x.valores['2517'].diff ?? 0), 0)) < 0.01);
  assert('CSV: importes con coma y dos decimales, sin la cola de la cuenta',
    csv[1].slice(3).join('|') === '1.000,10|1.500,30|S|500,20|50,01');
  assert('CSV: el período sin el concepto va vacío y el porcentaje dice "s/base"', csv[2][3] === '' && csv[2][7] === 's/base');

  const { default: ExcelJS } = await import('exceljs');
  const antes = { window: globalThis.window, crear: URL.createObjectURL };
  let blob = null;
  globalThis.window = { ExcelJS };
  document.createElement = () => ({ click() {} });
  document.body = { appendChild() {}, removeChild() {} };
  URL.createObjectURL = b => { blob = b; return 'blob:x'; };
  await exportVariacionesXlsx(r, []);
  const sinFilas = blob;
  await exportVariacionesXlsx(r, r.rows);
  globalThis.window = antes.window; URL.createObjectURL = antes.crear; delete document.createElement; delete document.body;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer());
  const hoja = wb.getWorksheet('2517');   // las dos primeras filas son el logo y la línea (D-216)
  const vacio = new ExcelJS.Workbook();
  await vacio.xlsx.load(await sinFilas.arrayBuffer());
  assert('Excel: sin ningún legajo el total es 0, no una suma que se incluye a sí misma',
    vacio.getWorksheet('2517').getCell('C8').value === 0);
  assert('Excel: la columna Modificación usa el monto de la corrida',
    [8, 9, 10].map(n => hoja.getRow(n).getCell(5).value).join() === 'N,S,S');
  assert('Excel: los totales llevan el resultado guardado, además de la fórmula (C-8)',
    ['C11', 'D11', 'F11'].map(c => hoja.getCell(c).formula && hoja.getCell(c).result).join() === '2000.1,3250.4,1250.3');
  assert('Excel: los importes siguen siendo números', typeof hoja.getRow(9).getCell(6).value === 'number');

  const conPeriodo = { ...r, periodAnterior: '2026-10', quincenaAnterior: null };
  assert('toda variación dice contra qué período es (D-226)', hoja.getRow(7).getCell(7).value.startsWith('Variación % contra ')
    && /<th class="r">Variación \$ contra Octubre 2026<\/th><th class="r">Variación % contra Octubre 2026<\/th>/.test(htmlParaImprimir(conPeriodo, r.rows)), hoja.getRow(7).values);

  const pdf = htmlParaImprimir(r, r.rows);
  assert('PDF: sin razón social en el Tabulado se marca que falta, no se inventa una',
    pdf.includes('<h1>[FALTA: razón social — el Tabulado no la declara]</h1>') && !/OPmobility/.test(pdf));
  assert('PDF: con razón social va la del archivo',
    htmlParaImprimir({ ...r, empresa: 'Empresa Demo S.A.' }, r.rows).includes('<h1>Empresa Demo S.A.</h1>'));
}

// ── Un importe que no se puede leer (F-1, F-4, D-184) ───────────────────────
{
  const sano = [fila('1', 'SANGUINETTI JAVIER', { [C2517]: 100 }), fila('2', 'FALCIONI JULIO CESAR', { [C2517]: 200 })];
  const correr = (prev, act) => runConceptos(act, prev);
  const casos = {
    'una liquidación': [fila('1', 'SANGUINETTI JAVIER', { [C2517]: 'S/D' }), sano[1]],
    'una de sus dos liquidaciones': [sano[0], fila('1', 'SANGUINETTI JAVIER', { [C2517]: '#N/A' }), sano[1]],
  };
  for (const [caso, malo] of Object.entries(casos)) {
    for (const [lado, r] of [['actual', correr(sano, malo)], ['anterior', correr(malo, sano)]]) {
      const v = r.rows.find(x => x.legajo === '1').valores['2517'];
      const s = summarizeVariacionesConceptos(r);
      assert(`ilegible en ${caso}, período ${lado}: sin variación, ni −100 % ni el parcial`,
        v.diff === null && v.pct === null && v[lado] === null && v.sinLeer.join() === lado);
      assert(`…y el control queda en amarillo, con el legajo contado y dicho en el titular`,
        semaforoTierOf(s) === 'warn' && s.unitsTotal === 2 && s.unitsWithDiff === 0 && /1 sin comparar por un importe que no se puede leer/.test(s.headline));
      assert('…y la celda queda identificada', r.ilegibles.length === 1 && r.ilegibles[0].lado === lado && r.ilegibles[0].legajo === '1' && r.ilegibles[0].col === C2517);
    }
  }
  const vacio = correr(sano, [fila('1', 'SANGUINETTI JAVIER', { [C2517]: null }), sano[1]]);
  assert('la celda vacía sigue valiendo cero: es una baja del 100 %',
    vacio.rows[0].valores['2517'].diff === -100 && vacio.rows[0].valores['2517'].pct === -100 && !vacio.ilegibles
    && summarizeVariacionesConceptos(vacio).semaforoFloor === undefined);

  const r = correr(sano, casos['una liquidación']);
  const g = r.grupos.filter(x => x.key === '2517');
  const ficha = buildFichasConceptos(r.rows, g, { labelAnterior: 'Octubre', labelActual: 'Noviembre' })[0];
  assert('la ficha queda «sin comparar», sin variación y lo explica',
    ficha.estado === 'sinComparar' && ficha.variacion === null && /no se puede leer/.test(ficha.body.conclusion.title)
    && ficha.dejados.length === 0 && ficha.body.detail.rows[0].pct === '—');
  assert('el CSV dice «sin comparar» y no trae variación', filasCsvVariaciones(r.rows, g)[0].slice(3).join('|') === '100,00||sin comparar||');
  const pdf = htmlParaImprimir(r, r.rows);
  assert('el PDF no muestra el importe como 0,00 ni la caída', /sin dato/.test(pdf) && !/-100/.test(pdf) && /no incluye el empleado sin dato/.test(pdf));
  assert('el puente del Resumen deja afuera al legajo sin un período',
    summarizeVariacionesConceptos(r).resumen.bridge.steps.map(p => p.amount).join() === '200,0,200');

  const html = htmlDelResumen(renderVariacionesConceptosResults, r);
  assert('la pantalla nombra la celda y no dice que nadie varió',
    /trae un importe que no se puede leer: «S\/D» en <strong>2517/.test(html) && /de los que se pudieron comparar/.test(html));

  const suma = runSueldos([fila('1', 'SANGUINETTI JAVIER', { [C899]: 100, [C1000]: 'S/D' })],
    [fila('1', 'SANGUINETTI JAVIER', { [C899]: 100, [C1000]: 50 })]);
  assert('Sueldos: si no se lee uno de los dos conceptos, la suma tampoco se conoce', suma.rows[0].valores.total.diff === null
    && semaforoTierOf(summarizeVariacionesSueldos(suma)) === 'warn');

  const premio = (importes) => importes.map((v, i) => fila(String(i + 1), 'ERVITI WALTER', { [C2517]: v }));
  const escala = correr(premio([1000, 1000, 700, 700, 500]), premio(['S/D', 1000, 700, 700, 500]));
  const v1 = escala.rows[0].valores['2517'];
  assert('premio por escalón: lo que no se lee no es el escalón 0', v1.escalonAnterior === 100 && v1.escalonActual === null
    && escala.grupos.find(x => x.key === '2517').escala[0] === 500);
}

// ── El mismo archivo dos veces, y los que no dicen de qué período son ───────
{
  const fila = (legajo, nombre, importe) => ({ Legajo: legajo, 'Apellido y Nombre': nombre, '1000 - Sueldo Básico': importe });
  const anterior = [fila('1', 'SANGUINETTI JAVIER', 1000), fila('2', 'FALCIONI JULIO CESAR', 500)];
  const copia = anterior.map(f => ({ ...f }));
  const actual = [fila('1', 'SANGUINETTI JAVIER', 1000), fila('2', 'FALCIONI JULIO CESAR', 500), fila('3', 'ALBELLA GUSTAVO', 0)];
  const correr = (prev, act, metaPrev = {}, metaAct = {}) => runVariacionesSueldos(prev, act, {
    tab: { empleadoColumn: 'Legajo' }, variaciones: { anterior: { meta: metaPrev }, actual: { meta: metaAct } } });
  const titular = r => summarizeVariacionesSueldos(r).headline;

  const repetido = correr(anterior, copia);
  assert('el mismo archivo en los dos casilleros es un error que lo dice, no un verde',
    /exactamente los mismos datos/.test(repetido.error || '') && summarizeVariacionesSueldos(repetido).sinControlar === true);
  assert('…también si sólo uno dice el período', !!correr(anterior, copia, { period: '2026-11' }).error);
  assert('dos períodos distintos en los que no cambió nada se comparan',
    !correr(anterior, copia, { period: '2026-10' }, { period: '2026-11' }).error
    && !correr(anterior, copia, { period: '2026-11', quincena: 1 }, { period: '2026-11', quincena: 2 }).error);

  const sinPeriodo = correr(anterior, actual);
  assert('si ninguno dice de qué período es, se avisa en el titular y en los avisos, y el color no cambia',
    /los Tabulados no dicen de qué período son/.test(titular(sinPeriodo)) && /Ninguno de los dos Tabulados dice/.test(sinPeriodo.avisos[0])
    && summarizeVariacionesSueldos(sinPeriodo).status === 'success' && !summarizeVariacionesSueldos(sinPeriodo).semaforoFloor);
  const unoSolo = correr(anterior, actual, { period: '2026-10' });
  assert('…y si falta en uno, dice en cuál', /El Tabulado del período actual no dice/.test(unoSolo.avisos[0]) && /período actual no dice/.test(titular(unoSolo)));
  const dadosVuelta = correr(anterior, actual, { quincena: 2 }, { quincena: 1 });
  assert('…y si la quincena los dio vuelta, no dice que se compararon como se subieron', dadosVuelta.avisos.length === 2
    && !dadosVuelta.avisos.some(a => /en el orden en que se subieron/.test(a)), dadosVuelta.avisos.join('|'));
  const conPeriodo = correr(anterior, actual, { period: '2026-10' }, { period: '2026-11' });
  assert('con los dos períodos no dice nada', conPeriodo.avisos.length === 0 && !/no dice/.test(titular(conPeriodo)));

  // El Tabulado de Axton en .xlsx con los títulos en la primera fila: un importe perdido no cierra contra su total.
  const leerXlsx = (importe) => {
    const ws = XLSX.utils.aoa_to_sheet([['Legajo', 'Apellido y Nombre', '1000 - Sueldo Básico', null], [null, null, 'Cant', 'Imp'],
      ['1', 'SANGUINETTI JAVIER', 30, 1000], ['2', 'FALCIONI JULIO CESAR', 30, importe], ['TOTAL GENERAL', null, 60, 1500]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Hoja1');
    return parseTabuladoControl(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { empleadoColumn: 'Legajo' });
  };
  const contraTotal = (importe) => {
    const { parsedRows, parseMetadata } = leerXlsx(importe);
    return correr([fila('1', 'SANGUINETTI JAVIER', 900)], parsedRows, {}, parseMetadata).totalesQueNoCierran;
  };
  assert('en el .xlsx con Cantidad e Importe se controla el TOTAL GENERAL',
    contraTotal('S/D').length === 1 && contraTotal('S/D')[0].archivo === 1500 && contraTotal('S/D')[0].calculado === 1000);
  assert('…y si cierra no avisa', contraTotal(500).length === 0);
}

// El mes en que el cliente cambia de sistema: el Tabulado de Meta4 titula el legajo ID_EMPLEADO y el de Axton, Legajo.
{
  const meta4 = [{ ID_EMPLEADO: '1', 'APPELIDO Y NOMBRE': 'ALBELLA GUSTAVO', '1000-SUELDO': 100 }, { ID_EMPLEADO: '2', 'APPELIDO Y NOMBRE': 'URZI AGUSTIN', '1000-SUELDO': 100 }];
  const axton = [{ Legajo: '1', 'Apellido y Nombre': 'ALBELLA GUSTAVO', '1000 - Sueldo': 150 }];
  const r = runVariacionesSueldos(meta4, axton, { tab: { empleadoColumn: 'Legajo', apellidoNombreColumn: 'Apellido y Nombre' }, variaciones: {} });
  assert('compara un Tabulado de Meta4 contra uno de Axton por legajo', !r.error && r.rows.length === 2
    && r.rows[0].valores.total.anterior === 100 && r.rows[0].valores.total.actual === 150);
  assert('…y toma el nombre del de Meta4 para el que sólo está ahí', r.rows[1].nombre === 'URZI AGUSTIN');
  const conNombreEnEmpleado = meta4.map(f => ({ EMPLEADO: f['APPELIDO Y NOMBRE'], ...f }));
  const confirmado = runVariacionesSueldos(conNombreEnEmpleado, axton, { tab: { empleadoColumn: 'Legajo' }, tab_prev: { empleadoColumn: 'ID_EMPLEADO' }, variaciones: {} });
  assert('con dos columnas que pueden ser el legajo, vale la que se confirmó para ese archivo', confirmado.rows.length === 2
    && confirmado.rows[0].valores.total.anterior === 100 && confirmado.rows[0].valores.total.actual === 150);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
