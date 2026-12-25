// popVariacionesControl.test.js — Control "Variación entre quincenas" (POP · Axton)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/popVariacionesControl.test.js
//
// Lo que asegura, en orden de qué duele más si se rompe:
//   1. **Consolidación por legajo de los DOS Tabulados** (D-042): un legajo con
//      dos liquidaciones en la misma quincena suma horas e importe ANTES de
//      dividir. Si se pisara, el valor hora de todo empleado con doble paga
//      saldría calculado sobre una sola de sus pagas.
//   2. `null` ≠ 0: sin el concepto liquidado el valor hora es `—`, no 0,00, y
//      no cuenta como "sin variación".
//   3. Alta y Baja salen de las FECHAS, no de la presencia en un archivo — el
//      caso real que el prototipo marcaba como baja inexistente.
//   4. El control contra el reporte de Axton: qué cuenta como diferencia,
//      incluido el "0 vs —" que Axton completa con cero.
//   5. Cada rama de `{ error }`, y la entrada del registry.
//
// Datos 100% inventados (legajos '1'/'2'/'3', apellidos Sanguinetti/Falcioni/Lucchetti).

globalThis.document = { addEventListener: () => {} };

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
import * as XLSX from 'xlsx';
globalThis.XLSX = XLSX;

const { runPopVariaciones, summarizePopVariaciones, estadoDePop, DEFAULT_POP_VARIACIONES_CONFIG } =
  await import('./js/controls/popVariaciones.js');
const { parseVariacAxton } = await import('./js/parsers/popVariacParser.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// ── Moldes de fila, como los devuelve el parser del Tabulado de Axton ─────────
// `cant_1010` / `imp_1010` son el par Cant/Imp del concepto; `neto_imp` es el
// importe del par Neto. Las claves `ingreso` / `egreso` existen porque el
// archivo trae esas columnas — cuando no las trae, el parser NO las emite, y en
// eso se apoya el caso de "columna que no está" de más abajo.
const LIQ_1RA = '1er Quincena c/sobregiro Julio 2026 (1era Quincena 07-2026) - (v)';
const LIQ_2DA = '2da Quincena c/ sobregiro Julio 2026 (2da Quincena 07-2026) - (v)';

function fila({ legajo, nombre = 'Sanguinetti Javier', cant = null, imp = null, neto = null,
                cbu = '0170099220000012345678', ingreso = '2015-09-01', egreso = null, liq = LIQ_2DA }) {
  return {
    esTotalGeneral: false, legajo, apellido_nombre: nombre, cuil: '20111111112',
    ingreso, egreso, cbu, banco: 'Banco', centro_costo: 'CC1', liquidacion: liq,
    cant_1010: cant, imp_1010: imp, neto_cant: null, neto_imp: neto,
  };
}
function totalGeneral({ cant, imp }) {
  return { esTotalGeneral: true, legajo: null, cant_1010: cant, imp_1010: imp, neto_imp: null };
}

const mappingBase = { legajoKeyMode: 'sin_ceros', period: '2026-07' };
const correr = (prev, act, extra = {}) => runPopVariaciones(prev, [], {
  ...mappingBase, tab_actRows: act, ...extra,
});

// ── 1. Coincidencia total ────────────────────────────────────────────────────

{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, neto: 500000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, neto: 600000 })];
  const r = correr(prev, act);
  const f = r.rows[0];
  assert('valor hora = importe ÷ cantidad en cada quincena',
    Math.abs(f.vhAnterior - 1000) < 0.01 && Math.abs(f.vhActual - 1000) < 0.01);
  assert('mismo valor hora en las dos quincenas → MOD = N y variación 0',
    f.mod === 'N' && f.dif === 0 && f.pct === 0);
  assert('el Neto informado es el de la quincena ACTUAL', f.neto === 600000);
  assert('el CBU igual en las dos quincenas → MOD CBU = N', f.modCbu === 'N');
  assert('la quincena y el período salen del propio archivo, no del mapping',
    r.periodos.anterior.corta === '1ª quinc. 07/2026' && r.periodos.actual.corta === '2ª quinc. 07/2026');
  assert('sin el reporte de Axton el status es info y no compara nada',
    summarizePopVariaciones(r).status === 'info' && summarizePopVariaciones(r).unitsTotal === null);
}

