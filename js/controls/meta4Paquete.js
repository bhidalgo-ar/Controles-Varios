// meta4Paquete.js — Controles que corren sobre el paquete de extracción de Meta4
//
// La lógica viene del script general de controles ADP (`correr_controles.py`,
// carpeta de Migraciones, fuera de este repo), que corrió en 10 clientes Meta4
// con noviembre 2026. Ese script tiene dos mitades: una baja la base a CSV y la
// otra calcula sobre esos CSV. Acá vive la segunda mitad, reescrita en JS; la
// primera la hace el portero de extracciones y llega como el paquete. Ver
// specs/importador-paquete-meta4.md.
//
// Primera versión (§10 de la spec):
//   · 01 Variación de netos, la de los scripts (D6, decidido el 04/12/2026): el
//     neto del mes contra el del anterior, con los retroactivos adentro y en una
//     columna aparte, y además el neto sin retroactivo, anticipos ni haberes no
//     habituales; marca si cualquiera de los dos varía más del umbral.
//   · 05 Vacaciones pagas contra descontadas.
//   · 06 Datos bancarios.
//   · 07 Dotación.
//   · Después: 04 Sobregiros y, de la fase 6A del anexo, 16 Vencimientos, 17
//     Netos imposibles y 18 Acumuladores negativos
//     (specs/importador-paquete-meta4-anexo-controles.md).
//   · Todo hallazgo sale "a revisar" (D3): el script deja una sugerencia y la
//     pantalla la muestra al lado, pero no clasifica sola.
//
// Reglas del repo que valen acá igual que en el resto:
//   · El acumulado largo trae UNA FILA POR PAGO, IMPUTACIÓN Y COLUMNA: todo se
//     suma por legajo y mes de pago, nunca se pisa (consolidación por legajo).
//     Una liquidación final pagada después de la baja sigue entrando.
//   · La clave de legajo es la del cliente (`makeLegajoKey`, D-038).
//   · Un concepto que la base no tiene no se completa con cero: el control sale
//     "no corrió" con el motivo.

import { makeLegajoKey } from '../utils/legajo.js';
import { fechaPaquete, acumularFilas } from '../parsers/meta4PaqueteParser.js';
import { resumenStats } from './resumenStats.js';
import { renderResumenDetalle, renderVerdict, renderTiles, renderIssues, renderChecks } from '../ui/resultBlocks.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmtNum } from '../utils/currency.js';

// ── Criterios (a la vista, para cambiarlos en un solo lugar) ─────────────────

/** Umbral de variación del neto, en %. Decisión de Guille del 03/12/2026. */
export const UMBRAL_NETOS_PCT = 20;

/** Meses hacia atrás que miran la habitualidad de un haber (MESES_HABITUAL del script). */
export const MESES_HABITUAL = 3;

/**
 * 16: meses desde el alta en que termina el período de prueba cuando no está
 * cargado (MESES_PRUEBA del script). Lectura del script, abierta en la spec §11.
 */
export const MESES_PRUEBA = 6;

/** 04: ventana de sobregiros y recuperos, contando el mes controlado (13 meses en el script). */
export const MESES_SOBREGIRO = 13;

/** Un peso de float que no es diferencia (TOLERANCIA_IGUAL del script, un centavo). */
const TOL_IGUAL = 0.01;

/**
 * Para comparar CANTIDADES (días de vacaciones) que tienen que ser iguales. No
 * es el monto de diferencia del cliente (eso es para importes): es el redondeo
 * de una cantidad que Meta4 graba con decimales.
 */
const EPS_CANTIDAD = 0.001;

/**
 * Conceptos del producto Meta4 que usan los controles. Son **semilla**, no
 * identidad (D-035/D-039): el número es el mismo en las bases que se vieron
 * (Piano, PGI, GSMA y las de la corrida del 03/12), y la COLUMNA donde graba
 * cada uno se lee del catálogo de conceptos del paquete, nunca se escribe a
 * mano. Si en una base el concepto no existe o no tiene columna, el control que
 * lo usa no corre y lo dice.
 */
export const META4_ANCLAS = {
  neto:      { ids: ['9000'], label: 'Neto a cobrar' },
  ganancias: { ids: ['5010'], label: 'Retención de Ganancias' },
  vac_pagos: { ids: ['3550'], label: 'Días de vacaciones pagos' },
  vac_desc:  { ids: ['450'],  label: 'Días de vacaciones descontados' },
  // 04: además del número, el nombre tiene que ser de la familia (ver runM4pSobregiros).
  sobregiro: { ids: ['8508'], label: 'Ajuste por neto negativo (sobregiro)' },
  recupero:  { ids: ['8505'], label: 'Recupero del ajuste negativo' },
};

// ── Utilidades de período ────────────────────────────────────────────────────

/** 'AAAA-MM' corrido k meses (k puede ser negativo). */
export function mesMas(period, k) {
  const [a, m] = period.split('-').map(Number);
  const t = a * 12 + (m - 1) + k;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
}

const primerDia = (period) => `${period}-01`;

