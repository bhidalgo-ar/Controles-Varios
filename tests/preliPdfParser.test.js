// preliPdfParser.test.js — Los totales de la preli leídos del PDF (Reporte Oxbow, COPETRO)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/preliPdfParser.test.js
//
// Datos inventados: importes inventados, nombres de la lista de Banfield de
// CLAUDE.md. Ningún PDF de cliente entra acá: el PDF que se lee con pdf.js se
// arma a mano en este mismo archivo.
//
// Lo que fija este test:
//   1. los renglones se rearman bien aunque pdf.js entregue los pedazos
//      desordenados, repetidos y con los centavos sueltos;
//   2. los totales salen de la ÚLTIMA página con los cuatro rótulos, y esa
//      página no puede tener «Legajo:» (las dos variantes: TOTAL y TOTALES);
//   3. los errores: sin hoja de totales, hoja de un legajo, netos que no
//      cierran, rótulo sin importe, rótulo repetido, PDF sin texto;
//   4. el período ("Noviembre 2026", "Noviembre 26", la quincena);
//   5. el camino entero con pdf.js sobre un PDF mínimo armado a mano, y los
//      errores de apertura y de carga de la librería;
//   6. el origen de los totales en el control: del PDF, tipeados, corregidos a
//      mano, y los avisos de período en el resultado y en el export.

globalThis.document = { addEventListener: () => {} };
globalThis.window = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

import { readFileSync } from 'node:fs';

