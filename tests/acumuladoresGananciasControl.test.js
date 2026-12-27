// acumuladoresGananciasControl.test.js — Test del control "Acumuladores Ganancias" (Axton)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/acumuladoresGananciasControl.test.js
//
// Cubre las reglas de specs/control-acumuladores-ganancias.md: consolidación por
// legajo de las filas de mes (regresión del caso real de POP: dos liquidaciones
// del mismo acumulador se suman, no se duplican), la doceava parte (excluye SAC
// primera cuota y Retenciones, resta Excluye/jubilación/obra social/sindicato),
// el SAC teórico como suma de las doceavas de todos los meses subidos, la hoja
// DATOS armada SOLO con el crudo más nuevo (sin sumar crudos entre sí), el TOTAL
// de DATOS sin "Excluye del SAC teórico", la distinción null (sin dato) vs 0
// (dato real) y la validación de ventana RG 4003 / RG 4030.

// registry.js importa (transitivamente) módulos de UI que registran listeners a
// nivel de módulo — necesitan un `document` mínimo fuera del navegador.
globalThis.document = { addEventListener: () => {} };

// El lector y la descarga usan SheetJS y ExcelJS como en el navegador: globales.
import * as XLSXmod from 'xlsx';
import * as ExcelJSmod from 'exceljs';
globalThis.XLSX = XLSXmod.utils ? XLSXmod : XLSXmod.default;

const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { parseAcumuladores, detectHeaders } = await import('./js/parsers/acumuladoresParser.js');
const { exportAcumuladoresToXlsx } = await import('./js/controls/acumuladoresGanancias.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

const ctrl = CONTROL_REGISTRY.acumuladores_ganancias;

// ── Registry ─────────────────────────────────────────────────────────────────

assert('el registry tiene la entrada "acumuladores_ganancias"', ctrl !== undefined);
assert('additionalFiles[0] es el archivo de Acumuladores (primaryRows)',
  ctrl.additionalFiles[0].key === 'acumuladores');
assert('el fileType del archivo es acumuladores_file',
  ctrl.additionalFiles[0].fileType === 'acumuladores_file');
assert('tabRequired es false (no usa el Tabulado)', ctrl.tabRequired === false);
assert('el scope es de sistema, para clientes Axton',
  ctrl.scope === 'sistema' && ctrl.scopeMeta.sourceSystems.includes('axton'));
assert('tiene help con what y how', typeof ctrl.help?.what === 'string' && Array.isArray(ctrl.help?.how));

// ── Datos de prueba (inventados) ──────────────────────────────────────────────
//
// Ventana RG 4030 procesando agosto: julio (07) + agosto (08), 2 crudos.
//   Legajo 1: caso "normal" — SUMA + mes en ambos meses.
//   Legajo 2: regresión de consolidación — DOS liquidaciones del mismo
//     acumulador (1100) en el mes de agosto, deben sumarse (no duplicarse).
//   Legajo 3: "sin movimiento en el mes" — tiene SUMA en agosto (está activo,
//     acumula) pero ninguna fila de mes ese período; sólo aporta doceava de julio.

function mkRow(period, legajo, nombre, nro, operacion, valor) {
  return {
    legajo, apellido_nombre: nombre, cuil: '', ingreso: null, egreso: null,
    nro, acumulador: '', operacion, valor, empresa: '',
    _period: period, _fileName: `repacumuladores.${period.replace('-', '')}01.000000.xlsx`,
  };
}

const rows = [
  // ── Legajo 1 ─────────────────────────────────────────────────────────────
  mkRow('2026-07', '1', 'SANGUINETTI JAVIER', 1100, '', 100000),
  mkRow('2026-07', '1', 'SANGUINETTI JAVIER', 1109, '', 5000),
  mkRow('2026-07', '1', 'SANGUINETTI JAVIER', 1120, '', 10000),
  mkRow('2026-07', '1', 'SANGUINETTI JAVIER', 1122, '', 3000),
  mkRow('2026-07', '1', 'SANGUINETTI JAVIER', 1121, '', 2000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1100, '', 110000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1120, '', 11000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1122, '', 3300),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1121, '', 2200),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1100, 'SUMA', 600000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1108, 'SUMA', 50000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1109, 'SUMA', 20000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1101, 'SUMA', 1000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1107, 'SUMA', 500),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1120, 'SUMA', 60000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1122, 'SUMA', 18000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1121, 'SUMA', 12000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1150, 'SUMA', 25000),
  mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1137, 'SUMA', 5000),

  // ── Legajo 2 — regresión de consolidación (dos liquidaciones, mismo nro) ──
  mkRow('2026-07', '2', 'FALCIONI JULIO', 1100, '', 50000),
  mkRow('2026-07', '2', 'FALCIONI JULIO', 1109, '', 2000),
  mkRow('2026-07', '2', 'FALCIONI JULIO', 1120, '', 5000),
  mkRow('2026-07', '2', 'FALCIONI JULIO', 1122, '', 1500),
  mkRow('2026-07', '2', 'FALCIONI JULIO', 1121, '', 1000),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1100, '', 30000),   // liquidación 1
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1100, '', 20000),   // liquidación 2 — debe sumarse
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1120, '', 6000),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1122, '', 1800),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1121, '', 1200),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1100, 'SUMA', 300000),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1108, 'SUMA', 25000),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1109, 'SUMA', 10000),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1120, 'SUMA', 30000),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1122, 'SUMA', 9000),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1121, 'SUMA', 6000),
  mkRow('2026-08', '2', 'FALCIONI JULIO', 1150, 'SUMA', 12000),

  // ── Legajo 3 — sin movimiento en agosto (sólo SUMA ese mes) ───────────────
  mkRow('2026-07', '3', 'LUCCHETTI CRISTIAN', 1100, '', 80000),
  mkRow('2026-07', '3', 'LUCCHETTI CRISTIAN', 1120, '', 8000),
  mkRow('2026-07', '3', 'LUCCHETTI CRISTIAN', 1122, '', 2400),
  mkRow('2026-07', '3', 'LUCCHETTI CRISTIAN', 1121, '', 1600),
  mkRow('2026-08', '3', 'LUCCHETTI CRISTIAN', 1100, 'SUMA', 200000),
  mkRow('2026-08', '3', 'LUCCHETTI CRISTIAN', 1120, 'SUMA', 20000),
  mkRow('2026-08', '3', 'LUCCHETTI CRISTIAN', 1122, 'SUMA', 6000),
  mkRow('2026-08', '3', 'LUCCHETTI CRISTIAN', 1121, 'SUMA', 4000),
];