// ── 2. Variación de valor hora ───────────────────────────────────────────────

{
  const prev = [fila({ legajo: '1', cant: 100, imp: 100000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 100, imp: 110000 })];
  const r = correr(prev, act);
  const f = r.rows[0];
  assert('valor hora que sube → MOD = S y variación = actual − anterior',
    f.mod === 'S' && Math.abs(f.dif - 100) < 0.01);
  assert('el porcentaje se calcula sobre el valor hora anterior', Math.abs(f.pct - 10) < 0.01);
  assert('el resumen cuenta 1 legajo con variación', r.summary.conVariacion === 1);
}

// ── 3. Consolidación: un legajo con DOS liquidaciones en la misma quincena ────
//
// El bug más caro del repo (D-042). El Tabulado trae una fila por liquidación:
// este legajo cobró 40 hs por 40.000 en una y 50 hs por 50.000 en la otra. El
// valor hora es (40.000+50.000) ÷ (40+50) = 1.000. Si la última pisara a la
// primera, saldría 50.000 ÷ 50 = 1.000 igual… así que el caso se arma con
// valores hora distintos por liquidación, donde pisar SÍ cambia el resultado:
// 30 hs a 1.000 + 60 hs a 1.150 → consolidado 1.100, pisando 1.150.

{
  const prev = [fila({ legajo: '1', cant: 90, imp: 99000, liq: LIQ_1RA })];
  const act  = [
    fila({ legajo: '1', cant: 30, imp: 30000, neto: 200000 }),   // liquidación mensual
    fila({ legajo: '1', cant: 60, imp: 69000, neto: 300000 }),   // segunda paga del mismo legajo
  ];
  const r = correr(prev, act);
  const f = r.rows[0];
  assert('las horas y el importe se SUMAN entre liquidaciones antes de dividir (1.100, no 1.150)',
    Math.abs(f.vhActual - 1100) < 0.01);
  assert('el neto también se suma entre liquidaciones (200.000 + 300.000)', f.neto === 500000);
  assert('con las dos pagas sumadas el valor hora no varía contra la quincena anterior', f.mod === 'N');
  assert('el legajo cuenta UNA vez, no una por liquidación', r.rows.length === 1 && r.summary.total === 1);
}

// ── 4. `null` no es 0: sin concepto liquidado no hay valor hora ───────────────

{
  const prev = [fila({ legajo: '1', cant: null, imp: null, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000 })];
  const r = correr(prev, act);
  const f = r.rows[0];
  assert('sin el concepto liquidado el valor hora es null (se muestra «—»), no 0',
    f.vhAnterior === null);
  assert('sin los dos valores hora no hay MOD ni variación: nada se completa con 0,00',
    f.mod === '—' && f.dif === null && f.pct === null);
  assert('el legajo sin valor hora no cuenta como "sin variación"',
    r.summary.sinVariacion === 0 && r.summary.sinValorHora === 1);
}

{
  const prev = [fila({ legajo: '1', cant: 0, imp: 0, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000 })];
  assert('con 0 horas liquidadas tampoco hay valor hora (no se divide por cero)',
    correr(prev, act).rows[0].vhAnterior === null);
}

// ── 5. Alta y Baja salen de las FECHAS, no de la presencia ───────────────────
//
// El caso real de julio 2026: un legajo liquidó sólo en la 1ª quincena y no
// tiene fecha de egreso. Por presencia sería "Baja = S" y Axton no lo marca ni
// alta ni baja: no se fue, no liquidó horas.

