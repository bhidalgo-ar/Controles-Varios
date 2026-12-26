// rendXEe.js — Control: Rendimiento x EE
//
// Cruza el Reporte de Costo Total por empleado de M4 contra el Costo Total
// calculado desde el Tabulado. Por cada legajo suma los 6 totalizadores de
// Rend vs Tabulado (PRECIO, ASIG. ESTÍMULO, CARGAS SS, PROV. MES, PROV. CCSS MES, FAL)
// con la misma agrupación de conceptos, suma RETIROS (D-102) y compara contra
// el Costo Total del reporte.
//
// Dif = Costo Total (Reporte) − Costo Total (Calculado del Tabulado).
//
// Marval liquida por dos empresas (01 y 03) y el reporte trae a la gente de las
// dos juntas: el Tabulado de la otra empresa entra por un casillero opcional
// (`tab2`). Sin él, los legajos de esa empresa salen como "del reporte sin datos
// en Tabulado", y el control lo avisa para que "sin diferencias" no se lea como
// "revisé a todos" (D-036).

import { COLS, agrupacionDeCorrida, leyendaDeConceptos, conUnidadesDeUnSoloLado } from './rendVsTabu.js';
import { diffStats, coverageFlags } from './semaforo.js';
import { isDiff, currentTolerance, toleranceOfResults } from './tolerance.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { estadoDeFila } from '../ui/tableTools.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { buildColByCode } from './tabCodes.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { groupRowsByLegajo, sumColumn, totalDeControl } from './consolidate.js';
import { formatAmount as fmt, toNum, isUnreadableAmount } from '../utils/currency.js';
import { periodSuffix } from '../utils/dates.js';
import { resumenStats } from './resumenStats.js';
import {
  renderVerdict, renderTiles, renderIssues, renderChecks, renderResumenDetalle,
  mvClass, mvArrow, fmtSigned,
} from '../ui/resultBlocks.js';

// ── Definición de columnas calculadas desde el Tabulado ──────────────────────
// Mismos colores que las categorías de Rend vs Tabulado.

// Los colores del .xlsx viven en `js/exports/contracts.js` (`rend_x_ee`), que es
// quien alimenta al writer. Los de PANTALLA no están más acá: el tinte de cada
// banda lo pone la pieza compartida, que es lo que hace que la misma categoría
// salga del mismo color en los tres controles de Rendimiento.
const CATS = COLS.filter(c => c.key !== 'total').map(({ key, label }) => ({ key, label }));

// ── Helpers ───────────────────────────────────────────────────────────────────

function norm(v) { return v != null ? String(v).trim() : ''; }

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}



// Qué cuenta como diferencia sale del monto del cliente (D-069).
const hasDiff = d => isDiff(d);

// ── Qué se comparó y qué no ───────────────────────────────────────────────────
//
// Un legajo que está en UN SOLO archivo, con importe, es una diferencia (D-140).
// La excepción es el del reporte cuando entró un solo Tabulado: puede ser de la
// otra empresa, y entonces lo que falta es el archivo (D-036, D-102). Ése queda
// sin comparar, igual que el que trae un Costo Total que no se puede leer.

/** Los conteos que comparten la tarjeta, el Detalle y el semáforo. */
function contarLegajos(results) {
  const { rows } = results;
  const enLosDos   = rows.filter(r => !r.sinTabData && !r.soloEnTab);
  const comparados = enLosDos.filter(r => r.dif !== null);
  const cruce = comparados.length > 0;
  const estanLosDosTab = results.tabulados === 2;

  const soloRep = rows.filter(r => r.sinTabData && hasDiff(r.repTotal));
  const soloTab = rows.filter(r => r.soloEnTab && (hasDiff(r.calcTotal) || r.calcIlegible));
  const calcIlegibles = rows.filter(r => r.calcIlegible && !r.soloEnTab);
  // El Costo Total vacío contra un calculado en cero no es un problema: no hay nada.
  const ilegibles = rows.filter(r => r.repIlegible
    || (!r.sinTabData && !r.soloEnTab && r.repTotal === null && hasDiff(r.calcTotal)));

  const conImporte = comparados.filter(r => hasDiff(r.dif));
  const unLado = cruce ? [...(estanLosDosTab ? soloRep : []), ...soloTab] : [];
  const conDif = new Set([...conImporte, ...unLado]);
  return {
    cruce, comparados, conImporte, unLado, ilegibles, calcIlegibles, soloRep, soloTab,
    conDif,
    enLosDos: enLosDos.length,
    sinDif: comparados.length - conImporte.length,
    // Del reporte y sin Tabulado contra el cual mirarlos, porque se cargó uno solo.
    otraEmpresa: estanLosDosTab ? [] : soloRep,
    estadoDe: r => (conDif.has(r) ? 'conDif' : estadoDeFila([r.dif])),
  };
}

