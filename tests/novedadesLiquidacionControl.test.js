// Contrato de Novedades vs Liquidación (N2 de specs/familia-novedades-axton.md,
// D-070), escrito como asserts ejecutables.
//
// Va por los parsers reales —expNovParser, tabAxtonReader y
// totalesConceptoParser— y no por filas fabricadas a mano: lo que se está
// fijando es el cruce sobre lo que esos lectores efectivamente emiten.
//
// TODOS los datos son inventados: legajos '1', '2', '3', '007', y los apellidos
// salen de la lista de jugadores de Banfield de CLAUDE.md. Un export de cliente
// no entra al repo ni como fixture.

globalThis.document = { addEventListener: () => {} };

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;

const { parseExpNov, mergeExpNov } = await import('./js/parsers/expNovParser.js');
const { readTabAxton } = await import('./js/parsers/tabAxtonReader.js');
const { readTotalesConcepto } = await import('./js/parsers/totalesConceptoParser.js');
const {
  runNovedadesLiquidacion, summarizeNovedadesLiquidacion,
  claveConcepto, buildCrucePlano, DEFAULT_NOV_LIQ_CONFIG, chequeoDelMes,
  notaDelTotal, estadoDeNovedad, buildFichasNovLiq,
} = await import('./js/controls/novedadesLiquidacion.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { computeSemaforoStatus } = await import('./js/controls/semaforo.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else { console.error('✗', desc); fail++; }
}

/** Arma un .xlsx en memoria a partir de filas crudas y el nombre de la hoja. */
function xlsxDe(sheetName, aoa) {
  const wb = XLSXmod.utils.book_new();
  XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(aoa), sheetName);
  return XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' });
}

const HOJA_NOV = 'd  axFiles HidalgoExpNov_1132_2';
const HOJA_TAB = 'Liquidaciones.20260731.101122.3';
const HOJA_TOT = 'totalesconcepto.20260731.1011';

/** El importador de novedades: legajo, nombre y una columna por concepto. */
function importador(aoa) {
  return xlsxDe(HOJA_NOV, aoa);
}

/** El Tabulado de Axton con pares Cant/Imp. */
function tabuladoConCantidades(conceptos, filas, totalGeneral) {
  const enc = ['Legajo', 'Apellido y Nombres', 'Liquidacion'];
  const sub = ['', '', ''];
  for (const c of conceptos) { enc.push(c, ''); sub.push('Cant', 'Imp'); }
  enc.push('Neto', '');
  sub.push('Cant', 'Imp');
  return xlsxDe(HOJA_TAB, [enc, sub, ...filas, totalGeneral]);
}

/** El Tabulado de Axton en la variante sólo importes (SIASA). */
function tabuladoSoloImportes(conceptos, filas, totalGeneral) {
  const enc = ['Legajo', 'Apellido y Nombres'];
  const sub = ['', ''];
  for (const c of conceptos) { enc.push(c); sub.push('Imp'); }
  enc.push('Neto');
  sub.push('Imp');
  return xlsxDe(HOJA_TAB, [enc, sub, ...filas, totalGeneral]);
}

/** Corre el control como lo hace el wizard: cada archivo con sus Rows y su Meta. */
function correr({ nov, tab, tot = null, config = {}, legajoKeyMode, period = '2026-07' }) {
  const n = parseExpNov(nov);
  const t = readTabAxton(tab);
  const c = tot ? readTotalesConcepto(tot) : null;
  return runNovedadesLiquidacion(n.parsedRows, [], {
    period,
    legajoKeyMode,
    novLiqConfig: { ...DEFAULT_NOV_LIQ_CONFIG(), ...config },
    importador: {}, importadorRows: n.parsedRows, importadorMeta: n.parseMetadata,
    tabAxton: {}, tabAxtonRows: t.parsedRows, tabAxtonMeta: t.parseMetadata,
    ...(c ? { totalizador: {}, totalizadorRows: c.parsedRows, totalizadorMeta: c.parseMetadata } : {}),
  });
}

const filaDe = (res, legajo, codigo) =>
  res.filas.find(f => f.legajo === legajo && f.codigo === codigo);

// ── 1. La entrada del registry ───────────────────────────────────────────────
{
  const ctrl = CONTROL_REGISTRY.novedades_liquidacion;
  assert('el control está en el registry', !!ctrl);
  assert('es scope "sistema" de Axton',
    ctrl.scope === 'sistema' && ctrl.scopeMeta.sourceSystems.join(',') === 'axton');
  assert('no pide el Tabulado por el casillero principal: entra como archivo adicional',
    ctrl.tabRequired === false);
  assert('pide el importador de novedades como archivo primario',
    ctrl.additionalFiles[0].key === 'importador'
    && ctrl.additionalFiles[0].fileType === 'f2_cruce_file');
  assert('pide el Tabulado de Axton leído con el lector tolerante',
    ctrl.additionalFiles[1].key === 'tabAxton'
    && ctrl.additionalFiles[1].fileType === 'tab_axton_cruce_file');
  assert('pide el reporte de Totales de Concepto, y no como opcional',
    ctrl.additionalFiles[2].key === 'totalizador'
    && ctrl.additionalFiles[2].fileType === 'totales_concepto_cruce_file'
    && !ctrl.additionalFiles[2].optional);
  assert('es un control de "Controlar" con grupo propio, no una variante del generador',
    ctrl.group.id === 'novedades_liquidacion' && ctrl.group.mode === 'Controlar' && ctrl.group.primary === true);
  assert('su config viaja al run() como novLiqConfig',
    ctrl.config[0].mappingKey === 'novLiqConfig');
  assert('no declara ownTolerance: el importe mide con el monto de diferencia del cliente (D-069)',
    ctrl.ownTolerance === undefined);
  assert('el default de la config es una función que devuelve copia nueva',
    typeof ctrl.config[0].default === 'function'
    && ctrl.config[0].default() !== ctrl.config[0].default());
}

// ── 2. Caso base: la novedad se liquidó igual ────────────────────────────────
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000', '1100'],
      ['1', 'Sanguinetti', '30$5000', '5$1600'],
      ['2', 'Falcioni', '30$4000', null],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico', '1100 - Horas Extras'],
      [
        ['1', 'Sanguinetti', 'Mensual', 30, 150000, 5, 8000, 1, 158000],
        ['2', 'Falcioni', 'Mensual', 30, 120000, null, null, 1, 120000],
      ],
      ['TOTAL GENERAL', null, null, 60, 270000, 5, 8000, 2, 278000],
    ),
  });

  assert('no da error', !res.error);
  assert('cruzó los 3 pares que existen', res.summary.pares === 3);
  assert('los 3 coinciden', res.summary.coincide === 3 && res.summary.difiere === 0);
  assert('cuenta 2 legajos, no 3 filas de cruce', res.summary.legajos === 2);
  const s = summarizeNovedadesLiquidacion(res);
  assert('la unidad del semáforo es el legajo, en minúscula', s.unit === 'legajo');
  assert('unitsTotal son los legajos y unitsWithDiff cero',
    s.unitsTotal === 2 && s.unitsWithDiff === 0);
  assert('el semáforo sale verde por computeSemaforoStatus',
    computeSemaforoStatus(s.unitsWithDiff, s.unitsTotal) === 'ok');
  assert('el status crudo es success', s.status === 'success');
  assert('el contexto dice cuántas de cuántas se comparó',
    s.contextNote === 'se comparó 3 de 3 novedades');
}