{
  const prev = [
    fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA }),
    fila({ legajo: '2', cant: 80, imp: 80000, liq: LIQ_1RA, nombre: 'Falcioni Julio' }),
  ];
  const act = [fila({ legajo: '1', cant: 80, imp: 80000 })];
  const r = correr(prev, act);
  const soloEnAnterior = r.rows.find(x => x.legajo === '2');
  assert('un legajo que liquidó sólo en la quincena anterior y sin fecha de egreso NO es baja',
    soloEnAnterior.baja === 'N' && soloEnAnterior.alta === 'N');
  assert('…y queda listado como "sólo en una quincena"',
    soloEnAnterior.soloEn === 'anterior' && r.summary.soloAnterior === 1);
  assert('sigue apareciendo en el reporte (con valor hora sólo de la quincena que liquidó)',
    soloEnAnterior.vhAnterior !== null && soloEnAnterior.vhActual === null);
}

{
  // Ingreso y egreso DENTRO de la 2ª quincena de julio (16 al 31).
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [
    fila({ legajo: '1', cant: 80, imp: 80000, egreso: '2026-07-20' }),
    fila({ legajo: '3', cant: 40, imp: 40000, nombre: 'Lucchetti Ema', ingreso: '2026-07-18' }),
  ];
  const r = correr(prev, act);
  assert('egreso dentro de la quincena actual → Baja = S',
    r.rows.find(x => x.legajo === '1').baja === 'S');
  assert('ingreso dentro de la quincena actual → Alta = S',
    r.rows.find(x => x.legajo === '3').alta === 'S');
  assert('el resumen cuenta la alta y la baja', r.summary.altas === 1 && r.summary.bajas === 1);
}

{
  // Ingreso en la 1ª quincena del mismo mes: NO es alta de la 2ª.
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA, ingreso: '2026-07-03' })];
  const act  = [fila({ legajo: '1', cant: 80, imp: 80000, ingreso: '2026-07-03' })];
  assert('un ingreso de la 1ª quincena no es alta de la 2ª (el rango es 16 al 31)',
    correr(prev, act).rows[0].alta === 'N');
}

{
  // El archivo sin la columna Egreso: la clave no viene en la fila.
  const sinEgreso = (o) => { const f = fila(o); delete f.egreso; return f; };
  const prev = [sinEgreso({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [sinEgreso({ legajo: '1', cant: 80, imp: 80000 })];
  const f = correr(prev, act).rows[0];
  assert('si el Tabulado no trae la columna de egreso, Baja sale «—» y no «N»', f.baja === '—');
}

// ── 6. MOD CBU ───────────────────────────────────────────────────────────────

{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, cbu: '0170099220000011111111', liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 80, imp: 80000, cbu: '0170099220000022222222' })];
  assert('CBU distinto entre quincenas → MOD CBU = S', correr(prev, act).rows[0].modCbu === 'S');
}
{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, cbu: '', liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 80, imp: 80000 })];
  assert('CBU vacío en un lado → MOD CBU «—», no «N»', correr(prev, act).rows[0].modCbu === '—');
}

// ── 7. Sumas contra la fila TOTAL GENERAL ────────────────────────────────────

{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA }), totalGeneral({ cant: 80, imp: 80000 })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000 }), totalGeneral({ cant: 90, imp: 90000 })];
  const r = correr(prev, act);
  assert('la fila TOTAL GENERAL no cuenta como un legajo más', r.summary.total === 1);
  assert('el chequeo de sumas contra el archivo da OK cuando cierra',
    r.checks.filter(c => c.label.startsWith('Concepto 1010 cierra')).every(c => c.ok));
}
{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA }), totalGeneral({ cant: 80, imp: 99999 })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000 }), totalGeneral({ cant: 90, imp: 90000 })];
  const r = correr(prev, act);
  assert('si la suma calculada no coincide con TOTAL GENERAL, el chequeo sale en rojo',
    r.checks.some(c => c.label.includes('(anterior)') && !c.ok));
}

