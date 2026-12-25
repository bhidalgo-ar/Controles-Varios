// pianoAsientoControl.test.js — Control "Asiento Piano"
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/pianoAsientoControl.test.js
//
// Datos 100% inventados: legajos '1'/'2'/'3', jugadores de Banfield de
// referencia, cuentas, sectores y calificaciones que no son de ningún cliente.
// Ni un dato real de Piano acá: las anclas del export real viven fuera del repo.
//
// Lo que este test fija, en orden de qué cuesta más caro si se rompe:
//   1. El control se ofrece SÓLO a Piano, por código de cliente y no por sistema
//      de origen (pedido de Willy): un cliente Axton o Meta4 cualquiera no lo ve.
//   2. Qué filas entran y cuáles no: "Nada al asiento", la misma cuenta en los
//      dos lados y la fila sin cuenta en un lado quedan afuera, con su motivo.
//   3. Las dimensiones: patrimonial → "00 Desconocido" y sin departamento;
//      resultado → función y departamento de las tablas; centro de costo a 4
//      dígitos y departamento a 2.
//   4. El neteo por línea (cuenta + centro + función + depto), con la línea que
//      netea en cero quedando con 0 y 0, y el asiento que cierra al centavo.
//   5. Un sector que no está en la tabla NO se completa: la línea sale sin
//      código, se lista, y el semáforo no puede salir verde (D-107).
//   6. Cero filas imputables es error, no un asiento vacío que "cierra".
//   7. Los lectores: el Totales sin códigos de cuenta corta con un error que lo
//      dice, y la tabla maestra toma el código de la columna "Reducido" numérica.

globalThis.document = { addEventListener: () => {} };

import * as XLSX from './node_modules/xlsx/xlsx.mjs';
globalThis.XLSX = XLSX;

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;

const { runPianoAsiento, summarizePianoAsiento, filasDelArchivoAsiento, nombreAsiento, esPatrimonial } =
  await import('./js/controls/pianoAsiento.js');
