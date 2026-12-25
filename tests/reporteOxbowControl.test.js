// reporteOxbowControl.test.js — Reporte Oxbow — Controlar (COPETRO)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/reporteOxbowControl.test.js
//
// Datos inventados: legajos '1' a '12', nombres de la lista de Banfield de
// CLAUDE.md, importes inventados. Ningún archivo de cliente entra acá.
//
// Lo que fija este test:
//   1. la entrada del registry y la ficha del tipo de archivo (acepta .csv);
//   2. todo cierra → verde; la diferencia del ART fijo al centavo → amarillo y
//      "explicada"; una diferencia que se aparta del ART en más de $ 1,00 → rojo
//      (hasta $ 1,00 de margen se explica, como cada grupo);
//   3. Fiscal Credit y OSDE Plan Difference se apartan del cierre;
//   4. el CSV con cada fila entre comillas y con `;` se lee igual;
//   5. un Party desconocido es error; sin «Debit Amount»/«Party» corta claro;
//   6. los totales tipeados en los dos formatos, y el gate del Paso 2.

globalThis.document = { addEventListener: () => {} };
globalThis.window = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const {
  runReporteOxbow, summarizeReporteOxbow, parseImportePreli, motivosReporteOxbow, totalesPreliDe,
  OXBOW_TOLERANCE, ART_DESCRIPCION, ART_MIN_REPETICIONES, detectarArtFijo, explicarConArtFijo,
} = await import('./js/controls/reporteOxbow.js');
const { parseReporteOxbow, detectHeadersReporteOxbow, OXBOW_COLS } = await import('./js/parsers/reporteOxbowParser.js');
const { FILE_TYPES, isAcceptedFile, extensionsFor, fileFormatFor } = await import('./js/ui/fileTypes.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const near = (a, b, eps = 1e-6) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < eps;

// ── Fixture: un reporte Oxbow inventado ──────────────────────────────────────
// Dos períodos: la mensual (12 legajos) y la quincena (los 6 primeros). Cada
// legajo lleva sueldo, dos retenciones, una contribución, el ART fijo (1.850,00
// para todos) y el crédito fiscal; el legajo 1 además una diferencia de OSDE.

const JUGADORES = [
  'SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'FALCIONI JULIO CESAR', 'SILVA SANTIAGO', 'LUCCHETTI CRISTIAN',
  'ERVITI WALTER', 'RODRIGUEZ JAMES', 'PALACIO RODRIGO', 'CVITANICH DARIO', 'DATOLO JESUS', 'URZI AGUSTIN',
  'CARRANZA JULIAN',
];
const ART = 1850;
const P_MENSUAL = { c: '2026-11-01 P11Argentina Plant Monthly', d: '01/11/2026', a: 'Argentina Plant Monthly' };
const P_QUINCENA = { c: '2026-11-13 P11Argentina Plant Semi Monthly', d: '13/11/2026', a: 'Argentina Plant Semi Monthly' };

function fila(per, legajo, desc, party, importe, extra = {}) {
  const v = importe.toFixed(2);
  const base = {
    'Celergo Payroll Name': per.a, 'Currency ID EDA': 'ARS', 'Payroll Pay Period': per.c, 'Pay Date GO_IG': per.d,
    LE: '58', LOB: 'CA', LOC: '1', DEPT: '10', CoGS_or_SGA: '2', 'Pay Element Description': desc,
    'Element Display': '', 'Debit Account': '', 'Credit Account': '', 'Debit Amount': v, 'Credit Amount': v,
    EEID: String(legajo), 'EE NAME': JUGADORES[legajo - 1], 'MONTHLY GROSS': '0.00', 'YTD GROSS': '0.00', Party: party,
    ...extra,
  };
  return OXBOW_COLS.map(c => base[c]);
}

function filasBase() {
  const out = [];
  for (let i = 1; i <= 12; i++) {
    out.push(fila(P_MENSUAL, i, 'Salary', 'Employer-Employee-Payment', 1000 * i + 0.5));
    out.push(fila(P_MENSUAL, i, 'Pension Payment EE', 'Employee-Other-Deduction', 110 * i));
    out.push(fila(P_MENSUAL, i, 'Union Fee', 'Employee-Employer-Deduction', 20.25));
    out.push(fila(P_MENSUAL, i, 'Pension Payment ER', 'Employer-Other-Payment', 200 * i + 0.1));
    out.push(fila(P_MENSUAL, i, ART_DESCRIPCION, 'Employer-Other-Payment', ART));
    out.push(fila(P_MENSUAL, i, 'Fiscal Credit', 'Employer-Other-Payment', 300));
  }
  out.push(fila(P_MENSUAL, 1, 'OSDE Plan Difference', 'Employer-Other-Payment', 75.5));
  for (let i = 1; i <= 6; i++) {
    out.push(fila(P_QUINCENA, i, 'Salary', 'Employer-Employee-Payment', 500));
    out.push(fila(P_QUINCENA, i, 'ANSES Contribution', 'Employer-Other-Payment', 50));
    out.push(fila(P_QUINCENA, i, ART_DESCRIPCION, 'Employer-Other-Payment', ART));
  }
  return out;
}

// Lo que el reporte suma por grupo, calculado a mano desde el fixture.
const SUMA_HABERES = Array.from({ length: 12 }, (_, k) => 1000 * (k + 1) + 0.5).reduce((a, b) => a + b, 0) + 6 * 500;
const SUMA_RETENCIONES = Array.from({ length: 12 }, (_, k) => 110 * (k + 1)).reduce((a, b) => a + b, 0) + 12 * 20.25;
const SUMA_CONTRIB = Array.from({ length: 12 }, (_, k) => 200 * (k + 1) + 0.1).reduce((a, b) => a + b, 0)
  + 12 * ART + 6 * 50 + 6 * ART;
const ART_MENSUAL = 12 * ART;       // 22.200,00
const ART_QUINCENA = 6 * ART;       // 11.100,00

const csvLinea = (campos, sep) => campos.map(v => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(sep);
function csvDe(filas, { sep = ',', envuelto = false, header = OXBOW_COLS } = {}) {
  const lineas = [header, ...filas].map(f => csvLinea(f, sep));
  const out = envuelto ? lineas.map(l => `"${l.replace(/"/g, '""')}"`) : lineas;
  return out.join('\r\n') + '\r\n';
}
const bufferDe = (texto) => new TextEncoder().encode(texto).buffer;
const leer = (texto) => parseReporteOxbow(bufferDe(texto));

function correr(texto, totales, extra = {}) {
  const { parsedRows, parseMetadata } = leer(texto);
  return runReporteOxbow(parsedRows, [], {
    oxbowTotales: totalesPreliDe(totales), oxbowMeta: parseMetadata, oxbowFileName: 'OXBOW-11-2026.csv',
    period: '2026-11', ...extra,
  });
}
const totalesExactos = () => ({
  haberes: SUMA_HABERES.toFixed(2), retenciones: SUMA_RETENCIONES.toFixed(2), contribuciones: SUMA_CONTRIB.toFixed(2),
});
const titulos = (r) => r.hallazgos.map(h => h.titulo);
const grupo = (r, id) => r.grupos.find(g => g.id === id);

// ── 1. Registry y ficha ──────────────────────────────────────────────────────
{
  const e = CONTROL_REGISTRY.reporte_oxbow;
  assert('registry: existe reporte_oxbow', !!e);
  assert('registry: label y grupo propio', e.label === 'Reporte Oxbow — Controlar'
    && e.group?.id === 'reporte_oxbow' && e.group.primary === true);
  assert('registry: sólo para COPETRO', e.scope === 'cliente' && e.scopeMeta.clients.join() === 'COPETRO');
  assert('registry: no pide el Tabulado', e.tabRequired === false);
  assert('registry: el primer archivo es el CSV del reporte', e.additionalFiles[0].key === 'oxbow'
    && e.additionalFiles[0].fileType === 'reporte_oxbow_file' && e.additionalFiles.length === 1);
  assert('registry: tolerancia propia de $ 1,00, con nota', e.ownTolerance.from() === 1 && OXBOW_TOLERANCE === 1
    && e.ownTolerance.note.length > 10);
  const cfg = e.config[0];
  assert('registry: los totales de la preli son perRun, con editor, y viajan como oxbowTotales',
    cfg.perRun === true && typeof cfg.editor === 'function' && cfg.mappingKey === 'oxbowTotales');
  assert('registry: el default es una copia nueva', cfg.default() !== cfg.default()
    && JSON.stringify(cfg.default()) === '{"haberes":"","retenciones":"","contribuciones":""}');
  assert('registry: lo que viaja a run() ya está leído',
    JSON.stringify(cfg.mappingValue({ reporteOxbowTotales: { haberes: '1.000,50', retenciones: '', contribuciones: '2' } }))
      === '{"haberes":1000.5,"retenciones":null,"contribuciones":2,"origen":{"tipo":"tipeado","editadoDesde":null}}');
  assert('registry: sin los tres totales frena (blockers)', e.blockers({ reporteOxbowTotales: cfg.default() }).length === 1);
  assert('registry: help con what y how', typeof e.help.what === 'string' && e.help.how.length >= 3);

  const ft = FILE_TYPES.reporte_oxbow_file;
  assert('ficha: existe y acepta sólo .csv', !!ft && extensionsFor('reporte_oxbow_file').join() === '.csv');
  assert('ficha: un .csv entra, un .xlsx no', isAcceptedFile('reporte_oxbow_file', { name: '09-2026 - OXBOW.CSV' })
    && !isAcceptedFile('reporte_oxbow_file', { name: 'oxbow.xlsx' }));
  assert('ficha: los demás tipos siguen siendo Excel', isAcceptedFile('nr_file', { name: 'NR.xlsx' })
    && !isAcceptedFile('nr_file', { name: 'NR.csv' }) && fileFormatFor('nr_file').noun === 'un Excel (.xlsx)');
  assert('ficha: el texto del formato dice .csv', fileFormatFor('reporte_oxbow_file').noun === 'un archivo .csv'
    && fileFormatFor('reporte_oxbow_file').accept === '.csv');
  assert('ficha: pasa por la vista previa (no es formato fijo) y no tiene columnas que mapear',
    ft.fixedFormat !== true && ft.fields.length === 0 && ft.autoDetect === null);
}

// ── 2. Todo cierra → verde ───────────────────────────────────────────────────
{
  const r = correr(csvDe(filasBase()), totalesExactos());
  assert('todo cierra: sin error', !r.error, r.error);
  assert('todo cierra: los tres grupos cierran', r.grupos.every(g => g.estado === 'cierra'), r.grupos);
  assert('todo cierra: reporte de cada grupo = suma a mano',
    near(grupo(r, 'haberes').reporte, SUMA_HABERES) && near(grupo(r, 'retenciones').reporte, SUMA_RETENCIONES)
    && near(grupo(r, 'contribuciones').reporte, SUMA_CONTRIB));
  assert('todo cierra: ningún error ni advertencia', r.hallazgos.every(h => h.sev === 'info'), titulos(r));
  const s = summarizeReporteOxbow(r);
  assert('todo cierra: status success, unidad grupo, 0 de 3', s.status === 'success' && s.unit === 'grupo'
    && s.unitsTotal === 3 && s.unitsWithDiff === 0);
  assert('todo cierra: semáforo verde', semaforoTierOf(s) === 'ok', semaforoTierOf(s));
  assert('todo cierra: publica summary.resumen en la unidad grupo', s.resumen?.unit === 'grupo' && s.resumen.bridge?.steps.length >= 5);
  assert('todo cierra: el ART fijo se reconoce igual (1.850,00 en 18 filas, dos períodos)',
    r.artFijo.identificado && r.artFijo.importe === ART && r.artFijo.filas === 18 && r.artFijo.porPeriodo.length === 2);
}

// ── 3. Diferencia = ART fijo de la mensual, al centavo → amarillo ────────────
{
  const t = totalesExactos();
  t.contribuciones = (SUMA_CONTRIB - ART_MENSUAL).toFixed(2);
  const r = correr(csvDe(filasBase()), t);
  const c = grupo(r, 'contribuciones');
  assert('ART: Contribuciones queda "explicada"', c.estado === 'explicada', c);
  assert('ART: explica con la mensual, 12 filas de 1.850,00 = 22.200,00',
    c.explicacion?.periodos.join() === P_MENSUAL.c && c.explicacion.filas === 12
    && c.explicacion.importe === ART && near(c.explicacion.total, ART_MENSUAL), c.explicacion);
  assert('ART: haberes y retenciones cierran', grupo(r, 'haberes').estado === 'cierra' && grupo(r, 'retenciones').estado === 'cierra');
  assert('ART: sale como advertencia, no como error',
    r.hallazgos.some(h => h.sev === 'warn' && h.titulo === 'La diferencia de Contribuciones es el ART fijo')
    && !r.hallazgos.some(h => h.sev === 'error'), titulos(r));
  assert('ART: el total queda explicado, sin diferencia sin explicar',
    r.total.estado === 'explicada' && near(r.total.sinExplicar, 0, 0.005));
  const s = summarizeReporteOxbow(r);
  assert('ART: 0 grupos sin cerrar, semáforo amarillo', s.unitsWithDiff === 0 && semaforoTierOf(s) === 'warn', s);

  // Las dos nóminas juntas también son "períodos completos".
  const t2 = totalesExactos();
  t2.contribuciones = (SUMA_CONTRIB - ART_MENSUAL - ART_QUINCENA).toFixed(2);
  const r2 = correr(csvDe(filasBase()), t2);
  assert('ART: también explica con dos períodos completos',
    grupo(r2, 'contribuciones').estado === 'explicada' && grupo(r2, 'contribuciones').explicacion.periodos.length === 2);
}

// ── 4. Se aparta del ART en más de $ 1,00 → rojo; con menos, se explica ─────────────────────
{
  const t = totalesExactos();
  t.contribuciones = (SUMA_CONTRIB - ART_MENSUAL - 1.5).toFixed(2);
  const r = correr(csvDe(filasBase()), t);
  assert('ART + $ 1,50: Contribuciones no cierra', grupo(r, 'contribuciones').estado === 'no_cierra', grupo(r, 'contribuciones'));
  assert('ART + $ 1,50: error "La apertura por grupo no cierra" que dice que no coincide con el ART',
    r.hallazgos.some(h => h.sev === 'error' && h.titulo === 'La apertura por grupo no cierra'
      && /no coincide \(con hasta \$ 1,00 de margen\) con el ART fijo/.test(h.detalle)));
  const s = summarizeReporteOxbow(r);
  assert('ART + $ 1,50: 1 grupo sin cerrar, semáforo rojo', s.unitsWithDiff === 1 && semaforoTierOf(s) === 'error');

  const t2 = totalesExactos();
  t2.contribuciones = (SUMA_CONTRIB - ART_MENSUAL - 0.9).toFixed(2);
  const r2 = correr(csvDe(filasBase()), t2);
  assert('ART + $ 0,90: dentro del margen de $ 1,00, se da por explicada', grupo(r2, 'contribuciones').estado === 'explicada');
}

// ── 4b. Dentro de la tolerancia ($ 1,00) cierra; un grupo mal → rojo ─────────
{
  const t = totalesExactos();
  t.haberes = (SUMA_HABERES - 0.9).toFixed(2);
  const r = correr(csvDe(filasBase()), t);
  assert('tolerancia: $ 0,90 de diferencia cierra', grupo(r, 'haberes').estado === 'cierra');
  const t2 = totalesExactos();
  t2.haberes = (SUMA_HABERES - 500).toFixed(2);
  const r2 = correr(csvDe(filasBase()), t2);
  assert('tolerancia: $ 500 de diferencia en haberes no cierra (y no se explica con ART)',
    grupo(r2, 'haberes').estado === 'no_cierra' && grupo(r2, 'haberes').explicacion === null);
  assert('el total tampoco cierra y lo dice', titulos(r2).includes('El total del reporte no cierra contra la preliquidación'));
}

// ── 5. Fiscal Credit / OSDE se apartan ───────────────────────────────────────
{
  const r = correr(csvDe(filasBase()), totalesExactos());
  const fc = r.fueraDePreli.find(x => x.concepto === 'Fiscal Credit');
  const osde = r.fueraDePreli.find(x => x.concepto === 'OSDE Plan Difference');
  assert('apartados: Fiscal Credit 12 filas, 3.600,00', fc && fc.filas === 12 && near(fc.importe, 3600));
  assert('apartados: OSDE Plan Difference 1 fila, 75,50', osde && osde.filas === 1 && near(osde.importe, 75.5));
  assert('apartados: no entran en Contribuciones (por eso cierra con la suma sin ellos)',
    grupo(r, 'contribuciones').estado === 'cierra' && near(r.totalFuera, 3675.5));
  assert('apartados: se informa como hallazgo informativo',
    r.hallazgos.some(h => h.sev === 'info' && h.titulo === 'OSDE y crédito fiscal se apartaron del cierre'));
}

// ── 6. CSV con filas entre comillas y con `;` ───────────────────────────────
{
  const texto = csvDe(filasBase(), { sep: ';', envuelto: true });
  const { parsedRows, parseMetadata } = leer(texto);
  assert('envuelto + ;: se desenvuelve y detecta el separador',
    parseMetadata.envuelto === true && parseMetadata.separator === ';' && parseMetadata.columnCount === 20);
  assert('envuelto + ;: lee todas las filas', parsedRows.length === filasBase().length && parseMetadata.totalRows === parsedRows.length);
  assert('envuelto + ;: los importes y legajos quedan como texto', parsedRows[0]['Debit Amount'] === '1000.50' && parsedRows[0].EEID === '1');
  const r = correr(texto, totalesExactos());
  assert('envuelto + ;: cierra igual que el plano', r.grupos.every(g => g.estado === 'cierra'));
  assert('envuelto + ;: avisa (informativo) que venía entre comillas',
    r.hallazgos.some(h => h.sev === 'info' && h.titulo === 'El archivo trae cada fila entre comillas'));
  const prev = detectHeadersReporteOxbow(bufferDe(texto));
  assert('vista previa: 20 encabezados y 3 filas', prev.headers.length === 20 && prev.preview.length === 3);

  const plano = leer(csvDe(filasBase()));
  assert('plano: no se marca como envuelto, separador «,», UTF-8', plano.parseMetadata.envuelto === false
    && plano.parseMetadata.separator === ',' && plano.parseMetadata.encoding === 'UTF-8');
  assert('el número de fila es el del archivo (encabezado = 1)', plano.parsedRows[0]._fila === 2);
}

// ── El formato con el que sale: separador, coma decimal, orden y filas sin legajo ─
{
  const conComa = (miles) => filasBase().map(f => f.map((v, i) => (OXBOW_COLS[i] === 'Debit Amount' || OXBOW_COLS[i] === 'Credit Amount'
    ? Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, useGrouping: miles }) : v)));
  for (const miles of [false, true]) {
    const r = correr(csvDe(conComa(miles), { sep: ';' }), totalesExactos());
    const h = r.hallazgos.find(x => x.titulo === 'Los importes no vienen con punto decimal');
    assert(`Excel en castellano${miles ? ' con miles' : ''}: cierra igual, pero no sale en verde`,
      r.grupos.every(g => g.estado === 'cierra') && semaforoTierOf(summarizeReporteOxbow(r)) === 'warn');
    assert(`Excel en castellano${miles ? ' con miles' : ''}: avisa la coma decimal con todas las filas`,
      h && h.sev === 'warn' && h.n === filasBase().length && h.datos[0][1] === 'Debit Amount', h);
    assert(`Excel en castellano${miles ? ' con miles' : ''}: avisa el punto y coma`,
      r.hallazgos.some(x => x.sev === 'warn' && x.titulo === 'El archivo viene separado por punto y coma'));
  }
  const plano = correr(csvDe(filasBase()), totalesExactos());
  assert('formato de Oxbow: ninguno de estos avisos aparece',
    !titulos(plano).some(t => /punto decimal|punto y coma|orden del layout|sin legajo/.test(t)), titulos(plano));

  const orden = [...OXBOW_COLS];
  const a = orden.indexOf('LOC'), b = orden.indexOf('DEPT');
  [orden[a], orden[b]] = [orden[b], orden[a]];
  const r2 = correr(csvDe(filasBase().map(f => orden.map(c => f[OXBOW_COLS.indexOf(c)])), { header: orden }), totalesExactos());
  const h2 = r2.hallazgos.find(x => x.titulo === 'Las columnas no están en el orden del layout');
  assert('columnas cambiadas de lugar: error que nombra las dos', h2 && h2.sev === 'error'
    && JSON.stringify(h2.datos) === '[[7,"LOC","DEPT"],[8,"DEPT","LOC"]]', h2);
  assert('columnas cambiadas de lugar: rojo', semaforoTierOf(summarizeReporteOxbow(r2)) === 'error');

  const sin = filasBase();
  sin[0][OXBOW_COLS.indexOf('EEID')] = '';
  const r3 = correr(csvDe(sin), totalesExactos());
  const h3 = r3.hallazgos.find(x => x.titulo === 'Hay filas sin legajo');
  assert('fila sin legajo: error con la fila', h3 && h3.sev === 'error' && h3.n === 1 && h3.datos[0][0] === 2, h3);
}