// ── 8. Los dos archivos en orden invertido / de la misma quincena ─────────────

{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_2DA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, liq: LIQ_1RA })];
  const r = correr(prev, act);
  assert('archivos en orden invertido: avisa y NO traba',
    !r.error && r.checks.some(c => c.label === 'Orden de los dos Tabulados' && !c.ok));
}
{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_2DA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, liq: LIQ_2DA })];
  const r = correr(prev, act);
  assert('los dos archivos de la misma quincena: avisa y NO traba',
    !r.error && r.checks.some(c => c.label === 'Orden de los dos Tabulados' && !c.ok));
}

// ── 9. El control contra el reporte de variaciones de Axton ──────────────────

const axtonRow = (o) => ({
  legajo: '1', apellido_nombre: 'Sanguinetti Javier', vh_anterior: 1000, vh_actual: 1000,
  mod: 'N', variacion: null, pct_variacion: null, mod_cbu: 'N',
  puesto_anterior: 'M100', puesto_actual: 'M100', mod_puesto: 'N',
  alta: 'N', baja: 'N', neto: 600000, ...o,
});

{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, neto: 600000 })];
  const r = correr(prev, act, { variacRows: [axtonRow({})] });
  const s = summarizePopVariaciones(r);
  assert('coincidencia total contra Axton: status success y 0 diferencias',
    s.status === 'success' && r.control.difs.length === 0 && r.control.comparados === 1);
  assert('la unidad del semáforo es el legajo comparado',
    s.unit === 'legajo' && s.unitsTotal === 1 && s.unitsWithDiff === 0);
}

{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, neto: 600000 })];
  // Axton informa el valor hora redondeado a 2 decimales: 1.000,004 no es una
  // diferencia (tolerancia 0,02) y el neto redondeado a entero tampoco (± 1).
  const r = correr(prev, act, { variacRows: [axtonRow({ vh_actual: 1000.004, neto: 600000.4 })] });
  assert('el redondeo de Axton (2 decimales en VH, entero en Neto) no es una diferencia',
    r.control.difs.length === 0);
}

{
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, neto: 600000 })];
  const r = correr(prev, act, { variacRows: [axtonRow({ vh_actual: 1200, mod: 'S', neto: 700000 })] });
  const s = summarizePopVariaciones(r);
  assert('valor hora, MOD y Neto distintos: 3 campos con diferencia en un legajo',
    r.control.difs.length === 1 && r.control.difs[0].campos.length === 3);
  assert('con diferencias el status es warning y el legajo cuenta una vez',
    s.status === 'warning' && s.unitsWithDiff === 1);
}

{
  // Lo que Axton completa con 0 donde el Tabulado no trae neto: es una
  // diferencia a propósito ("0,00 vs —"), no un cero silencioso.
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, neto: null })];
  const r = correr(prev, act, { variacRows: [axtonRow({ neto: 0 })] });
  const dif = r.control.difs[0]?.campos.find(c => c.campo === 'Neto');
  assert('Axton en 0 y el Tabulado sin dato SÍ es diferencia, y se muestra "0,00 vs —"',
    !!dif && dif.generado === '—');
}

{
  // El `-` de Axton (columna que no corresponde) llega como null del parser y
  // no se lee como 'N'.
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, neto: 600000 })];
  const r = correr(prev, act, { variacRows: [axtonRow({ baja: null })] });
  const dif = r.control.difs[0]?.campos.find(c => c.campo === 'Baja');
  assert('el guión de Axton se compara como «—» y difiere de un «N» generado',
    !!dif && dif.axton === '—' && dif.generado === 'N');
}

