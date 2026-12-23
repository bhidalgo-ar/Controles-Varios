// rendVsTabu.js — Control 5: Rendimiento vs Tabulado (RendvsTabu)
import { diffStats } from './semaforo.js';
import { isDiff, currentTolerance } from './tolerance.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { estadoDeFila } from '../ui/tableTools.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { renderFichasPanel } from '../ui/fichaList.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { buildColByCode } from './tabCodes.js';
import { formatAmount as fmt, diffOrNull, toNum } from '../utils/currency.js';
import { periodSuffix, periodToLabel } from '../utils/dates.js';
import { resumenStats } from './resumenStats.js';
import {
  renderVerdict, renderTiles, renderIssues, renderChecks, renderResumenDetalle,
  mvClass, mvArrow, fmtSigned,
} from '../ui/resultBlocks.js';
//
// Compara el Reporte de Rendimiento de M4 (por CC) contra el Tabulado.
// Calcula PRECIO, ASIG. ESTÍMULO, RETIROS, CARGAS SS, PROV. MES, PROV. CCSS MES
// y FAL directamente de las columnas individuales del Tabulado (ej: "1003-SUELDO"),
// usando los conceptos definidos en "Detalles de conceptos".

// ── Conceptos del Tabulado por categoría ─────────────────────────────────────
// sign: +1 suma, -1 resta
// Fuente: pestaña "Detalles de conceptos" del archivo de referencia, corregida
// en PRECIO y CARGAS con la fórmula de la analista de Marval (D-128): 6110 y 6130
// son contribuciones y suman; 6165 y 6166 (cargas del bonus y de vacaciones) restan.

export const DEFAULT_CONCEPT_CONFIG = {
  precio: [
    { code: '1153', sign: 1 }, { code: '2000', sign: 1 }, { code: '2996', sign: 1 },
    { code: '3025', sign: 1 }, { code: '3999', sign: 1 }, { code: '4897', sign: 1 },
    { code: '8505', sign: 1 }, { code: '8508', sign: 1 }, { code: '5800', sign: 1 },
    { code: '1003', sign: 1 }, { code: '1004', sign: 1 }, { code: '1163', sign: 1 },
    { code: '1017', sign: 1 }, { code: '4092', sign: 1 }, { code: '4110', sign: 1 },
    { code: '4091', sign: 1 }, { code: '4130', sign: 1 }, { code: '4473', sign: 1 },
    { code: '4089', sign: 1 }, { code: '4899', sign: 1 },
  ],
  estimulo: [
    { code: '1006', sign: 1 }, { code: '1009', sign: 1 },
  ],
  cargas: [
    { code: '6050', sign:  1 }, { code: '6093', sign:  1 }, { code: '6100', sign:  1 },
    { code: '6110', sign:  1 }, { code: '6120', sign:  1 }, { code: '6130', sign:  1 },
    { code: '6134', sign:  1 }, { code: '6145', sign:  1 }, { code: '7015', sign:  1 },
    { code: '6165', sign: -1 }, { code: '6166', sign: -1 },
  ],
  provMes: [
    { code: '3670', sign:  1 }, { code: '3674', sign:  1 }, { code: '3570', sign:  1 },
    { code: '3574', sign: -1 }, { code: '7291', sign:  1 }, { code: '7290', sign: -1 },
  ],
  provCcss: [
    { code: '3672', sign:  1 }, { code: '3676', sign:  1 }, { code: '3572', sign:  1 },
    { code: '3576', sign: -1 }, { code: '7292', sign:  1 }, { code: '7289', sign: -1 },
  ],
  fal: [
    { code: '6097', sign: 1 },
  ],
};

// RETIROS: lo que cobra la gente de la empresa 03 de Marval, que no tiene sueldo
// ni cargas. Es una columna propia del Reporte de Rendimiento. No está en la
// agrupación editable: el editor sólo ofrece los conceptos del Tabulado
// principal (deuda, D-102).
const RETIROS_CODES = [{ code: '9200', sign: 1 }, { code: '9205', sign: 1 }];

/**
 * La agrupación editable más RETIROS. Un código que el analista ya puso en otra
 * columna no se vuelve a sumar en RETIROS: contado dos veces daría el doble.
 */
export function agrupacionDeCorrida(grouping) {
  const completa = completarAgrupacion(grouping);
  const yaAgrupados = new Set(Object.values(completa).flat().map(e => e.code));
  return { ...completa, retiros: RETIROS_CODES.filter(e => !yaAgrupados.has(e.code)) };
}

/**
 * La agrupación que se usa en la corrida. Una guardada antes de que existiera
 * FAL no trae esa categoría: se completa con la semilla, y el 6097 se saca de
 * donde se lo hubiera puesto, porque el reporte lo informa en columna propia
 * (D-126). Con la categoría ya presente se respeta tal cual, aunque esté vacía.
 */
export function completarAgrupacion(grouping) {
  if (!grouping) return DEFAULT_CONCEPT_CONFIG;
  if (grouping.fal) return grouping;
  const codigosFal = new Set(DEFAULT_CONCEPT_CONFIG.fal.map(e => e.code));
  const sinFal = Object.fromEntries(Object.entries(grouping)
    .map(([k, entries]) => [k, (entries || []).filter(e => !codigosFal.has(e.code))]));
  return { ...sinFal, fal: DEFAULT_CONCEPT_CONFIG.fal.map(e => ({ ...e })) };
}

// ── Definición de columnas de comparación ────────────────────────────────────