const {
  linesFromItems, extractPreliTotals, parsePreliPeriod, readPdfPages, leerPreliPdf, ROTULOS_PRELI,
} = await import('./js/parsers/preliPdfParser.js');
const { PDFJS_VERSION, PDFJS_BASE } = await import('./js/utils/pdfjs.js');
const {
  runReporteOxbow, summarizeReporteOxbow, mappingTotalesPreli, origenTotalesDe, describirOrigen, filasExport,
} = await import('./js/controls/reporteOxbow.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { OXBOW_COLS } = await import('./js/parsers/reporteOxbowParser.js');
const pdfjsNode = () => import('./node_modules/pdfjs-dist/legacy/build/pdf.mjs');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const near = (a, b, eps = 0.001) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < eps;

// ── Fixtures: páginas inventadas, como las entrega pdf.js ────────────────────
// Importes inventados que cierran: 123.456.789,01 − 23.456.789,02 = 99.999.999,99.
const H = 123456789.01, D = 23456789.02, N = 99999999.99, C = 34567890.03;

const encabezado = (y0, periodo = 'Noviembre 2026') => [
  // Meta4 escribe el encabezado dos veces, uno encima del otro.
  { str: 'SUELDOS Y JORNALES', x: 142, y: y0 }, { str: 'COPETRO', x: 28, y: y0 },
  { str: 'SUELDOS Y JORNALES', x: 142, y: y0 }, { str: 'COPETRO', x: 28, y: y0 },
  { str: 'CONTROL DE LIQUIDACIÓN', x: 142, y: y0 - 10 },
  { str: 'Mes y Año de Liquidación:', x: 28, y: y0 - 19 }, { str: periodo, x: 142, y: y0 - 19 },
  { str: 'Mes y Año de Liquidación:', x: 28, y: y0 - 19 }, { str: periodo, x: 142, y: y0 - 19 },
];

/** La hoja de totales generales, con el desorden real: centavos sueltos y antes en la lista, rótulos pegados. */
function paginaTotales({ periodo, haberes = '123.456.789,01', descuentos = '23.456.789,02',
  contrib = '34.567.890,03', netos = '99.999.999,99', extra = [] } = {}) {
  const [hEnt, hCent] = haberes.split(',');
  return {
    items: [
      ...encabezado(818, periodo),
      { str: ',50', x: 245, y: 734 }, { str: '1.000.000', x: 203, y: 734 }, { str: '1000 Salario Base', x: 28, y: 734 },
      // Total Haberes partido en dos: los centavos llegan antes y a la derecha.
      { str: `,${hCent}`, x: 140, y: 568.4 },
      { str: 'Total Haberes:', x: 28, y: 568 },
      { str: hEnt, x: 99, y: 568 },
      { str: 'Total Imponible:', x: 170, y: 568 },
      { str: '111.111.111,11 Total Imp. Contrib:', x: 241, y: 568 },
      { str: '122.222.222,22', x: 383, y: 568 },
      { str: 'Total Descuentos:', x: 28, y: 558 },
      { str: descuentos, x: 99, y: 558 },
      // Sin espacio entre «Contribuciones:» y el importe, y con «Total Netos:» en el mismo pedazo.
      { str: `Total Contribuciones:${contrib} Total Netos:`, x: 170, y: 558 },
      { str: netos, x: 383, y: 558 },
      ...extra,
    ],
  };
}

/** Una página de empleado: también tiene los cuatro rótulos, con «Legajo:». */
function paginaEmpleado(legajo, nombre, periodo) {
  return {
    items: [
      ...encabezado(818, periodo),
      { str: `Empleado: ${nombre}`, x: 79, y: 759 }, { str: `Legajo: ${legajo}`, x: 28, y: 759 },
      { str: 'Total Haberes:', x: 28, y: 424 }, { str: '1.500.000,00', x: 99, y: 424 },
      { str: 'Total Descuentos:', x: 170, y: 424 }, { str: '300.000,00', x: 241, y: 424 },
      { str: 'Total Netos:', x: 454, y: 424 }, { str: '1.200.000,00', x: 530, y: 424 },
      { str: 'Total Contribuciones:', x: 454, y: 415 }, { str: '400.000,00', x: 383, y: 415 },
    ],
  };
}

const paginaConceptos = (periodo) => ({
  items: [...encabezado(818, periodo), { str: '1000 Salario Base', x: 28, y: 734 }, { str: '5.000,00', x: 207, y: 734 }],
});

// ── 1. Renglones ─────────────────────────────────────────────────────────────
{
  const lines = linesFromItems(paginaTotales().items);
  assert('renglones: el encabezado repetido sale una sola vez',
    lines.filter(l => l.startsWith('COPETRO')).length === 1 && lines[0] === 'COPETRO SUELDOS Y JORNALES', lines.slice(0, 3));
  assert('renglones: el período queda en su renglón',
    lines.includes('Mes y Año de Liquidación: Noviembre 2026'), lines);
  assert('renglones: los centavos sueltos se pegan al entero, en el orden visual',
    lines.some(l => l.startsWith('Total Haberes: 123.456.789,01 Total Imponible:')), lines);
  assert('renglones: un importe del detalle también se rearma', lines.includes('1000 Salario Base 1.000.000,50'), lines);
  assert('renglones: el rótulo pegado al importe queda como vino',
    lines.includes('Total Descuentos: 23.456.789,02 Total Contribuciones:34.567.890,03 Total Netos: 99.999.999,99'), lines);
  assert('renglones: sin pedazos → ningún renglón', linesFromItems([]).length === 0 && linesFromItems(null).length === 0);
}

// ── 2. Las dos variantes ─────────────────────────────────────────────────────
{
  // "TOTAL": páginas de empleado, después el detalle general y la hoja de totales al final.
  const total = [
    paginaEmpleado(1, 'SANGUINETTI JAVIER'), paginaEmpleado(2, 'ALBELLA GUSTAVO'), paginaConceptos(), paginaTotales(),
  ];
  const r = extractPreliTotals(total);
  assert('TOTAL: sin error', !r.error, r);
  assert('TOTAL: los cuatro totales generales, no los de un empleado',
    near(r.totales.haberes, H) && near(r.totales.descuentos, D) && near(r.totales.netos, N) && near(r.totales.contribuciones, C),
    r.totales);
  assert('TOTAL: salen de la última página', r.pagina === 4 && r.paginas === 4);
  assert('TOTAL: período noviembre 2026, sin avisos',
    r.periodo.mes === 11 && r.periodo.anio === 2026 && r.periodo.iso === '2026-11' && r.periodo.quincena === false
    && r.periodo.texto === 'Noviembre 2026' && r.avisos.length === 0, r.periodo);

  // "TOTALES": sólo el detalle general y la hoja de totales.
  const r2 = extractPreliTotals([paginaConceptos(), paginaTotales()]);
  assert('TOTALES: mismos totales, página 2 de 2', !r2.error && near(r2.totales.haberes, H) && r2.pagina === 2 && r2.paginas === 2, r2);

  // Una página en blanco al final no cambia nada: cuenta la última CON los cuatro rótulos.
  const r3 = extractPreliTotals([paginaConceptos(), paginaTotales(), { items: [] }]);
  assert('una página vacía al final se saltea', !r3.error && r3.pagina === 2 && r3.paginas === 3, r3);

  // Las páginas pueden venir ya como renglones.
  const r4 = extractPreliTotals([{ lines: ['Mes y Año de Liquidación: Octubre 2026',
    'Total Haberes: 1.000,00 Total Imponible: 900,00', 'Total Descuentos: 170,00 Total Contribuciones:240,50 Total Netos: 830,00'] }]);
  assert('páginas como renglones: se leen igual', !r4.error && r4.totales.contribuciones === 240.5
    && r4.totales.netos === 830 && r4.periodo.iso === '2026-10', r4);

  // Importe negativo.
  const r5 = extractPreliTotals([{ lines: ['Total Haberes: 1.000,00', 'Total Descuentos: -10,00 Total Contribuciones:0,00 Total Netos: 1.010,00'] }]);
  assert('importe negativo y cero se leen', !r5.error && r5.totales.descuentos === -10 && r5.totales.contribuciones === 0, r5);
}

// ── 3. Errores ───────────────────────────────────────────────────────────────
{
  const sinHoja = extractPreliTotals([paginaConceptos(), paginaConceptos()]);
  assert('sin hoja de totales: error con esperado y encontrado',
    /No se encontró la hoja de totales/.test(sinHoja.error) && /Total Haberes/.test(sinHoja.esperado)
    && /ningún rótulo/.test(sinHoja.encontrado), sinHoja);

  const otro = extractPreliTotals([{ lines: ['Factura B', 'Total: 1.234,56'] }]);
  assert('un PDF cualquiera: dice que no parece la preli de Meta4', /no parece la preliquidación de Meta4/.test(otro.error), otro);

  const deUnLegajo = extractPreliTotals([paginaEmpleado(7, 'ERVITI WALTER')]);
  assert('PDF de un solo empleado: error claro, sin tomar sus totales',
    /un solo empleado o no trae la hoja de totales/.test(deUnLegajo.error) && !deUnLegajo.totales, deUnLegajo);

  // TOTAL cortado: la última página con los cuatro rótulos es la de un legajo.
  const cortado = extractPreliTotals([paginaEmpleado(1, 'SILVA SANTIAGO'), paginaEmpleado(2, 'LUCCHETTI CRISTIAN'), paginaConceptos()]);
  assert('TOTAL sin la hoja final: error, no los totales del último empleado', /un solo empleado/.test(cortado.error), cortado);

  const noCierra = extractPreliTotals([paginaTotales({ netos: '99.999.999,90' })]);
  assert('netos que no cierran: error, no se usan los totales',
    /no cierran entre sí/.test(noCierra.error) && !noCierra.totales && /99\.999\.999,90/.test(noCierra.encontrado), noCierra);
  const unCentavo = extractPreliTotals([paginaTotales({ netos: '99.999.999,98' })]);
  assert('netos: un centavo de diferencia está dentro de la tolerancia', !unCentavo.error, unCentavo);

  const tres = extractPreliTotals([{ lines: ['Total Haberes: 1.000,00', 'Total Descuentos: 10,00 Total Netos: 990,00'] }]);
  assert('falta «Total Contribuciones:»: error que dice cuáles encontró',
    !!tres.error && !tres.totales && /sólo tiene «Total Haberes:»/.test(tres.encontrado) && !/Contribuciones/.test(tres.encontrado), tres);

  const sinImporte = extractPreliTotals([{ lines: ['Total Haberes: 1.000,00', 'Total Descuentos: 10,00 Total Contribuciones: Total Netos: 990,00'] }]);
  assert('rótulo sin importe: error que lo nombra', /«Total Contribuciones:» pero sin un importe/.test(sinImporte.error), sinImporte);

  const repetido = extractPreliTotals([paginaTotales({ extra: [{ str: 'Total Haberes: 5,00', x: 28, y: 100 }] })]);
  assert('rótulo repetido con dos importes: error', /aparece con importes distintos/.test(repetido.error), repetido);

  const vacio = extractPreliTotals([{ items: [] }, { items: [{ str: '   ', x: 1, y: 1 }] }]);
  assert('PDF sin texto: dice que puede ser un escaneo', /no trae texto/.test(vacio.error), vacio);
  assert('sin páginas: error', /no tiene páginas/.test(extractPreliTotals([]).error));
}

// ── 4. Período ───────────────────────────────────────────────────────────────
{
  const p26 = parsePreliPeriod(['Mes y Año de Liquidación: Noviembre 26']);
  assert('período: año de dos dígitos → 20xx', p26.iso === '2026-11' && p26.quincena === false, p26);
  const pq = parsePreliPeriod(['Mes y Año de Liquidación: 2da.Q.Septiembre 2026']);
  assert('período: la quincena se reconoce', pq.iso === '2026-09' && pq.quincena === true
    && pq.texto === '2da.Q.Septiembre 2026', pq);
  assert('período: sin encabezado → null', parsePreliPeriod(['Total Haberes: 1,00']) === null);
  assert('período: "Setiembre" también', parsePreliPeriod(['Mes y Ano de Liquidacion: Setiembre 2026']).iso === '2026-09');

  const rq = extractPreliTotals([paginaTotales({ periodo: '2da.Q.Septiembre 2026' })]);
  assert('PDF de quincena: lee los totales y avisa (no bloquea)', !rq.error && rq.periodo.quincena
    && rq.avisos.length === 1 && /quincena/.test(rq.avisos[0]), rq);
  const sinPer = extractPreliTotals([{ lines: ['Total Haberes: 1.000,00', 'Total Descuentos: 10,00 Total Contribuciones:1,00 Total Netos: 990,00'] }]);
  assert('sin período legible: lee los totales y avisa', !sinPer.error && sinPer.periodo === null
    && sinPer.avisos.length === 1 && /período/.test(sinPer.avisos[0]), sinPer);
}

// ── 5. El camino entero con pdf.js ───────────────────────────────────────────
// Un PDF mínimo escrito a mano: una página por "pagina", cada pedazo de texto en
// su (x, y) con Helvetica. Sin librerías: sólo bytes y la tabla xref.
// Con `giro`, la hoja está acostada: el texto se escribe girado y la página declara cuánto hay que rotarla.
function pdfDe(paginas, giro = 0, declarado = giro) {
  const matriz = ({ x, y }) => ({ 0: `1 0 0 1 ${x} ${y}`, 90: `0 1 -1 0 ${900 - y} ${x}`, 180: `-1 0 0 -1 ${600 - x} ${900 - y}`, 270: `0 -1 1 0 ${y} ${600 - x}` })[giro];
  const lit = (s) => `(${s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;
  const objs = [];
  const nPag = paginas.length;
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  const kids = [];
  paginas.forEach((items, i) => {
    const pageId = 4 + i * 2;
    const contId = pageId + 1;
    kids.push(`${pageId} 0 R`);
    const stream = items.map(it => `BT /F1 8 Tf ${matriz(it)} Tm ${lit(it.str)} Tj ET`).join('\n');
    objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 900 900] /Rotate ${declarado} /Resources << /Font << /F1 3 0 R >> >> /Contents ${contId} 0 R >>`;
    objs[contId] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  });
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${nPag} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = Buffer.byteLength(out, 'latin1');
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const comoFile = (buf, name) => ({
  name, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
});
// Sin los pedazos repetidos del encabezado: pdf.js los entregaría igual, y acá
// se prueba la lectura del archivo, no el rearmado (eso es la sección 1).
const sinRepetidos = (items) => items.filter((it, i, a) => a.findIndex(o => o.str === it.str && o.x === it.x && o.y === it.y) === i);