/** Los legajos que cuentan como diferencia por estar en un solo archivo, para agruparlos en `motivos.js`. */
export const soloDeUnLadoRendXEe = results => contarLegajos(results).unLado;

const legajos = n => `${n} legajo${n === 1 ? '' : 's'}`;

/** Por qué no se comparó a nadie, con qué revisar. */
const motivoSinComparar = n => n.enLosDos === 0
  ? 'Ningún legajo del reporte coincide con los del Tabulado. Revisá que sean los archivos correctos y que la '
    + 'columna de legajo esté bien elegida.'
  : n.calcIlegibles.length > 0 ? 'No se pudo comparar a nadie: hay importes que no se pueden leer. Corregilos en los archivos y volvé a subirlos.'
  : 'No se pudo leer el Costo Total de ningún legajo del reporte. Revisá la columna elegida al cargarlo.';

/** Lo que quedó sin comparar sin ser una diferencia, dicho corto. */
const pendientes = (n, avisos) => [
  ...(n.ilegibles.length > 0 ? [`${legajos(n.ilegibles.length)} con el Costo Total vacío o ilegible`] : []),
  ...(n.calcIlegibles.length > 0 ? [`${legajos(n.calcIlegibles.length)} con un importe del Tabulado que no se puede leer`] : []),
  ...(n.otraEmpresa.length > 0 ? [`${legajos(n.otraEmpresa.length)} del reporte sin Tabulado`] : []),
  ...(avisos.length > 0 ? ['hay un aviso sobre los Tabulados'] : []),
];


// ── summarizeRendXEe ──────────────────────────────────────────────────────────

export function summarizeRendXEe(results) {
  const s = results.summary;
  const n = contarLegajos(results);
  const avisos = results.avisos || [];
  const falta = pendientes(n, avisos);
  const cobertura = coverageFlags({ compared: n.comparados.length, uncompared: falta.length });

  // Unidad = legajo. El que está en un solo archivo cuenta como diferencia pero no
  // entra en el monto ni en el "peor caso": no tiene los dos lados para restar.
  const { diffTotalAmount, worstCase } = diffStats(
    results.rows,
    [{ key: 'dif', get: r => r.dif }],
    row => `leg. ${row.legajo}`
  );

  // Cuántos Tabulados entraron (D-036). Una corrida guardada antes del segundo
  // casillero no lo trae: ahí no se afirma nada.
  const nTab = results.tabulados;
  const unSoloTab = nTab === 1;
  const insightTabulados = nTab == null ? [] : [{
    type:  nTab === 2 ? 'info' : 'warning',
    label: nTab === 2 ? 'Tabulados cruzados (las dos empresas)'
      : unSoloTab ? 'Tabulado cruzado — falta el de la otra empresa: sus legajos salen sin comparar'
      : 'Tabulados cruzados',
    value: nTab,
  }];

  return {
    status:   n.conDif.size > 0 || cobertura.semaforoFloor || cobertura.sinControlar ? 'warning' : 'success',
    semaforoFloor: null,
    ...cobertura,
    warnText: cobertura.semaforoFloor ? 'quedó algo sin comparar' : null,
    headline: cobertura.sinControlar ? motivoSinComparar(n) : [
      legajos(s.total),
      `${n.conImporte.length} con diferencias de Costo Total`,
      ...(n.unLado.length - n.soloTab.length > 0 ? [`${n.soloRep.length} sólo en el reporte`] : []),
      ...(n.soloTab.length > 0 ? [`${n.soloTab.length} sólo en el Tabulado`] : []),
      ...falta,
    ].join(' · ') + (cobertura.semaforoFloor ? '.' : ''),
    insights: [
      ...insightTabulados,
      ...avisos.map(a => ({ type: 'warning', label: a, value: '' })),
      ...(results.legajosRepetidos > 0 ? [{
        type: 'info', label: 'legajos en más de una fila del reporte: se sumaron', value: results.legajosRepetidos,
      }] : []),
      ...(n.ilegibles.length > 0 ? [{
        type: 'warning', label: 'legajos con el Costo Total del reporte vacío o ilegible, sin comparar', value: n.ilegibles.length,
      }] : []),
      ...(n.calcIlegibles.length > 0 ? [{
        type: 'warning', label: 'legajos con un importe del Tabulado que no se puede leer, sin comparar', value: n.calcIlegibles.length,
      }] : []),
      {
        type:  s.conDif > 0 ? 'warning' : 'success',
        label: 'legajos con diferencia Reporte vs Calculado',
        value: s.conDif,
      },
      {
        type:  s.sinTabData > 0 ? 'warning' : 'success',
        label: 'legajos del reporte sin datos en Tabulado',
        value: s.sinTabData,
      },
      {
        type:  s.soloEnTab > 0 ? 'warning' : 'success',
        label: 'legajos del Tabulado que no están en el reporte',
        value: s.soloEnTab,
      },
    ],
    unit: 'legajo',
    unitsTotal: s.total,
    unitsWithDiff: n.conDif.size,
    diffTotalAmount,
    worstCase,
    contextNote: unSoloTab
      ? 'un solo Tabulado: los legajos de la otra empresa salen sin comparar'
      : cobertura.semaforoFloor && nTab != null ? falta.join(' · ') : null,
    resumen: resumenDelRendXEe(results),
  };
}