// Exportado para que js/exports/contracts.js derive de ACÁ las columnas de los
// contratos de Rend vs Tabulado / Rend vs Asiento / Rend x EE (las tres usan
// las mismas 6 categorías con las mismas etiquetas), en vez de mantener una
// cuarta copia de la lista. Ojo con el ciclo de módulos: contracts.js importa
// este archivo, así que este archivo NO puede importar contracts.js con un
// `import` estático — si alguna vez lo necesita, usar `import()` dinámico
// adentro de la función, como hace nr.js (ver la nota de D-041 ahí).
// Los colores `xl*` son los del .xlsx y los sigue leyendo `contracts.js`. Los de
// PANTALLA no están más acá: el tinte de cada banda lo pone la pieza compartida
// (`paintColumnGroups`), que es lo que hace que el mismo concepto salga del
// mismo color en los tres controles de Rendimiento y no uno distinto por módulo.
export const COLS = [
  { key: 'precio',   label: 'PRECIO',          rKey: 'rPrecio',   tKey: 'tPrecio',   dKey: 'dPrecio',
    xlHdr: 'FFCCE0F5', xlBg: 'FFF0F6FD' },
  { key: 'estimulo', label: 'ASIG. ESTÍMULO',  rKey: 'rEstimulo', tKey: 'tEstimulo', dKey: 'dEstimulo',
    xlHdr: 'FFC9EDD8', xlBg: 'FFEDF9F2' },
  { key: 'retiros',  label: 'RETIROS',         rKey: 'rRetiros',  tKey: 'tRetiros',  dKey: 'dRetiros',
    xlHdr: 'FFFCE4D6', xlBg: 'FFFEF4EC' },
  { key: 'cargas',   label: 'CARGAS SS',       rKey: 'rCargas',   tKey: 'tCargas',   dKey: 'dCargas',
    xlHdr: 'FFF5CCCC', xlBg: 'FFFCEAEA' },
  { key: 'provMes',  label: 'PROV. MES',       rKey: 'rProvMes',  tKey: 'tProvMes',  dKey: 'dProvMes',
    xlHdr: 'FFC7EDF9', xlBg: 'FFEAF7FD' },
  { key: 'provCcss', label: 'PROV. CCSS MES',  rKey: 'rProvCcss', tKey: 'tProvCcss', dKey: 'dProvCcss',
    xlHdr: 'FFCCDDED', xlBg: 'FFEAF2F8' },
  { key: 'fal',      label: 'FAL',             rKey: 'rFal',      tKey: 'tFal',      dKey: 'dFal',
    xlHdr: 'FFE4D7F5', xlBg: 'FFF5F0FC' },
  { key: 'total',    label: 'COSTO TOTAL',     rKey: 'rTotal',    tKey: 'tTotal',    dKey: 'dTotal',
    xlHdr: 'FFDCDCDC', xlBg: 'FFF2F2F2' },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function norm(v) { return v != null ? String(v).trim() : ''; }


function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Normaliza código de CC: quita ceros iniciales → "0011" y "11" se comparan igual
function normCCCode(v) {
  const s = String(v ?? '').trim().replace(/^0+/, '');
  return s || null;
}

// Sin acentos: el nombre de CC es el camino de matching cuando el cliente no
// mapea el código, y "Administración" tiene que matchear contra "Administracion".
// Igual que `normCCName` de rendVsAsiento.js, su gemelo.
function normCCName(v) {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    || null;
}

// Qué cuenta como diferencia sale del monto del cliente (D-069): lo pone el
// analista en el panel "Umbrales" y vale para los 19 controles.
const hasDiff = d => Number.isFinite(d) && isDiff(d);


// ── summarize ─────────────────────────────────────────────────────────────────

export function summarizeRendVsTabu(results) {
  const s      = results.summary;
  const anyDiff = COLS.some(c => s[`dif${c.key.charAt(0).toUpperCase()}${c.key.slice(1)}`] > 0);

  // Unidad de cruce = centro de costo (CC), no legajo. Se usan sólo las
  // categorías componentes (no COSTO TOTAL, que es la suma de esas 5) para no
  // contar dos veces la misma diferencia al sumar el monto total en juego.
  const avisos = results.avisos || [];
  const amountFields = COLS
    .filter(c => c.key !== 'total')
    .map(c => ({ key: c.dKey, get: r => r[c.dKey] }));
  const { unitsWithDiff, diffTotalAmount, worstCase } = diffStats(
    results.rows, amountFields, row => row.ccName || row.ccCode
  );

  return {
    status:   anyDiff || avisos.length ? 'warning' : 'success',
    semaforoFloor: avisos.length ? 'warn' : null,
    headline: `${s.total} centros de costo · ${s.sinTabData} sin datos en Tabulado`,
    insights: [
      ...avisos.map(a => ({ type: 'warning', label: a, value: '' })),
      ...COLS.map(c => {
        const k = `dif${c.key.charAt(0).toUpperCase()}${c.key.slice(1)}`;
        return {
          type:  s[k] > 0 ? 'warning' : 'success',
          label: `diferencias ${c.label}`,
          value: s[k] ?? 0,
        };
      }),
    ],
    unit: 'cc',
    unitsTotal: s.total,
    unitsWithDiff,
    diffTotalAmount,
    worstCase,
    contextNote: avisos.length ? 'quedó algo sin comparar: ver el aviso' : null,
    resumen: resumenDelRendVsTabu(results),
  };
}

// ── runRendVsTabu ─────────────────────────────────────────────────────────────

export function runRendVsTabu(rendRows, tabRows, mapping) {
  const rm = mapping.rend;
  const tm = mapping.tab;

  // Usar agrupación personalizada si fue configurada, si no los defaults
  const conceptConfig = agrupacionDeCorrida(mapping.conceptGrouping);

  // Los Tabulados que entraron: el principal y, si se cargó, el de la otra
  // empresa (de ahí salen los RETIROS de la 03). Cada archivo tiene su propio
  // mapeo y su propio orden de columnas, así que las columnas de centro de
  // costo y de concepto se resuelven POR Tabulado.
  const avisos = [];
  const tabulados = [];
  for (const t of [
    { rows: tabRows || [],          map: tm },
    { rows: mapping.tab2Rows || [], map: mapping.tab2 || {}, otra: true },
  ]) {
    if (t.rows.length === 0) continue;
    if (t.otra && !t.map.idCCColumn && !t.map.ccColumn) {
      avisos.push('El Tabulado de la otra empresa no tiene indicada la columna de centro de costo, así '
        + 'que no se usó. Confirmala al cargar el archivo y volvé a ejecutar.');
      continue;
    }
    tabulados.push(t);
  }

  const colByCode  = {};  // unión de los dos, para la leyenda y la ficha
  const tabGroups  = new Map();  // mapKey → bucket de sumas
  const groupByName = new Map(); // nombre de CC → bucket, para juntar filas sin código

  for (const t of tabulados) {
    const columnas = buildColByCode(t.rows[0] || {});
    for (const [code, col] of Object.entries(columnas)) {
      if (!colByCode[code]) colByCode[code] = col;
    }

    // Para cada categoría, resolver qué columnas del Tabulado corresponden
    const catCols = {};
    for (const [catKey, entries] of Object.entries(conceptConfig)) {
      catCols[catKey] = entries
        .map(e => ({ col: columnas[e.code] || null, sign: e.sign, code: e.code }))
        .filter(e => e.col !== null);
    }

    // Un Tabulado sin ningún concepto sumaría 0,00 en todo, sin decir por qué.
    if (Object.values(catCols).every(cols => cols.length === 0)) {
      avisos.push(`${t.otra ? 'En el Tabulado de la otra empresa' : 'En el Tabulado'} no se encontró ningún `
        + 'concepto de la agrupación. Revisá que sea el archivo correcto.');
    }

    // Columnas CC del Tabulado (del mapping estándar del tabulado)
    const tabCcCodeCol = t.map.idCCColumn || null;
    const tabCcNameCol = t.map.ccColumn   || null;

    // ── Agrupar Tabulado por CC ──────────────────────────────────────────────
    for (const row of t.rows) {
      const rawCode = tabCcCodeCol ? norm(row[tabCcCodeCol]) : '';
      const rawName = tabCcNameCol ? norm(row[tabCcNameCol]) : '';
      const codeKey = normCCCode(rawCode);
      const nameKey = normCCName(rawName);
      const mapKey  = codeKey || nameKey;
      if (!mapKey) continue;

      // Un archivo (o una fila) puede traer el centro de costo sólo por nombre y
      // el otro con código: es el mismo y se suma junto. Con dos códigos
      // distintos y el mismo nombre siguen separados.
      let g = tabGroups.get(mapKey);
      const mismoNombre = nameKey ? groupByName.get(nameKey) : null;
      if (!g && mismoNombre && (!codeKey || !mismoNombre.codeKey)) g = mismoNombre;

      if (!g) {
        g = {
          codeKey, nameKey,
          precio: 0, estimulo: 0, retiros: 0, cargas: 0, provMes: 0, provCcss: 0, fal: 0,
          // Lo mismo que las categorías, pero abierto concepto por concepto:
          // es lo que hace que la diferencia de un centro de costo se pueda
          // descomponer en la ficha ("de dónde salen los $X de CARGAS SS"). No
          // es otra cuenta — es la MISMA suma, guardada antes de acumularse en
          // la categoría. La clave lleva la categoría adelante porque un mismo
          // código puede estar configurado en dos categorías distintas.
          byCode: {},
        };
        tabGroups.set(mapKey, g);
      }
      if (codeKey && !g.codeKey) g.codeKey = codeKey;
      if (nameKey && !g.nameKey) g.nameKey = nameKey;
      if (nameKey && !groupByName.has(nameKey)) groupByName.set(nameKey, g);

      for (const { key: catKey } of COMPONENT_COLS) {
        for (const { col, sign, code } of (catCols[catKey] || [])) {
          const aporte = (toNum(row[col]) ?? 0) * sign;
          g[catKey] += aporte;
          const k = `${catKey}|${code}`;
          g.byCode[k] = (g.byCode[k] ?? 0) + aporte;
        }
      }
    }
  }

  // COSTO TOTAL por grupo = suma de categorías
  for (const g of tabGroups.values()) {
    g.total = COMPONENT_COLS.reduce((s, c) => s + g[c.key], 0);
  }

  // Índices para el matching: por código primero, por nombre como respaldo
  const tabByCode = new Map();
  const tabByName = new Map();
  for (const data of tabGroups.values()) {
    if (data.codeKey && !tabByCode.has(data.codeKey)) tabByCode.set(data.codeKey, data);
    if (data.nameKey && !tabByName.has(data.nameKey)) tabByName.set(data.nameKey, data);
  }

  // ── Cruzar con Rendimiento ─────────────────────────────────────────────────
  const rows = [];

  for (const rRow of rendRows) {
    const ccCode = norm(rRow[rm.ccCodeColumn]);
    const ccName = norm(rRow[rm.ccNameColumn]);
    if (!ccName && !ccCode) continue;
    if (ccName.toLowerCase().startsWith('total')) continue;

    const rPrecio   = toNum(rRow[rm.precioColumn]);
    const rEstimulo = toNum(rRow[rm.estimuloColumn]);
    const rRetiros  = toNum(rRow[rm.retirosColumn]);
    const rCargas   = toNum(rRow[rm.cargasColumn]);
    const rProvMes  = toNum(rRow[rm.provMesColumn]);
    const rProvCcss = toNum(rRow[rm.provCcssColumn]);
    const rFal      = toNum(rRow[rm.falColumn]);
    const rTotal    = (rPrecio ?? 0) + (rEstimulo ?? 0) + (rRetiros ?? 0) + (rCargas ?? 0) + (rProvMes ?? 0)
      + (rProvCcss ?? 0) + (rFal ?? 0);

    // Matching: código primero, nombre como fallback
    const codeKey = normCCCode(ccCode);
    const nameKey = normCCName(ccName);
    const tab = (codeKey && tabByCode.get(codeKey))
             || (nameKey && tabByName.get(nameKey))
             || null;

    // El reporte trae retiros, el Tabulado no, y no está el de la otra empresa:
    // no es una diferencia de la liquidación, falta el archivo (D-036).
    // Vale igual para un centro de costo que sólo tiene gente de la otra empresa
    // y por eso no está en el Tabulado principal.
    const faltaOtroTab = !tabulados.some(t => t.otra)
      && Math.abs(rRetiros ?? 0) > CENTAVO && Math.abs(tab?.retiros ?? 0) <= CENTAVO;

    rows.push({
      ccCode, ccName,
      rPrecio, rEstimulo, rRetiros, rCargas, rProvMes, rProvCcss, rFal, rTotal,
      tPrecio:   tab ? tab.precio   : null,
      tEstimulo: tab ? tab.estimulo : null,
      tRetiros:  tab && !faltaOtroTab ? tab.retiros : null,
      tCargas:   tab ? tab.cargas   : null,
      tProvMes:  tab ? tab.provMes  : null,
      tProvCcss: tab ? tab.provCcss : null,
      tFal:      tab ? tab.fal      : null,
      tTotal:    tab ? tab.total    : null,
      dPrecio:   diffOrNull(tab?.precio, rPrecio),
      dEstimulo: diffOrNull(tab?.estimulo, rEstimulo),
      dRetiros:  faltaOtroTab ? null : diffOrNull(tab?.retiros, rRetiros),
      dCargas:   diffOrNull(tab?.cargas, rCargas),
      dProvMes:  diffOrNull(tab?.provMes, rProvMes),
      dProvCcss: diffOrNull(tab?.provCcss, rProvCcss),
      dFal:      diffOrNull(tab?.fal, rFal),
      dTotal:    faltaOtroTab ? null : diffOrNull(tab?.total, rTotal),
      faltaOtroTab,
      // El Tabulado abierto concepto por concepto, para la ficha del CC. Un CC
      // que no está en el Tabulado no tiene ninguno: `null`, no `{}`.
      tByCode:   tab ? tab.byCode : null,
      sinTabData: tab === null,
    });
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  const summary = {
    total:       rows.length,
    sinTabData:  rows.filter(r => r.sinTabData).length,
    difPrecio:   rows.filter(r => hasDiff(r.dPrecio)).length,
    difEstimulo: rows.filter(r => hasDiff(r.dEstimulo)).length,
    difRetiros:  rows.filter(r => hasDiff(r.dRetiros)).length,
    difCargas:   rows.filter(r => hasDiff(r.dCargas)).length,
    difProvMes:  rows.filter(r => hasDiff(r.dProvMes)).length,
    difProvCcss: rows.filter(r => hasDiff(r.dProvCcss)).length,
    difFal:      rows.filter(r => hasDiff(r.dFal)).length,
    difTotal:    rows.filter(r => hasDiff(r.dTotal)).length,
  };

  // FAL liquidado en el Tabulado y el reporte sin columna FAL: no hay contra qué
  // compararlo y se dice (D-126). Sin FAL de ningún lado (un mes anterior) no es
  // aviso: es un dato que no existe en el período (D-036).
  // Se decide centro de costo por centro de costo: el total del Tabulado puede
  // compensarse entre dos, y una celda vacía del reporte tampoco se comparó.
  const cuantos = n => `${n} centro${n === 1 ? '' : 's'} de costo`;
  const sinOtroTab = rows.filter(r => r.faltaOtroTab).length;
  if (sinOtroTab > 0) {
    avisos.push(`En ${cuantos(sinOtroTab)} el reporte trae RETIROS y no se cargó el Tabulado de la otra `
      + 'empresa, así que no se pudieron comparar. Cargalo en su casillero y volvé a ejecutar.');
  }
  for (const c of COMPONENT_COLS.filter(c => OPCIONALES.includes(c.key))) {
    const n = rows.filter(r => !r.faltaOtroTab && categoriasSinComparar(r).includes(c)).length;
    if (n === 0) continue;
    avisos.push(rm[REPORT_COLUMN[c.key]]
      ? `En ${cuantos(n)} el Tabulado trae ${c.label} y el Reporte de Rendimiento tiene la celda vacía, `
        + 'así que no se pudo comparar.'
      : `En ${cuantos(n)} el Tabulado trae ${c.label} y el Reporte de Rendimiento no tiene indicada la `
        + `columna, así que no se pudo comparar. Si el reporte la trae, elegila en «Columna de ${c.label}» `
        + 'al cargarlo y volvé a ejecutar.');
  }

  return {
    summary, rows, avisos, period: mapping.period || '', meta: { conceptConfig, colByCode },
    // Cuántos Tabulados entraron de verdad (D-036).
    tabulados: tabulados.length,
    // El puente del Resumen: Total Rendimiento → Diferencia comparada → Total
    // Tabulado. Reutiliza `dTotal` (ya D-086: `diffOrNull` sale `null` si falta
    // un lado, así que la suma de esta corrida NO cuenta como cero al CC que no
    // está en el Tabulado — ver `sinTabData`) y es EL MISMO número que ya
    // totaliza la tile "Dif. COSTO TOTAL" del Resumen (`totalsAll.dTotal`).
    bridge: bridgeDelRunRendVsTabu(rows),
  };
}

/**
 * El puente del Resumen (D-086). Este control no guarda, hoy, los centros de
 * costo que están en el Tabulado y no aparecen en el Rendimiento (no hay una
 * lista tipo `ccsSoloEnConta` de rend_vs_asiento) — así que "Total Tabulado" es
 * el de los CC que SÍ están en el Rendimiento, y el único lado que se informa
 * aparte es el de los CC del Rendimiento sin contraparte (`sinTabData`).
 */
function bridgeDelRunRendVsTabu(rows) {
  if (rows.length === 0) return null;

  const totalRend = rows.reduce((s, r) => s + (r.rTotal ?? 0), 0);
  const totalTab  = rows.reduce((s, r) => s + (r.tTotal ?? 0), 0);
  const diffComparada = rows.reduce((s, r) => s + (r.dTotal ?? 0), 0);
  const sinTab = rows.filter(r => r.dTotal === null);
  const motivo = sinTab.every(r => r.sinTabData) ? 'sin datos en el Tabulado' : 'sin comparar';

  return {
    steps: [
      { label: 'Total Rendimiento', amount: totalRend, tone: 'ink' },
      { label: 'Diferencia comparada', amount: diffComparada, tone: 'error' },
      { label: 'Total Tabulado', amount: totalTab, tone: 'ink' },
    ],
    proportion: {
      parts: [
        { tone: 'neutral', amount: Math.abs(totalRend), label: 'Total Rendimiento' },
        { tone: 'error',   amount: Math.abs(diffComparada), label: 'Diferencia comparada' },
      ],
    },
    uncompared: sinTab.length === 0 ? null : {
      label: `${sinTab.length} centro${sinTab.length === 1 ? '' : 's'} de costo ${motivo}, por`,
      amount: sinTab.reduce((s, r) => s + (r.rTotal ?? 0), 0),
    },
  };
}

// ── renderRendVsTabuResults ───────────────────────────────────────────────────

export function renderRendVsTabuResults(results, container) {
  const { rows } = results;

  if (rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Sin datos.</p>`;
    return;
  }

  const totalsAll = {};
  for (const c of COLS) totalsAll[c.dKey] = rows.reduce((s, r) => s + (r[c.dKey] ?? 0), 0);
  const ccsWithDiff = rows.filter(r => COMPONENT_COLS.some(c => hasDiff(r[c.dKey])));
  const okCount = rows.length - ccsWithDiff.length;
  const sinTabCount = rows.filter(r => r.sinTabData).length;

  container.innerHTML = '';

  // Una ficha por CENTRO DE COSTO — la unidad que declara el control
  // (`unit: 'cc'`), no el legajo.
  const fichas = buildFichasRendVsTabu(results);

  renderResumenDetalle(container, {
    controlId: 'rend_vs_tabu',
    // Con diferencias lo primero que se ve es por qué falla (§2). El conteo es
    // el mismo `ccsWithDiff` del veredicto: acá no se recuenta nada.
    conDiferencias: ccsWithDiff.length > 0,
    resumen(panel) {
      const avisos = results.avisos || [];
      // Centros de costo cuyo COSTO TOTAL no se pudo comparar por falta de datos.
      const sinTotal = rows.filter(r => !r.sinTabData && r.dTotal === null).length;
      const fueraDelTotal = sinTotal
        ? `, sin contar ${sinTotal} centro${sinTotal === 1 ? '' : 's'} de costo sin comparar`
        : '';
      const tone = ccsWithDiff.length === 0 && avisos.length === 0 ? 'ok' : 'warn';
      renderVerdict(panel, {
        tone,
        title: ccsWithDiff.length === 0
          ? (avisos.length
            ? 'Quedó algo sin comparar; en lo demás no hay diferencias.'
            : 'Rendimiento y Tabulado coinciden en todos los centros de costo.')
          : `${ccsWithDiff.length} de ${rows.length} centros de costo tienen diferencia.`,
        body: ccsWithDiff.length === 0
          ? `${rows.length} centro${rows.length === 1 ? '' : 's'} de costo verificados, sin diferencias.`
          : `Diferencia total de <strong>${fmt(totalsAll.dTotal)}</strong> en COSTO TOTAL (Tab − Rend)${fueraDelTotal}. El detalle completo está en la solapa «Planilla».`,
      });

      renderTiles(panel, [
        { label: 'Centros de costo', value: rows.length,
          sub: sinTabCount > 0 ? `${sinTabCount} sin datos en Tabulado` : 'todos con datos en Tabulado' },
        { label: 'Sin diferencia', value: okCount, tone: 'ok' },
        { label: 'Con diferencia', value: ccsWithDiff.length, tone: ccsWithDiff.length > 0 ? 'error' : 'ok' },
        { label: 'Dif. COSTO TOTAL', value: fmt(totalsAll.dTotal),
          sub: sinTotal ? `${sinTotal} sin comparar` : undefined,
          tone: hasDiff(totalsAll.dTotal) ? 'error' : sinTotal ? 'warn' : 'ok' },
      ]);

      if (avisos.length > 0) {
        renderChecks(panel, {
          heading: 'Chequeos',
          items: avisos.map(a => ({ label: 'Aviso', ok: false, detail: a })),
        });
      }

      if (ccsWithDiff.length > 0) {
        const top = [...ccsWithDiff].sort((a, b) => mayorDiferencia(b) - mayorDiferencia(a)).slice(0, 5);
        renderIssues(panel, {
          heading: `Casos para revisar · ${top.length} de ${ccsWithDiff.length}`,
          items: top.map(r => {
            const diffCols = COMPONENT_COLS.filter(c => hasDiff(r[c.dKey]))
              .sort((a, b) => Math.abs(r[b.dKey]) - Math.abs(r[a.dKey]));
            const worst = diffCols[0];
            const rest = diffCols.length - 1;
            return {
              sev: diffCols.length > 1 ? 'hi' : 'lo',
              who: r.ccName || `CC ${r.ccCode}`,
              sub: r.ccName ? `CC ${r.ccCode}` : null,
              what: `${worst.label}: diferencia de ${fmt(Math.abs(r[worst.dKey]))}`,
              why: rest > 0 ? `y ${rest} columna${rest === 1 ? '' : 's'} más con diferencia (Tab − Rend).` : 'Tab − Rend.',
              right: `<span class="${mvClass(r[worst.dKey])}">${mvArrow(r[worst.dKey])} ${fmtSigned(r[worst.dKey])}</span>`,
            };
          }),
        });
      }
    },
    fichas(panel) { renderRendVsTabuFichas(panel, { fichas, results }); },
    planilla(panel) { renderRendVsTabuPlanilla(panel, { rows, results }); },
  });
}

// ── La ficha por CENTRO DE COSTO (§4 de specs/vista-estandar-resultados.md) ──
//
// La unidad de este control es el CC y no el legajo: el Reporte de Rendimiento
// informa por centro de costo, y el Tabulado se agrupa por CC para poder
// cruzarlo. Así que la línea de identidad de la ficha lleva el NOMBRE DEL CENTRO
// DE COSTO, donde en los controles por legajo va el nombre del empleado.
//
// Las dos tablas de arriba no son simétricas, y es a propósito: el Tabulado se
// puede abrir concepto por concepto (de ahí sale cada peso, con su código) y el
// Reporte de Rendimiento no — informa las siete categorías ya sumadas y nada
// más. Repetir las siete categorías de los dos lados no agregaría nada; la
// comparación categoría por categoría, con la diferencia al lado, está en la
// tabla de detalle de abajo.
//
// Acá no se recalcula nada: los importes y las diferencias son los mismos
// `r*`/`t*`/`d*` que ya calculó `runRendVsTabu()`, y el desglose por concepto es
// la misma suma guardada antes de acumularse en la categoría.

/** El redondeo de Meta4: abajo de esto los dos archivos dicen lo mismo. */
const CENTAVO = 0.01;

const COMPONENT_COLS = COLS.filter(c => c.key !== 'total');
const COL_TOTAL = COLS[COLS.length - 1];

// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// La unidad es el CENTRO DE COSTO, no el legajo. Cada CC se abre en una
// instancia por CATEGORÍA con diferencia (las siete de `COMPONENT_COLS`, nunca
// COSTO TOTAL: es la suma de esas siete y contaría dos veces la misma
// diferencia, el mismo motivo que ya usa `summarizeRendVsTabu`) — es lo que
// permite que "byCause" junte las siete categorías por separado (§4) en vez de
// un solo número por CC, que escondería un CC con dos categorías compensadas.
function instanciasPorCategoriaRvt(rows) {
  const out = [];
  for (const r of rows) {
    for (const c of COMPONENT_COLS) {
      const d = r[c.dKey];
      if (d !== null && hasDiff(d)) out.push({ ccCode: r.ccCode, ccName: r.ccName, cat: c, dif: d });
    }
  }
  return out;
}

/**
 * La clave de unidad para los cortes cruzados de 3b. Rendimiento vs Tabulado y
 * Rendimiento vs Asiento son los dos controles de este lote con unidad 'cc', y
 * el segundo sólo matchea por NOMBRE (no tiene código de CC propio, ver
 * `rendVsAsiento.js`) — así que la clave común entre los dos es el nombre, con
 * el código como respaldo cuando el nombre viniera vacío.
 */
function ccKeyRvt(i) {
  return normCCName(i.ccName) || normCCCode(i.ccCode) || null;
}

function resumenDelRendVsTabu(results) {
  const instancias = instanciasPorCategoriaRvt(results.rows);

  return resumenStats({
    unit: 'cc',
    tolerance: currentTolerance(),
    rows: instancias,
    diff: (i) => i.dif,
    key: ccKeyRvt,
    unitLabel: (i) => i.ccName || i.ccCode,
    cause: (i) => ({ key: i.cat.key, label: i.cat.label }),
    // `legajo` es genérico en `resumenStats`/el tablero: acá lleva el código de
    // CC, que es lo que arma el link "ficha →" y el buscador de la solapa
    // Fichas de este control.
    top: (i) => ({ legajo: i.ccCode, nombre: i.ccName, rubro: i.cat.label }),
    bridge: results.bridge || null,
    // Este control no trae empresa: la unidad ya es el centro de costo.
    notApplicable: ['group'],
  });
}

const SEVERIDAD_DE_ESTADO = { conDif: 'error', sinComparar: 'warn', margen: 'info', centavo: 'ok' };

/**
 * En qué estado cerró un centro de costo: gana el peor de sus SIETE categorías
 * componentes. COSTO TOTAL queda afuera porque es la suma de esas siete y
 * contaría dos veces la misma diferencia — el mismo criterio que usa
 * `summarizeRendVsTabu()` para el monto en juego.
 *
 * Es `estadoDeFila()` de `tableTools.js`, la misma que usa la Planilla de este
 * control: la ficha y la fila del mismo centro de costo no pueden caer en chips
 * distintos.
 */
function estadoDeCentroDeCosto(r) {
  return estadoDeFila(diferenciasDeFila(r));
}

// Las categorías que pueden no existir en un período o en un centro de costo, y
// la clave del mapeo del reporte de cada una.
const OPCIONALES = ['retiros', 'fal'];
const REPORT_COLUMN = { retiros: 'retirosColumn', fal: 'falColumn' };

/**
 * Las categorías opcionales que tienen importe de un lado y no se pudieron
 * comparar: falta la columna, la celda o el Tabulado de la otra empresa.
 */
function categoriasSinComparar(r) {
  if (r.sinTabData) return [];
  return COMPONENT_COLS.filter(c => OPCIONALES.includes(c.key) && r[c.dKey] == null
    && (Math.abs(r[c.rKey] ?? 0) > CENTAVO || Math.abs(r[c.tKey] ?? 0) > CENTAVO));
}

/**
 * Las diferencias que deciden el estado de un centro de costo. RETIROS y FAL
 * quedan afuera cuando no hay de ningún lado (una corrida o un mes sin el dato):
 * si no, todos los centros de costo saldrían «Sin comparar».
 */
function diferenciasDeFila(r) {
  const sinComparar = categoriasSinComparar(r);
  return COMPONENT_COLS
    .filter(c => !OPCIONALES.includes(c.key) || r[c.dKey] != null || sinComparar.includes(c))
    .map(c => r[c.dKey]);
}

/** La mayor de las siete diferencias, en valor absoluto. */
function mayorDiferencia(r) {
  return COMPONENT_COLS.reduce((m, c) => Math.max(m, Math.abs(r[c.dKey] ?? 0)), 0);
}

/** '1003-SUELDO' → 'SUELDO'. El código va aparte, entre paréntesis. */
function nombreDeConcepto(header, code) {
  const s = String(header ?? '').trim();
  const sinCodigo = s.replace(/^\d+[-_]\s*/, '');
  return sinCodigo || `Concepto ${code}`;
}

/** Las fichas del control, una por centro de costo, en el orden del Rendimiento. */
export function buildFichasRendVsTabu(results) {
  return (results.rows || []).map(r => fichaDeCentroDeCosto(r, results));
}

function fichaDeCentroDeCosto(r, results) {
  const estado = estadoDeCentroDeCosto(r);
  const conDif = COMPONENT_COLS.filter(c => hasDiff(r[c.dKey]));
  const fuera = hasDiff(r.dTotal);
  const peor = conDif.reduce((m, c) => (!m || Math.abs(r[c.dKey]) > Math.abs(r[m.dKey])) ? c : m, null);
  const periodo = periodToLabel(results.period);

  return {
    id: r.ccCode || r.ccName,
    unit: r.ccCode || '—',
    name: r.ccName || `Centro de costo ${r.ccCode}`,
    estado,
    severity: SEVERIDAD_DE_ESTADO[estado] || 'info',
    tag: periodo ? { text: periodo } : undefined,
    badge: r.sinTabData
      ? { text: 'Sin datos en el Tabulado', tone: 'warn' }
      : peor ? { text: `Diferencia en ${peor.label}`, tone: 'error' } : undefined,
    context: [
      r.sinTabData
        ? 'El centro de costo no aparece en el Tabulado'
        : conDif.length
          ? `${conDif.length} de ${COMPONENT_COLS.length} categorías con diferencia`
          : categoriasSinComparar(r).length
          ? `${categoriasSinComparar(r).map(c => c.label).join(' y ')} sin comparar`
          : estado === 'margen'
            ? `Cierran las ${diferenciasDeFila(r).length} — la mayor diferencia, ${fmt(mayorDiferencia(r))}, queda abajo del monto del cliente`
            : `Las ${diferenciasDeFila(r).length} categorías cierran al centavo`,
    ],
    // El segundo eje: en qué categoría no cierra. Las mismas marcas del
    // desplegable `Marcas ▾` de la barra (§3).
    marks: conDif.map(c => ({ text: c.label, tone: 'info' })),
    amountLabel: 'Diferencia COSTO TOTAL',
    amount: r.dTotal,
    amountTone: fuera ? 'error' : r.sinTabData ? 'warn' : undefined,
    body: {
      // 1. La tira: de lo que dice el Tabulado a lo que sobra contra el Reporte.
      strip: [
        { label: 'COSTO TOTAL del Tabulado', value: r.tTotal },
        { label: 'COSTO TOTAL del Rendimiento', value: r.rTotal },
        { label: 'Diferencia — Tab menos Rend', value: r.dTotal, invert: !fuera, residuo: fuera },
      ],
      // 2. Las dos tablas: a la izquierda cómo debería ser (el Tabulado, que es
      //    la liquidación, abierto concepto por concepto), a la derecha cómo
      //    salió (lo que informó el Reporte de Rendimiento).
      // Cada tabla cierra en un pie de color: el teórico en oscuro y el residuo
      // en rojo (§4). Los dos totales ya están arriba, en la tira.
      tables: [
        tablaDeConceptos(r, results),
        {
          title: 'Cómo salió — el Reporte de Rendimiento',
          rows: COMPONENT_COLS.map(c => ({ label: c.label, value: r[c.rKey] })),
          foot: { label: 'Diferencia — Tab menos Rend', value: r.dTotal, tone: fuera ? 'error' : 'ink' },
        },
      ],
      // 3. El detalle: un renglón por concepto del reporte, con lo que dice cada
      //    archivo y la resta. Es la comparación que hace el control.
      detail: {
        title: 'Categoría por categoría — Rendimiento, Tabulado y la diferencia',
        columns: [
          { key: 'categoria', label: 'Concepto' },
          { key: 'rend',      label: 'Rendimiento', num: true },
          { key: 'tab',       label: 'Tabulado',    num: true },
          { key: 'dif',       label: 'Diferencia',  num: true },
        ],
        rows: COMPONENT_COLS.map(c => ({
          categoria: c.label,
          rend: r[c.rKey],
          tab:  r[c.tKey],
          dif:  r[c.dKey],
          tone: hasDiff(r[c.dKey]) ? 'neg' : undefined,
        })),
        foot: { label: `Diferencia de ${COL_TOTAL.label} — la suma de las siete`, value: r.dTotal },
      },
      // 4. La conclusión: qué mirar, no un resumen.
      conclusion: conclusionDeCentroDeCosto(r, { conDif, peor, results }),
    },
  };
}

/**
 * La tabla de la izquierda: el Tabulado de este CC, concepto por concepto y con
 * su código. Se listan los conceptos que aportan algo y los que el control no
 * pudo resolver — un concepto configurado cuya columna no está en el Tabulado no
 * se completa con 0,00 en silencio, sale en `—` y se dice cuántos son.
 */
function tablaDeConceptos(r, results) {
  const { conceptConfig, colByCode } = results.meta || {};
  const foot = { label: 'COSTO TOTAL del Tabulado', value: r.tTotal, tone: 'ink' };

  if (r.sinTabData || !conceptConfig || !colByCode) {
    return {
      title: 'Cómo debería ser — el Tabulado, concepto por concepto',
      rows: [{ label: r.sinTabData
        ? 'Este centro de costo no aparece en el Tabulado'
        : 'La corrida no guardó qué conceptos componen cada categoría', value: null }],
      foot,
    };
  }

  const rows = [];
  let enCero = 0;
  for (const c of COMPONENT_COLS) {
    for (const e of (conceptConfig[c.key] || [])) {
      const header = colByCode[e.code];
      // Un concepto configurado que no está en el Tabulado: `—`, no 0,00.
      if (!header) {
        rows.push({ label: `${c.label} · concepto no hallado en el Tabulado`, code: e.code, value: null });
        continue;
      }
      const valor = r.tByCode?.[`${c.key}|${e.code}`] ?? null;
      if (valor === null || valor === 0) { enCero++; continue; }
      rows.push({ label: `${nombreDeConcepto(header, e.code)}${e.sign === -1 ? ' (resta)' : ''}`, code: e.code, value: valor });
    }
  }
  if (enCero > 0) {
    rows.push({ label: `Otros ${enCero} concepto${enCero === 1 ? '' : 's'} configurado${enCero === 1 ? '' : 's'}, sin importe en este centro de costo`, value: 0 });
  }
  if (rows.length === 0) rows.push({ label: 'Ningún concepto configurado para este control', value: null });

  return { title: 'Cómo debería ser — el Tabulado, concepto por concepto', rows, foot };
}

/** No un resumen: una instrucción. Descarta lo que ya quedó explicado. */
function conclusionDeCentroDeCosto(r, { conDif, peor, results }) {
  if (r.sinTabData) {
    return {
      tone: 'warn',
      title: 'El centro de costo no está en el Tabulado',
      text: (r.faltaOtroTab
        ? 'El reporte trae RETIROS y no se cargó el Tabulado de la otra empresa: cargalo en su casillero. '
        : '')
        + 'No hay contra qué comparar lo que informa el Reporte de Rendimiento, así que no cierra ni deja '
        + 'de cerrar. Fijate si el código de centro de costo viene distinto en los dos archivos, o si en el '
        + 'Paso 2 quedó sin mapear la columna de centro de costo del Tabulado.',
    };
  }
  if (conDif.length > 0) {
    const nombres = conDif.map(c => c.label).join(', ');
    return {
      tone: 'error',
      title: `${conDif.length} categoría${conDif.length === 1 ? '' : 's'} no cierra${conDif.length === 1 ? '' : 'n'}`
        + ` — la mayor es ${peor.label}, ${fmt(Math.abs(r[peor.dKey]))}`,
      text: `Mirá los conceptos de ${nombres} en la tabla de arriba: el Tabulado los suma uno por uno y el `
        + 'Reporte de Rendimiento informa el total ya armado, así que la diferencia es un concepto que el '
        + 'reporte no está tomando, o que quedó fuera de la agrupación en "Detalles de conceptos". '
        + `${COMPONENT_COLS.length - conDif.length} de las ${COMPONENT_COLS.length} categorías ya cierran.`,
    };
  }
  const sinComparar = categoriasSinComparar(r);
  if (sinComparar.length > 0) {
    const nombres = sinComparar.map(c => c.label).join(' y ');
    return {
      tone: 'warn',
      title: `${nombres} sin comparar`,
      text: r.faltaOtroTab
        ? 'El Reporte de Rendimiento trae RETIROS y no se cargó el Tabulado de la otra empresa. Cargalo en '
          + 'su casillero y volvé a ejecutar.'
        : `Falta el importe de ${nombres} en uno de los dos lados. Revisá en el Paso 2 que la columna esté `
          + 'elegida y que el reporte la tenga.',
    };
  }
  const mayor = mayorDiferencia(r);
  if (mayor > CENTAVO) {
    return {
      tone: 'info',
      title: `Cierra dentro del margen: la mayor diferencia es ${fmt(mayor)}`,
      text: 'Está abajo del monto de diferencia que configuraste para este cliente, así que no cuenta como '
        + 'diferencia. No hay nada para revisar en este centro de costo.',
    };
  }
  return {
    tone: 'ok',
    title: `Cierra al centavo en las ${diferenciasDeFila(r).length} categorías`,
    text: 'El Reporte de Rendimiento y el Tabulado dicen lo mismo. No hay nada para revisar en este centro '
      + 'de costo.',
  };
}

/**
 * La solapa Fichas: la barra compartida (los cinco chips de estado, el buscador,
 * `Marcas ▾` con las categorías, `Orden ▾`, el KPI de la selección y el
 * `⬇ Exportar ▾` último) más la lista de fichas.
 */
function renderRendVsTabuFichas(panel, { fichas, results }) {
  const { rows } = results;
  const csvHeaders = ['CC', 'Centro de Costo', ...COLS.flatMap(c => [`${c.label} (Rend)`, `${c.label} (Tab)`, `${c.label} (CTRL)`])];
  const csvRows = () => rows.map(r => [r.ccCode, r.ccName, ...COLS.flatMap(c => [fmt(r[c.rKey]), fmt(r[c.tKey]), fmt(r[c.dKey])])]);

  renderFichasPanel(panel, {
    fichas,
    unitLabel: 'centros de costo',
    estadoDe: f => f.estado,
    // El segundo eje de este control es LA CATEGORÍA (§3 de la spec): en cuál de
    // las siete no cierra el centro de costo, que es otra pregunta que cómo cerró.
    marcas: COMPONENT_COLS.map(c => ({
      value: c.key,
      label: `Diferencia en ${c.label}`,
      match: f => f.marks.some(m => m.text === c.label),
    })),
    ordenes: [
      { value: 'dif',    label: 'Mayor diferencia',
        compare: (a, b) => Math.abs(b.amount ?? 0) - Math.abs(a.amount ?? 0) },
      { value: 'cc',     label: 'Centro de costo',
        compare: (a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }) },
      { value: 'nombre', label: 'Nombre', compare: (a, b) => String(a.name).localeCompare(String(b.name), 'es') },
    ],
    getLabel: f => `${f.id} — ${f.name}`,
    searchLabel: 'Buscar centro de costo',
    searchPlaceholder: 'Código o nombre de CC…',
    getAmount: f => f.amount,
    amountLabel: 'Σ diferencia COSTO TOTAL',
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportRendVsTabuToXlsx(results),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `RendVsTabulado_${periodSuffix(results.period)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
  });
}
// ── La planilla (§5 de specs/vista-estandar-resultados.md) ───────────────────
//
// Una banda por categoría de costo y, adentro, las tres columnas de siempre: lo
// que informa el Reporte de Rendimiento, lo que sale del Tabulado y la resta.
//
// **Qué conceptos componen cada categoría** dejó de vivir adentro del `<th>` de
// la banda y pasó a una leyenda arriba de la tabla. El rótulo de la banda ahora
// es chico, en mayúsculas y sobre fondo oscuro (§5) y queda pegado al scrollear:
// un `<details>` con quince conceptos adentro no entra ahí. La información es la
// misma y ahora se puede leer sin abrir catorce desplegables.

/**
 * La leyenda: qué columnas del Tabulado suman a cada categoría. La usan los dos
 * controles que calculan las siete categorías desde el Tabulado —éste y
 * Rendimiento x EE—, igual que ya comparten `DEFAULT_CONCEPT_CONFIG`.
 *
 * @param {HTMLElement} host
 * @param {{ cols: object[], meta: object }} opts - `cols` son las categorías a
 *   listar (sin COSTO TOTAL, que es la suma de las otras) y `meta` es el
 *   `results.meta` del control, con la agrupación aplicada en esa corrida.
 */
export function leyendaDeConceptos(host, { cols, meta }) {
  const { conceptConfig: cc, colByCode: cbc } = meta || {};
  if (!cc || !cbc) return;

  const bloques = cols.filter(c => c.key !== 'total').map(c => {
    const entries = cc[c.key] || [];
    const hallados = entries.filter(e => cbc[e.code]);
    const faltan = entries.length - hallados.length;
    return `
      <div class="rvt-leyenda__cat">
        <span class="rvt-leyenda__titulo">${esc(c.label)}</span>
        ${hallados.length
          ? hallados.map(e => `<span class="rvt-leyenda__concepto">${e.sign === -1 ? '−' : '+'} ${esc(cbc[e.code])}</span>`).join('')
          : '<span class="rvt-leyenda__vacio">sin conceptos configurados</span>'}
        ${faltan ? `<span class="rvt-leyenda__falta">⚠ ${faltan} código${faltan > 1 ? 's' : ''} no hallado${faltan > 1 ? 's' : ''} en el Tabulado</span>` : ''}
      </div>
    `;
  }).join('');

  const det = document.createElement('details');
  det.className = 'rvt-leyenda';
  det.innerHTML = `
    <summary>Qué conceptos del Tabulado suman a cada columna</summary>
    <div class="rvt-leyenda__cuerpo">${bloques}</div>
  `;
  host.appendChild(det);
}

function renderRendVsTabuPlanilla(container, { rows, results }) {
  // Las categorías se ven siempre, cierren o no, igual que en el .xlsx.
  // Antes se ocultaban las que no tenían diferencia en ningún CC, y el analista
  // no encontraba las provisiones ni el estímulo aunque estuvieran controlados.
  const cols = COLS;

  const suma = (key) => rows.reduce((acc, r) => acc + (r[key] ?? 0), 0);

  const columns = [
    { key: 'ccCode', label: 'CC',              band: 'Identificación' },
    { key: 'ccName', label: 'Centro de Costo', band: 'Identificación' },
    ...cols.flatMap(c => [
      { key: c.rKey, label: 'Rend', sub: 'del Reporte de Rendimiento', band: c.label, num: true },
      { key: c.tKey, label: 'Tab',
        sub: c.key === 'total' ? 'la suma de las siete categorías' : 'la suma de sus conceptos en el Tabulado',
        band: c.label, num: true },
      { key: c.dKey, label: 'CTRL', sub: 'Tab − Rend', band: c.label, diff: true, close: true,
        absentLabel: 'sin comparar',
        // La resta de los totales, no la suma de la columna: un CC que no está
        // en el Tabulado suma de un lado y de ninguno del otro, y el número que
        // muestra la tile "Dif. COSTO TOTAL" del Resumen es éste.
        total: () => suma(c.tKey) - suma(c.rKey) },
    ]),
  ];

  const csvHeaders = ['CC', 'Centro de Costo', ...COLS.flatMap(c => [`${c.label} (Rend)`, `${c.label} (Tab)`, `${c.label} (CTRL)`])];
  const csvRows = () => rows.map(r => [r.ccCode, r.ccName, ...COLS.flatMap(c => [fmt(r[c.rKey]), fmt(r[c.tKey]), fmt(r[c.dKey])])]);

  renderPlanillaPanel(container, {
    columns,
    rows,
    unitLabel: 'centros de costo',
    // La unidad de este control es el CENTRO DE COSTO, no el legajo, y el estado
    // sale de las siete categorías componentes — no de COSTO TOTAL, que es la
    // suma de esas siete y contaría dos veces la misma diferencia (igual que
    // `summarizeRendVsTabu`).
    estadoDe: estadoDeCentroDeCosto,
    getLabel: r => `${r.ccCode} — ${r.ccName}`,
    searchLabel: 'Buscar centro de costo',
    searchPlaceholder: 'Código o nombre de CC…',
    stickyCols: 2, col1Width: 100,
    empty: 'Sin datos.',
    beforeTable: (host) => {
      leyendaDeConceptos(host, { cols, meta: results.meta });
    },
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportRendVsTabuToXlsx(results),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `RendVsTabulado_${periodSuffix(results.period)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
  });
}

// ── Excel export ──────────────────────────────────────────────────────────────
//
// Migrado a `writeGroupedContractSheet` (specs/contrato-export.md, "Lo que
// falta para migrar los writers del Paso 6" — D-047). `contracts.js` importa
// `COLS` de ESTE archivo, así que un `import` estático de `contracts.js` acá
// arma un ciclo que rompe sólo en el navegador (D-041): se usa `import()`
// dinámico, recién al exportar.

async function exportRendVsTabuToXlsx(results) {
  await loadExcelJS();
  const { rows } = results;
  const { EXPORT_CONTRACTS } = await import('../exports/contracts.js');
  const { writeGroupedContractSheet } = await import('../exports/contractSheet.js');

  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();

  const totals = {};
  for (const c of COLS) { totals[c.rKey] = 0; totals[c.tKey] = 0; }
  for (const r of rows) {
    for (const c of COLS) {
      totals[c.rKey] += r[c.rKey] ?? 0;
      totals[c.tKey] += r[c.tKey] ?? 0;
    }
  }
  const totalRow = { ccCode: 'TOTAL GENERAL', ccName: '' };
  for (const c of COLS) {
    totalRow[c.rKey] = totals[c.rKey];
    totalRow[c.tKey] = totals[c.tKey];
    totalRow[c.dKey] = totals[c.tKey] - totals[c.rKey];
  }

  writeGroupedContractSheet(wb, EXPORT_CONTRACTS.rend_vs_tabu, rows, {
    totalRow,
    dimIf: r => r.sinTabData,
  });

  await downloadWorkbook(wb, `RendVsTabulado_${periodSuffix(results.period)}.xlsx`);
}
