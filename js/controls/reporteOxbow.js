// reporteOxbow.js — Reporte Oxbow — Controlar (COPETRO)
//
// Copetro le manda todos los meses a Oxbow un CSV con la nómina abierta por
// legajo, concepto y período (el layout de 20 columnas de
// js/parsers/reporteOxbowParser.js). Antes de subirlo al portal, el analista lo
// controla contra la preliquidación completa del mes. Hasta este control lo
// hacía con un HTML suelto, el "Validador Reporte Oxbow" (versión del
// 08/10/2026): este módulo es esa misma lógica, chequeo por chequeo y con los
// mismos textos, más la regla del ART fijo.
//
// ── Qué controla ─────────────────────────────────────────────────────────────
// 1. **El cierre por grupo contra la preli.** La columna Party define el grupo:
//      Employer-Employee-Payment                         → Haberes
//      Employee-Other-Deduction, Employee-Employer-Deduction → Retenciones
//      Employer-Other-Payment                            → Contribuciones
//    y cada grupo se compara (reporte − preli) contra el total de la preli del
//    Paso 2: el analista sube el PDF de la preli y los totales salen de ahí
//    (js/parsers/preliPdfParser.js); si el PDF no se puede leer, los tipea. El
//    resultado dice de dónde salieron. Se mira grupo por grupo y no sólo el total: un importe
//    negativo del lado equivocado compensa y el total cierra igual.
//    «Fiscal Credit» y «OSDE Plan Difference» se apartan antes de comparar: van
//    en el reporte pero el «Total Contribuciones» de la preli no los incluye.
// 2. **El ART fijo.** Meta4 no suma el ART fijo de la nómina mensual (concepto
//    6050) al «Total Contribuciones» de la preli, y el reporte sí lo lleva. Si la
//    diferencia de Contribuciones coincide AL CENTAVO con el ART fijo de uno o
//    más períodos completos, el grupo queda "Explicada: ART fijo" — amarillo, no
//    rojo. Si sobra o falta un peso, es una diferencia como cualquier otra.
// 3. **El formato del archivo**: los chequeos del validador (20 columnas, UTF-8,
//    fechas, períodos, columna A, Debit = Credit, conceptos, ceros, columnas
//    vacías…), cada uno con su severidad: error, advertencia o informativo.
//
// ── La tolerancia ────────────────────────────────────────────────────────────
// Un grupo cierra con hasta `OXBOW_TOLERANCE` ($ 1,00) de diferencia, la misma
// que usaba el validador. Es estructural —el reporte suma miles de filas con
// sus redondeos contra un total de la preli— y no una preferencia del analista,
// así que va con nombre y declarada en el registry (`ownTolerance`). No se usa
// `isDiff()` sin tolerancia explícita porque leería el monto "de la corrida",
// que fuera del wizard (tests, una pantalla que re-renderiza) puede ser otro: acá
// el número es siempre el mismo y se pasa explícito.
//
// ── El semáforo ──────────────────────────────────────────────────────────────
// La unidad son los tres grupos del cierre (`unit: 'grupo'`). Rojo si algún
// grupo no cierra sin explicación o hay un error de formato; amarillo si cierra
// con la diferencia del ART fijo explicada o hay advertencias; verde si todo
// cierra y no hay advertencias. Lo fija `semaforoFloor` (D-107): con 3 grupos,
// el porcentaje solo no alcanza para decirlo.

import { importeCsvOxbow, OXBOW_COLS } from '../parsers/reporteOxbowParser.js';
import { MES_NOMBRE } from '../parsers/preliPdfParser.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { resumenStats, RESUMEN_BLOCKS } from './resumenStats.js';
import {
  renderResumenDetalle, renderVerdict, renderTiles, renderIssues, renderChecks, fmtSigned,
} from '../ui/resultBlocks.js';
import { createResultsToolbar, wireTableTools } from '../ui/tableTools.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { periodSuffix } from '../utils/dates.js';

// ── Constantes ───────────────────────────────────────────────────────────────

/** Hasta cuánto de diferencia un grupo cierra contra la preli (la del validador). */
export const OXBOW_TOLERANCE = 1.00;

/** La diferencia y el ART fijo pueden apartarse hasta $ 1,00: la misma tolerancia de cada grupo (Willy, 11/12/2026). */
const ART_CENTAVO_EPS = OXBOW_TOLERANCE;

/** Un total del Paso 2 sigue siendo "del PDF" si da lo mismo que lo leído, al centavo. */
const MISMO_CENTAVO_PDF = 0.005;

/** Debit y Credit tienen que ser iguales en cada fila (al centavo). */
const DEBIT_CREDIT_EPS = 0.005;

/**
 * Cuántas veces tiene que repetirse un importe en las filas de ART para tomarlo
 * como el ART fijo. Con menos, "el que más se repite" puede ser casualidad: dos
 * legajos con el mismo ajuste no hacen un importe fijo.
 */
export const ART_MIN_REPETICIONES = 10;

/**
 * Hasta cuántos períodos se prueban todas las combinaciones (2^n). Un reporte
 * trae entre 4 y 8; con más, la búsqueda no se hace y se dice.
 */
const ART_MAX_PERIODOS = 16;

/** Cuántas filas de ejemplo lleva cada hallazgo (como el validador). */
const MAX_FILAS_EJEMPLO = 40;

const TITULO_PUNTO_Y_COMA = 'El archivo viene separado por punto y coma';

/** Las columnas de importe y cómo los espera Oxbow: punto decimal y sin separador de miles. */
const COLS_IMPORTE = ['Debit Amount', 'Credit Amount', 'MONTHLY GROSS', 'YTD GROSS'];
const IMPORTE_OXBOW = /^[-+]?\d+(\.\d+)?$/;

/** Un período con menos filas que esto suele ser una paga suelta sin agrupar. */
const FILAS_PERIODO_CHICO = 5;

export const ART_DESCRIPCION = 'Contributions ART Taxable Adjustment';
export const PARTY_CONTRIBUCIONES = 'Employer-Other-Payment';

/** Los grupos del cierre, en el orden en que se muestran. */
export const GRUPOS_OXBOW = [
  { id: 'haberes', label: 'Haberes', totalLabel: 'Total haberes' },
  { id: 'retenciones', label: 'Retenciones / descuentos', totalLabel: 'Total retenciones / descuentos' },
  { id: 'contribuciones', label: 'Contribuciones', totalLabel: 'Total contribuciones' },
];

/** Party → grupo. Un Party que no está acá es un error: esas filas no entran en ningún grupo. */
export const PARTY_GRUPO = {
  'Employer-Employee-Payment': 'haberes',
  'Employee-Other-Deduction': 'retenciones',
  'Employee-Employer-Deduction': 'retenciones',
  'Employer-Other-Payment': 'contribuciones',
};

/**
 * Conceptos que el reporte lleva como contribución pero que el «Total
 * Contribuciones» de la preli deja afuera: 7115 (diferencia de plan de
 * prepaga) y 6170 (crédito fiscal de IVA). Se apartan antes de comparar.
 */
export const FUERA_DE_PRELI = ['OSDE Plan Difference', 'Fiscal Credit'];

const SEV_LABEL = { error: 'Error', warn: 'Advertencia', info: 'Informativo' };
const SEV_ORDEN = { error: 0, warn: 1, info: 2 };
const ESTADO_LABEL = { cierra: 'Cierra', explicada: 'Explicada: ART fijo', no_cierra: 'No cierra' };

// ── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (n) => (n === null || n === undefined || !Number.isFinite(n)
  ? '—'
  : n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

// Al centavo antes del signo: el resto de una suma de decimales salía como «+0,00» o «-0,00».
const signed = (n) => fmtSigned(Number.isFinite(n) ? Math.round(n * 100) / 100 || 0 : n, { eps: 0 });

const txt = (f, col) => String(f[col] ?? '').trim();
const num = (v) => importeCsvOxbow(v) ?? 0;
const plural = (n, uno, varios) => (n === 1 ? uno : varios);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Lo que tipea el analista ("601.742.853,75" o "601742853.75") → número, o
 * `null` si está vacío o no es un importe. Es la regla del validador, con un
 * arreglo: "601.742.853" (sólo puntos de miles, sin decimales) el validador lo
 * leía como 601,742; acá, con más de un punto, los puntos son de miles. Con un
 * solo punto sigue siendo el decimal ("601742853.75"), como en el validador.
 *
 * @param {string|number|null|undefined} v
 * @returns {number|null}
 */
export function parseImportePreli(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/\s/g, '').replace(/^\$/, '');
  if (s === '') return null;
  const coma = s.lastIndexOf(',');
  const punto = s.lastIndexOf('.');
  if (coma > -1 && coma > punto) s = s.replace(/\./g, '').replace(',', '.');      // 601.742.853,75
  else if (coma > -1 && punto > -1) s = s.replace(/,/g, '');                      // 601,742,853.75
  else if (coma > -1) s = (s.match(/,/g).length === 1) ? s.replace(',', '.') : s.replace(/,/g, '');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');          // 601.742.853
  if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/** Los tres totales del Paso 2, ya leídos (cada uno número o `null`). */
export function totalesPreliDe(raw) {
  const r = raw || {};
  return {
    haberes: parseImportePreli(r.haberes),
    retenciones: parseImportePreli(r.retenciones),
    contribuciones: parseImportePreli(r.contribuciones),
  };
}