// ── 7. Party desconocido ─────────────────────────────────────────────────────
{
  const filas = filasBase();
  filas.push(fila(P_MENSUAL, 2, 'Bonus', 'Employer-Unknown-Payment', 999));
  const r = correr(csvDe(filas), totalesExactos());
  const h = r.hallazgos.find(x => x.titulo === 'Hay valores de Party desconocidos');
  assert('Party desconocido: error con el valor y la cantidad de filas',
    h && h.sev === 'error' && h.n === 1 && /Employer-Unknown-Payment/.test(h.detalle), h);
  assert('Party desconocido: la fila no entra en ningún grupo', r.grupos.every(g => g.estado === 'cierra'));
  assert('Party desconocido: semáforo rojo', semaforoTierOf(summarizeReporteOxbow(r)) === 'error');
}

// ── 7b. Debit Amount ilegible: no suma 0 en silencio ────────────────────────
{
  const filas = filasBase();
  filas.push(fila(P_MENSUAL, 3, 'Bonus', 'Employer-Employee-Payment', 0, { 'Debit Amount': '#N/A', 'Credit Amount': '#N/A' }));
  const r = correr(csvDe(filas), totalesExactos());
  const h = r.hallazgos.find(x => x.titulo === 'Debit Amount que no es un importe');
  assert('Debit ilegible: error con la fila y el valor', h && h.sev === 'error' && h.n === 1 && h.datos?.[0]?.[1] === '#N/A', h);
  assert('Debit ilegible: semáforo rojo', semaforoTierOf(summarizeReporteOxbow(r)) === 'error');
}

