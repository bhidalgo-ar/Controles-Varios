// brutos.js — Controles del Reporte de Brutos
import { diffStats } from './semaforo.js';
import { isDiff, currentTolerance, toleranceOfResults } from './tolerance.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { renderPlanillaPanel, reporteColumns, NO_APLICA_REPORTE } from '../ui/planillaPanel.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmt, toNum } from '../utils/currency.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { groupRowsByLegajo, sumColumn, unreadableKeys, totalDeControl, lastRow, unirLegajos } from './consolidate.js';
import {
  conceptosFuera, medirCruce, resumirCruce, insightsDelCruce, puenteDelCruce, conClavesDeFaltantes, tieneValorReal,
  estadoDeConcepto, TEXTO_CONCEPTO, medirConcepto, tileDeConcepto, textoDiferencia, plural,
  avisoDeIlegibles, textoFaltantes, textoSinComparar, textoNada, textoLado, marcasDeFaltantes, columnaDeFaltantes,
} from './cruceDosLados.js';
import { EXPORT_CONTRACTS } from '../exports/contracts.js';
import { writeContractSheet, writeGroupedContractSheet, contractColDefs } from '../exports/contractSheet.js';
import { periodSuffix } from '../utils/dates.js';
import { resumenStats, RESUMEN_BLOCKS } from './resumenStats.js';
import {
  renderVerdict, renderTiles, renderIssues, renderResumenDetalle,
  mvClass, mvArrow, fmtSigned,
} from '../ui/resultBlocks.js';
//
// Modo 1 — "Controlar": cruza SAL_BASE y A_CTA_FUT_AUMEN del Reporte de Brutos
//   contra las columnas configuradas en el Tabulado (tabSalBaseColumn / tabACuFutAumenColumn).
//
// Modo 2 — "Generar Reporte": genera el Reporte de Brutos directamente desde el
//   Tabulado, sin necesitar el archivo de Brutos. Usa las columnas configuradas
//   en el mapeo del Tabulado y exporta a .xlsx sin columnas de control ni colores.

// ── Modo 1: Controlar ─────────────────────────────────────────────────────────

const REPORTE = 'Reporte de Brutos';

/** Los dos conceptos del control, con los dos lados y la diferencia de cada fila. */
const CONCEPTOS = [
  { key: 'salBase',     label: 'SAL_BASE',        rep: 'salBase',     tab: 'tabValSal', ctrl: 'ctrlSalBase' },
  { key: 'aCuFutAumen', label: 'A_CTA_FUT_AUMEN', rep: 'aCuFutAumen', tab: 'tabValAcu', ctrl: 'ctrlACuFutAumen' },
];
const paresDe = r => CONCEPTOS.map(c => ({ key: c.key, rep: r[c.rep], tab: r[c.tab], ctrl: r[c.ctrl],
  ilegible: r.ilegibles?.includes(c.key) }));

/** La cuenta del cruce: la comparten la tarjeta, el Detalle, la planilla y el semáforo. */
const medir = results => medirCruce(results.rows, paresDe, results.fuera);
/** Los empleados que cuentan como diferencia por estar en un solo archivo, para agruparlos en `motivos.js`. */
export const soloDeUnLadoBrutos = results => medir(results).solos;

/** Los conceptos que se controlan: todos menos los declarados ausentes (⊘) en el Paso 2. */
const controlados = results => CONCEPTOS.filter(c => !results.fuera?.omitidos.includes(c.key));

export function summarizeBrutos(results) {
  const s = results.summary;
  const m = medir(results);

  const { diffTotalAmount, worstCase } = diffStats(
    results.rows,
    CONCEPTOS.map(c => ({ key: c.ctrl, get: r => r[c.ctrl], label: c.label })),
    (row, field) => `${field.label} — leg. ${row.legajo}`
  );
  const conDif = CONCEPTOS.filter(c => results.rows.some(r => isDiff(r[c.ctrl]))).map(c => c.label);
  const labels = controlados(results).map(c => c.label);

  return {
    ...resumirCruce(m, {
      nombreReporte: REPORTE,
      conceptos: labels,
      notaDif: conDif.length === 1 ? `diferencias en ${conDif[0]}` : conDif.length ? `diferencias en ${conDif.join(' y ')}` : '',
      notaOk:  `${labels.join(' y ')} verificado${labels.length === 1 ? '' : 's'}`,
    }),
    insights: [
      ...CONCEPTOS.map(c => insightDeConcepto(c, results, s[c.key === 'salBase' ? 'conDifSalario' : 'conDifACuFutAumen'])),
      ...insightsDelCruce(m, REPORTE),
    ],
    diffTotalAmount,
    worstCase,
    resumen: resumenDelBrutos(results, m),
  };
}