{
  // Legajos en un solo lado: se listan, no se comparan.
  const prev = [fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, neto: 600000 })];
  const r = correr(prev, act, { variacRows: [axtonRow({}), axtonRow({ legajo: '9' })] });
  assert('un legajo que está en el reporte de Axton y no en los Tabulados se lista aparte',
    r.control.soloAxton.length === 1 && r.control.comparados === 1);
}

{
  // '007' y '7' son el mismo empleado con la clave por default del cliente.
  const prev = [fila({ legajo: '007', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [fila({ legajo: '7',   cant: 80, imp: 80000, neto: 600000 })];
  const r = correr(prev, act, { variacRows: [axtonRow({ legajo: '0007' })] });
  assert('los ceros a la izquierda no parten un legajo en dos ni en el cruce ni contra Axton',
    r.rows.length === 1 && r.control.comparados === 1 && r.control.soloAxton.length === 0);
}

// ── 9a. El lector del reporte de Axton: primero viene la quincena ACTUAL ─────

{
  const serial = (anio, mes) => Date.UTC(anio, mes - 1, 1) / 86400000 + 25569;
  const leer = (p1, p2, neto = 'Neto') => {
    const mm = ([anio, mes]) => `Puesto ${String(mes).padStart(2, '0')}/${anio}`;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Legajo', 'Apellido y Nombre', serial(...p1), serial(...p2), 'MOD', 'Variación', '% Varicación', 'MOD CBU',
        mm(p1), mm(p2), 'MOD Puesto', 'Alta', 'Baja', ...(neto ? [neto] : [])],
      ['1', 'SANGUINETTI JAVIER', 1200, 1000, 'S', -200, -20, 'N', 'M200', 'M100', 'S', 'N', 'N', ...(neto ? [600000] : [])],
    ]), 'Variac');
    return parseVariacAxton(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  };
  const par = ({ parsedRows: [f] }) => [f.vh_anterior, f.vh_actual, f.puesto_anterior, f.puesto_actual].join();
  const real = leer([2026, 11], [2026, 10]);
  assert('el reporte de Axton trae primero lo actual: valor hora y puesto', par(real) === '1000,1200,M100,M200');
  assert('…y los períodos salen igual', real.parseMetadata.periodoAnterior === '10/2026' && real.parseMetadata.periodoActual === '11/2026');
  assert('las dos quincenas del mismo mes: vale el mismo orden', par(leer([2026, 11], [2026, 11])) === '1000,1200,M100,M200');
  assert('si el encabezado dice que lo anterior viene primero, manda el encabezado',
    par(leer([2025, 12], [2026, 1])) === '1200,1000,M200,M100');
  assert('…y se avisa que el Neto puede ser el de la otra quincena', /al revés que siempre/.test(leer([2025, 12], [2026, 1]).parseMetadata.warnings.join()));
  assert('"Neto" y "Netos" son la misma columna: no se avisa', !real.parseMetadata.warnings
    && !leer([2026, 11], [2026, 10], 'Netos').parseMetadata.warnings);
  assert('…y otro título en su lugar sí se avisa', /columna 14 .*"Bruto"/.test(leer([2026, 11], [2026, 10], 'Bruto').parseMetadata.warnings.join()));

  const r = correr([fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })],
    [fila({ legajo: '1', cant: 90, imp: 108000, neto: 600000 })], { variacRows: real.parsedRows });
  assert('un aumento bien informado por Axton no es una diferencia', r.control.comparados === 1 && r.control.difs.length === 0);
  const sinNeto = leer([2026, 11], [2026, 10], null);
  assert('sin la columna Neto el reporte se lee y se avisa', par(sinNeto) === '1000,1200,M100,M200' && !('neto' in sinNeto.parsedRows[0])
    && /no trae la columna Neto/.test(sinNeto.parseMetadata.warnings.join()));
  const r2 = correr([fila({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })],
    [fila({ legajo: '1', cant: 90, imp: 108000, neto: 600000 })], { variacRows: sinNeto.parsedRows });
  assert('…y el Neto no cuenta como diferencia', r2.control.comparados === 1 && r2.control.difs.length === 0);
  assert('…pero el control no sale en verde: el Neto no se miró', summarizePopVariaciones(r2).semaforoFloor === 'warn' && /Neto no se comparó/.test(summarizePopVariaciones(r2).warnText));
}