{
  const pdf = pdfDe([
    sinRepetidos(paginaEmpleado(1, 'CVITANICH DARIO').items),
    sinRepetidos(paginaEmpleado(2, 'DATOLO JESUS').items),
    sinRepetidos(paginaTotales().items),
  ]);
  const pages = await readPdfPages(new Uint8Array(pdf), await pdfjsNode());
  assert('pdf.js: lee las tres páginas con su texto', pages.length === 3 && pages[2].items.some(it => it.str === 'Total Haberes:'),
    pages.map(p => p.items.length));
  const r = await leerPreliPdf(comoFile(pdf, 'Liquidacion TOTAL 11-2026.pdf'), { loadLib: pdfjsNode });
  assert('pdf.js: los totales generales del PDF armado a mano', !r.error && near(r.totales.haberes, H)
    && near(r.totales.descuentos, D) && near(r.totales.contribuciones, C) && near(r.totales.netos, N), r);
  assert('pdf.js: página 3 de 3, noviembre 2026, con el nombre del archivo',
    r.pagina === 3 && r.paginas === 3 && r.periodo?.iso === '2026-11' && r.archivo === 'Liquidacion TOTAL 11-2026.pdf', r);

  for (const giro of [90, 180, 270]) {
    const acostado = pdfDe([sinRepetidos(paginaEmpleado(1, 'CVITANICH DARIO').items), sinRepetidos(paginaTotales().items)], giro);
    const g = await leerPreliPdf(comoFile(acostado, 'Liquidacion apaisada.pdf'), { loadLib: pdfjsNode });
    assert(`pdf.js: una hoja girada ${giro} grados da los mismos totales`, !g.error && near(g.totales.haberes, H)
      && near(g.totales.descuentos, D) && near(g.totales.contribuciones, C) && near(g.totales.netos, N), g);
  }

  const girado = await leerPreliPdf(comoFile(pdfDe([sinRepetidos(paginaTotales().items)], 0, 90), 'Liquidacion.pdf'), { loadLib: pdfjsNode });
  assert('pdf.js: con el texto derecho, un giro declarado de más no molesta', !girado.error && near(girado.totales.haberes, H), girado);

  const roto = await leerPreliPdf(comoFile(Buffer.from('esto no es un pdf'), 'preli.pdf'), { loadLib: pdfjsNode });
  assert('pdf.js: un archivo que no es PDF da error claro', /no es un PDF válido/.test(roto.error) && roto.archivo === 'preli.pdf', roto);

  const sinLib = await leerPreliPdf(comoFile(pdf, 'x.pdf'), { loadLib: () => Promise.reject(new Error('No se pudo cargar el lector de PDF. Verificá la conexión a internet.')) });
  assert('sin conexión al lector: error visible, no rompe', /conexión/.test(sinLib.error) && !sinLib.totales, sinLib);
}