// ── 3. Diferencia de importe y de cantidad, cada una por su lado ─────────────
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000', '1100'],
      ['1', 'Sanguinetti', '30$5000', '5$1600'],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico', '1100 - Horas Extras'],
      [['1', 'Sanguinetti', 'Mensual', 30, 149000, 8, 8000, 1, 157000]],
      ['TOTAL GENERAL', null, null, 30, 149000, 8, 8000, 1, 157000],
    ),
  });

  const sueldo = filaDe(res, '1', '1000');
  const extras = filaDe(res, '1', '1100');
  assert('la diferencia de importe es novedad menos liquidación', sueldo.difImporte === 1000);
  assert('el importe que difiere cae en la banda "difiere"', sueldo.banda === 'difiere');
  assert('la cantidad coincide y no ensucia la fila', sueldo.difCantidad === 0);
  assert('3 horas de diferencia caen en "difiere" aunque el importe cierre',
    extras.difCantidad === -3 && extras.difImporte === 0 && extras.banda === 'difiere');
  assert('el legajo se cuenta una sola vez aunque difieran dos conceptos',
    res.summary.legajosConDiferencia === 1);
  const s = summarizeNovedadesLiquidacion(res);
  assert('el importe total de diferencia sale del importe, no de la cantidad',
    Math.abs(s.diffTotalAmount - 1000) < 0.001);
  assert('el peor caso nombra legajo y concepto',
    s.worstCase && s.worstCase.label.includes('Legajo 1') && s.worstCase.label.includes('1000'));
}

// ── 4. Doble liquidación: el Tabulado se SUMA, no se pisa (D-042) ────────────
// El bug más caro del repo: un legajo con la mensual y la baja del mismo mes
// aparece dos veces en el Tabulado. Si la segunda fila pisa a la primera, salen
// diferencias falsas en todo empleado con doble paga.
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000'],
      ['1', 'Sanguinetti', '45$5000'],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico'],
      [
        ['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000],
        ['1', 'Sanguinetti', 'Baja', 15, 75000, 1, 75000],
      ],
      ['TOTAL GENERAL', null, null, 45, 225000, 2, 225000],
    ),
  });

  const f = filaDe(res, '1', '1000');
  assert('las dos liquidaciones del legajo se suman: 150000 + 75000',
    f.liqImporte === 225000 && f.liqCantidad === 45);
  assert('sumando, el par coincide (si se pisara daría 150000 y una diferencia falsa)',
    f.banda === 'coincide' && f.difImporte === 0);
  assert('la fila declara cuántas liquidaciones se sumaron', f.tabLiquidaciones === 2);
  assert('el legajo con doble paga se cuenta como UNO', res.summary.legajos === 1);
}

// ── 5. La clave de legajo es la del cliente (D-038) ──────────────────────────
{
  const nov = importador([
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['007', 'Albella', '30$5000'],
  ]);
  const tab = tabuladoConCantidades(
    ['1000 - Sueldo Basico'],
    [['7', 'Albella', 'Mensual', 30, 150000, 1, 150000]],
    ['TOTAL GENERAL', null, null, 30, 150000, 1, 150000],
  );

  const sinCeros = correr({ nov, tab });
  assert('por default "007" y "7" son el mismo empleado y el par coincide',
    sinCeros.summary.coincide === 1 && sinCeros.summary.sinContraparte === 0);

  const trim = correr({ nov, tab, legajoKeyMode: 'trim' });
  assert('con legajoKeyMode "trim" son dos empleados distintos',
    trim.summary.coincide === 0 && trim.summary.sinContraparte === 2);
  assert('y el del importador sale como novedad sin liquidar',
    trim.filas.some(f => f.legajo === '007' && f.lado === 'solo_novedad'));
  assert('y el de la liquidación sale como liquidado sin novedad',
    trim.filas.some(f => f.legajo === '7' && f.motivo === 'liquidado_sin_novedad'));
}

// ── 6. Tabulado sólo-importes: la cantidad no se compara ni se inventa ───────
// D-065: en la variante axton_imp las claves cant_<codigo> no existen. Una
// novedad en cantidad contra ese archivo es NO COMPARABLE, nunca una diferencia
// de 30 contra cero.
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000', '1200'],
      ['1', 'Sanguinetti', '30$5000', 12],
    ]),
    tab: tabuladoSoloImportes(
      ['1000 - Sueldo Basico', '1200 - Adicional'],
      [['1', 'Sanguinetti', 150000, 3000, 153000]],
      ['TOTAL GENERAL', null, 150000, 3000, 153000],
    ),
  });

  assert('el control sabe que el Tabulado no trae cantidades', res.cantidadesEnTabulado === false);
  const sueldo = filaDe(res, '1', '1000');
  assert('el concepto con importe en los dos lados se compara por importe',
    sueldo.banda === 'coincide' && sueldo.difImporte === 0);
  assert('sin cantidad liquidada, la diferencia de cantidad es null y no cero',
    sueldo.difCantidad === null && sueldo.liqCantidad === null);
  assert('comparado por una sola medida, la fila se marca parcial', sueldo.parcial === true);
  const adicional = filaDe(res, '1', '1200');
  assert('la novedad que sólo trae cantidad sale NO COMPARABLE, no con diferencia',
    adicional.banda === 'no_comparable'
    && adicional.motivo === 'novedad_en_cantidad_y_tabulado_sin_cantidades');
  assert('y no produce una diferencia de 12 contra nada',
    adicional.difCantidad === null && adicional.difImporte === null);
  const s = summarizeNovedadesLiquidacion(res);
  assert('lo no comparable no cuenta como diferencia', s.unitsWithDiff === 0);
  assert('pero el contexto dice que no se comparó todo',
    s.contextNote === 'se comparó 1 de 2 novedades: 1 no comparables');
}