// ── 9b. Verde sólo si se compararon todos ────────────────────────────────────
//
// Por qué Axton deja legajos afuera de su reporte está sin resolver (§8 de la
// spec): no se los da por diferencia, pero tampoco por aprobados.

{
  const prev = ['1', '2', '3'].map(l => fila({ legajo: l, cant: 80, imp: 80000, liq: LIQ_1RA }));
  const act  = ['1', '2', '3'].map(l => fila({ legajo: l, cant: 90, imp: 90000, neto: 600000 }));
  const con = (...legajos) => summarizePopVariaciones(
    correr(prev, act, { variacRows: legajos.map(legajo => axtonRow({ legajo })) }));

  const todos = con('1', '2', '3');
  assert('los tres comparados y sin diferencias: verde', semaforoTierOf(todos) === 'ok' && !todos.warnText);

  const uno = con('1');
  assert('Axton trae 1 de 3: amarillo, sin contarlos como diferencia',
    semaforoTierOf(uno) === 'warn' && uno.unitsWithDiff === 0 && uno.unitsUncompared === 2);
  assert('…y el titular dice cuántos quedaron sin comparar y de qué lado',
    /2 sin comparar \(2 no están en el reporte de Axton\)/.test(uno.headline));
  assert('…y el tablero los muestra aparte de los que coinciden',
    uno.resumen.bridge.steps.find(x => x.label === 'Sin comparar')?.amount === 2);

  const ninguno = con('71', '72');
  assert('ningún legajo en común: "Sin controlar", no verde',
    semaforoTierOf(ninguno) === 'unchecked' && /Ningún legajo del reporte de Axton/.test(ninguno.headline));

  assert('sin el reporte de Axton, que es opcional, no se penaliza',
    semaforoTierOf(summarizePopVariaciones(correr(prev, act))) === 'info');
}

// ── 9c. Quien liquidó en una sola quincena (D-185) ───────────────────────────
//
// Axton escribe su único valor hora como «actual» aunque sea de la quincena anterior, y la Baja con un guión.

{
  const prev = ['1', '2'].map(l => fila({ legajo: l, cant: 80, imp: 80000, liq: LIQ_1RA }));
  const act  = [fila({ legajo: '1', cant: 90, imp: 90000, neto: 600000 })];
  const deAxton = o => axtonRow({ legajo: '2', vh_anterior: null, mod: null, baja: null, neto: null, ...o });
  const con = o => correr(prev, act, { variacRows: [axtonRow({}), deAxton({ mod_cbu: null, ...o })] });

  const r = con({});
  const s = summarizePopVariaciones(r);
  assert('el que cobró sólo la quincena anterior no es una diferencia por el valor hora ni por la Baja', r.control.difs.length === 0);
  assert('…queda sin comparar: ni diferencia ni coincidencia', r.control.unaQuincena?.join() === '2' && r.control.coinciden === 1
    && semaforoTierOf(s) === 'warn' && s.unitsWithDiff === 0 && s.unitsUncompared === 1);
  assert('…con el motivo en el titular y en el tablero', /1 sin comparar \(1 liquidó en una sola quincena\)/.test(s.headline)
    && s.resumen.bridge.steps.find(x => x.label === 'Sin comparar')?.note === '1 liquidó en una sola quincena');
  assert('…y en la planilla sale en «Sin comparar»', estadoDePop(r.rows.find(x => x.legajo === '2'),
    { control: r.control, conDifAxton: new Set(), soloGenerado: new Set(r.control.unaQuincena) }) === 'sinComparar');

  const conDif = con({ alta: 'S' }).control;
  assert('lo demás se sigue comparando: un Alta distinta es diferencia, y es la única', !conDif.unaQuincena
    && conDif.difs.length === 1 && conDif.difs[0].campos.map(c => c.campo).join() === 'Alta');

  const soloActual = vh_actual => correr([prev[0]], [act[0], fila({ legajo: '2', cant: 80, imp: 80000, neto: 600000 })],
    { variacRows: [axtonRow({}), deAxton({ vh_actual, neto: 600000, mod_cbu: null })] }).control;
  assert('al que cobró sólo la quincena actual se le compara ese valor hora', soloActual(1300).difs[0]?.campos.map(c => c.campo).join() === 'VH actual'
    && soloActual(1000).difs.length === 0 && soloActual(1000).unaQuincena?.join() === '2');
  assert('…y al que cobró sólo la anterior, el mismo «actual» de Axton', con({ vh_actual: 1300 }).control.difs[0]?.campos.map(c => c.campo).join() === 'VH actual');

  const vieja = structuredClone(r); delete vieja.control.unaQuincena;
  assert('una corrida guardada sin esa lista se sigue leyendo', summarizePopVariaciones(vieja).unitsUncompared === 0);
}

