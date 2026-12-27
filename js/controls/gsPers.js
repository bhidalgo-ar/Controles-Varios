// gsPers.js — Controles de Gastos Personales y Cochera (GS Pers)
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
// Modo 1 — "Controlar": cruza GTOS_PERSONALES y DTO_COCHERA del Reporte de GS Pers
//   contra las columnas configuradas en el Tabulado (tabGtosPersonalesColumn / tabDtoCocheraColumn).
//
// Modo 2 — "Generar Reporte": genera el Reporte de GS Pers directamente desde el
//   Tabulado, sin necesitar el archivo externo. Exporta a .xlsx sin colores de control.

// ── Modo 1: Controlar ─────────────────────────────────────────────────────────

const REPORTE = 'Reporte de GS Pers';

/** Los dos conceptos del control, con los dos lados y la diferencia de cada fila. */
const CONCEPTOS = [
  { key: 'gtos', label: 'GTOS_PERSONALES', rep: 'gtos', tab: 'tabValGtos', ctrl: 'ctrlGtos' },
  { key: 'dto',  label: 'DTO_COCHERA',     rep: 'dto',  tab: 'tabValDto',  ctrl: 'ctrlDto' },
];
const paresDe = r => CONCEPTOS.map(c => ({ key: c.key, rep: r[c.rep], tab: r[c.tab], ctrl: r[c.ctrl],
  ilegible: r.ilegibles?.includes(c.key) }));

/** La cuenta del cruce: la comparten la tarjeta, el Detalle, la planilla y el semáforo. */
const medir = results => medirCruce(results.rows, paresDe, results.fuera);
/** Los empleados que cuentan como diferencia por estar en un solo archivo, para agruparlos en `motivos.js`. */
export const soloDeUnLadoGsPers = results => medir(results).solos;

/** Los conceptos que se controlan: todos menos los declarados ausentes (⊘) en el Paso 2. */
const controlados = results => CONCEPTOS.filter(c => !results.fuera?.omitidos.includes(c.key));

export function summarizeGsPers(results) {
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
      notaDif: conDif.length ? `diferencias en ${conDif.join(' y ')}` : '',
      notaOk:  `${labels.join(' y ')} verificado${labels.length === 1 ? '' : 's'}`,
    }),
    insights: [
      ...CONCEPTOS.map(c => insightDeConcepto(c, results, s[c.key === 'gtos' ? 'conDifGtos' : 'conDifDto'])),
      ...insightsDelCruce(m, REPORTE),
    ],
    diffTotalAmount,
    worstCase,
    resumen: resumenDelGsPers(results, m),
  };
}

function insightDeConcepto(c, results, conDif) {
  const e = estadoDeConcepto(results.rows, paresDe, results.fuera, c.key);
  return e === 'comparado'
    ? { type: conDif > 0 ? 'warning' : 'success', label: `diferencias ${c.label} vs Tabulado`, value: conDif }
    : { type: e === 'sinDatos' ? 'warning' : 'info', label: `${c.label} — ${TEXTO_CONCEPTO[e]}`, value: 0 };
}