const results = ctrl.run(rows, [], { period: '2026-08' });

// ── Universo de legajos ──────────────────────────────────────────────────────

assert('run() no devuelve error con datos válidos', !results.error);
assert('el mes de proceso es el más nuevo (agosto)', results.mesProceso === '2026-08');
assert('la ventana detectada es julio + agosto', results.periods.join(',') === '2026-07,2026-08');
assert('DATOS tiene los 3 legajos', results.datos.rows.length === 3);
assert('MM-AAAA también lista los 3 (incluido el sin movimiento)', results.mes.rows.length === 3);

// ── Consolidación por legajo (regresión legajo 2) ────────────────────────────

const mes2 = results.mes.rows.find(r => r.legajo === '2');
assert('legajo 2: las dos liquidaciones de agosto se SUMAN (30000+20000=50000), no se duplican',
  mes2.brutoGanancias === 50000);

// ── Doceava parte (excluye SAC 1ra y Retenciones) ────────────────────────────

const mes1 = results.mes.rows.find(r => r.legajo === '1');
// doceava jul = (100000+5000-10000-3000-2000)/12 = 7500
// doceava ago = (110000-11000-3300-2200)/12 = 7791.666... = 7791.67
assert('legajo 1: SAC teórico = suma de las doceavas de julio (7500) y agosto (7791.67)',
  Math.abs(mes1.sacTeorico - 15291.67) < 0.01);

const mes2Full = results.mes.rows.find(r => r.legajo === '2');
// doceava jul = (50000+2000-5000-1500-1000)/12 = 3708.333 = 3708.33
// doceava ago = (50000-6000-1800-1200)/12 = 3416.666 = 3416.67
assert('legajo 2: SAC teórico = 3708.33 + 3416.67 = 7125.00',
  Math.abs(mes2Full.sacTeorico - 7125) < 0.01);

// ── "Sin movimiento en el mes" (legajo 3) ─────────────────────────────────────

const mes3 = results.mes.rows.find(r => r.legajo === '3');
assert('legajo 3 aparece en MM-AAAA con todos los conceptos del mes en null (sin movimiento)',
  mes3.brutoGanancias === null && mes3.retJubilacion === null);
assert('legajo 3: SAC teórico sólo cuenta la doceava de julio (5666.67) — agosto se excluye, no cuenta como cero',
  Math.abs(mes3.sacTeorico - 5666.67) < 0.01);

// ── DATOS: SOLO el crudo más nuevo, sin sumar crudos entre sí ────────────────

const datos1 = results.datos.rows.find(r => r.legajo === '1');
assert('DATOS legajo 1: bruto = SUMA(600000) + mes de agosto (110000) = 710000 — julio no se suma',
  datos1.brutoGanancias === 710000);
assert('DATOS legajo 1: TOTAL no incluye "Excluye del SAC teórico" (5000 quedan afuera)',
  datos1.total === 781500 && datos1.excluyeSac === 5000);
assert('DATOS legajo 1: jubilación/obra social/sindicato = SUMA + mes de agosto',
  datos1.retJubilacion === 71000 && datos1.retObraSocial === 21300 && datos1.retSindicato === 14200);
assert('DATOS legajo 1: IMPUESTO = Retenciones efectuadas acumuladas', datos1.impuesto === 25000);

const datos2 = results.datos.rows.find(r => r.legajo === '2');
assert('DATOS legajo 2: un acumulador ausente en SUMA y en mes da null, no 0',
  datos2.noRemGravado === null && datos2.retribNoHabit === null);
assert('DATOS legajo 2: TOTAL trata los ausentes (null) como 0 en la suma', datos2.total === 385000);

const datos3 = results.datos.rows.find(r => r.legajo === '3');
assert('DATOS legajo 3: sale del SUMA de agosto aunque no haya movimiento de mes', datos3.brutoGanancias === 200000);
assert('DATOS legajo 3: IMPUESTO ausente en todo el crudo da null', datos3.impuesto === null);

// ── Validación de ventana ─────────────────────────────────────────────────────

assert('con RG 4030 y julio+agosto presentes, no hay alertas de ventana', results.alerts.length === 0);

const rg4003 = ctrl.run(rows, [], { period: '2026-08', acumuladoresConfig: { regimen: 'RG4003' } });
assert('con RG 4003 (enero→agosto) faltan 6 meses: hay alerta', rg4003.alerts.some(a => /Faltan crudos/.test(a.text)));

const soloAgosto = ctrl.run(rows.filter(r => r._period === '2026-08'), [], { period: '2026-08' });
assert('con RG 4030 y sólo agosto subido, falta julio: hay alerta',
  soloAgosto.alerts.some(a => /Faltan crudos/.test(a.text)));

const conExtra = ctrl.run(
  [...rows, mkRow('2026-01', '1', 'SANGUINETTI JAVIER', 1100, '', 1000)],
  [], { period: '2026-08' }
);
assert('un archivo de enero fuera de la ventana RG 4030 (jul-ago) genera alerta de "fuera de la ventana"',
  conExtra.alerts.some(a => /fuera de la ventana/.test(a.text)));