// ── runRendXEe ────────────────────────────────────────────────────────────────

export function runRendXEe(ctRows, tabRows, mapping) {
  const cm = mapping.costoTotal;

  // Clave de comparación de legajo para este cliente (D-038) — antes era un
  // `normId` local, uno de los tres criterios que convivían en el repo. La
  // misma para los dos Tabulados y para el reporte: con claves distintas por
  // lado, el control informa faltantes que no faltan.
  const normId = makeLegajoKey(mapping.legajoKeyMode);

  // Misma agrupación de conceptos que Rend vs Tabulado, RETIROS incluido
  const conceptConfig = agrupacionDeCorrida(mapping.conceptGrouping);

  // Los Tabulados que entraron: el principal del wizard y, si se cargó, el de la
  // otra empresa. No importa cuál empresa va en cuál casillero. Cada archivo
  // tiene su propio mapeo de columnas (el que confirmó el analista al subirlo)
  // y su propio orden de columnas, así que la columna de legajo y las de
  // concepto se resuelven POR Tabulado — asumir las del primero para el
  // segundo leería otra columna sin avisar.
  const avisos = [];
  const tabulados = [];
  for (const t of [
    { rows: tabRows || [],          map: mapping.tab  || {} },
    { rows: mapping.tab2Rows || [], map: mapping.tab2 || {}, otra: true },
  ]) {
    if (t.rows.length === 0) continue;
    if (!t.map.empleadoColumn) {
      avisos.push(`${t.otra ? 'El Tabulado de la otra empresa' : 'El Tabulado'} no tiene indicada la `
        + 'columna de legajo, así que no se usó. Confirmala al cargar el archivo y volvé a ejecutar.');
      continue;
    }
    tabulados.push(t);
  }

  // Columna de cada concepto en cada Tabulado, por código. La leyenda de la
  // planilla usa la unión: el nombre de un concepto sale del primero que lo trae.
  const colByCode = {};
  for (const t of tabulados) {
    t.colByCode = buildColByCode(t.rows[0] || {});
    for (const [code, col] of Object.entries(t.colByCode)) {
      if (!colByCode[code]) colByCode[code] = col;
    }
    t.catCols = {};
    for (const [catKey, entries] of Object.entries(conceptConfig)) {
      t.catCols[catKey] = entries
        .map(e => ({ col: t.colByCode[e.code] || null, sign: e.sign, code: e.code }))
        .filter(e => e.col !== null);
    }
    // Un Tabulado sin NINGÚN concepto de la agrupación sumaría 0,00 en todas
    // las columnas para todos sus legajos, y cada uno saldría con el Costo
    // Total entero como diferencia, sin decir por qué (pasó con la 03 en
    // 10-2026). Se avisa; los legajos siguen en el cruce.
    if (CATS.every(c => (t.catCols[c.key] || []).length === 0)) {
      avisos.push(`${t.otra ? 'En el Tabulado de la otra empresa' : 'En el Tabulado'} no se encontró `
        + 'ningún concepto de la agrupación: sus legajos suman 0,00 en todas las columnas. '
        + 'Revisá que sea el Tabulado correcto; si lo es, avisá: sus conceptos no están '
        + 'en ninguna columna de este control.');
    }
  }

  // ── Agrupar los Tabulados por legajo ───────────────────────────────────────
  // Un solo mapa para los dos archivos: un legajo con varias liquidaciones se
  // suma, no se pisa (CLAUDE.md, "consolidar por legajo").
  const tabByLegajo = new Map();  // normId(legajo) → bucket de sumas

  for (const t of tabulados) {
    const tm = t.map;
    for (const row of t.rows) {
      const rawLegajo = norm(row[tm.empleadoColumn]);
      const key = normId(rawLegajo);
      if (!key) continue;

      if (!tabByLegajo.has(key)) {
        tabByLegajo.set(key, {
          legajo: rawLegajo,
          nombre: tm.apellidoNombreColumn ? norm(row[tm.apellidoNombreColumn]) : '',
          precio: 0, estimulo: 0, retiros: 0, cargas: 0, provMes: 0, provCcss: 0, fal: 0,
          sinLeer: new Set(),   // categorías con un importe que no se puede leer: su suma es un parcial
        });
      }
      const g = tabByLegajo.get(key);

      for (const cat of CATS) {
        for (const { col, sign } of (t.catCols[cat.key] || [])) {
          if (isUnreadableAmount(row[col])) g.sinLeer.add(cat.key);
          g[cat.key] += (toNum(row[col]) ?? 0) * sign;
        }
      }
    }
  }

  // COSTO TOTAL calculado por legajo = suma de las 7 categorías
  for (const g of tabByLegajo.values()) {
    g.calcTotal = g.sinLeer.size ? null : g.precio + g.estimulo + g.retiros + g.cargas + g.provMes + g.provCcss + g.fal;
    for (const cat of g.sinLeer) g[cat] = null;
  }

  // ── Cruzar con el Reporte de Costo Total ───────────────────────────────────
  const rows    = [];
  const matched = new Set();

  // El reporte también se consolida: un empleado abierto en dos filas (dos centros de costo) se compara una
  // vez, por la suma. Con cada fila contra el total del Tabulado, las dos daban una diferencia que no existe.
  const repPorLegajo = groupRowsByLegajo(
    (ctRows || []).filter(row => !norm(row[cm.legajoColumn]).toLowerCase().startsWith('total')),
    cm.legajoColumn, { keyFn: normId });
  const legajosRepetidos = [...repPorLegajo.values()].filter(g => g.length > 1).length;

  for (const [key, grupo] of repPorLegajo) {
    const legajo = norm(grupo[0][cm.legajoColumn]);
    // Trae algo que no es un importe (un #N/A de Excel): no es lo mismo que vacío. Si pasa en una de sus filas,
    // la suma de las otras no es su Costo Total.
    const repIlegible = grupo.some(row => toNum(row[cm.costoTotalColumn]) === null && norm(row[cm.costoTotalColumn]) !== '');
    const repTotal = repIlegible ? null : sumColumn(grupo, cm.costoTotalColumn);

    const tab = tabByLegajo.get(key) || null;
    if (tab) matched.add(key);

    rows.push({
      legajo,
      nombre:    tab ? tab.nombre : '',
      repTotal, repIlegible,
      precio:    tab ? tab.precio    : null,
      estimulo:  tab ? tab.estimulo  : null,
      retiros:   tab ? tab.retiros   : null,
      cargas:    tab ? tab.cargas    : null,
      provMes:   tab ? tab.provMes   : null,
      provCcss:  tab ? tab.provCcss  : null,
      fal:       tab ? tab.fal       : null,
      calcTotal: tab ? tab.calcTotal : null,
      dif:       repTotal !== null && tab && tab.calcTotal !== null ? repTotal - tab.calcTotal : null,
      sinTabData: tab === null,
      soloEnTab:  false,
      ...(tab?.sinLeer.size ? { calcIlegible: true } : {}),
    });
  }

  // Legajos del Tabulado que no aparecen en el reporte → al final
  for (const [key, g] of tabByLegajo) {
    if (matched.has(key)) continue;
    rows.push({
      legajo:    g.legajo,
      nombre:    g.nombre,
      repTotal:  null,
      precio:    g.precio,
      estimulo:  g.estimulo,
      retiros:   g.retiros,
      cargas:    g.cargas,
      provMes:   g.provMes,
      provCcss:  g.provCcss,
      fal:       g.fal,
      calcTotal: g.calcTotal,
      dif:       null,
      sinTabData: false,
      soloEnTab:  true,
      ...(g.sinLeer.size ? { calcIlegible: true } : {}),
    });
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  const summary = {
    total:      rows.length,
    conDif:     rows.filter(r => hasDiff(r.dif)).length,
    sinTabData: rows.filter(r => r.sinTabData).length,
    soloEnTab:  rows.filter(r => r.soloEnTab).length,
  };

  return {
    summary, rows, period: mapping.period || '', meta: { conceptConfig, colByCode },
    // Cuántos Tabulados entraron de verdad (D-036): con uno solo, los legajos
    // de la otra empresa salen como "sin datos en Tabulado" porque faltó el
    // archivo, no por una diferencia de la liquidación. Las pantallas lo leen
    // de acá en vez de deducirlo.
    tabulados: tabulados.length,
    avisos,
    legajosRepetidos,
    // El modo de clave de legajo del cliente (D-038), para los cortes cruzados
    // del Resumen.
    legajoKeyMode: mapping.legajoKeyMode || null,
    // El puente del Resumen: Total Calculado → Diferencia comparada → Total
    // Reporte (D-086: `rows` ya trae los `sinTabData`/`soloEnTab` con `dif:
    // null`, así que la diferencia comparada no los cuenta como cero del lado
    // que falta).
    bridge: bridgeDelRunRendXEe(rows, tabulados.length),
  };
}

/**
 * El puente del Resumen (D-086), sobre los mismos `rows` que ya arma este `run()`.
 * Con un solo Tabulado el total calculado es el de una empresa sola, y el
 * tablero lo dice ahí mismo: es lo primero que se lee de la corrida.
 */
function bridgeDelRunRendXEe(rows, nTabulados) {
  if (rows.length === 0) return null;

  const totalCalc = rows.reduce((s, r) => s + (r.calcTotal ?? 0), 0);
  const totalRep  = rows.reduce((s, r) => s + (r.repTotal  ?? 0), 0);
  const diffComparada = rows.reduce((s, r) => s + (r.dif ?? 0), 0);

  const sinTabData = rows.filter(r => r.sinTabData);
  const soloEnTab  = rows.filter(r => r.soloEnTab);
  const soloCount  = sinTabData.length + soloEnTab.length;

  return {
    steps: [
      { label: 'Total Calculado', amount: totalCalc, tone: 'ink',
        ...(nTabulados === 1
          ? { note: 'de un solo Tabulado: los legajos de la otra empresa quedan sin comparar' }
          : {}) },
      { label: 'Diferencia comparada', amount: diffComparada, tone: 'error' },
      { label: 'Total Reporte', amount: totalRep, tone: 'ink' },
    ],
    proportion: {
      parts: [
        { tone: 'neutral', amount: Math.abs(totalCalc), label: 'Total Calculado' },
        { tone: 'error',   amount: Math.abs(diffComparada), label: 'Diferencia comparada' },
      ],
    },
    uncompared: soloCount === 0 ? null : {
      label: (() => {
        const bits = [];
        if (sinTabData.length > 0) bits.push(`${sinTabData.length} sólo en el Reporte`);
        if (soloEnTab.length  > 0) bits.push(`${soloEnTab.length} sólo en el Tabulado`);
        return `${bits.join(' y ')}, por`;
      })(),
      amount: sinTabData.reduce((s, r) => s + (r.repTotal ?? 0), 0)
            + soloEnTab.reduce((s, r) => s + (r.calcTotal ?? 0), 0),
    },
  };
}

// ── renderRendXEeResults ──────────────────────────────────────────────────────

export function renderRendXEeResults(results, container) {
  const { rows, summary } = results;

  if (rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  const totDif = totalDeControl(rows, 'repTotal', 'calcTotal', 'dif');   // el TOTAL de la planilla
  const n = contarLegajos(results);
  const falta = pendientes(n, results.avisos || []);
  const nDif = n.conDif.size;
  // La diferencia de los que se pudieron restar: la de los totales metería entero
  // a cada legajo que está en un solo archivo.
  const difComparada = n.comparados.reduce((s, r) => s + r.dif, 0);
  const sinRestar = rows.length - n.comparados.length;

  container.innerHTML = '';

  renderResumenDetalle(container, {
    controlId: 'rend_x_ee',
    resumen(panel) {
      if (!n.cruce) {
        renderVerdict(panel, { tone: 'warn', title: 'Sin controlar: no se comparó ningún legajo.', body: motivoSinComparar(n) });
      } else {
        const unLado = [
          ...(n.unLado.length - n.soloTab.length > 0 ? [`${n.soloRep.length} ${n.soloRep.length === 1 ? 'falta' : 'faltan'} en el Tabulado`] : []),
          ...(n.soloTab.length > 0 ? [`${n.soloTab.length} ${n.soloTab.length === 1 ? 'falta' : 'faltan'} en el reporte`] : []),
        ].join(' y ');
        renderVerdict(panel, {
          tone: nDif === 0 && falta.length === 0 ? 'ok' : 'warn',
          title: nDif > 0
            ? `${nDif} de ${rows.length} legajos tienen diferencia.`
            : falta.length > 0
              ? 'Lo que se comparó coincide, pero quedó algo sin comparar.'
              : 'El Costo Total del reporte coincide con el calculado desde el Tabulado.',
          body: (nDif === 0
            ? `${legajos(n.sinDif)} verificado${n.sinDif === 1 ? '' : 's'}, sin diferencias.`
            : (unLado ? `De esos, ${unLado}. ` : '')
              + `Diferencia total de <strong>${fmt(difComparada)}</strong> (Reporte − Calculado) en los ${legajos(n.comparados.length)} que están en los dos archivos. El detalle completo está en la solapa «Planilla».`)
            + (falta.length > 0 ? ` Sin comparar: ${falta.join(' · ')}.` : '')
            // Con un solo Tabulado el veredicto no puede hablar de "todos": lo
            // dice acá, donde se lee sin abrir nada.
            + (results.tabulados === 1
              ? ' <strong>Se cruzó un solo Tabulado:</strong> los legajos de la otra empresa salen sin comparar.'
              : ''),
        });
      }

      renderTiles(panel, [
        { label: 'Legajos comparados', value: n.comparados.length,
          sub: (summary.sinTabData + summary.soloEnTab) > 0
            ? `${summary.sinTabData} sin Tabulado · ${summary.soloEnTab} sólo en Tabulado`
            : 'del cruce Reporte × Tabulado' },
        { label: 'Sin diferencia', value: n.sinDif, tone: 'ok' },
        { label: 'Con diferencia', value: nDif, tone: nDif > 0 ? 'error' : 'ok' },
        { label: 'Dif. COSTO TOTAL', value: fmt(difComparada),
          sub: sinRestar > 0
            ? `sin contar ${legajos(sinRestar)} que no se ${sinRestar === 1 ? 'pudo' : 'pudieron'} restar${totDif === null ? '' : ` · con ${sinRestar === 1 ? 'ése' : 'ésos'}, ${fmt(totDif)}: es el TOTAL de la Planilla en «Todos»`}` : undefined,
          tone: hasDiff(difComparada) ? 'error' : n.comparados.length === 0 ? 'warn' : 'ok' },
      ]);

      if (nDif > 0) {
        const peso = r => Math.abs(r.dif ?? r.repTotal ?? r.calcTotal ?? 0);
        const top = [...n.conDif].sort((a, b) => peso(b) - peso(a)).slice(0, 5);
        renderIssues(panel, {
          heading: `Casos para revisar · ${top.length} de ${nDif}`,
          items: top.map(r => ({
            who: r.nombre || `Legajo ${r.legajo}`,
            sub: r.nombre ? `Legajo ${r.legajo}` : null,
            ...(r.dif === null ? {
              what: r.soloEnTab ? 'Está en el Tabulado y falta en el reporte.' : 'Está en el reporte y falta en el Tabulado.',
              why: `Costo Total: ${fmt(r.soloEnTab ? r.calcTotal : r.repTotal)}.`,
            } : {
              what: `Costo Total: Reporte ${fmt(r.repTotal)} vs Calculado ${fmt(r.calcTotal)}`,
              why: 'Reporte − Calculado.',
              right: `<span class="${mvClass(r.dif)}">${mvArrow(r.dif)} ${fmtSigned(r.dif)}</span>`,
            }),
          })),
        });
      }

      // Cuántos Tabulados entraron (D-036). Una corrida guardada antes del
      // segundo casillero no trae el dato y no se muestra nada.
      if (results.tabulados != null) {
        const checks = [
          { label: 'Tabulados', ok: results.tabulados === 2,
            detail: results.tabulados === 2
              ? 'Se cruzaron los dos Tabulados (las dos empresas) contra el reporte.'
              : results.tabulados === 1
                ? 'Se cruzó uno solo. El Tabulado de la otra empresa es opcional, pero sin él sus legajos quedan sin comparar.'
                : 'No entró ningún Tabulado al cruce.' },
          ...(results.avisos || []).map(a => ({ label: 'Aviso', ok: false, detail: a })),
          ...(results.legajosRepetidos > 0 ? [{ label: 'Nota', ok: true,
            detail: `${legajos(results.legajosRepetidos)} en más de una fila del reporte: se sumaron antes de comparar.` }] : []),
        ];
        renderChecks(panel, { heading: 'Chequeos', items: checks });
      }
    },
    planilla(panel) { renderRendXEePlanilla(panel, { rows, results }); },
  });
}

// ── La planilla (§5 de specs/vista-estandar-resultados.md) ───────────────────
//
// Tres bandas: lo que informa el reporte de M4, lo que sale de sumar el Tabulado
// (con sus siete categorías abiertas) y el control. **Qué conceptos componen
// cada categoría** ya no vive adentro del `<th>` de la banda —ahí no entra— sino
// en la leyenda de arriba, la misma que usa Rendimiento vs Tabulado.
const COLS_REND_X_EE = [
  { key: 'legajo', label: 'Legajo', band: 'Identificación' },
  // De qué lado falta, al lado del nombre: en las columnas de importe sólo se ve un guion.
  { key: 'nombre', label: 'Nombre', band: 'Identificación',
    cell: r => `${esc(r.nombre)}${r.sinTabData || r.soloEnTab
      ? ` <span class="badge badge--warning">${r.sinTabData ? 'Falta en el Tabulado' : 'Falta en el reporte'}</span>` : ''}` },

  { key: 'repTotal', label: 'COSTO TOTAL', sub: 'lo que informa el reporte de M4',
    band: 'Reporte', num: true, close: true },

  ...CATS.map(c => ({
    key: c.key, label: c.label, sub: 'la suma de sus conceptos en el Tabulado',
    band: 'Calculado desde el Tabulado', num: true,
  })),
  { key: 'calcTotal', label: 'COSTO TOTAL', sub: 'la suma de las siete categorías',
    band: 'Calculado desde el Tabulado', num: true, close: true },
];

/** El segundo eje: por qué un legajo no se pudo comparar (§3). */
const MARCAS_REND_X_EE = [
  { value: 'sinTab',    label: 'Sin datos en el Tabulado', match: r => r.sinTabData },
  { value: 'soloEnTab', label: 'Sólo en el Tabulado',      match: r => r.soloEnTab },
];

// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// Este control compara UN solo importe (Costo Total) por legajo, así que no
// hay causa que abrir en categorías (§4 de la spec: "un solo importe") — a
// diferencia de Rendimiento vs Tabulado y Rendimiento vs Asiento, que sí
// abren por categoría.
function resumenDelRendXEe(results) {
  const legajoKey = makeLegajoKey(results.legajoKeyMode);
  const n = contarLegajos(results);

  const resumen = resumenStats({
    unit: 'legajo',
    tolerance: currentTolerance(),
    rows: n.conImporte,
    diff: (r) => r.dif,
    key: (r) => legajoKey(r.legajo),
    unitLabel: (r) => r.nombre,
    top: (r) => ({ legajo: r.legajo, nombre: r.nombre }),
    bridge: results.bridge || null,
    // Un solo importe: no hay concepto/categoría que atribuir, y este control
    // no trae empresa.
    notApplicable: ['cause', 'group'],
  });
  return conUnidadesDeUnSoloLado(resumen, {
    rows: n.unLado, key: r => legajoKey(r.legajo), unitLabel: r => r.nombre,
  });
}

function renderRendXEePlanilla(container, { rows, results }) {
  const columns = [
    ...COLS_REND_X_EE,
    { key: 'dif', label: 'Dif', sub: 'Reporte − Calculado', band: 'Control',
      diff: true, close: true, absentLabel: 'sin comparar',
      // La resta de los totales, no la suma de la columna: los legajos que están
      // de un solo lado suman de un lado y de ninguno del otro.
      total: (filas) => totalDeControl(filas, 'repTotal', 'calcTotal', 'dif') },
  ];

  const csvHeaders = ['Legajo', 'Nombre', 'COSTO TOTAL (Reporte)', ...CATS.map(c => c.label), 'COSTO TOTAL (Calculado)', 'Dif (Reporte - Calculado)'];
  const csvRows = () => rows.map(r => [r.legajo, r.nombre, fmt(r.repTotal), ...CATS.map(c => fmt(r[c.key])), fmt(r.calcTotal), fmt(r.dif)]);

  renderPlanillaPanel(container, {
    columns,
    rows,
    unitLabel: 'legajos',
    estadoDe: contarLegajos(results).estadoDe,
    marcas: MARCAS_REND_X_EE,
    getLabel: r => `${r.legajo} — ${r.nombre}`,
    stickyCols: 2,
    empty: 'Sin datos.',
    beforeTable: (host) => leyendaDeConceptos(host, { cols: CATS, meta: results.meta }),
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportRendXEeToXlsx(results),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `RendXEE_${periodSuffix(results.period)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
  });
}

// ── Excel export ──────────────────────────────────────────────────────────────

// Migrado a `writeGroupedContractSheet` (specs/contrato-export.md, "Lo que
// falta para migrar los writers del Paso 6" — D-047). `contracts.js` importa
// `COLS` de `rendVsTabu.js`, del que sale `CATS` acá — mismo ciclo de módulos
// que ese archivo documenta (D-041): `import()` dinámico, recién al exportar.

async function exportRendXEeToXlsx(results) {
  await loadExcelJS();
  const { rows } = results;
  const { EXPORT_CONTRACTS } = await import('../exports/contracts.js');
  const { writeGroupedContractSheet } = await import('../exports/contractSheet.js');

  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();

  const totalRow = {
    legajo: 'TOTAL GENERAL', nombre: '', dif: totalDeControl(rows, 'repTotal', 'calcTotal', 'dif'),
    ...Object.fromEntries(['repTotal', ...CATS.map(c => c.key), 'calcTotal'].map(k => [k, sumColumn(rows, k)])),
  };

  writeGroupedContractSheet(wb, EXPORT_CONTRACTS.rend_x_ee, rows, {
    tolerance: toleranceOfResults(results),   // el monto de la corrida, no $ 0,01: el rojo del Excel es el de la pantalla
    totalRow,
    dimIf: r => r.sinTabData || r.soloEnTab,
  });

  await downloadWorkbook(wb, `RendXEE_${periodSuffix(results.period)}.xlsx`);
}