export function runGsPers(gsRows, tabRows, mapping) {
  const gm = mapping.gs_pers;
  const tm = mapping.tab;

  const gtosTabCol = tm.tabGtosPersonalesColumn || null;
  const dtoTabCol  = tm.tabDtoCocheraColumn     || null;

  // Los dos lados se consolidan por legajo: un legajo puede tener más de una
  // liquidación en el mes (ej: mensual + baja) y el reporte informa el total
  // sumado (ver ./consolidate.js). Este control ya arrastró el bug dos veces —
  // en modo Controlar y en modo Reporte — por tener el helper copiado.
  const keyFn = makeLegajoKey(mapping.legajoKeyMode);
  const tabByLegajo = new Map();
  for (const [id, group] of groupRowsByLegajo(tabRows, tm.empleadoColumn, { keyFn })) {
    tabByLegajo.set(id, {
      valGtos: sumColumn(group, gtosTabCol),
      valDto:  sumColumn(group, dtoTabCol),
      ilegibles: unreadableKeys(group, { gtos: gtosTabCol, dto: dtoTabCol }),
    });
  }

  const fuera = conceptosFuera([
    { key: 'gtos', label: 'GTOS_PERSONALES', rep: gm.gtosPersonalesColumn, tab: gtosTabCol },
    { key: 'dto',  label: 'DTO_COCHERA',     rep: gm.dtoCocheraColumn,     tab: dtoTabCol },
  ]);
  const seControla = key => !fuera.omitidos.includes(key);

  const rows = unirLegajos(
    groupRowsByLegajo(gsRows, gm.legajoColumn, { keyFn }),
    tabByLegajo,
    t => (seControla('gtos') && tieneValorReal(t.valGtos)) || (seControla('dto') && tieneValorReal(t.valDto))
      || t.ilegibles.some(seControla),
  ).map(({ legajo, group, tab: delTab, soloEn }) => {
    const gtos   = sumColumn(group, gm.gtosPersonalesColumn);
    const dto    = sumColumn(group, gm.dtoCocheraColumn);
    const tab    = delTab ?? { valGtos: null, valDto: null };
    // Los conceptos con algún importe que no se pudo leer, en cualquiera de los dos archivos.
    const ilegibles = [...(tab.ilegibles || []), ...unreadableKeys(group, { gtos: gm.gtosPersonalesColumn, dto: gm.dtoCocheraColumn })];

    const ctrlGtos = tab.valGtos !== null && gtos !== null ? tab.valGtos - gtos : null;
    const ctrlDto  = tab.valDto  !== null && dto  !== null ? tab.valDto  - dto  : null;

    return {
      legajo,
      soloEn,
      gtos,
      dto,
      tabValGtos: tab.valGtos,
      tabValDto:  tab.valDto,
      ctrlGtos,
      ctrlDto,
      ...(ilegibles.length ? { ilegibles } : {}),
    };
  });

  const conDifGtos  = rows.filter(r => isDiff(r.ctrlGtos)).length;
  const conDifDto   = rows.filter(r => isDiff(r.ctrlDto)).length;
  const sinTabData  = rows.filter(r => r.tabValGtos === null && r.tabValDto === null).length;

  return {
    summary: { total: rows.length, conDifGtos, conDifDto, sinTabData },
    rows,
    period: mapping.period || '',
    // Ver el comentario largo en brutos.js: misma clave (D-038), mismo puente
    // (D-086), mismo motivo.
    legajoKeyMode: mapping.legajoKeyMode || null,
    fuera,
    bridge: puenteDelCruce(rows, paresDe, fuera, { totalReporte: 'Total Reporte', nombreReporte: REPORTE }),
  };
}

function gsPersDiffAmount(r) {
  return Math.abs(r.ctrlGtos ?? 0) + Math.abs(r.ctrlDto ?? 0);
}

// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// Mismo criterio que brutos.js: dos conceptos independientes por legajo, así
// que se abre cada legajo en hasta dos instancias (una por concepto con
// diferencia) para que "byCause" los junte por separado.
function instanciasPorConceptoGsPers(rows) {
  const out = [];
  for (const r of rows) {
    if (isDiff(r.ctrlGtos)) out.push({ legajo: r.legajo, concepto: 'GTOS_PERSONALES', dif: r.ctrlGtos });
    if (isDiff(r.ctrlDto))  out.push({ legajo: r.legajo, concepto: 'DTO_COCHERA',      dif: r.ctrlDto });
  }
  return out;
}

function resumenDelGsPers(results, m) {
  const legajoKey = makeLegajoKey(results.legajoKeyMode);
  const instancias = instanciasPorConceptoGsPers(results.rows);

  const resumen = resumenStats({
    unit: 'legajo',
    tolerance: currentTolerance(),
    rows: instancias,
    diff: (i) => i.dif,
    key: (i) => legajoKey(i.legajo),
    // Este control no trae el nombre del legajo (ver COLS_GS_PERS): sin
    // `unitLabel`, "Por dónde empezar" muestra sólo el número de legajo.
    cause: (i) => ({ key: i.concepto, label: i.concepto }),
    top: (i) => ({ legajo: i.legajo, rubro: i.concepto }),
    bridge: results.bridge || null,
    // Este control no trae empresa: una sola razón social por corrida.
    notApplicable: ['group'],
  });
  return conClavesDeFaltantes(resumen, m.solos, { key: r => legajoKey(r.legajo) });
}