function insightDeConcepto(c, results, conDif) {
  const e = estadoDeConcepto(results.rows, paresDe, results.fuera, c.key);
  return e === 'comparado'
    ? { type: conDif > 0 ? 'warning' : 'success', label: `diferencias ${c.label} vs Tabulado`, value: conDif }
    : { type: e === 'sinDatos' ? 'warning' : 'info', label: `${c.label} — ${TEXTO_CONCEPTO[e]}`, value: 0 };
}

export function runBrutos(brutosRows, tabRows, mapping) {
  const bm = mapping.brutos;
  const tm = mapping.tab;

  // Columnas del Tabulado para los conceptos. La resolución por código de
  // concepto ('1003' / '1017') vive en la auto-detección del Paso 2 (D-039), que
  // cubre los dos formatos de encabezado — el fallback que había acá buscaba una
  // columna llamada literalmente '1003' y era letra muerta contra un Tabulado
  // real, donde Meta4 la exporta '1003-SUELDO'.
  const salBaseTabCol   = tm.tabSalBaseColumn    || null;
  const aCuFutAuTabCol  = tm.tabACuFutAumenColumn || null;

  // Un legajo puede tener más de una liquidación en el mes (ej: baja después de
  // haber cobrado el mensual), en el Tabulado y también en el reporte. Meta4
  // informa el total sumado, así que se consolidan los DOS lados por legajo
  // (ver ./consolidate.js) — comparar una liquidación suelta contra un total
  // consolidado da una diferencia falsa.
  const keyFn = makeLegajoKey(mapping.legajoKeyMode);
  const tabGroups = groupRowsByLegajo(tabRows, tm.empleadoColumn, { keyFn });
  const tabByLegajo = new Map();
  for (const [id, group] of tabGroups) {
    const last   = lastRow(group);
    const valSal = sumColumn(group, salBaseTabCol);
    const valAcu = sumColumn(group, aCuFutAuTabCol);
    const nombre = tm.apellidoNombreColumn ? norm(last[tm.apellidoNombreColumn]) : '';
    const ilegibles = unreadableKeys(group, { salBase: salBaseTabCol, aCuFutAumen: aCuFutAuTabCol });
    tabByLegajo.set(id, { valSal, valAcu, nombre, ilegibles });
  }

  const fuera = conceptosFuera([
    { key: 'salBase',     label: 'SAL_BASE',        rep: bm.salBaseColumn,     tab: salBaseTabCol },
    { key: 'aCuFutAumen', label: 'A_CTA_FUT_AUMEN', rep: bm.aCuFutAumenColumn, tab: aCuFutAuTabCol },
  ]);
  const seControla = key => !fuera.omitidos.includes(key);

  const rows = unirLegajos(
    groupRowsByLegajo(brutosRows, bm.legajoColumn, { keyFn }),
    tabByLegajo,
    t => (seControla('salBase') && tieneValorReal(t.valSal)) || (seControla('aCuFutAumen') && tieneValorReal(t.valAcu))
      || t.ilegibles.some(seControla),
  ).map(({ legajo, group, tab: delTab, soloEn }) => {
    const salBase     = sumColumn(group, bm.salBaseColumn);
    const aCuFutAumen = sumColumn(group, bm.aCuFutAumenColumn);
    const tab         = delTab ?? { valSal: null, valAcu: null };
    // Los conceptos con algún importe que no se pudo leer, en cualquiera de los dos archivos.
    const ilegibles   = [...(tab.ilegibles || []), ...unreadableKeys(group, { salBase: bm.salBaseColumn, aCuFutAumen: bm.aCuFutAumenColumn })];

    const ctrlSalBase     = tab.valSal !== null && salBase !== null
      ? tab.valSal - salBase : null;
    const ctrlACuFutAumen = tab.valAcu !== null && aCuFutAumen !== null
      ? tab.valAcu - aCuFutAumen : null;

    return {
      legajo,
      nombre:       tab.nombre ?? '',
      soloEn,
      salBase,
      aCuFutAumen,
      tabValSal:    tab.valSal,
      tabValAcu:    tab.valAcu,
      ctrlSalBase,
      ctrlACuFutAumen,
      ...(ilegibles.length ? { ilegibles } : {}),
    };
  });

  const conDifSalario     = rows.filter(r => isDiff(r.ctrlSalBase)).length;
  const conDifACuFutAumen = rows.filter(r => isDiff(r.ctrlACuFutAumen)).length;
  const sinTabData        = rows.filter(r => r.tabValSal === null && r.tabValAcu === null).length;

  return {
    summary: { total: rows.length, conDifSalario, conDifACuFutAumen, sinTabData },
    rows,
    period: mapping.period || '',
    // El modo de clave de legajo del cliente (D-038): el `summarize` publica las
    // claves de los legajos con diferencia para los cortes cruzados del Resumen
    // (specs/vista-estandar-resumen.md §4), y ahí tiene que ser la MISMA clave
    // que usan los otros controles del run.
    legajoKeyMode: mapping.legajoKeyMode || null,
    // Qué concepto no se cruza por cómo se asignaron las columnas en el Paso 2.
    fuera,
    // El puente del Resumen: Total Tabulado → Diferencia comparada → Total Reporte. Los dos conceptos
    // juntos: el mapa de la spec declara un solo puente por control, no uno por concepto.
    bridge: puenteDelCruce(rows, paresDe, fuera, { totalReporte: 'Total Reporte', nombreReporte: REPORTE }),
  };
}

