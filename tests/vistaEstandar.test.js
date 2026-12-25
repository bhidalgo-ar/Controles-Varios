// vistaEstandar.test.js — Las piezas compartidas de la vista estándar de
// resultados (specs/vista-estandar-resultados.md): los cinco chips de estado, la
// ficha y el descriptor de columnas de la planilla.
//
// Se testean acá y una sola vez porque las heredan los 21 controles: si la fila
// de chips deja de decir las mismas cinco palabras, o el TOTAL de la planilla
// deja de totalizar una columna, se rompe en las 21 pantallas a la vez y no hay
// forma de que alguien lo mire control por control.
//
// Los tres módulos tocan `document` al cargarse (resultBlocks engancha el Escape
// de la planilla ampliada), así que va un stub mínimo antes del import — mismo
// patrón que otros tests del repo. Lo que se prueba acá son las funciones PURAS:
// las que arman HTML. Lo que necesita un navegador de verdad (que el rótulo de
// banda quede pegado al scrollear, que el cuerpo de la ficha se dibuje al
// abrirla) se mira en pantalla, no acá.
//
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/vistaEstandar.test.js

const { readdirSync, readFileSync } = await import('node:fs');
globalThis.document = { addEventListener() {} };

const { rubroGridHtml, enSingular } = await import('./js/ui/resultBlocks.js');
const {
  ESTADOS, estadoOptionsHtml, estadoInicial, estadoDeDiferencia, estadoDeFila, contarEstados, rankMatches, selectionSums,
} = await import('./js/ui/tableTools.js');
const { reporteColumns } = await import('./js/ui/planillaPanel.js');
const { fichaCardHtml, fichaBodyHtml } = await import('./js/ui/fichaList.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle ? `\n    ${detalle}` : ''); fail++; }
}
function assertThrows(desc, fn, fragmento) {
  try { fn(); assert(desc, false, 'no tiró ningún error'); }
  catch (e) { assert(desc, String(e.message).includes(fragmento), e.message); }
}

// ══════════════════════════════════════════════════════════════════════
// 1. Los cinco chips de estado (§3)
// ══════════════════════════════════════════════════════════════════════

assert('son cinco estados, ni uno más',
  ESTADOS.length === 5);

assert('con esas palabras y en ese orden — se leen de peor a cerrado, y "Sin comparar" va último',
  ESTADOS.map(e => e.label).join(' · ')
    === 'Todos · Con diferencia · Dentro del margen · Al centavo · Sin comparar',
  ESTADOS.map(e => e.label).join(' · '));

assert('"Sin comparar" va en ámbar: no es un grado de cierre, es el resto (D-073)',
  ESTADOS.find(e => e.value === 'sinComparar').tone === 'warn');

assert('"Al centavo" en verde y "Con diferencia" en rojo',
  ESTADOS.find(e => e.value === 'centavo').tone === 'ok'
  && ESTADOS.find(e => e.value === 'conDif').tone === 'dif');

const opciones = estadoOptionsHtml({
  counts: { conDif: 3, margen: 0, centavo: 12, sinComparar: 2 },
});

assert('los cinco estados salen siempre, aunque uno no tenga casos',
  (opciones.match(/<option /g) || []).length === 5);

assert('"Todos" suma los cuatro cuando no se lo pasan',
  opciones.includes('Todos (17)'), opciones);

assert('un estado sin casos se muestra igual, con su 0 y sin poder tocarse',
  /<option value="margen"[^>]*disabled[^>]*>Dentro del margen \(0\)<\/option>/.test(opciones), opciones);