// ── 8. Sin «Debit Amount» / «Party», sin totales, sin filas ─────────────────
{
  const sinParty = OXBOW_COLS.filter(c => c !== 'Party');
  const filas = filasBase().map(f => f.slice(0, 19));
  let msg = null;
  try { leer(csvDe(filas, { header: sinParty })); } catch (e) { msg = e.message; }
  assert('sin Party: el parser corta con un error que lo dice', msg && /«Debit Amount» y «Party»/.test(msg), msg);

  let msg2 = null;
  try { leer(csvDe(filasBase(), { header: ['Payroll', ...OXBOW_COLS.slice(1)] })); } catch (e) { msg2 = e.message; }
  assert('otra primera columna: "no parece el reporte Oxbow"', msg2 && /no parece el reporte Oxbow/.test(msg2), msg2);

  const { parsedRows } = leer(csvDe(filasBase()));
  const recortadas = parsedRows.map(({ Party, ...resto }) => resto);
  const r = runReporteOxbow(recortadas, [], { oxbowTotales: totalesPreliDe(totalesExactos()) });
  assert('sin Party: run() devuelve { error } claro', /«Debit Amount» y «Party»/.test(r.error || ''), r.error);

  const r2 = runReporteOxbow(parsedRows, [], { oxbowTotales: totalesPreliDe({ haberes: '1', retenciones: '', contribuciones: 'x' }) });
  assert('sin totales: run() devuelve { error } que nombra los que faltan',
    /Total retenciones \/ descuentos, Total contribuciones/.test(r2.error || ''), r2.error);
  assert('con error: queda «Sin controlar», ni verde ni rojo', summarizeReporteOxbow(r2).status === 'error'
    && semaforoTierOf(summarizeReporteOxbow(r2)) === 'unchecked');
  assert('sin filas: { error }', !!runReporteOxbow([], [], { oxbowTotales: totalesPreliDe(totalesExactos()) }).error);
}