const { parseTotalesConceptoAsiento } = await import('./js/parsers/totalesConceptoParser.js');
const { parseMaestroAxton, readMaestroAxton } = await import('./js/parsers/axtonMaestroParser.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { controlAppliesToClient } = await import('./js/controls/scope.js');
const { EXPORT_CONTRACTS, FINANZAS_ALLOWED_KEYS } = await import('./js/exports/contracts.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// ── Datos de prueba ──────────────────────────────────────────────────────────

const CONFIG = {
  sectores: { archivo: 'sectores.xlsx', fecha: '2026-12-01T12:00:00.000Z',
    codigos: [{ nombre: 'Ventas', codigo: '3' }, { nombre: 'Administración', codigo: '7' }] },
  califs: { archivo: 'califs.xlsx', fecha: '2026-12-01T12:00:00.000Z',
    codigos: [{ nombre: 'Analista', codigo: '5' }, { nombre: 'Jefe', codigo: '9' }] },
};
const MAPPING = { period: '2026-11', pianoAsientoConfig: CONFIG };

function fila({ legajo = '1', nro = '100', concepto = 'Sueldo', importe, ceco = '2',
                sector = 'Ventas', calif = 'Analista',
                ctaD = 'Sueldos', codD = '511000', ctaH = 'Sueldos a pagar', codH = '211000',
                liq = 'Mensual' }) {
  return {
    legajo, nro_concepto: nro, concepto, importe, centro_costo: ceco,
    sector_interno: sector, cal_profesional: calif,
    cuenta_debe: ctaD, codigo_debe: codD, cuenta_haber: ctaH, codigo_haber: codH,
    liquidacion: liq, fila: null,
  };
}

// ── 1. Sólo Piano ────────────────────────────────────────────────────────────
{
  const ctrl = CONTROL_REGISTRY.piano_asiento;
  assert('el control existe en el registry', !!ctrl);
  assert('scope cliente, sólo PIANO',
    ctrl.scope === 'cliente' && JSON.stringify(ctrl.scopeMeta.clients) === '["PIANO"]');
  assert('no pide Tabulado y su archivo principal es el Totales con códigos',
    ctrl.tabRequired === false && ctrl.additionalFiles[0].key === 'totales_concepto'
    && ctrl.additionalFiles[0].fileType === 'totales_concepto_asiento_file');
  assert('es un "Generar Reporte"', ctrl.group.mode === 'Generar Reporte');
  assert('la config de las tablas viaja a run() por pianoAsientoConfig',
    ctrl.config[0].mappingKey === 'pianoAsientoConfig' && ctrl.config[0].default() === null);

  const ve = (client) => controlAppliesToClient(ctrl, client, undefined);
  assert('Piano dado de alta como Axton lo ve', ve({ code: 'PIANO', sourceSystem: 'axton' }));
  assert('Piano dado de alta como Meta4 también lo ve', ve({ code: 'PIANO', sourceSystem: 'meta4' }));
  assert('otro cliente Axton no lo ve', !ve({ code: 'COTY', sourceSystem: 'axton' }));
  assert('otro cliente Meta4 no lo ve', !ve({ code: 'MARVAL', sourceSystem: 'meta4' }));
}

// ── 2-4. Exclusiones, dimensiones, neteo ─────────────────────────────────────
{
  const rows = [
    // Resultado al Debe, pasivo al Haber.
    fila({ legajo: '1', importe: '1.000,00' }),
    // Mismo grupo (misma cuenta, centro, sector y calif.) → se suma.
    fila({ legajo: '2', importe: 500 }),
    // Otro centro y otro sector/calif. → otra línea; el centro se rellena a 4.
    fila({ legajo: '3', importe: '200,00', ceco: '15', sector: 'Administración', calif: 'Jefe' }),
    // Un descuento que vuelve a la misma cuenta de resultado: netea.
    fila({ legajo: '1', nro: '800', concepto: 'Devolución', importe: '1.500,00',
           ctaD: 'Sueldos a pagar', codD: '211000', ctaH: 'Sueldos', codH: '511000' }),
    // Excluidas
    fila({ legajo: '1', nro: '900', concepto: 'Base informativa', importe: '10,00',
           ctaD: 'Nada al asiento', codD: '', ctaH: 'Nada al asiento', codH: '' }),
    fila({ legajo: '1', nro: '901', concepto: 'Traspaso', importe: '10,00',
           ctaD: 'Sueldos', codD: '511000', ctaH: 'Sueldos', codH: '511000' }),
    fila({ legajo: '1', nro: '902', concepto: 'Cantidad', importe: '3',
           ctaD: 'Sueldos', codD: '511000', ctaH: '', codH: '' }),
  ];
  const r = runPianoAsiento(rows, [], MAPPING);
  assert('corre sin error', !r.error);
  assert('entran 4 filas y quedan afuera 3', r.incluidas === 4 && r.excluidas.length === 3);
  const motivos = r.excluidas.map(e => e.motivo).sort();
  assert('cada excluida tiene su motivo',
    JSON.stringify(motivos) === JSON.stringify(['Misma cuenta en Debe y Haber', 'Nada al asiento', 'Sin cuenta en Debe o Haber']));

  const res = r.filas.filter(f => f.cuenta === '511000');
  const ventas = res.find(f => f.c_costo === '0002');
  const admin  = res.find(f => f.c_costo === '0015');
  assert('cuenta de resultado: función y departamento de las tablas, a 2 dígitos',
    ventas && ventas.id_fu === '03' && ventas.nombre_funcion === 'Ventas'
    && ventas.depto === '05' && ventas.nombre_depto === 'Analista');
  assert('centro de costo a 4 dígitos', admin && admin.id_fu === '07' && admin.depto === '09');
  assert('la línea de Ventas netea en cero (1.500 al Debe contra 1.500 al Haber) y queda 0 y 0',
    ventas.debe === 0 && ventas.haber === 0 && r.lineasEnCero >= 1);

  const pas = r.filas.filter(f => f.cuenta === '211000');
  assert('cuenta patrimonial: función 00 "Desconocido" y sin departamento',
    pas.length > 0 && pas.every(f => f.id_fu === '00' && f.nombre_funcion === 'Desconocido' && f.depto === ''));
  assert('esPatrimonial: 1, 2 y 3 sí; 5 no',
    esPatrimonial('113000') && esPatrimonial('211000') && esPatrimonial('3') && !esPatrimonial('511000'));

  assert('cierra al centavo', r.cierra && r.totalDebe === r.totalHaber && r.diferencia === 0);
  assert('DEBE total = 200 (la única línea de resultado con saldo)', r.totalDebe === 200);

  const s = summarizePianoAsiento(r);
  assert('todo resuelto → success, unidad cuenta, sin piso amarillo',
    s.status === 'success' && s.unit === 'cuenta' && s.unitsWithDiff === 0 && !s.semaforoFloor);
  assert('publica summary.resumen', !!s.resumen);

  const archivo = filasDelArchivoAsiento(r);
  const cols = EXPORT_CONTRACTS.piano_asiento.columns.map(c => c.key);
  assert('el archivo para Piano sale con las 9 columnas del contrato y ninguna de más',
    archivo.every(f => Object.keys(f).every(k => cols.includes(k))) && cols.length === 9);
  assert('el asiento es de Finanzas y no lleva legajo (D-020)',
    EXPORT_CONTRACTS.piano_asiento.audience === 'finanzas'
    && cols.every(k => FINANZAS_ALLOWED_KEYS.has(k)) && !cols.includes('legajo'));
  assert('nombre del archivo: asiento_piano_MM-AAAA.xlsx', nombreAsiento(r) === 'asiento_piano_11-2026.xlsx');
}

// ── 5. Un sector que no está en la tabla no se inventa ───────────────────────
{
  const rows = [
    fila({ legajo: '1', importe: '100,00', sector: 'Logística' }),
    fila({ legajo: '2', importe: '100,00' }),
  ];
  const r = runPianoAsiento(rows, [], MAPPING);
  const sin = r.filas.find(f => f.sinCodigo);
  assert('la línea del sector desconocido sale sin código de función',
    sin && sin.id_fu === '' && sin.nombre_funcion === 'Logística');
  assert('y se lista', r.faltaSector.length === 1 && r.faltaSector[0].nombre === 'Logística');
  const s = summarizePianoAsiento(r);
  assert('cierra, pero no sale verde: warning y piso amarillo',
    r.cierra && s.status === 'warning' && s.semaforoFloor === 'warn' && s.unitsWithDiff === 1);

  const sinTablas = runPianoAsiento(rows, [], { period: '2026-11', pianoAsientoConfig: null });
  assert('sin tablas cargadas: todas las líneas de resultado sin código, ninguna inventada',
    sinTablas.filas.filter(f => !esPatrimonial(f.cuenta)).every(f => f.sinCodigo)
    && sinTablas.tablas.sectores === null);
}

// ── 5b. Casos borde que marcó la auditoría ───────────────────────────────────
{
  const r = runPianoAsiento([
    fila({ legajo: '1', importe: '1.000,00' }),
    fila({ legajo: '1', nro: '800', concepto: 'Devolución', importe: '300,00-' }),
  ], [], MAPPING);
  const l = r.filas.find(f => f.cuenta === '511000');
  assert('un importe con el signo menos al final resta, no suma', l && l.debe === 700 && l.haber === 0);
}

// ── 6. Cero filas imputables es error ────────────────────────────────────────
{
  const r = runPianoAsiento([
    fila({ importe: '10,00', ctaD: 'Nada al asiento', codD: '', ctaH: 'Nada al asiento', codH: '' }),
  ], [], MAPPING);
  assert('ninguna fila imputable → { error }, no un asiento vacío que cierra', !!r.error);
  assert('el summary del error es status error', summarizePianoAsiento(r).status === 'error');
  assert('…y sale «Sin controlar»: no es una diferencia', summarizePianoAsiento(r).sinControlar === true);
  assert('sin filas → { error }', !!runPianoAsiento([], [], MAPPING).error);
}

// ── 7. Lectores ──────────────────────────────────────────────────────────────
const aBuffer = (aoa, hoja = 'Hoja1') => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), hoja);
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
};
const ENC = ['Legajo', 'Centro de Costo', 'Sector Interno', 'Cal. Profesional', 'Nro', 'Concepto', 'Importe',
  'Cuenta Debe', 'Codigo Debe', 'Cuenta Haber', 'Codigo Haber', 'Liquidacion'];
{
  const conCodigos = parseTotalesConceptoAsiento(aBuffer([
    ENC,
    ['1', '2', 'Ventas', 'Analista', '100', 'Sueldo', '1000', 'Sueldos', '511000', 'Sueldos a pagar', '211000', 'Mensual'],
    ['2', '2', 'Ventas', 'Analista', '100', 'Sueldo', '500', 'Sueldos', '511000', 'Sueldos a pagar', '211000', 'Mensual'],
  ]));
  assert('el parser lee las filas con códigos, sector y calificación',
    conCodigos.parsedRows.length === 2 && conCodigos.parsedRows[0].codigo_debe === '511000'
    && conCodigos.parsedRows[0].sector_interno === 'Ventas' && conCodigos.parsedRows[0].cal_profesional === 'Analista');

  let msg = '';
  try {
    parseTotalesConceptoAsiento(aBuffer([
      ENC,
      ['1', '2', 'Ventas', 'Analista', '100', 'Sueldo', '1000', 'Sueldos', '', 'Sueldos a pagar', '', 'Mensual'],
    ]));
  } catch (e) { msg = e.message; }
  assert('un Totales sin códigos de cuenta corta con un error que lo dice', /c[oó]digos de cuenta/i.test(msg));

  for (const otra of ['Importe', 'Importe2', 'Importe 11/2026']) {
    msg = '';
    try { parseTotalesConceptoAsiento(aBuffer([[...ENC, otra], ['1', '2', 'Ventas', 'Analista', '100', 'Sueldo', '900', 'Sueldos', '511000', 'Sueldos a pagar', '211000', 'Mensual', '1000']])); }
    catch (e) { msg = e.message; }
    assert(`un Totales de dos meses corta, con la segunda columna "${otra}": no se elige una`, /trae 2 columnas "Importe", una por mes/.test(msg));
  }

  const delMes = parseTotalesConceptoAsiento(aBuffer([ENC.map(h => (h === 'Importe' ? 'Importe 11/2026' : h)),
    ['1', '2', 'Ventas', 'Analista', '100', 'Sueldo', '1000', 'Sueldos', '511000', 'Sueldos a pagar', '211000', '']]));
  assert('con el mes en el título de la columna ("Importe 11/2026") se lee igual, y de ahí sale el período',
    Number(delMes.parsedRows[0].importe) === 1000 && delMes.parseMetadata.periodo === '2026-11');

  const sinLegajo = parseTotalesConceptoAsiento(aBuffer([
    ENC,
    ['1', '2', 'Ventas', 'Analista', '100', 'Sueldo', '1000', 'Sueldos', '511000', 'Sueldos a pagar', '211000', 'Mensual'],
    ['', '2', 'Ventas', 'Analista', '100', 'Sueldo', '500', 'Sueldos', '511000', 'Sueldos a pagar', '211000', 'Mensual'],
    ['', '', '', '', '', '', '', '', '', '', '', ''],
    ['Total', '', '', '', '', '', '1500', '', '', '', '', ''],
  ]));
  assert('una fila sin legajo pero con cuentas entra; el renglón vacío y el total no',
    sinLegajo.parsedRows.length === 2 && sinLegajo.parseMetadata.filasIgnoradas.length === 2
    && sinLegajo.parseMetadata.uniqueLegajos === 1);

  let falta = '';
  try { parseTotalesConceptoAsiento(aBuffer([ENC.filter(h => h !== 'Sector Interno'), ['1']])); }
  catch (e) { falta = e.message; }
  assert('un Totales sin "Sector Interno" corta y nombra la columna', /Sector Interno/.test(falta));
}
{
  const aoa = [
    ['Sector Interno'], [],
    ['SecNom', 'Reducido1', 'Reducido2', 'Reducido3'],
    ['Ventas', 'VTA', 3, null],
    ['Administración', 'ADM', 7, null],
  ];
  const t = parseMaestroAxton(aoa, 'Sector Interno');
  assert('la tabla maestra toma el código de la columna Reducido numérica, no de la sigla',
    t.columnaCodigo === 'Reducido2' && t.codigos.length === 2 && t.codigos[0].codigo === '3');
  const leida = readMaestroAxton(aBuffer(aoa), 'Sector Interno');
  assert('readMaestroAxton lee el .xlsx igual', leida.codigos.length === 2 && leida.codigos[1].codigo === '7');

  let dup = '';
  try { parseMaestroAxton([['SecNom', 'Reducido1'], ['Ventas', 1], ['VENTAS', 7]], 'Sector Interno'); } catch (e) { dup = e.message; }
  assert('un nombre repetido con dos códigos en la tabla corta con error, no elige uno', /dos veces/.test(dup));

  let msg = '';
  try { parseMaestroAxton([['SecNom', 'Reducido1'], ['Ventas', 'VTA']], 'Sector Interno'); } catch (e) { msg = e.message; }
  assert('sin ninguna columna de código numérica corta con error', msg.length > 0);
}