assert('y su title dice que no hubo ninguno en esta corrida',
  /value="margen"[^>]*title="Ningún caso quedó en este estado en esta corrida/.test(opciones), opciones);

const conNoAplica = estadoOptionsHtml({
  counts: { conDif: 0, margen: 0, centavo: 5, sinComparar: 0 },
  noAplica: { margen: 'este control no cruza dos archivos' },
});
assert('cuando el estado NO APLICA al control, el title lo dice en vez de "no hubo ninguno"',
  /value="margen"[^>]*title="No aplica a este control: este control no cruza dos archivos\."/.test(conNoAplica),
  conNoAplica);

assert('cada opción declara su tono, que es de donde el chip saca el color',
  /value="sinComparar" data-tone="warn"/.test(opciones), opciones);

assert('arranca activo "Con diferencia" si hay alguno',
  estadoInicial({ conDif: 3, centavo: 10 }) === 'conDif');
assert('y "Todos" si no hay ninguno',
  estadoInicial({ conDif: 0, centavo: 10 }) === 'todos');

// En qué estado cae una diferencia — la definición del §3, en un solo lugar.
assert('`null` no es 0: sin un lado no se pudo comparar',
  estadoDeDiferencia(null, 100) === 'sinComparar');
assert('hasta un centavo es "Al centavo" (el redondeo de Meta4)',
  estadoDeDiferencia(0.01, 100) === 'centavo' && estadoDeDiferencia(0, 100) === 'centavo');
assert('arriba del centavo y hasta el monto del cliente es "Dentro del margen"',
  estadoDeDiferencia(50, 100) === 'margen' && estadoDeDiferencia(100, 100) === 'margen');
assert('arriba de ese monto es "Con diferencia", para los dos signos',
  estadoDeDiferencia(100.01, 100) === 'conDif' && estadoDeDiferencia(-250, 100) === 'conDif');

// ══════════════════════════════════════════════════════════════════════
// 2. La ficha (§4)
// ══════════════════════════════════════════════════════════════════════

const fichaOk = {
  id: '10',
  name: 'SANGUINETTI JAVIER',
  severity: 'error',
  tag: { text: 'Julio 2026' },
  badge: { text: 'La reconciliación no cierra', tone: 'error' },
  context: ['Con movimiento en el mes', '2 de 2 meses con doceava'],
  marks: [{ text: 'Doceava atípica', tone: 'info' }],
  amountLabel: 'SAC teórico',
  amount: 15291.67,
  amountTone: 'error',
  body: {
    strip: [
      { label: 'Suma de componentes', value: 200000 },
      { label: 'TOTAL en el crudo', value: 195000, invert: true },
      { label: 'Residuo', value: 5000, residuo: true },
    ],
    tables: [
      { title: 'Cómo debería ser', rows: [{ label: 'Bruto', code: '1100', value: 180000 }], foot: { label: 'TOTAL', value: 200000, tone: 'ink' } },
      { title: 'Cómo salió', rows: [{ label: 'TOTAL', code: '1100…1109', value: 195000 }], foot: { label: 'Residuo', value: 5000, tone: 'error' } },
    ],
    detail: {
      columns: [{ key: 'mes', label: 'Mes' }, { key: 'doceava', label: 'Doceava', num: true }],
      rows: [{ mes: 'Junio 2026', doceava: 8000, tone: 'pos' }, { mes: 'Julio 2026', doceava: -500, tone: 'neg' }],
      foot: { label: 'SAC teórico', value: 7500 },
    },
    conclusion: { tone: 'error', title: 'No cierra por 5.000,00', text: 'Mirá los acumuladores del legajo.' },
  },
};

const card = fichaCardHtml(fichaOk);

assert('la ficha es un <details>/<summary> nativo — funciona sin JS y lo encuentra el Ctrl+F',
  card.includes('<details class="ficha ficha--error"') && card.includes('<summary class="ficha__head">'));

assert('el avatar lleva el número de la unidad y el gradiente de su severidad',
  card.includes('ficha__avatar ficha__avatar--error') && card.includes('>10</span>'));

assert('la línea de identidad trae nombre, tag de contexto y el badge de la causa principal',
  card.includes('SANGUINETTI JAVIER') && card.includes('Julio 2026')
  && card.includes('La reconciliación no cierra'));

assert('la línea de contexto va separada por · ',
  card.includes('Con movimiento en el mes · 2 de 2 meses con doceava'));

assert('las marcas son el segundo eje y van en su propia línea, no entre los chips',
  card.includes('ficha__mark ficha__mark--info') && card.includes('Doceava atípica'));

assert('el importe va a la derecha con su rótulo y su caret',
  card.includes('ficha__amount-label') && card.includes('15.291,67') && card.includes('ficha__caret'));

assert('el CUERPO no se dibuja al pintar la lista — queda vacío hasta el primer despliegue',
  card.includes('<div class="ficha__body" data-ficha-body></div>')
  && !card.includes('Suma de componentes'));

// El número grande no siempre es plata: EE x CATEG cuenta campos que no
// coinciden. Un conteo se pasa como texto y sale tal cual; lo que no se pudo
// saber va como `null` y sale '—', nunca 0 (D-073).

assert('un control que cuenta en vez de sumar plata pone su número sin decimales',
  fichaCardHtml({ id: '10', severity: 'error', name: 'ALBELLA GUSTAVO', amount: '2' })
    .includes('>2</span>'),
  fichaCardHtml({ id: '10', severity: 'error', name: 'ALBELLA GUSTAVO', amount: '2' }));

assert('…y lo que no se pudo comparar sale "—", que no se lee como cero',
  fichaCardHtml({ id: '10', severity: 'warn', name: 'ERVITI WALTER', amount: null })
    .includes('>—</span>'));

const body = fichaBodyHtml(fichaOk.body, { id: fichaOk.id });

assert('la tira de conciliación es una cascada: la anteúltima invertida y el residuo en rojo',
  body.includes('ficha-strip__pill--invert') && body.includes('ficha-strip__pill--residuo'));

assert('las dos tablas van al lado, cada una con su pie de color',
  body.includes('ficha-tables') && body.includes('ficha-table__foot--ink')
  && body.includes('ficha-table__foot--error'));

assert('cada fila de las tablas lleva su código de concepto entre paréntesis',
  body.includes('(1100)'), body.slice(0, 400));

assert('el detalle pinta en verde lo que suma y en rojo lo que resta',
  body.includes('ficha-detail__row--pos') && body.includes('ficha-detail__row--neg'));

assert('la conclusión cierra la ficha con su caja de color',
  body.includes('ficha-conclusion--error') && body.includes('No cierra por 5.000,00'));

// Las dos partes obligatorias. Un default silencioso es un bug: una ficha a la
// que le falta la tira o la conclusión no se dibuja a medias, avisa dónde se
// programa.
assertThrows('sin tira de conciliación no se dibuja media ficha: avisa',
  () => fichaBodyHtml({ conclusion: { title: 'x' } }, { id: '10' }),
  'tira de conciliación');
assertThrows('sin conclusión tampoco — es la instrucción, no un resumen',
  () => fichaBodyHtml({ strip: [{ label: 'a', value: 1 }] }, { id: '10' }),
  'conclusión');
assertThrows('y sin cuerpo, menos',
  () => fichaBodyHtml(undefined, { id: '10' }),
  'cuerpo');

assert('las dos tablas son dos: una tercera no se dibuja',
  !fichaBodyHtml({ ...fichaOk.body, tables: [
    { title: 'Una', rows: [] }, { title: 'Dos', rows: [] }, { title: 'Tres', rows: [] },
  ] }).includes('Tres'));

assert('el detalle y las tablas son opcionales: con la tira y la conclusión alcanza',
  fichaBodyHtml({ strip: [{ label: 'Base', value: 10 }], conclusion: { title: 'Cierra' } })
    .includes('Cierra'));

// Los nombres vienen de un Excel de un tercero.
assert('todo lo que entra a la ficha se escapa',
  fichaCardHtml({ ...fichaOk, name: '<img src=x onerror=alert(1)>' })
    .includes('&lt;img src=x onerror=alert(1)&gt;'));

// ══════════════════════════════════════════════════════════════════════
// 3. La planilla: el descriptor de columnas (§5)
// ══════════════════════════════════════════════════════════════════════

const columnas = [
  { key: 'legajo', label: 'Legajo',            band: 'Identificación' },
  { key: 'nombre', label: 'Apellido y Nombre', band: 'Identificación' },
  { key: 'bruto',  label: 'Bruto',             band: 'Gravado del mes', sub: '1100', num: true },
  { key: 'sac2',   label: 'SAC 2da',           band: 'Gravado del mes', sub: '1109', num: true },
  { key: 'total',  label: 'TOTAL',             band: 'Gravado del mes', sub: '1100 + 1109', num: true, close: true },
  { key: 'jub',    label: 'Jubilación',        band: 'Retenciones',     sub: '1120', num: true },
];

const filas = [
  { legajo: '10', nombre: 'SANGUINETTI JAVIER', bruto: 1000,    sac2: null, total: 1000,    jub: 110 },
  { legajo: '11', nombre: 'ALBELLA GUSTAVO',    bruto: 2000.50, sac2: 500,  total: 2500.50, jub: 275.06 },
];

const grid = rubroGridHtml({ columns: columnas, rows: filas, unitLabel: 'legajos' });

{
  const muchas = Array.from({ length: 130000 }, (_, i) => ({ legajo: String(i), dif: 1 }));
  let ok = false;
  try { ok = rubroGridHtml({ columns: [{ key: 'legajo', label: 'Legajo' }, { key: 'dif', label: 'Δ', diff: true }], rows: muchas }).includes('TOTAL'); } catch { /* ok queda en false */ }
  assert('con más de 125.000 celdas de diferencia la planilla se dibuja igual', ok);
}

assert('la fila de bandas agrupa las columnas, y la primera es Identificación',
  /<th colspan="2"[^>]*>Identificación<\/th>/.test(grid), grid.slice(0, 300));

assert('cada banda ocupa exactamente sus columnas',
  /<th colspan="3"[^>]*>Gravado del mes<\/th>/.test(grid)
  && /<th colspan="1"[^>]*>Retenciones<\/th>/.test(grid));

assert('cada título lleva su base de cálculo abajo — es lo que hace que la planilla se explique sola',
  grid.includes('<span class="rb-col__sub">1100 + 1109</span>'));

assert('la columna que cierra la banda se marca para pintarse distinta',
  grid.includes('rb-col--close'));

assert('el divisor va en la primera columna de cada banda que no es la primera',
  (grid.match(/rb-band--next/g) || []).length >= 2);

assert('ausencia de dato es "—", nunca 0,00 (`null` no es `0`)',
  grid.includes('<td class="rb-col--num">—</td>'), grid);

assert('la fila de TOTAL totaliza TODAS las columnas de importe, no sólo las de cierre',
  grid.includes('3.000,50')     // bruto
  && grid.includes('500,00')    // sac2, con una sola fila con valor
  && grid.includes('3.500,50')  // total
  && grid.includes('385,06'),   // jubilación
  grid.slice(grid.indexOf('<tfoot>')));

assert('el TOTAL dice en qué unidad cuenta — de ahí sale "TOTAL de la selección" al filtrar',
  grid.includes('<strong>TOTAL</strong> — 2 legajos'));

// Con miles de filas, las que no entran en la primera página nacen escondidas (si no, el navegador las acomoda todas para nada).
{
  const html = rubroGridHtml({ columns: columnas, rows: filas, unitLabel: 'legajos', visibles: 1 });
  assert('las filas de más nacen escondidas y siguen estando', (html.match(/<tr style="display:none">/g) || []).length === filas.length - 1
    && html.replaceAll(' style="display:none"', '') === rubroGridHtml({ columns: columnas, rows: filas, unitLabel: 'legajos' }));
}
assert('y la pone en singular cuando queda una sola',
  rubroGridHtml({ columns: columnas, rows: [filas[0]], unitLabel: 'legajos' })
    .includes('— 1 legajo<'));

assert('la unidad la declara el control: no siempre es el legajo',
  rubroGridHtml({ columns: columnas, rows: [filas[0]], unitLabel: 'centros de costo' })
    .includes('— 1 centro de costo<'));

assert('el rótulo del TOTAL ocupa las columnas congeladas, así no pisa el primer importe',
  grid.includes('<td class="rb-total__label" colspan="2">'));

assert('…y se marca como rótulo, así el total de la selección no lo pisa con una suma',
  // Con una sola columna de identificación el rótulo no lleva `colspan`, y
  // "TOTAL — 2 legajos" tiene un número adentro: sin la marca se lo tomaba por
  // un importe (ver initSelectionTotals en js/ui/tableTools.js).
  rubroGridHtml({
    columns: [{ key: 'legajo', label: 'Legajo', band: 'Identificación' },
              { key: 'monto', label: 'Monto', band: 'Sueldo', num: true }],
    rows: [{ legajo: '10', monto: 100 }],
    stickyCols: 1,
  }).includes('<td class="rb-total__label" colspan="1">'));

assert('una columna que no se puede totalizar sale vacía, no en cero',
  rubroGridHtml({
    columns: [{ key: 'legajo', label: 'Legajo', band: 'Identificación' },
              { key: 'nombre', label: 'Nombre', band: 'Identificación' },
              { key: 'cc', label: 'Centro de costo', band: 'Contexto' }],
    rows: [{ legajo: '10', nombre: 'ERVITI WALTER', cc: 'ADM' }],
  }).includes('<td class="rb-band--next"></td>'));

assert('el control puede pintar su propia celda (un badge de diferencia, un pill)',
  rubroGridHtml({
    columns: [{ key: 'legajo', label: 'Legajo', band: 'Identificación' },
              { key: 'nombre', label: 'Nombre', band: 'Identificación' },
              { key: 'd', label: 'Δ', band: 'Control', num: true, cell: () => '<span class="rb-diffbadge">x</span>' }],
    rows: [{ legajo: '10', nombre: 'FALCIONI JULIO CESAR', d: 5 }],
  }).includes('<span class="rb-diffbadge">x</span>'));

assert('los nombres del Excel del cliente se escapan también acá',
  rubroGridHtml({
    columns: [{ key: 'legajo', label: 'Legajo', band: 'Identificación' },
              { key: 'nombre', label: 'Nombre', band: 'Identificación' }],
    rows: [{ legajo: '10', nombre: '<b>LUCCHETTI CRISTIAN</b>' }],
  }).includes('&lt;b&gt;LUCCHETTI CRISTIAN&lt;/b&gt;'));


// ══════════════════════════════════════════════════════════════════════
// 4. El estado de una fila que compara VARIAS columnas (§3)
// ══════════════════════════════════════════════════════════════════════
//
// Brutos compara dos columnas, NR dieciocho, Rendimiento seis. En qué chip cae
// esa fila lo decide el peor de sus estados, y "Sin comparar" pesa más que
// "Dentro del margen": una columna que no se pudo comparar preocupa más que una
// que cerró adentro del margen, y nunca se lee como aprobada (D-073).

assert('gana el peor: con una diferencia arriba del monto, la fila es "Con diferencia"',
  estadoDeFila([0, 5000], 100) === 'conDif');

assert('una columna que no se pudo comparar pesa más que una que cerró',
  estadoDeFila([0, null], 100) === 'sinComparar');

assert('…pero menos que una diferencia de verdad',
  estadoDeFila([null, 5000], 100) === 'conDif');

assert('todo adentro del margen del cliente es "Dentro del margen"',
  estadoDeFila([40, 0], 100) === 'margen');

assert('todo al centavo es "Al centavo"',
  estadoDeFila([0, 0.004], 100) === 'centavo');

assert('una fila que no compara nada es "Sin comparar", no "Al centavo"',
  estadoDeFila([], 100) === 'sinComparar');

assert('los cuatro estados PARTICIONAN las filas: la suma da el total',
  (() => {
    const filas = [{ d: 5000 }, { d: 40 }, { d: 0 }, { d: null }];
    const counts = contarEstados(filas, r => estadoDeFila([r.d], 100));
    return counts.todos === 4
      && counts.conDif + counts.margen + counts.centavo + counts.sinComparar === 4;
  })());

assert('un control que no compara nada deja los cuatro chips en cero y "Todos" completo',
  (() => {
    const counts = contarEstados([{}, {}, {}], () => null);
    return counts.todos === 3 && Object.keys(counts).length === 1;
  })());

// ══════════════════════════════════════════════════════════════════════
// 5. La columna de diferencia de la planilla (§5)
// ══════════════════════════════════════════════════════════════════════

const gridDif = rubroGridHtml({
  columns: [
    { key: 'legajo', label: 'Legajo', band: 'Identificación' },
    { key: 'nombre', label: 'Nombre', band: 'Identificación' },
    { key: 'rep', label: 'Reporte', sub: 'lo que informa el reporte', band: 'Sueldo', num: true },
    { key: 'tab', label: 'Tab', sub: 'la columna del Tabulado', band: 'Sueldo', num: true },
    { key: 'd', label: 'CTRL', sub: 'Tab − Reporte', band: 'Sueldo', diff: true, close: true,
      total: (rows) => rows.reduce((a, r) => a + (r.tab ?? 0), 0) - rows.reduce((a, r) => a + (r.rep ?? 0), 0) },
  ],
  rows: [
    { legajo: '10', nombre: 'SANGUINETTI JAVIER', rep: 1000, tab: 1000, d: 0 },
    { legajo: '11', nombre: 'ALBELLA GUSTAVO',    rep: 900,  tab: 1000, d: 100 },
    { legajo: '13', nombre: 'SILVA SANTIAGO',     rep: 500,  tab: null, d: null },
  ],
});

assert('una columna de diferencia se dibuja con el badge del estándar y no como un número pelado',
  gridDif.includes('rb-diffbadge--error') && gridDif.includes('+100,00'), gridDif);

assert('la diferencia que no se pudo calcular sale como "sin comparar" en ámbar, no como 0,00',
  gridDif.includes('rb-diffbadge--warn'), gridDif);

assert('la celda de diferencia lleva `rb-magcell`: de ahí salen la barra de magnitud y el KPI',
  (gridDif.match(/rb-magcell/g) || []).length >= 4, gridDif);

assert('el TOTAL de una diferencia puede no ser la suma de la columna (Σ Tab − Σ Reporte)',
  // Σ Tab = 2000 · Σ Reporte = 2400 → −400, y NO +100 (la suma de la columna).
  gridDif.slice(gridDif.indexOf('<tfoot>')).includes('-400,00'),
  gridDif.slice(gridDif.indexOf('<tfoot>')));

// ══════════════════════════════════════════════════════════════════════
// 6. La planilla sin bandas (EE x CATEG)
// ══════════════════════════════════════════════════════════════════════
//
// Un control que cruza campos de texto no tiene rubros que agrupar ni importes
// que totalizar. Sin esto salía una franja oscura vacía arriba del encabezado.

const sinBandas = rubroGridHtml({
  bands: false, totals: false,
  columns: [
    { key: 'id', label: 'Legajo' },
    { key: 'campo', label: 'Campo', sub: 'el que no coincide' },
  ],
  rows: [{ id: '10', campo: 'PUESTO' }],
});

assert('sin bandas no se dibuja la fila de bandas',
  !sinBandas.includes('rb-rubro__bands'), sinBandas);

assert('…y tampoco la fila de TOTAL, que no tendría qué totalizar',
  !sinBandas.includes('<tfoot>'), sinBandas);

assert('las columnas y su base de cálculo siguen saliendo igual',
  sinBandas.includes('<span class="rb-col__sub">el que no coincide</span>'));

// ══════════════════════════════════════════════════════════════════════
// 7. Las columnas de un control que GENERA un archivo
// ══════════════════════════════════════════════════════════════════════

const colsReporte = reporteColumns(
  [{ key: 'legajo', label: 'ID_EMPLEADO', type: 'txt' },
   { key: 'salBase', label: 'SAL_BASE', type: 'num' },
   { key: 'raro', label: 'SIN_BANDA', type: 'txt' }],
  { legajo: { band: 'Identificación', sub: 'el legajo del Tabulado' },
    salBase: { band: 'Importes del mes', sub: 'suma de todas las liquidaciones del mes' } },
);

assert('las columnas del archivo entregable conservan su clave, su rótulo y su orden',
  colsReporte.map(c => c.key).join(',') === 'legajo,salBase,raro');

assert('la banda y la base de cálculo se agregan por clave',
  colsReporte[1].band === 'Importes del mes'
  && colsReporte[1].sub === 'suma de todas las liquidaciones del mes');

assert('una columna de tipo num se totaliza; una de texto, no',
  colsReporte[1].num === true && !colsReporte[0].num);

assert('una columna sin banda declarada no rompe: queda sin banda, no en `undefined`',
  colsReporte[2].band === '');

assert('la unidad en singular, también la que no se forma sacando la última letra',
  ['legajos', 'novedades', 'cuentas contables', 'centros de costo', 'líneas del asiento'].map(enSingular).join() === 'legajo,novedad,cuenta contable,centro de costo,línea del asiento',
  ['legajos', 'novedades', 'cuentas contables', 'centros de costo', 'líneas del asiento'].map(enSingular).join());

// ══════════════════════════════════════════════════════════════════════
// El buscador y el TOTAL de la selección
// ══════════════════════════════════════════════════════════════════════
{
  const items = [...Array(140)].map((_, i) => ({ text: `${140 - i} — ERVITI WALTER` }));
  const { found, exact } = rankMatches(items, '13');
  assert('el legajo exacto va primero, aunque haya más de diez que lo contienen',
    found.length > 10 && found[0].text.startsWith('13 ') && exact === 1, found.slice(0, 3).map(f => f.text).join(' | '));
  assert('las demás quedan en el orden de la tabla: primero las que empiezan así',
    found[1].text.startsWith('139 ') && found[found.length - 1].text.startsWith('113 '));
  const nombres = rankMatches([{ text: '5 — SILVA SANTIAGO' }, { text: '51 — SILVA SANTIAGO' }], 'silva');
  assert('buscar por nombre no elige a nadie por su cuenta', nombres.found.length === 2 && nombres.exact === 0);

  const de = (textos, q) => { const r = rankMatches(textos.map(text => ({ text })), q); return [r.exact, ...r.found.map(f => f.text)].join(' | '); };
  assert('se busca sin mirar tildes ni mayúsculas',
    de(['1 — Administración', '2 — Ventas'], 'administracion') === '1 | 1 — Administración' && de(['3 — DATOLO JESUS'], 'Datóló') === '0 | 3 — DATOLO JESUS');
  assert('«7 · Banfield SA» busca el legajo de esa empresa',
    de(['7 URZI AGUSTIN — Taladro SA', '7 ERVITI WALTER — Banfield SA', '17 PALACIO RODRIGO — Banfield SA'], '7 · Banfield SA').startsWith('1 | 7 ERVITI WALTER — Banfield SA'));
  assert('un legajo escrito con ceros adelante se encuentra igual', de(['017 — SILVA', '007 — URZI'], '7') === '1 | 007 — URZI | 017 — SILVA');
  assert('con varias filas del mismo legajo, todas son exactas', de(['2 — SILVA', '2 — SILVA', '12 — URZI'], '2').startsWith('2 | 2 — SILVA | 2 — SILVA'));
}
{
  // Un legajo comparado y otro que está sólo en el reporte.
  const cols = [
    { key: 'legajo' }, { key: 'rep', num: true }, { key: 'tab', num: true },
    { key: 'dif', diff: true, total: (rs) => rs.reduce((a, r) => a + (r.tab ?? 0) - (r.rep ?? 0), 0) },
    { key: 'dif', diff: true, total: () => 999 },
  ];
  const filas = [{ rep: 100, tab: 90, dif: -10 }, { rep: 50, tab: null, dif: null }];
  // `(filas = rows) =>` tiene `length` 0 y se tomaría por un total que no mira la selección.
  const conDefault = readdirSync('js/controls').filter(f => /total: \(\w+ = /.test(readFileSync(`js/controls/${f}`, 'utf8')));
  assert('ningún control declara el total de una columna con las filas por defecto', conDefault.length === 0, conDefault);
  const de = (sel) => Object.fromEntries(selectionSums([null, 1, 2, 3, 4], cols, sel));
  const t = de(filas);
  assert('con un filtro puesto la diferencia del TOTAL es la resta de los dos totales que se ven al lado',
    t[1] === 150 && t[2] === 90 && t[3] === t[2] - t[1], JSON.stringify(t));
  assert('un total que no mira las filas no se muestra como si fuera el de la selección', t[4] === -10);
  const solo = de([filas[1]]);
  assert('sin nadie comparado en la selección no hay diferencia que mostrar, ni en cero', solo[3] === undefined && solo[2] === undefined && solo[1] === 50);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