// ── 10. Las ramas de error ───────────────────────────────────────────────────

{
  const act = [fila({ legajo: '1', cant: 90, imp: 90000 })];
  assert('sin el Tabulado de la quincena anterior: error de negocio, no excepción',
    /anterior/i.test(correr([], act).error || ''));
  assert('sin el Tabulado de la quincena actual: error de negocio',
    /actual/i.test(correr(act, []).error || ''));
  assert('sin código de concepto: error que dice dónde completarlo',
    /Concepto del valor hora/.test(correr(act, act, { popVariacionesConfig: { valorHoraCode: '' } }).error || ''));
  const rSinConcepto = correr(act, act, { popVariacionesConfig: { valorHoraCode: '9999' } });
  assert('con un código que no está en los archivos: error que nombra el código',
    /9999/.test(rSinConcepto.error || ''));
  assert('un error de negocio se resume como status error, sin unidad que contar',
    summarizePopVariaciones(rSinConcepto).status === 'error'
    && summarizePopVariaciones(rSinConcepto).unitsTotal === null);
}

// ── 11. El código de concepto es configurable por cliente (D-035/D-039) ──────

{
  const fila2000 = (o) => {
    const f = fila(o);
    f.cant_2000 = f.cant_1010; f.imp_2000 = f.imp_1010;
    delete f.cant_1010; delete f.imp_1010;
    return f;
  };
  const prev = [fila2000({ legajo: '1', cant: 80, imp: 80000, liq: LIQ_1RA })];
  const act  = [fila2000({ legajo: '1', cant: 90, imp: 90000 })];
  const r = correr(prev, act, { popVariacionesConfig: { valorHoraCode: '2000' } });
  assert('el valor hora se puede derivar de otro código si el cliente renumeró',
    !r.error && Math.abs(r.rows[0].vhActual - 1000) < 0.01 && r.conceptCode === '2000');
  assert('la semilla del módulo sigue siendo 1010', DEFAULT_POP_VARIACIONES_CONFIG.valorHoraCode === '1010');
}

// ── 12. La entrada del registry ──────────────────────────────────────────────

{
  const c = CONTROL_REGISTRY.pop_variaciones;
  assert('el control está en el registry', !!c);
  assert('no usa el Tabulado como pivote', c.tabRequired === false);
  assert('el primer archivo es el Tabulado de la quincena anterior',
    c.additionalFiles[0].key === 'tab_prev' && c.additionalFiles[0].fileType === 'tab_axton_prev_file');
  assert('el segundo es el Tabulado de la quincena actual',
    c.additionalFiles[1].key === 'tab_act' && c.additionalFiles[1].fileType === 'tab_axton_file');
  assert('el reporte de Axton es el tercero y es opcional',
    c.additionalFiles[2].key === 'variac' && c.additionalFiles[2].optional === true);
  assert('se ofrece sólo a POP', c.scope === 'cliente' && c.scopeMeta.clients.join() === 'POP');
  assert('la config del concepto le llega al control por mappingKey',
    c.config[0].mappingKey === 'popVariacionesConfig');
}