/**
 * De dónde salieron los totales del Paso 2: del PDF de la preli o tipeados.
 *
 * El panel guarda en `raw.origen` lo que leyó del PDF, con los tres importes
 * (`valores`). Se vuelve a comparar contra lo que hay en los campos: si no
 * coinciden al centavo, alguien los cambió a mano y el origen es "tipeado"
 * (con el nombre del PDF del que se partió, para que quede a la vista).
 *
 * @returns {{tipo: 'pdf', archivo: string, periodo: object|null, pagina: number|null,
 *            paginas: number|null, netos: number|null}
 *         | {tipo: 'tipeado', editadoDesde: string|null}}
 */
export function origenTotalesDe(raw) {
  const o = raw?.origen;
  if (o?.tipo === 'pdf') {
    const t = totalesPreliDe(raw);
    const coincide = GRUPOS_OXBOW.every(g => t[g.id] !== null && Number.isFinite(o.valores?.[g.id])
      && Math.abs(t[g.id] - o.valores[g.id]) < MISMO_CENTAVO_PDF);
    if (coincide) {
      return { tipo: 'pdf', archivo: o.archivo || 'el PDF', periodo: o.periodo || null,
        pagina: o.pagina ?? null, paginas: o.paginas ?? null, netos: o.netos ?? null };
    }
    return { tipo: 'tipeado', editadoDesde: o.archivo || null };
  }
  return { tipo: 'tipeado', editadoDesde: o?.editadoDesde || null };
}

/** Lo que viaja a run(): los tres totales leídos y de dónde salieron. */
export function mappingTotalesPreli(raw) {
  return { ...totalesPreliDe(raw), origen: origenTotalesDe(raw) };
}

/** "del PDF «X» (Septiembre 2026, página 129)" / "tipeados" — para el Resumen y el export. */
export function describirOrigen(origen) {
  if (origen?.tipo === 'pdf') {
    const det = [origen.periodo?.texto, origen.pagina ? `página ${origen.pagina}` : null].filter(Boolean);
    return `del PDF «${origen.archivo}»${det.length ? ` (${det.join(', ')})` : ''}`;
  }
  if (origen?.editadoDesde) return `tipeados (se corrigieron a mano después de leer «${origen.editadoDesde}»)`;
  return 'tipeados';
}

/**
 * Lo que frena el Paso 2: los totales de la preli que faltan o que no se
 * pueden leer. Es lo mismo que mira el panel para pintar el campo en rojo.
 */
export function motivosReporteOxbow(raw) {
  const t = totalesPreliDe(raw);
  const faltan = GRUPOS_OXBOW.filter(g => t[g.id] === null);
  if (faltan.length === 0) return [];
  return [{
    kind: 'dato',
    label: faltan.length === 1
      ? `Falta el ${faltan[0].totalLabel.toLowerCase()} de la preli`
      : `Faltan ${faltan.length} totales de la preli`,
    detail: `Reporte Oxbow: ${faltan.map(g => g.totalLabel).join(', ')}`,
    count: faltan.length,
  }];
}

// Excel guarda las fechas como un número de días desde el 30/12/1899.
function serialAFecha(n) {
  const d = new Date((n - 25569) * 86400000);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
}
const isoADMY = (iso) => { const p = iso.split('-'); return `${p[2]}/${p[1]}/${p[0]}`; };

/**
 * Desarma la columna C ("2026-09-01 P09Argentina Plant Monthly" o
 * "01/09/2026 P09Argentina Plant Monthly") en la fecha con la que abre, el
 * número de período y el tipo de nómina. Acepta los dos formatos de fecha
 * porque Meta4 cambió de uno a otro en septiembre de 2026. Si no lo reconoce
 * devuelve `null`, y quien lo use lo tiene que avisar, nunca saltear.
 */
export function leerPeriodo(c) {
  const s = String(c ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})\s*P(\d{2})(.+)$/);
  if (m) return { iso: `${m[1]}-${m[2]}-${m[3]}`, p: parseInt(m[4], 10), nomina: m[5].trim(), formato: 'aaaa-mm-dd' };
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})\s*P(\d{2})(.+)$/);
  if (m) return { iso: `${m[3]}-${m[2]}-${m[1]}`, p: parseInt(m[4], 10), nomina: m[5].trim(), formato: 'dd/mm/aaaa' };
  return null;
}

/** '2026-09' → 'Septiembre 2026' (si no tiene esa forma, tal cual). */
function periodoLegible(period) {
  const m = String(period ?? '').match(/^(\d{4})-(\d{2})$/);
  return m ? `${MES_NOMBRE[Number(m[2])] || m[2]} ${m[1]}` : String(period ?? '');
}

/** Cuántos meses hay entre dos fechas ISO (sólo mira año y mes). */
function mesesEntre(a, b) {
  return (parseInt(b.slice(0, 4), 10) - parseInt(a.slice(0, 4), 10)) * 12
    + (parseInt(b.slice(5, 7), 10) - parseInt(a.slice(5, 7), 10));
}

// ── El ART fijo ──────────────────────────────────────────────────────────────

/**
 * Reconoce el ART fijo: el importe que más se repite en las filas de
 * Contribuciones con descripción «Contributions ART Taxable Adjustment», si se
 * repite al menos `ART_MIN_REPETICIONES` veces y no empata con otro. Lo suma
 * por período (columna «Payroll Pay Period»), en centavos para no arrastrar
 * redondeos.
 */