// ── Lo que queda afuera del asiento sin descuadrarlo ─────────────────────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const { excluidasSinCuenta, excluidasSinImporte, observacionesDelRespaldo } = await import('./js/controls/pianoAsiento.js');
  const correr = (extra) => runPianoAsiento([fila({ importe: '1.000,00' }), extra], [], MAPPING);

  const ilegible = correr(fila({ legajo: '2', nro: '150', concepto: 'Premio', importe: '#N/A' }));
  const s = summarizePianoAsiento(ilegible);
  assert('importe ilegible con las dos cuentas: cierra, pero no sale verde',
    ilegible.cierra && semaforoTierOf(s, 2) === 'warn' && s.status === 'warning' && s.unitsWithDiff === 0);
  assert('…el titular lo dice', s.headline.includes('1 fila sin importe quedó afuera'));
  assert('…y no se rotula "sin cuenta": las cuentas las tiene',
    excluidasSinImporte(ilegible).length === 1 && excluidasSinCuenta(ilegible).length === 0
    && !s.insights.some(i => i.label.includes('sin cuenta')));
  assert('…el respaldo del analista lo nombra igual',
    observacionesDelRespaldo(ilegible).some(o => o.nivel === 'Revisar' && o.titulo.includes('sin importe')));
  assert('…y el archivo de Piano no cambia', JSON.stringify(filasDelArchivoAsiento(ilegible))
    === JSON.stringify(filasDelArchivoAsiento(runPianoAsiento([fila({ importe: '1.000,00' })], [], MAPPING))));

  const sinHaber = correr(fila({ legajo: '2', nro: '150', concepto: 'Premio', importe: '500.000,00', ctaH: '', codH: '' }));
  const s2 = summarizePianoAsiento(sinHaber);
  assert('sin cuenta en un lado: se informa y no cambia el color (spec §3.1)',
    semaforoTierOf(s2, 2) === 'ok' && s2.insights.some(i => i.label.includes('sin cuenta') && i.value === 1));
}