// ── 9. Totales tipeados en los dos formatos ─────────────────────────────────
{
  assert('preli: "601.742.853,75"', parseImportePreli('601.742.853,75') === 601742853.75);
  assert('preli: "601742853.75"', parseImportePreli('601742853.75') === 601742853.75);
  assert('preli: con espacios y $', parseImportePreli(' $ 1.234,5 ') === 1234.5);
  assert('preli: "601.742.853" (sólo miles) no se lee como 601,742', parseImportePreli('601.742.853') === 601742853);
  assert('preli: "601,742,853.75"', parseImportePreli('601,742,853.75') === 601742853.75);
  assert('preli: vacío → null (no 0)', parseImportePreli('') === null && parseImportePreli(null) === null);
  assert('preli: texto → null', parseImportePreli('abc') === null && parseImportePreli('12a') === null);
  assert('preli: un 0 tipeado es un dato', parseImportePreli('0') === 0);
  assert('gate: completos no frena', motivosReporteOxbow({ haberes: '1', retenciones: '2,5', contribuciones: '3.5' }).length === 0);
  const m = motivosReporteOxbow({ haberes: '1', retenciones: 'x', contribuciones: '' });
  assert('gate: dice cuántos faltan y cuáles', m.length === 1 && m[0].count === 2 && m[0].kind === 'dato'
    && /Total retenciones/.test(m[0].detail) && /Total contribuciones/.test(m[0].detail), m);
}