// ── 7. Sin contraparte: el totalizador distingue los motivos ─────────────────
// Hay conceptos liquidados que el Tabulado no muestra en columna propia
// (verificado en Red Bull, Epiroc y SIASA). El totalizador es lo que permite
// decir "se liquidó y el Tabulado no lo muestra" en vez de "no se liquidó".
{
  const nov = importador([
    ['Legajo', 'Apellido y Nombres', '1000', '520121', '9999'],
    ['1', 'Sanguinetti', '30$5000', '1$200000', '1$5000'],
  ]);
  const tab = tabuladoConCantidades(
    ['1000 - Sueldo Basico'],
    [['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 355000]],
    ['TOTAL GENERAL', null, null, 30, 150000, 1, 355000],
  );
  const tot = xlsxDe(HOJA_TOT, [
    ['EA: Empresa Inventada | Reporte: Totales de Concepto | Periodo: 07/2026 - 07/2026 |'],
    ['----'],
    ['Legajo', 'Nro', 'Concepto', 'Cantidad', 'Importe', 'Liquidacion'],
    ['1', '1000', 'Sueldo Basico', 30, 150000, 'Mensual'],
    ['1', '520121', 'Exento sin columna', 1, 200000, 'Mensual'],
  ]);

  const conTot = correr({ nov, tab, tot });
  const exento = filaDe(conTot, '1', '520121');
  assert('el concepto liquidado sin columna en el Tabulado se compara contra el totalizador',
    exento.banda === 'coincide' && exento.liqImporte === 200000);
  assert('y la fila declara de dónde salió el número',
    exento.liqImporteOrigen === 'totalizador');
  const inexistente = filaDe(conTot, '1', '9999');
  assert('el que no está en ninguno de los dos sale sin contraparte',
    inexistente.banda === 'sin_contraparte' && inexistente.lado === 'solo_novedad');
  assert('con el motivo que dice que el totalizador tampoco lo tiene',
    inexistente.motivo === 'tabulado_sin_columna_no_liquidado');
  assert('el resumen lista los conceptos sin columna en el Tabulado',
    conTot.summary.conceptosSinColumnaEnTabulado === 2);
  assert('y de cada uno dice si el totalizador lo trae',
    conTot.conceptosSinColumnaEnTabulado.find(c => c.codigo === '520121').liquidadoEnTotalizador === true
    && conTot.conceptosSinColumnaEnTabulado.find(c => c.codigo === '9999').liquidadoEnTotalizador === false);

  // ── 8. Sin el totalizador, el motivo es "no se puede determinar" ───────────
  const sinTot = correr({ nov, tab });
  assert('sin totalizador el concepto sin columna no se da por no liquidado',
    filaDe(sinTot, '1', '520121').motivo === 'no_determinable_sin_totalizador'
    && filaDe(sinTot, '1', '9999').motivo === 'no_determinable_sin_totalizador');
  assert('y el control lo avisa en pantalla',
    sinTot.avisos.some(a => a.includes('Totales de Concepto')));
  assert('el chequeo del totalizador queda declarado como no cargado',
    sinTot.totalizadorCargado === false);
}

// ── 9. Un concepto marcado "otra unidad" no produce diferencia (D-065) ──────
{
  const args = {
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1100'],
      ['1', 'Sanguinetti', '8$2000'],
    ]),
    tab: tabuladoConCantidades(
      ['1100 - Horas Extras'],
      [['1', 'Sanguinetti', 'Mensual', 1, 16000, 1, 16000]],
      ['TOTAL GENERAL', null, null, 1, 16000, 1, 16000],
    ),
  };

  const sinMarcar = correr(args);
  assert('sin marcarlo, 8 horas contra 1 día sale como diferencia',
    filaDe(sinMarcar, '1', '1100').banda === 'difiere');

  const marcado = correr({ ...args, config: { conceptosNoComparables: ['1100'] } });
  const f = filaDe(marcado, '1', '1100');
  assert('marcado como otra unidad, sale NO COMPARABLE aunque los números difieran',
    f.banda === 'no_comparable' && f.motivo === 'unidad_distinta_declarada');
  assert('y no se convierte nada: no hay diferencia calculada',
    f.difCantidad === null && f.difImporte === null);
  assert('lo no comparable NO cuenta como diferencia',
    marcado.summary.legajosConDiferencia === 0 && marcado.summary.difiere === 0);
  // Pero de este legajo era su única novedad: no quedó nada comparado, así que
  // sigue para revisar. Aprobar en verde algo que no se miró sería mentir.
  assert('y aun así el legajo queda para revisar, porque no se comparó nada de él',
    summarizeNovedadesLiquidacion(marcado).unitsWithDiff === 1);

  const esperado = correr({ ...args, config: { conceptosSinLiquidacion: ['1100'] } });
  assert('un concepto marcado "no llega a la liquidación" sigue comparándose si está liquidado',
    filaDe(esperado, '1', '1100').banda === 'difiere');
}

// ── 10. Columnas del importador sin código: sección propia, nunca en silencio ─
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000', 'Lic. Paternidad'],
      [null, null, '1000', null],
      ['1', 'Sanguinetti', '30$5000', '2$2000'],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico'],
      [['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000]],
      ['TOTAL GENERAL', null, null, 30, 150000, 1, 150000],
    ),
  });

  assert('la columna sin código sale listada aparte', res.columnasSinCodigo.length === 1);
  assert('con su rótulo y cuántas celdas tenía',
    res.columnasSinCodigo[0].rotulo === 'Lic. Paternidad' && res.columnasSinCodigo[0].celdas === 1);
  assert('sus celdas NO entran al cruce como coincidencia', res.summary.coincide === 1);
  assert('el resumen cuenta las celdas que quedaron afuera', res.summary.celdasSinCodigo === 1);
  assert('con una columna sin código el control no sale limpio',
    summarizeNovedadesLiquidacion(res).status === 'warning');
}