/** Importe al centavo: la suma de filas en float deja residuos (0,1 + 0,2). */
const centavos = (v) => Math.round(v * 100) / 100;
/** Porcentaje sin el ruido del float, para que un 20 % justo no supere el umbral de 20. */
const redondoPct = (v) => Math.round(v * 1e6) / 1e6;
function ultimoDia(period) {
  const [a, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${period}-${String(d).padStart(2, '0')}`;
}
const entre = (iso, desde, hasta) => !!iso && iso >= desde && iso <= hasta;

function norm(txt) {
  return String(txt ?? '').toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[.\s]+/g, ' ').trim();
}

// ── El paquete en memoria ────────────────────────────────────────────────────

/**
 * Arma el modelo del paquete: el acumulado largo sumado por legajo, pago e
 * imputación, más los maestros que usan los controles. Es el equivalente de la
 * clase `Datos` del script.
 *
 * @param {Record<string, object[]>} tablas - nombre de tabla → filas del CSV
 * @param {{ legajoKeyMode?: string, empresas?: string[] }} [opts]
 *   empresas: si la base tiene varias, a cuáles se restringe (vacío = todas).
 */
export function armarPaquete(tablas, { legajoKeyMode, empresas = [] } = {}) {
  const keyFn = makeLegajoKey(legajoKeyMode);
  const empresasSel = new Set((empresas || []).map(e => String(e).trim()).filter(Boolean));

  // Historia de empresas por legajo, para el corte por empresa a la fecha del
  // pago: la ÚLTIMA fila que empezó antes o el mismo día del pago, sin mirar su
  // fin (una final se paga después de la baja, con la fila ya cerrada).
  const histEmp = new Map();
  for (const r of tablas.hist_empresas || []) {
    const leg = keyFn(r.ID_EMPLEADO);
    if (!histEmp.has(leg)) histEmp.set(leg, []);
    histEmp.get(leg).push({ inicio: fechaPaquete(r.FEC_INICIO), fin: fechaPaquete(r.FEC_FIN), empresa: String(r.ID_EMPRESA ?? '').trim() });
  }
  for (const filas of histEmp.values()) filas.sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
  const empresasDeLaBase = [...new Set([...histEmp.values()].flat().map(h => h.empresa).filter(Boolean))].sort();

  function empresaAlPago(leg, fechaPago) {
    const filas = histEmp.get(leg) || [];
    let ult = null;
    for (const h of filas) if (h.inicio && h.inicio <= fechaPago) ult = h;
    return ult ? ult.empresa : null;
  }
  const estuvoEnLaEmpresa = (leg) => (histEmp.get(leg) || []).some(h => empresasSel.has(h.empresa));
  const filtraEmpresa = empresasSel.size > 0;

  // Acumulado largo: T[legajo|pago|imputación] → { columna: suma }. Llega ya
  // sumado por legajo tal como vino (`nuevoAcumulado`, que se arma mientras se
  // lee el archivo); acá se le aplica la clave de legajo del cliente (dos
  // legajos '007' y '7' pueden ser el mismo, D-038: se SUMAN) y el corte por
  // empresa a la fecha de cada pago.
  const acum = tablas.acumulado_largo?.esAcumulado ? tablas.acumulado_largo : acumularFilas(tablas.acumulado_largo || []);
  const T = new Map();
  const porMes = new Map();          // 'AAAA-MM' → Map(legajo → Set(clave de T))
  const sociedad = new Map();
  const filaSociedad = new Map();
  const colsConValor = new Set();    // sólo de lo que pasó el corte por empresa
  const ilegibles = acum.ilegibles;
  let fueraDeEmpresa = 0;            // filas del acumulado
  for (const e of acum.entradas.values()) {
    const leg = keyFn(e.legajo);
    const { pago, imput } = e;
    if (filtraEmpresa && !empresasSel.has(empresaAlPago(leg, pago))) { fueraDeEmpresa += e.filas; continue; }
    if (e.sociedad && e.filaSociedad > (filaSociedad.get(leg) ?? -1)) {
      sociedad.set(leg, e.sociedad);
      filaSociedad.set(leg, e.filaSociedad);
    }
    const k = `${leg}|${pago}|${imput ?? ''}`;
    if (!T.has(k)) T.set(k, { leg, pago, imput, cols: new Map() });
    const cols = T.get(k).cols;
    for (const [col, v] of e.cols) { cols.set(col, (cols.get(col) || 0) + v); colsConValor.add(col); }
    const mes = pago.slice(0, 7);
    if (!porMes.has(mes)) porMes.set(mes, new Map());
    const m = porMes.get(mes);
    if (!m.has(leg)) m.set(leg, new Set());
    m.get(leg).add(k);
  }

  // Qué columnas existen en el acumulado. Con `rl_columnas` se sabe aunque estén
  // en cero; sin ella sólo se ven las que tienen algún valor, y la pantalla lo
  // aclara (no se puede distinguir "no existe" de "vino en cero").
  const colsRl = tablas.rl_columnas
    ? new Set(tablas.rl_columnas.map(r => String(r.columna ?? '').trim().toUpperCase()).filter(Boolean))
    : colsConValor;

  const conceptos = new Map();
  for (const r of tablas.conceptos || []) {
    const id = String(r.ID_CONCEPTO ?? '').trim().replace(/\.0+$/, '');
    if (id) conceptos.set(id, r);
  }

  // Totales de la liquidación y normas: qué columnas suman a cada total según
  // el bitmap SALIDA_TOTAL (posición = id del total − 1), como el script.
  const totales = new Map();
  for (const r of tablas.totales || []) {
    const id = parseInt(r.ID_TOTAL, 10);
    if (Number.isFinite(id)) totales.set(id, String(r.N_TOTAL ?? ''));
  }
  const colsDeConcepto = (idConcepto) => {
    const c = conceptos.get(String(idConcepto ?? '').trim().replace(/\.0+$/, ''));
    const col = String(c?.N_ACUMULADO ?? '').trim().toUpperCase();
    return col && colsRl.has(col) ? col : null;
  };

  const fases = new Map();
  for (const r of tablas.fases_alta || []) {
    const leg = keyFn(r.ID_EMPLEADO);
    if (filtraEmpresa && !estuvoEnLaEmpresa(leg)) continue;
    if (!fases.has(leg)) fases.set(leg, []);
    fases.get(leg).push({ alta: fechaPaquete(r.FEC_ALTA_EMPLEADO), baja: fechaPaquete(r.FEC_BAJA) });
  }

  const paquete = {
    tablas, keyFn, empresasDeLaBase, empresasSel: [...empresasSel],
    ilegibles, fueraDeEmpresa,
    colsRlDerivadas: !tablas.rl_columnas,
    mesesConPagos: [...porMes.keys()].sort(),
    sociedad, fases, histEmp,

    /** Columna del acumulado de un concepto ancla, o null si la base no la tiene. */
    col(ancla) {
      for (const id of META4_ANCLAS[ancla].ids) {
        const c = conceptos.get(id);
        const col = String(c?.N_ACUMULADO ?? '').trim().toUpperCase();
        if (col && colsRl.has(col)) return col;
      }
      return null;
    },

    /** Por qué no se encontró la columna de un ancla, en castellano. */
    faltaAncla(ancla) {
      const { ids, label } = META4_ANCLAS[ancla];
      const c = ids.map(id => conceptos.get(id)).find(Boolean);
      if (!c) return `el concepto ${ids.join('/')} (${label}) no está en el catálogo de conceptos del paquete`;
      const col = String(c.N_ACUMULADO ?? '').trim();
      if (!col) return `el concepto ${ids.join('/')} (${label}) no graba en ninguna columna del acumulado largo`;
      return `la columna ${col} del concepto ${ids.join('/')} (${label}) no está en el acumulado largo`
        + (tablas.rl_columnas ? '' : ' (el paquete no trae rl_columnas: puede existir y haber venido toda en cero)');
    },

    /** Legajos con algún valor en el acumulado en los pagos del mes. */
    liquidados(period) {
      return [...(porMes.get(period)?.keys() || [])].sort();
    },

    /**
     * Suma de columnas en los pagos del mes de un legajo (todas las
     * imputaciones). `soloRetro`: true = sólo lo imputado a un mes anterior;
     * false = sólo lo del mes.
     */
    suma(leg, period, columnas, soloRetro = null) {
      const claves = porMes.get(period)?.get(leg);
      if (!claves) return 0;
      let s = 0;
      for (const k of claves) {
        const t = T.get(k);
        const esRetro = !!t.imput && t.imput.slice(0, 7) < period;
        if (soloRetro !== null && esRetro !== soloRetro) continue;
        for (const c of columnas) s += t.cols.get(c) || 0;
      }
      return s;
    },

    /** La última fecha de pago del legajo en el mes. */
    fechaPago(leg, period) {
      const claves = porMes.get(period)?.get(leg);
      if (!claves) return null;
      return [...claves].map(k => T.get(k).pago).sort().pop();
    },

    tieneMes(period) { return porMes.has(period); },

    /** ¿El legajo tiene algún pago en el mes? (`pagos_del_mes` del script). */
    cobroEnMes(leg, period) { return !!porMes.get(period)?.has(leg); },

    /** Columnas que existen en el acumulado largo. */
    colsRl,

    /** Conceptos del catálogo que graban en una columna. */
    conceptosDeColumna(col) {
      return [...conceptos.values()].filter(c => String(c.N_ACUMULADO ?? '').trim().toUpperCase() === col);
    },

    /** Ids de los totales cuyo nombre (normalizado) cumple la prueba. */
    totalesPorNombre(prueba) {
      return [...totales.entries()].filter(([, n]) => prueba(norm(n))).map(([id]) => id);
    },

    /** Columnas de los conceptos que suman a un total, según el bitmap de las normas. */
    colsQueSumanA(idTotal) {
      const out = new Set();
      for (const r of tablas.normas || []) {
        const bm = String(r.SALIDA_TOTAL ?? '');
        if (bm.length >= idTotal && bm[idTotal - 1] === '1') {
          const col = colsDeConcepto(r.ID_CONCEPTO);
          if (col) out.add(col);
        }
      }
      return out;
    },

    /** Columnas de los conceptos que SON esos totales (norma con ID_TOTAL), como `cols_de_totales`. */
    colsDeTotales(idsTotal) {
      const ids = new Set(idsTotal);
      const out = new Set();
      for (const r of tablas.normas || []) {
        const id = parseInt(String(r.ID_TOTAL ?? '').trim(), 10);
        if (!Number.isFinite(id) || !ids.has(id)) continue;
        const col = colsDeConcepto(r.ID_CONCEPTO);
        if (col) out.add(col);
      }
      return [...out].sort();
    },

    /** Columnas de conceptos que son un total o se llaman "acumulado…" (para el 18). */
    colsTotalesYAcumulados() {
      const out = new Set();
      for (const r of tablas.normas || []) {
        if (!String(r.ID_TOTAL ?? '').trim()) continue;
        const col = colsDeConcepto(r.ID_CONCEPTO);
        if (col) out.add(col);
      }
      for (const c of conceptos.values()) {
        const col = String(c.N_ACUMULADO ?? '').trim().toUpperCase();
        if (col && colsRl.has(col) && norm(c.NOMBRE_LARGO).includes('acumulad')) out.add(col);
      }
      return [...out].sort();
    },

    /** Nombre del concepto en el catálogo del paquete, o '' si no está. */
    nombreConcepto(id) {
      return String(conceptos.get(String(id))?.NOMBRE_LARGO ?? '');
    },
  };
  return paquete;
}

// ── Qué necesita cada control (lo lee la pantalla para "qué puedo correr") ───

/**
 * Por control: tablas obligatorias, cuántos meses de pagos necesita (contando
 * el controlado) y qué conceptos ancla. `evaluarNecesidades` arma con esto el
 * "listo / le falta X" sin lógica aparte por control.
 */
export const NECESIDADES = {
  // 01: el mes, el anterior y los 3 anteriores a ése para la habitualidad.
  m4p_netos:      { tablas: ['acumulado_largo', 'conceptos', 'totales', 'normas'], meses: 2 + MESES_HABITUAL, anclas: ['neto'] },
  m4p_vacaciones: { tablas: ['acumulado_largo', 'conceptos'], meses: 2, anclas: ['vac_pagos', 'vac_desc'] },
  m4p_bancarios:  { tablas: ['acumulado_largo', 'conceptos', 'datos_pago', 'formas_pago'], meses: 1, anclas: ['neto'] },
  m4p_dotacion:   { tablas: ['acumulado_largo', 'fases_alta', 'hist_empresas'], meses: 2, anclas: [] },
  // 04: las anclas se resuelven adentro, porque un cliente sin sobregiros es "no aplica", no "no corre".
  m4p_sobregiros: { tablas: ['acumulado_largo', 'conceptos'], meses: MESES_SOBREGIRO, anclas: [] },
  // 16: fases_alta sólo hace falta para calcular la prueba sin fecha; sin ella se controlan las fechas cargadas.
  m4p_vencimientos: { tablas: ['acumulado_largo', 'hist_contratos'], meses: 1, anclas: [] },
  m4p_netos_imposibles: { tablas: ['acumulado_largo', 'conceptos', 'totales', 'normas'], meses: 1, anclas: ['neto'] },
  m4p_negativos:  { tablas: ['acumulado_largo', 'conceptos', 'normas'], meses: 1, anclas: [] },
};

/**
 * Lo que le falta a un control para correr con este paquete y este período.
 * Lista vacía = listo. Cada motivo está en castellano y dice qué pedir.
 *
 * @param {string} controlId
 * @param {{ tablas: Record<string, object[]>, faltantesPorTabla?: Record<string, string[]> }} carga
 * @param {object|null} paquete - el modelo de `armarPaquete`, o null si no se pudo armar
 * @param {string} period - 'AAAA-MM'
 */
export function evaluarNecesidades(controlId, carga, paquete, period) {
  const nec = NECESIDADES[controlId];
  if (!nec) return [`no hay definición de qué necesita el control ${controlId}`];
  const motivos = [];
  for (const t of nec.tablas) {
    if (!carga.tablas[t]) motivos.push(`falta la tabla ${t}`);
    else if (carga.faltantesPorTabla?.[t]?.length) {
      motivos.push(`a la tabla ${t} le faltan las columnas ${carga.faltantesPorTabla[t].join(', ')}`);
    }
  }
  if (motivos.length || !paquete) return motivos;
  for (let k = 0; k < nec.meses; k++) {
    const mes = mesMas(period, -k);
    if (!paquete.tieneMes(mes)) {
      motivos.push(`el acumulado no trae pagos de ${mes} (necesita ${nec.meses} mes${nec.meses === 1 ? '' : 'es'}: hay que pedir el paquete con más meses)`);
      break;
    }
  }
  for (const a of nec.anclas) {
    if (!paquete.col(a)) motivos.push(paquete.faltaAncla(a));
  }
  return motivos;
}

// ── Pieza común de resultados ────────────────────────────────────────────────

function sinPaquete(mapping) {
  return !mapping?.paquete || !mapping?.period
    ? { error: 'No llegó el paquete de Meta4 o el período: este control se corre desde la pantalla "Paquete Meta4".' }
    : null;
}

function noCorrio(period, motivos) {
  return { error: `No corrió: ${motivos.join('; ')}.`, period };
}

function contexto(paquete) {
  const notas = [];
  if (paquete.empresasSel.length) notas.push(`Solo la empresa ${paquete.empresasSel.join(', ')} (a la fecha de cada pago).`);
  if (paquete.ilegibles) notas.push(`${paquete.ilegibles} filas del acumulado con fecha o importe ilegible quedaron afuera.`);
  return notas;
}

// ── 01 Variación de netos (la del script: sin retro, anticipos ni no habituales)

/**
 * Neto de un legajo en un mes, separado en lo que explica una variación: el
 * retroactivo, los anticipos y los haberes no habituales. Es `neto_hab` del
 * script. `hab` es el neto sin nada de eso, que es el que se compara.
 */
function netoHabitual(p, leg, per, cols) {
  const neto = p.suma(leg, per, [cols.neto]);
  const retro = p.suma(leg, per, [cols.neto], true);
  const cuales = [];
  // El anticipo pagado suma al neto y el descontado resta: los dos se sacan.
  const ant = p.suma(leg, per, cols.antHab, false) - Math.abs(p.suma(leg, per, cols.antDesc, false));
  if (centavos(ant) !== 0) cuales.push(`anticipos ${fmtNum(centavos(ant))}`);
  // Habitual = lo cobró en CADA uno de los meses anteriores en que cobró algo
  // (un ingreso reciente tiene menos historia).
  const previos = [];
  for (let k = 1; k <= MESES_HABITUAL; k++) {
    const x = mesMas(per, -k);
    if (p.cobroEnMes(leg, x)) previos.push(x);
  }
  let nohab = 0;
  if (previos.length) {
    for (const col of cols.haberSinAnticipo) {
      const v = p.suma(leg, per, [col], false);
      if (centavos(v) !== 0 && previos.some(x => centavos(p.suma(leg, x, [col])) === 0)) {
        nohab += v;
        cuales.push(`${col} ${fmtNum(centavos(v))}`);
      }
    }
  }
  return {
    neto: centavos(neto), retro: centavos(retro), sacado: centavos(nohab + ant), cuales,
    hab: centavos(neto - retro - nohab - ant),
  };
}

export function runM4pNetos(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = evaluarNecesidades('m4p_netos', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const colNeto = p.col('neto');
  const tHab = p.totalesPorNombre(n => n === 'haberes');
  if (!tHab.length) {
    return noCorrio(period, ['no hay un total llamado "Haberes" en los totales del paquete: no se pueden separar los no habituales']);
  }
  const colsHaber = p.colsQueSumanA(tHab[0]);
  const colsDesc = new Set(p.totalesPorNombre(n => n.includes('descuento')).flatMap(t => [...p.colsQueSumanA(t)]));
  const anticipo = new Set([...p.colsRl].filter(col => p.conceptosDeColumna(col).some(c => norm(c.NOMBRE_LARGO).includes('anticip'))));
  const antHab = [...anticipo].filter(c => colsHaber.has(c)).sort();
  const antDesc = [...anticipo].filter(c => colsDesc.has(c) && !colsHaber.has(c)).sort();
  const cols = {
    neto: colNeto, antHab, antDesc,
    haberSinAnticipo: [...colsHaber].filter(c => !antHab.includes(c)).sort(),
  };
  const colIg = p.col('ganancias');
  const ant = mesMas(period, -1);

  // Como el script: se evalúa a los liquidados del mes. El que cobró el mes
  // anterior y no éste lo ve Dotación.
  const legs = p.liquidados(period);
  const filas = [];
  for (const leg of legs) {
    const a = netoHabitual(p, leg, period, cols);
    const b = netoHabitual(p, leg, ant, cols);
    if (a.neto === 0 && b.neto === 0) continue;   // neto cero los dos meses: no hay variación (lo mira 17)
    const fila = {
      legajo: leg, netoAnt: b.neto, netoAct: a.neto, retro: a.retro, dif: centavos(a.neto - b.neto),
      habAnt: b.hab, habAct: a.hab, sacadoAnt: b.sacado, sacadoAct: a.sacado,
      cualesAnt: b.cuales.join(', '), cualesAct: a.cuales.join(', '),
      igAnt: colIg ? centavos(p.suma(leg, ant, [colIg])) : null,
      igAct: colIg ? centavos(p.suma(leg, period, [colIg])) : null,
      varPct: null, varHabPct: null, alerta: false, obs: '', sugerencia: null,
    };
    if (b.neto === 0) {
      const alta = (p.fases.get(leg) || []).some(f => f.alta && f.alta >= primerDia(ant));
      fila.alerta = true;
      fila.obs = alta ? 'Sin neto el mes anterior (alta reciente)' : 'Sin neto el mes anterior';
      fila.sugerencia = alta ? 'explicado' : null;
      filas.push(fila);
      continue;
    }
    fila.varPct = redondoPct((a.neto / b.neto - 1) * 100);
    fila.varHabPct = b.hab > 0 ? redondoPct((a.hab / b.hab - 1) * 100) : null;
    const dentro = (v) => v === null || Math.abs(v) <= UMBRAL_NETOS_PCT;
    fila.alerta = !(dentro(fila.varPct) && dentro(fila.varHabPct));
    if (fila.alerta) {
      const explicado = fila.varHabPct !== null && Math.abs(fila.varHabPct) <= UMBRAL_NETOS_PCT;
      fila.sugerencia = explicado ? 'explicado' : null;
      fila.obs = explicado
        ? 'Sin retroactivo, anticipos ni no habituales la variación queda dentro del umbral'
        : fila.varHabPct === null
          ? 'Sin neto habitual el mes anterior para comparar'
          : 'La variación sigue sin retroactivo, anticipos ni no habituales';
    }
    filas.push(fila);
  }
  const base = {
    controlId: 'm4p_netos', period, mesAnterior: ant, columnaNeto: colNeto, umbralPct: UMBRAL_NETOS_PCT,
    mesesHabitual: MESES_HABITUAL, anticipos: [...antHab, ...antDesc], conGanancias: !!colIg, notas: contexto(p),
  };
  if (filas.length === 0 && legs.length) {
    // Como el script ('na'): no es una falla del control, es que el cliente no
    // paga el neto por el 9000. Se informa, no se pinta de rojo.
    return { ...base, filas: [], conteos: { evaluados: 0, alertas: 0 },
      sinDato: `El neto (columna ${colNeto}, concepto 9000) está en cero para todos los legajos en los dos meses: el cliente no paga el neto por ese concepto.` };
  }
  base.notas.push(`No habitual = haber (de los que suman al total "Haberes") que el legajo no cobró en alguno de los ${MESES_HABITUAL} meses anteriores en que cobró algo. `
    + `Anticipos (conceptos que se llaman "anticipo"), sacados de los dos meses: ${base.anticipos.join(', ') || 'ninguno'}.`);
  filas.sort((x, y) => Number(y.alerta) - Number(x.alerta) || Math.abs(y.varPct ?? 100) - Math.abs(x.varPct ?? 100));
  return { ...base, filas, conteos: { evaluados: legs.length, alertas: filas.filter(f => f.alerta).length } };
}

// ── 05 Vacaciones pagas contra descontadas ───────────────────────────────────

export function runM4pVacaciones(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = evaluarNecesidades('m4p_vacaciones', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const cp = p.col('vac_pagos');
  const cd = p.col('vac_desc');
  const ant = mesMas(period, -1);
  const legs = p.liquidados(period);
  const filas = [];
  for (const leg of legs) {
    const pagMes = p.suma(leg, period, [cp]);
    if (pagMes === 0) continue;
    const pagAnt = p.suma(leg, ant, [cp]);
    const desMes = Math.abs(p.suma(leg, period, [cd]));
    const desAnt = Math.abs(p.suma(leg, ant, [cd]));
    const saldo = pagMes + pagAnt - desMes - desAnt;
    filas.push({ legajo: leg, pagAnt, pagMes, desAnt, desMes, saldo, alerta: Math.abs(saldo) > EPS_CANTIDAD, obs: '', sugerencia: null });
  }
  filas.sort((a, b) => Number(b.alerta) - Number(a.alerta) || Math.abs(b.saldo) - Math.abs(a.saldo));
  return {
    controlId: 'm4p_vacaciones', period, mesAnterior: ant, columnas: { pagos: cp, descontados: cd },
    filas, liquidados: legs.length, notas: contexto(p),
    conteos: { evaluados: filas.length, alertas: filas.filter(f => f.alerta).length },
  };
}

// ── 06 Datos bancarios ───────────────────────────────────────────────────────

/** CBU: 22 dígitos y los dos dígitos verificadores del BCRA. */
export function cbuValido(cbu) {
  const s = String(cbu ?? '');
  if (!/^\d{22}$/.test(s)) return false;
  const d = s.split('').map(Number);
  const p1 = [7, 1, 3, 9, 7, 1, 3];
  const p2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];
  const s1 = p1.reduce((acc, w, i) => acc + d[i] * w, 0);
  const s2 = p2.reduce((acc, w, i) => acc + d[8 + i] * w, 0);
  return (10 - (s1 % 10)) % 10 === d[7] && (10 - (s2 % 10)) % 10 === d[21];
}

export function runM4pBancarios(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = evaluarNecesidades('m4p_bancarios', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const formas = new Map((p.tablas.formas_pago || []).map(r => [String(r.ID_FORMA_PAGO ?? '').trim(), String(r.N_FORMA_PAGO ?? '').trim()]));
  const colNeto = p.col('neto');
  const fin = ultimoDia(period);
  const ini = primerDia(period);
  const legs = p.liquidados(period);
  const legSet = new Set(legs);
  const vig = new Map();
  for (const r of p.tablas.datos_pago || []) {
    const leg = p.keyFn(r.ID_EMPLEADO);
    if (!legSet.has(leg) || fechaPaquete(r.FEC_FIN)) continue;
    const desde = fechaPaquete(r.FEC_INICIO);
    if (desde && desde > fin) continue;
    if (!vig.has(leg)) vig.set(leg, []);
    vig.get(leg).push(r);
  }
  const tieneFechaModif = (p.tablas.datos_pago || []).some(r => 'FEC_ULT_ACTUALIZAC' in r);

  const filas = [];
  for (const leg of legs) {
    const neto = p.suma(leg, period, [colNeto]);
    const datos = vig.get(leg) || [];
    if (!datos.length) {
      filas.push({ legajo: leg, forma: '', nombreForma: '', cbu: '', neto, alerta: true, obs: 'Sin dato de pago vigente', sugerencia: 'real' });
      continue;
    }
    for (const r of datos) {
      const fp = String(r.ID_FORMA_PAGO ?? '').trim();
      const nom = formas.get(fp) || '';
      const cbu = String(r.CBU ?? '').trim();
      let obs = '';
      if (fp === '' || fp === '0' || norm(nom).includes('desconoc') || !formas.has(fp)) {
        obs = `Forma de pago "${fp}" incorrecta o no configurada${formas.has(fp) ? '' : ' (no está en formas de pago)'}`;
      } else if (norm(nom).includes('transfer')) {
        if (!cbu) obs = 'Forma de pago por transferencia sin CBU';
        else if (!cbuValido(cbu)) obs = 'CBU con largo, caracteres o dígito verificador inválido';
      }
      // El CBU no se muestra entero en la pantalla: alcanza con los últimos 4 para ubicarlo.
      filas.push({ legajo: leg, forma: fp, nombreForma: nom, cbu, neto, alerta: !!obs, obs, sugerencia: obs ? 'real' : null });
      // El cambio del mes se informa aparte, aunque el dato ya tenga otra alerta
      // (como el script: un CBU inválido que además se cambió son dos avisos).
      if (tieneFechaModif) {
        const fu = fechaPaquete(r.FEC_ULT_ACTUALIZAC);
        if (entre(fu, ini, fin)) {
          filas.push({ legajo: leg, forma: fp, nombreForma: nom, cbu, neto, alerta: true, sugerencia: null, cambio: true,
            obs: `Dato de pago modificado el ${fu} (la tabla pisa el dato sin historia): confirmar el cambio con el empleado por otro canal` });
        }
      }
    }
  }
  filas.sort((a, b) => Number(b.alerta) - Number(a.alerta) || String(a.legajo).localeCompare(String(b.legajo)));
  const conAlerta = new Set(filas.filter(f => f.alerta).map(f => f.legajo));
  const notas = contexto(p);
  if (!tieneFechaModif) notas.push('El paquete no trae la fecha de última modificación de los datos de pago: no se pueden ver los cambios de CBU del mes.');
  return {
    controlId: 'm4p_bancarios', period, filas, notas,
    conteos: { evaluados: legs.length, alertas: conAlerta.size },
  };
}

// ── 07 Dotación ──────────────────────────────────────────────────────────────

export function runM4pDotacion(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = evaluarNecesidades('m4p_dotacion', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const ant = mesMas(period, -1);
  const iniAnt = primerDia(ant), finAnt = ultimoDia(ant);
  const ini = primerDia(period), fin = ultimoDia(period);
  const lAnt = new Set(p.liquidados(ant));
  const lAct = new Set(p.liquidados(period));
  const fases = (leg) => p.fases.get(leg) || [];
  const bajaEn = (leg, d, h) => fases(leg).some(f => entre(f.baja, d, h));
  const altaEn = (leg, d, h) => fases(leg).some(f => entre(f.alta, d, h));

  const bajasAnt = [...lAnt].filter(l => bajaEn(l, iniAnt, finAnt)).sort();
  const altasAct = [...lAct].filter(l => altaEn(l, ini, fin)).sort();
  const bajasAct = [...lAct].filter(l => bajaEn(l, ini, fin)).sort();
  // Pases entre empresas de la misma base: la fila de la historia de empresas
  // empieza o termina en el mes.
  // Con corte por empresa, sólo las filas de las empresas elegidas (en el
  // script la historia ya viene filtrada a la empresa): una fila cerrada en
  // otra empresa no es un pase que sale de ésta.
  const he = (leg) => (p.histEmp.get(leg) || [])
    .filter(h => p.empresasSel.length === 0 || p.empresasSel.includes(h.empresa));
  const entra = (l) => he(l).some(h => entre(h.inicio, ini, fin));
  const sale = (l) => he(l).some(h => entre(h.fin, iniAnt, fin));

  const esperado = new Set([...lAnt].filter(l => !bajasAnt.includes(l)).concat(altasAct));
  const faltan = [...esperado].filter(l => !lAct.has(l)).sort();
  const sobran = [...lAct].filter(l => !esperado.has(l)).sort();
  const pasesIn = sobran.filter(entra);
  const pasesOut = faltan.filter(sale);

  const filas = [];
  for (const l of faltan) {
    const pase = pasesOut.includes(l);
    filas.push({ legajo: l, caso: 'Liquidado el mes anterior y no este mes', alerta: true,
      obs: pase ? 'Su fila de esta empresa en la historia de empresas se cerró (pase a otra empresa de la base)'
        : 'Sin baja el mes anterior y no liquidado este mes',
      sugerencia: pase ? 'explicado' : null });
  }
  for (const l of sobran) {
    const pase = pasesIn.includes(l);
    // Agregado al script: la final de una baja del mes anterior que se paga este
    // mes cae acá (la baja la saca del esperado y el pago la vuelve a traer). Se
    // sigue contando como no cuadrado, igual que en el script; sólo cambia el
    // texto y la sugerencia, para que no parezca un reingreso.
    const finalTardia = !pase && bajasAnt.includes(l);
    filas.push({ legajo: l,
      caso: finalTardia ? 'Liquidado este mes con baja el mes anterior' : 'Liquidado este mes sin estar el mes anterior',
      alerta: true,
      obs: pase ? 'Entró a esta empresa en el mes según la historia de empresas (pase desde otra empresa de la base)'
        : finalTardia ? 'Probable liquidación final pagada después del mes de la baja'
          : 'Sin alta en el mes (reingreso o vuelta de licencia)',
      sugerencia: pase || finalTardia ? 'explicado' : null });
  }
  for (const l of bajasAct) filas.push({ legajo: l, caso: 'Baja del mes (liquidación final)', alerta: false, obs: '', sugerencia: null });
  for (const l of altasAct) filas.push({ legajo: l, caso: 'Alta del mes', alerta: false, obs: '', sugerencia: null });

  const esperadoN = lAnt.size - bajasAnt.length + altasAct.length + pasesIn.length - pasesOut.length;
  const cuadra = esperadoN === lAct.size && faltan.length === pasesOut.length && sobran.length === pasesIn.length;
  return {
    controlId: 'm4p_dotacion', period, mesAnterior: ant, filas, notas: contexto(p),
    cuenta: {
      anterior: lAnt.size, bajasAnt: bajasAnt.length, altas: altasAct.length,
      pasesIn: pasesIn.length, pasesOut: pasesOut.length, esperado: esperadoN,
      actual: lAct.size, bajasMes: bajasAct.length, cuadra,
    },
    // Todo hallazgo cuenta, también los que traen sugerencia "explicado": la
    // sugerencia es una pista y la decide el analista (D3), como en el script.
    conteos: { evaluados: lAct.size, alertas: new Set(filas.filter(f => f.alerta).map(f => f.legajo)).size },
  };
}

// ── 04 Sobregiros ────────────────────────────────────────────────────────────

/**
 * 04 del script: en los últimos 13 meses, lo que se le ajustó a cada legajo por
 * neto negativo (8508) tiene que haberse recuperado (8505). Se suman los
 * importes de cada mes en valor absoluto y se marca a quien le queda saldo.
 */
export function runM4pSobregiros(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = evaluarNecesidades('m4p_sobregiros', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const cg = p.col('sobregiro'), cr = p.col('recupero');
  // Se reconoce por el número de concepto Y un nombre de la familia: el mismo
  // número es otra cosa en algunas bases (un descuento de embargo, un descuento
  // de salario complementario), y eso no es un sobregiro.
  const esDeLaFamilia = (ancla) => {
    const nom = norm(p.nombreConcepto(META4_ANCLAS[ancla].ids[0]));
    return ['negativ', 'sobregir', 'recupero'].some(x => nom.includes(x));
  };
  const cgOk = !!cg && esDeLaFamilia('sobregiro');
  const crOk = !!cr && esDeLaFamilia('recupero');
  const meses = Array.from({ length: MESES_SOBREGIRO }, (_, k) => mesMas(period, -k));
  const legs = [...new Set(meses.flatMap(m => p.liquidados(m)))].sort();
  const mov = (l, col) => meses.reduce((s, m) => s + Math.abs(p.suma(l, m, [col])), 0);
  const movG = new Map(cgOk ? legs.map(l => [l, centavos(mov(l, cg))]) : []);
  const movR = new Map(crOk ? legs.map(l => [l, centavos(mov(l, cr))]) : []);
  const conMov = legs.filter(l => movG.get(l) || movR.get(l));

  const base = { controlId: 'm4p_sobregiros', period, filas: [], notas: contexto(p), conteos: { evaluados: 0, alertas: 0 } };
  if (!cgOk && !crOk) {
    const por = (ancla, col) => (!col ? p.faltaAncla(ancla)
      : `${META4_ANCLAS[ancla].ids[0]} es "${p.nombreConcepto(META4_ANCLAS[ancla].ids[0])}", no un ${ancla}`);
    return { ...base, sinDato: `el cliente no tiene conceptos de sobregiro (${por('sobregiro', cg)}; ${por('recupero', cr)}).` };
  }
  if (!conMov.length) {
    return { ...base, sinDato: `sin movimiento de sobregiro ni recupero en ${MESES_SOBREGIRO} meses.` };
  }
  if (!(cgOk && crOk)) {
    return noCorrio(period, ['hay movimiento pero falta uno de los dos conceptos (8508 ajuste por neto negativo / 8505 recupero)']);
  }
  const filas = [];
  for (const l of conMov) {
    const g = movG.get(l) || 0, r = movR.get(l) || 0;
    const saldo = centavos(g - r);
    if (saldo === 0) continue;
    filas.push({ legajo: l, sobregiros: g, recuperos: r, saldo, alerta: true, sugerencia: null,
      obs: saldo < 0 ? 'Recuperado de más: saldo a favor del empleado, revisar meses anteriores a la ventana'
        : 'Sobregiro sin recuperar: saldo a favor de la empresa' });
  }
  return { ...base, filas, desde: meses[meses.length - 1],
    conteos: { evaluados: conMov.length, alertas: filas.length } };
}

// ── 16 Vencimientos de contrato y de período de prueba ───────────────────────

/** 'AAAA-MM-DD' + k meses, con el día recortado al último del mes de llegada. */
function fechaMasMeses(iso, k) {
  const destino = mesMas(iso.slice(0, 7), k);
  const ult = Number(ultimoDia(destino).slice(8));
  return `${destino}-${String(Math.min(Number(iso.slice(8, 10)), ult)).padStart(2, '0')}`;
}

/**
 * 16 del script, con dos cambios decididos: un período de prueba que ya venció
 * antes del mes y sigue cargado sale como aviso, no como alerta (Guille,
 * 04/12/2026); y a los pasantes no se les mira el período de prueba, porque una
 * pasantía no lo tiene (anexo, §6).
 */
export function runM4pVencimientos(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = evaluarNecesidades('m4p_vencimientos', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const ini = primerDia(period), fin = ultimoDia(period);
  const finSig = ultimoDia(mesMas(period, 1));
  const legs = p.liquidados(period);
  const enMes = new Set(legs);

  // El último contrato de cada legajo liquidado (el de inicio más nuevo).
  const ult = new Map();
  for (const r of p.tablas.hist_contratos || []) {
    const l = p.keyFn(r.ID_EMPLEADO);
    if (!enMes.has(l)) continue;
    const prev = ult.get(l);
    if (!prev || String(r.FEC_INI_CONTRATO ?? '') > String(prev.FEC_INI_CONTRATO ?? '')) ult.set(l, r);
  }

  // Pasantes: la modalidad vigente de hist_tp_empl, con el nombre de mod_contrat.
  const tpEmpl = p.tablas.hist_tp_empl, modContrat = p.tablas.mod_contrat;
  const faltan = mapping.carga?.faltantesPorTabla || {};
  const tablasModalidad = !!(tpEmpl && modContrat) && !faltan.hist_tp_empl?.length && !faltan.mod_contrat?.length;
  const nombreModalidad = new Map();
  for (const r of modContrat || []) {
    const id = String(r.ID_MOD_CONTRAT ?? '').trim();
    const nombre = Object.entries(r).find(([k, v]) => k.toUpperCase().startsWith('N_') && String(v ?? '').trim())?.[1];
    if (id && !nombreModalidad.has(id)) nombreModalidad.set(id, String(nombre ?? ''));   // la primera, como el script
  }
  const modalidad = new Map();
  for (const r of tpEmpl || []) {
    if (String(r.FEC_FIN ?? '').trim()) continue;
    modalidad.set(p.keyFn(r.ID_EMPLEADO), String(r.ID_MOD_CONTRAT ?? '').trim());
  }
  // Sin ningún nombre de modalidad (mod_contrat sin columna N_…) no se puede reconocer a nadie.
  const puedeVerPasantes = tablasModalidad && [...nombreModalidad.values()].some(Boolean);
  const esPasante = (l) => norm(nombreModalidad.get(modalidad.get(l)) || '').includes('pasant');

  const filas = [];
  let conFecha = 0, calculados = 0, pasantes = 0;
  for (const l of legs) {
    const r = ult.get(l) || {};
    const pasante = puedeVerPasantes && esPasante(l);
    if (pasante) pasantes++;
    // Una fecha cargada que no se puede leer no se toma como vacía: se marca.
    const ilegible = (campo) => !!String(r[campo] ?? '').trim() && !fechaPaquete(r[campo]);
    for (const [campo, nombre] of [['FEC_FIN_CONTRATO', 'fin de contrato'], ['FEC_FIN_PER_PRUEBA', 'fin del período de prueba']]) {
      if (ilegible(campo) && !(pasante && campo === 'FEC_FIN_PER_PRUEBA')) {
        filas.push({ legajo: l, caso: 'Fecha ilegible', fecha: String(r[campo]), alerta: true, aviso: false, sugerencia: null,
          obs: `La fecha de ${nombre} vino como "${String(r[campo]).trim()}", que no se puede leer` });
      }
    }
    if (ilegible('FEC_FIN_CONTRATO')) conFecha++;   // ya marcada; cuenta como fecha cargada
    const finContrato = fechaPaquete(r.FEC_FIN_CONTRATO);
    if (finContrato) {
      conFecha++;
      if (finContrato <= fin) {
        filas.push({ legajo: l, caso: 'Fin de contrato', fecha: finContrato, alerta: true, aviso: false, sugerencia: null,
          obs: `Fin de contrato el ${finContrato}, anterior o igual al cierre del mes` });
      }
    }
    if (pasante) continue;
    const finPrueba = fechaPaquete(r.FEC_FIN_PER_PRUEBA);
    if (ilegible('FEC_FIN_PER_PRUEBA')) { conFecha++; continue; }   // ya marcada: no se calcula encima
    if (finPrueba) {
      conFecha++;
      if (finPrueba < ini) {
        filas.push({ legajo: l, caso: 'Período de prueba vencido y todavía cargado', fecha: finPrueba, alerta: false, aviso: true, sugerencia: null,
          obs: `Fin del período de prueba el ${finPrueba}, antes de este mes: dato para actualizar en Meta4 (aviso, no cuenta para el semáforo)` });
      } else if (finPrueba <= fin) {
        filas.push({ legajo: l, caso: 'Fin del período de prueba', fecha: finPrueba, alerta: true, aviso: false, sugerencia: null,
          obs: `Fin del período de prueba el ${finPrueba}, dentro del mes` });
      }
      continue;
    }
    // Sin fecha cargada: termina MESES_PRUEBA meses después del alta vigente.
    if (faltan.fases_alta?.length) continue;
    const altas = (p.fases.get(l) || []).map(f => f.alta).filter(a => a && a <= fin).sort();
    if (!altas.length) continue;
    calculados++;
    const alta = altas[altas.length - 1];
    const calc = fechaMasMeses(alta, MESES_PRUEBA);
    if (calc >= ini && calc <= finSig) {
      filas.push({ legajo: l, caso: 'Fin del período de prueba (calculado)', fecha: calc, alerta: true, aviso: false, sugerencia: null,
        obs: `Sin fecha de fin de prueba cargada: con ${MESES_PRUEBA} meses desde el alta del ${alta}, termina el ${calc} (este mes o el próximo)` });
    }
  }

  const notas = contexto(p);
  notas.push(puedeVerPasantes
    ? `${pasantes} pasante${pasantes === 1 ? '' : 's'} sin control de período de prueba (modalidad de hist_tp_empl + mod_contrat).`
    : tablasModalidad
      ? 'mod_contrat no trae el nombre de las modalidades: no se pudo reconocer a los pasantes, y a ellos también se les mira el período de prueba.'
      : 'El paquete no trae hist_tp_empl o mod_contrat (o les faltan columnas): no se pudo reconocer a los pasantes, y a ellos también se les mira el período de prueba.');
  if (!p.tablas.fases_alta || faltan.fases_alta?.length) {
    notas.push(`${p.tablas.fases_alta ? `A fases_alta le faltan las columnas ${faltan.fases_alta.join(', ')}` : 'El paquete no trae fases_alta'}: `
      + 'sólo se controlan las fechas cargadas; el fin de prueba sin fecha no se calcula.');
  }
  const base = { controlId: 'm4p_vencimientos', period, filas, notas, mesesPrueba: MESES_PRUEBA };
  if (conFecha === 0 && calculados === 0) {
    return { ...base, filas: [], conteos: { evaluados: 0, alertas: 0, avisos: 0 },
      sinDato: 'ningún legajo liquidado tiene fecha de fin de contrato ni de período de prueba cargada, ni alta para calcularla.' };
  }
  return { ...base, conFecha, calculados,
    conteos: {
      evaluados: legs.length,
      alertas: new Set(filas.filter(f => f.alerta).map(f => f.legajo)).size,
      avisos: new Set(filas.filter(f => f.aviso).map(f => f.legajo)).size,
    } };
}

// ── 17 Netos imposibles ──────────────────────────────────────────────────────

/** 17 del script: neto negativo, neto en cero con haberes, o neto mayor que los haberes. */
export function runM4pNetosImposibles(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = evaluarNecesidades('m4p_netos_imposibles', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const cn = p.col('neto');
  const colsH = p.colsDeTotales(p.totalesPorNombre(n => n === 'haberes'));
  if (!colsH.length) return noCorrio(period, ['no hay un total "Haberes" con concepto y columna en el acumulado']);
  const legs = p.liquidados(period);
  const filas = [];
  for (const l of legs) {
    const neto = centavos(p.suma(l, period, [cn]));
    const hab = centavos(p.suma(l, period, colsH));
    if (neto < 0) {
      filas.push({ legajo: l, neto, haberes: hab, alerta: true, sugerencia: 'real', obs: 'Neto negativo' });
    } else if (neto === 0 && hab > 0) {
      filas.push({ legajo: l, neto, haberes: hab, alerta: true, sugerencia: null, obs: 'Neto en cero teniendo haberes' });
    } else if (centavos(neto - hab) > TOL_IGUAL) {   // restar y redondear: hab + 0,01 en float deja residuo
      filas.push({ legajo: l, neto, haberes: hab, alerta: true, sugerencia: null,
        obs: 'Neto mayor que los haberes (devolución de Ganancias u otro)' });
    }
  }
  return { controlId: 'm4p_netos_imposibles', period, filas, notas: contexto(p),
    columnaNeto: cn, columnasHaberes: colsH,
    conteos: { evaluados: legs.length, alertas: filas.length } };
}

// ── 18 Acumuladores negativos ────────────────────────────────────────────────

/**
 * 18 del script: por legajo, cada columna de total o de acumulado sumada en
 * todas las imputaciones del mes; marca las que dan negativo. Se suman las
 * imputaciones a propósito: un retroactivo negativo es una corrección.
 */
export function runM4pNegativos(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = evaluarNecesidades('m4p_negativos', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const cols = p.colsTotalesYAcumulados();
  if (!cols.length) return noCorrio(period, ['no se encontraron columnas de totales ni de acumulados en el acumulado largo']);
  const legs = p.liquidados(period);
  const filas = [];
  for (const l of legs) {
    for (const col of cols) {
      const v = centavos(p.suma(l, period, [col]));
      if (v < -TOL_IGUAL) {
        const nombres = p.conceptosDeColumna(col).map(c => c.NOMBRE_LARGO).filter(Boolean).join(' / ');
        filas.push({ legajo: l, columna: col, concepto: nombres, valor: v, alerta: true, sugerencia: null,
          obs: 'Negativo en el mes con todas las imputaciones sumadas' });
      }
    }
  }
  return { controlId: 'm4p_negativos', period, filas, notas: contexto(p), columnas: cols.length,
    conteos: { evaluados: legs.length, alertas: new Set(filas.map(f => f.legajo)).size } };
}

// ── summarize: uno para todos ───────────────────────────────────────────

const TITULOS = {
  m4p_netos: 'Variación de netos',
  m4p_vacaciones: 'Vacaciones pagas contra descontadas',
  m4p_bancarios: 'Datos bancarios',
  m4p_dotacion: 'Dotación',
  m4p_sobregiros: 'Sobregiros',
  m4p_vencimientos: 'Vencimientos de contrato y de período de prueba',
  m4p_netos_imposibles: 'Netos imposibles',
  m4p_negativos: 'Acumuladores negativos',
};

function summarizeM4p(results) {
  if (results.error) {
    return {
      status: 'error', headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'keys'] }),
    };
  }
  const { evaluados, alertas } = results.conteos;
  const titulo = TITULOS[results.controlId];
  if (results.sinDato) {
    return {
      status: 'info', headline: `${titulo}: ${results.sinDato}`, insights: [],
      unit: 'legajo', unitsTotal: 0, unitsWithDiff: 0, semaforoFloor: 'warn',
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'keys'] }),
    };
  }
  const headline = evaluados === 0
    ? `${titulo}: nadie para evaluar en el período.`
    : `${titulo}: ${alertas} de ${evaluados} legajo${evaluados === 1 ? '' : 's'} para revisar.`;
  return {
    status: alertas ? 'warning' : 'success',
    headline,
    insights: [
      ...(results.conteos.avisos ? [{ type: 'info', label: `${results.conteos.avisos} legajo${results.conteos.avisos === 1 ? '' : 's'} con aviso, que no cuenta para el semáforo.` }] : []),
      ...(results.notas || []).map(n => ({ type: 'info', label: n })),
    ],
    unit: 'legajo',
    unitsTotal: evaluados,
    unitsWithDiff: alertas,
    // Un control que no evaluó a nadie no sale verde (D-107).
    ...(evaluados === 0 ? { semaforoFloor: 'warn' } : {}),
    diffTotalAmount: null,
    worstCase: null,
    contextNote: 'Hallazgos "a revisar": la sugerencia del control va al lado de cada uno.',
    resumen: resumenStats({
      unit: null,
      rows: [],
      notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'keys'],
      bridge: {
        kind: 'counts',
        title: 'Legajos evaluados y para revisar',
        steps: [
          { label: 'Legajos evaluados', amount: evaluados, tone: 'ink' },
          { label: 'Para revisar', amount: alertas, tone: 'accent' },
        ],
      },
    }),
  };
}

export const summarizeM4pNetos = summarizeM4p;
export const summarizeM4pVacaciones = summarizeM4p;
export const summarizeM4pBancarios = summarizeM4p;
export const summarizeM4pDotacion = summarizeM4p;
export const summarizeM4pSobregiros = summarizeM4p;
export const summarizeM4pVencimientos = summarizeM4p;
export const summarizeM4pNetosImposibles = summarizeM4p;
export const summarizeM4pNegativos = summarizeM4p;

// ── Pantalla de resultados ───────────────────────────────────────────────────

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const pct = (v) => `${v >= 0 ? '+' : ''}${v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const cant = (v) => v.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const SUGERENCIA = { explicado: 'Probablemente explicado', real: 'Probablemente real' };
const cbuCorto = (cbu) => (cbu ? `…${String(cbu).slice(-4)}` : '—');

/** Columnas de la planilla y del CSV por control. */
function columnasDe(results) {
  const id = results.controlId;
  const legajo = { key: 'legajo', label: 'Legajo', band: 'Legajo', cell: f => esc(f.legajo), csv: f => f.legajo };
  const obs = { key: 'obs', label: 'Observación', band: 'Revisión', cell: f => esc(f.obs || '—'), csv: f => f.obs || '' };
  const sug = { key: 'sugerencia', label: 'Sugerencia del control', band: 'Revisión', close: true,
    cell: f => esc(SUGERENCIA[f.sugerencia] || '—'), csv: f => SUGERENCIA[f.sugerencia] || '' };
  if (id === 'm4p_netos') {
    const pctOSin = (v) => (v === null || v === undefined ? 'sin base' : pct(v));
    const cols = [legajo,
      { key: 'netoAnt', label: 'Neto mes anterior', band: 'Neto', num: true, csv: f => fmtNum(f.netoAnt) },
      { key: 'netoAct', label: 'Neto del mes', sub: 'con retroactivos', band: 'Neto', num: true, csv: f => fmtNum(f.netoAct) },
      { key: 'retro', label: 'Retroactivo', sub: 'incluido en el neto del mes', band: 'Neto', num: true, csv: f => fmtNum(f.retro) },
      { key: 'varPct', label: 'Variación', band: 'Neto', close: true, cell: f => esc(pctOSin(f.varPct)), csv: f => pctOSin(f.varPct) },
      { key: 'habAnt', label: 'Habitual mes anterior', band: 'Sin retro, anticipos ni no habituales', num: true, csv: f => fmtNum(f.habAnt) },
      { key: 'habAct', label: 'Habitual del mes', band: 'Sin retro, anticipos ni no habituales', num: true, csv: f => fmtNum(f.habAct) },
      { key: 'varHabPct', label: 'Variación', band: 'Sin retro, anticipos ni no habituales', close: true, cell: f => esc(pctOSin(f.varHabPct)), csv: f => pctOSin(f.varHabPct) },
      { key: 'cualesAct', label: 'Sacado del mes', band: 'Qué se sacó', cell: f => esc(f.cualesAct || '—'), csv: f => f.cualesAct },
      { key: 'cualesAnt', label: 'Sacado del mes anterior', band: 'Qué se sacó', close: !results.conGanancias, cell: f => esc(f.cualesAnt || '—'), csv: f => f.cualesAnt },
    ];
    if (results.conGanancias) {
      cols.push({ key: 'igAnt', label: 'Ganancias mes anterior', band: 'Ganancias', num: true, csv: f => fmtNum(f.igAnt) });
      cols.push({ key: 'igAct', label: 'Ganancias del mes', band: 'Ganancias', num: true, close: true, csv: f => fmtNum(f.igAct) });
    }
    return [...cols, obs, sug];
  }
  if (id === 'm4p_vacaciones') {
    return [legajo,
      { key: 'pagAnt', label: 'Pagos mes anterior', band: 'Días pagos', cell: f => esc(cant(f.pagAnt)), csv: f => cant(f.pagAnt) },
      { key: 'pagMes', label: 'Pagos del mes', band: 'Días pagos', close: true, cell: f => esc(cant(f.pagMes)), csv: f => cant(f.pagMes) },
      { key: 'desAnt', label: 'Descontados mes anterior', band: 'Días descontados', cell: f => esc(cant(f.desAnt)), csv: f => cant(f.desAnt) },
      { key: 'desMes', label: 'Descontados del mes', band: 'Días descontados', close: true, cell: f => esc(cant(f.desMes)), csv: f => cant(f.desMes) },
      { key: 'saldo', label: 'Pagos − descontados', band: 'Saldo', close: true, cell: f => esc(cant(f.saldo)), csv: f => cant(f.saldo) },
      obs, sug];
  }
  if (id === 'm4p_bancarios') {
    return [legajo,
      { key: 'forma', label: 'Forma de pago', band: 'Dato de pago', cell: f => esc(f.forma ? `${f.forma} ${f.nombreForma}`.trim() : '—'), csv: f => `${f.forma} ${f.nombreForma}`.trim() },
      { key: 'cbu', label: 'CBU', sub: 'últimos 4 dígitos', band: 'Dato de pago', close: true, cell: f => esc(cbuCorto(f.cbu)), csv: f => cbuCorto(f.cbu) },
      { key: 'neto', label: 'Neto del mes', band: 'Neto', num: true, close: true, csv: f => fmtNum(f.neto) },
      obs, sug];
  }
  if (id === 'm4p_sobregiros') {
    return [legajo,
      { key: 'sobregiros', label: 'Sobregiros', sub: `${MESES_SOBREGIRO} meses`, band: 'Movimiento', num: true, csv: f => fmtNum(f.sobregiros) },
      { key: 'recuperos', label: 'Recuperos', sub: `${MESES_SOBREGIRO} meses`, band: 'Movimiento', num: true, csv: f => fmtNum(f.recuperos) },
      { key: 'saldo', label: 'Saldo', sub: 'sobregiros − recuperos', band: 'Movimiento', num: true, close: true, csv: f => fmtNum(f.saldo) },
      obs, sug];
  }
  if (id === 'm4p_vencimientos') {
    return [legajo,
      { key: 'caso', label: 'Caso', band: 'Vencimiento', cell: f => esc(f.caso), csv: f => f.caso },
      { key: 'fecha', label: 'Fecha', band: 'Vencimiento', close: true, cell: f => esc(f.fecha), csv: f => f.fecha },
      obs, sug];
  }
  if (id === 'm4p_netos_imposibles') {
    return [legajo,
      { key: 'neto', label: 'Neto del mes', band: 'Importes', num: true, csv: f => fmtNum(f.neto) },
      { key: 'haberes', label: 'Haberes del mes', sub: 'total Haberes', band: 'Importes', num: true, close: true, csv: f => fmtNum(f.haberes) },
      obs, sug];
  }
  if (id === 'm4p_negativos') {
    return [legajo,
      { key: 'columna', label: 'Columna', band: 'Acumulador', cell: f => esc(f.columna), csv: f => f.columna },
      { key: 'concepto', label: 'Concepto', band: 'Acumulador', cell: f => esc(f.concepto || '—'), csv: f => f.concepto },
      { key: 'valor', label: 'Valor del mes', sub: 'todas las imputaciones', band: 'Acumulador', num: true, close: true, csv: f => fmtNum(f.valor) },
      obs, sug];
  }
  return [legajo,
    { key: 'caso', label: 'Caso', band: 'Movimiento', close: true, cell: f => esc(f.caso), csv: f => f.caso },
    obs, sug];
}

function renderResumenTab(panel, results) {
  const { evaluados, alertas } = results.conteos;
  const titulo = TITULOS[results.controlId];
  renderVerdict(panel, {
    tone: alertas ? 'warn' : 'ok',
    title: `${titulo}: ${alertas} para revisar de ${evaluados} legajo${evaluados === 1 ? '' : 's'}`,
    body: 'Todos los hallazgos salen "a revisar". La sugerencia del control (probablemente explicado o '
      + 'probablemente real) es una pista, no una clasificación: la decide el analista.',
  });

  const tiles = [{ label: 'Legajos evaluados', value: evaluados }, { label: 'Para revisar', value: alertas, tone: alertas ? 'warn' : undefined }];
  if (results.controlId === 'm4p_netos') {
    tiles.push({ label: 'Umbral', value: `${results.umbralPct} %`, sub: `${results.mesAnterior} contra ${results.period}` });
    tiles.push({ label: 'Columna del neto', value: esc(results.columnaNeto), sub: 'concepto 9000' });
  }
  if (results.controlId === 'm4p_dotacion') {
    const c = results.cuenta;
    tiles.push({ label: 'Mes anterior', value: c.anterior });
    tiles.push({ label: 'Este mes', value: c.actual, sub: c.cuadra ? 'cuadra' : `esperado ${c.esperado}`, tone: c.cuadra ? undefined : 'warn' });
  }
  if (results.controlId === 'm4p_vencimientos' && results.conteos.avisos) {
    tiles.push({ label: 'Avisos', value: results.conteos.avisos, sub: 'prueba vencida y cargada; no cuentan para el semáforo' });
  }
  if (results.controlId === 'm4p_netos_imposibles') {
    tiles.push({ label: 'Columna del neto', value: esc(results.columnaNeto), sub: `haberes: ${esc(results.columnasHaberes.join(' + '))}` });
  }
  if (results.controlId === 'm4p_sobregiros') {
    tiles.push({ label: 'Ventana', value: `${results.desde} a ${results.period}`, sub: `${MESES_SOBREGIRO} meses` });
  }
  if (results.controlId === 'm4p_vacaciones') {
    tiles.push({ label: 'Con vacaciones pagas', value: evaluados, sub: `de ${results.liquidados} liquidados` });
  }
  renderTiles(panel, tiles);

  const items = results.filas.filter(f => f.alerta || f.aviso).slice(0, 12).map(f => ({
    sev: f.sugerencia === 'explicado' || f.aviso ? 'lo' : 'hi',
    who: `Legajo ${f.legajo}`,
    what: f.obs || (results.controlId === 'm4p_netos' && f.varPct !== null ? `Variación ${pct(f.varPct)}` : 'Para revisar'),
    why: f.aviso ? 'Aviso: no cuenta para el semáforo' : SUGERENCIA[f.sugerencia] || 'Sin sugerencia del control',
  }));
  if (items.length) renderIssues(panel, { heading: 'Por dónde empezar', items });

  const checks = [];
  if (results.controlId === 'm4p_dotacion') {
    const c = results.cuenta;
    checks.push({
      ok: c.cuadra,
      label: 'Mes anterior − bajas del mes anterior + altas del mes ± pases = liquidados este mes',
      detail: `${c.anterior} − ${c.bajasAnt} + ${c.altas} + ${c.pasesIn} − ${c.pasesOut} = ${c.esperado}; liquidados ${c.actual}`,
    });
  }
  for (const n of results.notas || []) checks.push({ ok: true, label: n });
  if (checks.length) renderChecks(panel, { heading: 'Chequeos y notas', items: checks });
}

function renderPlanillaTab(panel, results) {
  const columns = columnasDe(results);
  const headers = columns.map(c => c.label);
  const rowsCsv = () => results.filas.map(f => columns.map(c => c.csv(f)));
  renderPlanillaPanel(panel, {
    rows: results.filas,
    columns,
    unitLabel: 'legajos',
    estadoDe: f => (f.alerta ? 'conDif' : 'centavo'),
    noAplica: {
      margen: 'este control marca o no marca un legajo: no tiene un monto de diferencia',
      sinComparar: 'los legajos sin dato salen como hallazgo, con su observación',
    },
    getLabel: f => `${f.legajo}`,
    searchLabel: 'Buscar legajo',
    searchPlaceholder: 'Legajo…',
    stickyCols: 1,
    onExport: (exportEl) => renderExportMenu(exportEl, {
      items: [
        { key: 'csv', label: '📄 Exportar CSV', desc: 'La tabla completa, sin formato.',
          action: () => downloadCsv(headers, rowsCsv(), `${results.controlId}_${results.period}.csv`) },
        { key: 'copy', label: '📋 Copiar la tabla', desc: 'Se pega directo en Excel.',
          action: () => copyRowsToClipboard(headers, rowsCsv()) },
      ],
      note: 'Lleva legajos e importes: es de uso interno del estudio.',
    }),
    emptyText: 'Ningún legajo quedó con los filtros puestos.',
    footnote: (shown) => `Mostrando ${shown.length} de ${results.filas.length}.`,
  });
}

function renderM4p(results, container) {
  if (results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }
  container.innerHTML = '';
  if (results.sinDato) {
    renderVerdict(container, { tone: 'warn', title: `${TITULOS[results.controlId]}: no hay nada que medir`, body: results.sinDato });
    return;
  }
  if (results.filas.length === 0) {
    renderVerdict(container, { tone: 'ok', title: `${TITULOS[results.controlId]}: nada para revisar`, body: 'Ningún legajo quedó marcado.' });
    return;
  }
  renderResumenDetalle(container, {
    controlId: results.controlId,
    conDiferencias: results.conteos.alertas > 0,
    resumen: (panel) => renderResumenTab(panel, results),
    planilla: (panel) => renderPlanillaTab(panel, results),
  });
}

export const renderM4pNetosResults = renderM4p;
export const renderM4pVacacionesResults = renderM4p;
export const renderM4pBancariosResults = renderM4p;
export const renderM4pDotacionResults = renderM4p;
export const renderM4pSobregirosResults = renderM4p;
export const renderM4pVencimientosResults = renderM4p;
export const renderM4pNetosImposiblesResults = renderM4p;
export const renderM4pNegativosResults = renderM4p;