export function detectarArtFijo(rows) {
  const filasArt = rows.filter(f => txt(f, 'Party') === PARTY_CONTRIBUCIONES
    && txt(f, 'Pay Element Description') === ART_DESCRIPCION);
  const frec = new Map();
  for (const f of filasArt) {
    const v = importeCsvOxbow(f['Debit Amount']);
    if (v === null || v === 0) continue;
    const c = Math.round(v * 100);
    frec.set(c, (frec.get(c) || 0) + 1);
  }
  const base = { filasArt: filasArt.length };
  if (frec.size === 0) {
    return { ...base, identificado: false,
      motivo: filasArt.length
        ? `Las ${filasArt.length} filas «${ART_DESCRIPCION}» no traen importe.`
        : `El reporte no trae filas «${ART_DESCRIPCION}» en Contribuciones.` };
  }
  const orden = [...frec.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const [topCents, topN] = orden[0];
  if (topN < ART_MIN_REPETICIONES) {
    return { ...base, identificado: false,
      motivo: `El importe que más se repite en las filas «${ART_DESCRIPCION}» (${fmt(topCents / 100)}) aparece en `
        + `${topN} ${plural(topN, 'fila', 'filas')}: hacen falta al menos ${ART_MIN_REPETICIONES} para tomarlo como un importe fijo.` };
  }
  if (orden[1] && orden[1][1] === topN) {
    return { ...base, identificado: false,
      motivo: `Dos importes se repiten la misma cantidad de veces (${fmt(topCents / 100)} y ${fmt(orden[1][0] / 100)}, `
        + `${topN} filas cada uno): no hay un importe fijo claro.` };
  }
  const porPeriodo = new Map();
  for (const f of filasArt) {
    const v = importeCsvOxbow(f['Debit Amount']);
    if (v === null || Math.round(v * 100) !== topCents) continue;
    const p = txt(f, 'Payroll Pay Period');
    const cur = porPeriodo.get(p) || { periodo: p, filas: 0, cents: 0 };
    cur.filas++;
    cur.cents += topCents;
    porPeriodo.set(p, cur);
  }
  return {
    ...base,
    identificado: true,
    importe: topCents / 100,
    filas: topN,
    porPeriodo: [...porPeriodo.values()].map(p => ({ periodo: p.periodo, filas: p.filas, total: p.cents / 100 })),
  };
}

/**
 * ¿La diferencia coincide (con hasta $ 1,00 de margen) con el ART fijo de uno o más períodos
 * completos? Prueba todas las combinaciones de períodos (son pocos). Si hay más
 * de una que da, se queda con la de menos períodos y dice cuántas otras había.
 *
 * @returns {{ periodos: string[], filas: number, total: number, importe: number, alternativas: number }|null}
 */
export function explicarConArtFijo(diferencia, art) {
  if (!art?.identificado || !Number.isFinite(diferencia)) return null;
  const ps = art.porPeriodo;
  if (ps.length === 0 || ps.length > ART_MAX_PERIODOS) return null;
  const centsDe = ps.map(p => Math.round(p.total * 100));
  const coinciden = [];
  for (let mask = 1; mask < (1 << ps.length); mask++) {
    let cents = 0;
    let n = 0;
    for (let i = 0; i < ps.length; i++) if (mask & (1 << i)) { cents += centsDe[i]; n++; }
    if (Math.abs(diferencia - cents / 100) <= ART_CENTAVO_EPS) coinciden.push({ mask, n, cents });
  }
  if (coinciden.length === 0) return null;
  coinciden.sort((a, b) => a.n - b.n || a.mask - b.mask);
  const elegida = coinciden[0];
  const elegidos = ps.filter((_, i) => elegida.mask & (1 << i));
  return {
    periodos: elegidos.map(p => p.periodo),
    filas: elegidos.reduce((s, p) => s + p.filas, 0),
    total: elegida.cents / 100,
    importe: art.importe,
    alternativas: coinciden.length - 1,
  };
}

// ── run() ────────────────────────────────────────────────────────────────────

/**
 * @param {object[]} rows      las filas del CSV (parseReporteOxbow)
 * @param {object[]} _tabRows  no se usa: este control no lleva Tabulado
 * @param {object}   mapping   `oxbowTotales` (los tres totales de la preli, ya
 *                             leídos), `oxbowMeta` (la metadata del parser),
 *                             `oxbowFileName`, `period`, `legajoKeyMode`
 */
export function runReporteOxbow(rows, _tabRows, mapping = {}) {
  const t = mapping.oxbowTotales || {};
  const preli = {
    haberes: parseImportePreli(t.haberes),
    retenciones: parseImportePreli(t.retenciones),
    contribuciones: parseImportePreli(t.contribuciones),
  };
  const faltanTotales = GRUPOS_OXBOW.filter(g => preli[g.id] === null);
  if (faltanTotales.length) {
    return { error: `Faltan los totales de la preliquidación: ${faltanTotales.map(g => g.totalLabel).join(', ')}. `
      + 'Subí el PDF de la preli en el Paso 2, o tipealos tal como salen al pie.' };
  }
  const filas = Array.isArray(rows) ? rows : [];
  if (filas.length === 0) return { error: 'El reporte Oxbow no trae filas de datos.' };

  const meta = mapping.oxbowMeta || {};
  const head = Array.isArray(meta.headers) && meta.headers.length
    ? meta.headers
    : Object.keys(filas[0]).filter(k => k !== '_fila');
  if (!head.includes('Debit Amount') || !head.includes('Party')) {
    return { error: 'Sin las columnas «Debit Amount» y «Party» no se puede controlar el reporte. '
      + `El archivo trae: ${head.slice(0, 6).join(', ')}${head.length > 6 ? '…' : ''}.` };
  }
  const tiene = (c) => head.includes(c);
  const filaN = (f, i) => f._fila ?? i + 2;
  const legajoKey = makeLegajoKey(mapping.legajoKeyMode);

  const hallazgos = [];
  const add = (sev, area, titulo, detalle, n, cols = null, datos = null) => {
    hallazgos.push({ sev, area, titulo, detalle, n, cols, datos });
  };

  // ── De dónde salieron los totales de la preli ──
  // Del PDF se sabe el período: si no es el de la corrida, o es una quincena,
  // se avisa en amarillo. No frena: puede ser el período de la corrida el que
  // está mal elegido, y eso lo decide el analista.
  const origen = t.origen?.tipo === 'pdf' ? t.origen : { tipo: 'tipeado', editadoDesde: t.origen?.editadoDesde || null };
  if (origen.tipo === 'pdf') {
    const per = origen.periodo;
    if (!per?.iso) {
      add('warn', 'Preli', 'No se pudo leer el período del PDF de la preli',
        `El PDF «${origen.archivo}» no trae un «Mes y Año de Liquidación» legible. Fijate que sea la preli del mes que `
        + 'estás controlando.', 1);
    } else if (mapping.period && per.iso !== mapping.period) {
      add('warn', 'Preli', 'La preli es de otro mes que la corrida',
        `El PDF «${origen.archivo}» es de ${per.texto} y la corrida es de ${periodoLegible(mapping.period)}. `
        + 'Si la preli es la correcta, corregí el período de la corrida; si no, subí la del mes.', 1);
    }
    if (per?.quincena) {
      add('warn', 'Preli', 'La preli es de una quincena',
        `El PDF «${origen.archivo}» dice «${per.texto}»: es una quincena y no la nómina del mes completo. El reporte `
        + 'Oxbow se cierra contra la preli completa del mes.', 1);
    }
  }

  // ── Formato del archivo ──
  const columnCount = meta.columnCount ?? head.length;
  if (columnCount !== 20) {
    add('error', 'Formato', 'El archivo no tiene 20 columnas',
      `El layout de Oxbow define 20 columnas y este archivo tiene ${columnCount}. `
      + (columnCount === 21 && head[20] === ''
        ? 'Sobra una columna vacía al final: es la coma de más de la fórmula del Excel intermedio.'
        : 'Revisá el armado del archivo.'), 1);
  }
  const faltantes = Array.isArray(meta.faltantes) ? meta.faltantes : [];
  if (faltantes.length) {
    add('error', 'Formato', 'Faltan columnas del layout', `No se encontraron: ${faltantes.join(', ')}.`, 1);
  }
  // Con las 20 columnas pero en otro orden, un dato puede llegarle a Oxbow en el lugar de otro.
  const enOrden = head.filter(h => OXBOW_COLS.includes(h));
  const cambiadas = faltantes.length || enOrden.length !== OXBOW_COLS.length ? []
    : OXBOW_COLS.map((c, i) => [i + 1, c, enOrden[i]]).filter(([, esperada, vino]) => esperada !== vino);
  if (cambiadas.length) {
    add('error', 'Formato', 'Las columnas no están en el orden del layout',
      'Están las 20 columnas de Oxbow, pero algunas cambiaron de lugar. Volvé a ponerlas en el orden de siempre antes de subirlo.',
      filas.length, ['Lugar', 'Debería estar', 'Está'], cambiadas);
  }
  if (meta.separator === ';') {
    add('warn', 'Formato', TITULO_PUNTO_Y_COMA,
      'Suele pasar al abrir y guardar el CSV con un Excel en castellano. El control lo lee igual, pero el archivo de Oxbow '
      + 'va separado por comas: confirmá con ellos que el portal lo acepta, o volvé a generarlo.', filas.length);
  }
  if (meta.envuelto) {
    add('info', 'Formato', 'El archivo trae cada fila entre comillas',
      'Cada línea viene metida entre comillas como si fuera un solo dato. Es como sale el CSV crudo de Meta4. '
      + 'La herramienta lo desarmó sola para poder leerlo, pero conviene revisar que Oxbow lo acepte así.', filas.length);
  }
  if (meta.encoding && meta.encoding !== 'UTF-8') {
    add('error', 'Formato', 'El archivo no está en UTF-8',
      'Se leyó como ANSI (Windows-1252). Los nombres con tilde o eñe le llegan rotos a Oxbow. '
      + 'Al guardar, elegí «CSV UTF-8 (delimitado por comas)».', filas.length);
  }
  const rotos = filas.map((f, i) => ({ i: filaN(f, i), v: String(f['EE NAME'] ?? '') })).filter(o => /�/.test(o.v));
  if (rotos.length) {
    add('error', 'Formato', 'Nombres con caracteres rotos',
      'Hay nombres donde la tilde o la eñe quedó como un carácter ilegible. Es el mismo problema de codificación.',
      rotos.length, ['Fila', 'Nombre'], rotos.slice(0, MAX_FILAS_EJEMPLO).map(o => [o.i, o.v]));
  }

  // ── Fechas ──
  // Se separa el formato de la coherencia: una fecha en aaaa-mm-dd es legible
  // igual, y un número de Excel también, así que se comparan contra el período lo
  // mismo. Si no, un cambio de formato taparía las fechas que no coinciden.
  const seriales = []; const desalineadas = []; const ilegibles = []; const periodoIlegible = [];
  let fechaIso = 0;
  const formatoC = {};
  filas.forEach((f, i) => {
    const d = txt(f, 'Pay Date GO_IG');
    const c = txt(f, 'Payroll Pay Period');
    const per = leerPeriodo(c);
    if (per) formatoC[per.formato] = (formatoC[per.formato] || 0) + 1;
    else periodoIlegible.push([filaN(f, i), c || '(vacío)']);
    const esperado = per ? per.iso : null;
    let iso = null;
    let fecha = d;
    if (/^\d{5}(\.\d+)?$/.test(d)) {
      fecha = serialAFecha(parseFloat(d)) || '?';
      seriales.push([filaN(f, i), d, fecha, c]);
    }
    const m1 = fecha.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const m2 = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m1) iso = `${m1[3]}-${m1[2]}-${m1[1]}`;
    else if (m2) { iso = d; fechaIso++; }
    else { ilegibles.push([filaN(f, i), d || '(vacío)', c]); return; }
    if (esperado && iso !== esperado) desalineadas.push([filaN(f, i), c, fecha, isoADMY(esperado)]);
  });
  if (seriales.length) {
    add('error', 'Fechas', 'Las fechas salieron como número de Excel',
      'La columna «Pay Date GO_IG» tiene números de serie en lugar de fechas. Pasa cuando el Excel intermedio concatena '
      + 'una celda con formato fecha. Se corrige usando TEXTO(D2;"dd/mm/aaaa") en la fórmula.',
      seriales.length, ['Fila', 'Valor actual', 'Qué fecha es', 'Período (columna C)'], seriales.slice(0, MAX_FILAS_EJEMPLO));
  }
  if (ilegibles.length) {
    add('error', 'Fechas', 'Fechas que no son una fecha',
      'El valor de «Pay Date GO_IG» no se puede leer como fecha en ninguno de los dos formatos. Suele ser una fecha '
      + 'que se armó mal al generar el archivo.',
      ilegibles.length, ['Fila', 'Valor', 'Período (columna C)'], ilegibles.slice(0, MAX_FILAS_EJEMPLO));
  }
  if (fechaIso) {
    add('warn', 'Fechas', 'Las fechas vienen en formato aaaa-mm-dd',
      'Se pueden leer, pero los archivos que se venían enviando a Oxbow usaban dd/mm/aaaa. Conviene confirmar con '
      + 'Oxbow cuál de los dos esperan antes de subirlo.', fechaIso);
  }
  if (desalineadas.length) {
    add('error', 'Fechas', 'La fecha no coincide con el período',
      'La columna «Pay Date GO_IG» tiene que ser la misma fecha con la que abre el período de la columna C.',
      desalineadas.length, ['Fila', 'Período (C)', 'Fecha actual (D)', 'Debería decir'], desalineadas.slice(0, MAX_FILAS_EJEMPLO));
  }
  // Si la columna C no se puede leer, los controles de fecha y de nómina no
  // corren en esas filas: se avisa en rojo para que nunca parezca que pasaron.
  if (periodoIlegible.length) {
    add('error', 'Fechas', 'No se puede leer el período de la columna C',
      'La columna «Payroll Pay Period» tiene que abrir con una fecha (aaaa-mm-dd o dd/mm/aaaa), seguir con P y el '
      + 'número de período, y cerrar con el tipo de nómina. En estas filas no se pudo controlar ni la fecha de la '
      + 'columna D ni la nómina de la columna A.',
      periodoIlegible.length, ['Fila', 'Valor'], periodoIlegible.slice(0, MAX_FILAS_EJEMPLO));
  }
  if (formatoC['dd/mm/aaaa']) {
    add('warn', 'Fechas', 'La fecha de la columna C viene en dd/mm/aaaa',
      'Hasta agosto de 2026 a Oxbow se le envió el período como «2026-08-03 P08Argentina Plant Monthly», con la fecha '
      + 'en aaaa-mm-dd. Ahora sale como «03/08/2026 P08…». La herramienta lo lee igual, pero conviene confirmar con '
      + 'Oxbow que el portal lo acepta.', formatoC['dd/mm/aaaa']);
  }

  // ── El período tiene que caer en el mes del reporte ──
  // En las liquidaciones finales Meta4 sacó períodos de otro mes («2026-12-25
  // P12» en la corrida de agosto). Se mira que el número de período sea el del
  // mes de la fecha, y que la fecha no se aleje más de un mes del mes que más
  // filas tiene en el archivo.
  const porMes = {};
  for (const f of filas) {
    const per = leerPeriodo(f['Payroll Pay Period']);
    if (per) { const k = per.iso.slice(0, 7); porMes[k] = (porMes[k] || 0) + 1; }
  }
  const mesPrincipal = Object.keys(porMes).sort((a, b) => porMes[b] - porMes[a])[0] || null;
  const fueraDeMes = new Map();
  for (const f of filas) {
    const c = txt(f, 'Payroll Pay Period');
    const per = leerPeriodo(c);
    if (!per || !mesPrincipal) continue;
    const mes = parseInt(per.iso.slice(5, 7), 10);
    const lejos = Math.abs(mesesEntre(mesPrincipal, per.iso)) > 1;
    if (per.p !== mes || lejos) {
      if (!fueraDeMes.has(c)) {
        fueraDeMes.set(c, { n: 0, legajos: new Set(),
          motivo: per.p !== mes ? `P${String(per.p).padStart(2, '0')} no es el mes de la fecha` : 'Fecha lejos del mes del reporte' });
      }
      const x = fueraDeMes.get(c);
      x.n++;
      x.legajos.add(txt(f, 'EEID'));
    }
  }
  if (fueraDeMes.size) {
    add('error', 'Períodos', 'Hay períodos que no son del mes del reporte',
      `La mayoría de las filas son de ${mesPrincipal.slice(5, 7)}/${mesPrincipal.slice(0, 4)} y estos períodos caen en `
      + 'otro mes, o tienen un número de período que no coincide con su fecha. Pasó con liquidaciones finales que '
      + 'salieron como P12. Hay que corregir las columnas C y D con la fecha real de la corrida.',
      [...fueraDeMes.values()].reduce((a, x) => a + x.n, 0), ['Período (C)', 'Filas', 'Legajos', 'Motivo'],
      [...fueraDeMes.entries()].map(([k, x]) => [k, x.n, [...x.legajos].join(', '), x.motivo]));
  }

  // ── Coherencia entre la columna A y el tipo de nómina del período ──
  const incoh = [];
  filas.forEach((f, i) => {
    const a = txt(f, 'Celergo Payroll Name');
    const per = leerPeriodo(f['Payroll Pay Period']);
    if (per && per.nomina !== a) incoh.push([filaN(f, i), a, per.nomina]);
  });
  if (incoh.length) {
    add('error', 'Períodos', 'La columna A no coincide con el tipo de nómina del período',
      'El valor de «Celergo Payroll Name» tiene que ser el mismo tipo de nómina que cierra la columna C. Los tres '
      + 'válidos son Argentina Plant Semi Monthly (quincenales, empresa 02), Argentina Plant Monthly (mensuales '
      + 'empresa 02 y 03) y Argentina Office Monthly (confidenciales Buenos Aires, empresa 01).',
      incoh.length, ['Fila', 'Columna A dice', 'El período dice'], incoh.slice(0, MAX_FILAS_EJEMPLO));
  }

  // ── Filas sin legajo ──
  const sinLegajo = [];
  if (tiene('EEID')) {
    filas.forEach((f, i) => {
      if (txt(f, 'EEID') === '') sinLegajo.push([filaN(f, i), txt(f, 'EE NAME') || '(vacío)', txt(f, 'Pay Element Description')]);
    });
  }
  if (sinLegajo.length) {
    add('error', 'Columnas', 'Hay filas sin legajo',
      'La columna «EEID» viene vacía en estas filas: el importe suma en el cierre, pero Oxbow no puede saber de quién es.',
      sinLegajo.length, ['Fila', 'Nombre', 'Concepto'], sinLegajo.slice(0, MAX_FILAS_EJEMPLO));
  }

  // ── Importes con coma decimal o con punto de miles ──
  // El control los lee igual, así que sin este aviso el cierre daba bien y nadie se enteraba.
  const conComa = [];
  let filasConComa = 0;
  filas.forEach((f, i) => {
    const celdas = COLS_IMPORTE.filter(c => tiene(c) && !IMPORTE_OXBOW.test(txt(f, c)) && importeCsvOxbow(f[c]) !== null);
    if (celdas.length) filasConComa++;
    for (const c of celdas) conComa.push([filaN(f, i), c, txt(f, c)]);
  });
  if (filasConComa) {
    add('warn', 'Importes', 'Los importes no vienen con punto decimal',
      'A Oxbow los importes le llegan con punto para los decimales y sin separador de miles («1000.50»). Estas filas los '
      + 'traen de otra forma, como «1000,50» o «1.000,50»: suele pasar al guardar el CSV con un Excel en castellano. El cierre '
      + 'de acá los lee bien, pero el portal puede rechazarlos o leer otro número: volvé a generarlo o confirmalo con Oxbow.',
      filasConComa, ['Fila', 'Columna', 'Valor'], conComa.slice(0, MAX_FILAS_EJEMPLO));
  }

  // ── Importes que no se pueden leer ──
  // Una celda de Debit que no es un importe ("#N/A", texto) suma 0 en el cierre:
  // se dice cuál es, para que la diferencia (o un apartado en 0,00) tenga nombre.
  const debitIlegibles = [];
  filas.forEach((f, i) => {
    if (importeCsvOxbow(f['Debit Amount']) === null) debitIlegibles.push([filaN(f, i), txt(f, 'Debit Amount') || '(vacía)']);
  });
  if (debitIlegibles.length) {
    add('error', 'Importes', 'Debit Amount que no es un importe',
      'Estas filas no traen un importe legible en Debit Amount: el control las suma como 0, así que el cierre no es '
      + 'confiable hasta corregirlas.',
      debitIlegibles.length, ['Fila', 'Debit Amount'], debitIlegibles.slice(0, MAX_FILAS_EJEMPLO));
  }

  // ── Importes: Debit = Credit ──
  const descuadre = [];
  filas.forEach((f, i) => {
    const d = num(f['Debit Amount']);
    const c = num(f['Credit Amount']);
    if (Math.abs(d - c) > DEBIT_CREDIT_EPS) descuadre.push([filaN(f, i), fmt(d), fmt(c)]);
  });
  if (descuadre.length) {
    add('error', 'Importes', 'Debit Amount distinto de Credit Amount',
      'En este reporte las dos columnas tienen que ser iguales en todas las filas.',
      descuadre.length, ['Fila', 'Debit', 'Credit'], descuadre.slice(0, MAX_FILAS_EJEMPLO));
  }

  // ── Cierre por grupo contra la preli ──
  const acum = { haberes: 0, retenciones: 0, contribuciones: 0 };
  let total = 0;
  const partyRaro = new Map();
  const fuera = new Map();
  let totalFuera = 0;
  for (const f of filas) {
    const p = txt(f, 'Party');
    const v = num(f['Debit Amount']);
    const concepto = txt(f, 'Pay Element Description');
    // OSDE y crédito fiscal se apartan: van en el reporte pero no en el total de la preli.
    if (FUERA_DE_PRELI.includes(concepto)) {
      const x = fuera.get(concepto) || { concepto, importe: 0, filas: 0 };
      x.importe += v; x.filas++;
      fuera.set(concepto, x);
      totalFuera += v;
      continue;
    }
    total += v;
    if (PARTY_GRUPO[p]) acum[PARTY_GRUPO[p]] += v;
    else partyRaro.set(p, (partyRaro.get(p) || 0) + 1);
  }
  if (partyRaro.size) {
    add('error', 'Cierre', 'Hay valores de Party desconocidos',
      'Estos valores no corresponden a ninguno de los cuatro que usa el reporte, así que esas filas no entran en '
      + `ningún grupo: ${[...partyRaro.entries()].map(([k, n]) => `«${k || '(vacío)'}» (${n} ${plural(n, 'fila', 'filas')})`).join(', ')}.`,
      [...partyRaro.values()].reduce((a, n) => a + n, 0));
  }

  const art = detectarArtFijo(filas);
  const grupos = GRUPOS_OXBOW.map(g => {
    const reporte = acum[g.id];
    const diferencia = reporte - preli[g.id];
    let estado = Math.abs(diferencia) > OXBOW_TOLERANCE ? 'no_cierra' : 'cierra';
    let explicacion = null;
    if (estado === 'no_cierra' && g.id === 'contribuciones') {
      explicacion = explicarConArtFijo(diferencia, art);
      if (explicacion) estado = 'explicada';
    }
    return { id: g.id, label: g.label, reporte, preli: preli[g.id], diferencia, estado, explicacion };
  });
  const explicadoArt = grupos.reduce((s, g) => s + (g.explicacion ? g.explicacion.total : 0), 0);
  const preliTotal = preli.haberes + preli.retenciones + preli.contribuciones;
  const difT = total - preliTotal;
  const sinExplicarT = difT - explicadoArt;
  const totalEstado = Math.abs(difT) <= OXBOW_TOLERANCE ? 'cierra'
    : (explicadoArt && Math.abs(sinExplicarT) <= OXBOW_TOLERANCE ? 'explicada' : 'no_cierra');

  const fueraLista = [...fuera.values()];
  if (totalFuera) {
    add('info', 'Cierre', 'OSDE y crédito fiscal se apartaron del cierre',
      `El reporte lleva ${fueraLista.map(x => `«${x.concepto}» (${fmt(x.importe)})`).join(' y ')} como contribuciones, `
      + 'pero el «Total Contribuciones» de la preliquidación no los incluye. Se sacaron de la comparación y se muestran '
      + `aparte en la tabla de cierre. Total del reporte con ellos: ${fmt(total + totalFuera)}.`, fueraLista.length);
  }
  if (totalEstado === 'no_cierra') {
    add('error', 'Cierre', 'El total del reporte no cierra contra la preliquidación',
      `Diferencia de ${fmt(difT)}`
      + (explicadoArt ? ` (${fmt(sinExplicarT)} sin contar los ${fmt(explicadoArt)} del ART fijo)` : '')
      + '. Recordá que la preli va sin detracciones, provisiones ni reversiones, y que el neto no entra en el reporte.', 1);
  }
  const gruposMal = grupos.filter(g => g.estado === 'no_cierra');
  if (gruposMal.length) {
    // Cuando la apertura no cierra pero el total sí, casi siempre es un concepto
    // que quedó del lado equivocado: el negativo compensa y el total pasa igual.
    let pista = '';
    if (totalEstado !== 'no_cierra') {
      const candidatos = new Map();
      for (const f of filas) {
        const v = num(f['Debit Amount']);
        if (v < 0) {
          const k = txt(f, 'Pay Element Description');
          candidatos.set(k, (candidatos.get(k) || 0) + v);
        }
      }
      const difH = grupos[0].diferencia;
      const culpable = [...candidatos.entries()]
        .find(([, v]) => Math.abs(Math.abs(v) - Math.abs(difH)) < OXBOW_TOLERANCE);
      if (culpable) {
        pista = ` El monto coincide exactamente con el total del concepto «${culpable[0]}» (${fmt(culpable[1])}): ese `
          + 'concepto está clasificado en el grupo equivocado por la columna Party.';
      }
    }
    const contrib = gruposMal.find(g => g.id === 'contribuciones');
    let notaArt = '';
    if (contrib) {
      notaArt = art.identificado && art.porPeriodo.length > ART_MAX_PERIODOS
        ? ` El reporte trae ${art.porPeriodo.length} períodos con ART fijo y la búsqueda de combinaciones se hace hasta `
          + `${ART_MAX_PERIODOS}: no se probó si la diferencia de Contribuciones es el ART fijo.`
        : art.identificado
        ? ` La diferencia de Contribuciones no coincide (con hasta $ 1,00 de margen) con el ART fijo (${fmt(art.importe)} por fila) de `
          + 'ningún conjunto de períodos completos, así que no se da por explicada.'
        : ` No se pudo reconocer un ART fijo para explicar la diferencia de Contribuciones: ${art.motivo}`;
    }
    add('error', 'Cierre', 'La apertura por grupo no cierra',
      `No cierran: ${gruposMal.map(g => `${g.label} (${signed(g.diferencia)})`).join(', ')}.${pista}${notaArt}`
      + ' Ojo: el total general puede dar bien igual, porque un importe negativo del lado equivocado compensa la '
      + 'diferencia. Por eso este control mira los tres grupos por separado.', gruposMal.length);
  }
  const explicada = grupos.find(g => g.estado === 'explicada');
  if (explicada) {
    const e = explicada.explicacion;
    add('warn', 'Cierre', 'La diferencia de Contribuciones es el ART fijo',
      `Contribuciones da ${signed(explicada.diferencia)}, que coincide (con hasta $ 1,00 de margen) con el ART fijo de `
      + `${e.periodos.length} ${plural(e.periodos.length, 'período', 'períodos')} (${e.periodos.join(' · ')}): `
      + `${e.filas} filas de ${fmt(e.importe)}, ${fmt(e.total)} en total. Meta4 no suma el ART fijo (concepto 6050) de `
      + 'la nómina mensual al «Total Contribuciones» de la preli, y el reporte sí lo lleva. Confirmá que es eso antes de enviar.'
      + (e.alternativas ? ` Otra${e.alternativas === 1 ? '' : 's'} ${e.alternativas} ${e.alternativas === 1 ? 'combinación' : 'combinaciones'} `
        + 'de períodos da el mismo importe: se muestra la de menos períodos.' : ''),
      e.filas, ['Período', 'Filas de ART fijo', 'Importe'],
      art.porPeriodo.filter(p => e.periodos.includes(p.periodo)).map(p => [p.periodo, p.filas, fmt(p.total)]));
  }

  // ── Conceptos ──
  const porConcepto = new Map();
  const dupes = new Map();
  const sinIngles = new Map();
  filas.forEach((f, i) => {
    const k = txt(f, 'Pay Element Description');
    porConcepto.set(k, (porConcepto.get(k) || 0) + 1);
    if (/^\d{3,}/.test(k)) sinIngles.set(k, (sinIngles.get(k) || 0) + 1);
    const key = [legajoKey(f.EEID), k, String(f['Payroll Pay Period'] ?? '')].join('||');
    if (!dupes.has(key)) dupes.set(key, []);
    dupes.get(key).push(filaN(f, i));
  });
  const dupList = [...dupes.entries()].filter(([, v]) => v.length > 1).map(([k]) => k);
  if (dupList.length) {
    const porNombre = new Map();
    for (const k of dupList) { const n = k.split('||')[1]; porNombre.set(n, (porNombre.get(n) || 0) + 1); }
    add('warn', 'Conceptos', 'Un mismo legajo repite concepto en el mismo período',
      'Hay dos motivos y los dos son normales. Uno: cuando un período agrupa más de una corrida del mes, todos los '
      + 'conceptos de ese período aparecen dos veces. Dos: varios conceptos de Meta4 comparten el nombre en inglés, y '
      + 'en Copetro eso es esperable en Obra social Contribution, Pension Payment ER, ANSES Contribution, FNE '
      + 'Contribution y Act 19032 Contribution (la parte mensual y la del SAC van juntas a propósito), más Art 44 AOMA '
      + 'y Contributions ART Taxable Adjustment, que están pendientes de separar. Mirá esta lista sólo si aparece un '
      + 'concepto que no esperabas duplicado.',
      dupList.length, ['Concepto', 'Legajos afectados'],
      [...porNombre.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => [n, c]));
  }
  if (sinIngles.size) {
    add('warn', 'Conceptos', 'Conceptos sin nombre en inglés',
      'Estos conceptos llegan con el código de Meta4 adelante en vez del nombre en inglés. Hay que cargarles el nombre '
      + 'en la tabla de conceptos de nómina.',
      [...sinIngles.values()].reduce((a, n) => a + n, 0), ['Concepto', 'Filas'], [...sinIngles.entries()]);
  }

  // ── Períodos con pocas filas ──
  const periodos = new Map();
  for (const f of filas) { const p = txt(f, 'Payroll Pay Period'); periodos.set(p, (periodos.get(p) || 0) + 1); }
  const chicos = [...periodos.entries()].filter(([, n]) => n < FILAS_PERIODO_CHICO);
  if (chicos.length) {
    add('warn', 'Períodos', 'Períodos con muy pocas filas',
      'Un período con un puñado de filas suele ser un anticipo o una paga suelta que quedó sin agrupar con la paga '
      + 'que le corresponde. Verificá contra el calendario de pagas del mes.',
      chicos.reduce((a, [, n]) => a + n, 0), ['Período', 'Filas'], chicos.map(([p, n]) => [p, n]));
  }

  // ── Columnas de valor fijo ──
  // El CSV crudo de Meta4 trae los códigos con ceros adelante («058» en vez de
  // «58»). Es el mismo valor: se compara sin los ceros y sólo se avisa del formato.
  const sinCeros = (v) => (/^\d+$/.test(v) ? String(parseInt(v, 10)) : v);
  for (const [col, esperado] of [['Currency ID EDA', 'ARS'], ['LE', '58'], ['LOB', 'CA']]) {
    if (!tiene(col)) continue;
    const vals = [...new Set(filas.map(f => txt(f, col)))];
    const distintos = vals.filter(v => sinCeros(v) !== esperado);
    if (distintos.length) {
      add('warn', 'Columnas', `La columna «${col}» tiene valores inesperados`,
        `Debería ser «${esperado}» en todas las filas y se encontró: ${distintos.map(v => `«${v}»`).join(', ')}.`, distintos.length);
    } else if (vals.some(v => v !== esperado)) {
      add('info', 'Columnas', `La columna «${col}» trae ceros a la izquierda`,
        `Dice «${vals.join('», «')}» donde los archivos enviados decían «${esperado}». Es el mismo valor: así sale el CSV `
        + 'crudo de Meta4, y el Excel intermedio le borraba los ceros. Conviene confirmar con Oxbow cuál de las dos formas esperan.',
        filas.length);
    }
  }

  // Las otras columnas de código también salen con ceros adelante desde Meta4
  // («001», «01923»). A Oxbow siempre se le mandaron sin ellos.
  const conCeros = [];
  for (const col of ['LOC', 'DEPT', 'CoGS_or_SGA', 'EEID']) {
    if (!tiene(col)) continue;
    const n = filas.filter(f => /^0\d+$/.test(txt(f, col))).length;
    if (n) conCeros.push([col, n]);
  }
  if (conCeros.length) {
    add('info', 'Columnas', 'Otras columnas de código traen ceros a la izquierda',
      'Es el mismo valor, pero los archivos enviados hasta agosto los mandaban sin los ceros. Conviene sacarlos o '
      + 'confirmar con Oxbow que los acepta.',
      conCeros.reduce((a, c) => Math.max(a, c[1]), 0), ['Columna', 'Filas con ceros'], conCeros);
  }

  // ── Columnas vacías e informativas ──
  for (const col of ['Element Display', 'Debit Account', 'Credit Account']) {
    if (!tiene(col)) continue;
    const conDato = filas.filter(f => txt(f, col) !== '').length;
    if (conDato === 0) {
      add('info', 'Columnas', `La columna «${col}» viene vacía`,
        `Vacía en las ${filas.length} filas. Está así desde siempre; conviene confirmar con Oxbow si la usan.`, filas.length);
    }
  }
  if (tiene('YTD GROSS')) {
    const ceros = filas.filter(f => num(f['YTD GROSS']) === 0).length;
    if (ceros === filas.length) {
      add('info', 'Columnas', 'YTD GROSS en cero', `El acumulado del año viene en cero en las ${filas.length} filas.`, filas.length);
    }
  }
  if (tiene('MONTHLY GROSS')) {
    const iguales = filas.filter(f => txt(f, 'MONTHLY GROSS') === txt(f, 'Debit Amount')).length;
    if (iguales === filas.length) {
      add('info', 'Columnas', 'MONTHLY GROSS repite el importe de la fila',
        `En vez del bruto mensual del legajo, trae el mismo importe de la línea en las ${filas.length} filas.`, filas.length);
    }
  }

  const legajos = new Set(filas.map(f => legajoKey(f.EEID)).filter(Boolean));
  return {
    period: mapping.period || null,
    fileName: mapping.oxbowFileName || null,
    origenTotales: origen,
    mesReporte: mesPrincipal,
    lectura: {
      filas: filas.length,
      legajos: legajos.size,
      periodos: periodos.size,
      conceptos: porConcepto.size,
      columnas: columnCount,
      encoding: meta.encoding || null,
      separator: meta.separator || null,
      envuelto: !!meta.envuelto,
    },
    preli: { ...preli, total: preliTotal },
    grupos,
    total: { reporte: total, preli: preliTotal, diferencia: difT, explicadoArt, sinExplicar: sinExplicarT, estado: totalEstado },
    fueraDePreli: fueraLista,
    totalFuera,
    artFijo: art,
    hallazgos: hallazgos.sort((a, b) => SEV_ORDEN[a.sev] - SEV_ORDEN[b.sev]),
  };
}