// ── El importe se toma de la celda, no de cómo se ve; y el mes del archivo ───
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const dato = (importe) => ['1', '2', 'Ventas', 'Analista', '100', 'Sueldo', importe, 'Sueldos', '511000', 'Sueldos a pagar', '211000', 'Mensual'];
  const ws = XLSX.utils.aoa_to_sheet([ENC, dato(851234.56), dato(130.15), dato(1)]);
  ws.G2.z = '#,##0'; ws.G3.z = '0';
  ws.G4 = { t: 'e', v: 42, w: '#N/A' };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Hoja1');
  const { parsedRows, parseMetadata } = parseTotalesConceptoAsiento(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  const r = runPianoAsiento(parsedRows, [], { ...MAPPING, totales_conceptoMeta: parseMetadata });
  assert('una celda que muestra los importes sin centavos o con coma de miles entra con su valor entero',
    r.totalDebe === 851364.71 && r.totalHaber === 851364.71);
  assert('…y la que tiene un error de Excel queda sin importe, a la vista y sin verde',
    (await import('./js/controls/pianoAsiento.js')).excluidasSinImporte(r).length === 1 && semaforoTierOf(summarizePianoAsiento(r), 2) !== 'ok'
    && parseMetadata.warnings.some(w => w.includes('fila 4')));

  const conMenos = v => runPianoAsiento([fila({ importe: '1.000,00' }), fila({ importe: v })], [], MAPPING).totalDebe;
  assert('"400,00-" resta y "400.-" suma: el guion después del punto dice que no hay centavos', conMenos('400,00-') === 600 && conMenos('400.-') === 1400);

  const base = [fila({ importe: '1.000,00' })];
  const bien = summarizePianoAsiento(runPianoAsiento(base, [], { ...MAPPING, totales_conceptoMeta: { periodo: '2026-11' } }));
  const mal  = summarizePianoAsiento(runPianoAsiento(base, [], { ...MAPPING, totales_conceptoMeta: { periodo: '2026-10' } }));
  const nada = summarizePianoAsiento(runPianoAsiento(base, [], MAPPING));
  assert('el archivo de otro mes avisa y no sale verde', semaforoTierOf(mal, 2) === 'warn' && /otro mes/.test(mal.warnText + JSON.stringify(mal.insights)));
  assert('…y si coincide, o no declara el mes, no se inventa un aviso',
    [bien, nada].every(s => semaforoTierOf(s, 2) === 'ok' && !/otro mes/.test(JSON.stringify(s.insights))));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
