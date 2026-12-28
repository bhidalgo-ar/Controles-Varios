// rendVsAsiento.js — Control 6: Rendimiento vs Asiento (Contabilidad Desglosada)
import { diffStats, coverageFlags } from './semaforo.js';
import { avisoCategoriaSinComparar, avisoRendIlegible, notaCostoTotal, conUnidadesDeUnSoloLado } from './rendVsTabu.js';
import { isDiff, currentTolerance, toleranceOfResults } from './tolerance.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmt, diffOrNull, toNum, isUnreadableAmount } from '../utils/currency.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { periodSuffix } from '../utils/dates.js';
import { resumenStats } from './resumenStats.js';
import {
  renderVerdict, renderTiles, renderIssues, renderChecks, renderResumenDetalle,
  mvClass, mvArrow, fmtSigned,
} from '../ui/resultBlocks.js';
import { estadoDeFila } from '../ui/tableTools.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { legajoDeDimension } from './neteoAsientoMarval.js';
import { unreadableText } from '../parsers/importesIlegibles.js';
import { sumColumn, totalDeControl } from './consolidate.js';
//
// Compara el Reporte de Rendimiento de M4 (por CC) contra la Contabilidad
// Desglosada (CONTA). Para cada CC, agrupa las filas de CONTA clasificando
// por CUENTA_CONTAB (categorías 1–4) y por ID_CONCEPTO (PROV. CCSS MES),
// suma DEBE − HABER y cruza contra el Rendimiento.
//
// Archivos:
//   - Rendimiento (rend_file)        — obligatorio
//   - Contabilidad Desglosada (CONTA) — obligatorio
//   - CC x Empleado                   — opcional, sobrescribe CC_NOMBRE de CONTA

// ── Configuración por defecto ────────────────────────────────────────────────
//
// Mapeo de CONTA → categorías del Rendimiento. Se puede sobrescribir por cliente
// pasando `mapping.rvaConfig` con la misma estructura. La UI del wizard expone
// un editor para que el usuario lo ajuste.

export const DEFAULT_RVA_CONFIG = {
  // CUENTA_CONTAB → categoría: arrays porque PROV. MES tiene varias
  cuentaCats: {
    precio:   ['5208001'],
    estimulo: ['5208006'],
    cargas:   ['5208005'],
    provMes:  ['5208007', '5208004', '5208003'],
  },
  // PROV. CCSS MES: lista plana de ID_CONCEPTO. La fila va EXCLUSIVAMENTE a provCcss
  // sumando (DEBE − HABER). Los signos salen naturalmente de DEBE/HABER en cada fila.
  provCcssConcepts: ['3572', '3672', '7292', '3576', '3676', '7289'],
  // FAL: la columna del Rendimiento se compara POR TOTAL contra las filas de este
  // concepto en esta cuenta (D-129). El asiento lo carga sin centro de costo, así
  // que por CC no hay contra qué. Hacen falta los dos: el mismo concepto tiene su
  // contrapartida en la cuenta de aportes, y sin la cuenta el neto daría cero.
  fal: { cuentas: ['1230013'], conceptos: ['6097'] },
  // Redirects de CC: nombres CONTA que se suman al CC equivalente de Rendimiento.
  ccRedirects: [
    { from: 'Finanzas',   to: 'Servicios Legales' },
    { from: 'Facilities', to: 'Administración' },
  ],
  // CC de la CONTA → área del Rendimiento, por CÓDIGO (ID_CENTRO_COSTO). Desde
  // 10-2026 la CONTA parte los centros en sub-centros con nombre propio
  // ("Asesoramiento BAN" es el 04.01): por nombre no matchean, por código sí.
  // `'04'` agarra `'04.01'`…`'04.08'` y también `'4'`; `'1'` NO agarra `'10'`
  // (ver `ccCodeSegments`). Es semilla, no identidad (D-035): una renumeración
  // del cliente se corrige desde la pantalla. El 01 (Finanzas 002/003) va a
  // Servicios Legales: lo confirmó Marval (D-101).
  ccCodeMap: [
    { code: '01', to: 'Servicios Legales' },
    { code: '3',  to: 'Administración' },
    { code: '04', to: 'Asesoramiento' },
    { code: '05', to: 'Contencioso' },
    { code: '6',  to: 'Marcas-Teconología-PI' },   // así, con el typo, lo nombra el Rendimiento
    { code: '7',  to: 'Marketing' },
    { code: '8',  to: 'Patentes' },
    { code: '9',  to: 'RRHH' },
    { code: '10', to: 'Servicios Comunes' },
    { code: '11', to: 'Servicios Legales' },
    { code: '12', to: 'Sistemas' },
  ],
  // Centros que no son un área sino gente repartida en varias (Directores): sus
  // filas van al área que diga el listado de CC x Empleado, persona por persona.
  // Con esta lista vacía, el listado pisa el CC de TODAS las filas, como antes.
  ccPorPersona: ['13'],
  // Legajos que el Rendimiento pone en un área distinta de la del asiento: sus
  // filas de la Contabilidad se comparan contra el área que diga acá, venga con
  // el centro que venga (D-103). Va vacía a propósito: el repo es público y no
  // puede llevar legajos de empleados de clientes. El analista lo carga una vez
  // desde el Paso 2 y queda guardado en la config del cliente.
  legajoAreas: [],
};

/**
 * La config que usa la corrida, con las claves que una config guardada ANTES
 * de que existieran no tiene (D-039: lo guardado gana). Clave ausente → la
 * semilla; clave presente, aunque sea `[]` → lo guardado tal cual. Sin esto, el
 * cliente que ya había guardado su config nunca vería la tabla por código.
 */
export function resolveRvaConfig(config) {
  const base = config || DEFAULT_RVA_CONFIG;
  const semilla = key => JSON.parse(JSON.stringify(DEFAULT_RVA_CONFIG[key]));
  return {
    ...base,
    ccCodeMap:    base.ccCodeMap    == null ? semilla('ccCodeMap')    : base.ccCodeMap,
    ccPorPersona: base.ccPorPersona == null ? semilla('ccPorPersona') : base.ccPorPersona,
    legajoAreas:  base.legajoAreas  == null ? semilla('legajoAreas')  : base.legajoAreas,
    fal:          base.fal          == null ? semilla('fal')          : base.fal,
  };
}

/**
 * El aviso del casillero de CC x Empleado en el Paso 2, ANTES de ejecutar: con
 * centros declarados "por persona" (Directores) el listado deja de ser opcional
 * —sin él, esos centros salen enteros como "sólo en CONTA" y sus importes
 * aparecen como diferencia en las áreas—. Devuelve `null` cuando no hay centros
 * por persona: ahí el listado sí es opcional y vale la frase de siempre.
 *
 * Dice también que alcanza con los legajos de esos centros: el listado sólo
 * pisa las filas de un centro "por persona" (D-101), así que no hace falta el
 * de toda la empresa.
 */
export function avisoSinListadoPorPersona(config) {
  const centros = (resolveRvaConfig(config).ccPorPersona || [])
    .map(c => String(c ?? '').trim()).filter(Boolean);
  if (centros.length === 0) return null;
  const uno = centros.length === 1;
  return `${uno ? 'El centro' : 'Los centros'} ${centros.join(', ')} se ${uno ? 'reparte' : 'reparten'} persona por persona con este listado. `
    + `Sin él ${uno ? 'sale entero' : 'salen enteros'} como «sólo en CONTA» y sus importes aparecen como diferencia en las áreas. `
    + `Alcanza con un listado que traiga sólo los legajos de ${uno ? 'ese centro' : 'esos centros'}.`;
}

/**
 * Un código de CC partido en segmentos, sin ceros a la izquierda en cada uno:
 * `'04.01'` → `['4', '1']`, `3` → `['3']`. `null` si no hay código.
 */
export function ccCodeSegments(v) {
  const segs = String(v ?? '').split('.').map(p => p.trim()).filter(Boolean)
    .map(p => p.replace(/^0+/, '') || '0');
  return segs.length ? segs : null;
}

/**
 * La entrada de la lista que corresponde a un código: la que tiene sus
 * segmentos como prefijo de los del código —por segmento, no por texto: `'1'`
 * no agarra `'10'`— y, entre varias, la más específica (más segmentos).
 * `entries` viene ordenado de más a menos segmentos (ver `buildIndexes`).
 */
function matchCcCode(entries, code) {
  const segs = ccCodeSegments(code);
  if (!segs) return null;
  return entries.find(e => e.segs.length <= segs.length && e.segs.every((s, i) => s === segs[i])) || null;
}

/**
 * Construye índices rápidos desde la config para uso en runRendVsAsiento.
 * Tolera config vacía/parcial.
 */
function buildIndexes(config) {
  const cuentaToCat = new Map();
  const cuentasRepetidas = new Map();   // cuenta → las categorías donde está cargada
  const provCcss    = new Set();
  const ccRedir     = new Map();   // normKey → normKey
  const ccRedirLbl  = new Map();   // normKey destino → label legible
  const ccPorCodigo = [];          // { code, segs, to } — más específico primero
  const porPersona  = [];          // { code, segs }

  for (const [catKey, codes] of Object.entries(config?.cuentaCats || {})) {
    for (const code of (codes || [])) {
      const c = String(code).trim();
      if (!c) continue;
      const antes = cuentaToCat.get(c);
      if (antes && antes !== catKey) cuentasRepetidas.set(c, [...(cuentasRepetidas.get(c) || [antes]), catKey]);
      cuentaToCat.set(c, catKey);
    }
  }
  for (const code of (config?.provCcssConcepts || [])) {
    const c = String(code).trim();
    if (c) provCcss.add(c);
  }
  for (const { from, to } of (config?.ccRedirects || [])) {
    const fk = normCCName(from);
    const tk = normCCName(to);
    if (fk && tk) {
      ccRedir.set(fk, tk);
      ccRedirLbl.set(tk, String(to).trim());
    }
  }
  for (const { code, to } of (config?.ccCodeMap || [])) {
    const segs = ccCodeSegments(code);
    const dest = norm(to);
    if (segs && dest) ccPorCodigo.push({ code: norm(code), segs, to: dest });
  }
  // `sort` es estable: a igual cantidad de segmentos, gana la que vino primero.
  ccPorCodigo.sort((a, b) => b.segs.length - a.segs.length);
  for (const code of (config?.ccPorPersona || [])) {
    const segs = ccCodeSegments(code);
    if (segs) porPersona.push({ code: norm(code), segs });
  }
  porPersona.sort((a, b) => b.segs.length - a.segs.length);
  return { cuentaToCat, cuentasRepetidas, provCcss, ccRedir, ccRedirLbl, ccPorCodigo, porPersona };
}

// ── Definición de columnas comparadas ────────────────────────────────────────

// Los colores `xl*` de estas categorías viven en `js/exports/contracts.js`
// (`rend_vs_tabu`/`rend_vs_asiento` comparten los de `rendVsTabu.js`). Los de
// PANTALLA ya no están acá: el tinte de cada banda lo pone la pieza compartida,
// que es lo que hace que la misma categoría salga del mismo color en los tres
// controles de Rendimiento y no de uno distinto por módulo.
const COLS = [
  { key: 'precio',   label: 'PRECIO',         rKey: 'rPrecio',   cKey: 'cPrecio',   dKey: 'dPrecio' },
  { key: 'estimulo', label: 'ASIG. ESTÍMULO', rKey: 'rEstimulo', cKey: 'cEstimulo', dKey: 'dEstimulo' },
  { key: 'cargas',   label: 'CARGAS SS',      rKey: 'rCargas',   cKey: 'cCargas',   dKey: 'dCargas' },
  { key: 'provMes',  label: 'PROV. MES',      rKey: 'rProvMes',  cKey: 'cProvMes',  dKey: 'dProvMes' },
  { key: 'provCcss', label: 'PROV. CCSS MES', rKey: 'rProvCcss', cKey: 'cProvCcss', dKey: 'dProvCcss' },
  { key: 'total',    label: 'COSTO TOTAL',    rKey: 'rTotal',    cKey: 'cTotal',    dKey: 'dTotal' },
];

// Las cinco categorías componentes, sin COSTO TOTAL (que es la suma de esas
// cinco): la comparten `summarizeRendVsAsiento`, la planilla y el resumen.
const COMPONENT_COLS = COLS.filter(c => c.key !== 'total');

// Mapa categoría → label legible
const CAT_LABELS = {
  precio:   'PRECIO',
  estimulo: 'ASIG. ESTÍMULO',
  cargas:   'CARGAS SS',
  provMes:  'PROV. MES',
};

/**
 * Convierte una config (DEFAULT_RVA_CONFIG-like) en filas de display para
 * el panel de mapeo. Cada fila trae { cat, entries: [{ code, type }] }.
 */