// ── 13. Una liquidación que no se puede leer (F-1, D-184) ─────────────────────
{
  const { parseTabAxton } = await import('./js/parsers/tabAxtonParser.js');
  // Por el lector de verdad: es el que deja la celda en `null`.
  const leer = (liq, ...liquidaciones) => {
    const ws = XLSX.utils.aoa_to_sheet([['Legajo', 'Apellido y Nombre', 'liquidacion', '1010 - Horas', null, 'Neto', null],
      [null, null, null, 'Cant', 'Imp', 'Cant', 'Imp'],
      ...liquidaciones.map(([cant, imp, neto]) => ['1', 'SANGUINETTI JAVIER', liq, cant, imp, null, neto])]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Hoja1');
    return parseTabAxton(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })).parsedRows;
  };
  const prev = leer(LIQ_1RA, [100, 500000, 400000]);
  const sano = correr(prev, leer(LIQ_2DA, [80, 400000, 300000], [20, 100000, 100000]));
  assert('con las dos liquidaciones legibles el valor hora no varía', sano.rows[0].mod === 'N' && !sano.rows[0].horasIlegibles);
  for (const [que, segunda] of [['las horas', ['S/D', 100000, 100000]], ['el importe', [20, '#N/A', 100000]]]) {
    const r = correr(prev, leer(LIQ_2DA, [80, 400000, 300000], segunda));
    assert(`si no se leen ${que} de una liquidación no hay valor hora ni aumento inventado`,
      r.rows[0].vhActual === null && r.rows[0].mod === '—' && r.rows[0].pct === null && r.summary.conVariacion === 0);
    assert('…y se dice por qué, en el titular y en las observaciones',
      /1 con un dato vacío porque el del Tabulado no se puede leer/.test(summarizePopVariaciones(r).headline)
      && r.observaciones.some(o => /hay un valor que no se puede leer/.test(o.what)) && !r.observaciones.some(o => /no liquidó el concepto/.test(o.why)));
  }
  const neto = correr(prev, leer(LIQ_2DA, [80, 400000, 300000], [20, 100000, 'S/D']));
  // Con el reporte de Axton también vacío ahí, los dos lados dicen «—»: eso no es coincidir.
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const contra = (act, o) => { const r = correr(prev, act, { variacRows: [axtonRow({ vh_anterior: 5000, vh_actual: 5000, mod_cbu: null, alta: null, baja: null, ...o })] }); return [r.control, summarizePopVariaciones(r)]; };
  const [cSano, sSano] = contra(leer(LIQ_2DA, [100, 500000, 400000]), { neto: 400000 });
  assert('contra Axton, con todo legible coincide', cSano.coinciden === 1 && semaforoTierOf(sSano) === 'ok');
  const [cMal, sMal] = contra(leer(LIQ_2DA, [100, 500000, 400000], [0, 0, 'S/D']), { neto: null });
  assert('contra Axton, con el neto sin leer y vacío del otro lado: ni coincide ni da verde',
    cMal.coinciden === 0 && cMal.difs.length === 0 && semaforoTierOf(sMal) === 'warn' && sMal.unitsUncompared === 1 && sMal.headline.includes('1 sin comparar (1 con un importe que no se puede leer)'));
  assert('con un neto ilegible no sale el parcial, y el valor hora no se toca', neto.rows[0].neto === null && neto.rows[0].mod === 'N'
    && neto.observaciones.some(o => /Sin neto/.test(o.what)));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