// ── La librería: versión fija, perezosa, misma en package.json ───────────────
{
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert('pdf.js: versión fija 4.10.38, igual a la devDependency',
    PDFJS_VERSION === '4.10.38' && pkg.devDependencies['pdfjs-dist'] === PDFJS_VERSION);
  assert('pdf.js: sale de jsdelivr con la versión en la URL', PDFJS_BASE === 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/');
  const index = readFileSync('index.html', 'utf8');
  assert('pdf.js: no va como script fijo en index.html', !/<script[^>]+src="[^"]*pdf/i.test(index));
  const servir = readFileSync('scripts/servir-local.mjs', 'utf8');
  assert('servir-local: sirve las dos piezas de pdf.js desde node_modules',
    servir.includes('node_modules/pdfjs-dist/build/pdf.min.mjs') && servir.includes('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'));
}

// ── 6. El origen de los totales en el control ────────────────────────────────
const CAMPOS_PDF = { haberes: '123.456.789,01', retenciones: '23.456.789,02', contribuciones: '34.567.890,03' };
const ORIGEN_PDF = {
  tipo: 'pdf', archivo: 'TOTALES 11-2026.pdf', pagina: 2, paginas: 2, netos: N, avisos: [],
  periodo: { texto: 'Noviembre 2026', mes: 11, anio: 2026, iso: '2026-11', quincena: false },
  valores: { haberes: H, retenciones: D, contribuciones: C },
};
{
  const o = origenTotalesDe({ ...CAMPOS_PDF, origen: ORIGEN_PDF });
  assert('origen: los campos iguales a lo leído → del PDF', o.tipo === 'pdf' && o.archivo === 'TOTALES 11-2026.pdf' && o.pagina === 2, o);
  const editado = origenTotalesDe({ ...CAMPOS_PDF, contribuciones: '34.567.891,03', origen: ORIGEN_PDF });
  assert('origen: un total cambiado a mano → tipeado, con el PDF del que se partió',
    editado.tipo === 'tipeado' && editado.editadoDesde === 'TOTALES 11-2026.pdf', editado);
  assert('origen: sin origen → tipeado', origenTotalesDe(CAMPOS_PDF).tipo === 'tipeado' && origenTotalesDe(null).tipo === 'tipeado');
  assert('origen: el editor ya marcó tipeado → sigue tipeado',
    origenTotalesDe({ ...CAMPOS_PDF, origen: { tipo: 'tipeado', editadoDesde: 'a.pdf' } }).editadoDesde === 'a.pdf');
  assert('describir: del PDF con período y página',
    describirOrigen(o) === 'del PDF «TOTALES 11-2026.pdf» (Noviembre 2026, página 2)', describirOrigen(o));
  assert('describir: tipeados', describirOrigen({ tipo: 'tipeado', editadoDesde: null }) === 'tipeados');
  assert('describir: corregidos a mano', /se corrigieron a mano después de leer «a\.pdf»/.test(describirOrigen({ tipo: 'tipeado', editadoDesde: 'a.pdf' })));

  const cfg = CONTROL_REGISTRY.reporte_oxbow.config[0];
  const m = cfg.mappingValue({ reporteOxbowTotales: { ...CAMPOS_PDF, origen: ORIGEN_PDF } });
  assert('registry: el origen viaja a run() junto con los totales', m.haberes === H && m.origen.tipo === 'pdf', m);
}

