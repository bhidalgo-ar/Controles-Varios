// rendVsTabu.js — Control 5: Rendimiento vs Tabulado (RendvsTabu)
import { diffStats, coverageFlags } from './semaforo.js';
import { isDiff, currentTolerance, toleranceOfResults } from './tolerance.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { estadoDeFila } from '../ui/tableTools.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { renderFichasPanel } from '../ui/fichaList.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { buildColByCode } from './tabCodes.js';
import { formatAmount as fmt, diffOrNull, toNum, isUnreadableAmount } from '../utils/currency.js';
import { unreadableText } from '../parsers/importesIlegibles.js';
import { periodSuffix, periodToLabel } from '../utils/dates.js';
import { resumenStats } from './resumenStats.js';
import { sumColumn, totalDeControl } from './consolidate.js';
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


// ── Qué se comparó y qué no ───────────────────────────────────────────────────
//
// Un centro de costo que está en UN SOLO archivo es una diferencia (D-140), salvo
// que no tenga importe. Lo que quedó sin comparar por otro motivo (una columna
// sin indicar, una celda vacía, un Tabulado que no se cargó) no es diferencia,
// pero tampoco puede salir en verde. Todo sale de la fila, así una corrida ya
// guardada se cuenta con la misma regla.

/** ¿El centro está en un solo archivo y ahí tiene importe? */
function faltaDeUnLado(r) {
  if (r.sinTabData) {
    // Sin el Tabulado de la otra empresa, los RETIROS no dicen que el centro
    // falte: falta ese archivo, y para eso está el aviso (D-127).
    return COMPONENT_COLS.some(c => !(r.faltaOtroTab && c.key === 'retiros') && (hasDiff(r[c.rKey]) || r.repSinLeer?.includes(c.key)));
  }
  return !!r.soloEnTab && (COMPONENT_COLS.some(c => hasDiff(r[c.tKey])) || Boolean(r.tabSinLeer));
}

const tieneDiferencia = r => faltaDeUnLado(r) || COMPONENT_COLS.some(c => hasDiff(r[c.dKey]));

/** Lo que tiene importe en el único archivo donde está el centro. */
const totalDeUnLado = r => (r.sinTabData ? r.rTotal : r.tTotal) ?? 0;

/** ¿Algún centro se pudo comparar? Si ninguno, lo que falta de un lado no es una diferencia: es otro archivo. */
const huboCruce = rows => rows.some(r => !r.sinTabData && !r.soloEnTab && COMPONENT_COLS.some(c => r[c.dKey] != null));

/** Los conteos que comparten la tarjeta, el Detalle y el semáforo. */
function contarCentros(rows) {
  const enLosDos = rows.filter(r => !r.sinTabData && !r.soloEnTab);
  const cruce = huboCruce(rows);
  return {
    cruce,
    enLosDos:    enLosDos.length,
    comparados:  enLosDos.filter(r => COMPONENT_COLS.some(c => r[c.dKey] != null)).length,
    conDif:      cruce ? rows.filter(tieneDiferencia).length : 0,
    soloRend:    rows.filter(r => r.sinTabData && faltaDeUnLado(r)),
    soloTab:     rows.filter(r => r.soloEnTab && faltaDeUnLado(r)),
    // Los que están en los dos archivos pero con alguna categoría afuera, más
    // los que sólo traen RETIROS y falta el Tabulado de la otra empresa.
    incompletos: rows.filter(r => categoriasSinComparar(r).length > 0 || (r.sinTabData && r.faltaOtroTab)).length,
  };
}

/** Los centros que cuentan como diferencia por estar en un solo archivo, para agruparlos en `motivos.js`. */
export function soloDeUnLadoRendVsTabu(results) {
  const n = contarCentros(results.rows);
  return n.cruce ? [...n.soloRend, ...n.soloTab] : [];
}

/** Por qué no se comparó nada, con qué revisar. */
const motivoSinComparar = n => n.enLosDos === 0
  ? 'Ningún centro de costo del Rendimiento coincide con los del Tabulado. Revisá que sean los archivos '
    + 'correctos y que la columna de centro de costo esté bien elegida.'
  : 'No se pudo comparar ningún importe del Rendimiento contra el Tabulado. Revisá las columnas elegidas al '
    + 'cargar los archivos.';

/**
 * Suma a `resumen.unitKeys` las unidades que están en un solo archivo: cuentan
 * como diferencia, y sin su clave la vista de varios controles contaría de menos.
 * No llevan importe: lo que falta de un lado no se resta contra cero (D-086).
 */
export function conUnidadesDeUnSoloLado(resumen, { rows, key, unitLabel }) {
  const extra = resumenStats({
    unit: resumen.unit, rows, key, unitLabel,
    notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'bridge'],
  }).unitKeys || [];
  const ya = new Set((resumen.unitKeys || []).map(u => u.key));
  const nuevas = extra.filter(u => !ya.has(u.key));
  return nuevas.length ? { ...resumen, unitKeys: [...(resumen.unitKeys || []), ...nuevas] } : resumen;
}

// Cómo se llama en el Paso 2 la columna del Rendimiento de cada categoría.
const CAMPO_DEL_REPORTE = {
  precio:   { column: 'precioColumn',   label: 'PRECIO' },
  estimulo: { column: 'estimuloColumn', label: 'ASIG. ESTÍMULO' },
  retiros:  { column: 'retirosColumn',  label: 'RETIROS' },
  cargas:   { column: 'cargasColumn',   label: 'CARGAS SOCIALES' },
  provMes:  { column: 'provMesColumn',  label: 'PROVISIÓN MES' },
  provCcss: { column: 'provCcssColumn', label: 'PROV. CCSS MES' },
  fal:      { column: 'falColumn',      label: 'FAL' },
};