// ── 10. Algunos chequeos de formato ─────────────────────────────────────────
{
  // ANSI: un concepto con «ó» guardado en Windows-1252.
  const filas = filasBase();
  filas.push(fila(P_MENSUAL, 3, 'Bonificación', 'Employer-Employee-Payment', 0));
  const ansi = Uint8Array.from(csvDe(filas), ch => ch.charCodeAt(0) & 0xff).buffer;
  const { parsedRows, parseMetadata } = parseReporteOxbow(ansi);
  assert('ANSI: se detecta y el concepto se lee bien', parseMetadata.encoding === 'ANSI'
    && parsedRows.some(f => f['Pay Element Description'] === 'Bonificación'));
  const r = runReporteOxbow(parsedRows, [], { oxbowTotales: totalesPreliDe(totalesExactos()), oxbowMeta: parseMetadata });
  assert('ANSI: error "no está en UTF-8"', r.hallazgos.some(h => h.sev === 'error' && h.titulo === 'El archivo no está en UTF-8'));

  // Fecha como serial de Excel, período en dd/mm/aaaa, Debit ≠ Credit, código sin nombre.
  const raras = filasBase();
  raras.push(fila(P_MENSUAL, 4, 'Meal Allowance', 'Employer-Employee-Payment', 0, { 'Pay Date GO_IG': '46327' }));
  raras.push(fila({ c: '01/11/2026 P11Argentina Plant Monthly', d: '01/11/2026', a: 'Argentina Plant Monthly' },
    5, 'Overtime', 'Employer-Employee-Payment', 0));
  raras.push(fila(P_MENSUAL, 6, 'Transport', 'Employer-Employee-Payment', 0, { 'Credit Amount': '10.00' }));
  raras.push(fila(P_MENSUAL, 7, '6050 ART FIJO', 'Employer-Employee-Payment', 0));
  const r2 = correr(csvDe(raras), totalesExactos());
  const t = titulos(r2);
  assert('serial de Excel → error', t.includes('Las fechas salieron como número de Excel'));
  // 46327 es el 01/11/2026: coincide con el período. 46296 es el 01/10/2026.
  const noCoincide = res => res.hallazgos.find(h => h.titulo === 'La fecha no coincide con el período');
  assert('el número de Excel que es la fecha del período no se marca como distinto', !noCoincide(r2));
  const otroMes = filasBase();
  otroMes.push(fila(P_MENSUAL, 4, 'Meal Allowance', 'Employer-Employee-Payment', 0, { 'Pay Date GO_IG': '46296' }));
  const r3 = correr(csvDe(otroMes), totalesExactos());
  assert('el número de Excel de otra fecha avisa las dos cosas: el formato y que no coincide',
    titulos(r3).includes('Las fechas salieron como número de Excel') && noCoincide(r3)?.n === 1
    && noCoincide(r3).datos[0].slice(2).join() === '01/10/2026,01/11/2026', noCoincide(r3));
  assert('período en dd/mm/aaaa → advertencia', r2.hallazgos.some(h => h.sev === 'warn' && h.titulo === 'La fecha de la columna C viene en dd/mm/aaaa'));
  assert('Debit ≠ Credit → error con la fila', r2.hallazgos.some(h => h.titulo === 'Debit Amount distinto de Credit Amount' && h.n === 1));
  assert('concepto con el código adelante → advertencia', t.includes('Conceptos sin nombre en inglés'));
}