// ── 10b. Qué pide cada celda: importe por unidad, plata sin signo pesos ───────
{
  const uno = (celdas, tab, { imp = true, filas } = {}) => correr({
    nov: importador([['Legajo', 'Apellido y Nombres', '2517'], ...celdas.map(c => ['1', 'Sanguinetti', c])]),
    tab: tabuladoConCantidades(['2517 - Premio'], filas || [['1', 'Sanguinetti', 'Mensual', ...tab, 1, 900000]],
      ['TOTAL GENERAL', null, null, ...tab, 1, 900000]),
  }).filas[0];

  const unitario = uno(['180$1000'], [180, 180000]);
  assert('en 180$1000 se piden 180 veces 1.000', unitario.novImporte === 180000 && unitario.banda === 'coincide'
    && unitario.comparado === 'cantidad_por_importe');
  assert('…liquidar 1.000 es una diferencia', uno(['180$1000'], [180, 1000]).banda === 'difiere');
  assert('…y una cantidad negativa descuenta', uno(['-1$5000'], [-1, -5000]).banda === 'coincide');
  assert('…con el unitario cortado en cuatro decimales, como Axton', uno(['180$1000,12349999'], [180, 180022.21]).banda === 'coincide');
  assert('…dos celdas suman cada una lo suyo', uno(['2$300', '1$500'], [3, 1100]).banda === 'coincide');

  const sinSigno = uno([50000], [1, 50000]);
  assert('la plata sin signo pesos que es igual al importe liquidado coincide, y la fila lo dice',
    sinSigno.banda === 'coincide' && sinSigno.comparado === 'sin_signo' && sinSigno.novImporte === 50000 && sinSigno.novCantidad === null);
  assert('…también si el Tabulado no trae la cantidad', uno([50000], [null, 50000]).comparado === 'sin_signo');
  assert('…un peso de diferencia no coincide', uno([50000], [1, 50001]).banda === 'difiere');
  assert('…y sin cantidad liquidada sigue sin poder compararse', uno([50000], [null, 50001]).banda === 'no_comparable');
  assert('si coincide como cantidad, no se toca', uno([30], [30, 30]).comparado === undefined && uno([30], [30, 30]).novCantidad === 30);
  assert('una quincena con signo pesos y otra sin: coincide la suma', uno(['1$30000', 20000], [2, 50000]).comparado === 'sin_signo');
  assert('…y si la suma no da, sigue siendo diferencia', uno(['1$30000', 20000], [2, 30000]).banda === 'difiere');

  assert('…medio peso tampoco: se pide el importe justo', uno([50000], [null, 50000.3]).banda === 'no_comparable');
  assert('30 horas pedidas, 8 pagadas y $ 30 liquidados no es plata: difiere', uno([30], [8, 30]).banda === 'difiere');
  assert('…ni nada que no llegue a 1.000', uno([999], [null, 999]).banda === 'no_comparable' && uno([1000], [null, 1000]).comparado === 'sin_signo');
  assert('«50000$pend» se leyó a medias: no se da por bueno', uno(['50000$pend'], [null, 50000]).banda === 'no_comparable');
  assert('…ni con la cantidad liquidada ilegible', uno([50000], ['S/D', 50000]).comparado === undefined);

  // El número de la cuenta sale apenas más chico y al cortarlo perdía un decimal: rojo falso.
  assert('cortar en cuatro decimales no se come uno que está', uno(['180$2,53'], [180, 455.4]).banda === 'coincide');
  assert('…tampoco con importes de millones', uno(['180$10399303,79'], [180, 1871874682.2]).banda === 'coincide');

  assert('un cero pedido y nada liquidado coincide', uno([0], [null, null]).comparado === 'cero');
  assert('…pero si la otra celda no es cero, no', uno([0, 5], [null, null]).banda === 'sin_contraparte' && uno([5, 0], [null, null]).banda === 'sin_contraparte');
  assert('…ni si la otra no se pudo leer: no se sabe qué pidió', ['#N/D', 'pend'].every(x => uno([0, x], [null, null]).banda === 'sin_contraparte'));
  assert('…y 0$pend no es un cero', uno(['0$pend'], [null, null]).banda === 'sin_contraparte');

  const ceroPagado = uno([0], [2, 9000]);
  assert('un cero pedido con algo liquidado es una diferencia', ceroPagado.banda === 'difiere');
  assert('0$5000 sin liquidar no es un cero pedido', uno(['0$5000'], [null, null]).banda === 'sin_contraparte');
}
{
  // El concepto que para otro legajo es plata y para ninguno es cantidad, es plata para todos.
  const de = (celdas, liquidado) => correr({
    nov: importador([['Legajo', 'Apellido y Nombres', '2517'], ...celdas.map((c, i) => [`${i + 1}`, 'Sanguinetti', c])]),
    tab: tabuladoConCantidades(['2517 - Premio'], liquidado.map(([q, imp], i) => [`${i + 1}`, 'Sanguinetti', 'Mensual', q, imp, 1, 900000]),
      ['TOTAL GENERAL', null, null, null, null, null, null]),
  });
  const res = de([50000, 60000, 500], [[null, 50000], [null, 45000], [null, 400]]);
  const otra = filaDe(res, '2', '2517');
  assert('la plata sin signo pesos que no coincide es una diferencia si en otro legajo ese concepto es plata',
    otra.banda === 'difiere' && otra.comparado === 'es_plata' && otra.difImporte === 15000 && otra.difCantidad === null && otra.novCantidad === null);
  assert('…el legajo cuenta y la fila dice por qué se comparó así', summarizeNovedadesLiquidacion(res).unitsWithDiff === 2
    && buildCrucePlano(res).rows.some(f => f.some(c => /en otros legajos este concepto es plata/.test(c))));
  assert('…por debajo de 1.000 sigue sin poder compararse', filaDe(res, '3', '2517').banda === 'no_comparable');
  assert('si en ningún legajo es plata, no se deduce', de([50000, 60000], [[null, 49000], [null, 45000]]).summary.noComparable === 2);
  assert('si en alguno coincidió como cantidad, tampoco', filaDe(de([50000, 60000, 30], [[null, 50000], [null, 45000], [30, 9000]]), '2', '2517').banda === 'no_comparable');
}
{
  // Sin el Totales de Concepto y sin columna en el Tabulado no se sabe si se liquidó: el cero no se da por bueno.
  const res = correr({
    nov: importador([['Legajo', 'Apellido y Nombres', '1000', '7777'], ['1', 'Sanguinetti', 30, 0]]),
    tab: tabuladoConCantidades(['1000 - Sueldo'], [['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000]],
      ['TOTAL GENERAL', null, null, 30, 150000, 1, 150000]),
  });
  assert('un cero sin Totales de Concepto no se da por bueno', filaDe(res, '1', '7777').motivo === 'no_determinable_sin_totalizador');
}
{
  // Un importador sin códigos junto con otro que sí los trae: acá no hay dónde ponerlos.
  const bueno = parseExpNov(importador([['Legajo', 'Apellido y Nombres', '1000'], ['1', 'Sanguinetti', 30]]));
  const sin = parseExpNov(importador([['Legajo', 'Apellido y Nombres', 'Horas'], ['2', 'Falcioni', 8]]));
  const t = readTabAxton(tabuladoConCantidades(['1000 - Sueldo'], [['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000]], ['TOTAL GENERAL', null, null, 30, 150000, 1, 150000]));
  const juntos = mergeExpNov([{ ...bueno, fileName: 'a.xlsx' }, { ...sin, fileName: 'b.xlsx' }]);
  const correrlo = (n) => runNovedadesLiquidacion(n.parsedRows, [], { importadorMeta: n.parseMetadata, tabAxtonRows: t.parsedRows, tabAxtonMeta: t.parseMetadata });
  const aviso = correrlo(juntos).avisos.find(a => a.includes('no trae ningún código'));
  assert('el aviso del importador sin códigos dice que se corrige en el Excel', aviso.includes('en el Excel y volvé a subirlo') && !aviso.includes('marcar que no va'));
  assert('…y si es el único, el error también', correrlo(sin).error.includes('ponéselos en el Excel'));
}
{
  // El cero de alguien que no está en la liquidación no se da por bueno: no se sabe si falta el archivo o la persona.
  const res = correr({
    nov: importador([['Legajo', 'Apellido y Nombres', '1000'], ['1', 'Sanguinetti', 30], ['9', 'Silva', 0]]),
    tab: tabuladoConCantidades(['1000 - Sueldo'], [['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000]],
      ['TOTAL GENERAL', null, null, 30, 150000, 1, 150000]),
  });
  assert('un cero de un legajo sin liquidación sigue marcado', filaDe(res, '9', '1000').motivo === 'legajo_sin_liquidacion');
}

// ── 11. `null` no es `0` ─────────────────────────────────────────────────────
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000', '1200'],
      ['1', 'Sanguinetti', '30$5000', 0],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico', '1200 - Adicional'],
      [['1', 'Sanguinetti', 'Mensual', 30, 150000, null, null, 1, 150000]],
      ['TOTAL GENERAL', null, null, 30, 150000, null, null, 1, 150000],
    ),
  });

  const adicional = filaDe(res, '1', '1200');
  assert('el cero escrito en el importador SÍ es un dato', adicional.novCantidad === 0);
  assert('la celda vacía del Tabulado es null, no cero',
    adicional.liqCantidad === null && adicional.liqImporte === null);
  assert('un cero pedido y nada liquidado no es una diferencia, y la fila dice por qué',
    adicional.banda === 'coincide' && adicional.comparado === 'cero' && adicional.motivo === null
    && buildCrucePlano(res).rows.some(r => r.includes('se pidió cero y no hay nada liquidado')));
  assert('…sin inventar una resta contra lo que no hay', adicional.difCantidad === null && adicional.difImporte === null);
  assert('…y el legajo no queda para revisar', summarizeNovedadesLiquidacion(res).unitsWithDiff === 0);
}

// ── 12. Períodos distintos entre los archivos ────────────────────────────────
{
  const res = correr({
    period: '2026-08',
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000'],
      ['1', 'Sanguinetti', '30$5000'],
    ]),
    tab: xlsxDe(HOJA_TAB, [
      ['EA: Empresa Inventada | Reporte: Resumen de Liquidacion | Periodo: 07/2026 - 07/2026 |'],
      ['Legajo', 'Apellido y Nombres', '1000 - Sueldo Basico', '', 'Neto', ''],
      ['', '', 'Cant', 'Imp', 'Cant', 'Imp'],
      ['1', 'Sanguinetti', 30, 150000, 1, 150000],
      ['TOTAL GENERAL', null, 30, 150000, 1, 150000],
    ]),
  });

  assert('el Tabulado declara su propio período', res.periodoTabulado === '2026-07');
  assert('cruzar julio contra la corrida de agosto se marca como período que no coincide',
    res.summary.periodosCoinciden === false);
  assert('y con eso el control no sale limpio aunque todo coincida',
    summarizeNovedadesLiquidacion(res).status === 'warning');
}

// ── 13. Un legajo del que no se pudo comparar NADA queda para revisar ────────
// No tener con qué comparar no es aprobar: verde ahí sería decir "está bien"
// sobre algo que nunca se miró (D-070).
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000', '1200'],
      ['1', 'Sanguinetti', '30$5000', null],
      ['2', 'Falcioni', null, 12],
    ]),
    tab: tabuladoSoloImportes(
      ['1000 - Sueldo Basico', '1200 - Adicional'],
      [
        ['1', 'Sanguinetti', 150000, null, 150000],
        ['2', 'Falcioni', null, 3000, 3000],
      ],
      ['TOTAL GENERAL', null, 150000, 3000, 153000],
    ),
  });

  assert('del legajo con novedad en cantidad y Tabulado sin cantidades no se comparó nada',
    res.legajosSinNadaComparado.length === 1 && res.summary.legajosSinNadaComparado === 1);
  const s = summarizeNovedadesLiquidacion(res);
  assert('ese legajo entra al numerador del semáforo aunque no tenga diferencia',
    s.unitsWithDiff === 1 && s.unitsTotal === 2);
  assert('así el semáforo no sale verde sobre algo que no se miró',
    computeSemaforoStatus(s.unitsWithDiff, s.unitsTotal) !== 'ok');
}