export function renderGsPersResults(results, container) {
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
    controlId: 'gs_pers',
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
              ? `${textoDiferencia(m, porConcepto, 'Tab − GS Pers')} El detalle completo está en la solapa «Planilla».`.trim()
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
        const pesoDe = r => (m.esSolo(r) ? m.importeDeUnLado(r) : gsPersDiffAmount(r));
        const top = [...diffRows].sort((a, b) => pesoDe(b) - pesoDe(a)).slice(0, 5);
        renderIssues(panel, {
          heading: `Casos para revisar · ${top.length} de ${diffRows.length}`,
          items: top.map(r => {
            if (m.esSolo(r)) {
              return {
                sev: 'hi',
                who: `Legajo ${r.legajo}`,
                what: textoLado(r, REPORTE),
                why: 'Está en un solo archivo: el importe es el que trae ése.',
                right: fmt(m.importeDeUnLado(r) || null),
              };
            }
            const bits = [];
            if (isDiff(r.ctrlGtos)) bits.push(`GTOS_PERSONALES ${fmt(r.ctrlGtos)}`);
            if (isDiff(r.ctrlDto)) bits.push(`DTO_COCHERA ${fmt(r.ctrlDto)}`);
            const worst = Math.abs(r.ctrlGtos ?? 0) >= Math.abs(r.ctrlDto ?? 0) ? r.ctrlGtos : r.ctrlDto;
            return {
              sev: bits.length > 1 ? 'hi' : 'lo',
              who: `Legajo ${r.legajo}`,
              what: bits.join(' · '),
              why: 'Diferencia Tab − GS Pers.',
              right: `<span class="${mvClass(worst)}">${mvArrow(worst)} ${fmtSigned(worst)}</span>`,
            };
          }),
        });
      }
    },
    planilla(panel) { renderGsPersPlanilla(panel, { relevantRows, results, m }); },
  });
}

// ── La planilla (§5 de specs/vista-estandar-resultados.md) ───────────────────
//
// Una banda por concepto y, adentro, las tres columnas de siempre: lo que
// informa el Reporte de GS Pers, lo que dice el Tabulado y la resta. El tinte de
// las bandas sale de la pieza compartida — este módulo lo escribía a mano en
// celeste y lila, y el lila no es de la marca.
const COLS_GS_PERS = [
  { key: 'legajo', label: 'Legajo', band: 'Identificación' },

  { key: 'gtos',       label: 'GS Pers', sub: 'lo que informa el reporte',            band: 'GTOS_PERSONALES', num: true },
  { key: 'tabValGtos', label: 'Tab',     sub: 'la columna GTOS_PERSONALES del Tabulado', band: 'GTOS_PERSONALES', num: true },
  { key: 'ctrlGtos',   label: 'CTRL',    sub: 'Tab − GS Pers',                        band: 'GTOS_PERSONALES', diff: true, close: true,
    absentLabel: 'sin comparar',
    total: (rows) => totalDeControl(rows, 'tabValGtos', 'gtos', 'ctrlGtos') },

  { key: 'dto',       label: 'GS Pers', sub: 'lo que informa el reporte',        band: 'DTO_COCHERA', num: true },
  { key: 'tabValDto', label: 'Tab',     sub: 'la columna DTO_COCHERA del Tabulado', band: 'DTO_COCHERA', num: true },
  { key: 'ctrlDto',   label: 'CTRL',    sub: 'Tab − GS Pers',                    band: 'DTO_COCHERA', diff: true, close: true,
    absentLabel: 'sin comparar',
    total: (rows) => totalDeControl(rows, 'tabValDto', 'dto', 'ctrlDto') },
];

/** En qué archivo no está el empleado, con las mismas palabras que la columna de la pantalla. '' si está en los dos. */
const faltaEn = r => columnaDeFaltantes([r], REPORTE)[0]?.cell(r) ?? '';