// ── 11. El ART fijo: cuándo no se reconoce ──────────────────────────────────
{
  const pocas = Array.from({ length: ART_MIN_REPETICIONES - 1 }, (_, k) => ({
    Party: 'Employer-Other-Payment', 'Pay Element Description': ART_DESCRIPCION, 'Debit Amount': '1850.00',
    'Payroll Pay Period': P_MENSUAL.c, EEID: String(k + 1),
  }));
  const a = detectarArtFijo(pocas);
  assert(`ART: con menos de ${ART_MIN_REPETICIONES} repeticiones no hay ART fijo`, a.identificado === false && /al menos/.test(a.motivo));
  assert('ART: sin ART fijo no se explica nada', explicarConArtFijo(16650, a) === null);
  const diez = (importe) => Array.from({ length: 10 }, (_, k) => ({ ...pocas[0], EEID: String(k + 1), 'Debit Amount': importe }));
  const b = detectarArtFijo([...diez('1850.00'), ...diez('900.00')]);
  assert('ART: dos importes con las mismas repeticiones → no hay importe claro', b.identificado === false && /Dos importes/.test(b.motivo), b);
  const c = detectarArtFijo([...diez('1850.00'), ...diez('900.00').slice(0, 3)]);
  assert('ART: con 10 repeticiones de un importe, ése es el ART fijo', c.identificado === true && c.importe === 1850 && c.filas === 10);
}