// ── Override de códigos de acumulador ─────────────────────────────────────────

const rowsCodigoCustom = [
  mkRow('2026-08', '9', 'SILVA SANTIAGO', 9999, 'SUMA', 12000),
  mkRow('2026-08', '9', 'SILVA SANTIAGO', 9999, '', 345),
];
const conOverride = ctrl.run(rowsCodigoCustom, [], {
  period: '2026-08',
  acumuladoresConfig: { codigos: { brutoGanancias: 9999 } },
});
assert('con un código de Bruto para ganancias sobrescrito (9999), lo toma para DATOS',
  conOverride.datos.rows[0].brutoGanancias === 12345);

// ── Casos de error ────────────────────────────────────────────────────────────

assert('run() sin filas devuelve error', typeof ctrl.run([], [], { period: '2026-08' }).error === 'string');

const sinPeriodo = [{ ...mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1100, '', 1000), _period: null }];
assert('una fila sin período asignado devuelve error pidiendo completarlo',
  /per.odo/.test(ctrl.run(sinPeriodo, [], { period: '2026-08' }).error));

// ── summarize() ────────────────────────────────────────────────────────────────

const summary = ctrl.summarize(results);
assert('summarize() de un control de generación no tiene semáforo (status "info")', summary.status === 'info');
assert('summarize() no calcula unitsTotal/unitsWithDiff (no hay cruce)',
  summary.unit === null && summary.unitsTotal === null && summary.unitsWithDiff === null);

const summaryError = ctrl.summarize(ctrl.run([], [], { period: '2026-08' }));
assert('summarize() de un error devuelve status "error"', summaryError.status === 'error');

// ── Fase 1 — chequeos de pantalla (nunca tocan el .xlsx) ──────────────────────

assert('results.checks existe y trae reconciliation/issues/coherenceChecks',
  results.checks && Array.isArray(results.checks.issues) && Array.isArray(results.checks.coherenceChecks));
assert('con datos consistentes, la reconciliación cierra 100%',
  results.checks.reconciliation.ok === results.checks.reconciliation.total
  && results.checks.reconciliation.total === results.datos.rows.length);
assert('CUIL: legajo 1/2/3 (mkRow sin CUIL) salen como "casos para revisar"',
  results.checks.issues.filter(i => i.type === 'cuil').length === 3);
assert('legajo 3 (sin movimiento en agosto) sale como caso "sinMovimiento"',
  results.checks.issues.some(i => i.type === 'sinMovimiento' && i.legajo === '3'));
assert('legajo 1 y 2 (con movimiento) no salen como "sinMovimiento"',
  !results.checks.issues.some(i => i.type === 'sinMovimiento' && (i.legajo === '1' || i.legajo === '2')));

// CUIL presente para un legajo → no debe aparecer como caso "cuil".
const rowsConCuil = rows.map(r => r.legajo === '1' ? { ...r, cuil: '20-11111111-1' } : r);
const resultsConCuil = ctrl.run(rowsConCuil, [], { period: '2026-08' });
assert('con CUIL presente en TODAS las filas del legajo 1, no sale como caso "cuil"',
  !resultsConCuil.checks.issues.some(i => i.type === 'cuil' && i.legajo === '1'));

// ── SAC teórico: el chequeo central de este reporte ───────────────────────────
// Ver D-033: los chequeos de tope previsional y de tributación de Ganancias
// están replegados detrás de EXTRAS_GANANCIAS_HABILITADOS (apagado), así que no
// se testean acá. El foco es el SAC teórico.

assert('el chequeo de coherencia "SAC teórico calculado" va primero',
  results.checks.coherenceChecks[0]?.label === 'SAC teórico calculado');
assert('sacStats cuenta cuántos legajos tienen SAC teórico',
  results.checks.sacStats.total === results.mes.rows.length
  && results.checks.sacStats.calculados === 3);
assert('con los 3 legajos calculados, el chequeo del SAC teórico está ok',
  results.checks.coherenceChecks[0].ok === true
  && results.checks.coherenceChecks[0].detail === '3/3');

// No se pudo calcular: legajo 20 sólo tiene SUMA en agosto, ninguna fila de mes
// en ningún crudo → no hay doceava de dónde sacar el SAC teórico.
const rowsSinDoceava = [...rows, mkRow('2026-08', '20', 'SOLO SUMA', 1100, 'SUMA', 900000)];
const resultsSinDoceava = ctrl.run(rowsSinDoceava, [], { period: '2026-08' });
assert('un legajo sin ninguna fila de mes sale como "sacNoCalculado"',
  resultsSinDoceava.checks.issues.some(i => i.type === 'sacNoCalculado' && i.legajo === '20'));
assert('su SAC teórico queda en null (no en cero)',
  resultsSinDoceava.mes.rows.find(r => r.legajo === '20').sacTeorico === null);
assert('"sacNoCalculado" baja el contador del chequeo de coherencia',
  resultsSinDoceava.checks.coherenceChecks[0].ok === false
  && resultsSinDoceava.checks.coherenceChecks[0].detail === '3/4');

// Parcial: legajo 21 sólo liquidó en julio, le falta la doceava de un mes de la
// ventana. Se usa una ventana de 3 meses para que el mes faltante no sea el de
// proceso (ese caso ya lo cubre "sinMovimiento" y no se duplica).
const rowsParcial = [
  mkRow('2026-06', '21', 'ALTA TARDIA', 1100, '', 120000),
  mkRow('2026-08', '21', 'ALTA TARDIA', 1100, '', 120000),
  mkRow('2026-08', '21', 'ALTA TARDIA', 1100, 'SUMA', 240000),
  mkRow('2026-06', '22', 'COMPLETO', 1100, '', 100000),
  mkRow('2026-07', '22', 'COMPLETO', 1100, '', 100000),
  mkRow('2026-08', '22', 'COMPLETO', 1100, '', 100000),
  mkRow('2026-08', '22', 'COMPLETO', 1100, 'SUMA', 300000),
];
const resultsParcial = ctrl.run(rowsParcial, [], { period: '2026-08', acumuladoresConfig: { regimen: 'RG4003' } });
assert('un legajo sin doceava en un mes intermedio de la ventana sale como "sacParcial"',
  resultsParcial.checks.issues.some(i => i.type === 'sacParcial' && i.legajo === '21'));