function renderGsPersPlanilla(container, { relevantRows, results, m }) {
  const tolerance = currentTolerance();   // el del momento en que se dibuja: el botón se aprieta después
  const csvHeaders = ['Legajo', 'Falta en', 'GTOS_PERSONALES', 'CTRL GTOS_PERSONALES', 'DTO_COCHERA', 'CTRL DTO_COCHERA', 'GTOS_PERSONALES (Tab)', 'DTO_COCHERA (Tab)'];
  const csvRows = () => relevantRows.map(r => [r.legajo, faltaEn(r), fmt(r.gtos), fmt(r.ctrlGtos), fmt(r.dto), fmt(r.ctrlDto), fmt(r.tabValGtos), fmt(r.tabValDto)]);

  renderPlanillaPanel(container, {
    columns: [COLS_GS_PERS[0], ...columnaDeFaltantes(relevantRows, REPORTE), ...COLS_GS_PERS.slice(1)],
    rows: relevantRows,
    unitLabel: 'legajos',
    estadoDe: m.estadoDe,
    marcas: marcasDeFaltantes(relevantRows, REPORTE),
    getLabel: r => `${r.legajo}`,
    // Una sola columna de identificación: este control no trae el nombre.
    stickyCols: 1,
    empty: 'Ningún legajo tiene valor real en GTOS_PERSONALES o DTO_COCHERA.',
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportGsPersToXlsx({ ...results, rows: relevantRows }, tolerance),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `GsPers_Control_${periodSuffix(results.period)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
  });
}

// ── Modo 2: Generar Reporte ───────────────────────────────────────────────────

export function runGsPersReporte(_primaryRows, tabRows, mapping) {
  const tm     = mapping.tab;
  const period = mapping.period || '';

  const [year, month] = period.split('-').map(Number);
  const fecIniStr = (year && month) ? fmtDateAR(firstBusinessDay(year, month)) : '';
  const fecFinStr = (year && month) ? fmtDateAR(lastBusinessDay(year, month))  : '';

  const nombreCol    = tm.tabNombreColumn   || tm.apellidoNombreColumn || null;
  const apellido1Col = tm.tabApellido1Column || null;
  const idCCCol      = tm.idCCColumn || null;
  const ccCol        = tm.ccColumn   || null;

  // Un legajo puede tener más de una liquidación en el mes (ej: baja después de
  // haber cobrado el mensual). Consolidamos por legajo: los importes se suman
  // —Meta4 informa el total del mes por empleado— y los datos de referencia
  // (nombre, fechas, CC) se toman de la última liquidación. Mismo criterio que
  // runBrutosReporte y runNrReporte, y que el modo Controlar de este archivo.
  // Sin esto el .xlsx generado saca dos filas por cada legajo con doble paga,
  // con los importes partidos entre ellas.
  const tabGroups = groupRowsByLegajo(tabRows, tm.empleadoColumn, {
    keyFn: makeLegajoKey(mapping.legajoKeyMode),
  });
  const rows = [...tabGroups.entries()].map(([legajo, group]) => {
    const last = lastRow(group);
    const ilegibles = unreadableKeys(group, { gtos: tm.tabGtosPersonalesColumn, dto: tm.tabDtoCocheraColumn });
    return {
      fecIni:       fecIniStr,
      fecFin:       fecFinStr,
      legajo,
      nombre:       nombreCol    ? norm(last[nombreCol])    : null,
      apellido1:    apellido1Col ? norm(last[apellido1Col]) : null,
      fecAlta:      tm.tabFecAltaColumn ? fmtDate(last[tm.tabFecAltaColumn]) : null,
      fecPago:      tm.tabFecPagoColumn ? fmtDate(last[tm.tabFecPagoColumn]) : null,
      idCC:         idCCCol ? norm(last[idCCCol]) : null,
      gtos:         sumColumn(group, tm.tabGtosPersonalesColumn),
      dto:          sumColumn(group, tm.tabDtoCocheraColumn),
      nCC:          ccCol ? norm(last[ccCol]) : null,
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
      hasFecPago:   !!tm.tabFecPagoColumn,
      hasIdCC:      !!idCCCol,
      hasGtos:      !!tm.tabGtosPersonalesColumn,
      hasDto:       !!tm.tabDtoCocheraColumn,
      hasNCC:       !!ccCol,
    },
  };
}

export function summarizeGsPersReporte(results) {
  // Mismo criterio que `renderGsPersReporteResults`: sin columnas mapeadas el
  // reporte sale vacío salvo lo fijo y no hay nada para descargar.
  const sinColumnas = !Object.values(results.cols).some(Boolean);
  const total = results.summary.total;

  return {
    status:   sinColumnas ? 'warning' : 'info',
    headline: sinColumnas
      ? 'No hay columnas configuradas en el Tabulado para el Reporte de GS Pers — no se puede descargar.'
      : `Reporte de GS Pers generado — ${total} registro${total === 1 ? '' : 's'}, listo para descargar.${avisoDeIlegibles(results.rows)}`,
    insights: [],
    unit:            null,
    unitsTotal:      null,
    unitsWithDiff:   null,
    diffTotalAmount: null,
    worstCase:       null,
    contextNote:     sinColumnas
      ? 'Volvé al paso de Controles y completá los campos de la sección "GS Pers".'
      : null,
    // No cruza dos archivos: no hay escala, puente, lados ni cortes que
    // dibujar. La declaración explícita es lo que el candado de CI reconoce
    // como migrado (specs/vista-estandar-resumen.md §4).
    resumen: resumenStats({ unit: null, rows: [], notApplicable: RESUMEN_BLOCKS }),
  };
}

const GS_PERS_REPORTE_CONTRACT = EXPORT_CONTRACTS.gs_pers_reporte;
const GS_PERS_CONTROLAR_CONTRACT = EXPORT_CONTRACTS.gs_pers;

export function renderGsPersReporteResults(results, container) {
  const { rows, cols } = results;

  if (rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  // Columnas: SIEMPRE las 11 del contrato, en su orden — layout:'fijo'
  // (D-041, Paso 4a). Antes desaparecían con `cols.has*`; ahora pantalla,
  // CSV y xlsx leen las tres de `GS_PERS_REPORTE_CONTRACT.columns`.
  const colDefs = contractColDefs(GS_PERS_REPORTE_CONTRACT);
  const sinColumnas = !Object.values(cols).some(Boolean);

  container.innerHTML = '';

  renderResumenDetalle(container, {
    controlId: 'gs_pers_reporte',
    resumen(panel) {
      renderVerdict(panel, {
        tone: sinColumnas ? 'warn' : 'info',
        title: sinColumnas
          ? 'No hay columnas configuradas en el Tabulado para el Reporte de GS Pers.'
          : `Reporte de GS Pers generado — ${rows.length} registro${rows.length === 1 ? '' : 's'}.`,
        body: sinColumnas
          ? 'Volvé al paso de Controles y completá los campos de la sección "GS Pers".'
          : 'Armado directo desde el Tabulado. El detalle completo está en la solapa «Planilla».',
      });
      if (!sinColumnas) {
        const mapeadas = 3 + Object.values(cols).filter(Boolean).length;
        renderTiles(panel, [
          { label: 'Registros', value: rows.length },
          { label: 'Columnas mapeadas', value: `${mapeadas} / ${colDefs.length}` },
        ]);
      }
    },
    planilla(panel) { renderGsPersReportePlanilla(panel, { rows, cols, colDefs, sinColumnas, results }); },
  });
}

// ── La planilla del Reporte (§5) ─────────────────────────────────────────────
//
// Las columnas y su orden son las del contrato de exportación (el archivo que se
// entrega) y no se tocan. Lo que agrega la vista estándar es la banda y el
// sublabel: de dónde sale cada valor, que es la duda de siempre —si un importe
// es el de una liquidación o el de todas las del mes.
const BANDAS_REPORTE_GS_PERS = {
  fecIni:    { band: 'Identificación',    sub: 'primer día hábil del período' },
  fecFin:    { band: 'Identificación',    sub: 'último día hábil del período' },
  legajo:    { band: 'Identificación',    sub: 'el legajo del Tabulado' },
  nombre:    { band: 'Identificación',    sub: 'de la última liquidación del mes' },
  apellido1: { band: 'Identificación',    sub: 'de la última liquidación del mes' },
  // El código del centro de costo va con las fechas y el nombre queda al final:
  // así lo pide el archivo entregable, y una banda tiene que ser un bloque
  // seguido de columnas — dos bandas separadas con el mismo rótulo se leerían
  // como un error de la pantalla.
  fecPago:   { band: 'Datos del legajo',  sub: 'de la última liquidación del mes' },
  fecAlta:   { band: 'Datos del legajo',  sub: 'de la última liquidación del mes' },
  idCC:      { band: 'Datos del legajo',  sub: 'el código de CC de la última liquidación' },
  gtos:      { band: 'Importes del mes',  sub: 'suma de todas las liquidaciones del mes' },
  dto:       { band: 'Importes del mes',  sub: 'suma de todas las liquidaciones del mes' },
  nCC:       { band: 'Centro de costo',   sub: 'el nombre, de la última liquidación' },
};

function renderGsPersReportePlanilla(container, { rows, cols, colDefs, sinColumnas, results }) {
  if (sinColumnas) {
    container.innerHTML = '';
    return;
  }

  const legajoKey = colDefs.find(c => c.key === 'legajo') ? 'legajo' : colDefs[0].key;
  const nombreKey = cols.hasNombre ? 'nombre' : (cols.hasApellido1 ? 'apellido1' : null);

  const csvHeaders = colDefs.map(c => c.label);
  const csvRows = () => rows.map(r => colDefs.map(c => c.type === 'num' ? fmt(r[c.key]) : (r[c.key] ?? '')));

  renderPlanillaPanel(container, {
    columns: reporteColumns(colDefs, BANDAS_REPORTE_GS_PERS),
    rows,
    unitLabel: 'legajos',
    // Genera el archivo desde el Tabulado, no cruza nada: los cuatro chips de
    // caso salen en gris con su porqué, y la barra queda igual a las otras.
    estadoDe: () => null,
    noAplica: NO_APLICA_REPORTE,
    getLabel: r => nombreKey ? `${r[legajoKey]} — ${r[nombreKey]}` : `${r[legajoKey]}`,
    // stickyCols:0 — la 1ª y la 2ª columna son FECHA_INI/FECHA_FIN (el orden es
    // el del archivo entregable), no Legajo/Nombre.
    stickyCols: 0,
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportGsPersReporteToXlsx(results),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `GsPers_Reporte_${periodSuffix(results.period)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
  });
}

// ── Exports a Excel ───────────────────────────────────────────────────────────

export async function exportGsPersToXlsx(results, tolerance = toleranceOfResults(results)) {
  await loadExcelJS();
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();
  const rows = results.rows.map(r => ({ ...r, faltaEn: faltaEn(r) || null }));
  writeGroupedContractSheet(wb, GS_PERS_CONTROLAR_CONTRACT, rows, { tolerance });
  await downloadWorkbook(wb, `GsPers_Control_${periodSuffix(results.period)}.xlsx`, { control: 'GS Pers', period: results.period });
}

async function exportGsPersReporteToXlsx(results) {
  await loadExcelJS();

  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();

  // Única fuente de las 11 columnas — layout:'fijo' (Paso 4a).
  writeContractSheet(wb, GS_PERS_REPORTE_CONTRACT, results.rows);

  await downloadWorkbook(wb, `GsPers_Reporte_${periodSuffix(results.period)}.xlsx`);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Limpieza de texto (nombre, centro de costo). La clave de legajo NO sale de
// acá: sale de `makeLegajoKey(mapping.legajoKeyMode)` (D-038).
function norm(v) { return v != null ? String(v).trim() : ''; }

// Convierte un serial de fecha Excel a "D/M/YYYY".
function fmtDate(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  if (!isNaN(n) && n > 1 && n < 100000 && String(v).trim() !== '') {
    const d = new Date(Math.round((n - 25569) * 86400 * 1000));
    return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`;
  }
  const s = String(v).trim();
  return s === '' ? null : s;
}

function firstBusinessDay(year, month) {
  const d = new Date(year, month - 1, 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}

function lastBusinessDay(year, month) {
  const d = new Date(year, month, 0);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  return d;
}

function fmtDateAR(d) {
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}