// ── summarize() ──────────────────────────────────────────────────────────────

/** Cuántos hallazgos hay de cada severidad. */
export function conteoHallazgos(results) {
  const h = results?.hallazgos || [];
  return {
    error: h.filter(x => x.sev === 'error').length,
    warn: h.filter(x => x.sev === 'warn').length,
    info: h.filter(x => x.sev === 'info').length,
  };
}

/** 'ok' | 'warn' | 'error' — el mismo criterio que el semáforo, para la pantalla. */
function tonoDe(results) {
  const c = conteoHallazgos(results);
  if (c.error || results.grupos.some(g => g.estado === 'no_cierra')) return 'error';
  if (c.warn || results.grupos.some(g => g.estado === 'explicada')) return 'warn';
  return 'ok';
}

export function summarizeReporteOxbow(results) {
  if (!results || results.error) {
    return {
      status: 'error', sinControlar: true, headline: results?.error || 'El control no pudo ejecutarse.', insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null, diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: RESUMEN_BLOCKS }),
    };
  }
  const c = conteoHallazgos(results);
  const noCierran = results.grupos.filter(g => g.estado === 'no_cierra');
  const explicadas = results.grupos.filter(g => g.estado === 'explicada');
  const tono = tonoDe(results);

  const insights = [];
  if (noCierran.length) insights.push({ type: 'danger', label: 'grupos que no cierran contra la preli', value: noCierran.length });
  if (c.error) insights.push({ type: 'danger', label: 'errores (formato o cierre)', value: c.error });
  if (explicadas.length) insights.push({ type: 'warning', label: 'diferencia de Contribuciones explicada por el ART fijo', value: fmt(explicadas[0].diferencia) });
  if (c.warn) insights.push({ type: 'warning', label: 'advertencias para revisar antes de enviar', value: c.warn });
  if (c.info) insights.push({ type: 'info', label: 'hallazgos informativos', value: c.info });

  const headline = noCierran.length
    ? `No cierra contra la preli: ${noCierran.map(g => `${g.label} ${signed(g.diferencia)}`).join(' · ')}`
    : explicadas.length
      ? `Cierra contra la preli, con ${signed(explicadas[0].diferencia)} de Contribuciones explicados por el ART fijo`
      : 'Cierra contra la preli en los tres grupos';
  const peor = noCierran.slice().sort((a, b) => Math.abs(b.diferencia) - Math.abs(a.diferencia))[0];
  const t = results.total;

  return {
    status: tono === 'ok' ? 'success' : 'warning',
    headline,
    insights,
    unit: 'grupo',
    unitsTotal: results.grupos.length,
    unitsWithDiff: noCierran.length,
    // Con tres grupos el porcentaje solo no dice el color (1 de 3 ya pasa
    // cualquier umbral, y un error de formato no es un grupo): lo fija el piso.
    semaforoFloor: tono === 'error' ? 'error' : tono === 'warn' ? 'warn' : null,
    diffTotalAmount: noCierran.reduce((s, g) => s + Math.abs(g.diferencia), 0),
    worstCase: peor ? { label: peor.label, amount: peor.diferencia } : null,
    contextNote: `${results.lectura.filas} filas · ${c.error} ${plural(c.error, 'error', 'errores')} · `
      + `${c.warn} ${plural(c.warn, 'advertencia', 'advertencias')}`,
    resumen: resumenStats({
      unit: 'grupo',
      tolerance: OXBOW_TOLERANCE,
      rows: noCierran,
      allRows: results.grupos,
      diff: (g) => g.diferencia,
      sideLabels: {
        over: { label: 'El reporte da más que la preli' },
        under: { label: 'El reporte da menos que la preli' },
      },
      bridge: {
        kind: 'amounts',
        title: 'Del reporte a la preli',
        steps: [
          { label: 'Reporte (Debit Amount)', amount: t.reporte + results.totalFuera, tone: 'ink' },
          { label: '− Fiscal Credit y OSDE Plan Difference', amount: results.totalFuera, tone: 'ink',
            note: 'en el reporte, fuera del total de la preli' },
          { label: 'Reporte comparable', amount: t.reporte, tone: 'accent' },
          { label: 'Preli (los tres totales)', amount: t.preli, tone: 'ink' },
          ...(t.explicadoArt ? [{ label: 'ART fijo (explicado)', amount: t.explicadoArt, tone: 'warn' }] : []),
          { label: t.explicadoArt ? 'Diferencia sin explicar' : 'Diferencia', amount: t.sinExplicar,
            tone: t.estado === 'no_cierra' ? 'error' : 'neutral' },
        ],
        uncompared: null,
      },
      // La unidad son los tres grupos del cierre: no hay empresa, ni rubro, ni
      // legajos que cruzar con otros controles, y tres grupos no hacen tramos.
      notApplicable: ['buckets', 'group', 'cause', 'top', 'keys'],
    }),
  };
}