assert('el aviso dice con cuántos meses de la ventana se armó',
  resultsParcial.checks.issues.some(i => i.type === 'sacParcial' && /2 de 3 meses/.test(i.what)));
assert('el legajo que liquidó todos los meses no sale como "sacParcial"',
  !resultsParcial.checks.issues.some(i => i.type === 'sacParcial' && i.legajo === '22'));

// Negativo: las deducciones del mes superan al gravado.
const rowsNegativo = [
  mkRow('2026-08', '30', 'NEGATIVO', 1100, '', 10000),
  mkRow('2026-08', '30', 'NEGATIVO', 1120, '', 50000),
  mkRow('2026-08', '30', 'NEGATIVO', 1100, 'SUMA', 10000),
];
const resultsNegativo = ctrl.run(rowsNegativo, [], { period: '2026-08' });
assert('un SAC teórico negativo sale como caso "sacNegativo"',
  resultsNegativo.checks.issues.some(i => i.type === 'sacNegativo' && i.legajo === '30'));

// Doceava atípica: un mes que se sale de la línea de los otros del mismo legajo.
const rowsAtipica = [
  mkRow('2026-07', '40', 'RETROACTIVO', 1100, '', 100000),
  mkRow('2026-08', '40', 'RETROACTIVO', 1100, '', 900000),
  mkRow('2026-08', '40', 'RETROACTIVO', 1100, 'SUMA', 1000000),
  mkRow('2026-07', '41', 'PAREJO', 1100, '', 100000),
  mkRow('2026-08', '41', 'PAREJO', 1100, '', 110000),
  mkRow('2026-08', '41', 'PAREJO', 1100, 'SUMA', 210000),
];
const resultsAtipica = ctrl.run(rowsAtipica, [], { period: '2026-08' });
assert('una doceava muy distinta de las otras del mismo legajo sale como "doceavaAtipica"',
  resultsAtipica.checks.issues.some(i => i.type === 'doceavaAtipica' && i.legajo === '40'));
assert('un legajo con doceavas parejas no sale como "doceavaAtipica"',
  !resultsAtipica.checks.issues.some(i => i.type === 'doceavaAtipica' && i.legajo === '41'));
assert('sale un solo aviso de doceava atípica por legajo',
  resultsAtipica.checks.issues.filter(i => i.type === 'doceavaAtipica' && i.legajo === '40').length === 1);

// Un solo caso de SAC teórico por legajo: el más grave gana.
assert('un legajo sin SAC teórico no acumula además el aviso de "parcial"',
  !resultsSinDoceava.checks.issues.some(i => i.type === 'sacParcial' && i.legajo === '20'));

// ── Extras replegados (D-033): no deben aparecer con el flag apagado ─────────
const resultsConTope = ctrl.run(rows, [], {
  period: '2026-08',
  acumuladoresConfig: { topeBaseImponible: 90000 },
});
assert('con los extras apagados, cargar una base imponible no genera casos de "tope"',
  !resultsConTope.checks.issues.some(i => i.type === 'tope'));
assert('con los extras apagados, no hay chequeos de coherencia de topes',
  !resultsConTope.checks.coherenceChecks.some(c => /bajo el tope/.test(c.label)));

const rowsPatron = [...rows, mkRow('2026-08', '10', 'ALTO SIN IMPUESTO', 1100, 'SUMA', 2000000)];
const resultsPatron = ctrl.run(rowsPatron, [], { period: '2026-08' });
assert('con los extras apagados, no se reportan casos de "fueraDePatron"',
  !resultsPatron.checks.issues.some(i => i.type === 'fueraDePatron'));

// ── on/off por chequeo ─────────────────────────────────────────────────────────
const resultsSinChecks = ctrl.run(rows, [], {
  period: '2026-08',
  acumuladoresConfig: { checksEnabled: { reconciliacion: false, cuil: false, sinMovimiento: false, sacTeorico: false } },
});
assert('con todos los chequeos apagados, no hay issues ni coherenceChecks',
  resultsSinChecks.checks.issues.length === 0 && resultsSinChecks.checks.coherenceChecks.length === 0);