// ── 14. El concepto duplicado en dos columnas del Tabulado se suma ───────────
// El lector emite la segunda columna como imp_<codigo>__2. Leyendo sólo la
// primera, el importe liquidado sale corto y TODA la nómina difiere por el mismo
// delta: perfectamente coherente y perfectamente falso.
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1600'],
      ['1', 'Sanguinetti', '2$2500'],
    ]),
    tab: tabuladoConCantidades(
      ['1600 - Adicional', '1600 - Adicional bis'],
      [['1', 'Sanguinetti', 'Mensual', 1, 3000, 1, 2000, 1, 5000]],
      ['TOTAL GENERAL', null, null, 1, 3000, 1, 2000, 1, 5000],
    ),
  });

  const f = filaDe(res, '1', '1600');
  assert('las dos columnas del mismo código se suman: 3000 + 2000',
    f.liqImporte === 5000 && f.liqCantidad === 2);
  assert('y el par coincide en vez de diferir por el delta de la segunda columna',
    f.banda === 'coincide');
}

// ── 15. La clave de concepto normaliza los ceros a la izquierda ──────────────
{
  assert('claveConcepto saca los ceros de un código numérico',
    claveConcepto('0100') === '100' && claveConcepto('100') === '100');
  assert('un código no numérico no se toca, sólo se pasa a mayúsculas',
    claveConcepto('sal bas') === 'SAL BAS');
  assert('un código vacío no es una clave', claveConcepto('') === '' && claveConcepto(null) === '');

  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', 'Sueldo'],
      [null, null, '0100'],
      ['1', 'Sanguinetti', '30$5000'],
    ]),
    tab: tabuladoConCantidades(
      ['100 - Sueldo Basico'],
      [['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000]],
      ['TOTAL GENERAL', null, null, 30, 150000, 1, 150000],
    ),
  });
  assert('"0100" del importador matchea con "100" del Tabulado',
    res.summary.coincide === 1 && res.summary.sinContraparte === 0);
}

// ── 16. Un concepto liquidado sin novedad cargada ───────────────────────────
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000', '1100'],
      ['1', 'Sanguinetti', '30$5000', null],
      ['2', 'Falcioni', '30$4000', '4$1500'],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico', '1100 - Horas Extras'],
      [
        ['1', 'Sanguinetti', 'Mensual', 30, 150000, 9, 12000, 1, 162000],
        ['2', 'Falcioni', 'Mensual', 30, 120000, 4, 6000, 1, 126000],
      ],
      ['TOTAL GENERAL', null, null, 60, 270000, 13, 18000, 2, 288000],
    ),
  });

  const f = filaDe(res, '1', '1100');
  assert('el concepto liquidado sin novedad sale sin contraparte del lado de la liquidación',
    f.banda === 'sin_contraparte' && f.lado === 'solo_liquidacion' && f.motivo === 'liquidado_sin_novedad');
  assert('con el importe liquidado a la vista', f.liqImporte === 12000 && f.novImporte === null);
  assert('y ese legajo queda para revisar', res.summary.legajosConDiferencia === 1);
}

// ── 17. El universo del cruce son los conceptos del importador ───────────────
// Si se recorriera la liquidación entera, el sueldo básico, los aportes y las
// contribuciones saldrían como miles de "sin contraparte" falsas.
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1100'],
      ['1', 'Sanguinetti', '5$1600'],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico', '1100 - Horas Extras', '605130 - Obra Social'],
      [['1', 'Sanguinetti', 'Mensual', 30, 150000, 5, 8000, 1, 4700, 1, 153300]],
      ['TOTAL GENERAL', null, null, 30, 150000, 5, 8000, 1, 4700, 1, 153300],
    ),
  });

  assert('sólo se cruza el concepto que trajo el importador', res.summary.pares === 1);
  assert('el sueldo básico y la obra social liquidados no ensucian el resultado',
    res.summary.sinContraparte === 0 && res.summary.coincide === 1);
}

// ── 18. Ramas de error y forma del resultado ─────────────────────────────────
{
  const sinNovedades = runNovedadesLiquidacion([], [], {});
  assert('sin novedades cargadas devuelve un error en criollo, no una excepción',
    typeof sinNovedades.error === 'string' && sinNovedades.error.includes('importador de novedades'));
  const sumErr = summarizeNovedadesLiquidacion(sinNovedades);
  assert('el summarize de la rama de error deja el semáforo neutro',
    sumErr.unit === null && sumErr.unitsTotal === null && sumErr.unitsWithDiff === null);

  const n = parseExpNov(importador([
    ['Legajo', 'Apellido y Nombres', '1000'],
    ['1', 'Sanguinetti', '30$5000'],
  ]));
  const sinTab = runNovedadesLiquidacion(n.parsedRows, [], {
    importadorRows: n.parsedRows, importadorMeta: n.parseMetadata,
    tabAxtonRows: [], tabAxtonMeta: {},
  });
  assert('sin Tabulado devuelve un error que nombra el archivo que falta',
    typeof sinTab.error === 'string' && sinTab.error.includes('Tabulado'));
}

// ── 19. El resultado viaja a IndexedDB y al JSON de la corrida ───────────────
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000'],
      ['1', 'Sanguinetti', '30$5000'],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico'],
      [['1', 'Sanguinetti', 'Mensual', 30, 149000, 1, 149000]],
      ['TOTAL GENERAL', null, null, 30, 149000, 1, 149000],
    ),
  });

  const ida = JSON.parse(JSON.stringify(res));
  assert('el resultado sobrevive al JSON de la corrida sin perder el cruce',
    ida.filas.length === res.filas.length && ida.filas[0].difImporte === res.filas[0].difImporte);
  assert('no hay ningún Map ni Set en la raíz del resultado',
    Object.values(res).every(v => !(v instanceof Map) && !(v instanceof Set)));
  assert('ni adentro de las filas del cruce',
    res.filas.every(f => Object.values(f).every(v => !(v instanceof Map) && !(v instanceof Set))));

  const plano = buildCrucePlano(res);
  assert('el export lleva una fila por par del cruce', plano.rows.length === res.filas.length);
  assert('con la banda como primera columna, en criollo', plano.rows[0][0] === 'Con diferencia');
  assert('y el legajo y el código como texto',
    plano.headers[1] === 'Legajo' && plano.headers[3] === 'Codigo');
}

// ── 20. La rama de error pinta el control en rojo, no en neutro ──────────────
// Con `status: 'warning'` + unitsTotal null la tarjeta sale neutra y la corrida
// se lee "1/1 controles en verde", mientras el checklist lo pinta rojo: el mismo
// control de dos colores según dónde se lo mire.
{
  const err = runNovedadesLiquidacion([], [], {});
  assert('la rama de error devuelve status "error", como los otros controles del repo',
    summarizeNovedadesLiquidacion(err).status === 'error');
}