// ── Pantalla ─────────────────────────────────────────────────────────────────

const SEV_BADGE = { error: 'badge--danger', warn: 'badge--warning', info: 'badge--neutral' };
const ESTADO_BADGE = { cierra: 'badge--success', explicada: 'badge--warning', no_cierra: 'badge--danger' };

// Las celdas de importe van a la derecha y con dígitos de ancho fijo, como en
// el resto de las tablas de resultados.
const NUM_CELDA = 'text-align:right;font-variant-numeric:tabular-nums;';

const badge = (cls, texto) => `<span class="badge ${cls}">${esc(texto)}</span>`;

/** Una tarjeta con título para los bloques propios del control. */
function tarjeta(panel, titulo) {
  const h = document.createElement('div');
  h.className = 'rb-section-h';
  h.textContent = titulo;
  panel.appendChild(h);
  const card = document.createElement('div');
  card.className = 'card';
  card.style.cssText = 'margin:0 var(--sp-3) var(--sp-3);padding:var(--sp-4);';
  panel.appendChild(card);
  return card;
}

export function renderReporteOxbowResults(results, container) {
  if (!results || results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results?.error || 'Sin datos.')}</p>`;
    return;
  }
  container.innerHTML = '';
  const tono = tonoDe(results);
  renderResumenDetalle(container, {
    controlId: 'reporte_oxbow',
    conDiferencias: tono !== 'ok',
    resumen: (panel) => renderResumen(panel, results, tono),
    planilla: (panel) => renderPlanilla(panel, results),
    defaultTab: 'resumen',
  });
}

function renderResumen(panel, results, tono) {
  const c = conteoHallazgos(results);
  const t = results.total;
  const noCierran = results.grupos.filter(g => g.estado === 'no_cierra');
  const explicada = results.grupos.find(g => g.estado === 'explicada');

  // ── Veredicto ──
  let title;
  let body;
  if (tono === 'error') {
    title = noCierran.length
      ? `El reporte no está listo: ${noCierran.length === 1 ? 'un grupo no cierra' : `${noCierran.length} grupos no cierran`} contra la preli`
      : 'El reporte no está listo para enviar';
    body = `${c.error} ${plural(c.error, 'error', 'errores')} que hay que resolver`
      + (c.warn ? `, más ${c.warn} ${plural(c.warn, 'advertencia', 'advertencias')}` : '') + '.'
      + (noCierran.length ? ` No cierran: ${noCierran.map(g => `${esc(g.label)} <strong>${esc(signed(g.diferencia))}</strong>`).join(', ')}.` : '');
  } else if (explicada) {
    title = 'El reporte cierra contra la preli, con una diferencia explicada en Contribuciones';
    const otros = results.grupos.filter(g => g.estado === 'cierra').map(g => g.label);
    body = `${esc(otros.join(' y '))} ${otros.length === 1 ? 'cierra' : 'cierran'}. Contribuciones da `
      + `<strong>${esc(signed(explicada.diferencia))}</strong>, que es exactamente el ART fijo de la nómina mensual: `
      + 'Meta4 lo liquida pero no lo suma al «Total Contribuciones» de la preli.'
      + (c.warn > 1 ? ` Hay ${c.warn - 1} ${plural(c.warn - 1, 'advertencia más', 'advertencias más')} para mirar.` : ' No hay errores de formato.');
  } else if (tono === 'warn') {
    title = `El reporte cierra contra la preli: revisá ${c.warn} ${plural(c.warn, 'punto', 'puntos')} antes de enviar`;
    body = 'Los tres grupos cierran. No hay errores, pero conviene mirar las advertencias.';
  } else {
    title = 'El reporte pasó todos los controles';
    body = 'Cierra por grupo contra la preliquidación y el formato del archivo está bien.';
  }
  renderVerdict(panel, { tone: tono, title, body });

  // ── Tiles ──
  const l = results.lectura;
  renderTiles(panel, [
    { label: 'Total del reporte', value: esc(fmt(t.reporte)), sub: 'sin Fiscal Credit ni OSDE Plan Difference' },
    { label: 'Total de la preli', value: esc(fmt(t.preli)),
      sub: results.origenTotales?.tipo === 'pdf' ? 'los tres totales, leídos del PDF' : 'los tres totales, tipeados' },
    { label: 'Diferencia sin explicar', value: esc(fmt(t.sinExplicar)),
      tone: t.estado === 'no_cierra' || noCierran.length ? 'error' : 'ok',
      sub: t.explicadoArt ? `explicada: ${esc(fmt(t.explicadoArt))} de ART fijo` : `tolerancia ${esc(fmt(OXBOW_TOLERANCE))} por grupo` },
    { label: 'Archivo', value: `${esc(l.filas.toLocaleString('es-AR'))} filas`,
      sub: `${l.legajos} legajos · ${l.periodos} ${plural(l.periodos, 'período', 'períodos')}` },
  ]);

  // ── Cierre por grupo ──
  const cierre = tarjeta(panel, 'Cierre contra la preliquidación');
  const fila = (label, reporte, preliV, dif, estado, strong = false) => `
    <tr>
      <td>${strong ? `<strong>${esc(label)}</strong>` : esc(label)}</td>
      <td style="${NUM_CELDA}">${esc(fmt(reporte))}</td>
      <td style="${NUM_CELDA}">${esc(fmt(preliV))}</td>
      <td style="${NUM_CELDA}"><strong>${esc(signed(dif))}</strong></td>
      <td>${estado ? badge(ESTADO_BADGE[estado], ESTADO_LABEL[estado]) : ''}</td>
    </tr>`;
  cierre.innerHTML = `
    <table class="data-table data-table--compact" style="width:100%;">
      <thead><tr><th>Grupo</th><th style="${NUM_CELDA}">Reporte</th><th style="${NUM_CELDA}">Preliquidación</th>
        <th style="${NUM_CELDA}">Diferencia (reporte − preli)</th><th>Estado</th></tr></thead>
      <tbody>${results.grupos.map(g => fila(g.label, g.reporte, g.preli, g.diferencia, g.estado)).join('')}</tbody>
      <tfoot>${fila('Total', t.reporte, t.preli, t.diferencia, t.estado, true)}</tfoot>
    </table>
    <p class="text-muted" style="font-size:var(--text-sm);margin:var(--sp-2) 0 0;">
      Un grupo cierra con hasta ${esc(fmt(OXBOW_TOLERANCE))} de diferencia. La columna Party decide el grupo de cada fila.
    </p>
    <p style="font-size:var(--text-sm);margin:var(--sp-1) 0 0;" data-oxbow-origen>
      Totales de la preli: <strong>${esc(describirOrigen(results.origenTotales))}</strong>.
    </p>`;

  // ── ART fijo ──
  const contrib = results.grupos.find(g => g.id === 'contribuciones');
  if (contrib.estado !== 'cierra') renderArtFijo(panel, results, contrib);

  // ── Fiscal Credit / OSDE ──
  if (results.fueraDePreli.length) {
    const fuera = tarjeta(panel, 'En el reporte, fuera del total de la preli');
    fuera.innerHTML = `
      <table class="data-table data-table--compact" style="width:100%;">
        <thead><tr><th>Concepto</th><th style="${NUM_CELDA}">Filas</th><th style="${NUM_CELDA}">Importe</th></tr></thead>
        <tbody>${results.fueraDePreli.map(x => `
          <tr><td>${esc(x.concepto)}</td><td style="${NUM_CELDA}">${x.filas}</td><td style="${NUM_CELDA}">${esc(fmt(x.importe))}</td></tr>`).join('')}
        </tbody>
      </table>
      <p class="text-muted" style="font-size:var(--text-sm);margin:var(--sp-2) 0 0;">
        Se apartan solos antes de comparar: el «Total Contribuciones» de la preli no los incluye, así que el total se
        toma tal cual sale. Total del reporte con ellos: ${esc(fmt(t.reporte + results.totalFuera))}.
      </p>`;
  }

  // ── Hallazgos ──
  const aRevisar = results.hallazgos.filter(h => h.sev !== 'info');
  if (aRevisar.length) {
    renderIssues(panel, {
      heading: `Revisá antes de enviar · ${c.error} ${plural(c.error, 'error', 'errores')} · ${c.warn} ${plural(c.warn, 'advertencia', 'advertencias')}`,
      items: aRevisar.map(itemDeHallazgo),
    });
  }
  const info = results.hallazgos.filter(h => h.sev === 'info');
  if (info.length) {
    renderIssues(panel, { heading: 'Informativo · sólo para mirar', items: info.map(itemDeHallazgo) });
  }

  renderChecks(panel, {
    heading: 'Cómo se leyó el archivo',
    items: [
      { ok: l.columnas === 20, label: `${l.columnas} columnas`, detail: 'el layout de Oxbow define 20' },
      { ok: l.encoding === 'UTF-8', label: `Codificación ${l.encoding || '—'}`, detail: l.encoding === 'UTF-8' ? 'los acentos llegan bien' : 'los acentos llegan rotos' },
      { ok: !results.hallazgos.some(h => h.titulo === TITULO_PUNTO_Y_COMA), label: `Separador «${l.separator || '—'}»` },
      { ok: true, label: l.envuelto ? 'Filas entre comillas: se desenvolvieron' : 'Filas sin comillas de más' },
      { ok: true, label: `${l.filas} filas · ${l.legajos} legajos · ${l.periodos} períodos · ${l.conceptos} conceptos` },
    ],
  });
}

function itemDeHallazgo(h) {
  return {
    sev: h.sev === 'error' ? 'hi' : 'lo',
    who: h.area,
    what: `${SEV_LABEL[h.sev]} · ${h.titulo}`,
    why: h.detalle,
    right: `<span class="text-muted">${esc(h.n.toLocaleString('es-AR'))} ${plural(h.n, 'fila', 'filas')}</span>`,
  };
}

function renderArtFijo(panel, results, contrib) {
  const art = results.artFijo;
  const e = contrib.explicacion;
  const card = tarjeta(panel, 'De dónde sale la diferencia de Contribuciones');
  if (!art.identificado) {
    card.innerHTML = `<p style="margin:0;">No se pudo reconocer un ART fijo en el reporte: ${esc(art.motivo)}
      La diferencia de Contribuciones queda sin explicar.</p>`;
    return;
  }
  const explica = new Set(e ? e.periodos : []);
  card.innerHTML = `
    <p style="margin:0 0 var(--sp-2);">El ART fijo es el mismo importe para todos los legajos (este mes,
      <strong>${esc(fmt(art.importe))}</strong>, en ${art.filas} filas) y en el reporte va como «${esc(ART_DESCRIPCION)}».
      El control lo reconoce porque es el importe que más se repite en esas filas.</p>
    <table class="data-table data-table--compact" style="width:100%;">
      <thead><tr><th>Período del reporte</th><th style="${NUM_CELDA}">Filas de ART fijo</th><th style="${NUM_CELDA}">Importe</th>
        <th>¿Explica la diferencia?</th></tr></thead>
      <tbody>${art.porPeriodo.map(p => `
        <tr><td>${esc(p.periodo)}</td><td style="${NUM_CELDA}">${p.filas}</td><td style="${NUM_CELDA}">${esc(fmt(p.total))}</td>
          <td>${explica.has(p.periodo) ? badge('badge--warning', 'Sí') : '<span class="text-muted">No</span>'}</td></tr>`).join('')}
      </tbody>
    </table>
    <p style="margin:var(--sp-2) 0 0;">${e
      ? `La diferencia de Contribuciones (${esc(signed(contrib.diferencia))}) coincide (con hasta $ 1,00 de margen) con el ART fijo de
         ${e.periodos.length === 1 ? 'ese período' : `esos ${e.periodos.length} períodos`}: ${esc(fmt(e.total))}.`
      : `La diferencia de Contribuciones (${esc(signed(contrib.diferencia))}) no coincide (con hasta $ 1,00 de margen) con el ART fijo de
         ningún conjunto de períodos: queda en rojo, como cualquier diferencia.`}
      Regla: <strong>sólo</strong> se da por explicada si coincide, con hasta <strong>$ 1,00</strong> de margen, con el ART fijo de uno o más
      períodos completos. Si sobra o falta aunque sea un peso, el grupo queda en rojo.</p>`;
}

// ── Solapa Planilla: todos los hallazgos ─────────────────────────────────────────────────────────

const FILTROS = [
  { value: 'todos', label: 'Todos', test: () => true },
  { value: 'error', label: 'Errores', test: (h) => h.sev === 'error' },
  { value: 'warn', label: 'Advertencias', test: (h) => h.sev === 'warn' },
  { value: 'info', label: 'Informativos', test: (h) => h.sev === 'info' },
];

function renderPlanilla(panel, results) {
  const hall = results.hallazgos;
  const sel = document.createElement('select');
  sel.className = 'form-select';
  sel.dataset.chips = '1';
  sel.setAttribute('aria-label', 'Nivel del hallazgo');
  sel.innerHTML = FILTROS.map(f => {
    const n = hall.filter(f.test).length;
    return `<option value="${f.value}"${n === 0 && f.value !== 'todos' ? ' disabled title="Ninguno en esta corrida"' : ''}>${esc(f.label)} (${n})</option>`;
  }).join('');
  sel.value = hall.some(h => h.sev === 'error') ? 'error' : 'todos';

  const { searchEl, exportEl } = createResultsToolbar(panel, { left: sel });
  renderExportMenu(exportEl, {
    onExcel: () => exportarExcel(results),
    onCsv: () => downloadCsv(EXPORT_HEADERS, filasExport(results), `ReporteOxbow_Controlar_${periodSuffix(results.period)}.csv`),
    onCopy: () => copyRowsToClipboard(EXPORT_HEADERS, filasExport(results)),
  });

  const host = document.createElement('div');
  panel.appendChild(host);

  const pintar = () => {
    const filtro = FILTROS.find(f => f.value === sel.value) || FILTROS[0];
    const shown = hall.filter(filtro.test);
    if (shown.length === 0) {
      host.innerHTML = '<p class="text-muted" style="padding:var(--sp-4);">Ningún hallazgo de este nivel.</p>';
      return;
    }
    host.innerHTML = `
      <table class="data-table data-table--compact">
        <thead><tr><th>Nivel</th><th>Área</th><th>Hallazgo</th><th style="${NUM_CELDA}">Filas</th></tr></thead>
        <tbody>${shown.map(h => `
          <tr>
            <td>${badge(SEV_BADGE[h.sev], SEV_LABEL[h.sev])}</td>
            <td>${esc(h.area)}</td>
            <td><strong>${esc(h.titulo)}</strong><div class="text-muted" style="font-size:var(--text-sm);">${esc(h.detalle)}</div>
              ${h.datos?.length ? `<details style="margin-top:var(--sp-1);"><summary>Ver ${listaCortada(h) ? losPrimeros(h) : h.datos.length}</summary>
                <table class="data-table data-table--compact"><thead><tr>${h.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
                <tbody>${h.datos.map(d => `<tr>${d.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
              </details>` : ''}</td>
            <td style="${NUM_CELDA}">${esc(h.n.toLocaleString('es-AR'))}</td>
          </tr>`).join('')}
        </tbody>
      </table>`;
    wireTableTools(host.querySelector('table'), {
      rows: shown,
      getLabel: (h) => `${SEV_LABEL[h.sev]} — ${h.titulo}`,
      searchEl,
      stickyCols: 0,
      label: 'Buscar hallazgo',
      placeholder: 'Hallazgo…',
    });
  };
  sel.addEventListener('change', pintar);
  pintar();
}

// ── Export ───────────────────────────────────────────────────────────────────

const EXPORT_HEADERS = ['Sección', 'Nivel o estado', 'Grupo o hallazgo', 'Detalle', 'Reporte', 'Preliquidación', 'Diferencia', 'Filas'];

/** El ART fijo por período se muestra si las contribuciones no cierran, explique la diferencia o no. */
const muestraArtFijo = (results) => !!results.artFijo?.identificado
  && results.grupos.find(g => g.id === 'contribuciones').estado !== 'cierra';

// `n` a veces cuenta otra cosa que `datos` (filas contra períodos): sin el tope alcanzado, la lista está entera.
const listaCortada = (h) => h.datos.length >= MAX_FILAS_EJEMPLO && h.n > h.datos.length;
const losPrimeros = (h) => `los primeros ${h.datos.length} de ${h.n}`;

/** Lo que llevan el CSV y el copiar: el cierre, lo apartado, el ART fijo y todos los hallazgos. */
export function filasExport(results) {
  const out = [];
  for (const g of results.grupos) {
    out.push(['Cierre', ESTADO_LABEL[g.estado], g.label, '', fmt(g.reporte), fmt(g.preli), fmt(g.diferencia), '']);
  }
  const t = results.total;
  out.push(['Cierre', ESTADO_LABEL[t.estado], 'Total', '', fmt(t.reporte), fmt(t.preli), fmt(t.diferencia), '']);
  out.push(['Totales de la preli', results.origenTotales?.tipo === 'pdf' ? 'Del PDF' : 'Tipeados', '',
    `Totales de la preli ${describirOrigen(results.origenTotales)}`, '', '', '', '']);
  for (const x of results.fueraDePreli) {
    out.push(['Fuera de la preli', '', x.concepto, 'En el reporte, fuera del total de la preli', fmt(x.importe), '', '', x.filas]);
  }
  const e = results.grupos.find(g => g.explicacion)?.explicacion;
  if (muestraArtFijo(results)) {
    for (const p of results.artFijo.porPeriodo) {
      out.push(['ART fijo', e?.periodos.includes(p.periodo) ? 'Explica la diferencia' : 'No', p.periodo,
        `${fmt(results.artFijo.importe)} por fila`, fmt(p.total), '', '', p.filas]);
    }
  }
  for (const h of results.hallazgos) {
    out.push(['Hallazgo', SEV_LABEL[h.sev], h.titulo, h.detalle, '', '', '', h.n]);
    if (h.datos?.length) {
      out.push(['', '', '', h.cols.join(' | ') + (listaCortada(h) ? ` (${losPrimeros(h)})` : ''), '', '', '', '']);
      for (const d of h.datos) out.push(['', '', '', d.join(' | '), '', '', '', '']);
    }
  }
  return out;
}

async function exportarExcel(results) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  const NUM = '#,##0.00';

  const ws = wb.addWorksheet('Cierre');
  ws.columns = [{ width: 44 }, { width: 18 }, { width: 18 }, { width: 22 }, { width: 22 }];
  ws.addRow(['Grupo', 'Reporte', 'Preliquidación', 'Diferencia (reporte − preli)', 'Estado']).font = { bold: true };
  for (const g of results.grupos) {
    const r = ws.addRow([g.label, g.reporte, g.preli, g.diferencia, ESTADO_LABEL[g.estado]]);
    [2, 3, 4].forEach(i => { r.getCell(i).numFmt = NUM; });
  }
  const t = results.total;
  const tot = ws.addRow(['Total', t.reporte, t.preli, t.diferencia, ESTADO_LABEL[t.estado]]);
  tot.font = { bold: true };
  [2, 3, 4].forEach(i => { tot.getCell(i).numFmt = NUM; });
  ws.addRow([]);
  ws.addRow([`Totales de la preli ${describirOrigen(results.origenTotales)}`]).font = { italic: true };
  if (results.fueraDePreli.length) {
    ws.addRow([]);
    ws.addRow(['En el reporte, fuera del total de la preli', 'Importe', 'Filas']).font = { bold: true };
    for (const x of results.fueraDePreli) {
      const r = ws.addRow([x.concepto, x.importe, x.filas]);
      r.getCell(2).numFmt = NUM;
    }
  }
  const art = results.artFijo;
  const e = results.grupos.find(g => g.explicacion)?.explicacion;
  if (muestraArtFijo(results)) {
    ws.addRow([]);
    ws.addRow([`ART fijo: ${fmt(art.importe)} por fila`, 'Filas', 'Importe', '¿Explica la diferencia?']).font = { bold: true };
    for (const p of art.porPeriodo) {
      const r = ws.addRow([p.periodo, p.filas, p.total, e?.periodos.includes(p.periodo) ? 'Sí' : 'No']);
      r.getCell(3).numFmt = NUM;
    }
  }

  const wh = wb.addWorksheet('Hallazgos');
  wh.columns = [{ width: 14 }, { width: 12 }, { width: 50 }, { width: 100 }, { width: 14 }];
  wh.addRow(['Nivel', 'Área', 'Hallazgo', 'Detalle', 'Filas afectadas']).font = { bold: true };
  for (const h of results.hallazgos) {
    wh.addRow([SEV_LABEL[h.sev], h.area, h.titulo, h.detalle, h.n]);
    if (h.datos?.length) {
      wh.addRow(['', '', '', h.cols.join(' | ') + (listaCortada(h) ? ` (${losPrimeros(h)})` : ''), '']).font = { italic: true };
      for (const d of h.datos) wh.addRow(['', '', '', d.join(' | '), '']);
    }
  }
  await downloadWorkbook(wb, `ReporteOxbow_Controlar_${periodSuffix(results.period)}.xlsx`, { control: 'Control del Reporte Oxbow', period: results.period });
}