// ── Un crudo que trae sólo el acumulado (D-185) ───────────────────────────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const soloSuma = rows.filter(r => r._period !== '2026-08' || r.operacion === 'SUMA');
  const res = ctrl.run(soloSuma, [], { period: '2026-08' });
  assert('un mes sin ninguna fila propia no genera nada: dice cuál y qué export falta', /Agosto 2026 \(repacumuladores/.test(res.error || '')
    && !/Julio/.test(res.error || '') && /detalle de acumuladores por liquidación/.test(res.error || '') && !res.datos);
  assert('y el control queda sin controlar', semaforoTierOf(ctrl.summarize(res), 2) === 'unchecked');
  assert('si en el mes no se liquidó nada, el error dice cómo seguir', /Si en ese mes no se liquidó nada, pegá una sola fila, con un Legajo y un Nro de ese crudo y Valor 0/.test(res.error || ''));
  const conCero = ctrl.run([...soloSuma, mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1100, '', 0)], [], { period: '2026-08' });
  assert('…y con esa fila corre: DATOS es el acumulado que ya traía', !conCero.error
    && conCero.datos.rows.find(r => r.legajo === '1').total === soloSuma.filter(r => r._period === '2026-08' && r.legajo === '1'
      && [1100, 1101, 1107, 1108, 1109].includes(r.nro)).reduce((s, r) => s + r.valor, 0));
  const anterior = ctrl.run([...rows, mkRow('2026-06', '1', 'SANGUINETTI JAVIER', 1100, 'SUMA', 1)], [], { period: '2026-08' });
  assert('también si el que le falta es un mes anterior: el SAC teórico saldría de menos', /Junio 2026/.test(anterior.error || ''));
  const dosEmpresas = ctrl.run([...rows.map(r => ({ ...r, empresa: 'UNO', _fileIndex: 0 })),
    ...soloSuma.filter(r => r._period === '2026-08').map(r => ({ ...r, empresa: 'DOS', _fileName: 'dos.xlsx', _fileIndex: 1, _otraEmpresa: true }))], [], { period: '2026-08' });
  assert('con dos empresas en el mes se mira cada archivo', /Agosto 2026 \(dos\.xlsx\)/.test(dosEmpresas.error || ''));
}

// ── Estaba en un crudo anterior del año y no en el último ─────────────────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  // ALBELLA liquidó julio (acumulado 1.200.000 + 300.000) y no vino en el crudo de agosto.
  const seFue = [...rows,
    mkRow('2026-07', '4', 'ALBELLA GUSTAVO', 1100, 'SUMA', 1200000), mkRow('2026-07', '4', 'ALBELLA GUSTAVO', 1100, '', 300000),
    mkRow('2026-07', '4', 'ALBELLA GUSTAVO', 1150, 'SUMA', 7000)];
  const res = ctrl.run(seFue, [], { period: '2026-08' });
  const caso = res.checks.issues.find(i => i.type === 'ausenteUltimoCrudo');
  assert('el que falta en el último crudo se nombra, con su acumulado y su SAC teórico', caso?.legajo === '4' && caso.sev === 'hi'
    && /Julio 2026 y no en el de Agosto 2026/.test(caso.what) && /TOTAL 1\.500\.000,00/.test(caso.why)
    && /IMPUESTO 7\.000,00/.test(caso.why) && /SAC teórico 25\.000,00/.test(caso.why));
  assert('no se agrega solo a ninguna de las dos hojas', res.datos.rows.length === results.datos.rows.length
    && !res.mes.rows.some(r => r.legajo === '4'));
  const sum = ctrl.summarize(res);
  assert('sale en amarillo y el titular lo dice', semaforoTierOf(sum, 2) === 'warn' && /^1 legajo de crudos anteriores del año no está/.test(sum.headline)
    && sum.unitsWithDiff === 0 && sum.insights.some(i => i.value === 1 && /faltan en el último crudo/.test(i.label)));
  assert('si no falta nadie, sigue sin color', results.ausentes.length === 0 && semaforoTierOf(ctrl.summarize(results), 2) === 'info');
  const { ausentes, ...vieja } = results;
  assert('una corrida guardada antes se resume igual', JSON.stringify(ctrl.summarize(vieja)) === JSON.stringify(ctrl.summarize(results)));

  // El acumulado empieza de cero en enero: el de diciembre no falta.
  const otroAnio = ctrl.run([mkRow('2025-12', '4', 'ALBELLA GUSTAVO', 1100, '', 1), ...rows], [], { period: '2026-08' });
  assert('uno que sólo está en un crudo del año anterior no se marca', otroAnio.ausentes.length === 0);
  const tresMeses = ctrl.run([...rows, mkRow('2026-05', '4', 'ALBELLA GUSTAVO', 1100, 'SUMA', 10), mkRow('2026-05', '4', 'ALBELLA GUSTAVO', 1100, '', 10),
    mkRow('2026-06', '4', 'ALBELLA GUSTAVO', 1100, 'SUMA', 20), mkRow('2026-06', '4', 'ALBELLA GUSTAVO', 1100, '', 5)], [], { period: '2026-08' });
  assert('con varios crudos anteriores vale el último donde estuvo, y sale una sola vez',
    tresMeses.ausentes.length === 1 && tresMeses.ausentes[0].ultimoPeriodo === '2026-06' && tresMeses.ausentes[0].total === 25);
}