// ── 21. El concepto declarado "no llega a la liquidación" no pinta el semáforo ─
{
  const nov = importador([
    ['Legajo', 'Apellido y Nombres', '1000', '7777'],
    ['1', 'Sanguinetti', '30$5000', '1$5000'],
    ['2', 'Falcioni', null, '1$5000'],
  ]);
  const tab = tabuladoConCantidades(
    ['1000 - Sueldo Basico'],
    [
      ['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000],
      ['2', 'Falcioni', 'Mensual', null, null, 1, 0],
    ],
    ['TOTAL GENERAL', null, null, 30, 150000, 2, 150000],
  );

  const marcado = correr({ nov, tab, config: { conceptosSinLiquidacion: ['7777'] } });
  assert('el concepto declarado sale sin contraparte con el motivo esperado',
    marcado.filas.filter(f => f.motivo === 'sin_liquidacion_esperada').length === 2);
  assert('y no cuenta como diferencia', marcado.summary.legajosConDiferencia === 0);
  // El legajo cuya ÚNICA novedad es la declarada no tiene nada comparado, pero eso
  // es una decisión del analista y no un hueco del archivo: no va al semáforo.
  assert('el legajo cuya única novedad es la declarada no queda para revisar',
    marcado.summary.legajosSinNadaComparado === 0
    && summarizeNovedadesLiquidacion(marcado).unitsWithDiff === 0);

  const sinMarcar = correr({ nov, tab });
  assert('sin marcarlo, el mismo legajo sí queda para revisar',
    summarizeNovedadesLiquidacion(sinMarcar).unitsWithDiff === 2);
}

// ── 22. El legajo que sólo está en la liquidación conserva su número y su nombre ─
{
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000'],
      ['1', 'Sanguinetti', '30$5000'],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico'],
      [
        ['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000],
        ['007', 'Albella', 'Mensual', 3, 1500, 1, 1500],
      ],
      ['TOTAL GENERAL', null, null, 33, 151500, 2, 151500],
    ),
  });

  const soloLiq = res.filas.find(f => f.motivo === 'liquidado_sin_novedad');
  assert('el legajo sale como lo escribió el cliente, no con la clave normalizada',
    soloLiq.legajo === '007');
  assert('y con el nombre que trae el Tabulado', soloLiq.nombre === 'Albella');
  const plano = buildCrucePlano(res);
  assert('el export lleva el mismo legajo literal',
    plano.rows.some(r => r[1] === '007' && r[2] === 'Albella'));
}

// ── 23. La vista previa del totalizador mira la misma hoja que el lector ──────
// Con la vista previa apuntada a la primera hoja, un export con una portada
// adelante no se puede ni subir: la carga corta antes de parsear.
{
  const { detectHeadersCruce } = await import('./js/parsers/totalesConceptoParser.js');
  const wb = XLSXmod.utils.book_new();
  XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet([
    ['Reporte generado por Axton'], ['Fecha 31/07/2026'],
  ]), 'Portada');
  XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet([
    ['Legajo', 'Nro', 'Concepto', 'Cantidad', 'Importe'],
    ['1', '1000', 'Sueldo Basico', 30, 150000],
  ]), 'totalesconcepto.20260731.1011');
  const conPortada = XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' });

  const leido = readTotalesConcepto(conPortada);
  assert('el lector encuentra la hoja del totalizador aunque haya una portada adelante',
    leido.parsedRows.length === 1);
  const previa = detectHeadersCruce(conPortada);
  assert('y la vista previa muestra los encabezados de ESA hoja, no los de la portada',
    previa.headers.includes('Legajo') && previa.headers.includes('Importe'));
}

// ── 23 bis. La Contabilidad Desglosada no entra como Totales de Concepto (D-185) ─
{
  const libro = (hoja, aoa) => {
    const wb = XLSXmod.utils.book_new();
    XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(aoa), hoja);
    return XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' });
  };
  const leer = (bytes) => { try { return { filas: readTotalesConcepto(bytes).parsedRows.length }; } catch (e) { return { error: e.message }; } };
  // La forma del archivo real: cada concepto dos veces, una por cuenta.
  const titulos = ['Legajo', 'Nombre', 'Cuenta', 'Descripcion', 'Nro', 'Cantidad', 'Grupo', 'Concepto', '%', 'Importe', 'Cargo', 'Centro de Costo'];
  const linea = (cuenta, importe) => ['1', 'SANGUINETTI JAVIER', cuenta, 'Sueldos', '502032', 80000, 'Exentos', 'Gratificacion', '100', importe, 'OPERARIO', 'CC1'];
  const datos = [titulos, linea('421', 80000), linea('521', -80000)];
  const conTitulo = leer(libro('Asiento de Sueldos', [['Asiento de Sueldos'], [null], ['Periodo', '06/2026'], [null], ...datos]));
  assert('la Contabilidad Desglosada se rechaza: dice qué es y qué se espera',
    /Contabilidad Desglosada/.test(conTitulo.error || '') && /Subí el "Totales de Concepto"/.test(conTitulo.error || ''));
  assert('también si le sacaron el título y le cambiaron el nombre a la hoja', /Contabilidad Desglosada/.test(leer(libro('Hoja1', datos)).error || ''));
  const totales = ['Legajo', 'Centro de Costo', 'Cargo', 'Nro', 'Concepto', 'Cantidad', 'Importe', 'Liquidacion'];
  const fila = ['1', 'CC1', 'OPERARIO', '502032', 'Gratificacion', 80000, 80000, 'Mensual'];
  assert('un Totales de Concepto con el cargo del empleado se lee', leer(libro('totalesconcepto.1', [totales, fila])).filas === 1);
  assert('un Totales de Concepto con las cuentas contables se lee, aunque traiga una columna "Cuenta" de más',
    leer(libro('Asiento de Sueldos', [[...totales, 'Cuenta', 'Cuenta Debe', 'Cuenta Haber'], [...fila, 'x', '421', '521']])).filas === 1);
}