function brutosDiffAmount(r) {
  return Math.abs(r.ctrlSalBase ?? 0) + Math.abs(r.ctrlACuFutAumen ?? 0);
}
// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// Este control tiene DOS conceptos independientes por legajo (SAL_BASE y
// A_CTA_FUT_AUMEN) que pueden diferir cada uno por su lado — hasta en sentido
// contrario. `resumenStats` agrupa y suma sobre una lista de "casos", así que
// acá se abre cada legajo en hasta dos instancias (una por concepto con
// diferencia): es lo mismo que ya hace `renderIssues` al separar "SAL_BASE
// $X · A_CTA_FUT_AUMEN $Y" en la misma fila, y es lo que permite que "byCause"
// junte los dos conceptos por separado (§4 de la spec) en vez de uno solo por
// legajo, que escondería el caso de un legajo con las dos diferencias.
function instanciasPorConceptoBrutos(rows) {
  const out = [];
  for (const r of rows) {
    if (isDiff(r.ctrlSalBase))     out.push({ legajo: r.legajo, nombre: r.nombre, concepto: 'SAL_BASE',        dif: r.ctrlSalBase });
    if (isDiff(r.ctrlACuFutAumen)) out.push({ legajo: r.legajo, nombre: r.nombre, concepto: 'A_CTA_FUT_AUMEN', dif: r.ctrlACuFutAumen });
  }
  return out;
}

function resumenDelBrutos(results, m) {
  const legajoKey = makeLegajoKey(results.legajoKeyMode);
  const instancias = instanciasPorConceptoBrutos(results.rows);

  const resumen = resumenStats({
    unit: 'legajo',
    tolerance: currentTolerance(),
    rows: instancias,
    diff: (i) => i.dif,
    key: (i) => legajoKey(i.legajo),
    unitLabel: (i) => i.nombre,
    cause: (i) => ({ key: i.concepto, label: i.concepto }),
    top: (i) => ({ legajo: i.legajo, nombre: i.nombre, rubro: i.concepto }),
    bridge: results.bridge || null,
    // Este control no trae empresa: una sola razón social por corrida.
    notApplicable: ['group'],
  });
  return conClavesDeFaltantes(resumen, m.solos, { key: r => legajoKey(r.legajo), unitLabel: r => r.nombre });
}