function configToDisplayBlocks(config) {
  const blocks = [];
  for (const [catKey, codes] of Object.entries(config?.cuentaCats || {})) {
    if (!codes || codes.length === 0) continue;
    blocks.push({
      cat: CAT_LABELS[catKey] || catKey,
      entries: codes.map(code => ({ code: String(code), type: 'cuenta' })),
    });
  }
  if (config?.provCcssConcepts?.length) {
    blocks.push({
      cat: 'PROV. CCSS MES',
      entries: config.provCcssConcepts.map(code => ({ code: String(code), type: 'concepto' })),
    });
  }
  // Sin completar con la semilla: una corrida guardada antes de que existiera el
  // cruce del FAL no lo usó.
  if (config?.fal) {
    blocks.push({
      cat: 'FAL (por total)',
      entries: [
        ...(config.fal.cuentas   || []).map(code => ({ code: String(code), type: 'cuenta' })),
        ...(config.fal.conceptos || []).map(code => ({ code: String(code), type: 'concepto' })),
      ],
    });
  }
  return blocks;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function norm(v) { return v != null ? String(v).trim() : ''; }


function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function normCCName(v) {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    || null;
}

// Normaliza código de CC: quita ceros iniciales → "0011" y "11" se comparan
// igual. Gemelo de `normCCCode` de rendVsTabu.js — este control matchea CONTA
// contra Rendimiento sólo por NOMBRE (no usa código), pero la clave de unidad
// para los cortes cruzados de 3b (specs/vista-estandar-resumen.md §4) tiene que
// coincidir byte a byte con la que arma Rendimiento vs Tabulado, el otro
// control de este lote con unidad 'cc'.
function normCCCode(v) {
  const s = String(v ?? '').trim().replace(/^0+/, '');
  return s || null;
}

// Qué cuenta como diferencia sale del monto del cliente (D-069). El chequeo de
// que el desglose sume el valor de la celda NO usa ese monto: eso no es una
// diferencia a revisar, es el control leyendo mal el archivo (ver más abajo).
const hasDiff = d => isDiff(d);

/** El desglose contra el valor de la celda: cuadre interno, siempre al centavo. */
const CUADRE_EPS = 0.01;

/** Por debajo de medio centavo un importe movido se lee como cero: esa categoría no se muestra en el aviso. */
const MEDIO_CENTAVO = 0.005;

// ── Qué se comparó y qué no ───────────────────────────────────────────────────
//
// Un centro que está en UN SOLO archivo, con importe, es una diferencia (D-140).
// Lo que quedó sin comparar por otro motivo (una columna del Rendimiento sin
// indicar, un centro que se reparte por persona y no se pudo repartir) no es
// diferencia, pero tampoco puede salir en verde. Todo sale de las filas y no de
// los conteos guardados: una corrida vieja decía «0 sin datos en CONTA» aunque
// le faltara el centro.

/** ¿El centro del Rendimiento no está en la Contabilidad? */
const sinConta = r => !r.soloEnConta && (r.sinContaData || r.cTotal == null);

/** Los centros que están sólo en la Contabilidad, con la forma de una fila de la Planilla. */
function filasSoloEnConta(results) {
  // Un centro «por persona» que no se pudo repartir no falta en el Rendimiento:
  // faltan sus legajos en el listado de CC x Empleado, y para eso está el aviso (D-101).
  const porRepartir = new Set((results.avisosReparto || []).map(a => normCCName(a.ccNombre)).filter(Boolean));
  return (results.ccsSoloEnConta || []).map(o => {
    const fila = { ccCode: '', ccName: o.ccName, soloEnConta: true, sinRepartir: porRepartir.has(normCCName(o.ccName)) };
    for (const c of COLS) { fila[c.rKey] = null; fila[c.cKey] = o[c.cKey]; fila[c.dKey] = null; }
    return fila;
  });
}

/** ¿Tiene importe en el único archivo donde está? */
/** Trae algo: un importe, o uno del Rendimiento que no se pudo leer. */
const tieneImporte = r => COMPONENT_COLS.some(c => hasDiff(r[c.cKey]) || hasDiff(r[c.rKey]) || r.rendSinLeer?.includes(c.key));

const faltaDeUnLado = r => (sinConta(r) || (r.soloEnConta && !r.sinRepartir)) && tieneImporte(r);

const tieneDiferencia = r => faltaDeUnLado(r) || COMPONENT_COLS.some(c => hasDiff(r[c.dKey]));

/** ¿Alguna fila de la Contabilidad de esa categoría trae un importe que no se pudo leer? */
const sinLeer = (r, c) => !!r.catsSinLeer?.includes(c.key);

/**
 * Las categorías que no se pudieron restar: la Contabilidad la trae y el Rendimiento no (sin la columna, o con
 * la celda vacía), o uno de los dos trae un importe ilegible y lo que suma está incompleto.
 */
function categoriasSinComparar(r) {
  if (r.soloEnConta || sinConta(r)) return [];
  return COMPONENT_COLS.filter(c => sinLeer(r, c) || r.rendSinLeer?.includes(c.key) || (r[c.dKey] == null && Math.abs(r[c.cKey] ?? 0) > CUADRE_EPS));
}

/** El estado de un centro en la Planilla. `cruce` en `false`: no se comparó ninguno, así que nada es diferencia. */
function estadoDeCentro(r, cruce) {
  if (cruce && faltaDeUnLado(r)) return 'conDif';
  const faltan = categoriasSinComparar(r);
  // Una categoría sin importe de ningún lado no cuenta: no hay nada que comparar.
  return estadoDeFila(COMPONENT_COLS.filter(c => r[c.dKey] != null || faltan.includes(c)).map(c => r[c.dKey]));
}

/** Los centros de los dos archivos y sus conteos: los comparten la tarjeta, el Detalle y el semáforo. */
function contarCentros(results) {
  const soloConta = filasSoloEnConta(results);
  // Un centro de la Contabilidad en cero no es un caso: se ve en la Planilla y no se cuenta.
  const soloConImporte = soloConta.filter(tieneImporte);
  const enLosDos = results.rows.filter(r => !sinConta(r));
  const comparados = enLosDos.filter(r => COMPONENT_COLS.some(c => r[c.dKey] != null)).length;
  const cruce = comparados > 0;
  // Los que no se pudieron repartir por persona no son un área del Rendimiento: no
  // entran en la cuenta de centros, sólo impiden el verde.
  const todas = [...results.rows, ...soloConImporte.filter(r => !r.sinRepartir)];
  return {
    cruce, comparados,
    enLosDos:    enLosDos.length,
    total:       todas.length,
    filas:       [...results.rows, ...soloConta],
    conDif:      cruce ? todas.filter(tieneDiferencia) : [],
    sinDif:      todas.filter(r => ['centavo', 'margen'].includes(estadoDeCentro(r, cruce))).length,
    sinConta:    results.rows.filter(sinConta).length,
    faltaEnConta: results.rows.filter(r => sinConta(r) && tieneImporte(r)).length,
    soloConta:   soloConImporte.filter(r => !r.sinRepartir),
    sinRepartir: soloConImporte.filter(r => r.sinRepartir),
    incompletos: results.rows.filter(r => categoriasSinComparar(r).length > 0).length,
  };
}

/** Los centros que cuentan como diferencia por estar en un solo archivo, para agruparlos en `motivos.js`. */
export const soloDeUnLadoRendVsAsiento = results => contarCentros(results).conDif.filter(faltaDeUnLado);

const sumaConta = filas => filas.reduce((s, r) => s + (r.cTotal ?? 0), 0);

/** Lo que impide el verde sin ser una diferencia, dicho corto para el titular. */
const pendientes = (n, avisos) => [
  ...(n.incompletos > 0 ? [`${n.incompletos} con algo sin comparar`] : []),
  ...(n.sinRepartir.length > 0 ? [`${fmt(sumaConta(n.sinRepartir))} de ${n.sinRepartir.map(r => r.ccName).join(', ')} sin repartir`] : []),
  ...(avisos.length > 0 && n.incompletos === 0 ? ['quedó algo sin comparar'] : []),
];

/** Por qué no se comparó nada, con qué revisar. */
const motivoSinComparar = n => n.enLosDos === 0
  ? 'Ningún centro de costo del Rendimiento coincide con los de la Contabilidad. Revisá que sean los archivos '
    + 'correctos y la columna de centro de costo, o indicá en el Paso 2 a qué área va cada centro.'
  : 'No se pudo comparar ningún importe del Rendimiento contra la Contabilidad. Revisá las columnas elegidas al '
    + 'cargar los archivos.';

// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// La unidad es el CENTRO DE COSTO, como en Rendimiento vs Tabulado. Cada CC se
// abre en una instancia por CATEGORÍA con diferencia (§4 de la spec: "las 5
// categorías"), nunca COSTO TOTAL —es la suma de esas cinco—, con el mismo
// motivo que ya usa `summarizeRendVsAsiento`.
function instanciasPorCategoriaRva(rows) {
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
 * La clave de unidad para los cortes cruzados de 3b. Igual criterio que
 * `ccKeyRvt` de rendVsTabu.js: nombre primero (este control matchea CONTA
 * contra Rendimiento sólo por nombre), código como respaldo — así las dos
 * claves coinciden byte a byte para el mismo centro de costo.
 */
function ccKeyRva(i) {
  return normCCName(i.ccName) || normCCCode(i.ccCode) || null;
}

function resumenDelRendVsAsiento(results) {
  const instancias = instanciasPorCategoriaRva(results.rows);

  const resumen = resumenStats({
    unit: 'cc',
    tolerance: currentTolerance(),
    rows: instancias,
    diff: (i) => i.dif,
    key: ccKeyRva,
    unitLabel: (i) => i.ccName || i.ccCode,
    cause: (i) => ({ key: i.cat.key, label: i.cat.label }),
    // `legajo` es el campo genérico del tablero para el buscador y el link
    // "ficha →"; acá lleva el código de CC (este control no tiene ficha propia
    // todavía, así que el link no se dibuja, pero el buscador lo usa igual).
    top: (i) => ({ legajo: i.ccCode, nombre: i.ccName, rubro: i.cat.label }),
    bridge: results.bridge || null,
    // Este control no trae empresa: la unidad ya es el centro de costo.
    notApplicable: ['group'],
  });
  return conUnidadesDeUnSoloLado(resumen, {
    rows: contarCentros(results).conDif.filter(faltaDeUnLado), key: ccKeyRva, unitLabel: i => i.ccName || i.ccCode,
  });
}

// ── Drill-down (zoom de celdas CONTA) ────────────────────────────────────────

/**
 * Arma el desglose de una celda CONTA: filtra el detalle por CC y categoría,
 * agrupa por concepto (CUENTA_CONTAB + ID_CONCEPTO) y, dentro de cada concepto,
 * suma por empleado. Es el equivalente al doble click de una tabla dinámica.
 *
 * @param {Array} detalle  — filas clasificadas de runRendVsAsiento (results.meta.detalle)
 * @param {Object} filtro
 * @param {string|Set|null} filtro.ccKey — CC normalizado con normCCName(), o Set de varios.
 *                                          null = todos los CCs
 * @param {string|null} filtro.catLabel  — label de categoría ('PRECIO', …). null = todas
 * @returns {Array} conceptos ordenados por |neto| desc:
 *   { cuentaContab, nCuentaContable, idConcepto, nombreLargo, debe, haber, neto, asientos,
 *     empleados: [{ idEmpleado, nombre, debe, haber, neto, asientos }] }
 */
export function buildDrillRollup(detalle, { ccKey = null, catLabel = null } = {}) {
  const conceptos = new Map();

  for (const d of (detalle || [])) {
    // ccKey puede faltar en runs guardados antes de esta versión — fallback al nombre
    const dKey = d.ccKey || normCCName(d.ccRendimiento);
    if (ccKey instanceof Set) {
      if (!ccKey.has(dKey)) continue;
    } else if (ccKey && dKey !== ccKey) {
      continue;
    }
    if (catLabel && d.categoria !== catLabel) continue;

    const k = `${d.cuentaContab}|${d.idConcepto}`;
    let c = conceptos.get(k);
    if (!c) {
      c = {
        cuentaContab:    d.cuentaContab,
        nCuentaContable: d.nCuentaContable,
        idConcepto:      d.idConcepto,
        nombreLargo:     d.nombreLargo,
        debe: 0, haber: 0, neto: 0, asientos: 0,
        empleados: new Map(),
      };
      conceptos.set(k, c);
    }
    c.debe += d.debe; c.haber += d.haber; c.neto += d.neto; c.asientos++;

    const empId = d.idEmpleado || '(sin empleado)';
    let e = c.empleados.get(empId);
    if (!e) {
      e = { idEmpleado: d.idEmpleado, nombre: d.empleadoNombre || '', debe: 0, haber: 0, neto: 0, asientos: 0 };
      c.empleados.set(empId, e);
    }
    if (!e.nombre && d.empleadoNombre) e.nombre = d.empleadoNombre;
    e.debe += d.debe; e.haber += d.haber; e.neto += d.neto; e.asientos++;
  }

  return [...conceptos.values()]
    .map(c => ({
      ...c,
      empleados: [...c.empleados.values()].sort((a, b) => Math.abs(b.neto) - Math.abs(a.neto)),
    }))
    .sort((a, b) => Math.abs(b.neto) - Math.abs(a.neto));
}

/**
 * Abre el modal de zoom para una celda CONTA (CC × categoría, o totales).
 * @param {Object} opts
 * @param {Array}  opts.detalle  — results.meta.detalle
 * @param {string|null} opts.ccKey — CC normalizado; null = todos (fila TOTAL GENERAL)
 * @param {string} opts.catKey    — clave de columna ('precio', …, 'total')
 * @param {string} opts.ccLabel   — texto a mostrar en el título
 * @param {number|null} opts.cellValue — valor de la celda, para validar la suma
 */
function openDrillModal({ detalle, ccKey, catKey, ccLabel, cellValue }) {
  // 'total' muestra las 5 categorías en secciones; las demás, una sola
  const cats = catKey === 'total'
    ? COLS.filter(c => c.key !== 'total')
    : COLS.filter(c => c.key === catKey);

  const fmtInt = v => v.toLocaleString('es-AR');

  const empTableHtml = (empleados) => `
    <table class="data-table data-table--compact" style="margin:var(--sp-2) 0 var(--sp-1);">
      <thead>
        <tr>
          <th>Legajo</th>
          <th>Apellido y Nombre</th>
          <th style="text-align:right;">Debe</th>
          <th style="text-align:right;">Haber</th>
          <th style="text-align:right;">Neto</th>
          <th style="text-align:right;">Asientos</th>
        </tr>
      </thead>
      <tbody>
        ${empleados.map(e => `
          <tr>
            <td style="font-family:monospace;white-space:nowrap;">${esc(e.idEmpleado || '—')}</td>
            <td>${esc(e.nombre || '')}</td>
            <td style="text-align:right;">${fmt(e.debe)}</td>
            <td style="text-align:right;">${fmt(e.haber)}</td>
            <td style="text-align:right;font-weight:600;">${fmt(e.neto)}</td>
            <td style="text-align:right;color:var(--color-text-muted);">${fmtInt(e.asientos)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  const conceptBlockHtml = (c) => `
    <details style="border:1px solid var(--color-border);border-radius:var(--radius-sm);margin-bottom:var(--sp-2);background:var(--color-bg);">
      <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-3);user-select:none;">
        <span style="color:var(--accion);">▸</span>
        <span style="font-family:monospace;white-space:nowrap;">${esc(c.cuentaContab || '—')}${c.idConcepto ? ` · ${esc(c.idConcepto)}` : ''}</span>
        <span style="flex:1;color:var(--color-text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.nombreLargo || c.nCuentaContable || '')}</span>
        <span style="white-space:nowrap;font-weight:600;">${fmt(c.neto)}</span>
        <span style="white-space:nowrap;color:var(--color-text-muted);font-size:var(--text-sm);">${fmtInt(c.empleados.length)} empl. · ${fmtInt(c.asientos)} asien.</span>
      </summary>
      <div style="padding:0 var(--sp-3) var(--sp-2);overflow-x:auto;">
        ${empTableHtml(c.empleados)}
      </div>
    </details>
  `;

  let grandTotal = 0;
  const sectionsHtml = cats.map(col => {
    const conceptos = buildDrillRollup(detalle, { ccKey, catLabel: col.label });
    if (conceptos.length === 0) return '';
    const subTotal = conceptos.reduce((s, c) => s + c.neto, 0);
    grandTotal += subTotal;
    const header = cats.length > 1
      ? `<div class="rva-drill__cat">
           <span>${esc(col.label)}</span><span>${fmt(subTotal)}</span>
         </div>`
      : '';
    return header + conceptos.map(conceptBlockHtml).join('');
  }).join('');

  // Aviso defensivo: la suma del desglose debería coincidir con el valor de la
  // celda. Es un cuadre del propio control, no un hallazgo del analista: mide
  // siempre con el centavo, no con el monto de diferencia del cliente.
  const mismatch = (cellValue !== null && cellValue !== undefined && Math.abs(grandTotal - cellValue) > CUADRE_EPS)
    ? `<div class="alert alert--warning" style="margin:0 0 var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">
         ⚠ La suma del desglose (${fmt(grandTotal)}) no coincide con el valor de la celda (${fmt(cellValue)}).
       </div>`
    : '';

  const catTitle = catKey === 'total' ? 'COSTO TOTAL' : (cats[0]?.label || '');

  const overlay = document.createElement('div');
  // El velo sale del token y no de un negro escrito acá: en Oscuro necesita más
  // cuerpo (un negro al 45 % sobre un fondo casi negro no separa el modal del
  // resto), y eso ya lo resuelve `--overlay-bg`.
  overlay.style.cssText = 'position:fixed;inset:0;background:var(--overlay-bg);z-index:var(--z-modal);'
    + 'display:flex;align-items:center;justify-content:center;padding:var(--sp-4);';
  overlay.innerHTML = `
    <div style="background:var(--color-bg);border-radius:var(--radius-md);box-shadow:var(--shadow-md);max-width:min(980px,96vw);width:100%;max-height:88vh;display:flex;flex-direction:column;overflow:hidden;" role="dialog" aria-modal="true">
      <div style="display:flex;align-items:center;gap:var(--sp-3);padding:var(--sp-3) var(--sp-4);border-bottom:1px solid var(--color-border);background:var(--color-surface);">
        <div style="flex:1;min-width:0;">
          <div style="font-weight:var(--fw-semibold);">${esc(ccLabel)} — ${esc(catTitle)}</div>
          <div style="font-size:var(--text-sm);color:var(--color-text-muted);">CONTA: <strong>${fmt(grandTotal)}</strong> · click en un concepto para ver los empleados</div>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" data-drill-close style="font-size:1.1em;line-height:1;">✕</button>
      </div>
      <div style="padding:var(--sp-3) var(--sp-4);overflow-y:auto;">
        ${mismatch}
        ${sectionsHtml || '<p class="text-muted">Sin filas de CONTA para esta celda.</p>'}
      </div>
    </div>
  `;

  const close = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };

  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelector('[data-drill-close]').addEventListener('click', close);
  document.addEventListener('keydown', onKey);

  // Con la planilla ampliada, primero se sale: el detalle no va encima de otra ventana.
  document.querySelector('.js-rb-expand[aria-pressed="true"]')?.click();
  document.body.appendChild(overlay);
}

// ── Panel de mapeo (visible en Archivos y en Resultados) ─────────────────────

/**
 * La tabla por código de CC y los centros que se reparten por persona, tal
 * como se aplicaron. La comparten el panel de mapeo y el de cuentas utilizadas
 * de Resultados. Vacío si la config no trae ninguna de las dos.
 */
function ccPorCodigoHtml(config) {
  // Sin `resolveRvaConfig` a propósito: una corrida guardada antes de que
  // existiera la tabla por código no la aplicó, y mostrarle la semilla sería
  // afirmar algo que no pasó.
  const cfg = config || {};
  const porCodigo = (cfg.ccCodeMap || []).filter(e => norm(e?.code) && norm(e?.to));
  const porPersona = (cfg.ccPorPersona || []).map(norm).filter(Boolean);
  if (porCodigo.length === 0 && porPersona.length === 0) return '';
  const lista = porCodigo.length === 0 ? '' : `
    <p style="margin:var(--sp-3) 0 var(--sp-2);font-size:var(--text-sm);font-weight:var(--fw-semibold);">Centro de costo de la Contabilidad → área del Rendimiento (por código)</p>
    <ul style="margin:0;padding-left:var(--sp-5);font-size:var(--text-sm);line-height:1.8;">
      ${porCodigo.map(e => `<li><code>${esc(e.code)}</code> en CONTA → <code>${esc(e.to)}</code> en Rendimiento</li>`).join('')}
    </ul>`;
  const persona = porPersona.length === 0 ? '' : `
    <p style="margin:var(--sp-3) 0 0;font-size:var(--text-sm);">
      <span style="font-weight:var(--fw-semibold);">Se reparten persona por persona (con el listado de CC x Empleado):</span>
      ${porPersona.map(c => `<code>${esc(c)}</code>`).join(', ')}
    </p>`;
  return lista + persona;
}

/**
 * Renderiza un panel informativo con el mapeo de CONTA → Rendimiento.
 * @param {HTMLElement} container - dónde insertar el panel
 * @param {Object} opts
 * @param {Object} opts.accountNames - mapeo opcional CUENTA_CONTAB → nombre legible
 *                                     (ej: '5208001' → 'REMUNERACIONES'). Si no se
 *                                     pasa, solo se muestra el código.
 * @param {boolean} opts.openByDefault - si el <details> arranca abierto
 */
export function renderRendVsAsientoMappingPanel(container, { accountNames = {}, conceptNames = {}, config = DEFAULT_RVA_CONFIG, openByDefault = true } = {}) {
  const ccRedirRows = (config?.ccRedirects || []).map(({ from, to }) => ({ from, to }));

  const categoryRows = configToDisplayBlocks(config).map(({ cat, entries }) => {
    const items = entries.map(e => {
      const name = e.type === 'cuenta'
        ? (accountNames[e.code] || '')
        : (conceptNames[e.code] || '');
      return { code: e.code, name, type: e.type, sign: '' };
    });
    return { cat, items };
  });

  const itemHtml = it => {
    const signColor = it.sign === '−'
      ? 'color:var(--color-danger);'
      : it.sign === '+'
        ? 'color:var(--color-match-exact, green);'
        : '';
    const nameSuffix = it.name
      ? ` <span style="color:var(--color-text-muted);">— ${esc(it.name)}</span>`
      : '';
    const prefix = it.type === 'concepto' ? 'ID_CONCEPTO ' : '';
    return `<span style="display:inline-block;padding:2px 8px;margin:2px 4px 2px 0;background:var(--color-bg-subtle);border:1px solid var(--color-border);border-radius:var(--radius-sm);font-family:monospace;font-size:var(--text-sm);${signColor}">${esc(prefix)}${esc(it.sign)}${esc(it.code)}${nameSuffix}</span>`;
  };

  const categoryRowsHtml = categoryRows.map(({ cat, items }) => `
    <tr>
      <td style="padding:6px 10px;border:1px solid var(--color-border);font-weight:var(--fw-semibold);white-space:nowrap;vertical-align:top;background:var(--color-bg-subtle);">${esc(cat)}</td>
      <td style="padding:6px 10px;border:1px solid var(--color-border);">${items.map(itemHtml).join('')}</td>
    </tr>
  `).join('');

  const ccRedirHtml = ccRedirRows.length === 0
    ? ''
    : `
      <p style="margin:var(--sp-3) 0 var(--sp-2);font-size:var(--text-sm);font-weight:var(--fw-semibold);">Mapeo de Centro de Costo (CONTA → Rendimiento)</p>
      <ul style="margin:0;padding-left:var(--sp-5);font-size:var(--text-sm);line-height:1.8;">
        ${ccRedirRows.map(r => `<li><code>${esc(r.from)}</code> en CONTA → <code>${esc(r.to)}</code> en Rendimiento</li>`).join('')}
      </ul>
    `;

  const details = document.createElement('details');
  if (openByDefault) details.open = true;
  details.style.cssText = 'margin-top:var(--sp-3);';
  details.innerHTML = `
    <summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--fw-semibold);color:var(--accion);list-style:none;display:flex;align-items:center;gap:var(--sp-2);user-select:none;padding:var(--sp-2) 0;">
      <span class="js-rva-arrow">▾</span> Cómo se mapea CONTA a Rendimiento
    </summary>
    <div style="padding:var(--sp-3) var(--sp-4);background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-md);">
      <p style="margin:0 0 var(--sp-3);font-size:var(--text-sm);color:var(--color-text-muted);">
        Cada fila de la Contabilidad Desglosada se clasifica según su <code>CUENTA_CONTAB</code>
        (o <code>ID_CONCEPTO</code> en el caso de PROV. CCSS MES). Por cada CC se suma <code>DEBE − HABER</code>
        y el total se compara contra la columna correspondiente del Rendimiento.
      </p>
      <table style="border-collapse:collapse;width:100%;font-size:var(--text-sm);">
        <thead>
          <tr>
            <th style="padding:6px 10px;border:1px solid var(--color-border);background:var(--color-bg-subtle);text-align:left;">Categoría</th>
            <th style="padding:6px 10px;border:1px solid var(--color-border);background:var(--color-bg-subtle);text-align:left;">Cuentas / Conceptos</th>
          </tr>
        </thead>
        <tbody>${categoryRowsHtml}</tbody>
      </table>
      ${ccRedirHtml}
      ${ccPorCodigoHtml(config)}
      <p style="margin:var(--sp-3) 0 0;font-size:var(--text-sm);color:var(--color-text-muted);font-style:italic;">
        Estos códigos son fijos según el plan de cuentas estándar de M4. Si en tu caso son distintos, avisanos.
      </p>
    </div>
  `;
  container.appendChild(details);
}

// ── Editor de configuración ──────────────────────────────────────────────────
//
// "Clasificación por cuenta contable" (pantalla 9 del rediseño) vive en
// `js/ui/rendVsAsientoConfigEditor.js`, con el resto de los editores del Paso 2:
// es pantalla, no cálculo. Acá quedan la config por defecto y el panel de sólo
// lectura que se muestra en resultados.

// ── Consolidación del Rendimiento por CC ─────────────────────────────────────

/** Suma respetando que `null` no es `0`: `null` sólo si los dos lados lo son. */
function sumNullable(a, b) {
  if (a === null) return b;
  if (b === null) return a;
  return a + b;
}

const REND_CATS = [
  ['precio',   'precioColumn'],
  ['estimulo', 'estimuloColumn'],
  ['cargas',   'cargasColumn'],
  ['provMes',  'provMesColumn'],
  ['provCcss', 'provCcssColumn'],
  ['fal',      'falColumn'],
];

/**
 * Un renglón por centro de costo del Rendimiento, sumando cada categoría de
 * todas las filas del CC (D-109: el mes puede venir en varios archivos y un CC
 * puede repetirse entre ellos). La clave es la misma con la que se busca el CC
 * en CONTA (`normCCName` del nombre), así que dos filas que matchearían el
 * mismo grupo de CONTA quedan en un solo renglón.
 *
 * - Una categoría es `null` sólo si ninguna fila del CC trajo valor; si alguna
 *   trajo, es la suma de las que trajeron. Si una celda no se puede leer, la
 *   categoría entera queda en `null` (y en `sinLeer`): la suma del resto sería de menos.
 * - Código y nombre: los del primer archivo que los trae (el primero no vacío).
 * - Las filas sin nombre ni código y las de "total" se saltean, como siempre.
 * - Una fila con código pero sin nombre no matchea con CONTA (que se busca por
 *   nombre): se agrupa por código, sin mezclarse con ningún CC con nombre.
 *
 * @returns {Array<{ ccCode: string, ccName: string, precio: number|null,
 *   estimulo: number|null, cargas: number|null, provMes: number|null, provCcss: number|null,
 *   fal: number|null, sinLeer: string[] }>}
 */
export function consolidateRendByCC(rendRows, rm) {
  const byKey = new Map();
  for (const rRow of rendRows || []) {
    const ccCode = norm(rRow[rm.ccCodeColumn]);
    const ccName = norm(rRow[rm.ccNameColumn]);
    if (!ccName && !ccCode) continue;
    if (ccName.toLowerCase().startsWith('total')) continue;

    const key = normCCName(ccName) ?? `\u0000codigo:${normCCCode(ccCode)}`;
    let g = byKey.get(key);
    if (!g) {
      g = { ccCode: '', ccName: '', precio: null, estimulo: null, cargas: null, provMes: null, provCcss: null, fal: null, sinLeer: [] };
      byKey.set(key, g);
    }
    if (!g.ccCode && ccCode) g.ccCode = ccCode;
    if (!g.ccName && ccName) g.ccName = ccName;
    for (const [cat, col] of REND_CATS) {
      if (isUnreadableAmount(rRow[rm[col]])) g.sinLeer.push(cat);
      g[cat] = sumNullable(g[cat], toNum(rRow[rm[col]]));
    }
  }
  for (const g of byKey.values()) for (const cat of g.sinLeer) g[cat] = null;
  return [...byKey.values()];
}

// ── FAL por total (D-129) ─────────────────────────────────────────────────────

/** ¿La fila de CONTA es del FAL? Tiene que coincidir la cuenta Y el concepto. */
function filtroFal(config) {
  const lista = v => new Set((v || []).map(norm).filter(Boolean));
  const cuentas   = lista(config?.fal?.cuentas);
  const conceptos = lista(config?.fal?.conceptos);
  return row => cuentas.has(norm(row.cuenta_contab)) && conceptos.has(norm(row.id_concepto));
}

/**
 * El cruce del FAL: el total de la columna del Rendimiento contra el neto
 * (Debe − Haber) de sus filas en CONTA. `null` = ese lado no lo trae, y ahí no
 * hay diferencia sino un aviso con qué revisar. Devuelve `null` si el mes no
 * tiene FAL en ninguno de los dos lados (los meses anteriores a que existiera).
 *
 * @returns {null | { rend: number|null, conta: number|null, dif: number|null,
 *   filas: number, donde: string, aviso: string|null }}
 */
function cruzarFal({ rend, conta, filas, config, ilegibles = [] }) {
  const rendTiene = rend !== null && Math.abs(rend) >= MEDIO_CENTAVO;
  if (conta === null && !rendTiene) return null;

  const cuentas   = (config.fal?.cuentas   || []).map(norm).filter(Boolean);
  const conceptos = (config.fal?.conceptos || []).map(norm).filter(Boolean);
  const donde = `concepto ${conceptos.join(', ') || '(sin indicar)'} en la cuenta ${cuentas.join(', ') || '(sin indicar)'}`;
  let aviso = null;
  if (ilegibles.length > 0) {
    conta = null;
    aviso = `El FAL de la Contabilidad (${donde}) trae ${unreadableText(ilegibles)}: no se comparó. `
      + 'Corregilo en el archivo y volvé a subirlo.';
  } else if (conta === null) {
    aviso = `El Rendimiento trae FAL por ${fmt(rend)} y en la Contabilidad no hay filas del ${donde}: `
      + 'no se comparó. Revisá la cuenta y el concepto del FAL en el Paso 2, o si el asiento lo trae.';
  } else if (rend === null) {
    aviso = `La Contabilidad trae FAL por ${fmt(conta)} (${donde}) y el Rendimiento no tiene indicada la columna FAL, `
      + 'vino vacía o trae un valor que no se puede leer: no se comparó. Revisala en el archivo o elegila en el Paso 2, y volvé a correr.';
  }
  return { rend, conta, dif: diffOrNull(conta, rend), filas, donde, aviso };
}

// ── runRendVsAsiento ──────────────────────────────────────────────────────────

export function runRendVsAsiento(rendRows, _tabRows, mapping) {
  const rm        = mapping.rend || {};
  const contaRows = mapping.contaRows || [];
  const ccXEeRows = mapping.ccXEeRows || [];
  const config    = resolveRvaConfig(mapping.rvaConfig);
  // El override de CC x Empleado cruza legajos entre dos archivos del cliente,
  // así que usa la clave de legajo del cliente y no `trim` a secas (D-038): con
  // un archivo que rellena con ceros y otro que no, el override no se aplicaba y
  // el CC caía al del asiento sin ningún aviso.
  const legajoKeyOf = makeLegajoKey(mapping.legajoKeyMode);
  const { cuentaToCat, cuentasRepetidas, provCcss, ccRedir, ccRedirLbl, ccPorCodigo, porPersona } = buildIndexes(config);

  if (!rendRows?.length)  return { error: 'No hay datos del Reporte de Rendimiento.' };
  // Las filas sin centro (`sin_cc`) no alcanzan: sin ninguna con centro no hay cruce.
  if (!contaRows?.some(r => !r.sin_cc)) return { error: 'No hay datos de Contabilidad Desglosada (CONTA).' };

  // Mapa de override por ID_EMPLEADO → CENTRO_COSTO (CC x Empleado opcional)
  const ccOverride = new Map();
  for (const r of ccXEeRows) {
    const emp = legajoKeyOf(r.id_empleado);
    const cc  = norm(r.centro_costo);
    if (emp && cc) ccOverride.set(emp, cc);
  }
  const hasOverride = ccOverride.size > 0;
  // Con centros "por persona" declarados, el listado pisa SÓLO las filas de esos
  // centros. Pisar todo, con el listado completo de la empresa subido, taparía
  // diferencias reales: un legajo que la Contabilidad tiene en un área y el
  // Rendimiento en otra tiene que seguir saltando. Sin centros declarados, el
  // listado pisa todas las filas, como siempre.
  const overrideTodo = porPersona.length === 0;

  // Las filas de un centro "por persona" que no se pudieron repartir: no se
  // completan con nada (quedan con su CC_NOMBRE y salen "sólo en CONTA"), pero
  // tampoco pasan en silencio — van como aviso. centro → { ccNombre, legajos }
  const sinRepartir = new Map();

  // Legajos que el Rendimiento pone en otra área (D-103): legajo → la regla. El
  // legajo se compara con la clave del cliente, así '007' y '7' son el
  // mismo. Si un legajo aparece dos veces en la lista, vale la primera.
  const porLegajo = new Map();
  for (const e of (config.legajoAreas || [])) {
    const k = legajoKeyOf(e?.legajo);
    const toKey = normCCName(e?.to);
    if (k && toKey && !porLegajo.has(k)) {
      porLegajo.set(k, { legajo: norm(e.legajo), to: norm(e.to), toKey, motivo: norm(e?.motivo) });
    }
  }
  // Qué pasó con cada legajo de la lista: cuántas filas tuvo, cuántas ya venían
  // en el área destino y cuántas eran de un centro que se reparte por persona.
  const usoRegla = new Map();      // legajo → { filas, enDestino, porPersona }
  const movidos  = new Map();      // legajo → lo que se movió (para el Resumen)
  const porArea  = new Map();      // área → { entran: Map, salen: Map } (para la Planilla)
  const usoDe = k => {
    if (!usoRegla.has(k)) usoRegla.set(k, { filas: 0, enDestino: 0, porPersona: 0 });
    return usoRegla.get(k);
  };
  const areaDe = k => {
    if (!porArea.has(k)) porArea.set(k, { entran: new Map(), salen: new Map() });
    return porArea.get(k);
  };

  // ── Agrupar CONTA por CC × categoría ─────────────────────────────────────
  const contaGroups  = new Map();   // nameKey → bucket
  const accountNames = new Map();   // cuenta_contab code → N_CUENTA_CONTABLE
  const conceptNames = new Map();   // id_concepto code → NOMBRE_LARGO
  const detalle      = [];          // toda fila clasificada (para Excel de auditoría)
  let noCategorizadas = 0;

  // Mapa categoría interna → label legible (para el detalle)
  const CAT_LABEL = Object.fromEntries(COLS.map(c => [c.key, c.label]));

  // El FAL se junta aparte y antes de mirar el centro: viene sin CC.
  const esFal = filtroFal(config);
  let falConta = null, falFilas = 0;
  const falIlegibles   = [];   // celdas del FAL que no se pudieron leer
  const contaIlegibles = [];   // las de las categorías que se comparan por centro

  for (const row of contaRows) {
    if (esFal(row)) {
      falConta = (falConta ?? 0) + (toNum(row.debe) ?? 0) - (toNum(row.haber) ?? 0);
      falFilas += row.filas ?? 1;
      falIlegibles.push(...(row.unreadable || []));
      continue;
    }
    // Lo que el asiento trae sin centro de costo no se compara por centro. Llega
    // sumado por cuenta y concepto (ver `parseConta`) sólo para el FAL.
    if (row.sin_cc) continue;
    const empleado = legajoKeyOf(row.id_empleado);
    const ccNombre = norm(row.cc_nombre);
    const enListado = hasOverride && empleado && ccOverride.has(empleado);

    // A qué área del Rendimiento va la fila, en este orden: (a) el listado de
    // CC x Empleado, si el centro se reparte por persona (o, sin centros por
    // persona, para todas las filas, como siempre); (b) la tabla por código de
    // CC; (c) el CC_NOMBRE tal cual, con los redirects por nombre.
    const centroPersona = overrideTodo ? null : matchCcCode(porPersona, row.id_centro_costo);
    let ccRaw, porCodigo = null, noRepartida = false;
    if (enListado && (overrideTodo || centroPersona)) {
      ccRaw = ccOverride.get(empleado);
    } else {
      if (centroPersona) {
        noRepartida = true;
        const k = centroPersona.code;
        if (!sinRepartir.has(k)) sinRepartir.set(k, { code: k, ccNombre, legajos: new Set() });
        sinRepartir.get(k).legajos.add(empleado || '(sin legajo)');
      } else {
        porCodigo = matchCcCode(ccPorCodigo, row.id_centro_costo);
      }
      ccRaw = porCodigo ? porCodigo.to : ccNombre;
    }

    const origKey = ccRaw ? normCCName(ccRaw) : null;

    // Aplicar redirect de CC según la config. Lo que se tradujo por código ya
    // es el nombre del Rendimiento: no pasa por los redirects. Lo que no se pudo
    // repartir por persona tampoco: el aviso dice que sale entero como "sólo en
    // CONTA", y un redirect lo escondería adentro de un área.
    let nameKey = !origKey ? null
      : ((porCodigo || noRepartida) ? origKey : (ccRedir.get(origKey) ?? origKey));
    const wasRedirected = nameKey !== origKey;
    let ccLabel = wasRedirected ? (ccRedirLbl.get(nameKey) ?? ccRaw) : ccRaw;
    // El CC con el que vino la fila, para el detalle, cuando se tradujo.
    let ccOriginal = (porCodigo || ccRaw !== ccNombre) ? ccNombre
      : (wasRedirected ? ccRaw : '');

    // Legajo que el Rendimiento pone en otra área (D-103). Gana sobre la tabla
    // por código y sobre el nombre, pero NO sobre un centro que se reparte por
    // persona: ahí manda el listado de CC x Empleado. Lo movido no pasa por los
    // redirects por nombre: el área destino ya es el nombre del Rendimiento.
    const regla = empleado ? porLegajo.get(empleado) : null;
    let movida = null;   // { key, label } del área donde se habría comparado
    if (regla && centroPersona) {
      usoDe(empleado).porPersona++;
    } else if (regla) {
      const uso = usoDe(empleado);
      uso.filas++;
      if (nameKey === regla.toKey) {
        uso.enDestino++;
      } else {
        movida = { key: nameKey, label: ccLabel || '' };
        nameKey = regla.toKey;
        ccLabel = regla.to;
        ccOriginal = ccNombre;
      }
    }
    if (!nameKey) continue;

    if (!contaGroups.has(nameKey)) {
      contaGroups.set(nameKey, {
        ccLabel,
        precio: 0, estimulo: 0, cargas: 0, provMes: 0, provCcss: 0,
        catsSinLeer: new Set(),
      });
    }
    const g     = contaGroups.get(nameKey);
    // Con un importe ilegible en la fila, esto es sólo la parte que se leyó: la categoría
    // queda marcada y no se resta.
    const valor = (toNum(row.debe) ?? 0) - (toNum(row.haber) ?? 0);

    // Colectar nombres de cuentas y conceptos para el panel de mapeo
    const cuentaCode = norm(row.cuenta_contab);
    if (cuentaCode && row.n_cuenta_contable && !accountNames.has(cuentaCode)) {
      accountNames.set(cuentaCode, norm(row.n_cuenta_contable));
    }
    const concepto = norm(row.id_concepto);
    if (concepto && row.nombre_largo && !conceptNames.has(concepto)) {
      conceptNames.set(concepto, norm(row.nombre_largo));
    }

    // Clasificación EXCLUSIVA: si la fila es de un concepto de PROV. CCSS, va sólo
    // a provCcss (no a CARGAS, aunque su CUENTA_CONTAB sea 5208005). El resto se
    // clasifica por CUENTA_CONTAB según la config.
    let catKey = null;
    if (provCcss.has(concepto)) {
      catKey = 'provCcss';
      g.provCcss += valor;
    } else {
      const catByAccount = cuentaCode ? cuentaToCat.get(cuentaCode) : null;
      if (catByAccount) {
        catKey = catByAccount;
        g[catByAccount] += valor;
      } else {
        noCategorizadas++;
      }
    }
    const ilegible = !!row.unreadable?.length;
    if (catKey && ilegible) {
      g.catsSinLeer.add(catKey);
      contaIlegibles.push(...row.unreadable);
    }

    const empleadoNombre = [norm(row.apellido_1), norm(row.nombre)].filter(Boolean).join(', ');

    // Lo que movió la regla por legajo: por legajo para el Resumen, y por área
    // (la que recibe y la que pierde) para las etiquetas de la Planilla.
    if (movida) {
      if (!movidos.has(empleado)) {
        movidos.set(empleado, {
          legajo: regla.legajo, nombre: '', to: regla.to, motivo: regla.motivo,
          centros: new Map(), origenes: new Map(),
          importes: { precio: 0, estimulo: 0, cargas: 0, provMes: 0, provCcss: 0 },
          total: 0, filas: 0,
        });
      }
      const m = movidos.get(empleado);
      if (!m.nombre && empleadoNombre) m.nombre = empleadoNombre;
      m.filas++;
      const codigo = norm(row.id_centro_costo);
      m.centros.set(`${codigo}|${ccNombre}`, { codigo, nombre: ccNombre });
      if (movida.label) m.origenes.set(movida.key, movida.label);
      if (catKey) { m.importes[catKey] += valor; m.total += valor; }

      const sumarA = (mapa) => {
        if (!mapa.has(empleado)) mapa.set(empleado, { legajo: regla.legajo, nombre: '', total: 0 });
        const p = mapa.get(empleado);
        if (!p.nombre && empleadoNombre) p.nombre = empleadoNombre;
        if (catKey) p.total += valor;
      };
      sumarA(areaDe(nameKey).entran);
      if (movida.key) sumarA(areaDe(movida.key).salen);
    }

    if (catKey) {
      detalle.push({
        ccKey:             nameKey,
        ccRendimiento:     g.ccLabel,
        ccOriginal,
        // Las filas que llevó la regla por legajo: con qué centro vinieron en el
        // asiento, para el Excel de auditoría (el área donde se comparó es
        // `ccRendimiento`).
        ...(movida ? { movidoPorLegajo: true, ccCodigoOriginal: norm(row.id_centro_costo) } : {}),
        categoria:         CAT_LABEL[catKey] || catKey,
        cuentaContab:      cuentaCode,
        nCuentaContable:   norm(row.n_cuenta_contable),
        idConcepto:        concepto,
        nombreLargo:       norm(row.nombre_largo),
        idEmpleado:        empleado,
        empleadoNombre,
        debe:              ilegible ? toNum(row.debe)  : toNum(row.debe)  ?? 0,
        haber:             ilegible ? toNum(row.haber) : toNum(row.haber) ?? 0,
        neto:              ilegible ? null : valor,
      });
    }
  }

  // COSTO TOTAL por grupo = suma de las 5 categorías
  for (const g of contaGroups.values()) {
    g.total = g.precio + g.estimulo + g.cargas + g.provMes + g.provCcss;
  }

  // ── Cruzar con Rendimiento ────────────────────────────────────────────────
  const rows      = [];
  const matchedCCs = new Set();

  // El Rendimiento puede venir en varios archivos del mismo mes (D-109), y un
  // mismo CC puede estar en más de uno: se consolida por CC ANTES de comparar,
  // con la misma clave con la que se busca en CONTA. Sin esto, cada renglón se
  // compararía contra el total del CC en CONTA y saldrían diferencias falsas.
  let falRend = null;
  const rendPorCC = consolidateRendByCC(rendRows, rm);
  // Con el FAL de un centro ilegible no hay total que comparar.
  const falRendSinLeer = rendPorCC.some(r => r.sinLeer.includes('fal'));
  for (const r of rendPorCC) {
    falRend = falRendSinLeer ? null : sumNullable(falRend, r.fal);
    const { ccCode, ccName } = r;
    const rPrecio   = r.precio;
    const rEstimulo = r.estimulo;
    const rCargas   = r.cargas;
    const rProvMes  = r.provMes;
    const rProvCcss = r.provCcss;
    // Con un importe que no se puede leer, el COSTO TOTAL del centro no se conoce: la suma del resto es un parcial (D-184).
    const rTotal    = r.sinLeer.some(k => k !== 'fal') ? null
      : (rPrecio ?? 0) + (rEstimulo ?? 0) + (rCargas ?? 0) + (rProvMes ?? 0) + (rProvCcss ?? 0);

    const nameKey = normCCName(ccName);
    const conta   = (nameKey && contaGroups.get(nameKey)) || null;
    if (conta) matchedCCs.add(nameKey);
    // Una categoría con importes ilegibles no se resta: daría como diferencia lo que no se leyó.
    const dif = (cat, rend) => (conta && !conta.catsSinLeer.has(cat) ? diffOrNull(conta[cat], rend) : null);

    const fila = {
      ccCode, ccName,
      rPrecio, rEstimulo, rCargas, rProvMes, rProvCcss, rTotal,
      // Sólo para mostrarlo: se compara por total (D-129) y no suma en el COSTO TOTAL.
      rFal: r.fal,
      cPrecio:   conta ? conta.precio   : null,
      cEstimulo: conta ? conta.estimulo : null,
      cCargas:   conta ? conta.cargas   : null,
      cProvMes:  conta ? conta.provMes  : null,
      cProvCcss: conta ? conta.provCcss : null,
      cTotal:    conta ? conta.total    : null,
      dPrecio:   dif('precio', rPrecio),
      dEstimulo: dif('estimulo', rEstimulo),
      dCargas:   dif('cargas', rCargas),
      dProvMes:  dif('provMes', rProvMes),
      dProvCcss: dif('provCcss', rProvCcss),
      dTotal:    diffOrNull(conta?.total, rTotal),
      sinContaData: conta === null,
      ...(conta?.catsSinLeer.size ? { catsSinLeer: [...conta.catsSinLeer] } : {}),
      ...(r.sinLeer.length ? { rendSinLeer: r.sinLeer } : {}),
    };
    // Con una categoría sin comparar, el total tampoco se compara: la resta daría
    // el importe de esa columna como si fuera una diferencia.
    if (categoriasSinComparar(fila).length > 0) fila.dTotal = null;
    rows.push(fila);
  }

  const fal = cruzarFal({ rend: falRend, conta: falConta, filas: falFilas, config, ilegibles: falIlegibles });

  // CCs solo en CONTA (sin contraparte en Rendimiento)
  const ccsSoloEnConta = [];
  for (const [nameKey, g] of contaGroups) {
    if (!matchedCCs.has(nameKey)) {
      ccsSoloEnConta.push({
        ccName:    g.ccLabel,
        cPrecio:   g.precio,
        cEstimulo: g.estimulo,
        cCargas:   g.cargas,
        cProvMes:  g.provMes,
        cProvCcss: g.provCcss,
        cTotal:    g.total,
      });
    }
  }

  // Una columna del Rendimiento que no se reconoció (o vino vacía) y que la
  // Contabilidad sí trae: no se compara y se dice.
  const avisos = [];
  const notas  = [];
  for (const c of COMPONENT_COLS) {
    const filas = rows.filter(r => categoriasSinComparar(r).includes(c) && !sinLeer(r, c));
    const n = filas.filter(r => Math.abs(r[c.cKey] ?? 0) > CUADRE_EPS).length;
    if (n > 0) avisos.push(avisoCategoriaSinComparar({ cat: c, n, lado: 'la Contabilidad', rend: rm }));
    if (filas.length > n) avisos.push(avisoRendIlegible(c, filas.length - n));
  }
  if (contaIlegibles.length > 0) {
    avisos.push(`La Contabilidad trae ${unreadableText(contaIlegibles)}: la categoría afectada queda sin comparar `
      + 'en su centro de costo. Corregí el archivo y volvé a subirlo.');
  }
  const costoTotal = notaCostoTotal(rendRows, rm);
  if (costoTotal) notas.push(costoTotal);
  // Una cuenta suma en una sola categoría: si está cargada en dos, se dice en cuál quedó.
  for (const [cuenta, cats] of cuentasRepetidas) {
    notas.push(`La cuenta ${cuenta} está cargada en más de una categoría (${cats.map(k => CAT_LABEL[k] || k).join(', ')}): `
      + `sus importes se sumaron sólo en ${CAT_LABEL[cats.at(-1)] || cats.at(-1)}. Dejala en una sola en el Paso 2.`);
  }

  // Un aviso por centro "por persona" con legajos sin repartir. Que el listado
  // no esté es una cosa y que un legajo no figure en él es otra: cada una dice
  // qué hacer.
  const avisosReparto = [...sinRepartir.values()].map(({ code, ccNombre, legajos }) => {
    const n = legajos.size;
    const centro = ccNombre ? `${code} (${ccNombre})` : code;
    const queHacer = hasOverride
      ? (n === 1 ? 'El legajo no figura en el listado de CC x Empleado.' : 'Esos legajos no figuran en el listado de CC x Empleado.')
        + ` ${n === 1 ? 'Sumalo' : 'Sumalos'} al listado y volvé a correr; mientras tanto sus importes salen como «sólo en CONTA».`
      : 'No se subió el listado de CC x Empleado: subilo en el Paso 2 y volvé a correr.'
        + ' Mientras tanto, el centro sale entero como «sólo en CONTA».';
    return {
      code, ccNombre, legajos: n,
      motivo: hasOverride ? 'fuera_del_listado' : 'sin_listado',
      texto: `${n} legajo${n === 1 ? '' : 's'} del centro ${centro} no se ${n === 1 ? 'pudo' : 'pudieron'} repartir persona por persona.`,
      queHacer,
    };
  });

  // Dimensiones financieras (ID_CONTA) cuyo legajo no tiene 3 dígitos. Marval
  // arma la dimensión con el legajo en el 7mo tramo y ahí tiene que ir con 3
  // dígitos (pedido de Willy, 2026-11-27). Es un aviso: no frena, no es
  // diferencia y no toca el semáforo. Una dimensión vacía o con SIN_ASIGNAR no
  // tiene legajo y no se mira.
  const dimsMal = new Map();
  for (const row of contaRows) {
    const dimension = norm(row.id_conta);
    const tramo = legajoDeDimension(dimension);
    if (!tramo || /^\d{3}$/.test(tramo)) continue;
    const d = dimsMal.get(dimension) || { dimension, tramo, legajos: new Set(), filas: 0 };
    if (norm(row.id_empleado)) d.legajos.add(norm(row.id_empleado));
    d.filas++;
    dimsMal.set(dimension, d);
  }
  const dimensionesLegajoMal = [...dimsMal.values()].map(d => ({
    dimension: d.dimension, tramo: d.tramo, legajos: [...d.legajos], filas: d.filas,
  }));

  // Lo que movió la regla por legajo, listo para el Resumen (D-103). Es
  // informativo: no cuenta como diferencia ni toca el semáforo.
  const movidosPorLegajo = [...movidos.values()].map(m => ({
    legajo:   m.legajo,
    nombre:   m.nombre,
    centros:  [...m.centros.values()],
    origenes: [...m.origenes.values()],
    to:       m.to,
    motivo:   m.motivo,
    importes: m.importes,
    total:    m.total,
    filas:    m.filas,
  }));

  // Los legajos de la lista que este mes no hizo falta mover: que alguien
  // decida si la regla se quita.
  const legajosSinUso = [];
  for (const [k, r] of porLegajo) {
    if (movidos.has(k)) continue;
    const uso = usoRegla.get(k) || { filas: 0, enDestino: 0, porPersona: 0 };
    let causa, porQue;
    if (uso.filas === 0 && uso.porPersona === 0) {
      causa = 'sin_filas';
      porQue = 'no aparece en la Contabilidad de este mes.';
    } else if (uso.filas === 0) {
      causa = 'por_persona';
      porQue = 'sus filas son de un centro que se reparte persona por persona, y ahí manda el listado de CC x Empleado.';
    } else {
      causa = 'ya_en_destino';
      porQue = `ya viene en el área destino (${r.to}).`;
    }
    legajosSinUso.push({
      legajo: r.legajo, to: r.to, motivo: r.motivo, causa,
      texto: `El legajo ${r.legajo} está configurado pero este mes no hizo falta moverlo: ${porQue}`,
    });
  }

  // Para la Planilla: por área del Rendimiento, qué legajos entraron y salieron.
  const movimientosPorArea = {};
  for (const [k, a] of porArea) {
    movimientosPorArea[k] = { entran: [...a.entran.values()], salen: [...a.salen.values()] };
  }

  const summary = {
    total:          rows.length,
    sinContaData:   rows.filter(r => r.sinContaData).length,
    ccsSoloEnConta: ccsSoloEnConta.length,
    noCategorizadas,
    difPrecio:   rows.filter(r => hasDiff(r.dPrecio)).length,
    difEstimulo: rows.filter(r => hasDiff(r.dEstimulo)).length,
    difCargas:   rows.filter(r => hasDiff(r.dCargas)).length,
    difProvMes:  rows.filter(r => hasDiff(r.dProvMes)).length,
    difProvCcss: rows.filter(r => hasDiff(r.dProvCcss)).length,
    difTotal:    rows.filter(r => hasDiff(r.dTotal)).length,
    usoCCXEE:    hasOverride,
    legajosSinRepartir: avisosReparto.reduce((acc, a) => acc + a.legajos, 0),
    legajosMovidos: movidosPorLegajo.length,
    legajosSinUso:  legajosSinUso.length,
    dimensionesLegajoMal: dimensionesLegajoMal.length,
  };

  return {
    summary, rows, ccsSoloEnConta,
    avisos, notas,
    fal,
    avisosReparto,
    dimensionesLegajoMal,
    movidosPorLegajo,
    legajosSinUso,
    period: mapping.period || '',
    meta: {
      accountNames: Object.fromEntries(accountNames),
      conceptNames: Object.fromEntries(conceptNames),
      hasOverride,
      movimientosPorArea,   // área del Rendimiento → legajos que entran y salen (D-103)
      detalle,  // todas las filas clasificadas — usadas por las pestañas Detalle/Desglose del export
      config,   // config aplicada en este run (para que los Resultados puedan mostrar exactamente qué se usó)
    },
    // El puente del Resumen: Total Rendimiento → Diferencia comparada → Total
    // CONTA (D-086, "ídem" a Rendimiento vs Tabulado pero contra el asiento).
    bridge: bridgeDelRunRendVsAsiento(rows, ccsSoloEnConta),
  };
}

/**
 * El puente del Resumen (D-086). A diferencia de Rendimiento vs Tabulado, acá
 * SÍ hay una lista de CC que están sólo del otro lado (`ccsSoloEnConta`), así
 * que "Total CONTA" es el de archivo tal cual —matched + huérfanos— y lo sin
 * comparar puede venir de los dos lados: CC del Rendimiento sin CONTA
 * (`sinContaData`) y CC de la CONTA sin Rendimiento (`ccsSoloEnConta`). Del CC con una categoría sin comparar entra
 * lo que sí se comparó, igual que en la Δ acumulada, y aparte va sólo el importe de esa categoría (D-184).
 */
function bridgeDelRunRendVsAsiento(rows, ccsSoloEnConta) {
  if (rows.length === 0) return null;

  const totalRend = rows.reduce((s, r) => s + (r.rTotal ?? 0), 0);
  const totalConta = rows.reduce((s, r) => s + (r.cTotal ?? 0), 0)
    + ccsSoloEnConta.reduce((s, o) => s + (o.cTotal ?? 0), 0);
  const comparadoDe = (r) => {
    const sin = categoriasSinComparar(r);
    return COMPONENT_COLS.reduce((s, c) => s + (sin.includes(c) ? 0 : r[c.dKey] ?? 0), 0);
  };
  const sinCompararDe = r => categoriasSinComparar(r).reduce((s, c) => s + (r[c.rKey] ?? r[c.cKey] ?? 0), 0);
  const diffComparada = rows.reduce((s, r) => s + (r.dTotal ?? (r.sinContaData ? 0 : comparadoDe(r))), 0);

  const faltan = rows.filter(r => r.sinContaData);
  const incompletos = rows.filter(r => !r.sinContaData && r.dTotal === null);
  const soloCount = faltan.length + ccsSoloEnConta.length + incompletos.length;

  return {
    steps: [
      { label: 'Total Rendimiento', amount: totalRend, tone: 'ink' },
      { label: 'Diferencia comparada', amount: diffComparada, tone: 'error' },
      { label: 'Total CONTA', amount: totalConta, tone: 'ink' },
    ],
    proportion: {
      parts: [
        { tone: 'neutral', amount: Math.abs(totalRend), label: 'Total Rendimiento' },
        { tone: 'error',   amount: Math.abs(diffComparada), label: 'Diferencia comparada' },
      ],
    },
    uncompared: soloCount === 0 ? null : {
      label: (() => {
        const bits = [];
        if (faltan.length > 0) bits.push(`${faltan.length} sin datos en la CONTA`);
        if (ccsSoloEnConta.length > 0) bits.push(`${ccsSoloEnConta.length} sólo en la CONTA`);
        if (incompletos.length > 0) bits.push(`${incompletos.length} con categorías sin comparar`);
        return `${bits.join(' y ')}, por`;
      })(),
      amount: faltan.reduce((s, r) => s + (r.rTotal ?? 0), 0)
            + incompletos.reduce((s, r) => s + sinCompararDe(r), 0)
            + ccsSoloEnConta.reduce((s, o) => s + (o.cTotal ?? 0), 0),
    },
  };
}

/** El FAL no cierra, o un solo lado lo trae. */
const falConProblema = fal => !!fal && (!!fal.aviso || hasDiff(fal.dif));

// ── summarizeRendVsAsiento ────────────────────────────────────────────────────

export function summarizeRendVsAsiento(results) {
  if (results?.error) {
    return {
      // Falta un archivo o un dato: no se controló nada, no es una diferencia.
      status: 'error', sinControlar: true, headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null, diffTotalAmount: null, worstCase: null, contextNote: null,
    };
  }
  const s = results.summary;
  const n = contarCentros(results);
  const avisos = results.avisos || [];
  const anyDiff = n.conDif.length > 0 || COLS.some(c => {
    const k = `dif${c.key.charAt(0).toUpperCase()}${c.key.slice(1)}`;
    return s[k] > 0;
  });

  // Igual que en Rend vs Tabulado: unidad = CC, se excluye COSTO TOTAL de la
  // suma de monto (ya es la suma de las otras 5 categorías).
  const amountFields = COLS
    .filter(c => c.key !== 'total')
    .map(c => ({ key: c.dKey, get: r => r[c.dKey] }));
  const { diffTotalAmount, worstCase } = diffStats(
    results.rows, amountFields, row => row.ccName || row.ccCode
  );

  // El FAL se compara por total y no es de ningún centro: no entra en la cuenta de
  // unidades, pero si no cierra o no se pudo comparar el semáforo no va en verde.
  const fal = results.fal || null;
  const falMal = falConProblema(fal);
  const cobertura = coverageFlags({
    compared: n.comparados, uncompared: avisos.length + n.incompletos + n.sinRepartir.length,
  });
  const falta = pendientes(n, avisos);
  const partes = [
    `${n.total} centro${n.total === 1 ? '' : 's'} de costo`,
    `${n.sinConta} sin datos en CONTA`,
    ...(n.soloConta.length > 0 ? [`${n.soloConta.length} sólo en CONTA por ${fmt(sumaConta(n.soloConta))}`] : []),
    ...falta,
    ...(!falMal ? [] : [fal.aviso ? 'FAL sin comparar' : `FAL con diferencia de ${fmt(fal.dif)}`]),
  ].join(' · ');

  return {
    status:   anyDiff || falMal || cobertura.semaforoFloor || cobertura.sinControlar ? 'warning' : 'success',
    semaforoFloor: falMal ? 'warn' : null,
    ...cobertura,
    // Qué se lee en la tarjeta cuando los centros cierran y lo amarillo es otra cosa.
    warnText: cobertura.semaforoFloor ? 'quedó algo sin comparar'
      : falMal ? (fal.aviso ? 'FAL sin comparar' : 'FAL con diferencia') : null,
    headline: cobertura.sinControlar ? motivoSinComparar(n) : partes + (falMal || cobertura.semaforoFloor ? '.' : ''),
    insights: [
      ...avisos.map(a => ({ type: 'warning', label: a, value: '' })),
      ...(results.notas || []).map(a => ({ type: 'info', label: a, value: '' })),
      ...(n.faltaEnConta > 0
        ? [{ type: 'warning', label: 'centros de costo del Rendimiento que faltan en la Contabilidad', value: n.faltaEnConta }] : []),
      ...(n.soloConta.length > 0
        ? [{ type: 'warning', label: 'centros de costo de la Contabilidad que faltan en el Rendimiento', value: n.soloConta.length }] : []),
    ].concat(COLS.map(c => {
      const k = `dif${c.key.charAt(0).toUpperCase()}${c.key.slice(1)}`;
      return { type: s[k] > 0 ? 'warning' : 'success', label: `diferencias ${c.label}`, value: s[k] };
    })).concat(!fal ? [] : [fal.aviso
      ? { type: 'warning', label: fal.aviso, value: '' }
      : { type: falMal ? 'warning' : 'success', label: 'diferencia FAL (por total)', value: fmt(fal.dif) }]),
    unit: 'cc',
    unitsTotal: n.total,
    unitsWithDiff: n.conDif.length,
    diffTotalAmount,
    worstCase,
    contextNote: cobertura.semaforoFloor ? `${falta.join(' · ')}${falMal ? ' · FAL para revisar' : ''}`
      : !falMal ? null
      : (fal.aviso ? 'el FAL no se comparó' : `FAL: ${fmt(fal.dif)} de diferencia en el total`),
    resumen: resumenDelRendVsAsiento(results),
  };
}

// ── renderRendVsAsientoResults ────────────────────────────────────────────────

export function renderRendVsAsientoResults(results, container) {
  if (!results) { container.innerHTML = ''; return; }

  if (results.error) {
    container.innerHTML = `<div class="alert alert--danger">${esc(results.error)}</div>`;
    return;
  }

  const { rows } = results;

  if (!rows || rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  const componentCols = COLS.filter(c => c.key !== 'total');
  const totalsAll = {};
  for (const c of COLS) totalsAll[c.dKey] = rows.reduce((s, r) => s + (r[c.dKey] ?? 0), 0);
  const n = contarCentros(results);
  const ccsWithDiff = n.conDif;

  container.innerHTML = '';

  renderResumenDetalle(container, {
    controlId: 'rend_vs_asiento',
    resumen(panel) {
      const fal = results.fal || null;
      const falMal = falConProblema(fal);
      const avisos = results.avisos || [];
      const notas  = results.notas || [];
      const falta  = pendientes(n, avisos);
      const cuantos = k => `${k} centro${k === 1 ? '' : 's'} de costo`;
      // Los centros que no se pudieron restar: no están en la tarjeta de la diferencia y sí en el TOTAL de la Planilla.
      const sinTotal = n.filas.filter(r => r.dTotal == null && (!r.soloEnConta || tieneImporte(r))).length;
      const difPlanilla = totalDeControl(n.filas, 'cTotal', 'rTotal', 'dTotal');
      const unLado = [
        ...(n.faltaEnConta ? [`${n.faltaEnConta} ${n.faltaEnConta === 1 ? 'falta' : 'faltan'} en la Contabilidad`] : []),
        ...(n.soloConta.length ? [`${n.soloConta.length} ${n.soloConta.length === 1 ? 'falta' : 'faltan'} en el Rendimiento`] : []),
      ].join(' y ');
      if (!n.cruce) {
        renderVerdict(panel, { tone: 'warn', title: 'Sin controlar: no se comparó ningún centro de costo.', body: motivoSinComparar(n) });
      } else {
        renderVerdict(panel, {
          tone: ccsWithDiff.length === 0 && !falMal && falta.length === 0 ? 'ok' : 'warn',
          title: ccsWithDiff.length > 0
            ? `${ccsWithDiff.length} de ${n.total} centros de costo tienen diferencia.`
            : falta.length > 0
              ? 'Quedó algo sin comparar; en lo demás no hay diferencias'
                + `${!falMal ? '' : (fal.aviso ? ' (el FAL tampoco se comparó)' : ', salvo en el FAL')}.`
              : `Rendimiento y CONTA coinciden en todos los centros de costo${
                !falMal ? '' : (fal.aviso ? ', pero el FAL no se comparó' : ', pero no en el FAL')}.`,
          body: ccsWithDiff.length === 0
            ? `${cuantos(n.sinDif)} verificado${n.sinDif === 1 ? '' : 's'}, sin diferencias.${falta.length ? ` Falta: ${esc(falta.join(' · '))}.` : ''}`
            : (unLado ? `De esos, ${unLado}. ` : '')
              + `Diferencia total de <strong>${fmt(totalsAll.dTotal)}</strong> en COSTO TOTAL (CONTA − Rend)${
                sinTotal > 0 ? `, sin contar ${cuantos(sinTotal)} que no se pudieron restar` : ''}. ${
                falta.length ? `Además quedó sin comparar: ${esc(falta.join(' · '))}. ` : ''}El detalle completo está en la solapa «Planilla».`,
        });
      }

      const tiles = [
        { label: 'Centros de costo', value: n.total,
          sub: [
            ...(n.sinConta > 0 ? [`${n.sinConta} sin datos en CONTA`] : []),
            ...(n.soloConta.length + n.sinRepartir.length > 0 ? [`${n.soloConta.length + n.sinRepartir.length} sólo en CONTA`] : []),
          ].join(' · ') || 'todos en los dos archivos' },
        { label: 'Sin diferencia', value: n.sinDif, tone: 'ok' },
        { label: 'Con diferencia', value: ccsWithDiff.length, tone: ccsWithDiff.length > 0 ? 'error' : 'ok' },
        { label: 'Dif. COSTO TOTAL', value: fmt(totalsAll.dTotal),
          sub: sinTotal > 0
            ? `sin contar ${cuantos(sinTotal)} que no se ${sinTotal === 1 ? 'pudo' : 'pudieron'} restar${difPlanilla === null ? '' : ` · con ${sinTotal === 1 ? 'ése' : 'ésos'}, ${fmt(difPlanilla)}: es el TOTAL de la Planilla en «Todos»`}` : undefined,
          tone: hasDiff(totalsAll.dTotal) ? 'error' : sinTotal > 0 ? 'warn' : 'ok' },
      ];
      const soloConta = [...n.soloConta, ...n.sinRepartir];
      if (soloConta.length) {
        tiles.push({ label: 'Sólo en CONTA', value: soloConta.length, tone: 'warn', sub: `por ${fmt(sumaConta(soloConta))}` });
      }
      if (fal && !fal.aviso) {
        tiles.push({ label: 'Dif. FAL', value: fmt(fal.dif), tone: falMal ? 'error' : 'ok',
          sub: `Rend ${fmt(fal.rend)} · CONTA ${fmt(fal.conta)}` });
      }
      renderTiles(panel, tiles);

      if (avisos.length + notas.length > 0) {
        renderChecks(panel, {
          heading: 'Chequeos',
          items: [
            ...avisos.map(a => ({ label: 'Aviso', ok: false, detail: a })),
            ...notas.map(a => ({ label: 'Nota', ok: true, detail: a })),
          ],
        });
      }

      // El FAL va por total: el asiento lo carga sin centro de costo (D-129).
      if (falMal) {
        renderIssues(panel, {
          heading: 'FAL · se compara por total, no por centro de costo',
          items: [{
            sev: 'hi',
            who: 'FAL',
            sub: fal.donde,
            what: fal.aviso ? 'No se comparó.' : `Rendimiento ${fmt(fal.rend)} contra CONTA ${fmt(fal.conta)}.`,
            why: fal.aviso || `${fal.filas} fila${fal.filas === 1 ? '' : 's'} de la Contabilidad. CONTA − Rend.`,
            ...(fal.aviso ? {} : { right: `<span class="${mvClass(fal.dif)}">${mvArrow(fal.dif)} ${fmtSigned(fal.dif)}</span>` }),
          }],
        });
      }

      // Los centros que se reparten por persona y no se pudieron repartir: el
      // analista lo lee acá, y no recién al ver un "sólo en CONTA" sin explicación.
      if (results.avisosReparto?.length) {
        renderIssues(panel, {
          heading: 'Avisos de la corrida',
          items: results.avisosReparto.map(a => ({
            sev: 'hi',
            who: `Centro ${a.code}${a.ccNombre ? ` — ${a.ccNombre}` : ''}`,
            sub: 'se reparte persona por persona',
            what: a.texto,
            why: a.queHacer,
          })),
        });
      }

      // Dimensiones con un legajo que no tiene 3 dígitos: aviso, no diferencia.
      if (results.dimensionesLegajoMal?.length) {
        const n = results.dimensionesLegajoMal.length;
        renderIssues(panel, {
          heading: `Dimensión financiera · ${n} con el legajo mal armado`,
          items: results.dimensionesLegajoMal.map(d => ({
            sev: 'lo',
            who: d.dimension,
            sub: d.legajos.length ? `legajo ${d.legajos.join(', ')}` : null,
            what: `El legajo de la dimensión dice «${d.tramo}» y tiene que tener 3 dígitos.`,
            why: `${d.filas} fila${d.filas === 1 ? '' : 's'} de la Contabilidad con esta dimensión.`
              + ' Pedí que la corrijan en Meta4; no cambia la comparación de importes.',
          })),
        });
      }

      // Los legajos que la regla por legajo comparó en otra área, y los que no
      // hizo falta mover. Informativo: no es una diferencia (D-103).
      renderAvisosPorLegajo(panel, results);

      if (ccsWithDiff.length > 0) {
        const peso = r => Math.abs((faltaDeUnLado(r) ? (r.soloEnConta ? r.cTotal : r.rTotal) : r.dTotal) ?? 0);
        const top = [...ccsWithDiff].sort((a, b) => peso(b) - peso(a)).slice(0, 5);
        renderIssues(panel, {
          heading: `Casos para revisar · ${top.length} de ${ccsWithDiff.length}`,
          items: top.map(r => {
            if (faltaDeUnLado(r)) {
              return {
                sev: 'hi',
                who: r.ccName || `CC ${r.ccCode}`,
                sub: r.ccName && r.ccCode ? `CC ${r.ccCode}` : null,
                what: r.soloEnConta ? 'Está en la Contabilidad y falta en el Rendimiento.'
                  : 'Está en el Rendimiento y falta en la Contabilidad.',
                why: `COSTO TOTAL del centro: ${fmt(r.soloEnConta ? r.cTotal : r.rTotal)}.`,
              };
            }
            const diffCols = componentCols.filter(c => hasDiff(r[c.dKey]))
              .sort((a, b) => Math.abs(r[b.dKey]) - Math.abs(r[a.dKey]));
            const worst = diffCols[0];
            const rest = diffCols.length - 1;
            return {
              sev: diffCols.length > 1 ? 'hi' : 'lo',
              who: r.ccName || `CC ${r.ccCode}`,
              sub: r.ccName && r.ccCode ? `CC ${r.ccCode}` : null,
              what: `${worst.label}: diferencia de ${fmt(Math.abs(r[worst.dKey]))}`,
              why: rest > 0 ? `y ${rest} columna${rest === 1 ? '' : 's'} más con diferencia (CONTA − Rend).` : 'CONTA − Rend.',
              right: `<span class="${mvClass(r[worst.dKey])}">${mvArrow(r[worst.dKey])} ${fmtSigned(r[worst.dKey])}</span>`,
            };
          }),
        });
      }
    },
    planilla(panel) { renderRendVsAsientoPlanilla(panel, results); },
  });
}

// ── Avisos de la regla por legajo (D-103) ───────────────────────────────────
//
// Celeste, como todo lo informativo: lo que dice no es una diferencia y no
// cuenta para el semáforo. Uno para los legajos que se compararon en otra área,
// con lo movido por categoría, y otro para los que este mes no hizo falta mover.

function renderAvisosPorLegajo(panel, results) {
  const movidos = results.movidosPorLegajo || [];
  const sinUso  = results.legajosSinUso || [];

  if (movidos.length > 0) {
    const n = movidos.length;
    const filas = movidos.map(m => {
      const centros = m.centros
        .map(c => c.nombre ? `${c.nombre}${c.codigo ? ` (${c.codigo})` : ''}` : (c.codigo || '(sin centro)'))
        .join(' · ');
      // Sólo las categorías que dieron distinto de cero.
      const cats = COMPONENT_COLS
        .filter(c => Math.abs(m.importes[c.key] || 0) >= MEDIO_CENTAVO)
        .map(c => `${c.label}: ${fmt(m.importes[c.key])}`)
        .join(' · ');
      return `
        <tr>
          <td style="font-family:monospace;white-space:nowrap;">${esc(m.legajo)}</td>
          <td>${esc(m.nombre || '')}</td>
          <td>${esc(centros)}</td>
          <td>${esc(m.to)}</td>
          <td>${esc(m.motivo || '')}</td>
          <td style="font-size:var(--text-sm);">${esc(cats || '—')}</td>
          <td style="text-align:right;font-weight:var(--fw-semibold);white-space:nowrap;">${esc(fmt(m.total))}</td>
        </tr>`;
    }).join('');
    const el = document.createElement('div');
    el.className = 'alert alert--info';
    el.setAttribute('data-rva-legajos-movidos', '');
    el.style.cssText = 'margin-top:var(--sp-3);';
    // `.alert` acomoda sus hijos en fila: todo va en un solo bloque.
    el.innerHTML = `<div style="flex:1;min-width:0;">
      <p style="margin:0 0 var(--sp-2);font-weight:var(--fw-semibold);">
        ${n} legajo${n === 1 ? '' : 's'} se ${n === 1 ? 'compara' : 'comparan'} en otra área por configuración.
      </p>
      <p style="margin:0 0 var(--sp-2);font-size:var(--text-sm);color:var(--color-text-muted);">
        Sus filas de la Contabilidad se llevaron al área que dice la configuración del Paso 2 antes de comparar.
        No es una diferencia: sus importes se siguen controlando contra el Rendimiento, en el área destino.
      </p>
      <div style="overflow-x:auto;">
        <table class="data-table data-table--compact">
          <thead>
            <tr>
              <th>Legajo</th><th>Apellido y Nombre</th><th>Centro del asiento</th>
              <th>Se compara en</th><th>Motivo</th><th>Movido por categoría</th>
              <th style="text-align:right;">Total movido</th>
            </tr>
          </thead>
          <tbody>${filas}</tbody>
        </table>
      </div></div>`;
    panel.appendChild(el);
  }

  if (sinUso.length > 0) {
    const el = document.createElement('div');
    el.className = 'alert alert--info';
    el.setAttribute('data-rva-legajos-sin-uso', '');
    el.style.cssText = 'margin-top:var(--sp-3);';
    el.innerHTML = `<div style="flex:1;min-width:0;">
      <ul style="margin:0;padding-left:var(--sp-5);">
        ${sinUso.map(s => `<li>${esc(s.texto)}${s.motivo ? ` <span style="color:var(--color-text-muted);">(motivo cargado: ${esc(s.motivo)})</span>` : ''}</li>`).join('')}
      </ul>
      <p style="margin:var(--sp-2) 0 0;font-size:var(--text-sm);color:var(--color-text-muted);">
        Si ya no hace falta, quitalo de «Legajos que el Rendimiento pone en otra área» en el Paso 2.
      </p></div>`;
    panel.appendChild(el);
  }
}

/**
 * La etiqueta que va al lado del nombre del área en la Planilla: cuántos legajos
 * entraron o salieron por la regla por legajo, con el detalle al pasar el mouse.
 */
function etiquetasDeMovimiento(mov) {
  if (!mov) return '';
  const detalle = lista => lista
    .map(p => `${p.legajo}${p.nombre ? ` — ${p.nombre}` : ''} — ${fmt(p.total)}`)
    .join('\n');
  const out = [];
  if (mov.entran?.length) {
    const n = mov.entran.length;
    out.push(`<span class="badge badge--primary" style="margin-left:var(--sp-2);white-space:nowrap;cursor:help;"
      data-rva-mov="entran" title="${esc(`Entran a esta área por configuración:\n${detalle(mov.entran)}`)}">+ ${n} legajo${n === 1 ? '' : 's'} de otra área</span>`);
  }
  if (mov.salen?.length) {
    const n = mov.salen.length;
    out.push(`<span class="badge badge--neutral" style="margin-left:var(--sp-2);white-space:nowrap;cursor:help;"
      data-rva-mov="salen" title="${esc(`Se comparan en otra área por configuración:\n${detalle(mov.salen)}`)}">− ${n} legajo${n === 1 ? '' : 's'} ${n === 1 ? 'movido' : 'movidos'}</span>`);
  }
  return out.join('');
}

// ── La planilla (§5 de specs/vista-estandar-resultados.md) ───────────────────
//
// Una banda por categoría de costo y, adentro, las tres columnas de siempre: lo
// que informa el Reporte de Rendimiento, lo que suma la CONTA y la resta. Las
// celdas de CONTA siguen siendo clickeables: abren el desglose por concepto y
// por empleado de esa celda (también en la fila de TOTAL).
//
// **Lo que se sacó acá:** el orden por columna (clickear el encabezado). El
// "Orden ▾" del estándar es de la solapa Fichas y de ninguna otra (§3), y esta
// era la única de las diecinueve planillas que ordenaba por su cuenta. Cuando
// este control tenga su ficha por centro de costo, el orden vuelve ahí.

function renderRendVsAsientoPlanilla(container, results) {
  const { summary, meta } = results;
  // Los centros que están sólo en la Contabilidad van en la misma tabla: cuentan
  // como diferencia igual que uno que está en los dos y no cierra.
  const { filas: rows, cruce } = contarCentros(results);

  // Zoom: la celda de CONTA es clickeable si el run guardó el detalle (un run
  // viejo, guardado sin `meta.detalle`, simplemente no ofrece el desglose).
  const drillable = (meta?.detalle?.length || 0) > 0;
  const contaCell = (c) => (r) => {
    const val = r[c.cKey];
    if (!drillable || val == null) return esc(fmt(val));
    return `<button type="button" class="rva-drill"
      data-drill-cc="${esc(normCCName(r.ccName) || '')}" data-drill-cat="${esc(c.key)}"
      data-drill-label="${esc(r.ccName)}" data-drill-val="${val}"
      title="Ver el desglose: conceptos y empleados">${esc(fmt(val))}</button>`;
  };

  // La CONTA ya viene movida por la regla por legajo (D-103): el nombre del área
  // lleva una etiqueta con lo que entró o salió, y el detalle al pasar el mouse.
  const movimientos = meta?.movimientosPorArea || {};
  const etiquetaDeLado = r => {
    const texto = r.sinRepartir ? 'Sin repartir por persona'
      : !tieneImporte(r) ? null
      : r.soloEnConta ? 'Falta en el Rendimiento'
      : sinConta(r) ? 'Falta en CONTA' : null;
    return texto ? ` <span class="badge badge--warning">${texto}</span>` : '';
  };
  const ccNameCell = r => esc(r.ccName) + etiquetaDeLado(r) + etiquetasDeMovimiento(movimientos[normCCName(r.ccName)]);

  // El FAL, como en el Excel (D-218): cada centro con lo del Rendimiento, y CONTA y CTRL sólo en el TOTAL. Con un
  // filtro puesto esos dos van vacíos: son de toda la corrida y no de los centros elegidos.
  const { fal } = results;
  const conFal = !!fal || rows.some(r => r.rFal);
  const enElTotal = v => (filas) => (filas.length === rows.length ? v ?? null : null);
  const falColumns = !conFal ? [] : [
    { key: 'rFal', label: 'Rend',  sub: 'del Reporte de Rendimiento', band: 'FAL', num: true,
      total: (filas) => totalFalRend(filas, filas.length === rows.length ? fal : null) },
    { key: 'cFal', label: 'CONTA', sub: 'sin centro: sólo en el total', band: 'FAL', num: true,
      cell: () => '', total: enElTotal(fal?.conta) },
    { key: 'dFal', label: 'CTRL',  sub: 'CONTA − Rend, sólo en el total', band: 'FAL', diff: true, close: true,
      cell: () => '', total: enElTotal(fal?.dif) },
  ];

  const columns = [
    { key: 'ccCode', label: 'CC',              band: 'Identificación' },
    { key: 'ccName', label: 'Centro de Costo', band: 'Identificación', cell: ccNameCell },
    ...COLS.flatMap(c => [
      ...(c.key === 'total' ? falColumns : []),
      { key: c.rKey, label: 'Rend',  sub: 'del Reporte de Rendimiento', band: c.label, num: true },
      { key: c.cKey, label: 'CONTA',
        sub: c.key === 'total' ? 'las cinco categorías, sin FAL ni retiros' : 'Σ Debe − Σ Haber de sus cuentas',
        band: c.label, num: true, cell: contaCell(c) },
      { key: c.dKey, label: 'CTRL', sub: 'CONTA − Rend', band: c.label, diff: true, close: true,
        absentLabel: 'sin comparar',
        // La resta de los totales, no la suma de la columna: un centro que está en
        // un solo archivo suma de un lado y de ninguno del otro.
        total: (filas) => totalDeControl(filas, c.cKey, c.rKey, c.dKey) },
    ]),
  ];

  // Sin fila de TOTAL en estos dos, del FAL sale sólo lo que hay por centro: el Rendimiento.
  const csvHeaders = ['CC', 'Centro de Costo', ...COLS.flatMap(c => [...(conFal && c.key === 'total' ? ['FAL (Rend)'] : []), `${c.label} (Rend)`, `${c.label} (CONTA)`, `${c.label} (CTRL)`])];
  const csvRows = () => rows.map(r => [r.ccCode, r.ccName, ...COLS.flatMap(c => [...(conFal && c.key === 'total' ? [fmt(r.rFal)] : []), fmt(r[c.rKey]), fmt(r[c.cKey]), fmt(r[c.dKey])])]);

  const panel = renderPlanillaPanel(container, {
    columns,
    rows,
    unitLabel: 'centros de costo',
    // La unidad de este control es el CENTRO DE COSTO. El estado sale de las
    // cinco categorías componentes, no de COSTO TOTAL: ése es la suma de esas
    // cinco y contaría dos veces la misma diferencia (igual que el Resumen).
    estadoDe: r => estadoDeCentro(r, cruce),
    marcas: [
      { value: 'sinConta',  label: 'Falta en CONTA',           match: r => sinConta(r) && tieneImporte(r) },
      { value: 'soloConta', label: 'Falta en el Rendimiento',  match: r => !!r.soloEnConta && !r.sinRepartir && tieneImporte(r) },
      { value: 'sinRepartir', label: 'Sin repartir por persona', match: r => !!r.sinRepartir },
    ],
    getLabel: r => r.ccCode ? `${r.ccCode} — ${r.ccName}` : r.ccName,
    searchLabel: 'Buscar centro de costo',
    searchPlaceholder: 'Código o nombre de CC…',
    stickyCols: 2, col1Width: 100,
    empty: 'Sin datos.',
    beforeTable: (host) => {
      renderPanelDeCuentas(host, { meta, accountNames: meta?.accountNames || {}, conceptNames: meta?.conceptNames || {} });
      renderBadges(host, summary);
      renderFalEnPlanilla(host, results.fal);
    },
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportRendVsAsientoToXlsx(results),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `RendVsAsiento_${periodSuffix(results.period)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
  });

  // Un solo listener para todo el panel: la celda de CONTA abre el desglose de
  // esa celda.
  //
  // **La fila de TOTAL ya no desglosa**, y es a propósito: ahora la reescribe la
  // pieza compartida cada vez que el analista filtra ("TOTAL de la selección"),
  // así que un desglose anclado ahí mostraría el detalle de toda la corrida al
  // lado de un total de tres centros de costo. Peor que no tenerlo. El desglose
  // por centro de costo, que es el que se usa, no cambió.
  if (panel && drillable) {
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('button.rva-drill');
      if (!btn) return;
      openDrillModal({
        detalle: meta?.detalle || [],
        ccKey: btn.dataset.drillCc,
        catKey: btn.dataset.drillCat,
        ccLabel: btn.dataset.drillLabel || '',
        cellValue: btn.dataset.drillVal === '' ? null : Number(btn.dataset.drillVal),
      });
    });
  }
}

/** Los avisos de la corrida: override de CC aplicado, filas sin categorizar. */
function renderBadges(host, summary) {
  const badges = [];
  if (summary?.usoCCXEE) badges.push('<span class="badge badge--info">↺ CC x Empleado aplicado</span>');
  if (summary?.legajosSinRepartir > 0) {
    const n = summary.legajosSinRepartir;
    badges.push(`<span class="badge badge--warning">${n} legajo${n === 1 ? '' : 's'} sin repartir por persona</span>`);
  }
  if (summary?.dimensionesLegajoMal > 0) {
    const n = summary.dimensionesLegajoMal;
    badges.push(`<span class="badge badge--warning">${n} dimensi${n === 1 ? 'ón' : 'ones'} con legajo que no tiene 3 dígitos</span>`);
  }
  if (summary?.noCategorizadas > 0) badges.push(`<span class="badge badge--warning">${summary.noCategorizadas} filas CONTA no categorizadas</span>`);
  if (!badges.length) return;
  const el = document.createElement('div');
  el.style.cssText = 'display:flex;gap:var(--sp-2);padding:0 var(--sp-3) var(--sp-2);font-size:var(--text-sm);';
  el.innerHTML = badges.join('');
  host.appendChild(el);
}

/**
 * El total del FAL del Rendimiento en esas filas. Con uno ilegible no hay total: la suma del resto es un parcial.
 * Una corrida guardada antes de D-218 no lo trae por centro: ahí vale el de la corrida entera, si se pasa `fal`.
 */
function totalFalRend(filas, fal) {
  if (filas.some(f => f.rendSinLeer?.includes('fal'))) return null;
  return sumColumn(filas, 'rFal') ?? fal?.rend ?? null;
}

/**
 * El FAL arriba de la tabla, además de su columna: dice por qué no se comparó, y
 * se ve sin correr la planilla ni sacar el filtro (D-129).
 */
function renderFalEnPlanilla(host, fal) {
  if (!fal) return;
  const estado = fal.aviso ? ['warning', 'sin comparar']
    : hasDiff(fal.dif) ? ['danger', `Dif. FAL ${fmtSigned(fal.dif)}`]
    : ['success', `Dif. FAL ${fmt(fal.dif)}`];
  const el = document.createElement('div');
  el.dataset.rvaFalPlanilla = '';
  el.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:var(--sp-2);padding:0 var(--sp-3) var(--sp-2);font-size:var(--text-sm);';
  el.innerHTML = `
    <strong>FAL (por total)</strong>
    <span>Rend ${esc(fmt(fal.rend))} · CONTA ${esc(fmt(fal.conta))}</span>
    <span class="badge badge--${estado[0]}">${esc(estado[1])}</span>
    ${fal.aviso ? `<span>${esc(fal.aviso)}</span>` : ''}`;
  host.appendChild(el);
}

// ── El panel de cuentas y conceptos utilizados ──────────────────────────────
// Qué cuenta contable y qué concepto alimentan cada categoría, ordenable por
// cualquiera de las tres columnas. Es informativo: no entra en la planilla.

function renderPanelDeCuentas(host, { meta, accountNames, conceptNames }) {
  let sortCol = 'cat';
  let sortAsc = true;

  const filas = () => {
    const flat = [];
    for (const { cat, entries } of configToDisplayBlocks(meta?.config || DEFAULT_RVA_CONFIG)) {
      for (const e of entries) {
        flat.push({
          cat, code: e.code, type: e.type,
          name: e.type === 'cuenta' ? (accountNames[e.code] || '') : (conceptNames[e.code] || '(por ID_CONCEPTO)'),
        });
      }
    }
    return flat.sort((a, b) => {
      const res = String(a[sortCol]).localeCompare(String(b[sortCol]), 'es');
      return sortAsc ? res : -res;
    });
  };

  const tablaHtml = () => {
    const flecha = col => sortCol === col ? (sortAsc ? ' ▲' : ' ▼') : '';
    return `
      <table class="data-table data-table--compact">
        <thead>
          <tr>
            <th data-sort="cat"  style="cursor:pointer;user-select:none;">Categoría${flecha('cat')}</th>
            <th data-sort="code" style="cursor:pointer;user-select:none;">Código${flecha('code')}</th>
            <th data-sort="name" style="cursor:pointer;user-select:none;">Nombre (CONTA)${flecha('name')}</th>
          </tr>
        </thead>
        <tbody>
          ${filas().map(r => `
            <tr>
              <td>${esc(r.cat)}</td>
              <td style="font-family:monospace;white-space:nowrap;">${esc(r.code)}</td>
              <td class="text-muted">${esc(r.name)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  };

  const det = document.createElement('details');
  det.style.cssText = 'margin:0 var(--sp-3) var(--sp-3);';
  det.innerHTML = `
    <summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--fw-semibold);color:var(--accion);user-select:none;">
      Cuentas, conceptos y centros de costo utilizados
    </summary>
    <div style="margin-top:var(--sp-2);overflow-x:auto;" data-mapa-cuentas>${tablaHtml()}</div>
    <div style="margin-top:var(--sp-2);">${ccPorCodigoHtml(meta?.config || DEFAULT_RVA_CONFIG)}</div>
  `;
  host.appendChild(det);

  const cuerpo = det.querySelector('[data-mapa-cuentas]');
  cuerpo.addEventListener('click', (e) => {
    const th = e.target.closest('th[data-sort]');
    if (!th) return;
    if (sortCol === th.dataset.sort) sortAsc = !sortAsc;
    else { sortCol = th.dataset.sort; sortAsc = true; }
    cuerpo.innerHTML = tablaHtml();
  });
}

// ── Excel export ──────────────────────────────────────────────────────────────

// ── Pestañas adicionales del export ──────────────────────────────────────────

// Orden canónico de categorías para Desglose / Detalle (mismo orden que COLS sin total)
const DETAIL_CAT_ORDER = COLS.filter(c => c.key !== 'total').map(c => c.label);

/**
 * Construye el rollup CC × Cat × (Cuenta, Concepto) desde el detalle plano.
 * Devuelve un Map: cc → Map(cat → array de filas rolled-up ordenadas).
 */
function buildCcCatRollup(detalle) {
  const byCC = new Map();
  for (const d of detalle) {
    if (!byCC.has(d.ccRendimiento)) byCC.set(d.ccRendimiento, new Map());
    const byCat = byCC.get(d.ccRendimiento);
    if (!byCat.has(d.categoria)) byCat.set(d.categoria, new Map());
    const byKey = byCat.get(d.categoria);
    const k = `${d.cuentaContab}|${d.idConcepto}`;
    let r = byKey.get(k);
    if (!r) {
      r = {
        cuentaContab:    d.cuentaContab,
        nCuentaContable: d.nCuentaContable,
        idConcepto:      d.idConcepto,
        nombreLargo:     d.nombreLargo,
        debe: 0, haber: 0, neto: 0, filas: 0,
      };
      byKey.set(k, r);
    }
    r.debe += d.debe; r.haber += d.haber; r.neto += d.neto; r.filas++;
  }
  // Reemplazar Map(key→row) por array ordenado
  for (const [, byCat] of byCC) {
    for (const [cat, byKey] of byCat) {
      const arr = [...byKey.values()].sort((a, b) =>
        a.cuentaContab.localeCompare(b.cuentaContab, 'es') ||
        a.idConcepto.localeCompare(b.idConcepto, 'es')
      );
      byCat.set(cat, arr);
    }
  }
  return byCC;
}

/**
 * Pestaña "Desglose por CC" — rolled-up por CC × Categoría × Cuenta × Concepto.
 * Empieza con cada CC mostrando todas sus categorías (PRECIO, ASIG, CARGAS, PROV, PROV CCSS),
 * con subtotal por categoría dentro del CC, total por CC y total general al final.
 * Los totalizadores son FÓRMULAS de Excel (SUM) — así parece hecho a mano.
 */
function addDesglosePorCcSheet(wb, detalle) {
  const byCC = buildCcCatRollup(detalle);
  const sortedCCs = [...byCC.keys()].sort((a, b) => a.localeCompare(b, 'es'));

  const ws = wb.addWorksheet('Desglose por CC');
  ws.columns = [
    { width: 22 }, { width: 18 }, { width: 16 }, { width: 28 },
    { width: 14 }, { width: 28 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 8 },
  ];

  const solidFill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const base = { name: 'Calibri', size: 10 };
  const bold = { ...base, bold: true };
  const numFmt = '#,##0.00';

  // Header
  const hdr = ws.addRow([
    'CC Rendimiento', 'Categoría', 'CUENTA_CONTAB', 'N_CUENTA_CONTABLE',
    'ID_CONCEPTO', 'NOMBRE_LARGO', 'DEBE', 'HABER', 'NETO', 'Filas',
  ]);
  hdr.font = { ...bold };
  hdr.eachCell(cell => {
    cell.fill = solidFill('FFE0E0E0');
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { bottom: { style: 'medium', color: { argb: 'FFB0B0B0' } } };
  });

  // Helper: arma la fórmula SUM con un rango de filas + las columnas numéricas
  const sumRange = (col, fromRow, toRow) => `SUM(${col}${fromRow}:${col}${toRow})`;
  const sumRefs  = (col, rowNums) => `SUM(${rowNums.map(r => `${col}${r}`).join(',')})`;

  let currentRow = 1;  // fila 1 = header
  const ccTotalRowNums = [];

  for (const cc of sortedCCs) {
    const byCat = byCC.get(cc);
    const sortedCats = [...byCat.keys()].sort((a, b) =>
      DETAIL_CAT_ORDER.indexOf(a) - DETAIL_CAT_ORDER.indexOf(b)
    );
    const catSubtotalRowNums = [];

    for (const cat of sortedCats) {
      const rolled = byCat.get(cat);
      const catFirstDataRow = currentRow + 1;

      for (const rr of rolled) {
        const dr = ws.addRow([
          cc, cat, rr.cuentaContab, rr.nCuentaContable,
          rr.idConcepto, rr.nombreLargo,
          rr.debe, rr.haber, rr.neto, rr.filas,
        ]);
        dr.eachCell((cell, col) => {
          cell.font = { ...base };
          if (col >= 7 && col <= 9) cell.numFmt = numFmt;
          if (col >= 7) cell.alignment = { horizontal: 'right' };
        });
        currentRow++;
      }

      const catLastDataRow = currentRow;
      // Subtotal por categoría (dentro del CC) con fórmulas
      const subDebe  = rolled.reduce((s, r) => s + r.debe, 0);
      const subHaber = rolled.reduce((s, r) => s + r.haber, 0);
      const subNeto  = rolled.reduce((s, r) => s + r.neto, 0);
      const subFilas = rolled.reduce((s, r) => s + r.filas, 0);

      const sub = ws.addRow([
        '', `Subtotal ${cat}`, '', '', '', '',
        { formula: sumRange('G', catFirstDataRow, catLastDataRow), result: subDebe },
        { formula: sumRange('H', catFirstDataRow, catLastDataRow), result: subHaber },
        { formula: sumRange('I', catFirstDataRow, catLastDataRow), result: subNeto },
        { formula: sumRange('J', catFirstDataRow, catLastDataRow), result: subFilas },
      ]);
      sub.eachCell((cell, col) => {
        cell.font = { ...bold };
        cell.fill = solidFill('FFF5F5F5');
        if (col >= 7 && col <= 9) cell.numFmt = numFmt;
        if (col >= 7) cell.alignment = { horizontal: 'right' };
      });
      currentRow++;
      catSubtotalRowNums.push(currentRow);
    }

    // Total por CC (suma de los subtotales por categoría)
    const ccDebe  = catSubtotalRowNums.length > 0
      ? sortedCats.reduce((s, c) => s + byCat.get(c).reduce((ss, r) => ss + r.debe, 0), 0)
      : 0;
    const ccHaber = sortedCats.reduce((s, c) => s + byCat.get(c).reduce((ss, r) => ss + r.haber, 0), 0);
    const ccNeto  = sortedCats.reduce((s, c) => s + byCat.get(c).reduce((ss, r) => ss + r.neto, 0), 0);
    const ccFilas = sortedCats.reduce((s, c) => s + byCat.get(c).reduce((ss, r) => ss + r.filas, 0), 0);

    const ccTotal = ws.addRow([
      `Total ${cc}`, '', '', '', '', '',
      { formula: sumRefs('G', catSubtotalRowNums), result: ccDebe },
      { formula: sumRefs('H', catSubtotalRowNums), result: ccHaber },
      { formula: sumRefs('I', catSubtotalRowNums), result: ccNeto },
      { formula: sumRefs('J', catSubtotalRowNums), result: ccFilas },
    ]);
    ccTotal.eachCell((cell, col) => {
      cell.font = { ...bold };
      cell.fill = solidFill('FFD0E4F5');
      cell.border = { top: { style: 'thin', color: { argb: 'FF8FBADD' } } };
      if (col >= 7 && col <= 9) cell.numFmt = numFmt;
      if (col >= 7) cell.alignment = { horizontal: 'right' };
    });
    currentRow++;
    ccTotalRowNums.push(currentRow);

    // Fila en blanco separadora entre CCs
    ws.addRow([]);
    currentRow++;
  }

  // TOTAL GENERAL: suma de los totales por CC
  let grandDebe = 0, grandHaber = 0, grandNeto = 0, grandFilas = 0;
  for (const [, byCat] of byCC) {
    for (const [, rolled] of byCat) {
      for (const r of rolled) { grandDebe += r.debe; grandHaber += r.haber; grandNeto += r.neto; grandFilas += r.filas; }
    }
  }

  const grand = ws.addRow([
    'TOTAL GENERAL', '', '', '', '', '',
    { formula: sumRefs('G', ccTotalRowNums), result: grandDebe },
    { formula: sumRefs('H', ccTotalRowNums), result: grandHaber },
    { formula: sumRefs('I', ccTotalRowNums), result: grandNeto },
    { formula: sumRefs('J', ccTotalRowNums), result: grandFilas },
  ]);
  grand.eachCell((cell, col) => {
    cell.font = { ...bold };
    cell.fill = solidFill('FFDCDCDC');
    cell.border = { top: { style: 'medium', color: { argb: 'FF808080' } } };
    if (col >= 7 && col <= 9) cell.numFmt = numFmt;
    if (col >= 7) cell.alignment = { horizontal: 'right' };
  });

  ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 10 } };
}

/**
 * Pestaña "Detalle por empleado" — el mismo zoom de la pantalla pero plano:
 * una fila por CC × Categoría × Cuenta × Concepto × Empleado, con autofiltro
 * para poder filtrar como tabla dinámica.
 */
/** "Sí, desde <centro> (<código>)" para una fila movida por la regla por legajo; vacío si no. */
function movidoDesde(d) {
  if (!d.movidoPorLegajo) return '';
  const centro = d.ccOriginal || '(sin centro)';
  return `Sí, desde ${centro}${d.ccCodigoOriginal ? ` (${d.ccCodigoOriginal})` : ''}`;
}

function addDetallePorEmpleadoSheet(wb, detalle) {
  const byKey = new Map();
  for (const d of detalle) {
    // Las filas movidas por la regla por legajo no se juntan con las que ya
    // venían en el área: cada una conserva de qué centro del asiento vino.
    const k = [d.ccRendimiento, d.categoria, d.cuentaContab, d.idConcepto, d.idEmpleado, movidoDesde(d)].join('|');
    let r = byKey.get(k);
    if (!r) {
      r = {
        cc:              d.ccRendimiento,
        cat:             d.categoria,
        cuentaContab:    d.cuentaContab,
        nCuentaContable: d.nCuentaContable,
        idConcepto:      d.idConcepto,
        nombreLargo:     d.nombreLargo,
        idEmpleado:      d.idEmpleado,
        empleadoNombre:  d.empleadoNombre || '',
        movido:          movidoDesde(d),
        debe: 0, haber: 0, neto: 0, asientos: 0,
      };
      byKey.set(k, r);
    }
    if (!r.empleadoNombre && d.empleadoNombre) r.empleadoNombre = d.empleadoNombre;
    r.debe += d.debe; r.haber += d.haber; r.neto += d.neto; r.asientos++;
  }

  const flatRows = [...byKey.values()].sort((a, b) =>
    a.cc.localeCompare(b.cc, 'es') ||
    DETAIL_CAT_ORDER.indexOf(a.cat) - DETAIL_CAT_ORDER.indexOf(b.cat) ||
    a.cuentaContab.localeCompare(b.cuentaContab, 'es') ||
    a.idConcepto.localeCompare(b.idConcepto, 'es') ||
    Math.abs(b.neto) - Math.abs(a.neto)
  );

  const ws = wb.addWorksheet('Detalle por empleado');
  ws.columns = [
    { width: 22 }, { width: 18 }, { width: 16 }, { width: 28 },
    { width: 14 }, { width: 28 }, { width: 12 }, { width: 28 },
    { width: 16 }, { width: 16 }, { width: 16 }, { width: 9 }, { width: 34 },
  ];

  const solidFill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const base = { name: 'Calibri', size: 10 };
  const bold = { ...base, bold: true };
  const numFmt = '#,##0.00';

  const hdr = ws.addRow([
    'CC Rendimiento', 'Categoría', 'CUENTA_CONTAB', 'N_CUENTA_CONTABLE',
    'ID_CONCEPTO', 'NOMBRE_LARGO', 'Legajo', 'Apellido y Nombre',
    'DEBE', 'HABER', 'NETO', 'Asientos', 'Movido por regla de legajo',
  ]);
  hdr.font = { ...bold };
  hdr.eachCell(cell => {
    cell.fill = solidFill('FFE0E0E0');
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { bottom: { style: 'medium', color: { argb: 'FFB0B0B0' } } };
  });

  for (const r of flatRows) {
    const dr = ws.addRow([
      r.cc, r.cat, r.cuentaContab, r.nCuentaContable,
      r.idConcepto, r.nombreLargo, r.idEmpleado, r.empleadoNombre,
      r.debe, r.haber, r.neto, r.asientos, r.movido,
    ]);
    dr.eachCell((cell, col) => {
      cell.font = { ...base };
      if (col >= 9 && col <= 11) cell.numFmt = numFmt;
      if (col >= 9 && col <= 12) cell.alignment = { horizontal: 'right' };
    });
  }

  ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 13 } };
}

/**
 * Las filas y el TOTAL GENERAL de la hoja "Resumen": los mismos centros que la Planilla en pantalla, con los que
 * están sólo en la Contabilidad, así los dos totales dan igual.
 *
 * El total va con fórmulas y no con valores: es más auditable para el cliente. Las filas de datos arrancan en la 3
 * (el encabezado ocupa dos) y las columnas son fijas por contrato: código, nombre y tres por categoría. El CTRL es
 * la resta de los dos totales y no la suma de su columna: el centro que está en un solo archivo no tiene CTRL.
 *
 * El FAL va antes del COSTO TOTAL, como en el reporte de Meta4 (D-218). Por centro sólo lo trae el Rendimiento: la
 * Contabilidad lo carga sin centro de costo, así que CONTA y CTRL van vacíos en cada centro (ni repartidos ni en
 * 0,00) y con importe en el TOTAL. `notas` son los renglones que lo explican abajo de la tabla.
 */
export function resumenParaExcel(results) {
  const { filas } = contarCentros(results);
  const primera = 3, ultima = 2 + filas.length, filaTotal = ultima + 1;
  const letra = n => (n > 26 ? String.fromCharCode(64 + Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + (n - 1) % 26);

  const totalRow = { ccCode: 'TOTAL GENERAL', ccName: '' };
  // Sin ningún dato en la columna, la celda va vacía: un 0,00 diría que hay dato y vale cero.
  const celda = (formula, result) => (result === null ? null : { formula, result });
  const colFal = 3 + COMPONENT_COLS.length * 3;
  COLS.forEach((c, i) => {
    const desde = c.key === 'total' ? colFal + 3 : 3 + i * 3;
    const rend = letra(desde), conta = letra(desde + 1);
    totalRow[c.rKey] = celda(`SUM(${rend}${primera}:${rend}${ultima})`, sumColumn(filas, c.rKey));
    totalRow[c.cKey] = celda(`SUM(${conta}${primera}:${conta}${ultima})`, sumColumn(filas, c.cKey));
    totalRow[c.dKey] = celda(`${conta}${filaTotal}-${rend}${filaTotal}`, totalDeControl(filas, c.cKey, c.rKey, c.dKey));
  });

  const notas = [];
  const { fal } = results;
  const rend = letra(colFal), conta = letra(colFal + 1);
  // Una corrida guardada antes no tiene el FAL de cada centro: ahí el total va como valor, no como suma de nada.
  const porCentro = filas.some(f => f.rFal != null);
  if (porCentro) {
    totalRow.rFal = celda(`SUM(${rend}${primera}:${rend}${ultima})`, totalFalRend(filas, fal));
  }
  if (fal) {
    if (!porCentro) totalRow.rFal = fal.rend;
    totalRow.cFal = fal.conta;
    totalRow.dFal = celda(`${conta}${filaTotal}-${rend}${filaTotal}`, fal.dif);
    if (fal.aviso) notas.push(`FAL sin comparar. ${fal.aviso}`);
    if (fal.conta !== null) notas.push(`El FAL de la Contabilidad se toma por total (${fal.donde}), sin abrir por centro de costo: CONTA y CTRL van sólo en el TOTAL GENERAL.`);
    if (!porCentro && fal.rend !== null) notas.push('Esta corrida es anterior al FAL por centro: volvé a correr el control para verlo abierto.');
    notas.push('COSTO TOTAL es la suma de las cinco categorías: no incluye el FAL ni los retiros.');
  }
  return { filas, totalRow, notas };
}

// La hoja "Resumen" migró a `writeGroupedContractSheet` (specs/contrato-export.md,
// "Lo que faltaba para migrar los writers del Paso 6" — D-047); las otras 3
// hojas (Desglose por CC, Detalle por empleado, CCs sólo en CONTA) no tienen
// contrato — son cálculo dinámico, ver la nota de "Los 2 que no se declaran"
// en contracts.js — y siguen armándose a mano, sin cambios. `contracts.js`
// importa `COLS` de `rendVsTabu.js`; este archivo tiene su PROPIA copia local
// de `COLS` (mismas categorías, `cKey` en vez de `tKey`) así que no hay ciclo
// de módulos acá — pero `import()` sigue siendo dinámico por prolijidad con el
// resto de los exports de Rendimiento (D-041).
async function exportRendVsAsientoToXlsx(results) {
  await loadExcelJS();
  const { ccsSoloEnConta, meta, period } = results;
  const detalle  = meta?.detalle || [];
  const pSuffix  = periodSuffix(period);
  const { EXPORT_CONTRACTS } = await import('../exports/contracts.js');
  const { writeGroupedContractSheet } = await import('../exports/contractSheet.js');

  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();

  const solidFill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const base    = { name: 'Calibri', size: 10 };
  const bold    = { ...base, bold: true };
  const numFmt  = '#,##0.00';
  const GRAY_HDR = 'FFE0E0E0';

  const { filas, totalRow, notas } = resumenParaExcel(results);

  const wsResumen = writeGroupedContractSheet(wb, EXPORT_CONTRACTS.rend_vs_asiento, filas, {
    tolerance: toleranceOfResults(results),   // el monto de la corrida, no $ 0,01: el rojo del Excel es el de la pantalla
    totalRow,
    dimIf: r => r.sinContaData || r.soloEnConta,
    // El sub-encabezado real lleva el período ("Rend abr26") — un dato de la
    // corrida, no del contrato (que declara sólo 'Rend'/'CONTA' como default
    // de pantalla/CSV).
    headerLabel: c => {
      if (c.label === 'Rend' || c.label === 'CONTA') return `${c.label} ${pSuffix}`;
      return c.label;
    },
  });
  if (notas.length > 0) {
    wsResumen.addRow([]);
    for (const nota of notas) wsResumen.addRow([nota]).getCell(1).font = { ...base, italic: true };
  }

  // ── Pestaña: Desglose por CC (rolled-up con subtotales por CC y categoría) ──
  if (detalle.length > 0) {
    addDesglosePorCcSheet(wb, detalle);
    addDetallePorEmpleadoSheet(wb, detalle);
  }

  if (ccsSoloEnConta && ccsSoloEnConta.length > 0) {
    const ws2 = wb.addWorksheet('CCs sólo en CONTA');
    ws2.columns = [{ width: 30 }, ...COLS.map(() => ({ width: 18 }))];
    const h2 = ws2.addRow(['Centro de Costo', ...COLS.map(c => c.label)]);
    h2.font = { ...bold };
    h2.eachCell(cell => { cell.fill = solidFill(GRAY_HDR); cell.alignment = { horizontal: 'center' }; });
    for (const o of ccsSoloEnConta) {
      const dr = ws2.addRow([o.ccName, ...COLS.map(c => o[c.cKey])]);
      for (let col = 2; col <= COLS.length + 1; col++) {
        dr.getCell(col).numFmt = numFmt;
        dr.getCell(col).alignment = { horizontal: 'right' };
      }
    }
  }

  await downloadWorkbook(wb, `RendVsCONTA_${pSuffix}.xlsx`, { control: 'Rendimiento vs Asiento', period: period });
}