// ── Un mes, un crudo ──────────────────────────────────────────────────────────
// Dos crudos del mismo mes se sumarían sin que se note: el Excel no puede salir así.
{
  const SAC = r => r.mes.rows.map(x => x.sacTeorico).join();
  const crudo = (period, file, { legajo = '1', nombre = 'SANGUINETTI JAVIER', valor = 120000, suma = period === '2026-07' ? 600000 : 720000, empresa = '', extra = {} } = {}) => [
    { ...mkRow(period, legajo, nombre, 1100, 'SUMA', suma), _fileName: file, ...extra, empresa },
    // Como en el export: la empresa viene sólo en la fila SUMA.
    { ...mkRow(period, legajo, nombre, 1100, '', valor), _fileName: file, ...extra },
  ];
  const correr = (filas, opts = {}) => ctrl.run(filas, [], { period: '2026-08', ...opts });
  const julio = crudo('2026-07', 'julio.xlsx');

  const dos = correr([...julio, ...crudo('2026-08', 'a.xlsx'), ...crudo('2026-08', 'b.xlsx', { suma: 730000 })]);
  assert('dos crudos distintos del mismo mes frenan, y el error nombra el mes y los dos archivos',
    /Agosto 2026/.test(dos.error) && /«a\.xlsx» y «b\.xlsx»/.test(dos.error) && !dos.mes);
  assert('el freno se ve en la tarjeta', ctrl.summarize(dos).status === 'error' && ctrl.summarize(dos).headline === dos.error);

  const mismoNombre = crudo('2026-08', 'a.xlsx');
  assert('el mismo crudo dos veces, con el mismo nombre, frena',
    /subido más de una vez/.test(correr([...julio, ...mismoNombre, ...mismoNombre]).error)
    && /mismo crudo subido más de una vez/.test(correr([...mismoNombre, ...mismoNombre, ...mismoNombre]).error));
  const conLugar = i => crudo('2026-08', 'a.xlsx', { extra: { _fileIndex: i } });
  assert('y con su lugar en la lista también', /exactamente lo mismo/.test(correr([...conLugar(0), ...conLugar(1)]).error));
  assert('marcarlo como de otra empresa no deja pasar el mismo contenido',
    /exactamente lo mismo/.test(correr([...conLugar(0), ...crudo('2026-08', 'a.xlsx', { extra: { _fileIndex: 1, _otraEmpresa: true } })]).error));
  assert('dos liquidaciones iguales en un solo crudo no son un archivo repetido',
    !correr([mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1100, '', 100), mkRow('2026-08', '1', 'SANGUINETTI JAVIER', 1100, '', 100)]).error);

  // Un crudo por empresa: el legajo 1 de cada una es otra persona.
  const otra = { _otraEmpresa: true };
  const empresas = [
    ...crudo('2026-07', 'A07.xlsx', { empresa: 'BANFIELD SA' }), ...crudo('2026-08', 'A08.xlsx', { empresa: 'BANFIELD SA' }),
    ...crudo('2026-07', 'B07.xlsx', { empresa: 'TALADRO SA', nombre: 'FALCIONI JULIO CESAR', valor: 240000, extra: otra }),
    ...crudo('2026-08', 'B08.xlsx', { empresa: 'TALADRO SA', nombre: 'FALCIONI JULIO CESAR', valor: 240000, extra: otra }),
  ];
  const multi = correr(empresas);
  assert('con crudos de dos empresas, el mismo legajo son dos personas y no se suman',
    !multi.error && multi.mes.rows.length === 2 && multi.mes.rows.map(r => r.brutoGanancias).join() === '120000,240000'
    && SAC(multi) === '20000,40000' && multi.mes.rows.map(r => r.empresa).join() === 'BANFIELD SA,TALADRO SA');
  assert('no falta ningún mes de ninguna', multi.alerts.length === 0);
  const sinB07 = correr(empresas.filter(r => r._fileName !== 'B07.xlsx'));
  assert('si a una empresa le falta un mes que la otra trae, se dice de cuál',
    sinB07.alerts.length === 1 && /^TALADRO SA: Faltan crudos/.test(sinB07.alerts[0].text));
  assert('marcados como de otra empresa pero con la misma gente en la misma empresa: frena',
    /misma empresa/.test(correr([...crudo('2026-08', 'a.xlsx', { empresa: 'BANFIELD SA' }),
      ...crudo('2026-08', 'b.xlsx', { empresa: 'BANFIELD SA', suma: 1, extra: otra })]).error));
  assert('sin la empresa escrita en el archivo alcanza con la marca',
    correr([...crudo('2026-08', 'a.xlsx'), ...crudo('2026-08', 'b.xlsx', { valor: 5, extra: otra })]).mes.rows.length === 2);
  const tres = correr([...crudo('2026-08', 'a.xlsx'), ...crudo('2026-08', 'b.xlsx', { valor: 5, extra: otra }), ...crudo('2026-08', 'c.xlsx', { valor: 7, extra: otra })]);
  assert('dos crudos de otra empresa en el mismo mes, sin decir cuál: son dos empresas más y cada legajo 1 es otra persona',
    !tres.error && tres.mes.rows.map(r => r.brutoGanancias).join() === '120000,5,7' && new Set(tres.mes.rows.map(r => r.empresa)).size === 3
    && tres.mes.rows[2].empresa.includes('c.xlsx'));
  // De un mes a otro cada una se reconoce por su gente, aunque se hayan subido en otro orden.
  const gente = { b: { nombre: 'FALCIONI JULIO CESAR', valor: 240000 }, c: { nombre: 'ALBELLA GUSTAVO', valor: 360000 } };
  const de = (mes, k, extra = {}) => crudo(`2026-${mes}`, `${k}${mes}.xlsx`, { ...gente[k], ...extra, extra: otra });
  const cruzados = correr([...crudo('2026-07', 'a07.xlsx'), ...de('07', 'c'), ...de('07', 'b'), ...crudo('2026-08', 'a08.xlsx'), ...de('08', 'b'), ...de('08', 'c')]);
  assert('…y el SAC teórico de cada uno junta sus propios meses', SAC(cruzados) === '20000,40000,60000' && cruzados.alerts.length === 0);
  const iguales = { nombre: 'FALCIONI JULIO CESAR' };
  assert('si la gente no alcanza para saber cuál es cuál, frena y pide la columna Empresa',
    /No se puede saber de qué empresa.*columna Empresa/.test(correr([...de('07', 'b', iguales), ...de('07', 'c', iguales), ...de('08', 'b', iguales), ...de('08', 'c', iguales)]).error));
  assert('con una sola empresa no se agrega nada a las filas', !('persona' in results.mes.rows[0]) && !('empresa' in results.mes.rows[0]));

  // El legajo se compara con la clave del cliente.
  const ceros = [...crudo('2026-07', 'julio.xlsx', { legajo: '007' }), ...crudo('2026-08', 'agosto.xlsx', { legajo: '7' })];
  assert('"007" en un mes y "7" en otro son el mismo empleado', SAC(correr(ceros)) === '20000');
  assert('salvo que el cliente diga lo contrario', SAC(correr(ceros, { legajoKeyMode: 'trim' })) === '10000');
}