// Un reporte Oxbow inventado que cierra exacto contra los totales del PDF de arriba.
function filasQueCierran(periodoC = '2026-11-01 P11Argentina Plant Monthly', fecha = '01/11/2026') {
  const base = (desc, party, v, legajo, nombre) => {
    const o = {
      'Celergo Payroll Name': 'Argentina Plant Monthly', 'Currency ID EDA': 'ARS', 'Payroll Pay Period': periodoC,
      'Pay Date GO_IG': fecha, LE: '58', LOB: 'CA', LOC: '1', DEPT: '10', CoGS_or_SGA: '2', 'Pay Element Description': desc,
      'Element Display': '', 'Debit Account': '', 'Credit Account': '', 'Debit Amount': v.toFixed(2), 'Credit Amount': v.toFixed(2),
      EEID: legajo, 'EE NAME': nombre, 'MONTHLY GROSS': '0.00', 'YTD GROSS': '0.00', Party: party,
    };
    return o;
  };
  // Cada total partido en dos filas (entero + centavos): con menos de 5 filas
  // el período saldría como "con muy pocas filas".
  return [
    base('Salary', 'Employer-Employee-Payment', 123456789, '1', 'URZI AGUSTIN'),
    base('Salary', 'Employer-Employee-Payment', 0.01, '2', 'CARRANZA JULIAN'),
    base('Pension Payment EE', 'Employee-Other-Deduction', 23456789, '1', 'URZI AGUSTIN'),
    base('Pension Payment EE', 'Employee-Other-Deduction', 0.02, '2', 'CARRANZA JULIAN'),
    base('Pension Payment ER', 'Employer-Other-Payment', 34567890, '1', 'URZI AGUSTIN'),
    base('Pension Payment ER', 'Employer-Other-Payment', 0.03, '2', 'CARRANZA JULIAN'),
  ];
}
const META = { headers: OXBOW_COLS, columnCount: 20, encoding: 'UTF-8', separator: ',', faltantes: [] };
const correr = (raw, period = '2026-11') => runReporteOxbow(filasQueCierran(), [], {
  oxbowTotales: mappingTotalesPreli(raw), oxbowMeta: META, oxbowFileName: 'OXBOW-11-2026.csv', period,
});
const preliWarns = (r) => r.hallazgos.filter(h => h.area === 'Preli');
{
  const r = correr({ ...CAMPOS_PDF, origen: ORIGEN_PDF });
  assert('control: con los totales del PDF cierra', !r.error && r.grupos.every(g => g.estado === 'cierra'), r.error || r.grupos);
  assert('control: el resultado dice que vinieron del PDF', r.origenTotales.tipo === 'pdf'
    && r.origenTotales.archivo === 'TOTALES 11-2026.pdf', r.origenTotales);
  assert('control: mismo período, sin avisos de la preli', preliWarns(r).length === 0, preliWarns(r));
  assert('control: verde', semaforoTierOf(summarizeReporteOxbow(r)) === 'ok', semaforoTierOf(summarizeReporteOxbow(r)));
  const fila = filasExport(r).find(f => f[0] === 'Totales de la preli');
  assert('export: una fila dice de dónde salieron los totales', fila && fila[1] === 'Del PDF'
    && fila[3] === 'Totales de la preli del PDF «TOTALES 11-2026.pdf» (Noviembre 2026, página 2)', fila);

  const otroMes = correr({ ...CAMPOS_PDF, origen: ORIGEN_PDF }, '2026-12');
  const w = preliWarns(otroMes);
  assert('control: PDF de otro mes que la corrida → advertencia (no error)',
    w.length === 1 && w[0].sev === 'warn' && /otro mes/.test(w[0].titulo) && /Noviembre 2026/.test(w[0].detalle)
    && /Diciembre 2026/.test(w[0].detalle), w);
  assert('control: con esa advertencia el semáforo va a amarillo', semaforoTierOf(summarizeReporteOxbow(otroMes)) === 'warn');

  const quincena = correr({ ...CAMPOS_PDF, origen: { ...ORIGEN_PDF,
    periodo: { texto: '2da.Q.Noviembre 2026', mes: 11, anio: 2026, iso: '2026-11', quincena: true } } });
  assert('control: PDF de quincena → advertencia', preliWarns(quincena).some(h => /quincena/.test(h.titulo) && h.sev === 'warn'));

  const sinPer = correr({ ...CAMPOS_PDF, origen: { ...ORIGEN_PDF, periodo: null } });
  assert('control: PDF sin período legible → advertencia', preliWarns(sinPer).some(h => /período del PDF/.test(h.titulo)));

  const tipeado = correr(CAMPOS_PDF);
  assert('control: tipeados → sin avisos de período y lo dice', preliWarns(tipeado).length === 0
    && tipeado.origenTotales.tipo === 'tipeado'
    && filasExport(tipeado).find(f => f[0] === 'Totales de la preli')[1] === 'Tipeados');

  const editado = correr({ ...CAMPOS_PDF, haberes: '123.456.789,00', origen: ORIGEN_PDF }, '2026-12');
  assert('control: corregidos a mano → tipeados (y sin el aviso de período del PDF)',
    editado.origenTotales.tipo === 'tipeado' && editado.origenTotales.editadoDesde === 'TOTALES 11-2026.pdf'
    && preliWarns(editado).length === 0, editado.origenTotales);
}

// Las etiquetas de los rótulos, como las imprime Meta4.
assert('rótulos: los cuatro, en orden', ROTULOS_PRELI.map(r => r.label).join('|')
  === 'Total Haberes:|Total Descuentos:|Total Netos:|Total Contribuciones:');

console.log(`\n${ok} ok, ${fail} fail`);
if (fail > 0) process.exit(1);