// ── 12. Lo que baja tiene que ser lo que se ve ──────────────────────────────
{
  const { filasExport } = await import('./js/controls/reporteOxbow.js');
  // Una diferencia de 500,00 que el ART fijo no explica: la pantalla muestra igual los períodos.
  const r = correr(csvDe(filasBase()), { ...totalesExactos(), contribuciones: (SUMA_CONTRIB - 500).toFixed(2) });
  assert('el ART fijo que no explica la diferencia también va al CSV', grupo(r, 'contribuciones').estado !== 'cierra'
    && !grupo(r, 'contribuciones').explicacion && filasExport(r).filter(f => f[0] === 'ART fijo' && f[1] === 'No').length === 2);
  assert('…y si las contribuciones cierran, no va', filasExport(correr(csvDe(filasBase()), totalesExactos())).every(f => f[0] !== 'ART fijo'));

  const muchas = filasBase();
  for (let i = 0; i < 45; i++) muchas.push(fila(P_MENSUAL, 6, 'Transport', 'Employer-Employee-Payment', 0, { 'Credit Amount': '10.00' }));
  const filas = filasExport(correr(csvDe(muchas), totalesExactos()));
  const i = filas.findIndex(f => f[2] === 'Debit Amount distinto de Credit Amount');
  assert('un hallazgo con más filas que las que se listan lo dice en el archivo', filas[i][7] === 45
    && filas[i + 1][3].endsWith('(los primeros 40 de 45)'), filas[i + 1]);
  const pocas = filasBase();
  pocas.push(fila(P_MENSUAL, 6, 'Transport', 'Employer-Employee-Payment', 0, { 'Credit Amount': '10.00' }));
  assert('…y el que entra completo no', filasExport(correr(csvDe(pocas), totalesExactos())).every(f => !/los primeros/.test(f[3])));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