export function renderBrutosResults(results, container) {
  const { rows } = results;

  if (rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  const m = medir(results);
  const relevantRows  = m.relevantes;
  const diffRows      = m.conDif;
  const noValueCount  = rows.length - relevantRows.length;
  const labels        = controlados(results).map(c => c.label).join(' y ');
  const faltantes     = textoFaltantes(m, REPORTE);
  const sinComparar   = textoSinComparar(m, REPORTE);
  // Cómo quedó cada concepto. Los que están en un solo archivo no entran en la resta: van aparte.
  const porConcepto = CONCEPTOS.map(c => ({
    label: c.label,
    estado: estadoDeConcepto(rows, paresDe, results.fuera, c.key),
    medida: medirConcepto(m, paresDe, c.key),
  }));

  container.innerHTML = '';

  renderResumenDetalle(container, {
    controlId: 'brutos',
    resumen(panel) {
      const limpio = !m.nada && diffRows.length === 0 && !m.incompleto;
      renderVerdict(panel, {
        tone: limpio ? 'ok' : 'warn',
        title: m.nada
          ? 'No se pudo comparar ningún legajo.'
          : limpio
          ? `${labels} coincide${labels.includes(' y ') ? 'n' : ''} con el Tabulado en todos los legajos.`
          : diffRows.length === 0
          ? 'No hay diferencias en lo que se pudo comparar, pero algo quedó afuera.'
          : `${diffRows.length} de ${relevantRows.length} legajos tienen diferencia en ${labels.replace(' y ', ' o ')}.`,
        body: m.nada
          ? textoNada(m, { nombreReporte: REPORTE, conceptos: controlados(results).map(c => c.label) })
          : [
            limpio ? `${plural(m.comparados.length, 'legajo verificado', 'legajos verificados')} contra el Tabulado, sin diferencias.` : '',
            faltantes ? `<strong>${faltantes}</strong>.` : '',
            sinComparar ? `Quedó afuera: <strong>${sinComparar}</strong>.` : '',
            diffRows.length > 0
              ? `${textoDiferencia(m, porConcepto, 'Tab − Brutos')} El detalle completo está en la solapa «Planilla».`.trim()
              : '',
          ].filter(Boolean).join(' '),
      });

      renderTiles(panel, [
        { label: 'Legajos evaluados', value: m.comparados.length,
          sub: m.sinComparar.length > 0
            ? `${m.sinComparar.length} con dato de un solo lado (sin comparar)`
            : noValueCount > 0 ? `${noValueCount} sin valor real (no se muestran)` : 'en los dos archivos' },
        { label: 'Sin diferencia', value: m.sinDiferencia.length, tone: m.sinDiferencia.length > 0 ? 'ok' : undefined },
        { label: 'Con diferencia', value: diffRows.length, tone: diffRows.length > 0 ? 'error' : (m.nada ? undefined : 'ok'),
          sub: faltantes || undefined },
        ...porConcepto.map(c => tileDeConcepto(c.label, c.estado, c.medida, m)),
      ]);

      if (diffRows.length > 0) {
        // Al que está en un solo archivo lo ordena su importe: no tiene una resta que mirar.
        const pesoDe = r => (m.esSolo(r) ? m.importeDeUnLado(r) : brutosDiffAmount(r));
        const top = [...diffRows].sort((a, b) => pesoDe(b) - pesoDe(a)).slice(0, 5);
        renderIssues(panel, {
          heading: `Casos para revisar · ${top.length} de ${diffRows.length}`,
          items: top.map(r => {
            if (m.esSolo(r)) {
              return {
                sev: 'hi',
                who: r.nombre || `Legajo ${r.legajo}`,
                sub: `Legajo ${r.legajo}`,
                what: textoLado(r, REPORTE),
                why: 'Está en un solo archivo: el importe es el que trae ése.',
                right: fmt(m.importeDeUnLado(r) || null),
              };
            }
            const bits = [];
            if (isDiff(r.ctrlSalBase)) bits.push(`SAL_BASE ${fmt(r.ctrlSalBase)}`);
            if (isDiff(r.ctrlACuFutAumen)) bits.push(`A_CTA_FUT_AUMEN ${fmt(r.ctrlACuFutAumen)}`);
            const worst = Math.abs(r.ctrlSalBase ?? 0) >= Math.abs(r.ctrlACuFutAumen ?? 0) ? r.ctrlSalBase : r.ctrlACuFutAumen;
            return {
              sev: bits.length > 1 ? 'hi' : 'lo',
              // Sin `esc()`: `renderIssues` ya escapa `who` (se veía "SANGUINETTI &amp;amp; FALCIONI").
              who: r.nombre || `Legajo ${r.legajo}`,
              sub: `Legajo ${r.legajo}`,
              what: bits.join(' · '),
              why: 'Diferencia Tab − Brutos.',
              right: `<span class="${mvClass(worst)}">${mvArrow(worst)} ${fmtSigned(worst)}</span>`,
            };
          }),
        });
      }
    },
    planilla(panel) { renderBrutosPlanilla(panel, { relevantRows, results, m }); },
  });
}

// ── La planilla (§5 de specs/vista-estandar-resultados.md) ───────────────────
//
// Dos bandas, una por concepto, y adentro de cada una las tres columnas de
// siempre: lo que informa el Reporte de Brutos, lo que dice el Tabulado y la
// resta. El tinte de las bandas lo pone la pieza compartida — hasta acá este
// módulo lo escribía a mano en celeste y lila, y el lila no es de la marca.
const COLS_BRUTOS = [
  { key: 'legajo', label: 'Legajo',            band: 'Identificación' },
  { key: 'nombre', label: 'Apellido y Nombre', band: 'Identificación' },

  { key: 'salBase',     label: 'Brutos', sub: 'lo que informa el reporte',        band: 'Salario Base', num: true },
  { key: 'tabValSal',   label: 'Tab',    sub: 'la columna de sueldo del Tabulado', band: 'Salario Base', num: true },
  { key: 'ctrlSalBase', label: 'CTRL',   sub: 'Tab − Brutos',                      band: 'Salario Base', diff: true, close: true,
    absentLabel: 'sin comparar',
    total: (rows) => totalDeControl(rows, 'tabValSal', 'salBase', 'ctrlSalBase') },

  { key: 'aCuFutAumen',     label: 'Brutos', sub: 'lo que informa el reporte',              band: 'A Cta Fut Aumen', num: true },
  { key: 'tabValAcu',       label: 'Tab',    sub: 'la columna A_CTA_FUT_AUMEN del Tabulado', band: 'A Cta Fut Aumen', num: true },
  { key: 'ctrlACuFutAumen', label: 'CTRL',   sub: 'Tab − Brutos',                            band: 'A Cta Fut Aumen', diff: true, close: true,
    absentLabel: 'sin comparar',
    total: (rows) => totalDeControl(rows, 'tabValAcu', 'aCuFutAumen', 'ctrlACuFutAumen') },
];

/** En qué archivo no está el empleado, con las mismas palabras que la columna de la pantalla. '' si está en los dos. */
const faltaEn = r => columnaDeFaltantes([r], REPORTE)[0]?.cell(r) ?? '';

function renderBrutosPlanilla(container, { relevantRows, results, m }) {
  const tolerance = currentTolerance();   // el del momento en que se dibuja: el botón se aprieta después
  // Exportar siempre incluye todos los legajos evaluados, sin importar el filtro de pantalla.
  const csvHeaders = ['Legajo', 'Nombre', 'Falta en', 'SAL_BASE', 'CTRL SALARIO BASE', 'A_CTA_FUT_AUMEN', 'CTRL A_CTA_FUT_AUMEN', 'SAL_BASE (Tab)', 'A_CTA_FUT (Tab)'];
  const csvRows = () => relevantRows.map(r => [r.legajo, r.nombre, faltaEn(r), fmt(r.salBase), fmt(r.ctrlSalBase), fmt(r.aCuFutAumen), fmt(r.ctrlACuFutAumen), fmt(r.tabValSal), fmt(r.tabValAcu)]);

  renderPlanillaPanel(container, {
    columns: [...COLS_BRUTOS.slice(0, 2), ...columnaDeFaltantes(relevantRows, REPORTE), ...COLS_BRUTOS.slice(2)],
    rows: relevantRows,
    unitLabel: 'legajos',
    estadoDe: m.estadoDe,
    marcas: marcasDeFaltantes(relevantRows, REPORTE),
    getLabel: r => `${r.legajo} — ${r.nombre}`,
    empty: 'Ningún legajo tiene valor real en SAL_BASE o A_CTA_FUT_AUMEN.',
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportBrutosToXlsx({ ...results, rows: relevantRows }, tolerance),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `Brutos_Control_${periodSuffix(results.period)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
  });
}

// ── Modo 2: Generar Reporte ───────────────────────────────────────────────────

export function runBrutosReporte(_primaryRows, tabRows, mapping) {
  const tm     = mapping.tab;
  const period = mapping.period || '';

  // FECHA_INI y FECHA_FIN: primer y último día hábil del período
  const [year, month] = period.split('-').map(Number);
  const fecIniStr = (year && month) ? fmtDateAR(firstBusinessDay(year, month)) : '';
  const fecFinStr = (year && month) ? fmtDateAR(lastBusinessDay(year, month))  : '';

  // La columna de nombre puede ser combinada (apellidoNombreColumn) o
  // separada (tabNombreColumn + tabApellido1Column)
  const nombreCol   = tm.tabNombreColumn   || tm.apellidoNombreColumn || null;
  const apellido1Col = tm.tabApellido1Column || null;

  // Un legajo puede tener más de una liquidación en el mes (ej: baja después
  // de haber cobrado el mensual). Consolidamos por legajo: los importes se
  // suman (igual que hace Meta4 en el Reporte de Brutos real) y los datos de
  // referencia (nombre, fechas, puesto) se toman de la última liquidación.
  const tabGroups = groupRowsByLegajo(tabRows, tm.empleadoColumn, {
    keyFn: makeLegajoKey(mapping.legajoKeyMode),
  });
  const rows = [...tabGroups.entries()].map(([legajo, group]) => {
    const last = lastRow(group);
    const ilegibles = unreadableKeys(group, { salBase: tm.tabSalBaseColumn, aCuFutAumen: tm.tabACuFutAumenColumn });
    return {
      fecIni:      fecIniStr,
      fecFin:      fecFinStr,
      legajo,
      nombre:      nombreCol    ? norm(last[nombreCol])                      : null,
      apellido1:   apellido1Col ? norm(last[apellido1Col])                  : null,
      fecAlta:     tm.tabFecAltaColumn ? fmtDate(last[tm.tabFecAltaColumn]) : null,
      fecBaja:     tm.tabFecBajaColumn ? fmtDate(last[tm.tabFecBajaColumn]) : null,
      fecPago:     tm.tabFecPagoColumn ? fmtDate(last[tm.tabFecPagoColumn]) : null,
      salBase:     sumColumn(group, tm.tabSalBaseColumn),
      aCuFutAumen: sumColumn(group, tm.tabACuFutAumenColumn),
      puesto:      tm.puestoColumn ? norm(last[tm.puestoColumn]) : null,
      ...(ilegibles.length ? { ilegibles } : {}),
    };
  });

  return {
    summary: { total: rows.length },
    rows,
    period,
    cols: {
      hasNombre:    !!nombreCol,
      hasApellido1: !!apellido1Col,
      hasFecAlta:   !!tm.tabFecAltaColumn,
      hasFecBaja:   !!tm.tabFecBajaColumn,
      hasFecPago:   !!tm.tabFecPagoColumn,
      hasSalBase:   !!tm.tabSalBaseColumn,
      hasACuFut:    !!tm.tabACuFutAumenColumn,
      hasPuesto:    !!tm.puestoColumn,
    },
  };
}

export function summarizeBrutosReporte(results) {
  // Mismo criterio que `renderBrutosReporteResults`: sin ninguna columna del
  // Tabulado mapeada, el reporte sale vacío salvo por lo fijo (FECHA_INI/FIN e
  // ID_EMPLEADO) y no hay nada para descargar todavía.
  const sinColumnas = !Object.values(results.cols).some(Boolean);
  const total = results.summary.total;

  return {
    status:   sinColumnas ? 'warning' : 'info',
    headline: sinColumnas
      ? 'No hay columnas configuradas en el Tabulado para el Reporte de Brutos — no se puede descargar.'
      : `Reporte de Brutos generado — ${total} registro${total === 1 ? '' : 's'}, listo para descargar.${avisoDeIlegibles(results.rows)}`,
    insights: [],
    // Genera el reporte desde el Tabulado — no hay una segunda fuente contra
    // la cual cruzar, así que no aplica un semáforo de diferencias (D-077/D-078).
    unit:            null,
    unitsTotal:      null,
    unitsWithDiff:   null,
    diffTotalAmount: null,
    worstCase:       null,
    contextNote:     sinColumnas
      ? 'Volvé a cargar el Tabulado y completá los campos de la sección "Brutos".'
      : null,
    // No cruza dos archivos: no hay escala, puente, lados ni cortes que
    // dibujar. La declaración explícita es lo que el candado de CI reconoce
    // como migrado (specs/vista-estandar-resumen.md §4).
    resumen: resumenStats({ unit: null, rows: [], notApplicable: RESUMEN_BLOCKS }),
  };
}

const BRUTOS_REPORTE_CONTRACT = EXPORT_CONTRACTS.brutos_reporte;
const BRUTOS_CONTROLAR_CONTRACT = EXPORT_CONTRACTS.brutos;

export function renderBrutosReporteResults(results, container) {
  const { rows, cols } = results;

  if (rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  // Columnas: SIEMPRE las 11 del contrato, en su orden — layout:'fijo'
  // (D-041). Antes esta lista se armaba con `cols.has*` y la columna
  // DESAPARECÍA si la clave de origen no estaba mapeada (Paso 4a de
  // specs/contrato-export.md); ahora sale igual para pantalla, CSV y xlsx
  // porque las tres leen `BRUTOS_REPORTE_CONTRACT.columns` — un solo lugar.
  const colDefs = contractColDefs(BRUTOS_REPORTE_CONTRACT);

  // "Sin columnas configuradas" ya no se puede leer del largo de `colDefs`
  // (ahora siempre son 11): es que ninguna de las columnas opcionales del
  // Tabulado esté mapeada — el reporte sale igual, pero vacío salvo
  // FECHA_INI/FECHA_FIN/ID_EMPLEADO.
  const sinColumnas = !Object.values(cols).some(Boolean);

  container.innerHTML = '';

  renderResumenDetalle(container, {
    controlId: 'brutos_reporte',
    resumen(panel) {
      renderVerdict(panel, {
        tone: sinColumnas ? 'warn' : 'info',
        title: sinColumnas
          ? 'No hay columnas configuradas en el Tabulado para el Reporte de Brutos.'
          : `Reporte de Brutos generado — ${rows.length} registro${rows.length === 1 ? '' : 's'}.`,
        body: sinColumnas
          ? 'Volvé a cargar el Tabulado y completá los campos de la sección "Brutos".'
          : 'Armado directo desde el Tabulado. El detalle completo está en la solapa «Planilla».',
      });
      if (!sinColumnas) {
        const mapeadas = 3 + Object.values(cols).filter(Boolean).length; // 3 fijas + opcionales
        renderTiles(panel, [
          { label: 'Registros', value: rows.length },
          { label: 'Columnas mapeadas', value: `${mapeadas} / ${colDefs.length}` },
        ]);
      }
    },
    planilla(panel) { renderBrutosReportePlanilla(panel, { rows, cols, colDefs, sinColumnas, results }); },
  });
}

// ── La planilla del Reporte (§5) ─────────────────────────────────────────────
//
// Las columnas y su orden son las del contrato de exportación —o sea, las del
// archivo que se entrega— y no se tocan. Lo que agrega la vista estándar es la
// BANDA (qué es cada bloque de columnas) y el SUBLABEL: de dónde sale cada
// valor. Es lo que contesta, sin preguntar, la duda de siempre: si un importe
// del reporte es el de una liquidación o el de todas las del mes.
const BANDAS_REPORTE_BRUTOS = {
  fecIni:      { band: 'Identificación',    sub: 'primer día hábil del período' },
  fecFin:      { band: 'Identificación',    sub: 'último día hábil del período' },
  legajo:      { band: 'Identificación',    sub: 'el legajo del Tabulado' },
  nombre:      { band: 'Identificación',    sub: 'de la última liquidación del mes' },
  apellido1:   { band: 'Identificación',    sub: 'de la última liquidación del mes' },
  fecAlta:     { band: 'Fechas del legajo', sub: 'de la última liquidación del mes' },
  fecBaja:     { band: 'Fechas del legajo', sub: 'de la última liquidación del mes' },
  fecPago:     { band: 'Fechas del legajo', sub: 'de la última liquidación del mes' },
  salBase:     { band: 'Importes del mes',  sub: 'suma de todas las liquidaciones del mes' },
  aCuFutAumen: { band: 'Importes del mes',  sub: 'suma de todas las liquidaciones del mes' },
  puesto:      { band: 'Puesto',            sub: 'de la última liquidación del mes' },
};

function renderBrutosReportePlanilla(container, { rows, cols, colDefs, sinColumnas, results }) {
  if (sinColumnas) {
    container.innerHTML = '';
    return;
  }

  const legajoKey = colDefs.find(c => c.key === 'legajo') ? 'legajo' : colDefs[0].key;
  const nombreKey = cols.hasNombre ? 'nombre' : (cols.hasApellido1 ? 'apellido1' : null);

  const csvHeaders = colDefs.map(c => c.label);
  const csvRows = () => rows.map(r => colDefs.map(c => c.type === 'num' ? fmt(r[c.key]) : (r[c.key] ?? '')));

  renderPlanillaPanel(container, {
    columns: reporteColumns(colDefs, BANDAS_REPORTE_BRUTOS),
    rows,
    unitLabel: 'legajos',
    // Este control no cruza nada: genera el archivo desde el Tabulado. Los cinco
    // chips salen igual —los cuatro de caso en gris y con su porqué— para que la
    // barra sea la misma que en las otras veinte pantallas.
    estadoDe: () => null,
    noAplica: NO_APLICA_REPORTE,
    getLabel: r => nombreKey ? `${r[legajoKey]} — ${r[nombreKey]}` : `${r[legajoKey]}`,
    // stickyCols:0 — la 1ª y la 2ª columna son FECHA_INI/FECHA_FIN (el orden es
    // el del archivo entregable), no Legajo/Nombre: anclarlas no ayudaría a nadie.
    stickyCols: 0,
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportBrutosReporteToXlsx(results),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `Brutos_Reporte_${periodSuffix(results.period)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
  });
}

// ── Exports a Excel ───────────────────────────────────────────────────────────

export async function exportBrutosToXlsx(results, tolerance = toleranceOfResults(results)) {
  await loadExcelJS();
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();
  const rows = results.rows.map(r => ({ ...r, faltaEn: faltaEn(r) || null }));
  writeGroupedContractSheet(wb, BRUTOS_CONTROLAR_CONTRACT, rows, { tolerance });
  await downloadWorkbook(wb, `Brutos_Control_${periodSuffix(results.period)}.xlsx`, { control: 'Brutos', period: results.period });
}

async function exportBrutosReporteToXlsx(results) {
  await loadExcelJS();

  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();

  // Única fuente de las 11 columnas — layout:'fijo' (Paso 4a): salen siempre
  // las mismas, en el mismo orden que la tabla de pantalla y el CSV.
  writeContractSheet(wb, BRUTOS_REPORTE_CONTRACT, results.rows);

  await downloadWorkbook(wb, `Brutos_Reporte_${periodSuffix(results.period)}.xlsx`);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Limpieza de texto (nombre, puesto). La clave de legajo NO sale de acá: sale
// de `makeLegajoKey(mapping.legajoKeyMode)` (D-038).
function norm(v) { return v != null ? String(v).trim() : ''; }

function fmtRaw(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

// Convierte un serial de fecha Excel (ej: 45734) a "D/M/YYYY".
// Si el valor no es un serial válido (ya viene como texto de fecha), lo devuelve tal cual.
function fmtDate(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  // Seriales razonables: > 1 (post 1900) y < 100000 (no es un importe)
  if (!isNaN(n) && n > 1 && n < 100000 && String(v).trim() !== '') {
    const d = new Date(Math.round((n - 25569) * 86400 * 1000));
    return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`;
  }
  // Ya viene como string de fecha u otro formato — lo devuelve sin cambios
  const s = String(v).trim();
  return s === '' ? null : s;
}

// Primer día hábil (lun–vie) del mes
function firstBusinessDay(year, month) {
  const d = new Date(year, month - 1, 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}

// Último día hábil (lun–vie) del mes
function lastBusinessDay(year, month) {
  const d = new Date(year, month, 0); // día 0 del mes siguiente = último del actual
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  return d;
}

// Fecha como D/M/YYYY (formato usado en el archivo de Brutos)
function fmtDateAR(d) {
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}