// ── 24. Los textos que el analista lee no afirman lo que el control no verificó ─
{
  const { MOTIVO_LABEL } = await import('./js/controls/novedadesLiquidacion.js');
  assert('el motivo "no se liquidó" no afirma nada sobre los otros legajos',
    !/otros legajos/.test(MOTIVO_LABEL.no_liquidado));

  // El origen del número liquidado: las liquidaciones del Tabulado se nombran
  // sólo si el número salió de ahí.
  const res = correr({
    nov: importador([
      ['Legajo', 'Apellido y Nombres', '1000', '5500'],
      ['1', 'Sanguinetti', '45$5000', '3$4000'],
    ]),
    tab: tabuladoConCantidades(
      ['1000 - Sueldo Basico'],
      [
        ['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000],
        ['1', 'Sanguinetti', 'Baja', 15, 75000, 1, 75000],
      ],
      ['TOTAL GENERAL', null, null, 45, 225000, 2, 225000],
    ),
    tot: xlsxDe(HOJA_TOT, [
      ['EA: Empresa Inventada | Reporte: Totales de Concepto | Periodo: 07/2026 - 07/2026 |'],
      ['Legajo', 'Nro', 'Concepto', 'Cantidad', 'Importe'],
      ['1', '5500', 'Concepto sin columna', 3, 9000],
    ]),
  });
  const delTab = filaDe(res, '1', '1000');
  const delTot = filaDe(res, '1', '5500');
  assert('el concepto del Tabulado declara sus dos liquidaciones sumadas',
    delTab.liqImporteOrigen === 'tabulado' && delTab.tabLiquidaciones === 2);
  assert('el que salió del totalizador no arrastra el conteo de liquidaciones del Tabulado',
    delTot.liqImporteOrigen === 'totalizador' && delTot.totFilas === 1);

  // La frase que el analista lee está bien escrita: "sale del Tabulado", nunca
  // "sale de el Tabulado".
  const { ORIGEN_EN_FRASE } = await import('./js/controls/novedadesLiquidacion.js');
  assert('no hay ninguna frase de origen que arranque con "el" detrás de "de"',
    Object.values(ORIGEN_EN_FRASE).every(v => !/^el /.test(v)));
}

// ── Lo que no se pudo leer o comparar saca el verde (AXT-5) ──────────────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const tab = tabuladoConCantidades(['1000 - Sueldo Basico', '1100 - Horas Extras'], [
    ['1', 'Sanguinetti', 'Mensual', 30, 150000, null, null, 1, 150000],
    ['2', 'Falcioni', 'Mensual', 30, 120000, null, null, 1, 120000],
  ], ['TOTAL GENERAL', null, null, 60, 270000, null, null, 2, 270000]);
  const de = (filas, extra = {}) => correr({ nov: importador([['Legajo', 'Apellido y Nombres', '1000', '1100'], ...filas]), tab, ...extra });
  const color = (r) => semaforoTierOf(summarizeNovedadesLiquidacion(r), 2);
  const ok1 = ['1', 'Sanguinetti', '30$5000', null], ok2 = ['2', 'Falcioni', '30$4000', null];

  assert('todo leído y comparado: verde', color(de([ok1, ok2])) === 'ok');

  const ilegible = de([['1', 'Sanguinetti', '30$5000', 'pendiente'], ok2]);
  const s = summarizeNovedadesLiquidacion(ilegible);
  assert('una novedad ilegible: amarillo, y el titular lo dice', color(ilegible) === 'warn' && s.status === 'warning'
    && s.unitsWithDiff === 0 && s.headline.includes('1 valor ilegible'));
  assert('…y se sabe de qué legajo es', ilegible.noParseables[0].legajo === '1');

  const sinLegajo = de([ok1, ok2, [null, 'Silva', null, '8$1125']]);
  assert('una fila sin legajo: amarillo', color(sinLegajo) === 'warn'
    && summarizeNovedadesLiquidacion(sinLegajo).headline.includes('1 fila sin legajo'));

  assert('un total al pie no es una fila perdida: verde',
    color(de([ok1, ok2, [null, 'Totales', '60$4500', null]])) === 'ok');

  const sinCodigo = correr({ tab, nov: importador([['Legajo', 'Apellido y Nombres', '1000', 'Lic. Paternidad'],
    ['1', 'Sanguinetti', '30$5000', '2$2000'], ['2', 'Falcioni', '30$4000', null]]) });
  assert('una columna sin código con datos: amarillo', color(sinCodigo) === 'warn'
    && summarizeNovedadesLiquidacion(sinCodigo).headline.includes('1 columna sin código'));

  // Sin una medida en común: no aprueba (D-070). Si el analista la declaró "otra unidad", es decisión suya.
  const tabHoras = tabuladoSoloImportes(['1000 - Sueldo Basico', '1100 - Horas Extras'],
    [['1', 'Sanguinetti', 150000, 8000, 158000]], ['TOTAL GENERAL', null, 150000, 8000, 158000]);
  const novHoras = importador([['Legajo', 'Apellido y Nombres', '1000', '1100'], ['1', 'Sanguinetti', '30$5000', 5]]);
  assert('una novedad sin medida en común: amarillo', color(correr({ nov: novHoras, tab: tabHoras })) === 'warn');
  assert('…declarada como otra unidad en el Paso 2: no cambia el color',
    color(correr({ nov: novHoras, tab: tabHoras, config: { conceptosNoComparables: ['1100'] } })) === 'ok');

  const otraEmpresa = de([['901', 'Silva', '30$1000', null], ['902', 'Erviti', '30$1000', null]]);
  assert('ningún legajo en común: sin controlar y no rojo, y dice qué revisar', color(otraEmpresa) === 'unchecked'
    && summarizeNovedadesLiquidacion(otraEmpresa).headline.includes('Ningún legajo del importador'));

  // Con el Totales de Concepto bueno, todo coincide igual: el Tabulado ajeno no puede pasar en verde (y al revés).
  const tabAjeno = tabuladoConCantidades(['4400 - Otro Concepto'], [['901', 'Silva', 'Mensual', 30, 1000, 1, 1000]],
    ['TOTAL GENERAL', null, null, 30, 1000, 1, 1000]);
  const totDe = (codigo, ...legajos) => xlsxDe(HOJA_TOT, [
    ['EA: Empresa Inventada | Reporte: Totales de Concepto | Periodo: 07/2026 - 07/2026 |'],
    ['Legajo', 'Nro', 'Concepto', 'Cantidad', 'Importe'],
    ...legajos.map(l => [l, codigo, 'Un concepto', 30, l === '2' ? 120000 : 150000])]);
  for (const [archivo, extra] of [['el Tabulado de Axton', { tab: tabAjeno, tot: totDe('1000', '1', '2') }], ['el Totales de Concepto', { tot: totDe('4400', '902') }]]) {
    const r = de([ok1, ok2], extra);
    const sr = summarizeNovedadesLiquidacion(r);
    assert(`${archivo} sin ningún legajo en común: no hay verde y dice cuál es`, r.summary.coincide === 2
      && color(r) === 'warn' && sr.status === 'warning' && sr.headline.includes(`Ningún legajo del importador está en ${archivo}`));
  }
  assert('con los dos archivos de la empresa no se avisa nada', color(de([ok1, ok2], { tot: totDe('1000', '1', '2') })) === 'ok');

  // Se buscó y no está liquidada: eso sí es un resultado, no "sin controlar".
  assert('una novedad que no se liquidó sigue siendo diferencia', color(de([['1', 'Sanguinetti', null, '5$1600']])) === 'error');
  assert('la rama de error es sin controlar, no rojo (D-118)', color({ error: 'algo' }) === 'unchecked');

  const vieja = de([ok1, ok2]);
  delete vieja.summary.legajosEnComun; delete vieja.summary.archivosSinLegajosEnComun; delete vieja.noParseables; delete vieja.filasSinLegajoImportador;
  assert('una corrida vieja sin esos campos se resume igual', color(vieja) === 'ok');
}

// ── El mes de los archivos: se dice cuáles se miraron (OTR-6) ────────────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const base = correr({
    nov: importador([['Legajo', 'Apellido y Nombres', '1000'], ['1', 'Sanguinetti', '30$5000']]),
    tab: tabuladoConCantidades(['1000 - Sueldo Basico'],
      [['1', 'Sanguinetti', 'Mensual', 30, 150000, 1, 150000]], ['TOTAL GENERAL', null, null, 30, 150000, 1, 150000]),
  });
  const con = (periodoTabulado, periodoTotalizador, coinciden) => ({ ...base, periodoTabulado, periodoTotalizador,
    summary: { ...base.summary, periodosCoinciden: coinciden } });
  const color = (r) => semaforoTierOf(summarizeNovedadesLiquidacion(r), 2);

  const bien = chequeoDelMes(con('2026-07', '2026-07', true));
  assert('con los dos en el mes elegido nombra los dos que miró, no "los tres"',
    bien.ok && /Tabulado/.test(bien.label) && /Totales de Concepto/.test(bien.label) && !/tres/.test(bien.label));
  assert('…y avisa que el importador no dice de qué mes es', /importador/.test(bien.detail) && /no dice/.test(bien.detail));
  const uno = chequeoDelMes(con('2026-07', null, true));
  assert('si sólo el Tabulado lo declara, sólo nombra el Tabulado', uno.ok && !/Totales/.test(uno.label));
  assert('si ninguno lo declara, no da el chequeo por bueno', chequeoDelMes(con(null, null, null)).ok === false);

  const mal = con('2026-06', '2026-07', false);
  assert('con un archivo de otro mes: no pasa el chequeo, no sale verde y lo dice el titular',
    chequeoDelMes(mal).ok === false && color(mal) === 'warn'
    && /Junio 2026/i.test(summarizeNovedadesLiquidacion(mal).headline));
  assert('en el mes elegido, o sin forma de saberlo, el color no cambia',
    color(con('2026-07', '2026-07', true)) === 'ok' && color(con(null, null, null)) === 'ok');
}