// ── El mismo crudo en dos meses ───────────────────────────────────────────────
{
  const fila = (period, file, nro, op, valor, extra = {}) => ({ ...mkRow(period, '1', 'SANGUINETTI JAVIER', nro, op, valor), _fileName: file, ...extra });
  const crudo = (period, file, { suma = 600000, mes = 120000 } = {}) => [
    ...(suma === null ? [] : [fila(period, file, 1100, 'SUMA', suma)]),
    ...(mes === null ? [] : [fila(period, file, 1100, '', mes)]),
  ];
  const correr = filas => ctrl.run(filas, [], { period: '2026-08' });

  const mal = correr([...crudo('2026-07', 'a.xlsx'), ...crudo('2026-08', 'b.xlsx').reverse()]);
  assert('el mismo crudo cargado en dos meses frena, y nombra los dos',
    /mismo crudo cargado en dos meses/.test(mal.error) && /«a\.xlsx» \(Julio 2026\)/.test(mal.error) && /«b\.xlsx» \(Agosto 2026\)/.test(mal.error));
  const sano = correr([...crudo('2026-07', 'a.xlsx'), ...crudo('2026-08', 'b.xlsx', { suma: 720000 })]);
  assert('el mismo sueldo en dos meses, con el acumulado que avanza, no frena ni avisa', !sano.error && sano.alerts.length === 0);
  const quieto = correr([...crudo('2026-07', 'a.xlsx', { mes: 0 }), ...crudo('2026-08', 'b.xlsx', { mes: 0 })]);
  assert('dos meses sin movimiento traen lo mismo y está bien', !quieto.error && quieto.alerts.length === 0);
  const sinSuma = correr([...crudo('2026-07', 'a.xlsx', { suma: null }), ...crudo('2026-08', 'b.xlsx', { suma: null })]);
  assert('sin el acumulado en el archivo no se puede asegurar: avisa y sigue',
    !sinSuma.error && sinSuma.alerts.length === 1 && /mismos importes.*dos meses/.test(sinSuma.alerts[0].text));
  const otroAnio = correr([...crudo('2025-08', 'a.xlsx'), ...crudo('2026-08', 'b.xlsx')]);
  assert('con un año de diferencia tampoco se asegura', !otroAnio.error && otroAnio.alerts.some(a => /mismos importes/.test(a.text)));
}

// ── Importes con más de dos decimales ─────────────────────────────────────────
{
  const filas = [1100, 1101, 1107, 1108, 1109].flatMap(nro => [
    mkRow('2026-08', '1', 'SANGUINETTI JAVIER', nro, 'SUMA', 100.0049), mkRow('2026-08', '1', 'SANGUINETTI JAVIER', nro, '', 10.0049)]);
  const r = ctrl.run(filas, [], { period: '2026-08' });
  assert('el TOTAL se redondea una sola vez: con cuatro decimales no aparece una diferencia que no existe',
    r.datos.rows[0].total === 550.05 && r.datos.rows[0].leidoCrudo === 550.05 && !r.checks.issues.some(i => i.type === 'reconciliacion'));
}