const cuantosCentros = n => `${n} centro${n === 1 ? '' : 's'} de costo`;

/** El aviso de una categoría que el Rendimiento trae con un valor que no se puede leer y el otro archivo no trae. */
export const avisoRendIlegible = (cat, n) => `En ${cuantosCentros(n)} el Reporte de Rendimiento trae un valor de ${cat.label} `
  + 'que no se puede leer, así que no se pudo comparar. Corregilo en el archivo y volvé a subirlo.';

/**
 * El aviso de una categoría que el otro archivo trae y el Rendimiento no. Lo usan
 * Rendimiento vs Tabulado y Rendimiento vs Asiento.
 * @param {{ cat: {key:string,label:string}, n: number, lado: string, rend: object }} opts
 *   `lado` es el otro archivo, con su artículo; `rend`, las columnas elegidas del reporte.
 */
export function avisoCategoriaSinComparar({ cat, n, lado, rend }) {
  const campo = CAMPO_DEL_REPORTE[cat.key];
  return rend?.[campo.column]
    ? `En ${cuantosCentros(n)} ${lado} trae ${cat.label} y el Reporte de Rendimiento tiene la celda vacía o `
      + 'con un valor que no se puede leer, así que no se pudo comparar.'
    : `En ${cuantosCentros(n)} ${lado} trae ${cat.label} y el Reporte de Rendimiento no tiene indicada la `
      + `columna, así que no se pudo comparar. Si el reporte la trae, elegila en «Columna de ${campo.label}» `
      + 'al cargarlo y volvé a ejecutar.';
}

/**
 * El COSTO TOTAL que trae el reporte contra la suma de sus columnas leídas. Que no dé no prueba un error (el
 * reporte puede traer una columna que el control no lee), así que se informa el importe y nada más: no cambia
 * el color ni señala una columna. Cuando falta una que el otro archivo sí trae, eso ya tiene su propio aviso.
 *
 * @param {object[]} rendRows  filas del reporte
 * @param {object} rm          columnas elegidas del reporte
 * @returns {string|null}  la nota; `null` si cierra o si el reporte no trae el total
 */
export function notaCostoTotal(rendRows, rm) {
  if (!rm?.costoTotalColumn) return null;
  const columnas = Object.values(CAMPO_DEL_REPORTE).map(c => rm[c.column]);
  // Un peso por centro: el reporte puede venir redondeado columna por columna.
  const margen = Math.max(1, currentTolerance());
  let n = 0, dif = 0;
  for (const row of rendRows || []) {
    const nombre = norm(row[rm.ccNameColumn]);
    if ((!nombre && !norm(row[rm.ccCodeColumn])) || nombre.toLowerCase().startsWith('total')) continue;
    const total = toNum(row[rm.costoTotalColumn]);
    if (total === null) continue;
    const d = total - columnas.reduce((s, col) => s + (toNum(row[col]) ?? 0), 0);
    if (Math.abs(d) <= margen) continue;
    n++;
    dif += d;
  }
  if (n === 0) return null;
  return `En ${cuantosCentros(n)} el COSTO TOTAL que informa el Reporte de Rendimiento no es la suma de las `
    + `columnas leídas: ${fmt(dif)} de diferencia en total. Es sólo informativo: el control compara columna por `
    + 'columna y no usa ese total.';
}

/** ¿La fila del Tabulado es de un empleado? Un total al pie puede venir con el rótulo en la columna del legajo. */
function esFilaDeEmpleado(row, legajoCol) {
  const esTotal = v => /^\s*(sub)?\s*total/i.test(String(v ?? ''));
  const legajo = legajoCol?.trim();
  if (!legajo) return !Object.values(row).some(esTotal);
  return norm(row[legajo]) !== '' && !esTotal(row[legajo]);
}

const cuantasFilas = n => `${n} fila${n === 1 ? '' : 's'}`;

// ── summarize ─────────────────────────────────────────────────────────────────