// ── Un importador por unidad organizativa, todos juntos (D-175) ───────────────
{
  const imp = (fileName, nro, uo, enc, ...filas) => ({ fileName, ...parseExpNov(importador(
    [['Unidad Organizativa', nro, `EMPRESA INVENTADA SA » ${uo}`], ['Legajo', 'Apellido y Nombres', ...enc], ...filas])) });
  const a = imp('a.xlsx', '1', 'DEPOSITO', ['1100'], ['1', 'Sanguinetti', '1$500']);
  const b = imp('b.xlsx', '2', 'CHOFERES', ['1100', '2500'], ['2', 'Falcioni', '1$300', null], ['3', 'Erviti', null, 'pendiente'], ['4', 'Urzi', '1$70', null]);
  const t = readTabAxton(tabuladoSoloImportes(['1100 - Horas', '2500 - Premio'],
    [['1', 'Sanguinetti', 500, 0, 500], ['2', 'Falcioni', 300, 0, 300], ['4', 'Urzi', 80, 0, 80]], ['TOTAL GENERAL', '', 880, 0, 880]));
  const con = (entries) => {
    const n = mergeExpNov(entries);
    return runNovedadesLiquidacion(n.parsedRows, [], {
      period: '2026-07', novLiqConfig: DEFAULT_NOV_LIQ_CONFIG(), importadorMeta: n.parseMetadata,
      tabAxtonRows: t.parsedRows, tabAxtonMeta: t.parseMetadata,
    });
  };
  const solo = con([a]);
  const r = con([a, b]);
  assert('con un solo importador, los de la otra unidad salen como liquidados sin novedad', solo.summary.soloEnLiquidacion > 0);
  assert('con todos juntos, no', r.summary.soloEnLiquidacion === 0 && r.summary.coincide === 2 && r.summary.difiere === 1);
  assert('cada legajo queda con su unidad', r.unidadPorLegajo['1'].join() === 'DEPOSITO' && r.unidadPorLegajo['4'].join() === 'CHOFERES');
  assert('el valor ilegible es del legajo de SU archivo, no del que está en la misma fila del otro',
    r.noParseables.length === 1 && r.noParseables[0].legajo === '3' && r.noParseables[0].archivo === 'b.xlsx');
  const doble = con([a, b, b]);
  assert('el mismo importador cargado dos veces se dice en el resultado',
    doble.avisos.some(x => /más de un importador/.test(x)) && !r.avisos.some(x => /más de un importador/.test(x)));
  assert('una sola unidad sigue saliendo como antes', solo.unidadPorLegajo === undefined && solo.unidadOrganizativa.numero === '1');
}

// ── Un valor de la liquidación que no se puede leer, y el TOTAL de Δ (F-1, C-2, D-184) ─────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const color = r => semaforoTierOf(summarizeNovedadesLiquidacion(r), 50);
  const CON = ['1000 - Sueldo Basico', '1100 - Horas Extras'];
  const TOTAL = ['TOTAL GENERAL', null, null, 60, 270000, 5, 8000, 2, 278000];
  const nov = importador([['Legajo', 'Apellido y Nombres', '1000', '1100'],
    ['1', 'Sanguinetti', '30$5000', '5$1600'], ['2', 'Falcioni', '30$4000', null]]);
  const uno = ['1', 'Sanguinetti', 'Mensual', 30, 150000, 5, 8000, 1, 158000];
  const dos = ['2', 'Falcioni', 'Mensual', 30, 120000, null, null, 1, 120000];
  const extra = (cant, imp, cant2 = null, imp2 = null) => ['1', 'Sanguinetti', 'Ajuste', cant, imp, cant2, imp2, null, null];
  const de = (filas, mas = {}) => correr({ nov, tab: tabuladoConCantidades(CON, filas, TOTAL), ...mas });

  assert('una segunda liquidación con las celdas vacías no molesta', color(de([uno, extra(null, null), dos])) === 'ok');
  const medio = de([uno, extra(0, 'S/D'), dos]);
  const f = filaDe(medio, '1', '1000');
  assert('importe ilegible en una de las dos liquidaciones: no se compara contra el parcial, y no sale verde',
    f.liqImporte === null && f.difImporte === null && f.difCantidad === 0 && color(medio) === 'warn'
    && /quedó sin comparar: 1 valor ilegible de la liquidación/.test(summarizeNovedadesLiquidacion(medio).headline));
  assert('…la novedad queda «Sin comparar» en la planilla y en la ficha, que lo explica', estadoDeNovedad(f) === 'sinComparar'
    && (x => x.estado === 'sinComparar' && /no se puede leer como número/.test(x.body.conclusion.text))(buildFichasNovLiq(medio)[0]));
  const nada = de([uno, extra('S/D', '#N/D'), dos]);
  assert('sin poder leer ninguna medida es «no comparable» con su motivo, no «no se liquidó»',
    filaDe(nada, '1', '1000').banda === 'no_comparable' && filaDe(nada, '1', '1000').motivo === 'liquidacion_ilegible' && color(nada) === 'warn');
  const sola = de([['1', 'Sanguinetti', 'Mensual', 'S/D', 'S/D', 5, 8000, 1, 158000], dos]);
  assert('con una sola liquidación se comporta igual', filaDe(sola, '1', '1000').motivo === 'liquidacion_ilegible' && color(sola) === 'warn');
  const sinNov = de([uno, ['2', 'Falcioni', 'Mensual', 30, 120000, null, 'S/D', 1, 120000]]);
  assert('algo ilegible en un concepto sin novedad tampoco pasa callado',
    filaDe(sinNov, '2', '1100')?.motivo === 'liquidacion_ilegible' && color(sinNov) === 'warn');

  const tot = (...filas) => xlsxDe(HOJA_TOT, [['EA: Empresa Inventada | Reporte: Totales de Concepto | Periodo: 07/2026 - 07/2026 |'],
    ['Legajo', 'Nro', 'Concepto', 'Cantidad', 'Importe'], ...filas]);
  assert('si el Totales de Concepto trae el dato, se compara con ése',
    (r => filaDe(r, '1', '1000').difImporte === 0 && color(r) === 'ok')(de([uno, extra(0, 'S/D'), dos], { tot: tot(['1', '1000', 'Sueldo', 30, 150000], ['2', '1000', 'Sueldo', 30, 120000]) })));
  assert('…salvo que también tenga una fila ilegible',
    color(de([uno, extra(0, 'S/D'), dos], { tot: tot(['1', '1000', 'Sueldo', 30, 150000], ['1', '1000', 'Sueldo', 0, 'S/D'], ['2', '1000', 'Sueldo', 30, 120000]) })) === 'warn');

  assert('si la suma de Δ da la resta de los dos totales, no se agrega nada', notaDelTotal(de([uno, dos]).filas) === '');
  const sueltos = de([uno, ['3', 'Lucchetti', 'Mensual', 30, 90000, null, null, 1, 90000]]);
  assert('si no la da, la nota lo dice, y el TOTAL no cambia', /suma sólo lo comparado/.test(notaDelTotal(sueltos.filas))
    && sueltos.filas.reduce((t, x) => t + (x.difImporte ?? 0), 0) === 0);
}

console.log(`\n${ok} OK, ${fail} FAIL`);
if (fail > 0) process.exit(1);