// ── Importes en texto, y los que no se pueden leer ────────────────────────────
{
  const XLSX = globalThis.XLSX;
  const H = ['Legajo', 'Apellido y Nombre', 'CUIL', 'Ingreso', 'Egreso', 'Nro', 'Acumulador', 'Operacion', 'Valor', 'Empresa'];
  const fila = (legajo, nombre, nro, op, valor) => [legajo, nombre, null, null, null, nro, '', op, valor, null];
  const libro = filas => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([H, ...filas]), 'Hoja1');
    return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  };
  const leer = (buf, period = '2026-08') => {
    const p = parseAcumuladores(buf);
    return { ...p, filas: p.parsedRows.map(r => ({ ...r, _period: period, _fileName: `${period}.xlsx` })) };
  };

  const textos = leer(libro([fila('1', 'SANGUINETTI JAVIER', 1100, null, '1.234,56'), fila('1', 'SANGUINETTI JAVIER', 1101, null, '1.500')]));
  assert('un valor en texto se lee como lo escribe Axton', textos.parsedRows.map(r => r.valor).join() === '1234.56,1500'
    && !textos.parseMetadata.warnings);
  const tabla = [H, ...[fila('1', 'SANGUINETTI JAVIER', 1100, '', '1.234,56')]].map(r => `<tr>${r.map(c => `<td>${c ?? ''}</td>`).join('')}</tr>`).join('');
  const html = new TextEncoder().encode(`<span>BANFIELD SA - Acumuladores</span><table>${tabla}</table>`).buffer;
  assert('y en el .xls de Axton, con el título del reporte arriba', parseAcumuladores(html).parsedRows[0].valor === 1234.56);

  // El equipo guarda adelante una tabla dinámica: se lee la hoja que tiene el crudo, y la muestra es de esa misma hoja.
  const conDinamica = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(conDinamica, XLSX.utils.aoa_to_sheet([['Suma de Valor', 'Etiquetas'], ['Etiquetas', '1100'], ['1', 5]]), 'Dinamica');
  XLSX.utils.book_append_sheet(conDinamica, XLSX.utils.aoa_to_sheet([H, fila('1', 'SANGUINETTI JAVIER', 1100, null, 900)]), 'Crudo');
  const dos = XLSX.write(conDinamica, { type: 'array', bookType: 'xlsx' });
  assert('con otra hoja adelante se lee la que trae Legajo, Nro y Valor, y se dice cuál', parseAcumuladores(dos).parsedRows[0].valor === 900
    && /se leyó sólo .*Crudo/.test(parseAcumuladores(dos).parseMetadata.warnings.join()) && detectHeaders(dos).headers[0] === 'Legajo');
  let web = '';
  try { parseAcumuladores(new TextEncoder().encode('<html xmlns:x="urn"><frameset rows="*"></frameset></html>').buffer); } catch (e) { web = e.message; }
  assert('la página web de Excel sin datos dice qué hacer', /página web que exporta Axton y no trae los datos/.test(web));

  const roto = leer(libro([
    fila('1', 'SANGUINETTI JAVIER', 1100, 'SUMA', 600000), fila('1', 'SANGUINETTI JAVIER', 1100, null, 'S/D'), fila('1', 'SANGUINETTI JAVIER', 1150, null, 300),
    fila('2', 'FALCIONI JULIO CESAR', 1100, 'SUMA', 600000), fila('2', 'FALCIONI JULIO CESAR', 1100, null, 120000),
  ]));
  assert('el que no se puede leer queda sin dato y con su celda',
    roto.parsedRows[1].valor === null && roto.parsedRows[1].unreadable[0].ref === 'I3' && /celda I3 «S\/D»/.test(roto.parseMetadata.warnings[0]));
  const res = ctrl.run(roto.filas, [], { period: '2026-08' });
  const [mal, bien] = res.mes.rows;
  assert('lo que depende de él no se calcula: ni el bruto, ni el SAC teórico, ni el acumulado del año',
    mal.brutoGanancias === null && mal.sacTeorico === null && res.datos.rows[0].brutoGanancias === null && res.datos.rows[0].total === null);
  assert('lo demás sí', mal.retenciones === 300 && bien.sacTeorico === 10000 && res.datos.rows[1].total === 720000);
  assert('es un caso para revisar con su celda, y el legajo no dice "sin movimiento"',
    res.checks.issues.some(i => i.type === 'importeIlegible' && i.legajo === '1' && /celda I3/.test(i.what))
    && !res.checks.issues.some(i => i.type === 'sinMovimiento' || i.type === 'sacNoCalculado'));
  const resumenRoto = ctrl.summarize(res);
  assert('la tarjeta lo dice', /1 con importes que no se pueden leer/.test(resumenRoto.headline));
  assert('en el Resumen, uno completo y uno sin comparar', resumenRoto.resumen.bridge.steps.map(p => p.amount).join() === '2,1,1,0');

  // En un mes anterior sólo pesa si entra en la doceava.
  const julio = v => leer(libro([fila('1', 'SANGUINETTI JAVIER', 1100, null, 120000), fila('1', 'SANGUINETTI JAVIER', v, null, '#N/D')]), '2026-07').filas;
  const agosto = leer(libro([fila('1', 'SANGUINETTI JAVIER', 1100, null, 120000)])).filas;
  const con = ctrl.run([...julio(1120), ...agosto], [], { period: '2026-08' });
  assert('un importe ilegible de un mes anterior deja sin SAC teórico, con el archivo donde está',
    con.mes.rows[0].sacTeorico === null && con.mes.rows[0].brutoGanancias === 120000
    && con.checks.issues.some(i => i.type === 'importeIlegible' && /«2026-07\.xlsx»/.test(i.what)));
  const sin = ctrl.run([...julio(1150), ...agosto], [], { period: '2026-08' });
  assert('si es de un concepto que no entra en la doceava, no cambia nada',
    sin.mes.rows[0].sacTeorico === 20000 && !sin.checks.issues.some(i => i.type === 'importeIlegible'));

  // El Excel que se descarga: vacío donde no se pudo leer, 0 donde el concepto no existe.
  const hojas = {};
  globalThis.window = { ExcelJS: ExcelJSmod.default ?? ExcelJSmod };
  globalThis.Blob = class { constructor(p) { this.p = p; } };
  globalThis.URL.createObjectURL = b => { globalThis.__bajado = b.p[0]; return 'x'; };
  globalThis.URL.revokeObjectURL = () => {};
  document.createElement = () => ({ click() {}, style: {}, remove() {} });
  document.body = { appendChild() {}, removeChild() {} };
  await exportAcumuladoresToXlsx(res);
  const wb = XLSX.read(globalThis.__bajado, { type: 'array' });
  for (const n of wb.SheetNames) hojas[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null });
  hojas['08-2026'].splice(0, 2);   // el logo y la línea de arriba (D-216)
  const col = (hoja, t) => hojas[hoja][0].indexOf(t);
  const bruto = col('08-2026', 'Bruto para ganancias'), sac = col('08-2026', 'SAC TEÓRICO');
  assert('en el Excel, la celda del importe ilegible y su SAC teórico salen vacías, no en cero',
    hojas['08-2026'][1][bruto] === null && hojas['08-2026'][1][sac] === null && hojas['08-2026'][2][bruto] === 120000);
  assert('y el TOTAL de esa columna también, en vez de dar de menos', hojas['08-2026'][3][bruto] === null);
  assert('un concepto que el legajo no tiene sigue saliendo en 0', hojas['08-2026'][1][col('08-2026', 'Ret. sindicato')] === 0);
}

// ── Lectura del crudo contra la hoja DATOS ────────────────────────────────────
// El crudo no trae ningún total: se compara contra la suma de sus filas, hecha aparte.
{
  const chequeo = r => r.checks.coherenceChecks.find(c => /Lectura del crudo/.test(c.label));
  assert('dice cuántas filas leyó y el total de los dos lados', chequeo(results).ok
    && new RegExp(`3/3 · ${rows.filter(r => r._period === '2026-08').length} filas de Agosto 2026`).test(chequeo(results).detail));
  // El mismo código cargado en dos conceptos: el TOTAL lo suma dos veces.
  const repetido = ctrl.run(rows, [], { period: '2026-08', acumuladoresConfig: { codigos: { noRemGravado: 1100 } } });
  assert('puede fallar: con un código cargado en dos conceptos, el TOTAL no es lo que suma el crudo',
    !chequeo(repetido).ok && repetido.checks.issues.some(i => i.type === 'reconciliacion' && i.legajo === '1'));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