export function summarizeRendVsTabu(results) {
  const s      = results.summary;
  const n      = contarCentros(results.rows);
  const anyDiff = n.conDif > 0
    || COLS.some(c => s[`dif${c.key.charAt(0).toUpperCase()}${c.key.slice(1)}`] > 0);

  // Unidad de cruce = centro de costo (CC), no legajo. Se usan sólo las
  // categorías componentes (no COSTO TOTAL, que es la suma de esas 5) para no
  // contar dos veces la misma diferencia al sumar el monto total en juego.
  const avisos = results.avisos || [];
  const amountFields = COLS
    .filter(c => c.key !== 'total')
    .map(c => ({ key: c.dKey, get: r => r[c.dKey] }));
  const { diffTotalAmount, worstCase } = diffStats(
    results.rows, amountFields, row => row.ccName || row.ccCode
  );

  const cobertura = coverageFlags({ compared: n.comparados, uncompared: avisos.length + n.incompletos });
  const sinTab = results.rows.filter(r => r.sinTabData).length;
  const titular = [
    cuantosCentros(s.total),
    `${sinTab} sin datos en Tabulado`,
    ...(n.soloTab.length > 0 ? [`${n.soloTab.length} sólo en el Tabulado`] : []),
    ...(n.incompletos > 0 ? [`${n.incompletos} con algo sin comparar`] : []),
    ...(results.sinCentro?.filas > 0
      ? [`${cuantasFilas(results.sinCentro.filas)} del Tabulado sin centro de costo por ${fmt(results.sinCentro.importe)}`] : []),
  ].join(' · ');

  return {
    status:   anyDiff || avisos.length || cobertura.semaforoFloor || cobertura.sinControlar ? 'warning' : 'success',
    semaforoFloor: avisos.length ? 'warn' : null,
    ...cobertura,
    warnText: cobertura.semaforoFloor ? 'quedó algo sin comparar' : null,
    headline: cobertura.sinControlar ? motivoSinComparar(n)
      : cobertura.semaforoFloor && n.incompletos === 0 ? `${titular} · quedó algo sin comparar.`
      : cobertura.semaforoFloor ? `${titular}.` : titular,
    insights: [
      ...avisos.map(a => ({ type: 'warning', label: a, value: '' })),
      ...(results.notas || []).map(a => ({ type: 'info', label: a, value: '' })),
      ...(n.soloRend.length > 0
        ? [{ type: 'warning', label: 'centros de costo del Rendimiento que faltan en el Tabulado', value: n.soloRend.length }] : []),
      ...(n.soloTab.length > 0
        ? [{ type: 'warning', label: 'centros de costo del Tabulado que faltan en el Rendimiento', value: n.soloTab.length }] : []),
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
    unitsWithDiff: n.conDif,
    diffTotalAmount,
    worstCase,
    contextNote: cobertura.semaforoFloor ? 'quedó algo sin comparar' : null,
    resumen: resumenDelRendVsTabu(results),
  };
}

// ── El Rendimiento, un renglón por centro ─────────────────────────────────────
//
// El Tabulado ya viene sumado por centro, así que el reporte también se suma antes de
// comparar: un centro abierto en dos renglones se restaba dos veces contra el total entero.

/**
 * Junta los renglones del mismo centro: los que tienen el mismo código, el mismo nombre si alguno no
 * trae código, o que corresponden al mismo centro del Tabulado.
 * @param {(codeKey: string|null, nameKey: string|null) => object|null} buscarTab
 * @returns {{ ccCode: string, ccName: string, tab: object|null, filas: object[] }[]}  en el orden del archivo
 */
function agruparRendPorCentro(rendRows, rm, buscarTab) {
  const renglones = [];
  const codeByName = new Map();
  for (const row of rendRows) {
    const ccCode = norm(row[rm.ccCodeColumn]);
    const ccName = norm(row[rm.ccNameColumn]);
    if (!ccName && !ccCode) continue;
    if (ccName.toLowerCase().startsWith('total')) continue;
    const codeKey = normCCCode(ccCode);
    const nameKey = normCCName(ccName);
    if (codeKey && nameKey && !codeByName.has(nameKey)) codeByName.set(nameKey, codeKey);
    renglones.push({ row, ccCode, ccName, codeKey, nameKey });
  }

  const centros = new Map();
  for (const { row, ccCode, ccName, codeKey: propio, nameKey } of renglones) {
    const codeKey = propio || codeByName.get(nameKey) || null;
    const tab = buscarTab(codeKey, nameKey);
    // Con el prefijo, el código «3» y un centro que se llama «3» no se mezclan.
    const clave = tab || (codeKey ? `código|${codeKey}` : `nombre|${nameKey}`);
    if (!centros.has(clave)) centros.set(clave, { ccCode: '', ccName: '', tab, filas: [] });
    const c = centros.get(clave);
    c.ccCode ||= ccCode;
    c.ccName ||= ccName;
    c.filas.push(row);
  }
  return [...centros.values()];
}

/** La suma de una columna en los renglones del centro. `null` si ninguno trae dato, o si alguno no se puede leer. */
function sumaDelCentro(filas, col) {
  if (filas.some(f => toNum(f[col]) === null && norm(f[col]) !== '')) return null;
  return sumColumn(filas, col);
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

  // El código y el nombre de centro de costo de una fila, y qué código le
  // corresponde a cada nombre. Un archivo (o una fila) puede traer el centro sólo
  // por nombre y otro con código: es el mismo. Se mira ANTES de sumar, para que
  // dé igual en qué orden vienen las filas.
  const ccDe = (t, row) => {
    const rawCode = t.map.idCCColumn ? norm(row[t.map.idCCColumn]) : '';
    const rawName = t.map.ccColumn   ? norm(row[t.map.ccColumn])   : '';
    return { rawCode, rawName, codeKey: normCCCode(rawCode), nameKey: normCCName(rawName) };
  };
  // Lo que el Tabulado trae sin centro de costo, en los dos archivos juntos.
  const sinCentro = { filas: 0, importe: 0 };
  const ilegibles = [];   // celdas del Tabulado que no se pudieron leer, en lo que se compara
  const codeByName = new Map();
  for (const t of tabulados) {
    for (const row of t.rows) {
      const { codeKey, nameKey } = ccDe(t, row);
      if (codeKey && nameKey && !codeByName.has(nameKey)) codeByName.set(nameKey, codeKey);
    }
  }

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

    // ── Agrupar Tabulado por CC ──────────────────────────────────────────────
    // Con dos códigos distintos y el mismo nombre siguen separados.
    const perdidas = { filas: 0, importe: 0 };
    for (const row of t.rows) {
      const { rawCode, rawName, codeKey: ownCode, nameKey } = ccDe(t, row);
      const codeKey = ownCode || (nameKey ? codeByName.get(nameKey) : null) || null;
      const mapKey  = codeKey || nameKey;
      if (!mapKey) {
        // Sin centro no hay dónde sumarla, pero si es de un empleado y trae importe, se dice.
        const aportes = COMPONENT_COLS.map(({ key }) => (catCols[key] || [])
          .reduce((s, { col, sign }) => s + (toNum(row[col]) ?? 0) * sign, 0));
        const sinLeer = COMPONENT_COLS.some(({ key }) => (catCols[key] || []).some(({ col }) => isUnreadableAmount(row[col])));
        if (esFilaDeEmpleado(row, t.map.empleadoColumn) && (sinLeer || aportes.some(v => Math.abs(v) > CENTAVO))) {
          perdidas.filas++;
          perdidas.importe += aportes.reduce((a, b) => a + b, 0);
        }
        continue;
      }

      let g = tabGroups.get(mapKey);
      if (!g) {
        g = {
          codeKey, nameKey, ccCode: '', ccName: '',
          precio: 0, estimulo: 0, retiros: 0, cargas: 0, provMes: 0, provCcss: 0, fal: 0,
          // Lo mismo que las categorías, pero abierto concepto por concepto:
          // es lo que hace que la diferencia de un centro de costo se pueda
          // descomponer en la ficha ("de dónde salen los $X de CARGAS SS"). No
          // es otra cuenta — es la MISMA suma, guardada antes de acumularse en
          // la categoría. La clave lleva la categoría adelante porque un mismo
          // código puede estar configurado en dos categorías distintas.
          byCode: {},
          // Las categorías con algún importe que no se puede leer: su suma es un parcial y no se compara.
          sinLeer: new Set(), codigosSinLeer: new Set(),
        };
        tabGroups.set(mapKey, g);
      }
      if (nameKey && !g.nameKey) g.nameKey = nameKey;
      if (rawCode && !g.ccCode) g.ccCode = rawCode;
      if (rawName && !g.ccName) g.ccName = rawName;

      for (const { key: catKey } of COMPONENT_COLS) {
        for (const { col, sign, code } of (catCols[catKey] || [])) {
          const aporte = (toNum(row[col]) ?? 0) * sign;
          g[catKey] += aporte;
          const k = `${catKey}|${code}`;
          if (isUnreadableAmount(row[col])) {
            g.sinLeer.add(catKey);
            g.codigosSinLeer.add(k);
            ilegibles.push({ ref: `«${col}»${Number.isInteger(row.__rowNum__) ? ` fila ${row.__rowNum__ + 1}` : ''}`, value: norm(row[col]).slice(0, 30),
              ...(t.otra ? { file: 'el Tabulado de la otra empresa' } : {}) });
          }
          g.byCode[k] = (g.byCode[k] ?? 0) + aporte;
        }
      }
    }
    if (perdidas.filas > 0) {
      avisos.push(`${t.otra ? 'En el Tabulado de la otra empresa' : 'En el Tabulado'} hay ${cuantasFilas(perdidas.filas)} `
        + `de empleados sin centro de costo (ni código ni nombre), por ${fmt(perdidas.importe)} en lo que se compara: no `
        + 'se sumaron a ningún centro. Completá el centro de costo en el archivo, o revisá la columna elegida, y volvé a ejecutar.');
      sinCentro.filas   += perdidas.filas;
      sinCentro.importe += perdidas.importe;
    }
  }

  // COSTO TOTAL por grupo = suma de categorías
  for (const g of tabGroups.values()) {
    g.total = g.sinLeer.size ? null : COMPONENT_COLS.reduce((s, c) => s + g[c.key], 0);
    for (const cat of g.sinLeer) g[cat] = null;
    for (const k of g.codigosSinLeer) g.byCode[k] = null;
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
  const usados = new Set();   // grupos del Tabulado que tienen su centro en el reporte

  const centros = agruparRendPorCentro(rendRows, rm,
    (codeKey, nameKey) => (codeKey && tabByCode.get(codeKey)) || (nameKey && tabByName.get(nameKey)) || null);

  for (const { ccCode, ccName, tab, filas: delCentro } of centros) {
    const suma = campo => sumaDelCentro(delCentro, rm[campo]);
    const rPrecio   = suma('precioColumn');
    const rEstimulo = suma('estimuloColumn');
    const rRetiros  = suma('retirosColumn');
    const rCargas   = suma('cargasColumn');
    const rProvMes  = suma('provMesColumn');
    const rProvCcss = suma('provCcssColumn');
    const rFal      = suma('falColumn');
    const repSinLeer = COMPONENT_COLS.map(c => c.key)
      .filter(k => delCentro.some(f => isUnreadableAmount(f[rm[CAMPO_DEL_REPORTE[k].column]])));
    // Con un importe que no se puede leer, el COSTO TOTAL del centro no se conoce: la suma del resto es un parcial (D-184).
    const rTotal    = repSinLeer.length ? null : (rPrecio ?? 0) + (rEstimulo ?? 0) + (rRetiros ?? 0) + (rCargas ?? 0)
      + (rProvMes ?? 0) + (rProvCcss ?? 0) + (rFal ?? 0);

    if (tab) usados.add(tab);

    // El reporte trae retiros, el Tabulado no, y no está el de la otra empresa:
    // no es una diferencia de la liquidación, falta el archivo (D-036).
    // Vale igual para un centro de costo que sólo tiene gente de la otra empresa
    // y por eso no está en el Tabulado principal.
    const faltaOtroTab = !tabulados.some(t => t.otra) && !tab?.sinLeer.has('retiros')
      && Math.abs(rRetiros ?? 0) > CENTAVO && Math.abs(tab?.retiros ?? 0) <= CENTAVO;

    const fila = {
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
      dTotal:    diffOrNull(tab?.total, rTotal),
      faltaOtroTab,
      // El Tabulado abierto concepto por concepto, para la ficha del CC. Un CC
      // que no está en el Tabulado no tiene ninguno: `null`, no `{}`.
      tByCode:   tab ? tab.byCode : null,
      sinTabData: tab === null,
      ...(tab?.sinLeer.size ? { tabSinLeer: [...tab.sinLeer] } : {}),
      ...(repSinLeer.length ? { repSinLeer } : {}),
    };
    // Con una categoría sin comparar, el total tampoco se compara: la resta daría
    // el importe de esa columna como si fuera una diferencia (D-127).
    if (categoriasSinComparar(fila).length > 0) fila.dTotal = null;
    rows.push(fila);
  }

  // Los centros del Tabulado que no están en el Rendimiento: van al final, con el
  // lado del reporte vacío. Sólo los que tienen importe en lo que mira el control.
  for (const g of tabGroups.values()) {
    if (usados.has(g) || !(g.sinLeer.size || COMPONENT_COLS.some(c => hasDiff(g[c.key])))) continue;
    const fila = { ccCode: g.ccCode, ccName: g.ccName, sinTabData: false, soloEnTab: true, faltaOtroTab: false, tByCode: g.byCode,
      ...(g.sinLeer.size ? { tabSinLeer: [...g.sinLeer] } : {}) };
    for (const c of COLS) { fila[c.rKey] = null; fila[c.tKey] = g[c.key]; fila[c.dKey] = null; }
    rows.push(fila);
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  const summary = {
    total:       rows.length,
    sinTabData:  rows.filter(r => r.sinTabData).length,
    soloEnTab:   rows.filter(r => r.soloEnTab).length,
    difPrecio:   rows.filter(r => hasDiff(r.dPrecio)).length,
    difEstimulo: rows.filter(r => hasDiff(r.dEstimulo)).length,
    difRetiros:  rows.filter(r => hasDiff(r.dRetiros)).length,
    difCargas:   rows.filter(r => hasDiff(r.dCargas)).length,
    difProvMes:  rows.filter(r => hasDiff(r.dProvMes)).length,
    difProvCcss: rows.filter(r => hasDiff(r.dProvCcss)).length,
    difFal:      rows.filter(r => hasDiff(r.dFal)).length,
    difTotal:    rows.filter(r => hasDiff(r.dTotal)).length,
  };

  // Una categoría que el Tabulado trae y el reporte no (sin la columna, o con la
  // celda vacía): no hay contra qué compararla y se dice (D-126). Sin importe de
  // ningún lado (un mes anterior) no es aviso: es un dato que no existe en el
  // período (D-036). Se decide centro por centro: el total del Tabulado puede
  // compensarse entre dos.
  const sinOtroTab = rows.filter(r => r.faltaOtroTab).length;
  if (sinOtroTab > 0) {
    avisos.push(`En ${cuantosCentros(sinOtroTab)} el reporte trae RETIROS y no se cargó el Tabulado de la otra `
      + 'empresa, así que no se pudieron comparar. Cargalo en su casillero y volvé a ejecutar.');
  }
  if (ilegibles.length > 0) {
    avisos.push(`El Tabulado trae ${unreadableText(ilegibles)}: el centro de costo queda sin comparar en esa categoría `
      + 'y en el COSTO TOTAL. Corregí el archivo y volvé a subirlo.');
  }
  for (const c of COMPONENT_COLS) {
    const filas = rows.filter(r => !(r.faltaOtroTab && c.key === 'retiros') && !r.tabSinLeer?.includes(c.key)
      && categoriasSinComparar(r).includes(c));
    const n = filas.filter(r => Math.abs(r[c.tKey] ?? 0) > CENTAVO).length;
    if (n > 0) avisos.push(avisoCategoriaSinComparar({ cat: c, n, lado: 'el Tabulado', rend: rm }));
    if (filas.length > n) avisos.push(avisoRendIlegible(c, filas.length - n));
  }
  const notas = [];
  const repetidos = centros.filter(c => c.filas.length > 1).length;
  if (repetidos > 0) {
    notas.push(`${cuantosCentros(repetidos)} ${repetidos === 1 ? 'viene' : 'vienen'} en más de un renglón del Reporte de `
      + 'Rendimiento: se sumaron antes de comparar.');
  }
  const costoTotal = notaCostoTotal(rendRows, rm);
  if (costoTotal) notas.push(costoTotal);

  return {
    summary, rows, avisos, notas, sinCentro, period: mapping.period || '', meta: { conceptConfig, colByCode },
    // Cuántos Tabulados entraron de verdad (D-036).
    tabulados: tabulados.length,
    // El puente del Resumen: Total Rendimiento → Diferencia comparada → Total
    // Tabulado. Lo que está de un solo lado no se resta contra cero (D-086).
    bridge: bridgeDelRunRendVsTabu(rows),
  };
}

/**
 * El puente del Resumen (D-086). Los totales son los de cada archivo; lo que está
 * de un solo lado o no se pudo comparar se informa aparte, con su importe, y no
 * se resta contra cero. Del centro con una categoría sin comparar entra lo que sí se
 * comparó, igual que en la Δ acumulada, y aparte va sólo el importe de esa categoría (D-185).
 */
function bridgeDelRunRendVsTabu(rows) {
  if (rows.length === 0) return null;

  // Con un importe ilegible el total del centro no se conoce: entra lo que se pudo leer.
  const leido = (r, lado) => COMPONENT_COLS.reduce((s, c) => s + (r[c[lado]] ?? 0), 0);
  const totalRend = rows.reduce((s, r) => s + (r.rTotal ?? leido(r, 'rKey')), 0);
  const totalTab  = rows.reduce((s, r) => s + (r.tTotal ?? leido(r, 'tKey')), 0);
  // Con el centro de un solo lado todas las diferencias están vacías: suma cero.
  const comparadoDe = r => COMPONENT_COLS.reduce((s, c) => s + (r[c.dKey] ?? 0), 0);
  const sinCompararDe = r => (r.sinTabData ? r.rTotal ?? leido(r, 'rKey') : r.soloEnTab ? r.tTotal ?? leido(r, 'tKey')
    : categoriasSinComparar(r).reduce((s, c) => s + (r[c.rKey] ?? r[c.tKey] ?? 0), 0));
  const diffComparada = rows.reduce((s, r) => s + (r.dTotal ?? comparadoDe(r)), 0);
  const sinPar = rows.filter(r => r.dTotal === null);
  const motivos = [
    [sinPar.filter(r => r.sinTabData).length, 'sin datos en el Tabulado'],
    [sinPar.filter(r => r.soloEnTab).length, 'sólo en el Tabulado'],
    [sinPar.filter(r => !r.sinTabData && !r.soloEnTab).length, 'con categorías sin comparar'],
  ].filter(([n]) => n > 0);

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
    uncompared: motivos.length === 0 ? null : {
      label: `${motivos.map(([n, motivo], i) => `${i === 0 ? cuantosCentros(n) : n} ${motivo}`).join(' y ')}, por`,
      amount: sinPar.reduce((s, r) => s + sinCompararDe(r), 0),
    },
  };
}

// ── renderRendVsTabuResults ───────────────────────────────────────────────────

export function renderRendVsTabuResults(results, container) {
  const { rows } = results;

  if (rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  const totalsAll = {};
  for (const c of COLS) totalsAll[c.dKey] = rows.reduce((s, r) => s + (r[c.dKey] ?? 0), 0);
  const n = contarCentros(rows);
  const ccsWithDiff = n.cruce ? rows.filter(tieneDiferencia) : [];
  // "Sin diferencia" son los que se compararon enteros y cerraron: lo que quedó
  // sin comparar no se cuenta como aprobado.
  const okCount = rows.filter(r => CERRADO.has(estadoDeCentroDeCosto(r, n.cruce))).length;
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
      const notas  = results.notas || [];
      // Centros de costo cuyo COSTO TOTAL no se pudo comparar por falta de datos.
      const sinTotal = rows.filter(r => r.dTotal === null).length;
      const fueraDelTotal = sinTotal ? `, sin contar ${cuantosCentros(sinTotal)} que no se pudieron restar` : '';
      const incompleto = avisos.length > 0 || n.incompletos > 0;
      const unLado = [
        ...(n.soloRend.length ? [`${n.soloRend.length} ${n.soloRend.length === 1 ? 'falta' : 'faltan'} en el Tabulado`] : []),
        ...(n.soloTab.length ? [`${n.soloTab.length} ${n.soloTab.length === 1 ? 'falta' : 'faltan'} en el Rendimiento`] : []),
      ].join(' y ');
      if (!n.cruce) {
        renderVerdict(panel, { tone: 'warn', title: 'Sin controlar: no se comparó ningún centro de costo.', body: motivoSinComparar(n) });
      } else {
        renderVerdict(panel, {
          tone: ccsWithDiff.length === 0 && !incompleto ? 'ok' : 'warn',
          title: ccsWithDiff.length > 0
            ? `${ccsWithDiff.length} de ${rows.length} centros de costo tienen diferencia.`
            : incompleto
              ? 'Quedó algo sin comparar; en lo demás no hay diferencias.'
              : 'Rendimiento y Tabulado coinciden en todos los centros de costo.',
          body: ccsWithDiff.length === 0
            ? `${cuantosCentros(okCount)} verificado${okCount === 1 ? '' : 's'}, sin diferencias.`
            : (unLado ? `De esos, ${unLado}. ` : '')
              + `Diferencia total de <strong>${fmt(totalsAll.dTotal)}</strong> en COSTO TOTAL (Tab − Rend)${fueraDelTotal}. ${
                incompleto ? 'Además quedó algo sin comparar: mirá los avisos. ' : ''}El detalle completo está en la solapa «Planilla».`,
        });
      }

      renderTiles(panel, [
        { label: 'Centros de costo', value: rows.length,
          sub: [
            ...(sinTabCount > 0 ? [`${sinTabCount} sin datos en Tabulado`] : []),
            ...(n.soloTab.length > 0 ? [`${n.soloTab.length} sólo en el Tabulado`] : []),
          ].join(' · ') || 'todos en los dos archivos' },
        { label: 'Sin diferencia', value: okCount, tone: 'ok' },
        { label: 'Con diferencia', value: ccsWithDiff.length, tone: ccsWithDiff.length > 0 ? 'error' : 'ok' },
        { label: 'Dif. COSTO TOTAL', value: fmt(totalsAll.dTotal),
          sub: sinTotal ? `sin contar ${cuantosCentros(sinTotal)}` : undefined,
          tone: hasDiff(totalsAll.dTotal) ? 'error' : sinTotal ? 'warn' : 'ok' },
      ]);

      if (avisos.length + notas.length > 0) {
        renderChecks(panel, {
          heading: 'Chequeos',
          items: [
            ...avisos.map(a => ({ label: 'Aviso', ok: false, detail: a })),
            ...notas.map(a => ({ label: 'Nota', ok: true, detail: a })),
          ],
        });
      }

      if (ccsWithDiff.length > 0) {
        const top = [...ccsWithDiff].sort((a, b) => mayorDiferencia(b) - mayorDiferencia(a)).slice(0, 5);
        renderIssues(panel, {
          heading: `Casos para revisar · ${top.length} de ${ccsWithDiff.length}`,
          items: top.map(r => {
            if (faltaDeUnLado(r)) {
              return {
                sev: 'hi',
                who: r.ccName || `CC ${r.ccCode}`,
                sub: r.ccName && r.ccCode ? `CC ${r.ccCode}` : null,
                what: r.sinTabData ? 'Está en el Rendimiento y falta en el Tabulado.'
                  : 'Está en el Tabulado y falta en el Rendimiento.',
                why: `COSTO TOTAL del centro: ${fmt(r.sinTabData ? r.rTotal : r.tTotal)}.`,
              };
            }
            const diffCols = COMPONENT_COLS.filter(c => hasDiff(r[c.dKey]))
              .sort((a, b) => Math.abs(r[b.dKey]) - Math.abs(r[a.dKey]));
            const worst = diffCols[0];
            const rest = diffCols.length - 1;
            return {
              sev: diffCols.length > 1 ? 'hi' : 'lo',
              who: r.ccName || `CC ${r.ccCode}`,
              sub: r.ccName && r.ccCode ? `CC ${r.ccCode}` : null,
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

  const resumen = resumenStats({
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
  return conUnidadesDeUnSoloLado(resumen, {
    rows: results.rows.filter(faltaDeUnLado), key: ccKeyRvt, unitLabel: i => i.ccName || i.ccCode,
  });
}

/** Los estados de un centro que se comparó entero y cerró. */
const CERRADO = new Set(['centavo', 'margen']);

const SEVERIDAD_DE_ESTADO = { conDif: 'error', sinComparar: 'warn', margen: 'info', centavo: 'ok' };

/**
 * En qué estado cerró un centro de costo: gana el peor de sus SIETE categorías
 * componentes. COSTO TOTAL queda afuera porque es la suma de esas siete y
 * contaría dos veces la misma diferencia — el mismo criterio que usa
 * `summarizeRendVsTabu()` para el monto en juego.
 *
 * Es `estadoDeFila()` de `tableTools.js`, la misma que usa la Planilla de este
 * control: la ficha y la fila del mismo centro de costo no pueden caer en chips
 * distintos. El que está en un solo archivo, con importe, es una diferencia
 * (salvo que no se haya comparado ninguno: `cruce` en `false`).
 */
function estadoDeCentroDeCosto(r, cruce = true) {
  return cruce && faltaDeUnLado(r) ? 'conDif' : estadoDeFila(diferenciasDeFila(r));
}

/**
 * Las categorías que tienen importe de un lado y no se pudieron comparar: falta
 * la columna, la celda o el Tabulado de la otra empresa, o hay un importe que no se puede leer.
 */
function categoriasSinComparar(r) {
  if (r.sinTabData || r.soloEnTab) return [];
  return COMPONENT_COLS.filter(c => r[c.dKey] == null
    && (r.tabSinLeer?.includes(c.key) || r.repSinLeer?.includes(c.key) || Math.abs(r[c.rKey] ?? 0) > CENTAVO || Math.abs(r[c.tKey] ?? 0) > CENTAVO));
}

/**
 * Las diferencias que deciden el estado de un centro de costo. Una categoría sin
 * importe de ningún lado (una corrida o un mes sin el dato) queda afuera: si no,
 * todos los centros de costo saldrían «Sin comparar».
 */
function diferenciasDeFila(r) {
  const sinComparar = categoriasSinComparar(r);
  return COMPONENT_COLS
    .filter(c => r[c.dKey] != null || sinComparar.includes(c))
    .map(c => r[c.dKey]);
}

/** La mayor de las siete diferencias, en valor absoluto; la del que falta de un lado, todo su importe. */
function mayorDiferencia(r) {
  if (faltaDeUnLado(r)) return Math.abs(totalDeUnLado(r));
  return COMPONENT_COLS.reduce((m, c) => Math.max(m, Math.abs(r[c.dKey] ?? 0)), 0);
}

/** '1003-SUELDO' → 'SUELDO'. El código va aparte, entre paréntesis. */
function nombreDeConcepto(header, code) {
  const s = String(header ?? '').trim();
  const sinCodigo = s.replace(/^\d+[-_]\s*/, '');
  return sinCodigo || `Concepto ${code}`;
}

const MARCA_SIN_TAB  = 'Falta en el Tabulado';
const MARCA_SOLO_TAB = 'Falta en el Rendimiento';

/** Las fichas del control, una por centro de costo, en el orden del Rendimiento. */
export function buildFichasRendVsTabu(results) {
  const rows = results.rows || [];
  const cruce = huboCruce(rows);
  return rows.map(r => fichaDeCentroDeCosto(r, results, cruce));
}

function fichaDeCentroDeCosto(r, results, cruce) {
  const estado = estadoDeCentroDeCosto(r, cruce);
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
      ? { text: 'Sin datos en el Tabulado', tone: faltaDeUnLado(r) ? 'error' : 'warn' }
      : r.soloEnTab ? { text: 'Falta en el Rendimiento', tone: 'error' }
      : peor ? { text: `Diferencia en ${peor.label}`, tone: 'error' } : undefined,
    context: [
      r.sinTabData
        ? 'El centro de costo no aparece en el Tabulado'
        : r.soloEnTab ? 'El centro de costo no aparece en el Reporte de Rendimiento'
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
    marks: faltaDeUnLado(r) ? [{ text: r.sinTabData ? MARCA_SIN_TAB : MARCA_SOLO_TAB, tone: 'info' }]
      : conDif.map(c => ({ text: c.label, tone: 'info' })),
    // El que falta de un lado muestra `—`: va después de las diferencias medidas, no por un importe que no se ve.
    ordenMonto: faltaDeUnLado(r) ? 0 : mayorDiferencia(r),
    amountLabel: 'Diferencia COSTO TOTAL',
    amount: r.dTotal,
    amountTone: fuera ? 'error' : r.sinTabData || r.soloEnTab ? 'warn' : undefined,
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
      if (valor === null && r.tabSinLeer?.includes(c.key) && `${c.key}|${e.code}` in r.tByCode) {
        rows.push({ label: `${nombreDeConcepto(header, e.code)} · hay un importe que no se puede leer`, code: e.code, value: null });
        continue;
      }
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
  if (r.soloEnTab) {
    return {
      tone: 'error',
      title: 'El centro de costo no está en el Reporte de Rendimiento',
      text: `El Tabulado liquidó ${r.tTotal === null ? 'importes' : fmt(r.tTotal)} en este centro de costo y el reporte no lo trae. Fijate si `
        + 'falta en el reporte o si figura ahí con otro código y otro nombre.',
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
        : r.tabSinLeer ? `El Tabulado trae un importe de ${nombres} que no se puede leer. Corregilo en el archivo y volvé a subirlo.`
        : `Falta el importe de ${nombres} en uno de los dos lados. Revisá en el Paso 2 que la columna esté `
          + 'elegida y que el reporte la tenga.',
    };
  }
  const mayor = mayorDiferencia(r);
  if (mayor > CENTAVO) {
    return {
      tone: 'info',
      title: `Cierra dentro del margen: la mayor diferencia es ${fmt(mayor)}`,
      text: 'Está abajo de la tolerancia que configuraste para este cliente, así que no cuenta como '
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
    marcas: [
      ...COMPONENT_COLS.map(c => ({
        value: c.key,
        label: `Diferencia en ${c.label}`,
        match: f => f.marks.some(m => m.text === c.label),
      })),
      ...[MARCA_SIN_TAB, MARCA_SOLO_TAB].map(t => ({
        value: t, label: t, match: f => f.marks.some(m => m.text === t),
      })),
    ],
    ordenes: [
      { value: 'dif',    label: 'Mayor diferencia',
        compare: (a, b) => (b.estado === 'conDif') - (a.estado === 'conDif') || b.ordenMonto - a.ordenMonto },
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
  const cruce = huboCruce(rows);

  const columns = [
    { key: 'ccCode', label: 'CC',              band: 'Identificación' },
    { key: 'ccName', label: 'Centro de Costo', band: 'Identificación',
      cell: r => esc(r.ccName) + (faltaDeUnLado(r)
        ? ` <span class="badge badge--warning">${esc(r.sinTabData ? MARCA_SIN_TAB : MARCA_SOLO_TAB)}</span>` : '') },
    ...cols.flatMap(c => [
      { key: c.rKey, label: 'Rend', sub: 'del Reporte de Rendimiento', band: c.label, num: true },
      { key: c.tKey, label: 'Tab',
        sub: c.key === 'total' ? 'la suma de las siete categorías' : 'la suma de sus conceptos en el Tabulado',
        band: c.label, num: true },
      { key: c.dKey, label: 'CTRL', sub: 'Tab − Rend', band: c.label, diff: true, close: true,
        absentLabel: 'sin comparar',
        // La resta de los totales, no la suma de la columna: un CC que está en un
        // solo archivo suma de un lado y de ninguno del otro.
        total: (filas) => totalDeControl(filas, c.tKey, c.rKey, c.dKey) },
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
    estadoDe: r => estadoDeCentroDeCosto(r, cruce),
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

  const totalRow = { ccCode: 'TOTAL GENERAL', ccName: '' };
  for (const c of COLS) {
    totalRow[c.rKey] = sumColumn(rows, c.rKey);
    totalRow[c.tKey] = sumColumn(rows, c.tKey);
    totalRow[c.dKey] = totalDeControl(rows, c.tKey, c.rKey, c.dKey);
  }

  writeGroupedContractSheet(wb, EXPORT_CONTRACTS.rend_vs_tabu, rows, {
    tolerance: toleranceOfResults(results),   // el monto de la corrida, no $ 0,01: el rojo del Excel es el de la pantalla
    totalRow,
    dimIf: r => r.sinTabData || r.soloEnTab,
  });

  await downloadWorkbook(wb, `RendVsTabulado_${periodSuffix(results.period)}.xlsx`, { control: 'Rendimiento vs Tabulado', period: results.period });
}
